import { explain, type MessageKey } from '../i18n/messages.js';
import type {
  AppReport,
  CategoryRecommendation,
  CheckStatus,
  CompatibilityCheck,
  CompatibilityResult,
  Explanation,
  Params,
  Report,
  Requirement,
  Verdict,
} from '../report/types.js';
import { BUILTIN_PROFILES, CATEGORY_ORDER, isBuiltinProfile } from './builtin.js';
import type { HostingProfile, RuntimeSupport } from './profile.js';
import { flavorFor, matchingVersions } from './version-range.js';

const MB = 1024 * 1024;

function check(
  requirement: string,
  status: CheckStatus,
  key: MessageKey,
  params: Params = {},
  changes: Explanation[] = [],
): CompatibilityCheck {
  return { requirement, status, reason: explain(key, params), changes };
}

function runtimeSupport(profile: HostingProfile, runtime: string): RuntimeSupport | undefined {
  return (profile.runtimes as Record<string, RuntimeSupport | undefined> | undefined)?.[runtime];
}

function versionCheck(requirement: Requirement, support: RuntimeSupport): CompatibilityCheck {
  const runtime = requirement.runtime ?? '';
  if (!requirement.range)
    return check(
      requirement.id,
      support.versions ? 'met' : 'verify',
      'compat.runtime.any-version',
      { runtime },
    );
  if (!support.versions)
    return check(requirement.id, 'verify', 'compat.runtime.verify-version', {
      runtime,
      range: requirement.range,
    });
  const matching = matchingVersions(requirement.range, support.versions, flavorFor(runtime));
  if (matching === null)
    return check(requirement.id, 'verify', 'compat.runtime.unparsed-range', {
      runtime,
      range: requirement.range,
    });
  if (matching.length === 0) {
    return check(requirement.id, 'unmet', 'compat.runtime.version-unmet', {
      runtime,
      range: requirement.range,
      available: support.versions.join(', '),
    });
  }
  return check(requirement.id, 'met', 'compat.runtime.version-met', {
    runtime,
    range: requirement.range,
    matching: matching.join(', '),
  });
}

