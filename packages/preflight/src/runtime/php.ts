import { explain } from '../i18n/messages.js';
import { getDependency } from '../manifests/manifests.js';
import { readDotenv } from '../manifests/text.js';
import type { Certainty, Evidence } from '../report/types.js';
import { joinPath } from '../source/paths.js';
import { describeArtifact } from './artifact.js';
import { relative, setServer, type Inspection, type InspectorInput } from './inspection.js';

/** Extensions Laravel lists as server requirements in its deployment documentation. */
const LARAVEL_EXTENSIONS = [
  'ctype',
  'curl',
  'dom',
  'fileinfo',
  'filter',
  'hash',
  'mbstring',
  'openssl',
  'pcre',
  'pdo',
  'session',
  'tokenizer',
  'xml',
];
/** Extensions Symfony needs according to its requirements checker. */
const SYMFONY_EXTENSIONS = ['ctype', 'iconv', 'pcre', 'session', 'simplexml', 'tokenizer'];

const CODE_EXTENSIONS: readonly [RegExp, string][] = [
  [/\bmysqli_connect\s*\(|\bnew\s+mysqli\s*\(/, 'mysqli'],
  [/["']mysql:(?:host|dbname|unix_socket)=/, 'pdo_mysql'],
  [/["']pgsql:(?:host|dbname)=/, 'pdo_pgsql'],
  [/["']sqlite:/, 'pdo_sqlite'],
  [/\bcurl_init\s*\(/, 'curl'],
  [/\bimagecreate\w*\s*\(|\bimagecopyresampled\s*\(/, 'gd'],
  [/\bmb_\w+\s*\(/, 'mbstring'],
  [/\bnew\s+ZipArchive\b/, 'zip'],
  [/\bnew\s+(?:\\)?(?:NumberFormatter|IntlDateFormatter|Collator)\b/, 'intl'],
];

function addExtension(
  inspection: Inspection,
  name: string,
  certainty: Certainty,
  evidence: Evidence[],
): void {
  const existing = inspection.phpExtensions.find((ext) => ext.name === name);
  if (!existing) {
    inspection.phpExtensions.push({ name, certainty, evidence });
    return;
  }
  const rank: Record<Certainty, number> = { confirmed: 3, likely: 2, possible: 1 };
  if (rank[certainty] > rank[existing.certainty]) existing.certainty = certainty;
  existing.evidence.push(...evidence);
}

function composerExtensions(input: InspectorInput, inspection: Inspection): void {
  const php = input.manifests.php;
  if (!php) return;
  for (const name of php.extensions) {
    addExtension(inspection, name, 'confirmed', [
      { kind: 'dependency', path: php.file, detail: `ext-${name}` },
    ]);
  }
}

async function codeExtensions(input: InspectorInput, inspection: Inspection): Promise<void> {
  for (const path of input.files.source(['php']).slice(0, 200)) {
    const text = await input.context.readText(path);
    if (text === null) continue;
    for (const [pattern, name] of CODE_EXTENSIONS) {
      if (pattern.test(text))
        addExtension(inspection, name, 'likely', [{ kind: 'content', path, detail: name }]);
    }
  }
}

async function rewriteRules(
  input: InspectorInput,
  inspection: Inspection,
  webRoot: string,
): Promise<void> {
  const htaccess = joinPath(webRoot, '.htaccess');
  const text = await input.context.readText(htaccess);
  if (text !== null && /RewriteRule/i.test(text))
    inspection.urlRewrites.push({ kind: 'file', path: htaccess, detail: 'RewriteRule' });
}

export async function inspectWordPress(
  input: InspectorInput,
  inspection: Inspection,
): Promise<void> {
  const { context, root } = input;
  setServer(inspection, 'per-request', 'confirmed', 'wordpress.server');
  inspection.webRoot = root;
  inspection.build.required = false;
  inspection.static.status = 'not-possible';
  inspection.static.blockers.push(explain('wordpress.blocker.dynamic'));
  inspection.routing.spaFallback = 'not-required';
  addExtension(inspection, 'mysqli', 'likely', [
    { kind: 'file', path: relative(input, 'wp-includes/version.php'), detail: 'WordPress core' },
  ]);
  inspection.writableStorage.push({
    kind: 'directory',
    path: relative(input, 'wp-content/uploads'),
  });
  await rewriteRules(input, inspection, root);
  if (inspection.urlRewrites.length === 0) {
    inspection.urlRewrites.push({
      kind: 'file',
      path: relative(input, 'index.php'),
      detail: 'permalinks',
    });
  }
  composerExtensions(input, inspection);
  if (!context.inventory.hasFile(relative(input, 'wp-includes/version.php'))) {
    inspection.missing.push(explain('missing.wordpress-core'));
  }
}

/** Facts from wp-includes/version.php, the authoritative source for core requirements. */
export async function readWordPressVersion(input: InspectorInput): Promise<{
  version: string | null;
  php: string | null;
  mysql: string | null;
  path: string;
} | null> {
  const path = relative(input, 'wp-includes/version.php');
  const text = await input.context.readText(path);
  if (text === null) return null;
  const read = (name: string): string | null =>
    new RegExp(`\\$${name}\\s*=\\s*['"]([^'"]+)['"]`).exec(text)?.[1] ?? null;
  return {
    version: read('wp_version'),
    php: read('required_php_version'),
    mysql: read('required_mysql_version'),
    path,
  };
}

export async function inspectLaravel(input: InspectorInput, inspection: Inspection): Promise<void> {
  const { context } = input;
  const publicDir = relative(input, 'public');
  setServer(inspection, 'per-request', 'confirmed', 'laravel.server', {}, [
    { kind: 'file', path: relative(input, 'public/index.php') },
  ]);
  inspection.webRoot = publicDir;
  inspection.static.status = 'not-possible';
  inspection.static.blockers.push(explain('php.blocker.dynamic'));
  inspection.routing.spaFallback = 'not-required';
  for (const name of LARAVEL_EXTENSIONS) {
    addExtension(inspection, name, 'likely', [
      { kind: 'dependency', path: input.manifests.php?.file ?? '', detail: 'laravel/framework' },
    ]);
  }
  composerExtensions(input, inspection);
  await rewriteRules(input, inspection, publicDir);
  inspection.writableStorage.push({ kind: 'directory', path: relative(input, 'storage') });

  const usesVite = getDependency(input.manifests, 'npm', 'laravel-vite-plugin') !== undefined;
  inspection.build.required = true;
  inspection.build.command = [
    'composer install --no-dev --optimize-autoloader',
    ...(usesVite ? [`${input.run} build`] : []),
  ].join(' && ');
  if (usesVite) {
    inspection.build.outputDir = joinPath(publicDir, 'build');
    inspection.build.artifact = await describeArtifact(context, inspection.build.outputDir);
  }

  const envExample = (await context.readText(relative(input, '.env.example'))) ?? '';
  const env = readDotenv(envExample);
  const queue = env.get('QUEUE_CONNECTION');
  if (queue && !['sync', 'null'].includes(queue)) {
    inspection.background.workers.push({
      kind: 'setting',
      path: relative(input, '.env.example'),
      detail: `QUEUE_CONNECTION=${queue}`,
    });
  }
  if (getDependency(input.manifests, 'composer', 'laravel/horizon')) {
    inspection.background.workers.push({
      kind: 'dependency',
      path: input.manifests.php?.file ?? '',
      detail: 'laravel/horizon',
    });
  }
  const broadcast = env.get('BROADCAST_CONNECTION') ?? env.get('BROADCAST_DRIVER');
  if (broadcast === 'reverb' || getDependency(input.manifests, 'composer', 'laravel/reverb')) {
    inspection.background.websockets.push({
      kind: 'setting',
      path: relative(input, '.env.example'),
      detail: 'Laravel Reverb',
    });
  }
  for (const file of ['routes/console.php', 'app/Console/Kernel.php']) {
    const path = relative(input, file);
    const text = await context.readText(path);
    if (text !== null && /Schedule::|->schedule\(|\$schedule->/.test(text)) {
      inspection.background.scheduledTasks.push({
        kind: 'content',
        path,
        detail: 'task scheduler',
      });
    }
  }
  if (
    !context.inventory.hasFile(relative(input, 'artisan')) ||
    !context.inventory.hasFile(relative(input, 'public/index.php'))
  ) {
    inspection.missing.push(explain('missing.laravel-entry'));
  }
}

export async function inspectSymfony(input: InspectorInput, inspection: Inspection): Promise<void> {
  const publicDir = relative(input, 'public');
  setServer(inspection, 'per-request', 'confirmed', 'symfony.server', {}, [
    { kind: 'file', path: relative(input, 'public/index.php') },
  ]);
  inspection.webRoot = publicDir;
  inspection.static.status = 'not-possible';
  inspection.static.blockers.push(explain('php.blocker.dynamic'));
  inspection.routing.spaFallback = 'not-required';
  inspection.build.required = true;
  inspection.build.command = 'composer install --no-dev --optimize-autoloader';
  for (const name of SYMFONY_EXTENSIONS) {
    addExtension(inspection, name, 'likely', [
      {
        kind: 'dependency',
        path: input.manifests.php?.file ?? '',
        detail: 'symfony/framework-bundle',
      },
    ]);
  }
  composerExtensions(input, inspection);
  await rewriteRules(input, inspection, publicDir);
  inspection.writableStorage.push({ kind: 'directory', path: relative(input, 'var') });
  for (const name of ['symfony/messenger', 'symfony/scheduler']) {
    if (getDependency(input.manifests, 'composer', name)) {
      const target = name.endsWith('scheduler')
        ? inspection.background.scheduledTasks
        : inspection.background.workers;
      target.push({ kind: 'dependency', path: input.manifests.php?.file ?? '', detail: name });
    }
  }
}

export async function inspectPlainPhp(
  input: InspectorInput,
  inspection: Inspection,
): Promise<void> {
  const { context } = input;
  const usesPublic =
    context.inventory.hasFile(relative(input, 'public/index.php')) &&
    !context.inventory.hasFile(relative(input, 'index.php'));
  const webRoot = usesPublic ? relative(input, 'public') : input.root;
  setServer(inspection, 'per-request', 'confirmed', 'php.server', {}, [
    { kind: 'file', path: joinPath(webRoot, 'index.php') },
  ]);
  inspection.webRoot = webRoot;
  inspection.static.status = 'not-possible';
  inspection.static.blockers.push(explain('php.blocker.dynamic'));
  inspection.routing.spaFallback = 'not-required';
  inspection.build.required = input.manifests.php !== null;
  if (input.manifests.php)
    inspection.build.command = 'composer install --no-dev --optimize-autoloader';
  composerExtensions(input, inspection);
  await codeExtensions(input, inspection);
  await rewriteRules(input, inspection, webRoot);

  const theme = await context.readText(relative(input, 'style.css'));
  if (theme !== null && /Theme Name\s*:/i.test(theme))
    inspection.missing.push(explain('missing.wordpress-core'));
}
