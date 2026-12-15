import { explain } from '../i18n/messages.js';
import type { Evidence, ServerRoute } from '../report/types.js';
import { baseName, parentOf, relativeTo } from '../source/paths.js';
import { describeArtifact } from './artifact.js';
import {
  buildScript,
  configFiles,
  hasFramework,
  JS_SOURCE_EXTENSIONS,
  readJsConfig,
  relative,
  setServer,
  type Inspection,
  type InspectorInput,
} from './inspection.js';

const HTTP_METHOD = /\b(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\b/g;
const ROUTE_METHOD =
  /export\s+(?:async\s+)?function\s+(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\b|export\s+const\s+(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\s*=/g;
/** `export { handler as GET }` (NextAuth) and `export const { GET, POST } = handlers` (Auth.js). */
const EXPORT_LIST_OPEN = /export\s*(?:const\s*)?\{/g;
/** Export lists longer than this are not route handler exports. */
const MAX_EXPORT_LIST = 2000;
/** The name of a GET handler's first parameter, in function or arrow form. */
const GET_PARAMETER =
  /function\s+GET\s*\(\s*([A-Za-z_$][\w$]*)|\bGET\s*=\s*(?:async\s*)?\(?\s*([A-Za-z_$][\w$]*)/;

/** HTTP methods a route module exports, however it exports them. */
function routeMethods(text: string): string[] {
  const methods = new Set<string>();
  for (const match of text.matchAll(ROUTE_METHOD)) methods.add(match[1] ?? match[2] ?? '');
  // The closing brace is found by hand and remembered, so text full of unclosed lists is read once.
  let close = -1;
  for (const open of text.matchAll(EXPORT_LIST_OPEN)) {
    const start = open.index + open[0].length;
    if (close < start) close = text.indexOf('}', start);
    if (close === -1) break;
    if (close - start > MAX_EXPORT_LIST) continue;
    for (const method of text.slice(start, close).matchAll(HTTP_METHOD))
      methods.add(method[1] ?? '');
  }
  return [...methods].filter(Boolean);
}

/** A GET handler that reads its request, by whatever name it gives the parameter. */
function readsRequest(text: string): boolean {
  if (/\brequest\b|\bheaders\(\)|\bcookies\(\)/.test(text)) return true;
  const match = GET_PARAMETER.exec(text);
  const name = match?.[1] ?? match?.[2];
  return name !== undefined && new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\s*[.[]`).test(text);
}

/** A module whose first statement, after comments, is the 'use server' directive. */
function startsWithUseServer(text: string): boolean {
  let position = 0;
  for (;;) {
    while (position < text.length && /\s/.test(text.charAt(position))) position++;
    if (text.startsWith('//', position) || text.startsWith('/*', position)) {
      const block = text.startsWith('/*', position);
      const end = text.indexOf(block ? '*/' : '\n', position + 2);
      if (end === -1) return false;
      position = end + (block ? 2 : 1);
      continue;
    }
    return /^['"]use server['"]/.test(text.slice(position, position + 12));
  }
}

const INLINE_USE_SERVER = /\{\s*['"]use server['"]/;
const DYNAMIC_API = /from\s+['"]next\/headers['"]/;
const FORCE_DYNAMIC = /export\s+const\s+dynamic\s*=\s*['"]force-dynamic['"]/;
const FORCE_STATIC = /export\s+const\s+dynamic\s*=\s*['"](force-static|error)['"]/;
const REVALIDATE = /export\s+const\s+revalidate\s*=\s*([1-9]\d*)|revalidate\s*:\s*[1-9]\d*/;
const GET_SERVER_SIDE_PROPS = /export\s+(?:async\s+)?(?:function|const)\s+getServerSideProps\b/;
const FALLBACK_RUNTIME = /fallback\s*:\s*(?:true|['"]blocking['"])/;
const GENERATE_STATIC_PARAMS = /\bgenerateStaticParams\b/;
const NEXT_IMAGE = /from\s+['"]next\/image['"]/;

/**
 * Next.js can be deployed as static files (`output: 'export'`) or as a Node.js server. Server
 * Components alone do not need a server: they render at build time unless they use request-time
 * APIs. What forces a server is listed in the Next.js static-export documentation: route handlers
 * that read the request, API routes, middleware, Server Actions, dynamic rendering, ISR,
 * internationalized routing and image optimization (the last one can be switched off).
 */
export async function inspectNext(input: InspectorInput, inspection: Inspection): Promise<void> {
  const { context, root } = input;
  const config = await readJsConfig(input, configFiles('next.config'));
  const text = config?.text ?? '';
  const configEvidence = (detail: string): Evidence[] =>
    config ? [{ kind: 'setting', path: config.path, detail }] : [];

  const outputMatch = /\boutput\s*:\s*(['"])(export|standalone)\1/.exec(text);
  const output = outputMatch?.[2] ?? (/\boutput\s*:/.test(text) ? 'computed' : null);
  const imagesUnoptimized =
    /\bunoptimized\s*:\s*true/.test(text) || /\bloader(File)?\s*:/.test(text);
  const distDir = /\bdistDir\s*:\s*(['"])([^'"]+)\1/.exec(text)?.[2];

  const blockers: ServerRoute[] = [];
  const changes = inspection.static.changes;
  const appDirs = ['app', 'src/app'].filter((dir) =>
    context.inventory.directories.has(relative(input, dir)),
  );
  const pagesDirs = ['pages', 'src/pages'].filter((dir) =>
    context.inventory.directories.has(relative(input, dir)),
  );
  const sources = input.files.source(JS_SOURCE_EXTENSIONS);
  const inDirs = (dirs: string[], path: string): boolean =>
    dirs.some((dir) => relativeTo(path, relative(input, dir)) !== null);

  let usesNextImage = false;
  const dynamicSegmentsWithoutParams = new Set<string>();
  const dynamicSegmentsWithParams = new Set<string>();

  for (const path of sources) {
    const inApp = inDirs(appDirs, path);
    const inPages = inDirs(pagesDirs, path);
    const name = baseName(path);
    const isMiddleware =
      /^(middleware|proxy)\.(js|ts|mjs)$/.test(name) &&
      (parentOf(path) === root || parentOf(path) === relative(input, 'src'));
    const textOfFile = await context.readText(path);
    if (textOfFile === null) continue;
    if (!inApp && !inPages && !isMiddleware) {
      // Server Actions can live in any module marked 'use server', such as lib/actions.ts, or
      // inside a component outside app/.
      if (startsWithUseServer(textOfFile) || INLINE_USE_SERVER.test(textOfFile))
        blockers.push({ kind: 'server-action', path });
      continue;
    }

    if (isMiddleware) {
      blockers.push({ kind: 'middleware', path });
      continue;
    }
    if (NEXT_IMAGE.test(textOfFile)) usesNextImage = true;

    if (inApp) {
      if (/^route\.(js|ts|mjs)$/.test(name)) {
        const writes = routeMethods(textOfFile).filter((m) => m !== 'GET' && m !== 'HEAD');
        if (writes.length > 0) {
          blockers.push({ kind: 'route-handler', path, detail: writes.join(', ') });
        } else if (!FORCE_STATIC.test(textOfFile) && readsRequest(textOfFile)) {
          blockers.push({ kind: 'route-handler', path, detail: 'GET (reads the request)' });
        }
        continue;
      }
      if (startsWithUseServer(textOfFile) || INLINE_USE_SERVER.test(textOfFile)) {
        blockers.push({ kind: 'server-action', path });
      }
      if (
        FORCE_DYNAMIC.test(textOfFile) ||
        (/\b(cookies|headers|draftMode)\s*\(/.test(textOfFile) && DYNAMIC_API.test(textOfFile))
      ) {
        blockers.push({ kind: 'server-rendered-page', path });
      }
      if (REVALIDATE.test(textOfFile)) blockers.push({ kind: 'incremental-regeneration', path });
      const segmentDir = parentOf(path);
      if (/\[[^\]]+\]/.test(segmentDir) && /^(page|layout)\.(js|jsx|ts|tsx)$/.test(name)) {
        if (GENERATE_STATIC_PARAMS.test(textOfFile)) dynamicSegmentsWithParams.add(segmentDir);
        else if (name.startsWith('page.')) dynamicSegmentsWithoutParams.add(segmentDir);
      }
    } else if (inPages) {
      if (pagesDirs.some((dir) => relativeTo(path, relative(input, `${dir}/api`)) !== null)) {
        blockers.push({ kind: 'api-route', path });
        continue;
      }
      if (GET_SERVER_SIDE_PROPS.test(textOfFile))
        blockers.push({ kind: 'server-rendered-page', path });
      if (/getStaticProps/.test(textOfFile) && REVALIDATE.test(textOfFile)) {
        blockers.push({ kind: 'incremental-regeneration', path });
      }
      if (/getStaticPaths/.test(textOfFile) && FALLBACK_RUNTIME.test(textOfFile)) {
        blockers.push({ kind: 'server-rendered-page', path, detail: 'getStaticPaths fallback' });
      }
    }
  }

  if (/\bi18n\s*:\s*\{/.test(text) && config) {
    blockers.push({ kind: 'server-rendered-page', path: config.path, detail: 'i18n routing' });
  }
  const customServer =
    hasFramework(input.detection, 'express') || hasFramework(input.detection, 'fastify');
  if (customServer) {
    const start = input.manifests.npm?.scripts.start ?? '';
    if (/^node\s/.test(start))
      blockers.push({
        kind: 'server-function',
        path: input.manifests.npm?.file ?? '',
        detail: `custom server: ${start}`,
      });
  }

  inspection.routing.serverRoutes.push(...blockers);
  inspection.routing.spaFallback = 'not-required';
  inspection.build.required = true;
  inspection.build.command = buildScript(input) ?? 'next build';

  for (const segment of dynamicSegmentsWithoutParams) {
    if (
      ![...dynamicSegmentsWithParams].some(
        (dir) => relativeTo(segment, dir) !== null || relativeTo(dir, segment) !== null,
      )
    ) {
      changes.push(
        explain('next.change.generate-static-params', { path: segment }, [
          { kind: 'directory', path: segment },
        ]),
      );
    }
  }
  if (usesNextImage && !imagesUnoptimized) {
    changes.push(explain('next.change.images-unoptimized', {}, configEvidence('images')));
  }
  for (const feature of ['rewrites', 'redirects', 'headers'] as const) {
    if (new RegExp(`\\b(async\\s+)?${feature}\\s*[(:]`).test(text)) {
      changes.push(explain('next.change.config-routing', { feature }, configEvidence(feature)));
    }
  }

  const blockerExplanations = blockers.map((route) =>
    explain(`next.blocker.${route.kind}`, { path: route.path, detail: route.detail ?? '' }, [
      { kind: 'file', path: route.path, ...(route.detail ? { detail: route.detail } : {}) },
    ]),
  );

  if (output === 'export') {
    inspection.build.outputDir = relative(input, distDir ?? 'out');
    inspection.build.artifact = await describeArtifact(context, inspection.build.outputDir);
    setServer(
      inspection,
      'none',
      'confirmed',
      'next.server.export',
      {},
      configEvidence("output: 'export'"),
    );
    inspection.static.status =
      blockers.length > 0 ? 'after-changes' : changes.length > 0 ? 'after-changes' : 'after-build';
    inspection.static.blockers.push(...blockerExplanations);
    return;
  }

  inspection.build.outputDir = relative(input, distDir ?? '.next');
  inspection.server.startCommand =
    input.manifests.npm?.scripts.start !== undefined ? `${input.run} start` : 'next start';
  if (output === 'standalone') {
    setServer(
      inspection,
      'persistent',
      'confirmed',
      'next.server.standalone',
      {},
      configEvidence("output: 'standalone'"),
    );
  } else if (blockers.length > 0) {
    setServer(inspection, 'persistent', 'confirmed', 'next.server.features', {
      count: blockers.length,
    });
  } else {
    setServer(inspection, 'persistent', 'likely', 'next.server.default');
  }

  if (blockers.length > 0) {
    inspection.static.status = 'not-possible';
    inspection.static.blockers.push(...blockerExplanations);
  } else if (output === 'computed') {
    inspection.static.status = 'unknown';
    inspection.static.changes.push(
      explain('next.change.output-computed', {}, configEvidence('output')),
    );
  } else {
    inspection.static.status = 'after-changes';
    changes.unshift(explain('next.change.enable-export', {}, configEvidence('output')));
  }
}
