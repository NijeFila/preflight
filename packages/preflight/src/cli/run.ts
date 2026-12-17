import { lstat, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { analyze } from '../analyze.js';
import { BUILTIN_PROFILES } from '../compat/builtin.js';
import {
  HOSTING_CATEGORIES,
  parseProfile,
  validateProfile,
  type HostingCategory,
  type HostingProfile,
} from '../compat/profile.js';
import { isPreflightError, PreflightError } from '../errors.js';
import { isLocale, messageIn } from '../i18n/messages.js';
import { resolveLimits, type Limits } from '../limits.js';
import { openPath } from '../node/index.js';
import { buildPackage, packageName, planPackage } from '../package/package.js';
import {
  generatePrompt,
  promptTemplates,
  PROMPT_TEMPLATES,
  type PromptTemplateId,
} from '../prompts/prompts.js';
import { renderHtml, renderMarkdown } from '../report/render.js';
import { renderSarif } from '../report/sarif.js';
import type { Locale, Report, Severity, Verdict } from '../report/types.js';
import { optionPath } from '../source/paths.js';

export { optionPath };
import { VERSION } from '../version.js';
import { colors, plain, renderText } from './text.js';

/** Exit codes are part of the CLI contract and documented in docs/cli.md. */
export const EXIT = { ok: 0, failed: 1, usage: 2, error: 3 } as const;

export interface Io {
  stdout(text: string): void;
  stderr(text: string): void;
  color: boolean;
  cwd: string;
}

const SEVERITIES: readonly Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
export const VERDICT_THRESHOLDS = [
  'incompatible',
  'insufficient-information',
  'compatible-with-changes',
  'none',
] as const;
export type VerdictThreshold = (typeof VERDICT_THRESHOLDS)[number];
export type SeverityThreshold = Severity | 'none';

const HELP = `Usage: preflight <command> [path] [options]

Commands:
  check [path]            Analyze a project folder or ZIP archive (default: .)
  package [path]          Write a deployment ZIP of a static build and its manifest
  prompt [path]           Print an AI assistant prompt based on the analysis
  profiles [list|show <id>|validate <file>]
                          Work with hosting profiles

Options for check, package and prompt:
  --target <category>     Check against a built-in hosting category:
                          ${HOSTING_CATEGORIES.join(', ')}
  --profile <file>        Check against a hosting profile in a JSON file
  --app <folder>          Only this application (relative folder in a monorepo)
  --lang <en|sr>          Language of messages (default: en)
  --config <file>         Configuration file (default: preflight.json in the project)
  --max-files <n>         Limit on analyzed files (default 20000)
  --max-size <mb>         Limit on the total analyzed size in MB (default 300)

check:
  --format <format>       text (default), json, markdown, html or sarif
  --output <file>         Write the report to a file instead of standard output
  --fail-on <severity>    Exit 1 when a finding has this severity or higher:
                          critical, high (default), medium, low, info or none
  --fail-on-verdict <v>   Exit 1 when a compatibility result is this bad or worse:
                          incompatible (default), insufficient-information,
                          compatible-with-changes or none
  --fail-on-incomplete    Exit 1 when part of the project could not be analyzed
                          (--no-fail-on-incomplete overrides preflight.json)
  --verbose               Show every check and more finding locations

package:
  --output <file>         ZIP to write (default: <name>-deploy.zip)
  --include <path>        Put back a file excluded by default (repeatable)

prompt:
  --template <id>         ${PROMPT_TEMPLATES.join(', ')}
  --output <file>         Write the instructions to a file instead of standard output

Exit codes: 0 passed, 1 threshold reached, 2 usage or configuration error, 3 analysis error.
`;

/** Contents of `preflight.json`. */
export interface Config {
  target?: string;
  profile?: string;
  app?: string;
  lang?: string;
  failOn?: string;
  failOnVerdict?: string;
  failOnIncomplete?: boolean;
  ignore?: { id: string; path?: string }[];
  limits?: Partial<Limits>;
}

/** A failure outside the analysis, such as an output file that cannot be written. */
class CommandError extends Error {}

function systemReason(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'ENOENT') return 'its folder does not exist';
  if (code === 'EACCES' || code === 'EPERM') return 'permission denied';
  if (code === 'EISDIR') return 'it is a folder';
  return error instanceof Error ? error.message : String(error);
}

