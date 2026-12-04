import { explain } from '../i18n/messages.js';
import type {
  Certainty,
  Requirement,
  RuntimeName,
  RuntimeVersion,
  Service,
} from '../report/types.js';
import type { Inspection } from './inspection.js';

export interface DeployableSize {
  files: number;
  bytes: number;
  /** Where the counted files are: the build output when there is one, otherwise the app root. */
  path: string;
}

function versionFor(
  versions: readonly RuntimeVersion[],
  runtime: RuntimeName,
): RuntimeVersion | undefined {
  return versions.find((v) => v.runtime === runtime);
}

/** The runtime a build command needs: stated by the inspector, or read from the command itself. */
function buildRuntimeOf(inspection: Inspection): RuntimeName | null {
  if (inspection.buildRuntime) return inspection.buildRuntime;
  const command = inspection.build.command ?? '';
  if (/\b(npm|pnpm|yarn|bun|npx|next|nuxt|vite|ng|gatsby|astro)\b/.test(command)) return 'node';
  if (/\bcomposer\b/.test(command)) return 'php';
  if (command === '') return 'node';
  return null;
}

function serverRuntime(
  versions: readonly RuntimeVersion[],
  language: RuntimeName | null,
): RuntimeName | null {
  if (language) return language;
  const first = versions.find((v) => v.runtime !== 'hugo' && v.runtime !== 'ruby');
  return first?.runtime ?? null;
}

/**
 * Turns what the inspectors found into hosting requirements. Each requirement carries its own
 * certainty, so a profile check can tell a hard requirement from a hint.
 */
export function deriveRequirements(
  inspection: Inspection,
  versions: readonly RuntimeVersion[],
  services: readonly Service[],
  serverLanguage: RuntimeName | null,
  size: DeployableSize | null,
): Requirement[] {
  const requirements: Requirement[] = [];
  const { server } = inspection;

  if (server.execution === 'none') {
    requirements.push({
      id: 'static-files',
      kind: 'static-files',
      certainty: server.certainty,
      phase: 'runtime',
      reason: explain('requirement.static-files'),
      alternatives: [],
    });
  }

  if (inspection.build.required) {
    const runtime = buildRuntimeOf(inspection);
    const version = runtime ? versionFor(versions, runtime) : undefined;
    requirements.push({
      id: runtime ? `build-step:${runtime}` : 'build-step',
      kind: 'build-step',
      certainty: inspection.build.command ? 'confirmed' : 'likely',
      phase: 'build',
      ...(runtime ? { runtime } : {}),
      ...(version?.range ? { range: version.range } : {}),
      reason: explain('requirement.build-step', {
        command: inspection.build.command ?? '-',
        runtime: runtime ?? '-',
      }),
      alternatives: [],
    });
  }

  if (server.execution === 'persistent') {
    const runtime = serverRuntime(versions, serverLanguage);
    const version = runtime ? versionFor(versions, runtime) : undefined;
    const avoidable =
      inspection.static.status === 'after-changes' && inspection.static.blockers.length === 0;
    requirements.push({
      id: `persistent-process${runtime ? `:${runtime}` : ''}`,
      kind: 'persistent-process',
      certainty: server.certainty,
      phase: 'runtime',
      ...(runtime ? { runtime } : {}),
      ...(version?.range ? { range: version.range } : {}),
      reason: explain('requirement.persistent-process', { runtime: runtime ?? '-' }),
      alternatives: avoidable ? inspection.static.changes : [],
    });
  }

  if (server.execution === 'per-request') {
    const version = versionFor(versions, 'php');
    requirements.push({
      id: 'runtime:php',
      kind: 'runtime',
      certainty: server.certainty,
      phase: 'runtime',
      runtime: 'php',
      ...(version?.range ? { range: version.range } : {}),
      reason: explain('requirement.runtime-php', { range: version?.range ?? '-' }),
      alternatives: [],
    });
  }

  for (const extension of inspection.phpExtensions) {
    requirements.push({
      id: `php-extension:${extension.name}`,
      kind: 'php-extension',
      certainty: extension.certainty,
      phase: 'runtime',
      extension: extension.name,
      reason: explain('requirement.php-extension', { name: extension.name }, extension.evidence),
      alternatives: [],
    });
  }

  for (const service of services) {
    if (service.kind !== 'database' && !(service.kind === 'cache' && service.engine === 'redis'))
      continue;
    if (requirements.some((r) => r.id === `database:${service.engine}`)) continue;
    requirements.push({
      id: `database:${service.engine}`,
      kind: 'database',
      certainty: service.certainty,
      phase: 'runtime',
      engine: service.engine,
      reason: explain('requirement.database', { engine: service.engine }, service.evidence),
      alternatives: [],
    });
  }

  const background = [
    ['websockets', 'websockets'],
    ['workers', 'background-workers'],
    ['scheduledTasks', 'scheduled-tasks'],
  ] as const;
  for (const [slot, kind] of background) {
    const evidence = inspection.background[slot];
    if (evidence.length === 0) continue;
    const direct = evidence.some((e) => e.kind !== 'dependency');
    requirements.push({
      id: kind,
      kind,
      certainty: direct ? 'confirmed' : 'likely',
      phase: 'runtime',
      reason: explain(
        `requirement.${kind}`,
        {
          detail: evidence
            .map((e) => e.detail ?? e.path)
            .slice(0, 3)
            .join(', '),
        },
        evidence,
      ),
      alternatives: [],
    });
  }

  if (inspection.containerRequired) {
    requirements.push({
      id: 'container',
      kind: 'container',
      certainty: inspection.containerRequired,
      phase: 'runtime',
      reason: explain('requirement.container'),
      alternatives: [],
    });
  }

  if (
    inspection.routing.spaFallback === 'required' ||
    inspection.routing.spaFallback === 'configured'
  ) {
    requirements.push({
      id: 'spa-fallback',
      kind: 'spa-fallback',
      certainty: 'likely',
      phase: 'runtime',
      reason: explain(
        inspection.routing.spaFallback === 'configured'
          ? 'requirement.spa-fallback-configured'
          : 'requirement.spa-fallback',
      ),
      alternatives: [],
    });
  }

  if (inspection.urlRewrites.length > 0) {
    requirements.push({
      id: 'url-rewrites',
      kind: 'url-rewrites',
      certainty: 'likely',
      phase: 'runtime',
      reason: explain('requirement.url-rewrites', {}, inspection.urlRewrites),
      alternatives: [],
    });
  }

  if (inspection.writableStorage.length > 0) {
    requirements.push({
      id: 'writable-storage',
      kind: 'writable-storage',
      certainty: 'likely',
      phase: 'runtime',
      reason: explain('requirement.writable-storage', {}, inspection.writableStorage),
      alternatives: [],
    });
  }

  if (size && size.files > 0) {
    const certainty: Certainty = 'likely';
    requirements.push(
      {
        id: 'disk-space',
        kind: 'disk-space',
        certainty,
        phase: 'runtime',
        amount: size.bytes,
        reason: size.path
          ? explain('requirement.disk-space', { bytes: size.bytes, path: size.path })
          : explain('requirement.disk-space-root', { bytes: size.bytes }),
        alternatives: [],
      },
      {
        id: 'file-count',
        kind: 'file-count',
        certainty,
        phase: 'runtime',
        amount: size.files,
        reason: size.path
          ? explain('requirement.file-count', { count: size.files, path: size.path })
          : explain('requirement.file-count-root', { count: size.files }),
        alternatives: [],
      },
    );
  }
  return requirements;
}
