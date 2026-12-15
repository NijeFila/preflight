import { explain } from '../i18n/messages.js';
import { getDependency } from '../manifests/manifests.js';
import { stripHashComments } from '../manifests/text.js';
import type { DetectedFramework, Evidence } from '../report/types.js';
import { baseName, parentOf, relativeTo } from '../source/paths.js';
import {
  JS_SOURCE_EXTENSIONS,
  relative,
  setServer,
  type Inspection,
  type InspectorInput,
} from './inspection.js';

const LISTEN = /\.listen\s*\(|\bserve\s*\(\s*\{|Deno\.serve|Bun\.serve/;

function serverDefaults(inspection: Inspection): void {
  inspection.static.status = 'not-possible';
  inspection.static.blockers.push(explain('server.blocker.process'));
  inspection.routing.spaFallback = 'not-required';
  inspection.webRoot = null;
}

async function firstMatch(
  input: InspectorInput,
  paths: readonly string[],
  pattern: RegExp,
): Promise<string | null> {
  for (const path of paths) {
    const text = await input.context.readText(path);
    if (text !== null && pattern.test(text)) return path;
  }
  return null;
}

export async function inspectNodeServer(
  input: InspectorInput,
  inspection: Inspection,
  framework: DetectedFramework,
): Promise<void> {
  const scripts = input.manifests.npm?.scripts ?? {};
  const main = input.manifests.npm?.main;
  const listening = await firstMatch(input, input.files.source(JS_SOURCE_EXTENSIONS), LISTEN);
  const evidence: Evidence[] = listening
    ? [{ kind: 'content', path: listening, detail: 'listen()' }]
    : framework.evidence;
  const certainty = listening
    ? 'confirmed'
    : framework.confidence === 'high'
      ? 'likely'
      : 'possible';
  setServer(
    inspection,
    'persistent',
    certainty,
    'node.server',
    { framework: framework.name },
    evidence,
  );
  serverDefaults(inspection);

  if (scripts['start:prod'] !== undefined)
    inspection.server.startCommand = `${input.run} start:prod`;
  else if (scripts.start !== undefined) inspection.server.startCommand = `${input.run} start`;
  else if (main) inspection.server.startCommand = `node ${main}`;
  else inspection.missing.push(explain('missing.start-command'));

  if (scripts.build !== undefined) {
    inspection.build.required = true;
    inspection.build.command = `${input.run} build`;
  } else {
    inspection.build.required = input.files.source(['ts', 'mts']).length > 0 ? null : false;
  }
}

/** Process types declared in a Heroku-style Procfile, e.g. `web`, `worker`, `release`. */
export async function readProcfile(input: InspectorInput): Promise<Map<string, string>> {
  const processes = new Map<string, string>();
  const text = await input.context.readText(relative(input, 'Procfile'));
  if (text === null) return processes;
  for (const line of text.split('\n')) {
    const match = /^([A-Za-z0-9_-]+)\s*:\s*(.+)$/.exec(line.trim());
    if (match?.[1] && match[2]) processes.set(match[1], match[2].trim());
  }
  return processes;
}

function moduleName(input: InspectorInput, path: string): string {
  const relativePath = relativeTo(path, input.root) ?? path;
  return relativePath.replace(/\.py$/, '').replaceAll('/', '.');
}

export async function inspectPython(
  input: InspectorInput,
  inspection: Inspection,
  framework: DetectedFramework | null,
): Promise<void> {
  const python = input.files.source(['py']);
  const procfile = await readProcfile(input);
  serverDefaults(inspection);
  inspection.build.required = false;

  if (!framework) {
    const server = await firstMatch(
      input,
      python,
      /\b(uvicorn|gunicorn|waitress)\b|\.run\(\s*host|serve_forever\s*\(/,
    );
    if (server) {
      setServer(inspection, 'persistent', 'possible', 'python.server.generic', {}, [
        { kind: 'content', path: server },
      ]);
    } else {
      inspection.server.execution = 'unknown';
      inspection.missing.push(explain('missing.python-entry'));
    }
    return;
  }

  let entry: string | null = null;
  let command: string | null = procfile.get('web') ?? null;
  if (framework.id === 'django') {
    const wsgi = python.find((path) => baseName(path) === 'wsgi.py');
    const asgi = python.find((path) => baseName(path) === 'asgi.py');
    entry = wsgi ?? asgi ?? null;
    if (!command && entry) {
      const prefix = parentOf(entry) === input.root ? '' : `${moduleName(input, parentOf(entry))}.`;
      command = wsgi ? `gunicorn ${prefix}wsgi` : `uvicorn ${prefix}asgi:application`;
    }
  } else if (framework.id === 'flask') {
    entry = await firstMatch(input, python, /\bFlask\s*\(\s*__name__/);
    if (!command && entry) command = `gunicorn ${moduleName(input, entry)}:app`;
  } else if (framework.id === 'fastapi') {
    entry = await firstMatch(input, python, /\bFastAPI\s*\(/);
    if (!command && entry) command = `uvicorn ${moduleName(input, entry)}:app --host 0.0.0.0`;
  }
  const evidence: Evidence[] = entry ? [{ kind: 'file', path: entry }] : framework.evidence;
  setServer(
    inspection,
    'persistent',
    framework.confidence === 'high' ? 'confirmed' : 'likely',
    'python.server',
    { framework: framework.name },
    evidence,
  );
  inspection.server.startCommand = command;
  if (!command) inspection.missing.push(explain('missing.python-entry'));

  if (
    await firstMatch(
      input,
      python,
      /@\w+\.websocket\s*\(|\bWebSocket\b.*from\s+fastapi|from\s+fastapi\s+import[^\n]*WebSocket/,
    )
  ) {
    inspection.background.websockets.push({
      kind: 'content',
      path: entry ?? input.root,
      detail: 'WebSocket endpoint',
    });
  }
}

export function inspectCompiledServer(
  input: InspectorInput,
  inspection: Inspection,
  framework: DetectedFramework,
  language: 'go' | 'rust',
): void {
  setServer(
    inspection,
    'persistent',
    framework.confidence === 'high' ? 'confirmed' : 'likely',
    'compiled.server',
    { framework: framework.name },
    framework.evidence,
  );
  serverDefaults(inspection);
  inspection.build.required = true;
  inspection.buildRuntime = language;
  inspection.build.command = language === 'go' ? 'go build -o server .' : 'cargo build --release';
  inspection.server.startCommand = language === 'go' ? './server' : null;
}

/** Gems that compile assets during `assets:precompile`. */
const RAILS_ASSET_GEMS = [
  'propshaft',
  'sprockets-rails',
  'jsbundling-rails',
  'cssbundling-rails',
  'tailwindcss-rails',
  'dartsass-rails',
];

export async function inspectRails(
  input: InspectorInput,
  inspection: Inspection,
  framework: DetectedFramework,
): Promise<void> {
  const { context, manifests } = input;
  const procfile = await readProcfile(input);
  setServer(
    inspection,
    'persistent',
    framework.confidence === 'high' ? 'confirmed' : 'likely',
    'rails.server',
    {},
    framework.evidence,
  );
  serverDefaults(inspection);
  inspection.server.startCommand = procfile.get('web') ?? 'bin/rails server';

  const assetGem = RAILS_ASSET_GEMS.find(
    (name) => getDependency(manifests, 'gem', name) !== undefined,
  );
  if (assetGem || context.inventory.directories.has(relative(input, 'app/assets'))) {
    inspection.build.required = true;
    inspection.build.command = 'bin/rails assets:precompile';
    inspection.buildRuntime = 'ruby';
  } else {
    inspection.build.required = false;
  }

  // Active Storage on the local disk keeps uploads in storage/, which must survive deployments.
  const production = relative(input, 'config/environments/production.rb');
  const settings = stripHashComments((await context.readText(production)) ?? '');
  if (/active_storage\.service\s*=\s*:local\b/.test(settings)) {
    inspection.writableStorage.push({
      kind: 'setting',
      path: production,
      detail: 'active_storage.service = :local',
    });
  }
  // Action Cable channels other than the generated base classes keep WebSocket connections open.
  const channels = input.files
    .sourceUnder('app/channels', ['rb'])
    .filter((path) => !/(^|\/)application_cable\//.test(path));
  if (channels[0]) {
    inspection.background.websockets.push({
      kind: 'file',
      path: channels[0],
      detail: 'Action Cable',
    });
  }
  if (context.inventory.hasFile(relative(input, 'config/recurring.yml'))) {
    inspection.background.scheduledTasks.push({
      kind: 'file',
      path: relative(input, 'config/recurring.yml'),
      detail: 'Solid Queue recurring tasks',
    });
  }
}

export function inspectContainerOnly(input: InspectorInput, inspection: Inspection): void {
  const dockerfile = input.manifests.dockerfile;
  setServer(
    inspection,
    'persistent',
    'likely',
    'container.server',
    {},
    dockerfile ? [{ kind: 'file', path: dockerfile.file }] : [],
  );
  serverDefaults(inspection);
  inspection.containerRequired = 'confirmed';
  inspection.build.required = true;
  inspection.build.command = 'docker build .';
}

export async function backgroundFromProcfile(
  input: InspectorInput,
  inspection: Inspection,
): Promise<void> {
  const procfile = await readProcfile(input);
  for (const [name, command] of procfile) {
    if (name === 'web' || name === 'release') continue;
    const evidence: Evidence = {
      kind: 'content',
      path: relative(input, 'Procfile'),
      detail: `${name}: ${command}`,
    };
    if (name === 'clock' || /\bbeat\b|schedule/.test(command))
      inspection.background.scheduledTasks.push(evidence);
    else inspection.background.workers.push(evidence);
  }
}
