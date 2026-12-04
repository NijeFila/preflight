import { writeZip } from '../archive/zip-writer.js';
import { isDeployable } from '../compat/evaluate.js';
import { AnalysisContext } from '../context.js';
import { PreflightError, throwIfAborted } from '../errors.js';
import { collectSecretPaths } from '../findings/collect.js';
import { explain, relocalize, translate } from '../i18n/messages.js';
import { Inventory } from '../inventory/inventory.js';
import { resolveLimits, type Limits } from '../limits.js';
import type { AppReport, Explanation, Locale, Report } from '../report/types.js';
import { baseName, joinPath, relativeTo } from '../source/paths.js';
import type { ProjectSource } from '../source/source.js';
import { VERSION } from '../version.js';

export type ExclusionReason =
  | 'version-control'
  | 'environment-file'
  | 'credential'
  | 'secret-finding'
  | 'source-map'
  | 'system-file'
  | 'backup'
  | 'log'
  | 'dependencies'
  | 'editor'
  | 'database-dump'
  | 'development-config'
  | 'symlink';

export interface PlannedFile {
  /** Path inside the package. */
  path: string;
  size: number;
}

export interface ExcludedEntry {
  path: string;
  reason: ExclusionReason;
  /** Optional exclusions can be put back with `include`; credentials and VCS data cannot. */
  optional: boolean;
}

export interface PackagePlan {
  app: string;
  /** The folder whose contents become the package root. */
  root: string;
  files: PlannedFile[];
  excluded: ExcludedEntry[];
  totalBytes: number;
  warnings: Explanation[];
  /** `high` when the folder matches the framework's known output; `low` when it was inferred. */
  confidence: 'high' | 'low';
  /** Set when no package can be made; `files` is then empty. */
  blocked: Explanation | null;
}

export interface DeploymentManifest {
  schemaVersion: 1;
  tool: { name: 'preflight'; version: string };
  createdAt: string;
  app: string;
  framework: string | null;
  root: string;
  files: { path: string; size: number; sha256: string }[];
  excluded: { path: string; reason: ExclusionReason }[];
  totalBytes: number;
  archive: { name: string; size: number; sha256: string };
  warnings: string[];
  notes: string[];
}

export interface BuiltPackage {
  zip: Uint8Array;
  sha256: string;
  manifest: DeploymentManifest;
}

const ALWAYS: readonly [RegExp, ExclusionReason][] = [
  [/(^|\/)\.(git|svn|hg|bzr)(\/|$)/, 'version-control'],
  [/(^|\/)\.env(\.[^/]*)?$/, 'environment-file'],
  [/(^|\/)(id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|\.npmrc|\.pypirc|\.netrc|\.htpasswd)$/, 'credential'],
];

