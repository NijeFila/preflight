import type { AnalysisContext } from '../context.js';
import type { Inventory } from '../inventory/inventory.js';
import { readToml, yamlList } from '../manifests/text.js';
import { baseName, depthOf, joinPath, parentOf, relativeTo } from '../source/paths.js';

/** Files whose presence makes their directory an application root. */
const ROOT_MARKERS = new Set([
  'package.json',
  'composer.json',
  'pyproject.toml',
  'requirements.txt',
  'Pipfile',
  'setup.py',
  'manage.py',
  'go.mod',
  'Cargo.toml',
  'Gemfile',
  'hugo.toml',
  'hugo.yaml',
  'hugo.yml',
  'hugo.json',
  'Dockerfile',
  'Containerfile',
  'wp-config.php',
  'wp-config-sample.php',
  'deno.json',
  'pnpm-workspace.yaml',
]);

/** Entry pages that make a directory a site root when nothing more specific claims it. */
const PAGE_MARKERS = new Set(['index.html', 'index.htm', 'index.php']);

/**
 * Directories whose manifests describe tests, examples, development environments or generated
 * output, not deployable apps.
 */
const NON_APP_SEGMENT =
  /^(test|tests|__tests__|spec|specs|fixtures?|__fixtures__|__mocks__|e2e|cypress|playwright|examples?|samples?|stubs|dist|build|out|\.output|_site|public|storage|tmp|temp|\.devcontainer|\.github)$/i;

const MAX_ROOT_DEPTH = 4;
const MAX_PAGE_ROOT_DEPTH = 3;
export const MAX_ROOTS = 40;

export interface Monorepo {
  tool: string | null;
  workspaces: string[];
}

export interface RootDiscovery {
  roots: string[];
  monorepo: Monorepo | null;
  truncated: boolean;
}

function eligible(directory: string, maxDepth: number): boolean {
  if (depthOf(directory) > maxDepth) return false;
  return directory === '' || !directory.split('/').some((segment) => NON_APP_SEGMENT.test(segment));
}

function isWordPressRoot(inventory: Inventory, directory: string): boolean {
  return (
    inventory.hasFile(joinPath(directory, 'wp-includes/version.php')) ||
    inventory.hasFile(joinPath(directory, 'wp-config.php')) ||
    inventory.hasFile(joinPath(directory, 'wp-config-sample.php'))
  );
}

/**
 * Finds the directories that hold an application, library or site. A ZIP that wraps the project
 * in a single folder yields that folder, not the archive root.
 */
export async function discoverRoots(context: AnalysisContext): Promise<RootDiscovery> {
  const { inventory } = context;
  const strong = new Set<string>();
  for (const path of inventory.files.keys()) {
    const name = baseName(path);
    const directory = parentOf(path);
    if (ROOT_MARKERS.has(name) && eligible(directory, MAX_ROOT_DEPTH)) strong.add(directory);
    if (path.endsWith('wp-includes/version.php')) {
      const wordpressRoot = parentOf(directory);
      if (eligible(wordpressRoot, MAX_ROOT_DEPTH)) strong.add(wordpressRoot);
    }
  }

  // A WordPress installation contains themes and plugins with their own manifests; they are part
  // of the site, not separate applications.
  for (const root of [...strong]) {
    if (!isWordPressRoot(inventory, root)) continue;
    for (const other of strong)
      if (other !== root && relativeTo(other, root) !== null) strong.delete(other);
  }

  const underStrong = (directory: string): boolean =>
    [...strong].some((root) => relativeTo(directory, root) !== null);
  const pages = new Set<string>();
  for (const path of inventory.files.keys()) {
    if (!PAGE_MARKERS.has(baseName(path))) continue;
    const directory = parentOf(path);
    if (!eligible(directory, MAX_PAGE_ROOT_DEPTH) || underStrong(directory)) continue;
    pages.add(directory);
  }
  // Keep only the outermost page directory of each tree: `docs/index.html` belongs to the site at
  // the top, not to a separate one.
  const pageRoots = [...pages].filter(
    (directory) =>
      ![...pages].some((other) => other !== directory && relativeTo(directory, other) !== null),
  );

  let roots = [...new Set([...strong, ...pageRoots])].sort(
    (a, b) => depthOf(a) - depthOf(b) || a.localeCompare(b),
  );
  if (roots.length === 0) roots = [singleWrapper(inventory) ?? ''];

  const truncated = roots.length > MAX_ROOTS;
  if (truncated) roots = roots.slice(0, MAX_ROOTS);
  const monorepo = roots[0] === undefined ? null : await detectMonorepo(context, roots[0]);
  return { roots, monorepo, truncated };
}

/** The only directory at the top when the top holds nothing else, as in most project ZIPs. */
function singleWrapper(inventory: Inventory): string | null {
  let current = '';
  for (let depth = 0; depth < 3; depth++) {
    const children = inventory.children(current);
    const directories = children.filter((name) =>
      inventory.directories.has(joinPath(current, name)),
    );
    const files = children.filter(
      (name) => inventory.hasFile(joinPath(current, name)) && name !== '.DS_Store',
    );
    if (files.length > 0 || directories.length !== 1 || directories[0] === undefined) break;
    current = joinPath(current, directories[0]);
  }
  return current === '' ? null : current;
}

async function detectMonorepo(context: AnalysisContext, top: string): Promise<Monorepo | null> {
  const has = (name: string): boolean => context.inventory.hasFile(joinPath(top, name));
  let workspaces: string[] = [];
  let tool: string | null = null;

  const pnpmWorkspace = joinPath(top, 'pnpm-workspace.yaml');
  if (has('pnpm-workspace.yaml')) {
    const text = await context.readText(pnpmWorkspace);
    if (text !== null) workspaces = yamlList(text, 'packages');
    tool = 'pnpm';
  }
  if (workspaces.length === 0 && has('package.json')) {
    const json = await context.readJson(joinPath(top, 'package.json'));
    if (typeof json === 'object' && json !== null && 'workspaces' in json) {
      const value = json.workspaces;
      const list = Array.isArray(value)
        ? value
        : typeof value === 'object' &&
            value !== null &&
            Array.isArray((value as { packages?: unknown }).packages)
          ? (value as { packages: unknown[] }).packages
          : [];
      workspaces = list.filter((item): item is string => typeof item === 'string');
      if (workspaces.length > 0)
        tool = has('yarn.lock') ? 'yarn' : has('bun.lock') || has('bun.lockb') ? 'bun' : 'npm';
    }
  }
  if (has('Cargo.toml')) {
    const text = await context.readText(joinPath(top, 'Cargo.toml'));
    const members = text === null ? undefined : readToml(text).values.get('workspace.members');
    if (members) {
      tool ??= 'cargo';
      workspaces.push(...[...members.matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? ''));
    }
  }
  if (has('go.work')) tool ??= 'go';
  for (const [file, name] of [
    ['turbo.json', 'turborepo'],
    ['nx.json', 'nx'],
    ['lerna.json', 'lerna'],
    ['rush.json', 'rush'],
  ] as const) {
    if (has(file)) {
      tool = tool && tool !== name ? `${tool} + ${name}` : name;
    }
  }
  if (tool === null && workspaces.length === 0) return null;
  return { tool, workspaces };
}
