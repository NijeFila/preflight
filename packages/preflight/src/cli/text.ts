import { formatBytes } from '../i18n/format.js';
import { translate, type MessageKey } from '../i18n/messages.js';
import type { CheckStatus, Params, Report, Severity } from '../report/types.js';

export interface Style {
  bold(text: string): string;
  dim(text: string): string;
  red(text: string): string;
  yellow(text: string): string;
  green(text: string): string;
}

const ansi = (open: number, close: number) => (text: string) =>
  `\u001b[${open}m${text}\u001b[${close}m`;
export const colors: Style = {
  bold: ansi(1, 22),
  dim: ansi(2, 22),
  red: ansi(31, 39),
  yellow: ansi(33, 39),
  green: ansi(32, 39),
};
export const plain: Style = {
  bold: (t) => t,
  dim: (t) => t,
  red: (t) => t,
  yellow: (t) => t,
  green: (t) => t,
};

const SEVERITY_WIDTH = 9;
const LABEL_WIDTH = 19;
const VALUE_INDENT = LABEL_WIDTH + 2;

function severityLabel(severity: Severity, t: (key: MessageKey) => string, style: Style): string {
  const label = t(`severity.${severity}`).toUpperCase().padEnd(SEVERITY_WIDTH);
  if (severity === 'critical' || severity === 'high') return style.red(label);
  if (severity === 'medium') return style.yellow(label);
  return style.dim(label);
}

function statusMark(status: CheckStatus, style: Style): string {
  switch (status) {
    case 'met':
      return style.green('ok ');
    case 'unmet':
      return style.red('no ');
    case 'change-required':
      return style.yellow('fix');
    case 'verify':
      return style.dim('ask');
    case 'unknown':
      return style.dim(' ? ');
  }
}

function wrap(text: string, indent: number, width = 100): string {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (line && line.length + word.length + 1 > width - indent) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.join(`\n${' '.repeat(indent)}`);
}

/** Human-readable terminal output. Long explanations are wrapped; evidence stays in JSON output. */
export function renderText(
  report: Report,
  style: Style,
  options: { verbose?: boolean } = {},
): string {
  const t = (key: MessageKey, params: Params = {}): string => translate(report.locale, key, params);
  const out: string[] = [];
  const pad = (label: string): string => style.dim(label.padEnd(LABEL_WIDTH));
  out.push(
    `${style.bold(`Preflight ${report.tool.version}`)}  ${report.source.name}`,
    style.dim(
      t('report.summary', {
        files: report.inventory.files,
        size: formatBytes(report.inventory.bytes, report.locale),
        apps: report.summary.deployableApps,
      }),
    ),
    '',
  );

  for (const app of report.apps) {
    const primary = app.frameworks.find((f) => f.id === app.primary);
    const stack = [
      primary,
      ...app.frameworks.filter((f) => f !== primary && f.role === 'build-tool'),
    ]
      .filter((f) => f !== undefined)
      .map((f) => `${f.name}${f.version ? ` ${f.version}` : ''}`)
      .join(' + ');
    out.push(
      `${style.bold(app.root || '.')}  ${stack || t('role.unknown')}  ${style.dim(t(`role.${app.role}`))}`,
    );
    if (app.role === 'library' || app.role === 'workspace') {
      out.push('');
      continue;
    }
    out.push(
      `  ${pad(t('report.server'))}${wrap(`${t(`execution.${app.server.execution}`)} (${t(`certainty.${app.server.certainty}`)})`, VALUE_INDENT)}`,
    );
    for (const reason of app.server.reasons)
      out.push(`  ${' '.repeat(LABEL_WIDTH)}${style.dim(wrap(reason.message, VALUE_INDENT))}`);
    if (app.build.command) {
      const output =
        app.build.outputDir === null
          ? ''
          : ` -> ${app.build.outputDir}${app.build.artifact ? '' : style.dim(` (${t('finding.deploy.build-required.title').toLowerCase()})`)}`;
      out.push(`  ${pad(t('report.build-label'))}${app.build.command}${output}`);
    }
    for (const runtime of app.runtimes) {
      out.push(
        `  ${pad(t(`runtime.${runtime.runtime}`))}${runtime.range ?? '*'} ${style.dim(`(${t(`phase.${runtime.phase}`)})`)}`,
      );
    }
    const recommendation = report.recommendations.find((r) => r.app === app.root);
    if (recommendation)
      out.push(
        `  ${pad(t('report.recommended'))}${wrap(recommendation.explanation.message, VALUE_INDENT)}`,
      );
    for (const result of report.compatibility.filter((c) => c.app === app.root)) {
      const verdict = t(`verdict.${result.verdict}`);
      const colored =
        result.verdict === 'compatible'
          ? style.green(verdict)
          : result.verdict === 'incompatible'
            ? style.red(verdict)
            : style.yellow(verdict);
      out.push(`  ${pad(result.profile.id)}${colored}`);
      for (const check of result.checks.filter((c) => options.verbose || c.status !== 'met')) {
        out.push(`    ${statusMark(check.status, style)} ${wrap(check.reason.message, 8)}`);
        for (const change of check.changes)
          out.push(`        ${style.dim(wrap(change.message, 8))}`);
      }
    }
    for (const missing of app.missing)
      out.push(`  ${style.yellow('!')} ${wrap(missing.message, 4)}`);
    out.push('');
  }

  out.push(style.bold(`${t('report.findings')} (${report.findings.length})`));
  if (report.findings.length === 0) out.push(`  ${t('report.no-findings')}`);
  for (const finding of report.findings) {
    out.push(
      `  ${severityLabel(finding.severity, t, style)}${style.bold(finding.title)} ${style.dim(`[${finding.id}]`)}`,
    );
    const where = finding.locations
      .slice(0, options.verbose ? 20 : 3)
      .map((l) => `${l.path}${l.line ? `:${l.line}` : ''}${l.redacted ? ` ${l.redacted}` : ''}`);
    if (where.length > 0) out.push(`  ${' '.repeat(SEVERITY_WIDTH)}${style.dim(where.join(', '))}`);
    out.push(`  ${' '.repeat(SEVERITY_WIDTH)}${wrap(finding.fix, SEVERITY_WIDTH + 2)}`);
  }
  out.push('');
  for (const limitation of report.limitations) out.push(style.dim(wrap(limitation.message, 0)));
  return `${out.join('\n')}\n`;
}
