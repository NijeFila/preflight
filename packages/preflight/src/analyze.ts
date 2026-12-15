import { evaluateCompatibility, isDeployable, recommendCategories } from './compat/evaluate.js';
import { parseProfile, type HostingProfile } from './compat/profile.js';
import { AnalysisContext } from './context.js';
import { discoverRoots } from './detect/roots.js';
import { throwIfAborted } from './errors.js';
import { collectFindings } from './findings/collect.js';
import { explain } from './i18n/messages.js';
import type { Inventory } from './inventory/inventory.js';
import { walkSource, type Progress } from './inventory/walk.js';
import { resolveLimits, type Limits } from './limits.js';
import { localizeReport } from './report/localize.js';
import { analyzeApp } from './runtime/analyze-app.js';
import {
  REPORT_SCHEMA_VERSION,
  type AppReport,
  type Explanation,
  type Locale,
  type ProjectKind,
  type Report,
  type Severity,
} from './report/types.js';
import type { ProjectSource } from './source/source.js';
import { isWithin } from './source/paths.js';
import { VERSION } from './version.js';

export interface AnalyzeOptions {
  limits?: Partial<Limits>;
  /** When given, the report includes a compatibility result for every deployable application. */
  profile?: HostingProfile;
  locale?: Locale;
  signal?: AbortSignal;
  onProgress?: (progress: Progress) => void;
  /** Fixed timestamp for reproducible reports. Defaults to the current time. */
  now?: Date;
}

/**
 * Analyses a project without executing any of it: lists files within the limits, detects
 * applications and frameworks, derives runtime and hosting requirements, and runs the finding
 * rules.
 */
export async function analyze(
  source: ProjectSource,
  options: AnalyzeOptions = {},
): Promise<Report> {
  const limits = resolveLimits(options.limits);
  const profile = options.profile ? parseProfile(options.profile) : undefined;
  const { signal, onProgress } = options;
  throwIfAborted(signal);

  const inventory = await walkSource(source, { limits, signal, onProgress });
  const context = new AnalysisContext(source, inventory, limits, signal);
  onProgress?.({ phase: 'analyzing', done: 0 });

  const discovery =
    inventory.files.size > 0
      ? await discoverRoots(context)
      : { roots: [], monorepo: null, truncated: false };
  // A monorepo's top shares its lockfile, Node version and workspace role with the applications
  // inside it. So does a top folder with no framework of its own that only runs nested apps, as
  // in client/ and server/ projects started with concurrently. An application with a folder of
  // its own inside, such as a React app with Firebase functions, shares nothing.
  const top = discovery.roots[0] ?? null;
  let monorepoTop = discovery.monorepo ? top : null;
  const apps: AppReport[] = [];
  for (const root of discovery.roots) {
    throwIfAborted(signal);
    const nested = discovery.roots.filter((other) => other !== root && isWithin(other, root));
    let app = await analyzeApp(context, root, nested, monorepoTop);
    if (root === top && monorepoTop === null && nested.length > 0 && app.primary === null) {
      monorepoTop = top;
      app = await analyzeApp(context, root, nested, monorepoTop);
    }
    apps.push(app);
  }

  const findings = await collectFindings(context, apps, onProgress);
  onProgress?.({ phase: 'finishing', done: 0 });

  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const finding of findings) counts[finding.severity]++;
  const highestSeverity =
    (['critical', 'high', 'medium', 'low', 'info'] as const).find((s) => counts[s] > 0) ?? null;

  const report: Report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    tool: { name: 'preflight', version: VERSION },
    locale: 'en',
    generatedAt: (options.now ?? new Date()).toISOString(),
    source: { kind: source.kind, name: source.name },
    inventory: {
      files: inventory.files.size,
      bytes: inventory.totalBytes,
      complete: inventory.complete,
      skippedDirectories: [...inventory.skipped],
      omissions: [...inventory.omissions],
    },
    project: {
      kind: projectKind(inventory, apps, discovery.monorepo !== null),
      monorepo: discovery.monorepo,
    },
    apps,
    findings,
    compatibility: profile ? evaluateCompatibility({ apps }, profile) : [],
    recommendations: recommendCategories({ apps }),
    limitations: limitations(context, discovery.truncated),
    summary: {
      highestSeverity,
      findings: counts,
      deployableApps: apps.filter(isDeployable).length,
    },
  };
  if (options.locale && options.locale !== 'en') localizeReport(report, options.locale);
  return report;
}

function projectKind(
  inventory: Inventory,
  apps: readonly AppReport[],
  monorepo: boolean,
): ProjectKind {
  if (inventory.files.size === 0) return 'empty';
  const known = apps.filter((app) => app.role !== 'unknown');
  if (known.length === 0) return 'unrecognized';
  if (monorepo && apps.length > 1) return 'monorepo';
  if (apps.filter(isDeployable).length > 1) return 'multiple';
  if (apps.length === 1 && apps[0]?.role === 'build-output') return 'build-output';
  return 'single';
}

function limitations(context: AnalysisContext, rootsTruncated: boolean): Explanation[] {
  const list: Explanation[] = [
    explain('limitation.static-analysis'),
    explain('limitation.no-guarantee'),
  ];
  for (const omission of context.inventory.omissions) {
    list.push(
      explain(`limitation.${omission.reason}`, { files: omission.files, bytes: omission.bytes }),
    );
  }
  const unreadable = { 'too-large': 0, binary: 0, unreadable: 0, unsafe: 0 };
  for (const reason of context.unreadable.values()) unreadable[reason]++;
  if (unreadable['too-large'] > 0) {
    list.push(
      explain('limitation.text-too-large', {
        count: unreadable['too-large'],
        limit: context.limits.maxTextFileBytes,
      }),
    );
  }
  if (unreadable.unreadable > 0)
    list.push(explain('limitation.unreadable', { count: unreadable.unreadable }));
  if (unreadable.unsafe > 0)
    list.push(explain('limitation.unsafe-entries', { count: unreadable.unsafe }));
  if (rootsTruncated) list.push(explain('limitation.max-roots'));
  return list;
}
