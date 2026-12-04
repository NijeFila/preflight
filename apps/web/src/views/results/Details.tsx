import { formatBytes, type AppReport, type Evidence, type Report } from '@nijefila/preflight';
import type { ComponentChildren } from 'preact';
import { Icon } from '../../components/Icon';
import { useI18n } from '../../i18n';
import { engineName, runtimeName } from '../../lib/strip';

function Disclosure({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ComponentChildren;
}) {
  const { num } = useI18n();
  return (
    <details class="disclosure">
      <summary>
        <Icon name="chevron" class="chevron" />
        <span>
          {title}
          {count !== undefined && <span class="count"> ({num(count)})</span>}
        </span>
      </summary>
      <div class="disclosure-body">{children}</div>
    </details>
  );
}

function EvidenceList({ evidence }: { evidence: readonly Evidence[] }) {
  if (evidence.length === 0) return null;
  return (
    <ul class="evidence">
      {evidence.map((item, index) => (
        <li key={index}>
          <code>{item.path}</code>
          {item.detail && (
            <>
              {' '}
              <code>{item.detail}</code>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Everything the analysis is based on, folded away so the summary stays first. */
export function Details({ app, report }: { app: AppReport | undefined; report: Report }) {
  const i18n = useI18n();
  const { t, lib, msg, num, locale } = i18n;
  const inventory = report.inventory;

  return (
    <section class="block" aria-labelledby="details-heading">
      <h2 id="details-heading">{t('details.title')}</h2>
      <p>{t('details.intro')}</p>
      <div class="disclosures">
        {app && app.frameworks.length > 0 && (
          <Disclosure title={t('details.frameworks')} count={app.frameworks.length}>
            <ul class="detail-list">
              {app.frameworks.map((framework) => (
                <li key={framework.id}>
                  <p>
                    <strong>{framework.name}</strong>
                    {framework.version && (
                      <>
                        {' '}
                        <code>{framework.version}</code>
                      </>
                    )}
                    <span class="secondary">
                      {', '}
                      {t(`fwrole.${framework.role}`)}, {lib(`confidence.${framework.confidence}`)}
                    </span>
                  </p>
                  <EvidenceList evidence={framework.evidence} />
                </li>
              ))}
            </ul>
            {app.packageManager && (
              <p>
                {t('details.packageManager')}: <code>{app.packageManager}</code>
              </p>
            )}
          </Disclosure>
        )}

        {app && app.runtimes.length > 0 && (
          <Disclosure title={t('details.runtimes')} count={app.runtimes.length}>
            <ul class="detail-list">
              {app.runtimes.map((runtime, index) => (
                <li key={index}>
                  <strong>{runtimeName(i18n, runtime.runtime)}</strong>{' '}
                  {runtime.range && <code>{runtime.range}</code>}{' '}
                  <span class="secondary">
                    {lib(`phase.${runtime.phase}`)}, {t('details.from', { file: runtime.source })}
                  </span>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}

        {app && app.services.length > 0 && (
          <Disclosure title={t('details.services')} count={app.services.length}>
            <ul class="detail-list">
              {app.services.map((service, index) => (
                <li key={index}>
                  <p>
                    <strong>{t(`service.${service.kind}`)}</strong>{' '}
                    {engineName(i18n, service.engine)}{' '}
                    <span class="secondary">({lib(`certainty.${service.certainty}`)})</span>
                  </p>
                  <EvidenceList evidence={service.evidence} />
                </li>
              ))}
            </ul>
          </Disclosure>
        )}

        {app && app.environment.variables.length > 0 && (
          <Disclosure title={t('details.environment')} count={app.environment.variables.length}>
            <p class="secondary">{t('details.environmentNote')}</p>
            <ul class="detail-list">
              {app.environment.variables.map((variable) => (
                <li key={variable.name}>
                  <code>{variable.name}</code>
                  {variable.public && <span class="secondary"> ({t('details.public')})</span>}
                </li>
              ))}
            </ul>
            {app.environment.truncated && <p class="secondary">{t('details.truncated')}</p>}
          </Disclosure>
        )}

        {app && app.routing.serverRoutes.length > 0 && (
          <Disclosure title={t('details.routes')} count={app.routing.serverRoutes.length}>
            <ul class="detail-list">
              {app.routing.serverRoutes.map((route, index) => (
                <li key={index}>
                  <code>{route.path}</code>{' '}
                  <span class="secondary">({lib(`route.${route.kind}`)})</span>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}

        {app &&
          (app.static.blockers.length > 0 ||
            app.static.changes.length > 0 ||
            app.static.status !== 'unknown') && (
            <Disclosure title={t('details.static')}>
              <p>{t(`details.static.${app.static.status}`)}</p>
              {app.static.blockers.length > 0 && (
                <>
                  <h3 class="minor">{t('details.blockers')}</h3>
                  <ul class="text-list compact">
                    {app.static.blockers.map((blocker, index) => (
                      <li key={index}>{msg(blocker)}</li>
                    ))}
                  </ul>
                </>
              )}
              {app.static.changes.length > 0 && (
                <>
                  <h3 class="minor">{t('details.staticChanges')}</h3>
                  <ul class="text-list compact">
                    {app.static.changes.map((change, index) => (
                      <li key={index}>{msg(change)}</li>
                    ))}
                  </ul>
                </>
              )}
            </Disclosure>
          )}

        {app && app.providers.length > 0 && (
          <Disclosure title={t('details.providers')} count={app.providers.length}>
            <ul class="text-list compact">
              {app.providers.map((provider, index) => (
                <li key={index}>{msg(provider.explanation)}</li>
              ))}
            </ul>
          </Disclosure>
        )}

        {app && app.missing.length > 0 && (
          <Disclosure title={t('details.missing')} count={app.missing.length}>
            <ul class="text-list compact">
              {app.missing.map((item, index) => (
                <li key={index}>{msg(item)}</li>
              ))}
            </ul>
          </Disclosure>
        )}

        {app && app.ambiguities.length > 0 && (
          <Disclosure title={t('details.ambiguities')} count={app.ambiguities.length}>
            <ul class="text-list compact">
              {app.ambiguities.map((ambiguity, index) => (
                <li key={index}>{msg(ambiguity.explanation)}</li>
              ))}
            </ul>
          </Disclosure>
        )}

        <Disclosure title={t('details.inventory')}>
          <dl class="facts inline">
            <div>
              <dt>{t('details.files')}</dt>
              <dd class="number">{num(inventory.files)}</dd>
            </div>
            <div>
              <dt>{t('details.size')}</dt>
              <dd class="number">{formatBytes(inventory.bytes, locale)}</dd>
            </div>
          </dl>
          <p>{inventory.complete ? t('details.complete') : t('details.incomplete')}</p>
          {inventory.skippedDirectories.length > 0 && (
            <>
              <h3 class="minor">{t('details.skipped')}</h3>
              <ul class="detail-list">
                {inventory.skippedDirectories.map((directory) => (
                  <li key={directory.path}>
                    <code>{directory.path}</code>{' '}
                    <span class="secondary">({t(`skip.${directory.reason}`)})</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {inventory.omissions.length > 0 && (
            <>
              <h3 class="minor">{t('details.omitted')}</h3>
              <ul class="text-list compact">
                {inventory.omissions.map((omission) => (
                  <li key={omission.reason}>
                    {t(`omission.${omission.reason}`, {
                      files: num(omission.files),
                      size: formatBytes(omission.bytes, locale),
                    })}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Disclosure>

        <Disclosure title={lib('report.limitations')} count={report.limitations.length}>
          <ul class="text-list compact">
            {report.limitations.map((limitation, index) => (
              <li key={index}>{msg(limitation)}</li>
            ))}
          </ul>
        </Disclosure>
      </div>
    </section>
  );
}