async function writeOutput(path: string, data: string | Uint8Array): Promise<void> {
  try {
    await writeFile(path, data);
  } catch (error) {
    throw new CommandError(`Cannot write "${path}": ${systemReason(error)}.`, { cause: error });
  }
}

/** A file named in an option or in preflight.json; one that cannot be read is a usage error. */
async function readJsonFile(path: string, what: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    throw new PreflightError('options-invalid', `Cannot read ${what} "${path}".`, {
      cause: error,
    });
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new PreflightError('options-invalid', `${what} "${path}" is not valid JSON.`, {
      cause: error,
    });
  }
}

export async function loadConfig(
  explicit: string | undefined,
  projectPath: string,
): Promise<Config> {
  const path = explicit ?? resolve(projectPath, 'preflight.json');
  // A project without preflight.json, or a ZIP file, simply has no configuration.
  if (
    !explicit &&
    !(await stat(path).then(
      (info) => info.isFile(),
      () => false,
    ))
  )
    return {};
  const value = await readJsonFile(path, 'configuration file');
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new PreflightError(
      'options-invalid',
      `Configuration file "${path}" must contain a JSON object.`,
    );
  }
  const config = value as Config;
  for (const key of ['target', 'profile', 'app', 'lang', 'failOn', 'failOnVerdict'] as const) {
    if (config[key] !== undefined && typeof config[key] !== 'string') {
      throw new PreflightError('options-invalid', `Configuration "${key}" must be a string.`);
    }
  }
  if (config.failOnIncomplete !== undefined && typeof config.failOnIncomplete !== 'boolean') {
    throw new PreflightError(
      'options-invalid',
      'Configuration "failOnIncomplete" must be true or false.',
    );
  }
  const ignore: unknown = config.ignore;
  const validRule = (rule: unknown): boolean =>
    typeof rule === 'object' &&
    rule !== null &&
    !Array.isArray(rule) &&
    typeof (rule as { id?: unknown }).id === 'string' &&
    ((rule as { path?: unknown }).path === undefined ||
      typeof (rule as { path?: unknown }).path === 'string');
  if (ignore !== undefined && (!Array.isArray(ignore) || !ignore.every(validRule))) {
    throw new PreflightError(
      'options-invalid',
      'Configuration "ignore" must be a list of { "id": "...", "path": "..." } objects.',
    );
  }
  const limits: unknown = config.limits;
  if (limits !== undefined) {
    if (typeof limits !== 'object' || limits === null || Array.isArray(limits)) {
      throw new PreflightError('options-invalid', 'Configuration "limits" must be an object.');
    }
    resolveLimits(config.limits);
  }
  return config;
}

function outside(folder: string, full: string): boolean {
  const rel = relative(folder, full);
  return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);
}

/** A path from the project's own configuration file may not point outside the project. */
export function insideProject(
  projectPath: string,
  path: string,
  message = `The profile in preflight.json must be inside the project: "${path}".`,
): string {
  const full = resolve(projectPath, path);
  if (outside(projectPath, full)) throw new PreflightError('options-invalid', message);
  return full;
}

/**
 * Where a path really leads once links are followed, for a file that may not exist yet, or null
 * when that cannot be known: a link whose target does not exist would be followed by a write.
 */
async function realPathOf(path: string): Promise<string | null> {
  const rest: string[] = [];
  let current = path;
  for (;;) {
    try {
      return join(await realpath(current), ...rest);
    } catch {
      if (
        await lstat(current).then(
          () => true,
          () => false,
        )
      )
        return null;
      const parent = dirname(current);
      if (parent === current) return path;
      rest.unshift(basename(current));
      current = parent;
    }
  }
}