function checkRequirement(
  requirement: Requirement,
  app: AppReport,
  profile: HostingProfile,
): CompatibilityCheck | null {
  const id = requirement.id;
  switch (requirement.kind) {
    case 'static-files': {
      const supported = profile.static?.supported;
      if (supported === undefined) return check(id, 'unknown', 'compat.static.unknown');
      return check(
        id,
        supported ? 'met' : 'unmet',
        supported ? 'compat.static.met' : 'compat.static.unmet',
      );
    }
    case 'build-step': {
      const onServer = profile.deployment?.buildOnServer;
      const { runtime, range } = requirement;
      const support = runtime ? runtimeSupport(profile, runtime) : undefined;
      const command = app.build.command ?? '-';
      if (onServer === true && runtime && support?.supported) {
        const offered = support.versions;
        if (range && offered && matchingVersions(range, offered, flavorFor(runtime))?.length === 0)
          return check(
            id,
            'change-required',
            'compat.build.local-version',
            { runtime, range, available: offered.join(', ') },
            [explain('compat.change.build-locally', { command })],
          );
        return check(id, 'met', 'compat.build.on-server', { command });
      }
      // Building before the upload works everywhere; only the wording depends on the profile.
      if (onServer === undefined) return check(id, 'met', 'compat.build.unknown', { command });
      return check(id, 'met', 'compat.build.local', { command });
    }
    case 'runtime':
    case 'persistent-process': {
      const runtime = requirement.runtime;
      const support = runtime ? runtimeSupport(profile, runtime) : undefined;
      const needsProcess = requirement.kind === 'persistent-process';
      const processes = profile.processes?.persistent;
      if (support?.supported && (!needsProcess || processes === true))
        return versionCheck(requirement, support);
      if (profile.containers?.supported) {
        return app.container?.dockerfile
          ? check(id, 'met', 'compat.process.container', { runtime: runtime ?? '-' })
          : check(
              id,
              'change-required',
              'compat.process.containerize',
              { runtime: runtime ?? '-' },
              [explain('compat.change.dockerfile')],
            );
      }
      if (requirement.alternatives.length > 0 && profile.static?.supported) {
        return check(
          id,
          'change-required',
          'compat.process.static-alternative',
          { runtime: runtime ?? '-' },
          requirement.alternatives,
        );
      }
      if (needsProcess && processes === false)
        return check(id, 'unmet', 'compat.process.unsupported', { runtime: runtime ?? '-' });
      if (needsProcess && processes === undefined && (support?.supported || !runtime)) {
        return check(id, 'unknown', 'compat.process.unknown', { runtime: runtime ?? '-' });
      }
      if (!runtime) return check(id, 'unknown', 'compat.process.unknown-runtime');
      if (support === undefined) return check(id, 'unknown', 'compat.runtime.unknown', { runtime });
      return check(id, 'unmet', 'compat.runtime.unsupported', { runtime });
    }
    case 'database': {
      const engine = requirement.engine ?? '';
      // SQLite is a file inside the application; the writable storage it needs is checked apart.
      if (engine === 'sqlite') return check(id, 'met', 'compat.database.sqlite');
      if (!profile.databases) return check(id, 'unknown', 'compat.database.unknown', { engine });
      const engines = profile.databases.engines.map((e) => e.engine as string);
      const equivalent = engine === 'mysql' ? 'mariadb' : engine === 'mariadb' ? 'mysql' : null;
      if (engines.includes(engine)) return check(id, 'met', 'compat.database.met', { engine });
      if (equivalent && engines.includes(equivalent))
        return check(id, 'met', 'compat.database.compatible', { engine, equivalent });
      // Hosting that bundles no databases at all expects them as separate services; that is a
      // purchase to confirm, not a change to the project.
      if (engines.length === 0 && profile.databases.external)
        return check(id, 'verify', 'compat.database.separate', { engine });
      if (profile.databases.external) {
        return check(id, 'change-required', 'compat.database.external', { engine }, [
          explain('compat.change.external-database', { engine }),
        ]);
      }
      if (profile.databases.external === undefined)
        return check(id, 'unknown', 'compat.database.unlisted', { engine });
      return check(id, 'unmet', 'compat.database.unmet', { engine });
    }
    case 'php-extension':
      return null;
    case 'websockets':
    case 'background-workers':
    case 'scheduled-tasks': {
      const field =
        requirement.kind === 'websockets'
          ? 'websockets'
          : requirement.kind === 'background-workers'
            ? 'backgroundWorkers'
            : 'scheduledTasks';
      const value = profile.processes?.[field];
      if (value === true) return check(id, 'met', `compat.${requirement.kind}.met`);
      if (value === undefined) return check(id, 'unknown', `compat.${requirement.kind}.unknown`);
      if (
        requirement.kind === 'background-workers' &&
        app.server.execution === 'per-request' &&
        profile.processes?.scheduledTasks
      ) {
        return check(id, 'change-required', 'compat.background-workers.cron', {}, [
          explain('compat.change.worker-from-cron'),
        ]);
      }
      return check(id, 'unmet', `compat.${requirement.kind}.unmet`);
    }
    case 'container': {
      const supported = profile.containers?.supported;
      if (supported === undefined) return check(id, 'unknown', 'compat.container.unknown');
      return check(
        id,
        supported ? 'met' : 'unmet',
        supported ? 'compat.container.met' : 'compat.container.unmet',
      );
    }
    case 'spa-fallback': {
      const support = profile.static?.spaFallback;
      const configured = app.routing.spaFallback === 'configured';
      if (support === undefined) return check(id, 'unknown', 'compat.spa.unknown');
      if (support === 'automatic') return check(id, 'met', 'compat.spa.automatic');
      if (support === 'configurable')
        return check(id, configured ? 'met' : 'verify', 'compat.spa.configurable');
      if (support === 'htaccess') {
        return configured
          ? check(id, 'met', 'compat.spa.htaccess-present')
          : check(id, 'change-required', 'compat.spa.htaccess', {}, [
              explain('compat.change.spa-htaccess'),
            ]);
      }
      return check(id, 'change-required', 'compat.spa.unsupported', {}, [
        explain('compat.change.hash-routing'),
      ]);
    }
    case 'url-rewrites': {
      if (profile.access?.htaccess === true) return check(id, 'met', 'compat.rewrites.htaccess');
      if (profile.access?.serverConfig === true)
        return check(id, 'change-required', 'compat.rewrites.server-config', {}, [
          explain('compat.change.server-rewrites'),
        ]);
      if (profile.access?.htaccess === false && profile.access.serverConfig === false)
        return check(id, 'unmet', 'compat.rewrites.unmet');
      return check(id, 'unknown', 'compat.rewrites.unknown');
    }
    case 'writable-storage': {
      const writable = profile.storage?.writable;
      if (writable === undefined) return check(id, 'verify', 'compat.storage.verify');
      return check(
        id,
        writable ? 'met' : 'unmet',
        writable ? 'compat.storage.met' : 'compat.storage.unmet',
      );
    }
    case 'disk-space': {
      const limit = profile.storage?.diskMB;
      if (limit === undefined || requirement.amount === undefined) return null;
      const needed = Math.ceil(requirement.amount / MB);
      return check(
        id,
        needed <= limit ? 'met' : 'unmet',
        needed <= limit ? 'compat.disk.met' : 'compat.disk.unmet',
        { needed, limit },
      );
    }
    case 'file-count': {
      const limit = profile.storage?.maxFiles;
      if (limit === undefined || requirement.amount === undefined) return null;
      const count = requirement.amount;
      return check(
        id,
        count <= limit ? 'met' : 'unmet',
        count <= limit ? 'compat.files.met' : 'compat.files.unmet',
        { count, limit },
      );
    }
  }
}

