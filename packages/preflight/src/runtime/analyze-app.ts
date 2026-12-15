import type { AnalysisContext } from '../context.js';
import { AppFiles } from '../detect/app-files.js';
import { detectFrameworks, type Detection } from '../detect/detect.js';
import { explain } from '../i18n/messages.js';
import { readManifests, type ManifestFacts } from '../manifests/manifests.js';
import type {
  AppReport,
  AppRole,
  DetectedFramework,
  FrameworkId,
  RuntimeName,
} from '../report/types.js';
import { joinPath } from '../source/paths.js';
import {
  inspectAngular,
  inspectAstro,
  inspectDocusaurus,
  inspectEleventy,
  inspectGatsby,
  inspectHugo,
  inspectJekyll,
  inspectNuxt,
  inspectReactRouter,
  inspectSpa,
  inspectStaticFiles,
  inspectSvelteKit,
  inspectVitePress,
} from './frontend.js';
import { newInspection, type Inspection, type InspectorInput } from './inspection.js';
import { inspectNext } from './nextjs.js';
import {
  inspectLaravel,
  inspectPlainPhp,
  inspectSymfony,
  inspectWordPress,
  readWordPressVersion,
} from './php.js';
import { deriveRequirements, type DeployableSize } from './requirements.js';
import {
  backgroundFromProcfile,
  inspectCompiledServer,
  inspectContainerOnly,
  inspectNodeServer,
  inspectPython,
  inspectRails,
} from './servers.js';
import {
  detectBackgroundDependencies,
  detectEnvironment,
  detectProviders,
  detectServices,
} from './services.js';
import { collectRuntimeVersions } from './versions.js';

const NODE_SERVERS = new Set<FrameworkId>([
  'express',
  'fastify',
  'koa',
  'hono',
  'nestjs',
  'node-http',
]);
const PYTHON_APPS = new Set<FrameworkId>(['django', 'flask', 'fastapi', 'python']);
const GO_SERVERS = new Set<FrameworkId>(['gin', 'echo', 'fiber', 'chi', 'go-http']);
const RUST_SERVERS = new Set<FrameworkId>(['actix-web', 'axum', 'rocket', 'warp']);
const SPA_FRAMEWORKS = new Set<FrameworkId>([
  'react',
  'vue',
  'svelte',
  'vite',
  'create-react-app',
  'vue-cli',
]);
const DEPLOYABLE_ROLES = new Set(['cms', 'meta-framework', 'static-site-generator', 'backend']);

const NPM_LOCKFILES: readonly [string, string][] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
];
const OTHER_LOCKFILES: readonly [string, string][] = [
  ['composer.lock', 'composer'],
  ['poetry.lock', 'poetry'],
  ['uv.lock', 'uv'],
  ['Pipfile.lock', 'pipenv'],
  ['go.sum', 'go'],
  ['Cargo.lock', 'cargo'],
  ['Gemfile.lock', 'bundler'],
];

function npmClient(
  context: AnalysisContext,
  manifests: ManifestFacts,
  directories: readonly string[],
): string | null {
  const declared = manifests.npm?.packageManager
    ? /^([a-z]+)@/.exec(manifests.npm.packageManager)?.[1]
    : undefined;
  if (declared) return declared;
  for (const directory of directories) {
    for (const [file, client] of NPM_LOCKFILES)
      if (context.inventory.hasFile(joinPath(directory, file))) return client;
  }
  return null;
}

function otherManager(
  context: AnalysisContext,
  root: string,
  manifests: ManifestFacts,
): string | null {
  for (const [file, manager] of OTHER_LOCKFILES)
    if (context.inventory.hasFile(joinPath(root, file))) return manager;
  if (manifests.php) return 'composer';
  if (manifests.python) return 'pip';
  return null;
}

