import { writeZip } from '../archive/zip-writer.js';
import { isDeployable } from '../compat/evaluate.js';
import { AnalysisContext } from '../context.js';
import { PreflightError, throwIfAborted } from '../errors.js';
import { collectSecretPaths, excludesFromPackage, SOURCE_MAP } from '../findings/collect.js';
import { explain, relocalize, translate } from '../i18n/messages.js';
import { Inventory } from '../inventory/inventory.js';
import { resolveLimits, type Limits } from '../limits.js';
import type { AppReport, Explanation, Locale, Report } from '../report/types.js';
import { baseName, joinPath, optionPath, relativeTo } from '../source/paths.js';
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
  | 'deployment-package'
  | 'symlink';

export interface PlannedFile {
  /** Path inside the package. */
  path: string;
  size: number;
  /** SHA-256 of the content checked for credentials; absent for files that were not read. */
  sha256?: string;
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
  /** Paths given in `include` that match no file that can be put back. Set by `planPackage`. */
  unmatched?: string[];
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
  [/(^|\/)(\.env(\.[^/]*)?|\.envrc|\.dev\.vars)$/, 'environment-file'],
  [
    /(^|\/)(id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|\.npmrc|\.pypirc|\.netrc|\.htpasswd|\.git-credentials|\.pgpass|\.my\.cnf)$/,
    'credential',
  ],
  [/(^|\/)\.(aws|ssh|gnupg)(\/|$)/, 'credential'],
  // PKCS #12 bundles normally hold a private key together with its certificate.
  [/\.(p12|pfx)$/i, 'credential'],
];

const OPTIONAL: readonly [RegExp, ExclusionReason][] = [
  [SOURCE_MAP, 'source-map'],
  // An earlier package saved into the folder it was made from.
  [/(^|\/)[^/]+-deploy(\.zip|\.manifest\.json|-manifest\.json)$/i, 'deployment-package'],
  [/(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|\._[^/]*)$/, 'system-file'],
  [/(\.(bak|backup|old|orig|save|swp|swo|tmp)|~)$/i, 'backup'],
  [/\.log$/i, 'log'],
  [/(^|\/)node_modules(\/|$)/, 'dependencies'],
  [/(^|\/)\.(vscode|idea)(\/|$)/, 'editor'],
  [/\.(sql|sql\.gz|dump)$/i, 'database-dump'],
  [/\.(pem|key)$/i, 'credential'],
  [
    /(^|\/)(\.gitignore|\.gitattributes|\.editorconfig|\.prettierrc[^/]*|\.eslintrc[^/]*|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/,
    'development-config',
  ],
];

const MAX_LISTED = 5;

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
    unmatched: [],
  };
}

/**
 * Decides what goes into a deployment package for a static application, checking candidate files
 * for secrets and recording the digest of what was checked. Credentials, environment files and
 * version-control data are always left out; other development files are left out by default and
 * can be put back with `include`.
 */
export async function planPackage(
  source: ProjectSource,
  report: Report,
  options: {
    app?: string;
    /** Files to put back, relative to the build folder or to the project. */
    include?: readonly string[];
    /** Files to leave out, relative to the project, such as a package written into the folder. */
    exclude?: readonly string[];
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
  const requested = (options.include ?? []).map((path) => {
    const clean = optionPath(path);
    return { given: path, path: relativeTo(clean, root) ?? clean };
  });
  const include = new Set(requested.map((entry) => entry.path));
  const exclude = new Set((options.exclude ?? []).map(optionPath));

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
      if (exclude.has(full)) {
        excluded.push({ path, reason: 'deployment-package', optional: false });
        continue;
      }
      const always = ALWAYS.find(([pattern]) => pattern.test(probe));
      if (always) {
        excluded.push({ path, reason: always[1], optional: false });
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
  // Files are checked again here, so exclusions do not depend on shortened or ignored findings.
  // What was read is recorded, so the package can be refused if a file changes before it is built.
  const digests = new Map<string, string>();
  const recording: ProjectSource = {
    kind: source.kind,
    name: source.name,
    list: (directory) => source.list(directory),
    read: async (path) => {
      const content = await source.read(path);
      digests.set(path, await sha256(content));
      return content;
    },
  };
  const secrets = await collectSecretPaths(
    new AnalysisContext(recording, inventory, limits, options.signal),
  );
  for (const finding of report.findings) {
    if (!excludesFromPackage(finding.id)) continue;
    for (const location of finding.locations) {
      if (secrets.get(location.path) !== 'confirmed') secrets.set(location.path, finding.certainty);
    }
  }
  const secretExclusions: string[] = [];
  files = files.filter((file) => {
    const certainty = secrets.get(joinPath(root, file.path));
    if (certainty === undefined) return true;
    // A pattern match that may be a false alarm can be put back; a confirmed credential cannot.
    const optional = certainty === 'heuristic';
    if (optional && include.has(file.path)) return true;
    excluded.push({ path: file.path, reason: 'secret-finding', optional });
    secretExclusions.push(file.path);
    totalBytes -= file.size;
    return false;
  });
  files = files.map((file) => {
    const digest = digests.get(joinPath(root, file.path));
    return digest === undefined ? file : { ...file, sha256: digest };
  });
  files.sort((a, b) => (a.path < b.path ? -1 : 1));
  excluded.sort((a, b) => (a.path < b.path ? -1 : 1));
  secretExclusions.sort();

  const index = excluded.find(
    (entry) =>
      (entry.path === 'index.html' || entry.path === 'index.htm') &&
      entry.reason === 'secret-finding' &&
      !entry.optional,
  );
  if (index)
    return blockedPlan(
      app.root,
      root,
      explain('package.blocked.index-excluded', { path: joinPath(root, index.path) }),
    );

  const warnings: Explanation[] = [explain('package.warning.not-built-here')];
  if (secretExclusions.length > 0)
    warnings.push(
      explain('package.warning.secret-exclusions', {
        count: secretExclusions.length,
        files: secretExclusions.slice(0, MAX_LISTED).join(', '),
      }),
    );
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
    unmatched: requested
      .filter((entry) => !files.some((file) => file.path === entry.path))
      .map((entry) => entry.given),
  };
}

/** The default file name of an application's package, such as `site-deploy.zip`. */
export function packageName(report: Report, app: string): string {
  const name = report.apps.find((a) => a.root === app)?.name ?? report.source.name;
  return `${name.replace(/[^A-Za-z0-9._-]+/g, '-')}-deploy.zip`;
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
    const digest = await sha256(content);
    if (content.byteLength !== file.size || (file.sha256 !== undefined && digest !== file.sha256)) {
      throw new PreflightError(
        'input-unreadable',
        `"${file.path}" changed after it was checked. Plan the package again.`,
      );
    }
    entries.push({ path: file.path, content, sha256: digest });
  }
  const zip = writeZip(entries);
  const digest = await sha256(zip);
  const app = report.apps.find((a) => a.root === plan.app);
  const framework = app?.frameworks.find((f) => f.id === app.primary);
  const name = options.name ?? packageName(report, plan.app);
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