/** PHP extensions are checked together: listing a dozen identical "verify" rows helps nobody. */
function extensionCheck(app: AppReport, profile: HostingProfile): CompatibilityCheck | null {
  const required = app.requirements.filter((r) => r.kind === 'php-extension');
  if (required.length === 0) return null;
  const names = required.map((r) => r.extension ?? '');
  const available = profile.runtimes?.php?.extensions;
  if (profile.runtimes?.php?.supported === false) return null;
  if (!available)
    return check('php-extensions', 'verify', 'compat.extensions.verify', {
      names: names.join(', '),
    });
  const lower = new Set(available.map((name) => name.toLowerCase()));
  const missingHard = required.filter(
    (r) => !lower.has((r.extension ?? '').toLowerCase()) && r.certainty !== 'possible',
  );
  if (missingHard.length > 0) {
    return check('php-extensions', 'unmet', 'compat.extensions.unmet', {
      names: missingHard.map((r) => r.extension ?? '').join(', '),
    });
  }
  return check('php-extensions', 'met', 'compat.extensions.met', { count: names.length });
}

const VERDICT_RANK: Record<Verdict, number> = {
  compatible: 0,
  'compatible-with-changes': 1,
  'insufficient-information': 2,
  incompatible: 3,
};

function worse(a: Verdict, b: Verdict): Verdict {
  return VERDICT_RANK[a] >= VERDICT_RANK[b] ? a : b;
}

/**
 * Compares one application's requirements with a hosting profile.
 *
 * Verdict precedence: a definite blocker (an unmet requirement the analysis is confident about)
 * makes the result incompatible; otherwise any unknown that matters makes it insufficient
 * information; otherwise required changes make it compatible with changes. Requirements that
 * are only `possible` never make an app incompatible on their own: they lower the verdict to
 * insufficient information instead.
 */
export function evaluateApp(app: AppReport, profile: HostingProfile): CompatibilityResult {
  const checks: CompatibilityCheck[] = [];
  let verdict: Verdict = 'compatible';
  const certaintyOf = (id: string): Requirement['certainty'] =>
    app.requirements.find((r) => r.id === id)?.certainty ??
    (id === 'php-extensions' ? 'likely' : 'confirmed');

  for (const requirement of app.requirements) {
    const result = checkRequirement(requirement, app, profile);
    if (result) checks.push(result);
  }
  const extensions = extensionCheck(app, profile);
  if (extensions) checks.push(extensions);

  for (const result of checks) {
    const certainty = certaintyOf(result.requirement);
    if (result.status === 'unmet')
      verdict = worse(
        verdict,
        certainty === 'possible' ? 'insufficient-information' : 'incompatible',
      );
    else if (result.status === 'unknown' && certainty !== 'possible')
      verdict = worse(verdict, 'insufficient-information');
    else if (result.status === 'change-required')
      verdict = worse(verdict, 'compatible-with-changes');
  }

  if (app.role === 'unknown' || app.requirements.length === 0 || app.ambiguities.length > 0) {
    verdict = worse(verdict, 'insufficient-information');
  }

  const counts = {
    unmet: checks.filter((c) => c.status === 'unmet').length,
    changes: checks.filter((c) => c.status === 'change-required').length,
    unknown: checks.filter((c) => c.status === 'unknown').length,
    verify: checks.filter((c) => c.status === 'verify').length,
  };
  return {
    app: app.root,
    profile: { id: profile.id, name: profile.name, category: profile.category ?? null },
    verdict,
    summary: explain(`compat.verdict.${verdict}`, {
      profile: isBuiltinProfile(profile) ? profile.id : profile.name,
      builtin: isBuiltinProfile(profile) ? 'yes' : 'no',
      ...counts,
    }),
    checks,
  };
}

export function isDeployable(app: AppReport): boolean {
  return app.role === 'application' || app.role === 'static-site' || app.role === 'build-output';
}

/** Compatibility of every deployable application in a report with one profile. */
export function evaluateCompatibility(
  report: Pick<Report, 'apps'>,
  profile: HostingProfile,
): CompatibilityResult[] {
  return report.apps.filter(isDeployable).map((app) => evaluateApp(app, profile));
}

/** The simplest built-in hosting category each deployable application fits. */
export function recommendCategories(report: Pick<Report, 'apps'>): CategoryRecommendation[] {
  return report.apps.filter(isDeployable).map((app) => {
    const results = CATEGORY_ORDER.map((category) => ({
      category,
      result: evaluateApp(app, BUILTIN_PROFILES[category]),
    }));
    const compatible = results.filter((r) => r.result.verdict === 'compatible');
    const withChanges = results.filter((r) => r.result.verdict === 'compatible-with-changes');
    const chosen = compatible[0] ?? withChanges[0];
    if (!chosen) {
      return {
        app: app.root,
        category: null,
        verdict: null,
        alternatives: [],
        explanation: explain('recommend.none'),
      };
    }
    const alternatives = [...compatible, ...withChanges]
      .filter((r) => r !== chosen)
      .map((r) => r.category)
      .slice(0, 3);
    return {
      app: app.root,
      category: chosen.category,
      verdict: chosen.result.verdict,
      alternatives,
      explanation: explain(
        chosen.result.verdict === 'compatible' ? 'recommend.compatible' : 'recommend.with-changes',
        {
          category: chosen.category,
        },
      ),
    };
  });
}
