import type { AnalysisContext } from '../context.js';
import { joinPath } from '../source/paths.js';
import {
  readToml,
  stringArray,
  stripHashComments,
  unquote,
  yamlChildKeys,
  type TomlDocument,
} from './text.js';

export type Ecosystem = 'npm' | 'composer' | 'pypi' | 'go' | 'cargo' | 'gem';

export interface Dependency {
  name: string;
  /** Version constraint as written in the manifest; empty when none was given. */
  version: string;
  dev: boolean;
  /** Optional features requested with the package, e.g. `redis` in `celery[redis]`. */
  extras?: string[];
  /** Manifest file the dependency was read from, relative to the source root. */
  file: string;
}

export interface PackageManifest {
  file: string;
  name: string | null;
  private: boolean;
  scripts: Readonly<Record<string, string>>;
  engines: Readonly<Record<string, string>>;
  main: string | null;
  hasBin: boolean;
  hasExports: boolean;
  workspaces: string[];
  packageManager: string | null;
}

export interface PhpManifest {
  file: string;
  /** Constraint on `php` from `require`, e.g. `^8.2`. */
  php: string | null;
  /** `ext-*` requirements without the prefix. */
  extensions: string[];
}

export interface PythonManifest {
  files: string[];
  requiresPython: { range: string; file: string } | null;
}

export interface GoModule {
  file: string;
  goVersion: string | null;
}

export interface CargoManifest {
  file: string;
  rustVersion: string | null;
}

export interface Dockerfile {
  file: string;
  baseImages: string[];
  exposedPorts: number[];
  hasCommand: boolean;
}

export interface ComposeService {
  name: string;
  image: string | null;
  build: boolean;
}

export interface ComposeFile {
  file: string;
  services: ComposeService[];
}

/** What the manifests in one application root say, without interpretation. */
export interface ManifestFacts {
  root: string;
  dependencies: Map<string, Dependency>;
  npm: PackageManifest | null;
  php: PhpManifest | null;
  python: PythonManifest | null;
  go: GoModule | null;
  cargo: CargoManifest | null;
  ruby: { file: string; version: string | null } | null;
  dockerfile: Dockerfile | null;
  compose: ComposeFile | null;
  /** Manifests that exist but could not be parsed. */
  unreadable: string[];
}

const key = (ecosystem: Ecosystem, name: string): string => `${ecosystem}:${name}`;

export function getDependency(
  facts: ManifestFacts,
  ecosystem: Ecosystem,
  name: string,
): Dependency | undefined {
  return facts.dependencies.get(key(ecosystem, normalizeName(ecosystem, name)));
}

export function dependenciesOf(facts: ManifestFacts, ecosystem: Ecosystem): Dependency[] {
  const prefix = `${ecosystem}:`;
  return [...facts.dependencies.entries()].filter(([k]) => k.startsWith(prefix)).map(([, d]) => d);
}

function normalizeName(ecosystem: Ecosystem, name: string): string {
  // PEP 503: names compare case-insensitively with runs of -, _ and . treated as equal.
  return ecosystem === 'pypi' ? name.toLowerCase().replace(/[-_.]+/g, '-') : name;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) if (typeof v === 'string') result[k] = v;
  return result;
}

export const COMPOSE_FILES = [
  'compose.yaml',
  'compose.yml',
  'docker-compose.yml',
  'docker-compose.yaml',
];
export const DOCKER_FILES = ['Dockerfile', 'Containerfile', 'dockerfile'];

export async function readManifests(
  context: AnalysisContext,
  root: string,
): Promise<ManifestFacts> {
  const facts: ManifestFacts = {
    root,
    dependencies: new Map(),
    npm: null,
    php: null,
    python: null,
    go: null,
    cargo: null,
    ruby: null,
    dockerfile: null,
    compose: null,
    unreadable: [],
  };
  const add: Add = (ecosystem, name, version, dev, file, extras) => {
    const normalized = normalizeName(ecosystem, name);
    const existing = facts.dependencies.get(key(ecosystem, normalized));
    // A runtime declaration wins over a development one for the same package.
    if (existing && !existing.dev) return;
    facts.dependencies.set(key(ecosystem, normalized), {
      name,
      version,
      dev,
      file,
      ...(extras?.length ? { extras } : {}),
    });
  };
  const has = (name: string): boolean => context.inventory.hasFile(joinPath(root, name));

  await Promise.all([
    readPackageJson(context, root, facts, add),
    readComposer(context, root, facts, add),
    readPython(context, root, facts, add, has),
    readGoMod(context, root, facts, add),
    readCargo(context, root, facts, add),
    readGemfile(context, root, facts, add),
    readDocker(context, root, facts),
  ]);
  return facts;
}

