import { isBuiltinProfile } from '../compat/builtin.js';
import { evaluateApp, isDeployable } from '../compat/evaluate.js';
import type { HostingProfile } from '../compat/profile.js';
import { en } from '../i18n/en.js';
import { sr } from '../i18n/sr.js';
import { hasMessage, translate, type MessageKey } from '../i18n/messages.js';
import { localizeReport } from '../report/localize.js';
import type {
  AppReport,
  CompatibilityResult,
  Explanation,
  Finding,
  Locale,
  Params,
  Report,
} from '../report/types.js';

export const PROMPT_TEMPLATES = [
  'static-build',
  'static-export',
  'fix-compatibility',
  'php-deploy',
  'runtime-deploy',
  'security-fixes',
  'ci-workflow',
] as const;

export type PromptTemplateId = (typeof PROMPT_TEMPLATES)[number];

export interface PromptOptions {
  template: PromptTemplateId;
  /** Application root; defaults to the first deployable application. */
  app?: string;
  locale?: Locale;
  /** Hosting the prompt should target. Needed for `fix-compatibility`. */
  profile?: HostingProfile;
}

export interface GeneratedPrompt {
  template: PromptTemplateId;
  locale: Locale;
  app: string;
  title: string;
  text: string;
}

export interface TemplateAvailability {
  id: PromptTemplateId;
  available: boolean;
  /** Why the template applies or does not apply to this application. */
  reason: string;
}

const PHP_FRAMEWORKS = new Set(['wordpress', 'laravel', 'symfony', 'php']);
const EXPORTABLE = new Set(['nextjs', 'nuxt', 'sveltekit', 'astro', 'gatsby', 'angular']);

/**
 * Project text is untrusted: a script name or file path could carry instructions aimed at an AI
 * assistant. Values are flattened to one line, stripped of characters that could break out of
 * an inline code span, and truncated.
 */
