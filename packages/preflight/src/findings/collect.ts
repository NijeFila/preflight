import type { AnalysisContext, TextPart } from '../context.js';
import { isDeployable } from '../compat/evaluate.js';
import { throwIfAborted } from '../errors.js';
import { translate, type MessageKey } from '../i18n/messages.js';
import type { Progress } from '../inventory/walk.js';
import { readDotenv } from '../manifests/text.js';
import type { AppReport, Finding, FindingLocation, Params, Severity } from '../report/types.js';
import {
  baseName,
  extensionOf,
  isWithin,
  joinPath,
  relativeTo,
  resolveReference,
} from '../source/paths.js';
import { isLocalReference, readPage, readStylesheet, referencePath } from './html.js';
import { FINDING_RULES, severityRank, type FindingId } from './rules.js';
import {
  ASSIGNMENT,
  BROWSER_KEY_PATTERNS,
  CONNECTION_STRING,
  findPrivateKeys,
  isBrowserKey,
  isFieldOrRoute,
  isGeminiKeyAt,
  isDocumentedExample,
  isLeakyPublicVariable,
  BINARY_FILE,
  isPlaceholder,
  lineLocator,
  lineOf,
  looksLikeSecretValue,
  mask,
  NPMRC_TOKEN,
  SECRET_SCAN_EXCLUDED,
  secretLikeVariables,
  TOKEN_PATTERNS,
} from './secrets.js';

const MAX_LOCATIONS = 20;
const LARGE_FILE_BYTES = 25 * 1024 * 1024;
const MAX_PAGES = 300;
const TEST_PATH =
  /(^|\/)(test|tests|__tests__|spec|fixtures?|__fixtures__|__mocks__|e2e|examples?)\//i;
const ENV_FILE = /^(\.env(\..+)?|\.envrc|\.dev\.vars)$/;
const ENV_TEMPLATE = /\.(example|sample|template|dist|defaults|schema)$/;
const BACKUP_FILE = /(\.(bak|backup|old|orig|save|swp|swo|tmp)|~)$/i;
const ARCHIVE_FILE = /\.(zip|tar|tgz|tar\.gz|rar|7z)$/i;
const DUMP_FILE = /\.(sql|sql\.gz|dump|sqlite3?|db)$/i;
/** Source maps of scripts and stylesheets, including ES and CommonJS modules. */
export const SOURCE_MAP = /\.(?:[cm]?js|css)\.map$/i;
/** Pages that are meant to stay out of search results. */
const ERROR_PAGE = /(^|\/)(404|500)(\/index)?\.html?$/i;
const MAX_SHOWN_REFERENCE = 200;
const DEV_FILES = new Set([
  '.DS_Store',
  'Thumbs.db',
  'desktop.ini',
  '.editorconfig',
  'docker-compose.override.yml',
]);

/**
 * Findings whose files are left out of deployment packages. Keys meant for browsers and
 * variables that only look secret by name are reported, but do not remove files.
 */
export function excludesFromPackage(id: string): boolean {
  return id.startsWith('secret.') && id !== 'secret.public-variable' && id !== 'secret.browser-key';
}

interface Draft {
  id: FindingId;
  app: string | null;
  /** Keeps findings of one rule apart when they describe different things, such as two providers. */
  group?: string;
  severity?: Severity;
  certainty?: 'confirmed' | 'heuristic';
  location?: FindingLocation;
  params?: Params;
}

class FindingSet {
  private readonly findings = new Map<string, Finding>();

  constructor(
    private readonly onSecretPath?: (path: string, certainty: 'confirmed' | 'heuristic') => void,
  ) {}

  add(draft: Draft): void {
    const rule = FINDING_RULES[draft.id];
    const severity = draft.severity ?? rule.severity;
    const certainty = draft.certainty ?? rule.certainty;
    if (draft.location && excludesFromPackage(draft.id))
      this.onSecretPath?.(draft.location.path, certainty);
    // Different kinds of token are separate findings, so each is named in its title.
    const group = draft.group ?? draft.params?.kind ?? '';
    const key = `${draft.id}|${draft.app ?? ''}|${severity}|${certainty}|${group}`;
    let finding = this.findings.get(key);
    if (!finding) {
      finding = {
        id: draft.id,
        severity,
        certainty,
        category: rule.category,
        app: draft.app,
        locations: [],
        occurrences: 0,
        params: { ...(draft.params ?? {}) },
        title: '',
        detail: '',
        fix: '',
      };
      this.findings.set(key, finding);
    }
    finding.occurrences++;
    if (draft.location && finding.locations.length < MAX_LOCATIONS) {
      const duplicate = finding.locations.some(
        (l) => l.path === draft.location?.path && l.line === draft.location.line,
      );
      if (!duplicate) finding.locations.push(draft.location);
    }
  }