type Add = (
  ecosystem: Ecosystem,
  name: string,
  version: string,
  dev: boolean,
  file: string,
  extras?: string[],
) => void;

async function readPackageJson(
  context: AnalysisContext,
  root: string,
  facts: ManifestFacts,
  add: Add,
): Promise<void> {
  const file = joinPath(root, 'package.json');
  if (!context.inventory.hasFile(file)) return;
  const json = await context.readJson(file);
  if (!isRecord(json)) {
    facts.unreadable.push(file);
    return;
  }
  for (const [field, dev] of [
    ['dependencies', false],
    ['peerDependencies', false],
    ['optionalDependencies', false],
    ['devDependencies', true],
  ] as const) {
    for (const [name, version] of Object.entries(stringRecord(json[field])))
      add('npm', name, version, dev, file);
  }
  const workspaces = Array.isArray(json.workspaces)
    ? json.workspaces
    : isRecord(json.workspaces) && Array.isArray(json.workspaces.packages)
      ? json.workspaces.packages
      : [];
  facts.npm = {
    file,
    name: typeof json.name === 'string' ? json.name : null,
    private: json.private === true,
    scripts: stringRecord(json.scripts),
    engines: stringRecord(json.engines),
    main: typeof json.main === 'string' ? json.main : null,
    hasBin: json.bin !== undefined,
    hasExports: json.exports !== undefined || json.module !== undefined || json.types !== undefined,
    workspaces: workspaces.filter((item): item is string => typeof item === 'string'),
    packageManager: typeof json.packageManager === 'string' ? json.packageManager : null,
  };
}

async function readComposer(
  context: AnalysisContext,
  root: string,
  facts: ManifestFacts,
  add: Add,
): Promise<void> {
  const file = joinPath(root, 'composer.json');
  if (!context.inventory.hasFile(file)) return;
  const json = await context.readJson(file);
  if (!isRecord(json)) {
    facts.unreadable.push(file);
    return;
  }
  const require = stringRecord(json.require);
  const extensions: string[] = [];
  for (const [field, dev] of [
    ['require', false],
    ['require-dev', true],
  ] as const) {
    for (const [name, version] of Object.entries(stringRecord(json[field]))) {
      if (name === 'php') continue;
      if (name.startsWith('ext-')) {
        if (!dev) extensions.push(name.slice(4).toLowerCase());
        continue;
      }
      add('composer', name, version, dev, file);
    }
  }
  facts.php = { file, php: require.php ?? null, extensions };
}

