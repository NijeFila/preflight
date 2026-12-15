import { explain } from '../i18n/messages.js';
import { getDependency } from '../manifests/manifests.js';
import { stripHashComments, stripJsComments } from '../manifests/text.js';
import type { Evidence, FrameworkId } from '../report/types.js';
import { baseName, joinPath } from '../source/paths.js';
import { describeArtifact, fileNamesUnder, looksBuilt } from './artifact.js';
import {
  buildScript,
  configFiles,
  hasAnyDependency,
  hasFramework,
  JS_SOURCE_EXTENSIONS,
  readJsConfig,
  relative,
  setServer,
  type Inspection,
  type InspectorInput,
} from './inspection.js';

async function setOutput(
  input: InspectorInput,
  inspection: Inspection,
  outputDir: string,
): Promise<void> {
  inspection.build.outputDir = relative(input, outputDir);
  inspection.build.artifact = await describeArtifact(input.context, inspection.build.outputDir);
  inspection.webRoot = inspection.build.outputDir;
}

function staticBuild(
  inspection: Inspection,
  reason: Parameters<typeof setServer>[3],
  evidence?: Evidence[],
): void {
  setServer(inspection, 'none', 'likely', reason, {}, evidence);
  inspection.static.status = 'after-build';
  inspection.build.required = true;
}