/**
 * Like `insideProject`, but also follows symbolic links and junctions, so a link inside the
 * folder cannot lead a read or a write outside it.
 */
export async function confineToProject(
  projectPath: string,
  path: string,
  message = `The profile in preflight.json must be inside the project: "${path}".`,
): Promise<string> {
  const full = insideProject(projectPath, path, message);
  const [root, target] = [await realPathOf(projectPath), await realPathOf(full)];
  if (root === null || target === null || outside(root, target))
    throw new PreflightError('options-invalid', message);
  return full;
}

export async function resolveProfile(
  target: string | undefined,
  profilePath: string | undefined,
): Promise<HostingProfile | undefined> {
  if (target && profilePath)
    throw new PreflightError('options-invalid', 'Use either --target or --profile, not both.');
  if (target) {
    if (!(HOSTING_CATEGORIES as readonly string[]).includes(target)) {
      throw new PreflightError(
        'options-invalid',
        `Unknown target "${target}". Use one of: ${HOSTING_CATEGORIES.join(', ')}.`,
      );
    }
    return BUILTIN_PROFILES[target as HostingCategory];
  }
  if (profilePath) return parseProfile(await readJsonFile(profilePath, 'hosting profile'));
  return undefined;
}

function positiveInteger(value: string | undefined, name: string): number | undefined {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0)
    throw new PreflightError('options-invalid', `${name} must be a positive whole number.`);
  return number;
}

export function applyIgnores(report: Report, ignore: Config['ignore']): Report {
  if (!ignore?.length) return report;
  const ignored = (id: string, path: string | undefined): boolean =>
    ignore.some((rule) => {
      if (rule.id !== id) return false;
      if (rule.path === undefined) return true;
      const scope = optionPath(rule.path);
      return path !== undefined && (scope === '' || path === scope || path.startsWith(`${scope}/`));
    });
  report.findings = report.findings.filter((finding) => {
    if (ignored(finding.id, undefined)) return false;
    // Path rules cannot account for occurrences outside the capped list of locations.
    if (finding.locations.length === 0 || finding.occurrences > finding.locations.length)
      return true;
    return !finding.locations.every((location) => ignored(finding.id, location.path));
  });
  for (const severity of SEVERITIES)
    report.summary.findings[severity] = report.findings.filter(
      (f) => f.severity === severity,
    ).length;
  report.summary.highestSeverity = SEVERITIES.find((s) => report.summary.findings[s] > 0) ?? null;
  return report;
}

/** Validates the two failure thresholds; values come from flags, action inputs or preflight.json. */
export function parseThresholds(
  failOn: string,
  failOnVerdict: string,
): { failOn: SeverityThreshold; failOnVerdict: VerdictThreshold } {
  if (!['none', ...SEVERITIES].includes(failOn))
    throw new PreflightError(
      'options-invalid',
      `fail-on must be one of: none, ${SEVERITIES.join(', ')}.`,
    );
  if (!(VERDICT_THRESHOLDS as readonly string[]).includes(failOnVerdict)) {
    throw new PreflightError(
      'options-invalid',
      `fail-on-verdict must be one of: ${VERDICT_THRESHOLDS.join(', ')}.`,
    );
  }
  return { failOn: failOn as SeverityThreshold, failOnVerdict: failOnVerdict as VerdictThreshold };
}

/** Limitations of every analysis; any other one means part of the project was not analyzed. */
const INHERENT_LIMITATIONS = new Set(['limitation.static-analysis', 'limitation.no-guarantee']);
/** Findings about archive entries that were left out of the analysis. */
const LEFT_OUT_ENTRIES = ['archive.unreadable-entry', 'archive.compression-bomb'];
const VERDICT_ORDER: readonly Verdict[] = [
  'compatible',
  'compatible-with-changes',
  'insufficient-information',
  'incompatible',
];

