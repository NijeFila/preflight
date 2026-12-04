import {
  BUILTIN_PROFILES,
  HOSTING_CATEGORIES,
  translate,
  type AppReport,
  type CompatibilityCheck,
  type CompatibilityResult,
  type Finding,
  type HostingCategory,
  type HostingProfile,
  type Locale,
  type MessageKey,
  type RequirementKind,
} from '@nijefila/preflight';
import type { I18n } from '../i18n';
import { checkTone, severityTone, worstTone, type Tone } from './status';

export type CellId = 'server' | 'build' | 'database' | 'routing' | 'security';

export interface Cell {
  id: CellId;
  tone: Tone;
  /** Short status word, e.g. "Not met". */
  word: string;
  /** What the project needs for this item, e.g. "Node.js process". */
  detail: string;
}

const CELL_OF: Readonly<Record<RequirementKind, CellId>> = {
  'static-files': 'server',
  runtime: 'server',
  'persistent-process': 'server',
  'php-extension': 'server',
  container: 'server',
  websockets: 'server',
  'background-workers': 'server',
  'scheduled-tasks': 'server',
  'writable-storage': 'server',
  'disk-space': 'server',
  'file-count': 'server',
  'build-step': 'build',
  database: 'database',
  'spa-fallback': 'routing',
  'url-rewrites': 'routing',
};

/** Findings that are about the build or routing rather than security. */
const BUILD_FINDINGS = new Set([
  'deploy.build-required',
  'deploy.static-export-conflict',
  'deploy.missing-entry',
]);
const ROUTING_FINDINGS = new Set(['deploy.spa-fallback']);

const ENGINES = new Set([
  'mysql',
  'mariadb',
  'postgresql',
  'sqlite',
  'mongodb',
  'redis',
  'sqlserver',
]);
const RUNTIMES = new Set(['node', 'php', 'python', 'go', 'rust', 'ruby', 'hugo']);

export function engineName(i18n: I18n, engine: string): string {
  return ENGINES.has(engine) ? i18n.lib(`engine.${engine}` as MessageKey) : engine;
}

export function runtimeName(i18n: I18n, runtime: string): string {
  return RUNTIMES.has(runtime) ? i18n.lib(`runtime.${runtime}` as MessageKey) : runtime;
}

export function categoryName(i18n: I18n, category: string): string {
  return (HOSTING_CATEGORIES as readonly string[]).includes(category)
    ? i18n.lib(`category.${category}` as MessageKey)
    : category;
}

/**
 * Built-in profiles are named in English. Their verdicts and prompts quote the profile name, so a
 * built-in profile gets its category's name and description in the given language.
 */
export function localizeProfile(profile: HostingProfile, locale: Locale): HostingProfile {
  const category = profile.id as HostingCategory;
  if (BUILTIN_PROFILES[category] !== profile) return profile;
  return {
    ...profile,
    name: translate(locale, `category.${category}`),
    description: translate(locale, `category.${category}.description`),
  };
}

const STATUS_RANK: Readonly<Record<CompatibilityCheck['status'], number>> = {
  unmet: 4,
  'change-required': 3,
  verify: 2,
  unknown: 1,
  met: 0,
};

/**
 * The annunciator cells at the top of the results: the requirement checks for the selected
 * hosting grouped into a few plain items, plus the security findings.
 */
export function stripCells(
  app: AppReport,
  compatibility: CompatibilityResult,
  findings: readonly Finding[],
  i18n: I18n,
): Cell[] {
  const { t, lib } = i18n;
  const kindOf = (id: string): RequirementKind =>
    app.requirements.find((r) => r.id === id)?.kind ??
    (id === 'php-extensions' ? 'php-extension' : (id.split(':')[0] as RequirementKind));

  const fromChecks = (
    cell: CellId,
    related: readonly Finding[] = [],
  ): Pick<Cell, 'tone' | 'word'> => {
    const checks = compatibility.checks.filter(
      (check) => CELL_OF[kindOf(check.requirement)] === cell,
    );
    const worst = checks.reduce<CompatibilityCheck | null>(
      (a, b) => (a === null || STATUS_RANK[b.status] > STATUS_RANK[a.status] ? b : a),
      null,
    );
    const checkResult: Pick<Cell, 'tone' | 'word'> = worst
      ? { tone: checkTone(worst.status), word: lib(`status.${worst.status}`) }
      : { tone: 'go', word: t('strip.notNeeded') };
    const findingTone = worstTone(
      related
        .map((f) => severityTone(f.severity))
        .filter((tone) => tone === 'stop' || tone === 'caution'),
      'go',
    );
    if (worstTone([findingTone, checkResult.tone]) === checkResult.tone) return checkResult;
    return { tone: findingTone, word: findingTone === 'stop' ? t('strip.fix') : t('strip.review') };
  };

  const persistent = app.requirements.find((r) => r.kind === 'persistent-process');
  const serverDetail = (() => {
    switch (app.server.execution) {
      case 'none':
        return t('strip.server.none');
      case 'per-request':
        return t('strip.server.perRequest');
      case 'persistent':
        if (persistent?.runtime)
          return t('strip.server.persistent', { runtime: runtimeName(i18n, persistent.runtime) });
        return app.requirements.some((r) => r.kind === 'container')
          ? t('strip.server.container')
          : t('strip.server.process');
      case 'unknown':
        return t('strip.undetermined');
    }
  })();

  const build = app.build;
  const buildDetail =
    build.required === false
      ? t('strip.build.none')
      : build.required === null
        ? t('strip.undetermined')
        : build.artifact
          ? t('strip.build.ready')
          : t('strip.build.needed');

  const engines = app.requirements
    .filter((r) => r.kind === 'database')
    .map((r) => engineName(i18n, r.engine ?? '?'));

  const routingDetail =
    app.routing.spaFallback === 'required'
      ? t('strip.routing.fallback')
      : app.routing.spaFallback === 'configured'
        ? t('strip.routing.configured')
        : app.requirements.some((r) => r.kind === 'url-rewrites')
          ? t('strip.routing.rewrites')
          : t('strip.routing.plain');

  const security = findings.filter((f) => f.category === 'security');
  const securityTone = worstTone(
    security.map((f) => severityTone(f.severity)),
    'go',
  );
  const securityWord =
    security.length === 0
      ? t('strip.nothingFound')
      : securityTone === 'stop'
        ? t('strip.fix')
        : securityTone === 'caution'
          ? t('strip.review')
          : t('strip.notes');

  return [
    { id: 'server', ...fromChecks('server'), detail: serverDetail },
    {
      id: 'build',
      ...fromChecks(
        'build',
        findings.filter((f) => BUILD_FINDINGS.has(f.id)),
      ),
      detail: buildDetail,
    },
    {
      id: 'database',
      ...fromChecks('database'),
      detail: engines.length > 0 ? engines.join(', ') : t('strip.database.none'),
    },
    {
      id: 'routing',
      ...fromChecks(
        'routing',
        findings.filter((f) => ROUTING_FINDINGS.has(f.id)),
      ),
      detail: routingDetail,
    },
    {
      id: 'security',
      tone: securityTone,
      word: securityWord,
      detail:
        security.length > 0
          ? t('strip.findings', { count: security.length })
          : t('strip.security.checked'),
    },
  ];
}
