import { renderFinding } from '../findings/collect.js';
import { relocalize } from '../i18n/messages.js';
import type { Explanation, Locale, Report } from './types.js';

function isExplanation(value: unknown): value is Explanation {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Explanation).code === 'string' &&
    typeof (value as Explanation).message === 'string' &&
    typeof (value as Explanation).params === 'object'
  );
}

function walk(value: unknown, locale: Locale): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, locale);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  if (isExplanation(value)) relocalize(value, locale);
  for (const child of Object.values(value)) walk(child, locale);
}

/**
 * Re-renders every message in a report in another language, in place. Codes and parameters are
 * kept with each message, so no re-analysis is needed.
 */
export function localizeReport(report: Report, locale: Locale): Report {
  for (const finding of report.findings) renderFinding(finding, locale);
  walk(report.apps, locale);
  walk(report.compatibility, locale);
  walk(report.recommendations, locale);
  walk(report.limitations, locale);
  report.locale = locale;
  return report;
}