/** What kept the analysis from covering the whole project, such as `max-files`. */
export function analysisGaps(report: Report): string[] {
  const gaps = report.limitations
    .filter((limitation) => !INHERENT_LIMITATIONS.has(limitation.code))
    .map((limitation) => limitation.code.replace(/^limitation\./, ''));
  for (const id of LEFT_OUT_ENTRIES)
    if (report.findings.some((f) => f.id === id)) gaps.push(id.replace(/^archive\./, ''));
  return gaps;
}

/** The verdict of the application that fits the hosting least, or null without a hosting check. */
export function leastCompatible(report: Report): Verdict | null {
  let worst: Verdict | null = null;
  for (const { verdict } of report.compatibility)
    if (worst === null || VERDICT_ORDER.indexOf(verdict) > VERDICT_ORDER.indexOf(worst))
      worst = verdict;
  return worst;
}

/** Why the run should fail, or null when it passes. */
export function thresholdReached(
  report: Report,
  failOn: SeverityThreshold,
  failOnVerdict: VerdictThreshold,
  failOnIncomplete = false,
): string | null {
  if (failOn !== 'none') {
    const limit = SEVERITIES.indexOf(failOn);
    const hit = report.findings.find((f) => SEVERITIES.indexOf(f.severity) <= limit);
    if (hit) return `a finding with severity "${hit.severity}" or higher (${hit.id})`;
  }
  if (failOnVerdict !== 'none') {
    const limit = VERDICT_ORDER.indexOf(failOnVerdict);
    const hit = report.compatibility.find((c) => VERDICT_ORDER.indexOf(c.verdict) >= limit);
    if (hit) return `compatibility "${hit.verdict}" for ${hit.app || '.'} with ${hit.profile.id}`;
  }
  const gaps = failOnIncomplete ? analysisGaps(report) : [];
  if (gaps.length > 0) return `an incomplete analysis (${gaps.join(', ')})`;
  return null;
}