async function readPython(
  context: AnalysisContext,
  root: string,
  facts: ManifestFacts,
  add: Add,
  has: (name: string) => boolean,
): Promise<void> {
  const files: string[] = [];
  let requiresPython: PythonManifest['requiresPython'] = null;
  const setRange = (range: string | undefined, file: string): void => {
    if (range && !requiresPython) requiresPython = { range, file };
  };

  const pyproject = joinPath(root, 'pyproject.toml');
  if (has('pyproject.toml')) {
    const text = await context.readText(pyproject);
    if (text !== null) {
      files.push(pyproject);
      const toml = readToml(text);
      setRange(unquote(toml.values.get('project.requires-python')), pyproject);
      for (const spec of stringArray(toml.values.get('project.dependencies'))) {
        const parsed = parseRequirement(spec);
        if (parsed) add('pypi', parsed.name, parsed.version, false, pyproject, parsed.extras);
      }
      readPoetrySection(toml, 'tool.poetry.dependencies', false, pyproject, add, setRange);
      readPoetrySection(toml, 'tool.poetry.group.dev.dependencies', true, pyproject, add, setRange);
    } else {
      facts.unreadable.push(pyproject);
    }
  }

  for (const name of [
    'requirements.txt',
    'requirements/base.txt',
    'requirements/production.txt',
    'requirements/prod.txt',
  ]) {
    if (!has(name)) continue;
    const file = joinPath(root, name);
    const text = await context.readText(file);
    if (text === null) continue;
    files.push(file);
    for (const line of stripHashComments(text).split('\n')) {
      const parsed = parseRequirement(line);
      if (parsed) add('pypi', parsed.name, parsed.version, false, file, parsed.extras);
    }
  }

  if (has('Pipfile')) {
    const file = joinPath(root, 'Pipfile');
    const text = await context.readText(file);
    if (text !== null) {
      files.push(file);
      const toml = readToml(text);
      for (const [k, v] of toml.values) {
        if (k.startsWith('packages.')) add('pypi', k.slice(9), unquote(v) ?? '', false, file);
        if (k.startsWith('dev-packages.')) add('pypi', k.slice(13), unquote(v) ?? '', true, file);
      }
      const version = unquote(toml.values.get('requires.python_version'));
      if (version) setRange(`==${version}.*`, file);
    }
  }

  if (has('setup.py')) {
    const file = joinPath(root, 'setup.py');
    const text = await context.readText(file);
    if (text !== null) {
      files.push(file);
      const start = /install_requires\s*=\s*\[/.exec(text);
      const block = start ? bracketBlock(text, start.index + start[0].length - 1) : undefined;
      for (const spec of stringArray(block)) {
        const parsed = parseRequirement(spec);
        if (parsed) add('pypi', parsed.name, parsed.version, false, file, parsed.extras);
      }
      setRange(/python_requires\s*=\s*["']([^"']+)["']/.exec(text)?.[1], file);
    }
  }

  for (const name of ['.python-version', 'runtime.txt']) {
    if (!has(name)) continue;
    const file = joinPath(root, name);
    const text = (await context.readText(file))?.trim();
    const version = text ? /^(?:python-)?(\d+\.\d+(?:\.\d+)?)/.exec(text)?.[1] : undefined;
    if (version) {
      files.push(file);
      setRange(`==${version.split('.').slice(0, 2).join('.')}.*`, file);
    }
  }

  if (files.length > 0) facts.python = { files, requiresPython };
}

function readPoetrySection(
  toml: TomlDocument,
  section: string,
  dev: boolean,
  file: string,
  add: Add,
  setRange: (range: string | undefined, file: string) => void,
): void {
  const prefix = `${section}.`;
  for (const [k, v] of toml.values) {
    if (!k.startsWith(prefix)) continue;
    const name = k.slice(prefix.length);
    const version = unquote(v) ?? '';
    if (name === 'python') setRange(version, file);
    else add('pypi', name, version, dev, file);
  }
}

/** `uvicorn[standard]>=0.30` → `{ name: 'uvicorn', version: '>=0.30' }`. */
export function parseRequirement(
  line: string,
): { name: string; version: string; extras: string[] } | null {
  const trimmed = line.trim();
  if (trimmed === '' || trimmed.startsWith('-') || trimmed.includes('://')) return null;
  const match = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[([^\]]*)\])?\s*([^;]*)/.exec(trimmed);
  if (!match?.[1]) return null;
  const extras = (match[2] ?? '')
    .split(',')
    .map((extra) => extra.trim().toLowerCase())
    .filter(Boolean);
  return { name: match[1], version: (match[3] ?? '').trim(), extras };
}