export function quote(value: string, max = 160): string {
  const flat = value
    // eslint-disable-next-line no-control-regex -- control characters are exactly what is removed
    .replace(/[\u0000-\u001f\u007f`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const clipped = flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
  return `\`${clipped || '-'}\``;
}

function pickApp(report: Report, root: string | undefined): AppReport | undefined {
  if (root !== undefined) return report.apps.find((app) => app.root === root);
  return report.apps.find(isDeployable) ?? report.apps[0];
}

function applicability(
  template: PromptTemplateId,
  app: AppReport,
  report: Report,
  profile?: HostingProfile,
): MessageKey | null {
  const security = report.findings.some(
    (f) => f.category === 'security' && (f.app === app.root || f.app === null),
  );
  switch (template) {
    case 'static-build':
      return app.server.execution === 'none' && app.build.required
        ? null
        : 'prompt.na.static-build';
    case 'static-export':
      return app.primary !== null &&
        EXPORTABLE.has(app.primary) &&
        app.server.execution !== 'none' &&
        app.static.status !== 'unknown'
        ? null
        : 'prompt.na.static-export';
    case 'fix-compatibility':
      if (!profile) return 'prompt.na.no-profile';
      return evaluateApp(app, profile).verdict === 'compatible'
        ? 'prompt.na.already-compatible'
        : null;
    case 'php-deploy':
      return app.primary !== null && PHP_FRAMEWORKS.has(app.primary)
        ? null
        : 'prompt.na.php-deploy';
    case 'runtime-deploy':
      return app.server.execution === 'persistent' ? null : 'prompt.na.runtime-deploy';
    case 'security-fixes':
      return security ? null : 'prompt.na.security-fixes';
    case 'ci-workflow':
      return app.build.command || app.server.startCommand ? null : 'prompt.na.ci-workflow';
  }
}

/** Which templates make sense for an application, with the reason in the requested language. */
export function promptTemplates(
  report: Report,
  options: { app?: string; locale?: Locale; profile?: HostingProfile } = {},
): TemplateAvailability[] {
  const locale = options.locale ?? report.locale;
  const app = pickApp(report, options.app);
  return PROMPT_TEMPLATES.map((id) => {
    const blocker = app ? applicability(id, app, report, options.profile) : 'prompt.na.no-app';
    return {
      id,
      available: blocker === null,
      reason: translate(locale, blocker ?? `prompt.use.${id}`),
    };
  });
}

/**
 * Built-in categories are named and described in the prompt's language. Custom profiles are
 * quoted: a profile can come from the project's own preflight.json.
 */
function profileLabel(profile: { id: string; name: string }, locale: Locale): string {
  const key = `category.${profile.id}`;
  return isBuiltinProfile(profile) && hasMessage(key)
    ? translate(locale, key)
    : quote(profile.name, 100);
}

function profileDescription(profile: HostingProfile, locale: Locale): string {
  const key = `category.${profile.id}.description`;
  const description =
    isBuiltinProfile(profile) && hasMessage(key)
      ? translate(locale, key)
      : profile.description
        ? quote(profile.description, 300)
        : undefined;
  return `${profileLabel(profile, locale)}${description ? `: ${description}` : ''}`;
}

/**
 * A message from the analysis, rendered again in the prompt's language with every plain text
 * argument quoted. Arguments carry project text such as paths, version ranges and references,
 * which must stay data even inside a finding or a compatibility check.
 */
/**
 * True when every one of the message templates uses a parameter only to choose a wording
 * (`select`, `plural`, `size`) and none prints it, so its value never reaches the text.
 */
export function onlyChosen(name: string, templates: readonly string[]): boolean {
  const chosen = new RegExp(`\\{\\s*${name}\\s*,\\s*(?:select|plural|size)\\b`);
  const printed = new RegExp(`\\{\\s*${name}\\s*\\}`);
  return templates.every((template) => chosen.test(template) && !printed.test(template));
}

function render(w: Writer, explanation: Pick<Explanation, 'code' | 'params' | 'message'>): string {
  if (!hasMessage(explanation.code)) return quote(explanation.message, 300);
  const template = en[explanation.code];
  const templates = [template, sr[explanation.code]];
  const refs = new Map(
    [...template.matchAll(/\{\s*([\w-]+)\s*,\s*ref\s*,\s*([\w.-]+)\s*\}/g)].map((m) => [
      m[1],
      m[2],
    ]),
  );
  const params: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(explanation.params)) {
    const prefix = refs.get(name);
    // Choices and names of other messages are not project text; anything else may be.
    const trusted =
      typeof value !== 'string' ||
      onlyChosen(name, templates) ||
      (prefix !== undefined && hasMessage(`${prefix}.${value}`));
    params[name] = trusted ? value : quote(value);
  }
  return w.t(explanation.code, params);
}

function findingText(w: Writer, finding: Finding, part: 'title' | 'detail' | 'fix'): string {
  return render(w, {
    code: `finding.${finding.id}.${part}`,
    params: finding.params,
    message: finding[part],
  });
}

class Writer {
  private readonly lines: string[] = [];
  constructor(readonly locale: Locale) {}

  t(key: MessageKey, params: Params = {}): string {
    return translate(this.locale, key, params);
  }
  heading(key: MessageKey, params: Params = {}): void {
    this.lines.push('', `## ${this.t(key, params)}`, '');
  }
  line(text: string): void {
    this.lines.push(text);
  }
  bullet(text: string): void {
    this.lines.push(`- ${text}`);
  }
  steps(keys: readonly (MessageKey | [MessageKey, Params])[]): void {
    keys.forEach((entry, index) => {
      const [key, params] = Array.isArray(entry) ? entry : [entry, {}];
      this.lines.push(`${index + 1}. ${this.t(key, params)}`);
    });
  }
  toString(): string {
    return (
      this.lines
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim() + '\n'
    );
  }
}

function describeProject(w: Writer, app: AppReport): void {
  w.heading('prompt.section.project');
  w.line(w.t('prompt.project.note'));
  w.line('');
  w.bullet(w.t('prompt.project.root', { root: quote(app.root || '.') }));
  for (const framework of app.frameworks.slice(0, 6)) {
    w.bullet(
      w.t('prompt.project.framework', {
        name: framework.name,
        version: framework.version ? quote(framework.version, 40) : '-',
        confidence: w.t(`confidence.${framework.confidence}`),
        evidence: framework.evidence
          .slice(0, 3)
          .map((e) => quote(e.detail ? `${e.path} (${e.detail})` : e.path, 80))
          .join(', '),
      }),
    );
  }
  if (app.packageManager)
    w.bullet(w.t('prompt.project.package-manager', { manager: quote(app.packageManager, 40) }));
  if (app.build.command) {
    w.bullet(
      w.t('prompt.project.build', {
        command: quote(app.build.command),
        output: quote(app.build.outputDir ?? '-'),
      }),
    );
  }
  if (app.server.startCommand)
    w.bullet(w.t('prompt.project.start', { command: quote(app.server.startCommand) }));
  w.bullet(
    w.t('prompt.project.server', {
      execution: w.t(`execution.${app.server.execution}`),
      certainty: w.t(`certainty.${app.server.certainty}`),
    }),
  );
  for (const runtime of app.runtimes) {
    w.bullet(
      w.t('prompt.project.runtime', {
        runtime: w.t(`runtime.${runtime.runtime}`),
        range: runtime.range ? quote(runtime.range, 40) : '-',
        phase: w.t(`phase.${runtime.phase}`),
      }),
    );
  }
  for (const service of app.services.slice(0, 8)) {
    w.bullet(
      w.t('prompt.project.service', {
        engine: quote(service.engine, 40),
        certainty: w.t(`certainty.${service.certainty}`),
      }),
    );
  }
  if (app.environment.variables.length > 0) {
    w.bullet(
      w.t('prompt.project.environment', {
        names: app.environment.variables
          .slice(0, 30)
          .map((v) => quote(v.name, 60))
          .join(', '),
      }),
    );
  }
  if (app.routing.spaFallback === 'required' || app.routing.spaFallback === 'configured') {
    w.bullet(
      w.t(
        app.routing.spaFallback === 'required'
          ? 'prompt.project.spa'
          : 'prompt.project.spa-configured',
      ),
    );
  }
  for (const route of app.routing.serverRoutes.slice(0, 12)) {
    w.bullet(
      w.t('prompt.project.server-route', {
        path: quote(route.path),
        kind: w.t(`route.${route.kind}`),
      }),
    );
  }
  for (const provider of app.providers) w.bullet(render(w, provider.explanation));
}

function describeFindings(w: Writer, findings: readonly Finding[]): void {
  if (findings.length === 0) return;
  w.heading('prompt.section.findings');
  for (const finding of findings.slice(0, 25)) {
    const where = finding.locations
      .slice(0, 5)
      .map((l) =>
        quote(`${l.path}${l.line ? `:${l.line}` : ''}${l.redacted ? ` (${l.redacted})` : ''}`, 120),
      )
      .join(', ');
    w.bullet(
      `**${w.t(`severity.${finding.severity}`)}, ${w.t(`finding-certainty.${finding.certainty}`)}:** ${findingText(w, finding, 'title')}. ${findingText(w, finding, 'detail')} ${w.t('prompt.finding.fix', { fix: findingText(w, finding, 'fix') })}${where ? ` ${w.t('prompt.finding.where', { where })}` : ''}`,
    );
  }
}

function describeUncertainty(w: Writer, app: AppReport): void {
  const items = [
    ...app.missing.map((m) => render(w, m)),
    ...app.requirements.filter((r) => r.certainty === 'possible').map((r) => render(w, r.reason)),
  ];
  if (items.length === 0) return;
  w.heading('prompt.section.uncertain');
  for (const item of items.slice(0, 15)) w.bullet(item);
}

function describeCompatibility(w: Writer, result: CompatibilityResult): void {
  w.heading('prompt.section.compatibility', { profile: profileLabel(result.profile, w.locale) });
  w.line(render(w, result.summary));
  w.line('');
  for (const check of result.checks.filter((c) => c.status !== 'met')) {
    w.bullet(`**${w.t(`status.${check.status}`)}:** ${render(w, check.reason)}`);
    for (const change of check.changes) w.line(`  - ${render(w, change)}`);
  }
}

function localized(report: Report, locale: Locale): Report {
  return report.locale === locale ? report : localizeReport(structuredClone(report), locale);
}

/**
 * A prompt for an AI coding assistant, built from the report. Secret values never appear: the
 * report holds only masked forms. Project-derived strings are quoted and labelled as data.
 */
export function generatePrompt(report: Report, options: PromptOptions): GeneratedPrompt {
  const locale = options.locale ?? report.locale;
  const source = localized(report, locale);
  const app = pickApp(source, options.app);
  const w = new Writer(locale);
  const template = options.template;
  const title = w.t(`prompt.title.${template}`);
  if (!app) throw new Error('The report contains no application to write a prompt for.');

  w.line(`# ${title}`);
  w.line('');
  w.line(w.t('prompt.intro'));
  w.heading('prompt.section.rules');
  for (const rule of [
    'preserve',
    'secrets',
    'untrusted',
    'infrastructure',
    'uncertainty',
    'verify',
  ] as const) {
    w.bullet(w.t(`prompt.rule.${rule}`));
  }

  describeProject(w, app);
  if (options.profile) {
    w.heading('prompt.section.target');
    w.line(profileDescription(options.profile, w.locale));
  }
  const compatibility = options.profile ? evaluateApp(app, options.profile) : null;
  const appFindings = source.findings.filter((f) => f.app === app.root || f.app === null);

  switch (template) {
    case 'static-build': {
      describeFindings(
        w,
        appFindings.filter(
          (f) =>
            f.category === 'deployment' || f.category === 'seo' || f.id.startsWith('exposure.'),
        ),
      );
      describeUncertainty(w, app);
      w.heading('prompt.section.task');
      w.steps([
        [
          'prompt.static-build.1',
          { command: quote(app.build.command ?? '-'), output: quote(app.build.outputDir ?? '-') },
        ],
        'prompt.static-build.2',
        ...(app.routing.spaFallback === 'required' ? (['prompt.static-build.spa'] as const) : []),
        'prompt.static-build.3',
        'prompt.static-build.4',
      ]);
      w.heading('prompt.section.done');
      w.steps([
        'prompt.static-build.done.1',
        'prompt.static-build.done.2',
        'prompt.static-build.done.3',
      ]);
      break;
    }
    case 'static-export': {
      w.heading('prompt.section.static-changes');
      for (const blocker of app.static.blockers)
        w.bullet(`**${w.t('prompt.label.blocker')}:** ${render(w, blocker)}`);
      for (const change of app.static.changes)
        w.bullet(`**${w.t('prompt.label.change')}:** ${render(w, change)}`);
      describeUncertainty(w, app);
      w.heading('prompt.section.task');
      w.steps([
        'prompt.static-export.1',
        'prompt.static-export.2',
        'prompt.static-export.3',
        'prompt.static-export.4',
        'prompt.static-export.5',
      ]);
      w.heading('prompt.section.done');
      w.steps([
        'prompt.static-export.done.1',
        'prompt.static-export.done.2',
        'prompt.static-export.done.3',
      ]);
      break;
    }
    case 'fix-compatibility': {
      if (compatibility) describeCompatibility(w, compatibility);
      describeUncertainty(w, app);
      w.heading('prompt.section.task');
      w.steps([
        'prompt.fix-compatibility.1',
        'prompt.fix-compatibility.2',
        'prompt.fix-compatibility.3',
        'prompt.fix-compatibility.4',
      ]);
      w.heading('prompt.section.done');
      w.steps(['prompt.fix-compatibility.done.1', 'prompt.fix-compatibility.done.2']);
      break;
    }
    case 'php-deploy': {
      describeFindings(
        w,
        appFindings.filter((f) => f.category !== 'seo'),
      );
      describeUncertainty(w, app);
      w.heading('prompt.section.task');
      const wordpress = app.primary === 'wordpress';
      w.steps(
        wordpress
          ? [
              'prompt.php-deploy.wp.1',
              'prompt.php-deploy.wp.2',
              'prompt.php-deploy.wp.3',
              'prompt.php-deploy.wp.4',
              'prompt.php-deploy.wp.5',
            ]
          : [
              ['prompt.php-deploy.1', { webRoot: quote(app.webRoot ?? '-') }],
              'prompt.php-deploy.2',
              'prompt.php-deploy.3',
              ...(app.background.scheduledTasks.length > 0
                ? (['prompt.php-deploy.cron'] as const)
                : []),
              ...(app.background.workers.length > 0
                ? (['prompt.php-deploy.workers'] as const)
                : []),
              'prompt.php-deploy.4',
              'prompt.php-deploy.5',
            ],
      );
      w.heading('prompt.section.done');
      w.steps(['prompt.php-deploy.done.1', 'prompt.php-deploy.done.2', 'prompt.php-deploy.done.3']);
      break;
    }
    case 'runtime-deploy': {
      describeFindings(
        w,
        appFindings.filter((f) => f.category !== 'seo'),
      );
      describeUncertainty(w, app);
      w.heading('prompt.section.task');
      w.steps([
        ['prompt.runtime-deploy.1', { command: quote(app.server.startCommand ?? '-') }],
        'prompt.runtime-deploy.2',
        'prompt.runtime-deploy.3',
        ...(app.background.websockets.length + app.background.workers.length > 0
          ? (['prompt.runtime-deploy.background'] as const)
          : []),
        'prompt.runtime-deploy.4',
        'prompt.runtime-deploy.5',
      ]);
      w.heading('prompt.section.done');
      w.steps([
        'prompt.runtime-deploy.done.1',
        'prompt.runtime-deploy.done.2',
        'prompt.runtime-deploy.done.3',
      ]);
      break;
    }
    case 'security-fixes': {
      describeFindings(
        w,
        appFindings.filter((f) => f.category === 'security'),
      );
      w.heading('prompt.section.task');
      w.steps([
        'prompt.security-fixes.1',
        'prompt.security-fixes.2',
        'prompt.security-fixes.3',
        'prompt.security-fixes.4',
        'prompt.security-fixes.5',
      ]);
      w.heading('prompt.section.done');
      w.steps([
        'prompt.security-fixes.done.1',
        'prompt.security-fixes.done.2',
        'prompt.security-fixes.done.3',
      ]);
      break;
    }
    case 'ci-workflow': {
      describeUncertainty(w, app);
      w.heading('prompt.section.task');
      w.steps([
        'prompt.ci-workflow.1',
        ['prompt.ci-workflow.2', { manager: quote(app.packageManager ?? '-') }],
        ['prompt.ci-workflow.3', { command: quote(app.build.command ?? '-') }],
        ['prompt.ci-workflow.4', { root: quote(app.root || '.') }],
        ['prompt.ci-workflow.5', { output: quote(app.build.outputDir ?? '-') }],
        'prompt.ci-workflow.6',
      ]);
      w.heading('prompt.section.done');
      w.steps([
        'prompt.ci-workflow.done.1',
        'prompt.ci-workflow.done.2',
        'prompt.ci-workflow.done.3',
      ]);
      break;
    }
  }
  return { template, locale, app: app.root, title, text: w.toString() };
}
