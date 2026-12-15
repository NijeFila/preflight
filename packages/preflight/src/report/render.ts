import { hasMessage, translate, type MessageKey } from '../i18n/messages.js';
import { formatBytes } from '../i18n/format.js';
import { isBuiltinProfile } from '../compat/builtin.js';
import { localizeReport } from './localize.js';
import type { AppReport, CompatibilityResult, Finding, Locale, Params, Report } from './types.js';

function inLocale(report: Report, locale: Locale | undefined): Report {
  return !locale || locale === report.locale
    ? report
    : localizeReport(structuredClone(report), locale);
}

function frameworkLine(app: AppReport): string {
  const primary = app.frameworks.find((f) => f.id === app.primary);
  const others = app.frameworks
    .filter((f) => f !== primary && f.role !== 'language')
    .map((f) => f.name);
  return [primary?.name, ...others].filter(Boolean).join(' + ');
}

function appTitle(app: AppReport, t: (key: MessageKey, params?: Params) => string): string {
  const stack = frameworkLine(app);
  return `${app.root || '.'}${stack ? `: ${stack}` : ''} (${t(`role.${app.role}`)})`;
}

/** Built-in categories are shown under their translated name. */
function profileName(result: CompatibilityResult, t: (key: MessageKey) => string): string {
  return isBuiltinProfile(result.profile) && hasMessage(`category.${result.profile.id}`)
    ? t(`category.${result.profile.id}` as MessageKey)
    : result.profile.name;
}

/**
 * Escapes Markdown syntax and keeps the text on one line, so project text cannot add headings,
 * lists or quotes, also where it starts a line or a list item.
 */
function escapeMarkdown(value: string): string {
  return value
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .replace(/[\\`*_[\]<>|]/g, (char) => `\\${char}`)
    .replace(/^(\s*)([#+-])/, '$1\\$2')
    .replace(/^(\s*\d+)([.)])/, '$1\\$2');
}

/** A file location in a table cell: a code span on one line, with table separators escaped. */
function codeCell(value: string): string {
  return `\`${value
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .replace(/`/g, "'")
    .replace(/\|/g, '\\|')}\``;
}

/** A Markdown summary, used for terminal output files and CI job summaries. */
export function renderMarkdown(
  input: Report,
  options: { locale?: Locale; maxFindings?: number } = {},
): string {
  const report = inLocale(input, options.locale);
  const t = (key: MessageKey, params: Params = {}): string => translate(report.locale, key, params);
  const lines: string[] = [];
  lines.push(`## ${t('report.title', { name: escapeMarkdown(report.source.name) })}`, '');
  lines.push(
    t('report.summary', {
      files: report.inventory.files,
      size: formatBytes(report.inventory.bytes, report.locale),
      apps: report.summary.deployableApps,
    }),
    '',
  );

  for (const app of report.apps) {
    lines.push(`### ${escapeMarkdown(appTitle(app, t))}`, '');
    for (const reason of app.server.reasons) lines.push(`- ${escapeMarkdown(reason.message)}`);
    if (app.build.command)
      lines.push(
        `- ${
          app.build.outputDir === null
            ? t('report.build-command', { command: escapeMarkdown(app.build.command) })
            : t('report.build', {
                command: escapeMarkdown(app.build.command),
                output: escapeMarkdown(app.build.outputDir),
              })
        }`,
      );
    const recommendation = report.recommendations.find((r) => r.app === app.root);
    if (recommendation)
      lines.push(
        `- **${t('report.recommended')}:** ${escapeMarkdown(recommendation.explanation.message)}`,
      );
    for (const result of report.compatibility.filter((c) => c.app === app.root)) {
      lines.push(
        `- **${escapeMarkdown(profileName(result, t))}:** ${t(`verdict.${result.verdict}`)}. ${escapeMarkdown(result.summary.message)}`,
      );
      for (const check of result.checks.filter((c) => c.status !== 'met').slice(0, 10)) {
        lines.push(`  - ${t(`status.${check.status}`)}: ${escapeMarkdown(check.reason.message)}`);
      }
    }
    for (const missing of app.missing) lines.push(`- ${escapeMarkdown(missing.message)}`);
    lines.push('');
  }

  const max = options.maxFindings ?? 50;
  lines.push(`### ${t('report.findings')}`, '');
  if (report.findings.length === 0) lines.push(t('report.no-findings'), '');
  else {
    lines.push(
      `| ${t('report.severity')} | ${t('report.finding')} | ${t('report.where')} |`,
      '| --- | --- | --- |',
    );
    for (const finding of report.findings.slice(0, max)) {
      const where = finding.locations
        .slice(0, 3)
        .map((l) => codeCell(`${l.path}${l.line ? `:${l.line}` : ''}`))
        .join(', ');
      lines.push(
        `| ${t(`severity.${finding.severity}`)} | ${escapeMarkdown(finding.title)} | ${where || '-'} |`,
      );
    }
    if (report.findings.length > max)
      lines.push('', t('report.more-findings', { count: report.findings.length - max }));
    lines.push('');
  }
  lines.push(`### ${t('report.limitations')}`, '');
  for (const limitation of report.limitations)
    lines.push(`- ${escapeMarkdown(limitation.message)}`);
  return `${lines.join('\n')}\n`;
}

