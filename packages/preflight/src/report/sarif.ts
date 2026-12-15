import { FINDING_RULES, type FindingId } from '../findings/rules.js';
import { VERSION } from '../version.js';
import { localizeReport } from './localize.js';
import type { Finding, FindingLocation, Locale, Report, Severity } from './types.js';

const RULES_URL = 'https://github.com/NijeFila/preflight/blob/main/docs/rules.md';

type Level = 'error' | 'warning' | 'note';

const LEVEL: Record<Severity, Level> = {
  critical: 'error',
  high: 'error',
  medium: 'warning',
  low: 'note',
  info: 'note',
};

/** The scale GitHub code scanning uses to rank security alerts (critical is above 9.0). */
const SECURITY_SEVERITY: Record<Severity, string> = {
  critical: '9.5',
  high: '8.0',
  medium: '5.5',
  low: '3.0',
  info: '0.0',
};

export interface SarifOptions {
  locale?: Locale;
  /**
   * Where the analyzed folder is in the repository, such as `sites/main`, so that paths in the
   * output are relative to the repository. For a ZIP archive, the archive's own path.
   */
  root?: string;
}

/**
 * The findings as SARIF 2.1.0, the format GitHub code scanning and other code analysis tools
 * import. Each location of a finding is one result. Files inside a ZIP archive are not in the
 * repository, so their results point at the archive and name the file in the message.
 */
export function renderSarif(input: Report, options: SarifOptions = {}): string {
  const report =
    options.locale && options.locale !== input.locale
      ? localizeReport(structuredClone(input), options.locale)
      : input;
  const root = (options.root ?? '').replace(/\\/g, '/').replace(/^\.\/|\/+$/g, '');
  const archive = report.source.kind === 'archive';
  const appRoots = new Set(report.apps.map((app) => app.root));

  const ruleIds: string[] = [];
  const rules: unknown[] = [];
  const ruleIndex = (finding: Finding): number => {
    const known = ruleIds.indexOf(finding.id);
    if (known !== -1) return known;
    ruleIds.push(finding.id);
    const rule = FINDING_RULES[finding.id as FindingId] as
      (typeof FINDING_RULES)[FindingId] | undefined;
    const severity = rule?.severity ?? finding.severity;
    const category = rule?.category ?? finding.category;
    rules.push({
      id: finding.id,
      name: finding.id,
      shortDescription: { text: finding.title },
      helpUri: `${RULES_URL}#${category}`,
      defaultConfiguration: { level: LEVEL[severity] },
      properties: {
        tags: [category],
        precision: (rule?.certainty ?? finding.certainty) === 'confirmed' ? 'high' : 'medium',
        ...(category === 'security' ? { 'security-severity': SECURITY_SEVERITY[severity] } : {}),
      },
    });
    return ruleIds.length - 1;
  };

  const repositoryPath = (path: string): string =>
    root === '' ? path : path === '.' || path === '' ? root : `${root}/${path}`;
  // URIs must be percent-encoded: `#` would start a fragment and `%` an escape.
  const uri = (path: string): string => path.split('/').map(encodeURIComponent).join('/');

  const results: unknown[] = [];
  for (const finding of report.findings) {
    const index = ruleIndex(finding);
    // A finding about a whole application points at its folder.
    const locations: FindingLocation[] =
      finding.locations.length > 0 ? finding.locations : [{ path: finding.app ?? '.' }];
    for (const location of locations) {
      const folder = location.path === '.' || appRoots.has(location.path);
      const where = folder ? '' : `${location.path}${location.line ? `:${location.line}` : ''}: `;
      const message = `${finding.detail} ${finding.fix}`;
      results.push({
        ruleId: finding.id,
        ruleIndex: index,
        level: LEVEL[finding.severity],
        message: { text: archive ? `${where}${message}` : message },
        locations: [
          {
            physicalLocation: {
              artifactLocation: {
                uri: uri(
                  archive ? root || report.source.name : repositoryPath(location.path || '.'),
                ),
                uriBaseId: '%SRCROOT%',
              },
              ...(location.line && !archive ? { region: { startLine: location.line } } : {}),
            },
          },
        ],
      });
    }
  }

  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'Preflight',
            version: VERSION,
            informationUri: 'https://github.com/NijeFila/preflight',
            rules,
          },
        },
        results,
      },
    ],
  };
  return `${JSON.stringify(sarif, null, 2)}\n`;
}