async function inspectByFramework(
  input: InspectorInput,
  inspection: Inspection,
  detection: Detection,
): Promise<{ language: RuntimeName | null; builtBy: FrameworkId | null }> {
  const primary = detection.primary;
  const framework = (id: FrameworkId | null): DetectedFramework | undefined =>
    detection.frameworks.find((f) => f.id === id);
  const has = (id: FrameworkId): boolean => detection.frameworks.some((f) => f.id === id);
  let language: RuntimeName | null = null;
  let builtBy: FrameworkId | null = null;

  switch (primary) {
    case 'wordpress':
      await inspectWordPress(input, inspection);
      break;
    case 'laravel':
      await inspectLaravel(input, inspection);
      break;
    case 'symfony':
      await inspectSymfony(input, inspection);
      break;
    case 'php':
      await inspectPlainPhp(input, inspection);
      break;
    case 'nextjs':
      await inspectNext(input, inspection);
      language = 'node';
      break;
    case 'nuxt':
      await inspectNuxt(input, inspection);
      language = 'node';
      break;
    case 'sveltekit':
      await inspectSvelteKit(input, inspection);
      language = 'node';
      break;
    case 'astro':
      await inspectAstro(input, inspection);
      language = 'node';
      break;
    case 'gatsby':
      await inspectGatsby(input, inspection);
      language = 'node';
      break;
    case 'react-router':
    case 'remix':
      await inspectReactRouter(input, inspection, primary);
      language = 'node';
      break;
    case 'angular':
      await inspectAngular(input, inspection);
      language = 'node';
      break;
    case 'eleventy':
      await inspectEleventy(input, inspection);
      break;
    case 'docusaurus':
      await inspectDocusaurus(input, inspection);
      break;
    case 'vitepress':
      await inspectVitePress(input, inspection);
      break;
    case 'hugo':
      await inspectHugo(input, inspection);
      break;
    case 'jekyll':
      await inspectJekyll(input, inspection);
      break;
    case 'static-html':
      builtBy = await inspectStaticFiles(input, inspection);
      break;
    case 'docker':
      inspectContainerOnly(input, inspection);
      break;
    case 'rails': {
      const rails = framework('rails');
      if (rails) await inspectRails(input, inspection, rails);
      language = 'ruby';
      break;
    }
    case null:
      break;
    default: {
      const detected = framework(primary);
      if (!detected) break;
      if (NODE_SERVERS.has(primary)) {
        await inspectNodeServer(input, inspection, detected);
        language = 'node';
      } else if (PYTHON_APPS.has(primary)) {
        await inspectPython(input, inspection, primary === 'python' ? null : detected);
        language = 'python';
      } else if (GO_SERVERS.has(primary)) {
        inspectCompiledServer(input, inspection, detected, 'go');
        language = 'go';
      } else if (RUST_SERVERS.has(primary)) {
        inspectCompiledServer(input, inspection, detected, 'rust');
        language = 'rust';
      } else if (SPA_FRAMEWORKS.has(primary)) {
        await inspectSpa(input, inspection);
      }
    }
  }
  if (primary === null && detection.ambiguities.length === 0 && has('docker'))
    inspectContainerOnly(input, inspection);
  return { language, builtBy };
}

function classify(
  manifests: ManifestFacts,
  detection: Detection,
  builtBy: FrameworkId | null,
  hasIndexPage: boolean,
  isWorkspaceRoot: boolean,
): AppRole {
  if (detection.primary === 'static-html') return builtBy ? 'build-output' : 'static-site';
  const primaryRole = detection.frameworks.find((f) => f.id === detection.primary)?.role;
  const npm = manifests.npm;
  const deployableRole = primaryRole !== undefined && DEPLOYABLE_ROLES.has(primaryRole);
  if (isWorkspaceRoot && !deployableRole && !hasIndexPage) return 'workspace';
  if (npm && !deployableRole && !hasIndexPage && npm.scripts.start === undefined) {
    const publishes = npm.hasExports || npm.main !== null || npm.hasBin;
    if (publishes || detection.frameworks.length === 0) return 'library';
  }
  if (detection.primary !== null) return 'application';
  return 'unknown';
}

function missingInformation(
  context: AnalysisContext,
  root: string,
  manifests: ManifestFacts,
  files: AppFiles,
  detection: Detection,
  directories: readonly string[],
  role: AppRole,
): ReturnType<typeof explain>[] {
  const missing = manifests.unreadable.map((path) =>
    explain('missing.unreadable-manifest', { path }, [{ kind: 'file', path }]),
  );
  const hasAnyManifest =
    manifests.npm ??
    manifests.php ??
    manifests.python ??
    manifests.go ??
    manifests.cargo ??
    manifests.ruby ??
    manifests.dockerfile;
  // The top of a monorepo needs no manifest of its own; its applications are analyzed separately.
  if (!hasAnyManifest && role !== 'workspace') {
    const frontendSources = files.source(['jsx', 'tsx', 'vue', 'svelte', 'ts', 'js']).length;
    if (detection.primary === null && frontendSources > 0)
      missing.push(explain('missing.package-json', { count: frontendSources }));
    else if (detection.primary === null) missing.push(explain('missing.nothing-recognized'));
  }
  if (
    manifests.npm &&
    Object.keys(manifests.npm.scripts).length + detection.frameworks.length > 0
  ) {
    const hasLock = directories.some((directory) =>
      NPM_LOCKFILES.some(([file]) => context.inventory.hasFile(joinPath(directory, file))),
    );
    if (!hasLock) missing.push(explain('missing.lockfile', { file: manifests.npm.file }));
  }
  if (manifests.php && !context.inventory.hasFile(joinPath(root, 'composer.lock'))) {
    missing.push(explain('missing.lockfile', { file: manifests.php.file }));
  }
  for (const ambiguity of detection.ambiguities) missing.push(ambiguity.explanation);
  return missing;
}