/** Runs the CLI with explicit IO so it can be tested without spawning processes. Returns the exit code. */
export async function run(argv: readonly string[], io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        target: { type: 'string' },
        profile: { type: 'string' },
        app: { type: 'string' },
        lang: { type: 'string' },
        config: { type: 'string' },
        format: { type: 'string' },
        output: { type: 'string', short: 'o' },
        'fail-on': { type: 'string' },
        'fail-on-verdict': { type: 'string' },
        'fail-on-incomplete': { type: 'boolean' },
        'no-fail-on-incomplete': { type: 'boolean' },
        'max-files': { type: 'string' },
        'max-size': { type: 'string' },
        include: { type: 'string', multiple: true },
        template: { type: 'string' },
        verbose: { type: 'boolean' },
        'no-color': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    io.stderr(`${error instanceof Error ? error.message : String(error)}\n\n${HELP}`);
    return EXIT.usage;
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;
  if (values.version) {
    // `check -v` must not pass a CI job without checking anything.
    if (command !== undefined) {
      io.stderr('preflight: -v and --version print the version; use --verbose for more detail.\n');
      return EXIT.usage;
    }
    io.stdout(`${VERSION}\n`);
    return EXIT.ok;
  }
  if (values.help || !command) {
    io.stdout(HELP);
    return command || values.help ? EXIT.ok : EXIT.usage;
  }

  try {
    if (command === 'profiles') return await profilesCommand(rest, io);
    if (!['check', 'package', 'prompt'].includes(command)) {
      io.stderr(`Unknown command "${command}".\n\n${HELP}`);
      return EXIT.usage;
    }
    const projectPath = resolve(io.cwd, rest[0] ?? '.');
    const config = await loadConfig(
      values.config === undefined ? undefined : resolve(io.cwd, values.config),
      projectPath,
    );
    const lang = values.lang ?? config.lang ?? 'en';
    if (!isLocale(lang))
      throw new PreflightError('options-invalid', '--lang must be "en" or "sr".');
    const locale: Locale = lang;
    const explicitHosting = values.target !== undefined || values.profile !== undefined;
    const profile = await resolveProfile(
      values.target ?? (explicitHosting ? undefined : config.target),
      values.profile
        ? resolve(io.cwd, values.profile)
        : !explicitHosting && config.profile
          ? await confineToProject(projectPath, config.profile)
          : undefined,
    );
    const maxFiles = positiveInteger(values['max-files'], '--max-files');
    const maxSize = positiveInteger(values['max-size'], '--max-size');
    const limits: Partial<Limits> = {
      ...config.limits,
      ...(maxFiles ? { maxFiles } : {}),
      ...(maxSize ? { maxTotalBytes: maxSize * 1024 * 1024 } : {}),
    };

    const source = await openPath(projectPath, { limits });
    try {
      const report = applyIgnores(
        await analyze(source, { limits, locale, ...(profile ? { profile } : {}) }),
        config.ignore,
      );
      const chosen = values.app ?? config.app;
      const app = chosen === undefined ? undefined : optionPath(chosen);
      if (app !== undefined && !report.apps.some((a) => a.root === app)) {
        throw new PreflightError(
          'options-invalid',
          `No application at "${app}". Found: ${report.apps.map((a) => a.root || '.').join(', ')}.`,
        );
      }
      if (app !== undefined)
        report.compatibility = report.compatibility.filter((c) => c.app === app);

      if (command === 'check') return await checkCommand(report, values, config, io);
      if (command === 'prompt') {
        const template = values.template ?? '';
        if (!(PROMPT_TEMPLATES as readonly string[]).includes(template)) {
          throw new PreflightError(
            'options-invalid',
            `--template must be one of: ${PROMPT_TEMPLATES.join(', ')}.`,
          );
        }
        if (template === 'fix-compatibility' && !profile)
          throw new PreflightError(
            'options-invalid',
            '--template fix-compatibility needs --target or --profile.',
          );
        const scope = {
          locale,
          ...(app !== undefined ? { app } : {}),
          ...(profile ? { profile } : {}),
        };
        const availability = promptTemplates(report, scope).find((entry) => entry.id === template);
        if (availability && !availability.available) {
          io.stderr(`preflight: the ${template} template does not apply: ${availability.reason}\n`);
          return EXIT.failed;
        }
        const prompt = generatePrompt(report, { ...scope, template: template as PromptTemplateId });
        if (values.output) await writeOutput(resolve(io.cwd, values.output), prompt.text);
        else io.stdout(prompt.text);
        return EXIT.ok;
      }
      const options = {
        ...(app !== undefined ? { app } : {}),
        include: values.include ?? [],
        limits,
      };
      let plan = await planPackage(source, report, options);
      if (plan.blocked) {
        io.stderr(`preflight: ${messageIn(plan.blocked, locale)}\n`);
        return EXIT.failed;
      }
      const output = resolve(io.cwd, values.output ?? packageName(report, plan.app));
      const manifestPath = `${output.replace(/\.zip$/i, '')}.manifest.json`;
      // A package written into the folder it is made from must not end up in the next one.
      const own = [output, manifestPath]
        .filter((path) => !outside(projectPath, path))
        .map((path) => relative(projectPath, path).split(sep).join('/'));
      if (own.length > 0) plan = await planPackage(source, report, { ...options, exclude: own });
      for (const path of plan.unmatched ?? [])
        io.stderr(`warning: --include ${path} matches no file that can be put back.\n`);
      const built = await buildPackage(source, plan, report, { locale, name: basename(output) });
      await writeOutput(output, built.zip);
      await writeOutput(manifestPath, `${JSON.stringify(built.manifest, null, 2)}\n`);
      io.stdout(
        `${output}\n  ${plan.files.length} files, ${plan.excluded.length} excluded\n  sha256 ${built.sha256}\n`,
      );
      for (const warning of built.manifest.warnings) io.stderr(`warning: ${warning}\n`);
      return EXIT.ok;
    } finally {
      await source.close?.();
    }
  } catch (error) {
    if (isPreflightError(error)) {
      io.stderr(`preflight: ${error.message}\n`);
      return error.code === 'options-invalid' || error.code === 'profile-invalid'
        ? EXIT.usage
        : EXIT.error;
    }
    if (error instanceof CommandError) {
      io.stderr(`preflight: ${error.message}\n`);
      return EXIT.error;
    }
    io.stderr(
      `preflight: unexpected error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
    );
    return EXIT.error;
  }
}

async function checkCommand(
  report: Report,
  values: {
    format?: string | undefined;
    output?: string | undefined;
    'fail-on'?: string | undefined;
    'fail-on-verdict'?: string | undefined;
    'fail-on-incomplete'?: boolean | undefined;
    'no-fail-on-incomplete'?: boolean | undefined;
    verbose?: boolean | undefined;
    'no-color'?: boolean | undefined;
  },
  config: Config,
  io: Io,
): Promise<number> {
  const format = values.format ?? 'text';
  const { failOn, failOnVerdict } = parseThresholds(
    values['fail-on'] ?? config.failOn ?? 'high',
    values['fail-on-verdict'] ?? config.failOnVerdict ?? 'incompatible',
  );
  if (values['fail-on-incomplete'] && values['no-fail-on-incomplete'])
    throw new PreflightError(
      'options-invalid',
      'Use either --fail-on-incomplete or --no-fail-on-incomplete, not both.',
    );
  const failOnIncomplete = values['no-fail-on-incomplete']
    ? false
    : (values['fail-on-incomplete'] ?? config.failOnIncomplete ?? false);

  let output: string;
  switch (format) {
    case 'json':
      output = `${JSON.stringify(report, null, 2)}\n`;
      break;
    case 'markdown':
      output = renderMarkdown(report);
      break;
    case 'html':
      output = renderHtml(report);
      break;
    case 'sarif':
      output = renderSarif(report);
      break;
    case 'text':
      output = renderText(
        report,
        io.color && !values['no-color'] && !values.output ? colors : plain,
        { verbose: values.verbose ?? false },
      );
      break;
    default:
      throw new PreflightError(
        'options-invalid',
        '--format must be text, json, markdown, html or sarif.',
      );
  }
  if (values.output) await writeOutput(resolve(io.cwd, values.output), output);
  else io.stdout(output);

  const reason = thresholdReached(report, failOn, failOnVerdict, failOnIncomplete);
  if (reason) {
    io.stderr(`preflight: failing because of ${reason}.\n`);
    return EXIT.failed;
  }
  return EXIT.ok;
}

async function profilesCommand(args: readonly string[], io: Io): Promise<number> {
  const [action = 'list', target] = args;
  if (action === 'list') {
    for (const profile of Object.values(BUILTIN_PROFILES))
      io.stdout(`${profile.id.padEnd(11)}${profile.name}\n`);
    return EXIT.ok;
  }
  if (action === 'show' && target) {
    const profile = BUILTIN_PROFILES[target as HostingCategory] as HostingProfile | undefined;
    if (!profile) throw new PreflightError('options-invalid', `Unknown profile "${target}".`);
    io.stdout(`${JSON.stringify(profile, null, 2)}\n`);
    return EXIT.ok;
  }
  if (action === 'validate' && target) {
    const result = validateProfile(await readJsonFile(resolve(io.cwd, target), 'hosting profile'));
    if (result.ok) {
      io.stdout(`${target}: valid hosting profile "${result.profile.id}"\n`);
      return EXIT.ok;
    }
    for (const issue of result.issues) io.stderr(`${issue.path} ${issue.message}\n`);
    return EXIT.failed;
  }
  io.stderr('Usage: preflight profiles [list | show <id> | validate <file>]\n');
  return EXIT.usage;
}