const OPTIONAL: readonly [RegExp, ExclusionReason][] = [
  [/\.(js|mjs|css)\.map$/i, 'source-map'],
  [/(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|\._[^/]*)$/, 'system-file'],
  [/(\.(bak|backup|old|orig|save|swp|swo|tmp)|~)$/i, 'backup'],
  [/\.log$/i, 'log'],
  [/(^|\/)node_modules(\/|$)/, 'dependencies'],
  [/(^|\/)\.(vscode|idea)(\/|$)/, 'editor'],
  [/\.(sql|sql\.gz|dump)$/i, 'database-dump'],
  [/\.(pem|key|p12|pfx)$/i, 'credential'],
  [
    /(^|\/)(\.gitignore|\.gitattributes|\.editorconfig|\.prettierrc[^/]*|\.eslintrc[^/]*|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/,
    'development-config',
  ],
];

/** Dot-files that static hosts read and that must be kept. */
const KEEP = /(^|\/)(\.htaccess|\.well-known(\/.*)?|_redirects|_headers|\.nojekyll|CNAME)$/;

function pickApp(report: Report, root: string | undefined): AppReport | undefined {
  if (root !== undefined) return report.apps.find((app) => app.root === root);
  return report.apps.find(
    (app) => isDeployable(app) && app.server.execution === 'none' && app.build.artifact !== null,
  );
}

function blockedPlan(app: string, root: string, reason: Explanation): PackagePlan {
  return {
    app,
    root,
    files: [],
    excluded: [],
    totalBytes: 0,
    warnings: [],
    confidence: 'low',
    blocked: reason,
  };
}

/**
 * Decides what goes into a deployment package for a static application, checking candidate files
 * for secrets within the text limits. Credentials, environment files and version-control data
 * are always left out; other development files are left out by default and can be put back with
 * `include`.
 */
export async function planPackage(
  source: ProjectSource,
  report: Report,
  options: {
    app?: string;
    include?: readonly string[];
    limits?: Partial<Limits>;
    signal?: AbortSignal;
  } = {},
): Promise<PackagePlan> {
  const limits = resolveLimits(options.limits);
  const app = pickApp(report, options.app);
  if (!app) return blockedPlan(options.app ?? '', '', explain('package.blocked.no-app'));
  if (app.server.execution !== 'none')
    return blockedPlan(app.root, '', explain('package.blocked.server'));
  const artifact = app.build.artifact;
  if (!artifact?.hasIndexHtml) {
    return blockedPlan(
      app.root,
      app.build.outputDir ?? '',
      explain('package.blocked.no-output', { output: app.build.outputDir ?? '-' }),
    );
  }
  if (!report.inventory.complete)
    return blockedPlan(app.root, artifact.path, explain('package.blocked.incomplete'));

  const root = artifact.path;
  const include = new Set(options.include ?? []);
  const secretPaths = new Set(
    report.findings
      .filter((f) => f.id.startsWith('secret.') && f.id !== 'secret.public-variable')
      .flatMap((f) => f.locations.map((l) => l.path)),
  );

  let files: PlannedFile[] = [];
  const excluded: ExcludedEntry[] = [];
  const queue = [root];
  let totalBytes = 0;
  for (let head = 0; head < queue.length; head++) {
    throwIfAborted(options.signal);
    const directory = queue[head] ?? root;
    for (const entry of await source.list(directory)) {
      const full = joinPath(directory, entry.name);
      const path = relativeTo(full, root) ?? entry.name;
      if (entry.kind === 'symlink' || entry.kind === 'other') {
        excluded.push({ path, reason: 'symlink', optional: false });
        continue;
      }
      const probe = entry.kind === 'directory' ? `${path}/` : path;
      const always = ALWAYS.find(([pattern]) => pattern.test(probe));
      if (always) {
        excluded.push({ path, reason: always[1], optional: false });
        continue;
      }
      if (entry.kind === 'file' && secretPaths.has(full)) {
        excluded.push({ path, reason: 'secret-finding', optional: false });
        continue;
      }
      const optional = KEEP.test(path)
        ? undefined
        : OPTIONAL.find(([pattern]) => pattern.test(probe));
      if (optional && !include.has(path)) {
        excluded.push({ path, reason: optional[1], optional: true });
        continue;
      }
      if (entry.kind === 'directory') {
        queue.push(full);
        continue;
      }
      files.push({ path, size: entry.size });
      totalBytes += entry.size;
      if (files.length > limits.maxFiles || totalBytes > limits.maxTotalBytes) {
        return blockedPlan(app.root, root, explain('package.blocked.too-large'));
      }
    }
  }
  const inventory = new Inventory({
    files: new Map(
      files.map((file) => {
        const path = joinPath(root, file.path);
        return [path, { path, size: file.size }];
      }),
    ),
    directories: new Set([root]),
    skipped: [],
    symlinks: [],
    omissions: [],
  });
  const detectedSecrets = await collectSecretPaths(
    new AnalysisContext(source, inventory, limits, options.signal),
  );
  files = files.filter((file) => {
    if (!detectedSecrets.has(joinPath(root, file.path))) return true;
    excluded.push({ path: file.path, reason: 'secret-finding', optional: false });
    totalBytes -= file.size;
    return false;
  });
  files.sort((a, b) => (a.path < b.path ? -1 : 1));
  excluded.sort((a, b) => (a.path < b.path ? -1 : 1));

  const warnings: Explanation[] = [explain('package.warning.not-built-here')];
  const conventional =
    artifact.generator !== null ||
    app.role === 'build-output' ||
    app.role === 'static-site' ||
    app.frameworks.length > 0;
  if (!conventional) warnings.push(explain('package.warning.inferred-output'));
  if (app.routing.spaFallback === 'required')
    warnings.push(explain('package.warning.spa-fallback'));
  if (app.static.blockers.length > 0) warnings.push(explain('package.warning.static-blockers'));
  const localhost = report.findings.some(
    (f) => f.id === 'deploy.localhost-url' && f.app === app.root,
  );
  if (localhost) warnings.push(explain('package.warning.localhost'));
  const unknownDotfiles = files
    .filter((f) => baseName(f.path).startsWith('.') && !KEEP.test(f.path))
    .map((f) => f.path);
  if (unknownDotfiles.length > 0)
    warnings.push(
      explain('package.warning.dotfiles', { files: unknownDotfiles.slice(0, 5).join(', ') }),
    );

  return {
    app: app.root,
    root,
    files,
    excluded,
    totalBytes,
    warnings,
    confidence: conventional ? 'high' : 'low',
    blocked: null,
  };
}

export async function sha256(data: Uint8Array): Promise<string> {
  // WebCrypto refuses views over a SharedArrayBuffer; copy only in that unusual case.
  const bytes =
    data.buffer instanceof ArrayBuffer ? (data as Uint8Array<ArrayBuffer>) : new Uint8Array(data);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Reads the planned files and writes a ZIP with a manifest. The archive is deterministic for the
 * same files, so its SHA-256 identifies the content. The manifest is returned separately and is
 * not placed inside the archive, which would publish it.
 */
export async function buildPackage(
  source: ProjectSource,
  plan: PackagePlan,
  report: Report,
  options: { name?: string; now?: Date; signal?: AbortSignal; locale?: Locale } = {},
): Promise<BuiltPackage> {
  const locale = options.locale ?? report.locale;
  if (plan.blocked)
    throw new PreflightError('options-invalid', `No package can be built: ${plan.blocked.message}`);
  if (plan.files.length > 0xffff)
    throw new PreflightError('options-invalid', 'Packages are limited to 65,535 files.');
  const entries: { path: string; content: Uint8Array; sha256: string }[] = [];
  for (const file of plan.files) {
    throwIfAborted(options.signal);
    const content = await source.read(joinPath(plan.root, file.path));
    if (content.byteLength !== file.size) {
      throw new PreflightError(
        'input-unreadable',
        `"${file.path}" changed while the package was being built.`,
      );
    }
    entries.push({ path: file.path, content, sha256: await sha256(content) });
  }
  const zip = writeZip(entries);
  const digest = await sha256(zip);
  const app = report.apps.find((a) => a.root === plan.app);
  const framework = app?.frameworks.find((f) => f.id === app.primary);
  const name =
    options.name ??
    `${(app?.name ?? report.source.name).replace(/[^A-Za-z0-9._-]+/g, '-')}-deploy.zip`;
  const manifest: DeploymentManifest = {
    schemaVersion: 1,
    tool: { name: 'preflight', version: VERSION },
    createdAt: (options.now ?? new Date()).toISOString(),
    app: plan.app,
    framework: framework?.name ?? app?.build.artifact?.generator ?? null,
    root: plan.root,
    files: entries.map((e) => ({ path: e.path, size: e.content.byteLength, sha256: e.sha256 })),
    excluded: plan.excluded.map((e) => ({ path: e.path, reason: e.reason })),
    totalBytes: plan.totalBytes,
    archive: { name, size: zip.byteLength, sha256: digest },
    warnings: plan.warnings.map((warning) => {
      const copy = structuredClone(warning);
      relocalize(copy, locale);
      return copy.message;
    }),
    notes: [
      translate(locale, 'package.note.static-only'),
      translate(locale, 'package.note.server-validation'),
    ],
  };
  return { zip, sha256: digest, manifest };
}