  list(): Finding[] {
    const list = [...this.findings.values()];
    for (const finding of list) {
      finding.params = {
        ...finding.params,
        count: finding.occurrences,
        path: finding.locations[0]?.path ?? '',
      };
      renderFinding(finding, 'en');
    }
    return list.sort(
      (a, b) =>
        severityRank(b.severity) - severityRank(a.severity) ||
        a.id.localeCompare(b.id) ||
        (a.app ?? '').localeCompare(b.app ?? '') ||
        String(a.params.kind ?? '').localeCompare(String(b.params.kind ?? '')),
    );
  }
}

export function renderFinding(finding: Finding, locale: 'en' | 'sr'): void {
  const base = `finding.${finding.id}`;
  finding.title = translate(locale, `${base}.title` as MessageKey, finding.params);
  finding.detail = translate(locale, `${base}.detail` as MessageKey, finding.params);
  finding.fix = translate(locale, `${base}.fix` as MessageKey, finding.params);
}

interface Scope {
  apps: readonly AppReport[];
  /** Directories served to visitors as they are. */
  publicRoots: string[];
  /** Static output that exists and can be checked as final pages. */
  staticOutputs: { app: AppReport; root: string }[];
}

function buildScope(context: AnalysisContext, apps: readonly AppReport[]): Scope {
  const publicRoots: string[] = [];
  const staticOutputs: Scope['staticOutputs'] = [];
  for (const app of apps.filter(isDeployable)) {
    // Node frameworks and servers conventionally serve public/ unchanged (Next.js, Nuxt, express.static).
    const assets = joinPath(app.root, 'public');
    if (
      app.server.execution === 'persistent' &&
      app.runtimes.some((r) => r.runtime === 'node') &&
      context.inventory.directories.has(assets)
    ) {
      publicRoots.push(assets);
    }
    if (app.webRoot === null) continue;
    const exists = app.webRoot === app.root || context.inventory.directories.has(app.webRoot);
    if (!exists) continue;
    publicRoots.push(app.webRoot);
    if (app.server.execution === 'none') staticOutputs.push({ app, root: app.webRoot });
  }
  return { apps, publicRoots, staticOutputs };
}

function appOf(apps: readonly AppReport[], path: string): string | null {
  let best: AppReport | null = null;
  for (const app of apps) {
    if (isWithin(path, app.root) && (!best || app.root.length > best.root.length)) best = app;
  }
  return best?.root ?? null;
}

function isPublic(scope: Scope, path: string): boolean {
  return scope.publicRoots.some((root) => isWithin(path, root));
}

/** Runs every finding rule. Secret values never reach the returned findings, only masked forms. */
export async function collectFindings(
  context: AnalysisContext,
  apps: readonly AppReport[],
  onProgress?: (progress: Progress) => void,
): Promise<Finding[]> {
  const set = new FindingSet();
  const scope = buildScope(context, apps);
  await checkConfiguration(context, scope, set);
  await checkStaticOutputs(context, scope, set);
  await checkServers(context, scope, set);
  // After the checks above, so the files they read are not read again, and before the layout
  // checks, which report entries that turned out to be unsafe to read.
  await scanFiles(context, scope, set, onProgress);
  checkLayout(context, scope, set);
  return set.list();
}

/**
 * All files with detected secrets and how sure the match is, independent of the report's location
 * limit or filters. A confirmed match in a file outweighs heuristic ones.
 */