const SPA_ROUTERS = [
  'react-router',
  'react-router-dom',
  '@tanstack/react-router',
  'wouter',
  'vue-router',
  '@angular/router',
  'svelte-spa-router',
  'preact-router',
  '@solidjs/router',
];
const HISTORY_ROUTING =
  /createBrowserRouter|<BrowserRouter|createWebHistory\s*\(|mode\s*:\s*['"]history['"]|createRootRoute|from\s+['"]wouter['"]/;
const HASH_ROUTING =
  /createHashRouter|<HashRouter|createWebHashHistory|withHashLocation|useHash\s*:\s*true|from\s+['"]svelte-spa-router['"]/;

/**
 * Single-page apps that route with the History API need the server to answer unknown paths
 * with index.html; hash-based routing does not.
 */
export async function inspectSpaRouting(
  input: InspectorInput,
  inspection: Inspection,
): Promise<void> {
  const router = hasAnyDependency(input.manifests, 'npm', SPA_ROUTERS);
  if (!router) {
    inspection.routing.spaFallback = 'not-required';
    return;
  }
  let history = false;
  let hash = false;
  for (const path of input.files.source([...JS_SOURCE_EXTENSIONS, 'vue', 'svelte'])) {
    const text = await input.context.readText(path);
    if (text === null) continue;
    if (HASH_ROUTING.test(text)) hash = true;
    if (HISTORY_ROUTING.test(text)) history = true;
  }
  const vueRouter = getDependency(input.manifests, 'npm', 'vue-router');
  const legacyVueRouterDefaultsToHash =
    vueRouter !== undefined && /^[\^~]?3\./.test(vueRouter.version) && !history;
  // When both kinds are used, as with a hash router for a desktop build, the web build may use the
  // history router, and a missing fallback breaks every deep link.
  if (history || (router === '@angular/router' && !hash))
    inspection.routing.spaFallback = 'required';
  else if (hash || legacyVueRouterDefaultsToHash) inspection.routing.spaFallback = 'not-required';
  else inspection.routing.spaFallback = 'unknown';

  if (
    inspection.routing.spaFallback !== 'not-required' &&
    (await hasFallbackConfig(input, inspection))
  ) {
    inspection.routing.spaFallback = 'configured';
  }
}

const FALLBACK_RULE = /index\.html/;

async function hasFallbackConfig(input: InspectorInput, inspection: Inspection): Promise<boolean> {
  const candidates = [
    'public/_redirects',
    'public/.htaccess',
    'static/_redirects',
    'static/.htaccess',
    '_redirects',
    '.htaccess',
  ].map((p) => relative(input, p));
  if (inspection.build.outputDir) {
    candidates.push(
      joinPath(inspection.build.outputDir, '_redirects'),
      joinPath(inspection.build.outputDir, '.htaccess'),
    );
  }
  for (const path of candidates) {
    const text = await input.context.readText(path);
    if (text !== null && FALLBACK_RULE.test(text)) return true;
  }
  return false;
}

export async function inspectSpa(input: InspectorInput, inspection: Inspection): Promise<void> {
  const { detection } = input;
  let outputDir: string;
  if (hasFramework(detection, 'create-react-app')) {
    outputDir = 'build';
  } else if (hasFramework(detection, 'vue-cli')) {
    const config = await readJsConfig(input, ['vue.config.js', 'vue.config.cjs', 'vue.config.mjs']);
    outputDir = (config && /\boutputDir\s*:\s*(['"])([^'"]+)\1/.exec(config.text)?.[2]) ?? 'dist';
  } else {
    const config = await readJsConfig(input, configFiles('vite.config'));
    outputDir = (config && /\boutDir\s*:\s*(['"])([^'"]+)\1/.exec(config.text)?.[2]) ?? 'dist';
  }
  inspection.build.command = buildScript(input);
  if (!inspection.build.command) inspection.missing.push(explain('missing.build-script'));
  staticBuild(inspection, 'spa.server.none');
  await setOutput(input, inspection, outputDir.replace(/^\.\//, ''));
  await inspectSpaRouting(input, inspection);
}

export async function inspectAngular(input: InspectorInput, inspection: Inspection): Promise<void> {
  const workspace = await input.context.readJson(relative(input, 'angular.json'));
  let outputDir = 'dist';
  let base = 'dist';
  let ssr = false;
  // Whether angular.json describes an application build; only without one do the installed
  // server packages decide.
  let describesBuild = false;
  if (typeof workspace === 'object' && workspace !== null) {
    const projects = (workspace as { projects?: Record<string, unknown> }).projects ?? {};
    type Target = { builder?: string; options?: Record<string, unknown> };
    for (const [name, project] of Object.entries(projects)) {
      const typed = project as {
        projectType?: string;
        architect?: { build?: Target };
        targets?: { build?: Target };
      };
      const build = typed.architect?.build ?? typed.targets?.build;
      // Libraries are built for other projects and published, not deployed.
      if (!build || typed.projectType === 'library' || /ng-packagr/.test(build.builder ?? ''))
        continue;
      const options = build.options ?? {};
      const configured = options.outputPath;
      const paths =
        typeof configured === 'object' && configured !== null
          ? (configured as { base?: unknown; browser?: unknown })
          : {};
      base =
        typeof configured === 'string'
          ? configured
          : typeof paths.base === 'string'
            ? paths.base
            : `dist/${name}`;
      const browser = typeof paths.browser === 'string' ? paths.browser : 'browser';
      const applicationBuilder = /:application$/.test(build.builder ?? '');
      outputDir = applicationBuilder && browser !== '' ? `${base}/${browser}` : base;
      ssr = options.ssr !== undefined && options.ssr !== false && options.outputMode !== 'static';
      describesBuild = true;
      break;
    }
  }
  inspection.build.command = buildScript(input) ?? 'ng build';
  if (
    ssr ||
    (!describesBuild &&
      (getDependency(input.manifests, 'npm', '@nguniversal/express-engine') ||
        getDependency(input.manifests, 'npm', '@angular/ssr')))
  ) {
    setServer(inspection, 'persistent', 'likely', 'angular.server.ssr', {}, [
      { kind: 'file', path: relative(input, 'angular.json'), detail: 'ssr' },
    ]);
    inspection.build.required = true;
    inspection.static.status = 'after-changes';
    inspection.static.changes.push(explain('angular.change.static-output'));
    inspection.server.startCommand = `node ${base}/server/server.mjs`;
    return;
  }
  staticBuild(inspection, 'spa.server.none');
  await setOutput(input, inspection, outputDir);
  await inspectSpaRouting(input, inspection);
}

/** The text with the object literal after `key:` removed, braces matched. */
function withoutBlock(text: string, key: string): string {
  const start = new RegExp(`\\b${key}\\s*:\\s*\\{`).exec(text);
  if (!start) return text;
  let depth = 0;
  for (let i = start.index + start[0].length - 1; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0)
      return text.slice(0, start.index) + text.slice(i + 1);
  }
  return text.slice(0, start.index);
}

export async function inspectNuxt(input: InspectorInput, inspection: Inspection): Promise<void> {
  const config = await readJsConfig(input, configFiles('nuxt.config'));
  const text = config?.text ?? '';
  const scripts = input.manifests.npm?.scripts ?? {};
  const nuxtVersion = getDependency(input.manifests, 'npm', 'nuxt')?.version ?? '';
  const legacy = /^[\^~]?2\./.test(nuxtVersion);
  // `routeRules` can turn server rendering off for some routes; only the top-level setting counts.
  const spa = /\bssr\s*:\s*false/.test(withoutBlock(text, 'routeRules'));
  const staticPreset =
    /preset\s*:\s*['"](static|github[-_]pages|[a-z-]+[-_]static)['"]/.test(text) ||
    /\btarget\s*:\s*['"]static['"]/.test(text);
  const buildUsesGenerate = /\bnuxi?\s+generate\b/.test(scripts.build ?? '');
  const serverFiles = input.files.sourceUnder('server', JS_SOURCE_EXTENSIONS);
  const configEvidence: Evidence[] = config ? [{ kind: 'setting', path: config.path }] : [];

  inspection.routing.serverRoutes.push(
    ...serverFiles.map((path) => ({ kind: 'api-route' as const, path })),
  );
  inspection.routing.spaFallback = spa ? 'required' : 'not-required';
  inspection.build.required = true;

  if (spa || staticPreset || buildUsesGenerate) {
    inspection.build.command = buildUsesGenerate
      ? `${input.run} build`
      : scripts.generate !== undefined
        ? `${input.run} generate`
        : 'nuxt generate';
    staticBuild(inspection, 'nuxt.server.generate', configEvidence);
    await setOutput(input, inspection, legacy ? 'dist' : '.output/public');
    for (const path of serverFiles) {
      inspection.static.blockers.push(
        explain('nuxt.blocker.server-route', { path }, [{ kind: 'file', path }]),
      );
    }
    if (serverFiles.length > 0) inspection.static.status = 'after-changes';
    return;
  }

  inspection.build.command = buildScript(input) ?? 'nuxt build';
  inspection.build.outputDir = relative(input, legacy ? '.nuxt' : '.output');
  inspection.server.startCommand = legacy ? 'nuxt start' : 'node .output/server/index.mjs';
  if (serverFiles.length > 0) {
    setServer(inspection, 'persistent', 'confirmed', 'nuxt.server.routes', {
      count: serverFiles.length,
    });
    inspection.static.status = 'not-possible';
    for (const path of serverFiles) {
      inspection.static.blockers.push(
        explain('nuxt.blocker.server-route', { path }, [{ kind: 'file', path }]),
      );
    }
  } else {
    setServer(inspection, 'persistent', 'likely', 'nuxt.server.default');
    inspection.static.status = 'after-changes';
    inspection.static.changes.push(explain('nuxt.change.generate'));
  }
}

const SVELTEKIT_ADAPTER = /@sveltejs\/adapter-([a-z-]+)/;

export async function inspectSvelteKit(
  input: InspectorInput,
  inspection: Inspection,
): Promise<void> {
  const config = await readJsConfig(input, configFiles('svelte.config'));
  const text = config?.text ?? '';
  const adapter =
    SVELTEKIT_ADAPTER.exec(text)?.[1] ??
    (hasAnyDependency(input.manifests, 'npm', ['@sveltejs/adapter-static']) ? 'static' : 'auto');
  const evidence: Evidence[] = config
    ? [{ kind: 'setting', path: config.path, detail: `adapter-${adapter}` }]
    : [];
  const routeFiles = input.files.sourceUnder('src', ['js', 'ts']);
  const serverEndpoints = routeFiles.filter((path) => /^\+server\.(js|ts)$/.test(baseName(path)));
  const serverLoads = routeFiles.filter((path) =>
    /^\+(page|layout)\.server\.(js|ts)$/.test(baseName(path)),
  );
  const hooks = routeFiles.filter((path) => /^hooks\.server\.(js|ts)$/.test(baseName(path)));
  inspection.routing.serverRoutes.push(
    ...serverEndpoints.map((path) => ({ kind: 'route-handler' as const, path })),
    ...serverLoads.map((path) => ({ kind: 'server-rendered-page' as const, path })),
  );
  inspection.build.command = buildScript(input) ?? 'vite build';
  inspection.build.required = true;

  if (adapter === 'static') {
    const pages = /\bpages\s*:\s*(['"])([^'"]+)\1/.exec(text)?.[2] ?? 'build';
    const fallback = /\bfallback\s*:\s*(['"])([^'"]+)\1/.exec(text)?.[2];
    staticBuild(inspection, 'sveltekit.server.static', evidence);
    await setOutput(input, inspection, pages);
    inspection.routing.spaFallback = fallback ? 'required' : 'not-required';
    let prerenderAll = false;
    for (const path of routeFiles.filter((p) => /^\+layout\.(js|ts)$/.test(baseName(p)))) {
      if (/export\s+const\s+prerender\s*=\s*true/.test((await input.context.readText(path)) ?? ''))
        prerenderAll = true;
    }
    if (!prerenderAll && !fallback)
      inspection.static.changes.push(explain('sveltekit.change.prerender'));
    for (const path of serverEndpoints) {
      const source = (await input.context.readText(path)) ?? '';
      if (/export\s+(?:async\s+)?(?:function|const)\s+(POST|PUT|PATCH|DELETE)\b/.test(source)) {
        inspection.static.blockers.push(
          explain('sveltekit.blocker.endpoint', { path }, [{ kind: 'file', path }]),
        );
      }
    }
    if (inspection.static.blockers.length > 0 || inspection.static.changes.length > 0)
      inspection.static.status = 'after-changes';
    return;
  }

  if (adapter === 'node') {
    const out =
      /\bout\s*:\s*(['"])([^'"]+)\1/.exec(text)?.[2]?.replace(/^\.\/|\/$/g, '') ?? 'build';
    setServer(inspection, 'persistent', 'confirmed', 'sveltekit.server.node', {}, evidence);
    inspection.server.startCommand = `node ${out}`;
    inspection.build.outputDir = relative(input, out);
  } else {
    const hasServerCode = serverEndpoints.length + serverLoads.length + hooks.length > 0;
    setServer(
      inspection,
      hasServerCode ? 'persistent' : 'unknown',
      hasServerCode ? 'likely' : 'possible',
      'sveltekit.server.adapter',
      { adapter },
      evidence,
    );
    inspection.static.changes.push(explain('sveltekit.change.adapter', { adapter }));
  }
  inspection.static.status =
    serverEndpoints.length + serverLoads.length + hooks.length > 0
      ? 'not-possible'
      : 'after-changes';
  if (inspection.static.status === 'not-possible') {
    for (const path of [...serverEndpoints, ...serverLoads, ...hooks]) {
      inspection.static.blockers.push(
        explain('sveltekit.blocker.server-file', { path }, [{ kind: 'file', path }]),
      );
    }
  } else {
    inspection.static.changes.push(explain('sveltekit.change.adapter-static'));
  }
}

export async function inspectAstro(input: InspectorInput, inspection: Inspection): Promise<void> {
  const config = await readJsConfig(input, configFiles('astro.config'));
  const text = config?.text ?? '';
  const output = /\boutput\s*:\s*(['"])(server|hybrid|static)\1/.exec(text)?.[2] ?? 'static';
  const adapter = /@astrojs\/(node|vercel|netlify|cloudflare)/.exec(text)?.[1] ?? null;
  const outDir = /\boutDir\s*:\s*(['"])([^'"]+)\1/.exec(text)?.[2]?.replace(/^\.\//, '') ?? 'dist';
  const pageFiles = input.files.sourceUnder('src/pages', ['astro', 'js', 'ts', 'md', 'mdx']);
  const onDemand: string[] = [];
  for (const path of pageFiles) {
    if (/export\s+const\s+prerender\s*=\s*false/.test((await input.context.readText(path)) ?? ''))
      onDemand.push(path);
  }
  inspection.routing.serverRoutes.push(
    ...onDemand.map((path) => ({ kind: 'server-rendered-page' as const, path })),
  );
  inspection.routing.spaFallback = 'not-required';
  inspection.build.command = buildScript(input) ?? 'astro build';
  inspection.build.required = true;
  const evidence: Evidence[] = config
    ? [{ kind: 'setting', path: config.path, detail: `output: '${output}'` }]
    : [];

  if (output === 'server' || (adapter !== null && onDemand.length > 0)) {
    setServer(
      inspection,
      'persistent',
      'confirmed',
      'astro.server.on-demand',
      { adapter: adapter ?? '-' },
      evidence,
    );
    if (adapter === 'node') inspection.server.startCommand = `node ${outDir}/server/entry.mjs`;
    inspection.build.outputDir = relative(input, outDir);
    inspection.static.status =
      onDemand.length > 0 || output === 'server' ? 'not-possible' : 'after-changes';
    inspection.static.blockers.push(
      ...onDemand.map((path) =>
        explain('astro.blocker.on-demand', { path }, [{ kind: 'file', path }]),
      ),
    );
    if (output === 'server' && onDemand.length === 0)
      inspection.static.blockers.push(explain('astro.blocker.server-output'));
    return;
  }
  staticBuild(inspection, 'astro.server.static', evidence);
  await setOutput(input, inspection, outDir);
}

export async function inspectGatsby(input: InspectorInput, inspection: Inspection): Promise<void> {
  const functions = input.files.sourceUnder('src/api', JS_SOURCE_EXTENSIONS);
  const ssrPages: string[] = [];
  for (const path of input.files.sourceUnder('src/pages', JS_SOURCE_EXTENSIONS)) {
    if (
      /export\s+(?:async\s+)?function\s+getServerData\b/.test(
        (await input.context.readText(path)) ?? '',
      )
    )
      ssrPages.push(path);
  }
  const gatsbyNode = await readJsConfig(input, configFiles('gatsby-node'));
  const deferred = gatsbyNode !== null && /\bdefer\s*:\s*true/.test(gatsbyNode.text);
  inspection.routing.serverRoutes.push(
    ...functions.map((path) => ({ kind: 'server-function' as const, path })),
    ...ssrPages.map((path) => ({ kind: 'server-rendered-page' as const, path })),
  );
  inspection.routing.spaFallback = 'not-required';
  inspection.build.command = buildScript(input) ?? 'gatsby build';
  inspection.build.required = true;

  const blockers = [
    ...functions.map((path) =>
      explain('gatsby.blocker.function', { path }, [{ kind: 'file', path }]),
    ),
    ...ssrPages.map((path) => explain('gatsby.blocker.ssr', { path }, [{ kind: 'file', path }])),
    ...(deferred
      ? [
          explain('gatsby.blocker.dsg', { path: gatsbyNode.path }, [
            { kind: 'file', path: gatsbyNode.path },
          ]),
        ]
      : []),
  ];
  if (blockers.length > 0) {
    setServer(inspection, 'persistent', 'confirmed', 'gatsby.server.features', {
      count: blockers.length,
    });
    inspection.static.status = 'not-possible';
    inspection.static.blockers.push(...blockers);
    inspection.build.outputDir = relative(input, 'public');
    return;
  }
  staticBuild(inspection, 'gatsby.server.static');
  await setOutput(input, inspection, 'public');
}

const ROUTE_ACTION = /export\s+(?:async\s+)?function\s+action\b|export\s+const\s+action\s*=/;
const ROUTE_LOADER = /export\s+(?:async\s+)?function\s+loader\b|export\s+const\s+loader\s*=/;

/**
 * React Router in framework mode and its predecessor Remix. Both render on a Node.js server by
 * default; with `ssr: false` they build a single-page app into `build/client`. Route modules that
 * export a `loader` or an `action` run code on the server for every request.
 */
export async function inspectReactRouter(
  input: InspectorInput,
  inspection: Inspection,
  framework: 'react-router' | 'remix',
): Promise<void> {
  const classicRemix =
    framework === 'remix' &&
    input.context.inventory.firstFile(input.root, configFiles('remix.config')) !== undefined;
  const config = classicRemix
    ? null
    : await readJsConfig(
        input,
        configFiles(framework === 'remix' ? 'vite.config' : 'react-router.config'),
      );
  const text = config?.text ?? '';
  const spaMode = /\bssr\s*:\s*false\b/.test(text);
  const prerender = /\bprerender\s*[:(]/.test(text);
  const configured = /\bbuildDirectory\s*:\s*(['"])([^'"]+)\1/.exec(text)?.[2];
  const buildDirectory = (configured !== undefined ? withinRoot(configured) : null) || 'build';
  const evidence: Evidence[] = config
    ? [{ kind: 'setting', path: config.path, detail: `ssr: ${spaMode ? 'false' : 'true'}` }]
    : [];

  const loaders: string[] = [];
  const actions: string[] = [];
  for (const path of input.files.sourceUnder('app', JS_SOURCE_EXTENSIONS)) {
    if (/\.client\.[^/]+$/.test(path)) continue;
    const source = stripJsComments((await input.context.readText(path)) ?? '');
    if (ROUTE_ACTION.test(source)) actions.push(path);
    else if (ROUTE_LOADER.test(source)) loaders.push(path);
  }
  inspection.routing.serverRoutes.push(
    ...loaders.map((path) => ({ kind: 'server-rendered-page' as const, path })),
    ...actions.map((path) => ({ kind: 'server-action' as const, path })),
  );
  const cli =
    framework === 'react-router'
      ? 'react-router build'
      : classicRemix
        ? 'remix build'
        : 'remix vite:build';
  inspection.build.command = buildScript(input) ?? cli;
  inspection.build.required = true;

  if (spaMode) {
    staticBuild(inspection, 'react-router.server.spa', evidence);
    await setOutput(input, inspection, `${buildDirectory}/client`);
    inspection.routing.spaFallback = (await hasFallbackConfig(input, inspection))
      ? 'configured'
      : 'required';
    // Loaders are allowed in SPA mode only for routes that are prerendered at build time.
    const serverOnly = prerender ? actions : [...actions, ...loaders];
    for (const path of serverOnly) {
      inspection.static.blockers.push(
        explain('react-router.blocker.spa-export', { path }, [{ kind: 'file', path }]),
      );
    }
    if (serverOnly.length > 0) inspection.static.status = 'after-changes';
    return;
  }

  // The server answers every route itself.
  inspection.routing.spaFallback = 'not-required';
  const scripts = input.manifests.npm?.scripts ?? {};
  const serve = framework === 'react-router' ? 'react-router-serve' : 'remix-serve';
  inspection.server.startCommand =
    scripts.start !== undefined
      ? `${input.run} start`
      : classicRemix
        ? `${serve} build/index.js`
        : `${serve} ./${buildDirectory}/server/index.js`;
  inspection.build.outputDir = relative(input, buildDirectory);
  const serverCode = loaders.length + actions.length;
  setServer(
    inspection,
    'persistent',
    serverCode > 0 ? 'confirmed' : 'likely',
    'react-router.server.ssr',
    { framework: framework === 'remix' ? 'Remix' : 'React Router' },
    evidence,
  );
  if (serverCode > 0) {
    inspection.static.status = 'not-possible';
    for (const path of [...loaders, ...actions]) {
      inspection.static.blockers.push(
        explain('react-router.blocker.server-export', { path }, [{ kind: 'file', path }]),
      );
    }
  } else {
    inspection.static.status = 'after-changes';
    inspection.static.changes.push(
      explain(classicRemix ? 'react-router.change.remix-vite' : 'react-router.change.spa-mode', {
        config: config?.path ?? relative(input, 'react-router.config.ts'),
      }),
    );
  }
}

export async function inspectDocusaurus(
  input: InspectorInput,
  inspection: Inspection,
): Promise<void> {
  const config = await readJsConfig(input, configFiles('docusaurus.config'));
  const build = input.manifests.npm?.scripts.build ?? '';
  const outDir =
    /\bdocusaurus\s+build\b[^&;|]*?--out-dir[\s=](['"]?)([^\s'"&;|]+)\1/.exec(build)?.[2] ??
    'build';
  inspection.build.command = buildScript(input) ?? 'docusaurus build';
  inspection.routing.spaFallback = 'not-required';
  staticBuild(
    inspection,
    'ssg.server.none',
    config ? [{ kind: 'file', path: config.path }] : undefined,
  );
  await setOutput(input, inspection, withinRoot(outDir) || 'build');
}

/** Joins relative folder names and returns null when the result would leave the app root. */
function withinRoot(...parts: string[]): string | null {
  const segments: string[] = [];
  for (const segment of parts.join('/').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (segments.length === 0) return null;
      segments.pop();
    } else segments.push(segment);
  }
  return segments.join('/');
}

/**
 * VitePress builds the folder given to `vitepress build` (often `docs`) into
 * `<folder>/.vitepress/dist`, or into `outDir` from its config, which is relative to that folder.
 */
export async function inspectVitePress(
  input: InspectorInput,
  inspection: Inspection,
): Promise<void> {
  const scripts = input.manifests.npm?.scripts ?? {};
  const named = Object.entries(scripts).sort(([a], [b]) =>
    a === 'build' ? -1 : b === 'build' ? 1 : a.localeCompare(b),
  );
  let siteDir: string | null = null;
  let command: string | null = null;
  for (const [name, script] of named) {
    const match = /\bvitepress\s+build(?:\s+([^\s&;|-][^\s&;|]*))?/.exec(script);
    if (!match) continue;
    siteDir = withinRoot(match[1] ?? '.');
    command = `${input.run} ${name}`;
    break;
  }
  if (siteDir === null) {
    siteDir =
      ['', 'docs', 'src'].find((dir) =>
        input.context.inventory.directories.has(
          relative(input, withinRoot(dir, '.vitepress') ?? ''),
        ),
      ) ?? '';
  }
  const config = await readJsConfig(
    input,
    ['js', 'mjs', 'ts', 'mts', 'cjs', 'cts'].map(
      (ext) => withinRoot(siteDir, '.vitepress', `config.${ext}`) ?? '',
    ),
  );
  const configured = config ? /\boutDir\s*:\s*(['"])([^'"]+)\1/.exec(config.text)?.[2] : undefined;
  const outDir =
    (configured !== undefined ? withinRoot(siteDir, configured) : null) ??
    withinRoot(siteDir, '.vitepress/dist') ??
    '.vitepress/dist';
  inspection.build.command = command ?? `npx vitepress build${siteDir ? ` ${siteDir}` : ''}`;
  inspection.routing.spaFallback = 'not-required';
  staticBuild(
    inspection,
    'ssg.server.none',
    config ? [{ kind: 'file', path: config.path }] : undefined,
  );
  await setOutput(input, inspection, outDir);
}

export async function inspectEleventy(
  input: InspectorInput,
  inspection: Inspection,
): Promise<void> {
  const config = await readJsConfig(input, [
    'eleventy.config.js',
    'eleventy.config.mjs',
    'eleventy.config.cjs',
    'eleventy.config.ts',
    '.eleventy.js',
    '.eleventy.cjs',
  ]);
  const output = config ? /\boutput\s*:\s*(['"])([^'"]+)\1/.exec(config.text)?.[2] : undefined;
  inspection.build.command = buildScript(input) ?? 'npx @11ty/eleventy';
  inspection.routing.spaFallback = 'not-required';
  staticBuild(
    inspection,
    'ssg.server.none',
    config ? [{ kind: 'file', path: config.path }] : undefined,
  );
  await setOutput(input, inspection, (output ?? '_site').replace(/^\.\//, ''));
}

export async function inspectHugo(input: InspectorInput, inspection: Inspection): Promise<void> {
  const configPath = input.context.inventory.firstFile(input.root, [
    'hugo.toml',
    'hugo.yaml',
    'hugo.yml',
    'hugo.json',
    'config.toml',
    'config.yaml',
    'config.yml',
  ]);
  const text = configPath ? ((await input.context.readText(configPath)) ?? '') : '';
  const publishDir =
    /publishDir\s*[:=]\s*["']?([^"'\s]+)/.exec(stripHashComments(text))?.[1] ?? 'public';
  inspection.build.command = 'hugo --minify';
  inspection.buildRuntime = 'hugo';
  inspection.routing.spaFallback = 'not-required';
  staticBuild(
    inspection,
    'ssg.server.none',
    configPath ? [{ kind: 'file', path: configPath }] : undefined,
  );
  await setOutput(input, inspection, publishDir);
}

export async function inspectJekyll(input: InspectorInput, inspection: Inspection): Promise<void> {
  const configPath = relative(input, '_config.yml');
  const text = (await input.context.readText(configPath)) ?? '';
  const destination = /^destination\s*:\s*["']?([^"'\s#]+)/m.exec(text)?.[1] ?? '_site';
  inspection.build.command = input.context.inventory.hasFile(relative(input, 'Gemfile'))
    ? 'bundle exec jekyll build'
    : 'jekyll build';
  inspection.buildRuntime = 'ruby';
  inspection.routing.spaFallback = 'not-required';
  staticBuild(inspection, 'ssg.server.none', [{ kind: 'file', path: configPath }]);
  await setOutput(input, inspection, destination.replace(/^\.\//, ''));
}

/** A folder of hand-written pages or a prepared build: deployable as it is. */
export async function inspectStaticFiles(
  input: InspectorInput,
  inspection: Inspection,
): Promise<FrameworkId | null> {
  const artifact = await describeArtifact(input.context, input.root);
  inspection.build.required = false;
  inspection.build.artifact = artifact;
  inspection.build.outputDir = input.root;
  inspection.webRoot = input.root;
  inspection.static.status = 'ready';
  setServer(inspection, 'none', 'confirmed', 'static.server.none');
  const built = looksBuilt(artifact, fileNamesUnder(input.context, input.root));
  const htmlPages = [...input.context.inventory.filesUnder(input.root)].filter((f) =>
    /\.html?$/.test(f.path),
  ).length;
  if (built && htmlPages <= 1) {
    const bundles = input.files.all.filter((path) => /\.m?js$/.test(path)).slice(0, 50);
    let clientRouting = false;
    for (const path of bundles) {
      if (
        /history\.pushState|createBrowserHistory|createWebHistory/.test(
          (await input.context.readText(path)) ?? '',
        )
      )
        clientRouting = true;
    }
    inspection.routing.spaFallback = clientRouting ? 'required' : 'unknown';
    if (await hasFallbackConfig(input, inspection)) {
      inspection.routing.spaFallback = clientRouting
        ? 'configured'
        : inspection.routing.spaFallback;
    }
  } else {
    inspection.routing.spaFallback = 'not-required';
  }
  return built ? (artifact?.generator ?? null) : null;
}
