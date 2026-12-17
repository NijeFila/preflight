import { appendFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import {
  analyze,
  isLocale,
  isPreflightError,
  PreflightError,
  renderMarkdown,
  renderSarif,
  type Report,
  type Severity,
} from '@nijefila/preflight';
import {
  analysisGaps,
  applyIgnores,
  confineToProject,
  leastCompatible,
  loadConfig,
  optionPath,
  parseThresholds,
  resolveProfile,
  thresholdReached,
} from '@nijefila/preflight/cli';
import { openPath } from '@nijefila/preflight/node';

/** What the action reads from and writes to; real values come from the runner's environment. */
export interface ActionEnvironment {
  env: Readonly<Record<string, string | undefined>>;
  stdout: (text: string) => void;
}

/** GitHub shows at most 10 annotations of each level for a step and drops the rest. */
const MAX_PER_LEVEL = 10;

function input(env: ActionEnvironment['env'], name: string, fallback = ''): string {
  return (env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] ?? '').trim() || fallback;
}

function booleanInput(env: ActionEnvironment['env'], name: string, fallback: boolean): boolean {
  const value = input(env, name).toLowerCase();
  if (value === '') return fallback;
  if (['true', 'yes', '1'].includes(value)) return true;
  if (['false', 'no', '0'].includes(value)) return false;
  throw new PreflightError('options-invalid', `Input "${name}" must be true or false.`);
}