/** Everything the engine can tell about one application root. */
export async function analyzeApp(
  context: AnalysisContext,
  root: string,
  nestedRoots: readonly string[],
  monorepoTop: string | null,
): Promise<AppReport> {
  const manifests = await readManifests(context, root);
  const files = new AppFiles(root, context.inventory, nestedRoots);
  const detection = await detectFrameworks(context, manifests, files);
  const directories = monorepoTop !== null && monorepoTop !== root ? [root, monorepoTop] : [root];
  const client = npmClient(context, manifests, directories);
  const input: InspectorInput = {
    context,
    root,
    manifests,
    files,
    detection,
    run: `${client ?? 'npm'} run`,
  };
  const inspection = newInspection();
  const hasIndexPage =
    context.inventory.firstFile(root, ['index.html', 'index.htm', 'index.php']) !== undefined;

  const isWorkspaceRoot = monorepoTop === root && nestedRoots.length > 0;
  const preliminaryRole = classify(manifests, detection, null, hasIndexPage, isWorkspaceRoot);
  let language: RuntimeName | null = null;
  let builtBy: FrameworkId | null = null;
  if (preliminaryRole !== 'library' && preliminaryRole !== 'workspace') {
    ({ language, builtBy } = await inspectByFramework(input, inspection, detection));
  }
  const role = classify(manifests, detection, builtBy, hasIndexPage, isWorkspaceRoot);

  if (role === 'library' || role === 'workspace') {
    inspection.server.execution = 'none';
    inspection.server.reasons.push(
      explain(role === 'library' ? 'library.not-deployable' : 'workspace.not-deployable'),
    );
  }

  detectBackgroundDependencies(manifests, inspection);
  await backgroundFromProcfile(input, inspection);
  const services = await detectServices(input, inspection);
  const environment = await detectEnvironment(input);
  const providers = await detectProviders(input);
  const runtimes = await collectRuntimeVersions(context, manifests, monorepoTop);

  if (detection.primary === 'wordpress') {
    const wordpress = await readWordPressVersion(input);
    const framework = detection.frameworks.find((f) => f.id === 'wordpress');
    if (wordpress && framework) {
      framework.version = wordpress.version;
      if (wordpress.php && !runtimes.some((r) => r.runtime === 'php')) {
        runtimes.push({
          runtime: 'php',
          range: `>=${wordpress.php}`,
          phase: 'runtime',
          source: wordpress.path,
        });
      }
    }
    if (!services.some((s) => s.kind === 'database')) {
      services.push({
        kind: 'database',
        engine: 'mysql',
        certainty: 'confirmed',
        evidence: [
          {
            kind: 'file',
            path: wordpress?.path ?? joinPath(root, 'wp-config.php'),
            detail: `MySQL ${wordpress?.mysql ?? ''}`.trim(),
          },
        ],
      });
    }
  }

  const persistentNode = inspection.server.execution === 'persistent' && language === 'node';
  if (persistentNode && !runtimes.some((r) => r.runtime === 'node')) {
    runtimes.push({
      runtime: 'node',
      range: null,
      phase: 'runtime',
      source: manifests.npm?.file ?? root,
    });
  }
  if (inspection.buildRuntime === 'hugo')
    runtimes.push({ runtime: 'hugo', range: null, phase: 'build', source: root });
  for (const version of runtimes) {
    const buildOnly =
      version.runtime === 'hugo' ||
      (version.runtime === 'ruby' && language !== 'ruby') ||
      (version.runtime === 'node' && !persistentNode && (inspection.build.required ?? false));
    version.phase = buildOnly ? 'build' : 'runtime';
  }

  let size: DeployableSize | null = null;
  if (role !== 'library' && role !== 'workspace') {
    const artifact = inspection.build.artifact;
    if (artifact) size = { files: artifact.files, bytes: artifact.bytes, path: artifact.path };
    else if (inspection.build.required !== true || inspection.server.execution !== 'none') {
      let bytes = 0;
      for (const path of files.all) bytes += context.inventory.files.get(path)?.size ?? 0;
      size = { files: files.all.length, bytes, path: root };
    }
  }

  const requirements =
    role === 'library' || role === 'workspace' || role === 'unknown'
      ? []
      : deriveRequirements(inspection, runtimes, services, language, size);

  const missing = [
    ...inspection.missing,
    ...missingInformation(context, root, manifests, files, detection, directories, role),
  ];
  const container =
    manifests.dockerfile || manifests.compose
      ? {
          dockerfile: manifests.dockerfile?.file ?? null,
          compose: manifests.compose?.file ?? null,
          baseImages: manifests.dockerfile?.baseImages ?? [],
          services: manifests.compose?.services.map((s) => s.name) ?? [],
        }
      : null;

  return {
    root,
    name: manifests.npm?.name ?? null,
    role,
    frameworks: detection.frameworks,
    primary: detection.primary,
    ambiguities: detection.ambiguities,
    packageManager:
      [otherManager(context, root, manifests), client]
        .filter((m): m is string => m !== null)
        .join(' + ') || null,
    runtimes,
    build: inspection.build,
    server: inspection.server,
    static: inspection.static,
    routing: inspection.routing,
    services,
    environment,
    background: inspection.background,
    container,
    providers,
    webRoot: inspection.webRoot,
    requirements,
    missing,
  };
}
