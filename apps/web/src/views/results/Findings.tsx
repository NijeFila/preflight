import type { Finding, Severity } from '@nijefila/preflight';
import { Icon } from '../../components/Icon';
import { Mark } from '../../components/Mark';
import { useI18n, type UiKey } from '../../i18n';
import { severityTone } from '../../lib/status';

const GROUPS: readonly { id: string; title: UiKey; severities: readonly Severity[] }[] = [
  { id: 'fix', title: 'findings.group.fix', severities: ['critical', 'high'] },
  { id: 'should', title: 'findings.group.should', severities: ['medium'] },
  { id: 'good', title: 'findings.group.good', severities: ['low', 'info'] },
];

export function Findings({ findings }: { findings: readonly Finding[] }) {
  const { t, lib, num } = useI18n();
  return (
    <section class="block" aria-labelledby="findings-heading">
      <h2 id="findings-heading">{lib('report.findings')}</h2>
      {findings.length === 0 ? (
        <p class="notice">{lib('report.no-findings')}</p>
      ) : (
        <>
          <p>{t('findings.intro')}</p>
          {GROUPS.map((group) => {
            const items = findings.filter((finding) => group.severities.includes(finding.severity));
            return (
              <section
                key={group.id}
                class={`finding-group group-${group.id}`}
                aria-labelledby={`findings-${group.id}`}
              >
                <h3 id={`findings-${group.id}`}>
                  {t(group.title)} <span class="count">({num(items.length)})</span>
                </h3>
                {items.length === 0 ? (
                  <p class="empty">{t('findings.groupEmpty')}</p>
                ) : (
                  <ul class="findings">
                    {items.map((finding, index) => (
                      <li key={`${finding.id}-${index}`}>
                        <FindingItem finding={finding} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </>
      )}
    </section>
  );
}

function FindingItem({ finding }: { finding: Finding }) {
  const { t, lib, num } = useI18n();
  return (
    <details class="finding">
      <summary>
        <Icon name="chevron" class="chevron" />
        <span class="finding-summary">
          <Mark tone={severityTone(finding.severity)} class="finding-severity">
            {lib(`severity.${finding.severity}`)}
          </Mark>
          <span class="finding-title">{finding.title}</span>
        </span>
      </summary>
      <div class="finding-body">
        <p>{finding.detail}</p>
        <h4>{lib('report.fix')}</h4>
        <p>{finding.fix}</p>
        {finding.locations.length > 0 && (
          <>
            <h4>{lib('report.where')}</h4>
            <ul class="locations">
              {finding.locations.map((location, index) => (
                <li key={index}>
                  <code>{location.line ? `${location.path}:${location.line}` : location.path}</code>
                  {location.redacted && (
                    <>
                      {' '}
                      <span class="secondary">{t('findings.masked')}</span>{' '}
                      <code>{location.redacted}</code>
                    </>
                  )}
                </li>
              ))}
            </ul>
            {finding.occurrences > finding.locations.length && (
              <p class="secondary">
                {t('findings.more', {
                  shown: num(finding.locations.length),
                  total: num(finding.occurrences),
                })}
              </p>
            )}
          </>
        )}
        <p class="finding-meta">
          <span>
            {t('findings.rule')} <code>{finding.id}</code>
          </span>
          <span>
            {finding.certainty === 'confirmed' ? t('findings.confirmed') : t('findings.heuristic')}
          </span>
        </p>
      </div>
    </details>
  );
}
