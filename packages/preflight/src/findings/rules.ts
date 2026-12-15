import type { FindingCategory, Severity } from '../report/types.js';

export interface FindingRule {
  category: FindingCategory;
  /** Highest severity the rule reports; some rules report lower severities depending on where a file is. */
  severity: Severity;
  certainty: 'confirmed' | 'heuristic';
}

/** Every finding the engine can report. The documentation in docs/rules.md is generated from this table. */
export const FINDING_RULES = {
  'secret.private-key': { category: 'security', severity: 'critical', certainty: 'confirmed' },
  'secret.token': { category: 'security', severity: 'critical', certainty: 'confirmed' },
  'secret.connection-string': { category: 'security', severity: 'high', certainty: 'confirmed' },
  'secret.assignment': { category: 'security', severity: 'medium', certainty: 'heuristic' },
  'secret.env-file': { category: 'security', severity: 'critical', certainty: 'confirmed' },
  'secret.public-variable': { category: 'security', severity: 'medium', certainty: 'heuristic' },
  'secret.browser-key': { category: 'security', severity: 'medium', certainty: 'heuristic' },
  'exposure.vcs-metadata': { category: 'security', severity: 'high', certainty: 'confirmed' },
  'exposure.database-dump': { category: 'security', severity: 'high', certainty: 'confirmed' },
  'exposure.backup-file': { category: 'security', severity: 'high', certainty: 'confirmed' },
  'exposure.phpinfo': { category: 'security', severity: 'high', certainty: 'confirmed' },
  'exposure.log-file': { category: 'security', severity: 'medium', certainty: 'confirmed' },
  'exposure.source-map': { category: 'security', severity: 'low', certainty: 'confirmed' },
  'exposure.dev-files': { category: 'security', severity: 'low', certainty: 'confirmed' },
  'config.debug-enabled': { category: 'security', severity: 'high', certainty: 'heuristic' },
  'archive.symlink': { category: 'security', severity: 'medium', certainty: 'confirmed' },
  'archive.unreadable-entry': { category: 'security', severity: 'medium', certainty: 'confirmed' },
  'archive.compression-bomb': { category: 'security', severity: 'high', certainty: 'confirmed' },
  'archive.case-collision': { category: 'deployment', severity: 'medium', certainty: 'confirmed' },
  'deploy.missing-entry': { category: 'deployment', severity: 'high', certainty: 'confirmed' },
  'deploy.build-required': { category: 'deployment', severity: 'info', certainty: 'confirmed' },
  'deploy.static-export-conflict': {
    category: 'deployment',
    severity: 'high',
    certainty: 'confirmed',
  },
  'deploy.broken-reference': { category: 'deployment', severity: 'medium', certainty: 'confirmed' },
  'deploy.case-mismatch': { category: 'deployment', severity: 'high', certainty: 'confirmed' },
  'deploy.localhost-url': { category: 'deployment', severity: 'high', certainty: 'heuristic' },
  'deploy.mixed-content': { category: 'deployment', severity: 'low', certainty: 'confirmed' },
  'deploy.fixed-port': { category: 'deployment', severity: 'medium', certainty: 'heuristic' },
  'deploy.document-root': { category: 'deployment', severity: 'medium', certainty: 'heuristic' },
  'deploy.spa-fallback': { category: 'deployment', severity: 'medium', certainty: 'heuristic' },
  'deploy.large-file': { category: 'deployment', severity: 'medium', certainty: 'confirmed' },
  'deploy.provider-config': { category: 'deployment', severity: 'low', certainty: 'confirmed' },
  'deploy.dependencies-included': {
    category: 'deployment',
    severity: 'medium',
    certainty: 'confirmed',
  },
  'seo.missing-title': { category: 'seo', severity: 'medium', certainty: 'confirmed' },
  'seo.missing-description': { category: 'seo', severity: 'low', certainty: 'confirmed' },
  'seo.missing-lang': { category: 'seo', severity: 'low', certainty: 'confirmed' },
  'seo.missing-viewport': { category: 'seo', severity: 'medium', certainty: 'confirmed' },
  'seo.noindex': { category: 'seo', severity: 'high', certainty: 'confirmed' },
  'seo.missing-robots-sitemap': { category: 'seo', severity: 'info', certainty: 'confirmed' },
  'source.symlink': { category: 'project', severity: 'info', certainty: 'confirmed' },
} as const satisfies Record<string, FindingRule>;

export type FindingId = keyof typeof FINDING_RULES;

export const SEVERITY_ORDER: readonly Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

export function severityRank(severity: Severity): number {
  return SEVERITY_ORDER.length - SEVERITY_ORDER.indexOf(severity);
}
