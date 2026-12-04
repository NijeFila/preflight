import type { AnalysisContext } from '../context.js';
import type { AppFiles } from '../detect/app-files.js';
import type { Detection } from '../detect/detect.js';
import { explain, type MessageKey } from '../i18n/messages.js';
import { getDependency, type Ecosystem, type ManifestFacts } from '../manifests/manifests.js';
import { stripJsComments } from '../manifests/text.js';
import type {
  BackgroundWork,
  BuildInfo,
  Certainty,
  Evidence,
  Explanation,
  FrameworkId,
  Params,
  RoutingInfo,
  RuntimeName,
  ServerExecution,
  ServerInfo,
  StaticInfo,
  StaticStatus,
} from '../report/types.js';
import { joinPath } from '../source/paths.js';

export interface PhpExtension {
  name: string;
  certainty: Certainty;
  evidence: Evidence[];
}

/**
 * Mutable findings about one application, filled in by the framework inspectors and then turned
 * into the immutable `AppReport`.
 */
export interface Inspection {
  build: BuildInfo;
  server: ServerInfo;
  static: StaticInfo;
  routing: RoutingInfo;
  background: BackgroundWork;
  webRoot: string | null;
  phpExtensions: PhpExtension[];
  urlRewrites: Evidence[];
  writableStorage: Evidence[];
  containerRequired: Certainty | null;
  missing: Explanation[];
  /** Runtime the build needs when the command alone does not tell (Hugo, Ruby, Go, Rust). */
  buildRuntime: RuntimeName | null;
}

export interface InspectorInput {
  context: AnalysisContext;
  root: string;
  manifests: ManifestFacts;
  files: AppFiles;
  detection: Detection;
  /** Command prefix for package scripts, e.g. `npm run`. */
  run: string;
}

export function newInspection(): Inspection {
  return {
    build: { required: null, command: null, outputDir: null, artifact: null },
    server: { execution: 'unknown', certainty: 'possible', startCommand: null, reasons: [] },
    static: { status: 'unknown', changes: [], blockers: [] },
    routing: { spaFallback: 'unknown', serverRoutes: [] },
    background: { websockets: [], workers: [], scheduledTasks: [] },
    webRoot: null,
    phpExtensions: [],
    urlRewrites: [],
    writableStorage: [],
    containerRequired: null,
    missing: [],
    buildRuntime: null,
  };
}

export function setServer(
  inspection: Inspection,
  execution: ServerExecution,
  certainty: Certainty,
  reason: MessageKey,
  params: Params = {},
  evidence?: Evidence[],
): void {
  inspection.server.execution = execution;
  inspection.server.certainty = certainty;
  inspection.server.reasons.push(explain(reason, params, evidence));
}

export function setStatic(inspection: Inspection, status: StaticStatus): void {
  inspection.static.status = status;
}

export function hasFramework(detection: Detection, id: FrameworkId): boolean {
  return detection.frameworks.some((f) => f.id === id);
}

export function hasRuntimeDependency(
  manifests: ManifestFacts,
  ecosystem: Ecosystem,
  name: string,
): boolean {
  const found = getDependency(manifests, ecosystem, name);
  return found !== undefined && !found.dev;
}

export function hasAnyDependency(
  manifests: ManifestFacts,
  ecosystem: Ecosystem,
  names: readonly string[],
): string | undefined {
  return names.find((name) => getDependency(manifests, ecosystem, name) !== undefined);
}

/** First existing config file among `names`, read with JavaScript comments removed. */
export async function readJsConfig(
  input: InspectorInput,
  names: readonly string[],
): Promise<{ path: string; text: string } | null> {
  const path = input.context.inventory.firstFile(input.root, names);
  if (!path) return null;
  const text = await input.context.readText(path);
  return text === null ? null : { path, text: stripJsComments(text) };
}

export function configFiles(base: string): string[] {
  return ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'].map((ext) => `${base}.${ext}`);
}

/** The build script as a runnable command, e.g. `pnpm run build`. */
export function buildScript(input: InspectorInput): string | null {
  const scripts = input.manifests.npm?.scripts ?? {};
  return scripts.build !== undefined ? `${input.run} build` : null;
}

export function relative(input: InspectorInput, path: string): string {
  return joinPath(input.root, path);
}

/** Reads source files (bounded by AppFiles) and yields those whose text matches. */
export async function* matchingSources(
  input: InspectorInput,
  paths: readonly string[],
  pattern: RegExp,
): AsyncGenerator<{ path: string; text: string }> {
  for (const path of paths) {
    const text = await input.context.readText(path);
    if (text !== null && pattern.test(text)) yield { path, text };
  }
}

export const JS_SOURCE_EXTENSIONS = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts', 'jsx', 'tsx'];