/** Workflow commands are line based: escaping stops project text from starting a new command. */
function escapeData(value: string): string {
  return value.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

function escapeProperty(value: string): string {
  return escapeData(value).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

function level(severity: Severity): 'error' | 'warning' | 'notice' {
  if (severity === 'critical' || severity === 'high') return 'error';
  return severity === 'medium' ? 'warning' : 'notice';
}

/**
 * Workflow commands for the findings, most severe first, with the reason the step fails (if it
 * does) ahead of them so GitHub's per-level limit cannot drop it. Files inside a ZIP archive are
 * not in the repository: their path goes into the title instead of `file=`.
 */
export function annotations(
  report: Report,
  prefix: string,
  failure: string | null = null,
  archive: string | null = null,
): string[] {
  const lines: string[] = [];
  const counts = { error: 0, warning: 0, notice: 0 };
  if (failure !== null) {
    lines.push(`::error title=Preflight::${escapeData(failure)}`);
    counts.error++;
  }
  for (const finding of report.findings) {
    const kind = level(finding.severity);
    if (counts[kind] >= MAX_PER_LEVEL) continue;
    counts[kind]++;
    const location = finding.locations[0];
    // Folder-level findings ('.' or an app root) are annotated without a file.
    const path =
      location !== undefined &&
      location.path !== '.' &&
      !report.apps.some((app) => app.root === location.path)
        ? location.path
        : null;
    let title = `${finding.title} [${finding.id}]`;
    const properties: string[] = [];
    if (path !== null && archive !== null) title += ` (${archive}: ${path})`;
    else if (path !== null) {
      properties.push(`file=${escapeProperty(prefix ? `${prefix}/${path}` : path)}`);
      if (location?.line !== undefined) properties.push(`line=${location.line}`);
    }
    properties.push(`title=${escapeProperty(title)}`);
    lines.push(
      `::${kind} ${properties.join(',')}::${escapeData(`${finding.detail} ${finding.fix}`)}`,
    );
  }
  return lines;
}

async function setOutputs(
  file: string | undefined,
  outputs: Record<string, string>,
): Promise<void> {
  if (!file) return;
  const lines = Object.entries(outputs).map(([name, value]) => {
    const delimiter = `preflight_${crypto.randomUUID()}`;
    return `${name}<<${delimiter}\n${value}\n${delimiter}\n`;
  });
  await appendFile(file, lines.join(''));
}

/** Runs the check and returns the process exit code. Nothing leaves the runner. */
export async function runAction(environment: ActionEnvironment): Promise<number> {
  const { env, stdout } = environment;
  const workspace = env.GITHUB_WORKSPACE ?? process.cwd();
  try {
    const path = input(env, 'path', '.');
    const projectPath = resolve(workspace, path);
    // Also through links: a pull request can add a link to a folder outside the workspace.
    await confineToProject(
      workspace,
      path,
      `Input "path" must point inside the workspace: "${path}".`,
    );
    const prefix = relative(workspace, projectPath).replace(/\\/g, '/');
    const isArchive = await stat(projectPath).then(
      (info) => info.isFile(),
      () => false,
    );

    // The runner passes an empty string for inputs the workflow leaves out, so preflight.json
    // can supply them.
    const config = await loadConfig(undefined, projectPath);
    const language = input(env, 'language', config.lang ?? 'en');
    if (!isLocale(language))
      throw new PreflightError(
        'options-invalid',
        `${input(env, 'language') ? 'Input "language"' : '"lang" in preflight.json'} must be "en" or "sr".`,
      );
    const targetInput = input(env, 'target');
    const profileInput = input(env, 'profile');
    const explicitHosting = targetInput !== '' || profileInput !== '';
    const target = targetInput || (explicitHosting ? undefined : config.target);
    const profilePath = profileInput
      ? await confineToProject(
          workspace,
          profileInput,
          `Input "profile" must point inside the workspace: "${profileInput}".`,
        )
      : !explicitHosting && config.profile
        ? await confineToProject(projectPath, config.profile)
        : undefined;
    const profile = await resolveProfile(target, profilePath);
    const { failOn, failOnVerdict } = parseThresholds(
      input(env, 'fail-on', config.failOn ?? 'high'),
      input(env, 'fail-on-verdict', config.failOnVerdict ?? 'incompatible'),
    );
    const failOnIncomplete = booleanInput(
      env,
      'fail-on-incomplete',
      config.failOnIncomplete ?? false,
    );

    const source = await openPath(projectPath, config.limits ? { limits: config.limits } : {});
    let report: Report;
    try {
      report = applyIgnores(
        await analyze(source, {
          locale: language,
          ...(config.limits ? { limits: config.limits } : {}),
          ...(profile ? { profile } : {}),
        }),
        config.ignore,
      );
    } finally {
      await source.close?.();
    }
    const chosen = input(env, 'app') || config.app;
    const app = chosen ? optionPath(chosen) : undefined;
    if (app !== undefined) {
      if (!report.apps.some((a) => a.root === app))
        throw new PreflightError(
          'options-invalid',
          `No application at "${app}". Found: ${report.apps.map((a) => a.root || '.').join(', ')}.`,
        );
      report.compatibility = report.compatibility.filter((c) => c.app === app);
    }

    const reason = thresholdReached(report, failOn, failOnVerdict, failOnIncomplete);
    const failure = reason ? `Failing because of ${reason}.` : null;
    const annotate = booleanInput(env, 'annotations', true);
    const summarize = booleanInput(env, 'summary', true);
    const reportPath = input(env, 'report-path');
    const writtenReport = reportPath
      ? await confineToProject(
          workspace,
          reportPath,
          `Input "report-path" must point inside the workspace: "${reportPath}".`,
        )
      : '';
    const sarifInput = input(env, 'sarif-path');
    const sarifPath = sarifInput
      ? await confineToProject(
          workspace,
          sarifInput,
          `Input "sarif-path" must point inside the workspace: "${sarifInput}".`,
        )
      : '';

    if (annotate)
      for (const line of annotations(report, prefix, failure, isArchive ? prefix : null))
        stdout(`${line}\n`);
    else if (failure) stdout(`::error title=Preflight::${escapeData(failure)}\n`);
    if (summarize && env.GITHUB_STEP_SUMMARY)
      await appendFile(env.GITHUB_STEP_SUMMARY, renderMarkdown(report));
    if (writtenReport) {
      await mkdir(dirname(writtenReport), { recursive: true });
      await writeFile(writtenReport, `${JSON.stringify(report, null, 2)}\n`);
    }
    if (sarifPath) {
      await mkdir(dirname(sarifPath), { recursive: true });
      await writeFile(sarifPath, renderSarif(report, { root: prefix }));
    }

    const primary = app ?? report.recommendations[0]?.app;
    await setOutputs(env.GITHUB_OUTPUT, {
      passed: String(reason === null),
      complete: String(analysisGaps(report).length === 0),
      'highest-severity': report.summary.highestSeverity ?? 'none',
      findings: String(report.findings.length),
      verdict: leastCompatible(report) ?? '',
      'recommended-category': report.recommendations.find((r) => r.app === primary)?.category ?? '',
      'report-path': writtenReport,
      'sarif-path': sarifPath,
    });

    stdout(
      `Preflight: ${report.apps.length} application(s), ${report.findings.length} finding(s).\n`,
    );
    return reason ? 1 : 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    stdout(`::error title=Preflight::${escapeData(message)}\n`);
    // Invalid inputs and configuration are 2, like the CLI; anything else that went wrong is 3.
    return isPreflightError(error) &&
      (error.code === 'options-invalid' || error.code === 'profile-invalid')
      ? 2
      : 3;
  }
}