async function readGoMod(
  context: AnalysisContext,
  root: string,
  facts: ManifestFacts,
  add: Add,
): Promise<void> {
  const file = joinPath(root, 'go.mod');
  if (!context.inventory.hasFile(file)) return;
  const text = await context.readText(file);
  if (text === null) {
    facts.unreadable.push(file);
    return;
  }
  const clean = text.replace(/\/\/.*$/gm, '');
  const goVersion = /^go\s+(\d+\.\d+(?:\.\d+)?)\s*$/m.exec(clean)?.[1] ?? null;
  const requireLines: string[] = [];
  // Blocks are read line by line: a pattern would rescan the file for every unclosed `require (`.
  let inBlock = false;
  for (const line of clean.split('\n')) {
    if (inBlock) {
      if (/^\)/.test(line)) inBlock = false;
      else requireLines.push(line);
    } else if (/^require\s*\(\s*$/.test(line)) inBlock = true;
  }
  for (const single of clean.matchAll(/^require\s+([^\s(]+\s+\S+)\s*$/gm))
    requireLines.push(single[1] ?? '');
  for (const line of requireLines) {
    const match = /^\s*(\S+)\s+(\S+)/.exec(line);
    if (match?.[1] && match[2]) add('go', match[1], match[2], false, file);
  }
  facts.go = { file, goVersion };
}

/** A bracketed list starting at `open`, read with nested brackets, quoted strings and comments. */
function bracketBlock(text: string, open: number): string | undefined {
  let depth = 0;
  let quote: string | null = null;
  // The list without its comments: a quote in `# don't pin` opens no string.
  let block = '';
  let from = open;
  for (let i = open; i < text.length; i++) {
    const char = text.charAt(i);
    if (quote !== null) {
      if (char === '\\') i++;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '#') {
      const end = text.indexOf('\n', i);
      if (end === -1) return undefined;
      block += text.slice(from, i);
      from = end;
      i = end;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '[') depth++;
    else if (char === ']' && --depth === 0) return block + text.slice(from, i + 1);
  }
  return undefined;
}

async function readCargo(
  context: AnalysisContext,
  root: string,
  facts: ManifestFacts,
  add: Add,
): Promise<void> {
  const file = joinPath(root, 'Cargo.toml');
  if (!context.inventory.hasFile(file)) return;
  const text = await context.readText(file);
  if (text === null) {
    facts.unreadable.push(file);
    return;
  }
  const toml = readToml(text);
  const seen = new Set<string>();
  for (const [k, v] of toml.values) {
    for (const [section, dev] of [
      ['dependencies.', false],
      ['workspace.dependencies.', false],
      ['dev-dependencies.', true],
    ] as const) {
      if (!k.startsWith(section)) continue;
      // `axum = "0.8"`, or dotted keys such as `axum.workspace = true` and `axum.version = "0.8"`.
      const [name = '', property] = k.slice(section.length).split('.');
      if (seen.has(`${section}${name}`)) continue;
      seen.add(`${section}${name}`);
      const version =
        property === undefined ? unquote(v) : unquote(toml.values.get(`${section}${name}.version`));
      add('cargo', name, version ?? '', dev, file);
    }
  }
  // `[dependencies.axum]` tables declare a dependency through the header itself.
  for (const table of toml.tables) {
    const match = /^(dev-)?dependencies\.([A-Za-z0-9_-]+)$/.exec(table);
    if (match?.[2]) add('cargo', match[2], '', match[1] !== undefined, file);
  }
  facts.cargo = { file, rustVersion: unquote(toml.values.get('package.rust-version')) ?? null };
}

async function readGemfile(
  context: AnalysisContext,
  root: string,
  facts: ManifestFacts,
  add: Add,
): Promise<void> {
  const file = joinPath(root, 'Gemfile');
  if (!context.inventory.hasFile(file)) return;
  const text = await context.readText(file);
  if (text === null) return;
  const clean = stripHashComments(text);
  for (const match of clean.matchAll(/^\s*gem\s+["']([^"']+)["'](?:\s*,\s*["']([^"']+)["'])?/gm)) {
    if (match[1]) add('gem', match[1], match[2] ?? '', false, file);
  }
  facts.ruby = { file, version: /^\s*ruby\s+["']([^"']+)["']/m.exec(clean)?.[1] ?? null };
}

async function readDocker(
  context: AnalysisContext,
  root: string,
  facts: ManifestFacts,
): Promise<void> {
  const dockerfilePath = context.inventory.firstFile(root, DOCKER_FILES);
  if (dockerfilePath) {
    const text = await context.readText(dockerfilePath);
    if (text !== null) {
      const lines = joinContinuations(stripHashComments(text));
      const baseImages: string[] = [];
      const exposedPorts: number[] = [];
      let hasCommand = false;
      for (const line of lines) {
        const from = /^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)/i.exec(line);
        if (from?.[1]) baseImages.push(from[1]);
        const expose = /^\s*EXPOSE\s+(.+)$/i.exec(line);
        if (expose?.[1]) {
          for (const port of expose[1].split(/\s+/)) {
            const value = Number.parseInt(port, 10);
            if (Number.isInteger(value)) exposedPorts.push(value);
          }
        }
        if (/^\s*(CMD|ENTRYPOINT)\s/i.test(line)) hasCommand = true;
      }
      facts.dockerfile = { file: dockerfilePath, baseImages, exposedPorts, hasCommand };
    }
  }

  const composePath = context.inventory.firstFile(root, COMPOSE_FILES);
  if (composePath) {
    const text = await context.readText(composePath);
    if (text !== null) {
      const services: ComposeService[] = [];
      for (const [name, lines] of yamlChildKeys(text, 'services')) {
        const imageLine = lines.find((line) => /^image:/.test(line));
        services.push({
          name,
          image: imageLine ? (unquote(imageLine.slice(6)) ?? null) : null,
          build: lines.some((line) => /^build:/.test(line)),
        });
      }
      facts.compose = { file: composePath, services };
    }
  }
}

function joinContinuations(text: string): string[] {
  return text.replace(/\\\r?\n/g, ' ').split('\n');
}