function html(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function compatibilityHtml(
  result: CompatibilityResult,
  t: (key: MessageKey, params?: Params) => string,
): string {
  const rows = result.checks
    .map(
      (c) =>
        `<li class="s-${c.status}"><b>${html(t(`status.${c.status}`))}</b> ${html(c.reason.message)}${c.changes.map((x) => `<br><small>${html(x.message)}</small>`).join('')}</li>`,
    )
    .join('');
  return `<section><h3>${html(profileName(result, t))}: ${html(t(`verdict.${result.verdict}`))}</h3><p>${html(result.summary.message)}</p><ul class="checks">${rows}</ul></section>`;
}

function findingHtml(finding: Finding, t: (key: MessageKey, params?: Params) => string): string {
  const where = finding.locations
    .map(
      (l) =>
        `<code>${html(`${l.path}${l.line ? `:${l.line}` : ''}`)}</code>${l.redacted ? ` <small>${html(l.redacted)}</small>` : ''}`,
    )
    .join(', ');
  return `<article class="finding sev-${finding.severity}"><h4><span class="sev">${html(t(`severity.${finding.severity}`))}</span> ${html(finding.title)}</h4><p>${html(finding.detail)}</p><p><b>${html(t('report.fix'))}:</b> ${html(finding.fix)}</p>${where ? `<p class="where">${where}</p>` : ''}<p class="meta">${html(finding.id)} · ${html(t(`finding-certainty.${finding.certainty}`))}</p></article>`;
}

const STYLE = `
body{font:15px/1.55 system-ui,sans-serif;color:#1d2430;background:#fbfbf8;margin:0;padding:2rem 1rem}
main{max-width:62rem;margin:0 auto}h1{font-size:1.6rem;margin:0 0 .25rem}h2{margin-top:2.5rem;border-bottom:2px solid #1d2430;padding-bottom:.25rem}
h3{margin:1.5rem 0 .5rem}code{font:13px ui-monospace,monospace;background:#eef0ea;padding:0 .25rem}
.finding{border-left:4px solid #8a94a6;padding:.25rem 1rem;margin:1rem 0;background:#fff}.finding h4{margin:.5rem 0}
.sev-critical,.sev-high{border-color:#b42318}.sev-medium{border-color:#b5701c}.sev-low,.sev-info{border-color:#5b6b85}
.sev{font-size:.8rem;text-transform:uppercase;letter-spacing:.04em;margin-right:.5rem}.meta,.where{color:#5b6476;font-size:.85rem}
.checks{padding-left:1.2rem}.s-unmet b{color:#b42318}.s-change-required b{color:#b5701c}.s-met b{color:#2f6b3a}
dl{display:grid;grid-template-columns:max-content 1fr;gap:.25rem 1rem}dt{font-weight:600}
`;

/**
 * A self-contained HTML report: no scripts, no external resources, and a content security
 * policy that forbids loading anything. All project-derived text is escaped.
 */
export function renderHtml(input: Report, options: { locale?: Locale } = {}): string {
  const report = inLocale(input, options.locale);
  const t = (key: MessageKey, params: Params = {}): string => translate(report.locale, key, params);
  const apps = report.apps
    .map((app) => {
      const recommendation = report.recommendations.find((r) => r.app === app.root);
      const requirements = app.requirements
        .map(
          (r) =>
            `<li>${html(r.reason.message)} <small>(${html(t(`certainty.${r.certainty}`))})</small></li>`,
        )
        .join('');
      const compatibility = report.compatibility
        .filter((c) => c.app === app.root)
        .map((c) => compatibilityHtml(c, t))
        .join('');
      return `<section><h3>${html(appTitle(app, t))}</h3><dl>
<dt>${html(t('report.server'))}</dt><dd>${app.server.reasons.map((r) => html(r.message)).join('<br>') || html(t('execution.unknown'))}</dd>
${app.build.command ? `<dt>${html(t('report.build-label'))}</dt><dd><code>${html(app.build.command)}</code>${app.build.outputDir === null ? '' : ` → <code>${html(app.build.outputDir)}</code>`}</dd>` : ''}
${recommendation ? `<dt>${html(t('report.recommended'))}</dt><dd>${html(recommendation.explanation.message)}</dd>` : ''}
</dl>${requirements ? `<h4>${html(t('report.requirements'))}</h4><ul>${requirements}</ul>` : ''}${app.missing.length ? `<ul>${app.missing.map((m) => `<li>${html(m.message)}</li>`).join('')}</ul>` : ''}${compatibility}</section>`;
    })
    .join('');
  const findings = report.findings.length
    ? report.findings.map((f) => findingHtml(f, t)).join('')
    : `<p>${html(t('report.no-findings'))}</p>`;
  return `<!doctype html>
<html lang="${report.locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${html(t('report.title', { name: report.source.name }))}</title><style>${STYLE}</style></head>
<body><main><h1>${html(t('report.title', { name: report.source.name }))}</h1>
<p>${html(t('report.summary', { files: report.inventory.files, size: formatBytes(report.inventory.bytes, report.locale), apps: report.summary.deployableApps }))}</p>
<p class="meta">${html(t('report.generated', { date: report.generatedAt, version: report.tool.version }))}</p>
<h2>${html(t('report.applications'))}</h2>${apps}
<h2>${html(t('report.findings'))}</h2>${findings}
<h2>${html(t('report.limitations'))}</h2><ul>${report.limitations.map((l) => `<li>${html(l.message)}</li>`).join('')}</ul>
</main></body></html>
`;
}
