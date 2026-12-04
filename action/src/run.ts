import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import {
  analyze,
  isLocale,
  isPreflightError,
  renderMarkdown,
  type Finding,
  type Report,
  type Severity,
} from '@nijefila/preflight';
import {
  applyIgnores,
  insideProject,
  loadConfig,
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

const MAX_ANNOTATIONS = 50;

function input(env: ActionEnvironment['env'], name: string, fallback = ''): string {
  return (env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] ?? '').trim() || fallback;
}

function booleanInput(env: ActionEnvironment['env'], name: string, fallback: boolean): boolean {
  const value = input(env, name).toLowerCase();
  if (value === '') return fallback;
  if (['true', 'yes', '1'].includes(value)) return true;
  if (['false', 'no', '0'].includes(value)) return false;
  throw new Error(`Input "${name}" must be true or false.`);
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

function annotations(report: Report, prefix: string): string[] {
  const lines: string[] = [];
  const add = (finding: Finding, path: string | null, line: number | undefined): void => {
    const properties = [`title=${escapeProperty(`${finding.title} [${finding.id}]`)}`];
    if (path !== null)
      properties.unshift(`file=${escapeProperty(prefix ? `${prefix}/${path}` : path)}`);
    if (path !== null && line !== undefined) properties.splice(1, 0, `line=${line}`);
    lines.push(
      `::${level(finding.severity)} ${properties.join(',')}::${escapeData(`${finding.detail} ${finding.fix}`)}`,
    );
  };
  for (const finding of report.findings) {
    if (lines.length >= MAX_ANNOTATIONS) break;
    const location = finding.locations[0];
    // Folder-level findings ('.' or an app root) are annotated without a file.
    const isFile =
      location !== undefined &&
      location.path !== '.' &&
      !report.apps.some((app) => app.root === location.path);
    add(finding, isFile ? location.path : null, isFile ? location.line : undefined);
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
    const prefix = relative(workspace, projectPath).replace(/\\/g, '/');
    if (prefix === '..' || prefix.startsWith('../') || isAbsolute(prefix))
      throw new Error(`Input "path" must point inside the workspace: "${path}".`);

    const config = await loadConfig(undefined, projectPath);
    const language = input(env, 'language', config.lang ?? 'en');
    if (!isLocale(language)) throw new Error('Input "language" must be "en" or "sr".');
    const targetInput = input(env, 'target');
    const profileInput = input(env, 'profile');
    const explicitHosting = targetInput !== '' || profileInput !== '';
    const target = targetInput || (explicitHosting ? undefined : config.target);
    const profilePath = profileInput
      ? insideProject(workspace, profileInput)
      : !explicitHosting && config.profile
        ? insideProject(projectPath, config.profile)
        : undefined;
    const profile = await resolveProfile(target, profilePath);
    const { failOn, failOnVerdict } = parseThresholds(
      input(env, 'fail-on', config.failOn ?? 'high'),
      input(env, 'fail-on-verdict', config.failOnVerdict ?? 'incompatible'),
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
    const app = input(env, 'app') || config.app;
    if (app) {
      if (!report.apps.some((a) => a.root === app))
        throw new Error(
          `No application at "${app}". Found: ${report.apps.map((a) => a.root || '.').join(', ')}.`,
        );
      report.compatibility = report.compatibility.filter((c) => c.app === app);
    }

    if (booleanInput(env, 'annotations', true))
      for (const line of annotations(report, prefix === '' ? '' : prefix)) stdout(`${line}\n`);
    if (booleanInput(env, 'summary', true) && env.GITHUB_STEP_SUMMARY)
      await appendFile(env.GITHUB_STEP_SUMMARY, renderMarkdown(report));
    const reportPath = input(env, 'report-path');
    let writtenReport = '';
    if (reportPath) {
      writtenReport = insideProject(workspace, reportPath);
      await mkdir(dirname(writtenReport), { recursive: true });
      await writeFile(writtenReport, `${JSON.stringify(report, null, 2)}\n`);
    }

    const reason = thresholdReached(report, failOn, failOnVerdict);
    const primary = report.apps.find((a) => a.root === (app ?? report.recommendations[0]?.app));
    await setOutputs(env.GITHUB_OUTPUT, {
      passed: String(reason === null),
      'highest-severity': report.summary.highestSeverity ?? 'none',
      findings: String(report.findings.length),
      verdict: report.compatibility.find((c) => c.app === (primary?.root ?? c.app))?.verdict ?? '',
      'recommended-category':
        report.recommendations.find((r) => r.app === primary?.root)?.category ?? '',
      'report-path': writtenReport,
    });

    stdout(
      `Preflight: ${report.apps.length} application(s), ${report.findings.length} finding(s).\n`,
    );
    if (reason) {
      stdout(`::error title=Preflight::${escapeData(`Failing because of ${reason}.`)}\n`);
      return 1;
    }
    return 0;
  } catch (error) {
    const message =
      isPreflightError(error) || error instanceof Error ? error.message : String(error);
    stdout(`::error title=Preflight::${escapeData(message)}\n`);
    return isPreflightError(error) &&
      error.code !== 'options-invalid' &&
      error.code !== 'profile-invalid'
      ? 3
      : 2;
  }
}
