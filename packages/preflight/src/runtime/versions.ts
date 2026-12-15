import type { AnalysisContext } from '../context.js';
import { getDependency, type Ecosystem, type ManifestFacts } from '../manifests/manifests.js';
import type { RuntimeName, RuntimeVersion } from '../report/types.js';
import { joinPath } from '../source/paths.js';

/**
 * Minimum runtime versions documented by frameworks, used only when the project itself declares
 * no constraint. Keyed by the framework's major version.
 */
const DOCUMENTED_MINIMUMS: readonly {
  ecosystem: Ecosystem;
  name: string;
  runtime: RuntimeName;
  byMajor: Readonly<Record<number, string>>;
}[] = [
  {
    ecosystem: 'npm',
    name: 'next',
    runtime: 'node',
    byMajor: { 13: '>=16.14', 14: '>=18.17', 15: '>=18.18', 16: '>=20.9' },
  },
  {
    ecosystem: 'npm',
    name: 'vite',
    runtime: 'node',
    byMajor: { 5: '>=18', 6: '>=18', 7: '>=20.19', 8: '>=20.19' },
  },
  {
    ecosystem: 'composer',
    name: 'laravel/framework',
    runtime: 'php',
    byMajor: { 10: '>=8.1', 11: '>=8.2', 12: '>=8.2' },
  },
  {
    ecosystem: 'composer',
    name: 'symfony/framework-bundle',
    runtime: 'php',
    byMajor: { 6: '>=8.1', 7: '>=8.2' },
  },
  { ecosystem: 'pypi', name: 'django', runtime: 'python', byMajor: { 4: '>=3.8', 5: '>=3.10' } },
];

function minimumMajor(range: string): number | null {
  const match = /(\d+)/.exec(range);
  return match?.[1] ? Number.parseInt(match[1], 10) : null;
}

/** `.nvmrc` holds a version to use, not a range. Hosts offer major lines, so `20.11.1` becomes `20.x`. */
function pinToRange(pin: string): string | null {
  const match = /^v?(\d+)(?:\.\d+){0,2}$/.exec(pin.trim());
  return match?.[1] ? `${match[1]}.x` : null;
}

/** `.ruby-version` holds one version, such as `3.3.6` or `ruby-3.3.6`; hosts offer minor lines. */
function rubyPinToRange(pin: string): string | null {
  const match = /^(?:ruby-)?(\d+)\.(\d+)(?:\.\d+)?$/.exec(pin.trim());
  return match?.[1] && match[2] ? `${match[1]}.${match[2]}.x` : null;
}

export async function collectRuntimeVersions(
  context: AnalysisContext,
  manifests: ManifestFacts,
  monorepoTop: string | null,
): Promise<RuntimeVersion[]> {
  const versions: RuntimeVersion[] = [];
  const add = (runtime: RuntimeName, range: string | null, source: string): void => {
    if (!versions.some((v) => v.runtime === runtime))
      versions.push({ runtime, range, phase: 'runtime', source });
  };

  // The application's own settings come first. Workspace members often leave the Node version
  // to the top of the monorepo, whose settings come next.
  const engines = manifests.npm?.engines.node;
  if (engines && manifests.npm) add('node', engines, manifests.npm.file);
  const pins = async (directory: string): Promise<void> => {
    for (const name of ['.nvmrc', '.node-version']) {
      const path = joinPath(directory, name);
      const text = await context.readText(path);
      const range = text === null ? null : pinToRange(text);
      if (range) add('node', range, path);
    }
  };
  await pins(manifests.root);
  if (monorepoTop !== null && monorepoTop !== manifests.root) {
    if (manifests.npm) {
      const top = joinPath(monorepoTop, 'package.json');
      const json = await context.readJson(top);
      const node =
        typeof json === 'object' && json !== null
          ? (json as { engines?: { node?: unknown } }).engines?.node
          : undefined;
      if (typeof node === 'string' && node.trim() !== '') add('node', node, top);
    }
    await pins(monorepoTop);
  }
  if (manifests.php?.php) add('php', manifests.php.php, manifests.php.file);
  if (manifests.python?.requiresPython)
    add('python', manifests.python.requiresPython.range, manifests.python.requiresPython.file);
  if (manifests.go?.goVersion) add('go', `>=${manifests.go.goVersion}`, manifests.go.file);
  if (manifests.cargo?.rustVersion)
    add('rust', `>=${manifests.cargo.rustVersion}`, manifests.cargo.file);
  if (manifests.ruby?.version) add('ruby', manifests.ruby.version, manifests.ruby.file);
  if (manifests.ruby) {
    const path = joinPath(manifests.root, '.ruby-version');
    const text = await context.readText(path);
    const range = text === null ? null : rubyPinToRange(text);
    if (range) add('ruby', range, path);
  }

  for (const entry of DOCUMENTED_MINIMUMS) {
    if (versions.some((v) => v.runtime === entry.runtime)) continue;
    const dependency = getDependency(manifests, entry.ecosystem, entry.name);
    const major = dependency ? minimumMajor(dependency.version) : null;
    const range = major === null ? undefined : entry.byMajor[major];
    if (dependency && range)
      add(entry.runtime, range, `${dependency.file} (${dependency.name}@${dependency.version})`);
  }
  return versions;
}
