import type { AppReport, CategoryRecommendation, MessageKey } from '@nijefila/preflight';
import { useI18n } from '../../i18n';
import { categoryName } from '../../lib/strip';

function sentence(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

/** The plain answer for one application: hosting, what runs on the server, build, requirements. */
export function Summary({
  app,
  recommendation,
}: {
  app: AppReport;
  recommendation: CategoryRecommendation | null;
}) {
  const i18n = useI18n();
  const { t, lib, msg } = i18n;
  const category = recommendation?.category ?? null;
  const build = app.build;

  return (
    <section class="block" aria-labelledby="summary-heading">
      <h2 id="summary-heading">{t('summary.title')}</h2>
      <div class="summary-grid">
        <div class="summary-hosting">
          {category ? (
            <>
              <h3>{categoryName(i18n, category)}</h3>
              <p>{lib(`category.${category}.description` as MessageKey)}</p>
              {recommendation && recommendation.alternatives.length > 0 && (
                <p class="secondary">
                  {t('summary.alsoFits', {
                    list: recommendation.alternatives
                      .map((id) => categoryName(i18n, id))
                      .join(', '),
                  })}
                </p>
              )}
            </>
          ) : (
            <>
              <h3>{t('summary.hosting')}</h3>
              <p>
                {recommendation ? msg(recommendation.explanation) : t('summary.noRecommendation')}
              </p>
            </>
          )}
        </div>

        <dl class="facts">
          <div>
            <dt>{lib('report.server')}</dt>
            <dd>
              <p>
                <strong>{sentence(lib(`execution.${app.server.execution}`))}</strong>{' '}
                <span class="certainty">({lib(`certainty.${app.server.certainty}`)})</span>
              </p>
              {app.server.reasons.length > 0 && (
                <ul class="text-list compact">
                  {app.server.reasons.map((reason, index) => (
                    <li key={index}>{msg(reason)}</li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
          {build.required === true && build.command && (
            <div>
              <dt>{t('summary.buildCommand')}</dt>
              <dd>
                <code>{build.command}</code>
              </dd>
            </div>
          )}
          {build.required !== false && build.outputDir && (
            <div>
              <dt>{t('summary.buildOutput')}</dt>
              <dd>
                <code>{build.outputDir}</code>{' '}
                <span class="certainty">
                  ({build.artifact ? t('summary.built') : t('summary.notBuilt')})
                </span>
              </dd>
            </div>
          )}
          {(build.required === false || build.required === null) && (
            <div>
              <dt>{lib('report.build-label')}</dt>
              <dd>{build.required === false ? t('summary.noBuild') : t('summary.buildUnknown')}</dd>
            </div>
          )}
          {app.server.startCommand && (
            <div>
              <dt>{t('summary.start')}</dt>
              <dd>
                <code>{app.server.startCommand}</code>
              </dd>
            </div>
          )}
          {app.webRoot !== null && app.webRoot !== '' && (
            <div>
              <dt>{t('summary.webRoot')}</dt>
              <dd>
                <code>{app.webRoot}</code>
              </dd>
            </div>
          )}
        </dl>
      </div>

      <h3>{lib('report.requirements')}</h3>
      {app.requirements.length > 0 ? (
        <ul class="requirements">
          {app.requirements.map((requirement) => (
            <li key={requirement.id}>
              <span>{msg(requirement.reason)}</span>{' '}
              <span class="certainty">({lib(`certainty.${requirement.certainty}`)})</span>
            </li>
          ))}
        </ul>
      ) : (
        <p class="empty">{t('summary.noRequirements')}</p>
      )}
    </section>
  );
}