export async function collectSecretPaths(
  context: AnalysisContext,
): Promise<Map<string, 'confirmed' | 'heuristic'>> {
  const paths = new Map<string, 'confirmed' | 'heuristic'>();
  const set = new FindingSet((path, certainty) => {
    if (paths.get(path) !== 'confirmed') paths.set(path, certainty);
  });
  await scanFiles(context, { apps: [], publicRoots: [], staticOutputs: [] }, set);
  return paths;
}

/** What the scan needs to know about a file besides its text. */
interface ScannedFile {
  path: string;
  name: string;
  app: string | null;
  exposed: boolean;
  lowered: boolean;
  minified: boolean;
}

async function scanFiles(
  context: AnalysisContext,
  scope: Scope,
  set: FindingSet,
  onProgress?: (progress: Progress) => void,
): Promise<void> {
  // Files above the text limit are read in parts unless their format is known to hold no text.
  const files = [...context.inventory.files.values()].filter(
    (file) =>
      !SECRET_SCAN_EXCLUDED.test(file.path) &&
      (file.size <= context.limits.maxTextFileBytes || !BINARY_FILE.test(file.path)),
  );
  let done = 0;
  for (const record of files) {
    throwIfAborted(context.signal);
    if (done % 100 === 0) onProgress?.({ phase: 'scanning', done, total: files.length });
    done++;
    let file: ScannedFile | null = null;
    for await (const part of context.textParts(record.path)) {
      if (!file) {
        const name = baseName(record.path);
        const exposed = isPublic(scope, record.path);
        file = {
          path: record.path,
          name,
          app: appOf(scope.apps, record.path),
          exposed,
          // Test and example code often holds sample credentials; in a public folder it is
          // still served.
          lowered: TEST_PATH.test(record.path) && !exposed,
          // Hashed bundle names such as `index-Dx8f2kL1.js` contain digits;
          // `db-connection.js` does not.
          minified:
            /\.min\.|[.-](?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{8,}\.(m?js|css)$/.test(name) ||
            (part.text.length > 5000 && !part.text.slice(0, 5000).includes('\n')),
        };
      }
      scanPart(part, file, set);
      if (part.start === 0 && part.end === part.text.length) scanWholeFile(part.text, file, set);
    }
  }
  onProgress?.({ phase: 'scanning', done: files.length, total: files.length });
}

/** Patterns found in one part of a file; a match that starts in a neighbouring part is its own. */
function scanPart(part: TextPart, file: ScannedFile, set: FindingSet): void {
  const { text } = part;
  const { path, name, app, exposed, lowered } = file;
  const owned = (index: number): boolean => index >= part.start && index < part.end;
  const lineIn = lineLocator(text);
  const lineAt = (index: number): number => part.line - 1 + lineIn(index);

  for (const key of findPrivateKeys(text)) {
    if (!owned(key.index)) continue;
    set.add({
      id: 'secret.private-key',
      app,
      ...(lowered ? { severity: 'medium', certainty: 'heuristic' } : {}),
      location: { path, line: lineAt(key.index), redacted: key.header },
    });
  }

  for (const pattern of TOKEN_PATTERNS) {
    for (const match of text.matchAll(pattern.pattern)) {
      if (!owned(match.index) || isDocumentedExample(match[0])) continue;
      const severity: Severity = lowered
        ? 'low'
        : exposed && pattern.severity !== 'low'
          ? 'critical'
          : pattern.severity;
      set.add({
        id: 'secret.token',
        app,
        severity,
        certainty: lowered ? 'heuristic' : pattern.certainty,
        params: { kind: pattern.label },
        location: {
          path,
          line: lineAt(match.index),
          redacted: mask(pattern.prefix, match[0].length),
        },
      });
    }
  }

  for (const pattern of BROWSER_KEY_PATTERNS) {
    for (const match of text.matchAll(pattern.pattern)) {
      if (!owned(match.index)) continue;
      if (isGeminiKeyAt(text, match.index)) {
        set.add({
          id: 'secret.token',
          app,
          severity: lowered ? 'low' : exposed ? 'critical' : 'high',
          certainty: 'heuristic',
          params: { kind: 'Gemini API key' },
          location: {
            path,
            line: lineAt(match.index),
            redacted: mask(pattern.prefix, match[0].length),
          },
        });
        continue;
      }
      set.add({
        id: 'secret.browser-key',
        app,
        ...(lowered ? { severity: 'low' } : {}),
        params: { kind: pattern.label },
        location: {
          path,
          line: lineAt(match.index),
          redacted: mask(pattern.prefix, match[0].length),
        },
      });
    }
  }

  for (const match of text.matchAll(CONNECTION_STRING)) {
    if (!owned(match.index)) continue;
    const password = match[3] ?? '';
    if (isPlaceholder(password) || password.startsWith('$') || password.startsWith('%')) continue;
    set.add({
      id: 'secret.connection-string',
      app,
      ...(lowered ? { severity: 'low', certainty: 'heuristic' } : {}),
      location: {
        path,
        line: lineAt(match.index),
        redacted: `${match[1] ?? ''}://****:****@`,
      },
    });
  }

  if (name === '.npmrc') {
    for (const match of text.matchAll(NPMRC_TOKEN)) {
      if (!owned(match.index)) continue;
      set.add({
        id: 'secret.token',
        app,
        severity: 'high',
        params: { kind: 'npm registry token' },
        location: { path, line: lineAt(match.index), redacted: '_authToken=****' },
      });
    }
  }

  if (!file.minified && !ENV_FILE.test(name) && !/\.(md|txt|html?)$/i.test(name)) {
    for (const match of text.matchAll(ASSIGNMENT)) {
      if (!owned(match.index)) continue;
      const value = match[2] ?? '';
      if (isPlaceholder(value) || /^[A-Z_]+$/.test(value) || /\s|\(|\)/.test(value)) continue;
      if (!looksLikeSecretValue(value) || isBrowserKey(value)) continue;
      if (isFieldOrRoute(match[1] ?? '', value)) continue;
      set.add({
        id: 'secret.assignment',
        app,
        ...(lowered ? { severity: 'low' } : {}),
        params: { name: (match[1] ?? '').toLowerCase() },
        location: {
          path,
          line: lineAt(match.index),
          redacted: `${match[1] ?? ''} = "****"`,
        },
      });
    }
  }
}

/** Checks that need the whole file; they run for files that fit in one part. */
function scanWholeFile(text: string, file: ScannedFile, set: FindingSet): void {
  const { path, name, app, exposed } = file;
  if (ENV_FILE.test(name) && !ENV_TEMPLATE.test(name)) {
    const secrets = secretLikeVariables(readDotenv(text));
    set.add({
      id: 'secret.env-file',
      app,
      severity: exposed ? 'critical' : secrets.length > 0 ? 'medium' : 'low',
      params: { names: secrets.slice(0, 8).join(', ') || '-', secrets: secrets.length },
      location: { path },
    });
  }

  if (exposed && extensionOf(path) === 'php' && /\bphpinfo\s*\(/.test(text)) {
    set.add({
      id: 'exposure.phpinfo',
      app,
      location: { path, line: lineOf(text, text.search(/\bphpinfo\s*\(/)) },
    });
  }
}

function checkLayout(context: AnalysisContext, scope: Scope, set: FindingSet): void {
  const { inventory } = context;
  for (const skipped of inventory.skipped) {
    const app = appOf(scope.apps, skipped.path);
    if (skipped.reason === 'version-control' && isPublic(scope, skipped.path)) {
      set.add({ id: 'exposure.vcs-metadata', app, location: { path: skipped.path } });
    }
    if (skipped.reason === 'editor' && isPublic(scope, skipped.path)) {
      set.add({ id: 'exposure.dev-files', app, location: { path: skipped.path } });
    }
    if (skipped.reason === 'dependencies' && baseName(skipped.path) === 'node_modules') {
      if (isPublic(scope, skipped.path))
        set.add({ id: 'deploy.dependencies-included', app, location: { path: skipped.path } });
      else if (context.source.kind === 'archive')
        set.add({
          id: 'deploy.dependencies-included',
          app,
          severity: 'low',
          location: { path: skipped.path },
        });
    }
  }

  for (const file of inventory.files.values()) {
    const name = baseName(file.path);
    const exposed = isPublic(scope, file.path);
    const app = appOf(scope.apps, file.path);
    const location = { path: file.path };
    if (exposed) {
      if (DEV_FILES.has(name) || name.startsWith('._'))
        set.add({ id: 'exposure.dev-files', app, location });
      else if (DUMP_FILE.test(name)) set.add({ id: 'exposure.database-dump', app, location });
      else if (BACKUP_FILE.test(name)) set.add({ id: 'exposure.backup-file', app, location });
      else if (ARCHIVE_FILE.test(name))
        set.add({
          id: 'exposure.backup-file',
          app,
          severity: 'medium',
          certainty: 'heuristic',
          location,
        });
      else if (/\.log$/i.test(name)) set.add({ id: 'exposure.log-file', app, location });
      else if (SOURCE_MAP.test(name)) set.add({ id: 'exposure.source-map', app, location });
    } else if (
      DUMP_FILE.test(name) &&
      !TEST_PATH.test(file.path) &&
      !/\.(sqlite3?|db)$/i.test(name)
    ) {
      set.add({ id: 'exposure.database-dump', app, severity: 'medium', location });
    }
    if (
      file.size >= LARGE_FILE_BYTES &&
      (exposed || scope.apps.some((a) => a.webRoot === null && isWithin(file.path, a.root)))
    ) {
      set.add({
        id: 'deploy.large-file',
        app,
        params: { size: Math.round(file.size / 1024 / 1024) },
        location,
      });
    }
  }

  for (const symlink of inventory.symlinks) {
    set.add({
      id: context.source.kind === 'archive' ? 'archive.symlink' : 'source.symlink',
      app: appOf(scope.apps, symlink),
      location: { path: symlink },
    });
  }
  for (const issue of context.source.issues ?? []) {
    const app = appOf(scope.apps, issue.path);
    const location = { path: issue.path };
    if (issue.code === 'suspicious-compression')
      set.add({ id: 'archive.compression-bomb', app, location });
    else if (issue.code === 'case-collision')
      set.add({ id: 'archive.case-collision', app, location });
    else if (
      issue.code === 'encrypted-entry' ||
      issue.code === 'unsupported-compression' ||
      issue.code === 'invalid-name'
    ) {
      const reason = issue.code === 'invalid-name' ? 'invalid-name' : 'format';
      set.add({ id: 'archive.unreadable-entry', app, group: reason, params: { reason }, location });
    }
  }
  for (const [path, reason] of context.unreadable) {
    if (reason === 'unsafe')
      set.add({ id: 'archive.compression-bomb', app: appOf(scope.apps, path), location: { path } });
  }
}

async function checkConfiguration(
  context: AnalysisContext,
  scope: Scope,
  set: FindingSet,
): Promise<void> {
  for (const app of scope.apps) {
    const at = (relative: string): string => joinPath(app.root, relative);
    const primary = app.primary;

    if (primary === 'laravel' || primary === 'symfony') {
      set.add({
        id: 'deploy.document-root',
        app: app.root,
        params: { webRoot: app.webRoot ?? at('public') },
      });
      const envText = await context.readText(at('.env'));
      if (envText !== null) {
        const env = readDotenv(envText);
        if (primary === 'laravel' && /^(true|1)$/i.test(env.get('APP_DEBUG') ?? '')) {
          const production = env.get('APP_ENV') === 'production';
          set.add({
            id: 'config.debug-enabled',
            app: app.root,
            severity: production ? 'high' : 'medium',
            certainty: production ? 'confirmed' : 'heuristic',
            params: { setting: 'APP_DEBUG=true' },
            location: { path: at('.env') },
          });
        }
        if (primary === 'symfony' && env.get('APP_ENV') === 'dev') {
          set.add({
            id: 'config.debug-enabled',
            app: app.root,
            severity: 'low',
            params: { setting: 'APP_ENV=dev' },
            location: { path: at('.env') },
          });
        }
      }
    }

    if (primary === 'wordpress') {
      const config = await context.readText(at('wp-config.php'));
      const match =
        config === null ? null : /define\s*\(\s*['"]WP_DEBUG['"]\s*,\s*true\s*\)/i.exec(config);
      if (config !== null && match) {
        set.add({
          id: 'config.debug-enabled',
          app: app.root,
          severity: 'medium',
          certainty: 'confirmed',
          params: { setting: 'WP_DEBUG' },
          location: { path: at('wp-config.php'), line: lineOf(config, match.index) },
        });
      }
    }

    if (primary === 'django') {
      for (const path of [...context.inventory.files.keys()].filter(
        (p) => isWithin(p, app.root) && baseName(p) === 'settings.py',
      )) {
        const text = (await context.readText(path)) ?? '';
        const match = /^DEBUG\s*=\s*True\b/m.exec(text);
        if (match)
          set.add({
            id: 'config.debug-enabled',
            app: app.root,
            severity: 'medium',
            params: { setting: 'DEBUG = True' },
            location: { path, line: lineOf(text, match.index) },
          });
      }
    }

    if (primary === 'flask') {
      for (const path of [...context.inventory.files.keys()]
        .filter((p) => isWithin(p, app.root) && p.endsWith('.py'))
        .slice(0, 200)) {
        const text = (await context.readText(path)) ?? '';
        const match = /\.run\([^)]*debug\s*=\s*True/.exec(text);
        if (match)
          set.add({
            id: 'config.debug-enabled',
            app: app.root,
            severity: 'low',
            params: { setting: 'app.run(debug=True)' },
            location: { path, line: lineOf(text, match.index) },
          });
      }
    }

    for (const variable of app.environment.variables) {
      if (variable.public && isLeakyPublicVariable(variable.name)) {
        set.add({
          id: 'secret.public-variable',
          app: app.root,
          params: { name: variable.name },
          location: { path: variable.sources[0] ?? app.root },
        });
      }
    }

    for (const provider of app.providers) {
      if (!isDeployable(app)) continue;
      set.add({
        id: 'deploy.provider-config',
        app: app.root,
        group: provider.provider,
        params: {
          provider: provider.provider,
          files: provider.evidence.map((e) => e.detail ?? e.path).join(', '),
        },
        location: { path: provider.evidence[0]?.path ?? app.root },
      });
    }

    if (!isDeployable(app)) continue;
    if (app.static.blockers.length > 0 && app.server.execution === 'none') {
      for (const blocker of app.static.blockers) {
        set.add({
          id: 'deploy.static-export-conflict',
          app: app.root,
          location: { path: blocker.evidence?.[0]?.path ?? app.root },
        });
      }
    }
    if (app.static.status === 'after-build' && !app.build.artifact) {
      set.add({
        id: 'deploy.build-required',
        app: app.root,
        params: { command: app.build.command ?? '-', output: app.build.outputDir ?? '-' },
      });
    }
    if (app.routing.spaFallback === 'required') {
      set.add({ id: 'deploy.spa-fallback', app: app.root });
    }
    await checkEntryPoints(context, app, set);
  }
}

async function checkEntryPoints(
  context: AnalysisContext,
  app: AppReport,
  set: FindingSet,
): Promise<void> {
  const at = (relative: string): string => joinPath(app.root, relative);
  if (
    app.role === 'static-site' &&
    !context.inventory.firstFile(app.root, ['index.html', 'index.htm'])
  ) {
    set.add({ id: 'deploy.missing-entry', app: app.root, params: { entry: 'index.html' } });
  }
  if (
    (app.primary === 'laravel' || app.primary === 'symfony') &&
    !context.inventory.hasFile(at('public/index.php'))
  ) {
    set.add({ id: 'deploy.missing-entry', app: app.root, params: { entry: 'public/index.php' } });
  }
  if (app.server.execution === 'persistent' && app.build.required !== true) {
    const packageJson = await context.readJson(at('package.json'));
    const main =
      typeof packageJson === 'object' && packageJson !== null
        ? (packageJson as { main?: unknown }).main
        : undefined;
    const start =
      typeof packageJson === 'object' && packageJson !== null
        ? (packageJson as { scripts?: { start?: unknown } }).scripts?.start
        : undefined;
    const candidates: string[] = [];
    if (typeof main === 'string') candidates.push(main);
    if (typeof start === 'string') {
      const script = /^node\s+(?:--[\w-]+(?:=\S+)?\s+)*([^\s-][^\s]*)/.exec(start)?.[1];
      if (script) candidates.push(script);
    }
    for (const candidate of candidates) {
      const path = at(candidate.replace(/^\.\//, ''));
      const exists =
        context.inventory.hasFile(path) ||
        ['.js', '.mjs', '.cjs', '/index.js'].some((suffix) =>
          context.inventory.hasFile(path + suffix),
        );
      if (!exists)
        set.add({
          id: 'deploy.missing-entry',
          app: app.root,
          params: { entry: candidate },
          location: { path: at('package.json') },
        });
    }
  }
}

async function checkStaticOutputs(
  context: AnalysisContext,
  scope: Scope,
  set: FindingSet,
): Promise<void> {
  const lowerIndex = new Map<string, string>();
  for (const path of context.inventory.files.keys()) lowerIndex.set(path.toLowerCase(), path);

  for (const { app, root } of scope.staticOutputs) {
    const files = [...context.inventory.filesUnder(root)];
    const pages = files.filter((f) => /\.html?$/i.test(f.path)).slice(0, MAX_PAGES);
    const stylesheets = files.filter((f) => /\.css$/i.test(f.path)).slice(0, MAX_PAGES);
    const scripts = files.filter((f) => /\.m?js$/i.test(f.path)).slice(0, MAX_PAGES);
    const missing: Record<'title' | 'description' | 'lang' | 'viewport', string[]> = {
      title: [],
      description: [],
      lang: [],
      viewport: [],
    };

    const exists = (target: string): boolean =>
      context.inventory.hasFile(target) ||
      context.inventory.hasFile(joinPath(target, 'index.html')) ||
      context.inventory.hasDirectory(target) ||
      // The walk does not list skipped folders such as vendor/, so their files cannot be checked.
      context.inventory.skipped.some((skipped) => isWithin(target, skipped.path));

    const references: { from: string; value: string; line: number }[] = [];
    /**
     * A root-relative reference that does not resolve but would without its first folder, as in
     * sites served from a sub-folder (`base: '/my-app/'`): the folder and the file it leads to.
     */
    const throughBase = (path: string, target: string): [string, string] | null => {
      const inRoot = relativeTo(target, root);
      if (!path.startsWith('/') || inRoot === null || !inRoot.includes('/')) return null;
      const folder = inRoot.slice(0, inRoot.indexOf('/'));
      const rest = joinPath(root, inRoot.slice(folder.length + 1));
      return exists(rest) && !context.inventory.hasDirectory(joinPath(root, folder))
        ? [folder, rest]
        : null;
    };
    const checkReference = (from: string, value: string, line: number, bases: Set<string>) => {
      if (!isLocalReference(value)) return;
      const path = referencePath(value);
      const target = resolveReference(from, path, root);
      if (target === null || target === '' || exists(target)) return;
      const base = throughBase(path, target);
      if (base && bases.has(base[0])) return;
      // Query strings can carry tokens; only the path is shown.
      const shown = path.slice(0, MAX_SHOWN_REFERENCE);
      const caseVariant = lowerIndex.get(target.toLowerCase());
      if (caseVariant) {
        set.add({
          id: 'deploy.case-mismatch',
          app: app.root,
          params: { reference: shown, actual: caseVariant },
          location: { path: from, line },
        });
      } else if (isWithin(target, root) && context.inventory.complete) {
        set.add({
          id: 'deploy.broken-reference',
          app: app.root,
          params: { reference: shown },
          location: { path: from, line },
        });
      }
    };

    for (const page of pages) {
      const html = await context.readText(page.path);
      if (html === null) continue;
      const facts = readPage(html);
      if (!facts.refresh) {
        if (!facts.title) missing.title.push(page.path);
        if (!facts.description) missing.description.push(page.path);
        if (!facts.lang) missing.lang.push(page.path);
        if (!facts.viewport) missing.viewport.push(page.path);
      }
      if (facts.noindex && !ERROR_PAGE.test(page.path))
        set.add({ id: 'seo.noindex', app: app.root, location: { path: page.path } });
      for (const insecure of facts.insecure.slice(0, 5)) {
        set.add({
          id: 'deploy.mixed-content',
          app: app.root,
          location: { path: page.path, line: insecure.line },
        });
      }
      if (!facts.hasBase)
        for (const asset of facts.assets)
          references.push({ from: page.path, value: asset.value, line: asset.line });
      scanLocalhost(html, page.path, app.root, set);
    }
    for (const stylesheet of stylesheets) {
      const css = await context.readText(stylesheet.path);
      if (css === null) continue;
      for (const reference of readStylesheet(css))
        references.push({ from: stylesheet.path, value: reference.value, line: reference.line });
    }
    // A folder counts as the site's base path when it does not exist and at least two different
    // files are reached through it, as with a script and a stylesheet or icon. One file alone is
    // more likely a broken reference.
    const reached = new Map<string, Set<string>>();
    for (const { from, value } of references) {
      if (!isLocalReference(value)) continue;
      const path = referencePath(value);
      const target = resolveReference(from, path, root);
      if (target === null || target === '' || exists(target)) continue;
      const base = throughBase(path, target);
      if (base) reached.set(base[0], (reached.get(base[0]) ?? new Set()).add(base[1]));
    }
    const bases = new Set([...reached].filter(([, files]) => files.size >= 2).map(([f]) => f));
    for (const { from, value, line } of references) checkReference(from, value, line, bases);
    for (const script of scripts) {
      const js = await context.readText(script.path);
      if (js !== null) scanLocalhost(js, script.path, app.root, set);
    }

    const pageCount = pages.length;
    const seo: [FindingId, string[]][] = [
      ['seo.missing-title', missing.title],
      ['seo.missing-description', missing.description],
      ['seo.missing-lang', missing.lang],
      ['seo.missing-viewport', missing.viewport],
    ];
    for (const [id, paths] of seo) {
      for (const path of paths)
        set.add({
          id,
          app: app.root,
          params: { missing: paths.length, pages: pageCount },
          location: { path },
        });
    }
    const hasRobots = context.inventory.hasFile(joinPath(root, 'robots.txt'));
    const hasSitemap = files.some((f) => /sitemap[^/]*\.xml$/i.test(f.path));
    if (pageCount >= 3 && (!hasRobots || !hasSitemap)) {
      set.add({
        id: 'seo.missing-robots-sitemap',
        app: app.root,
        params: {
          missing: [!hasRobots ? 'robots.txt' : '', !hasSitemap ? 'sitemap.xml' : '']
            .filter(Boolean)
            .join(', '),
        },
      });
    }
  }
}

const LOCALHOST_URL = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?/g;

function scanLocalhost(text: string, path: string, app: string, set: FindingSet): void {
  let count = 0;
  for (const match of text.matchAll(LOCALHOST_URL)) {
    set.add({
      id: 'deploy.localhost-url',
      app,
      params: { url: match[0] },
      location: { path, line: lineOf(text, match.index) },
    });
    if (++count >= 3) break;
  }
}

async function checkServers(
  context: AnalysisContext,
  scope: Scope,
  set: FindingSet,
): Promise<void> {
  for (const app of scope.apps) {
    if (app.server.execution !== 'persistent' || app.container?.dockerfile) continue;
    const sources = [...context.inventory.files.keys()]
      .filter(
        (path) =>
          isWithin(path, app.root) &&
          /\.(m?[jt]s|py|go)$/.test(path) &&
          !/(^|\/)(node_modules|dist|build|test|tests)\//.test(path),
      )
      .slice(0, 300);
    let usesPortVariable = false;
    let fixed: { path: string; line: number; port: string } | null = null;
    for (const path of sources) {
      const text = (await context.readText(path)) ?? '';
      if (
        /process\.env\.PORT|process\.env\[['"]PORT['"]\]|environ(?:\.get)?[[(]\s*['"]PORT|getenv\(\s*['"]PORT|Getenv\("PORT"\)/.test(
          text,
        )
      )
        usesPortVariable = true;
      const match =
        /\.listen\(\s*(\d{2,5})\s*[,)]|\.run\([^)]*port\s*=\s*(\d{2,5})|ListenAndServe\(\s*"[^"]*:(\d{2,5})"/.exec(
          text,
        );
      if (match && !fixed)
        fixed = {
          path,
          line: lineOf(text, match.index),
          port: match[1] ?? match[2] ?? match[3] ?? '',
        };
    }
    if (fixed && !usesPortVariable) {
      set.add({
        id: 'deploy.fixed-port',
        app: app.root,
        params: { port: fixed.port },
        location: { path: fixed.path, line: fixed.line },
      });
    }
  }
}
