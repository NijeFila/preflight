import {
  formatBytes,
  type AppReport,
  type BuiltPackage,
  type ExcludedEntry,
  type Locale,
  type PackagePlan,
} from '@nijefila/preflight';
import { useEffect, useRef, useState } from 'preact/hooks';
import { client } from '../../client';
import { CopyButton } from '../../components/CopyButton';
import { Icon } from '../../components/Icon';
import { Mark } from '../../components/Mark';
import { useI18n } from '../../i18n';
import { download } from '../../lib/files';

/** A ZIP of a static build's output, planned and built in the worker from the files already read. */
export function PackageSection({ app, stem }: { app: AppReport; stem: string }) {
  const { t, lib, msg, num, locale } = useI18n();
  const [include, setInclude] = useState<string[]>([]);
  const [plan, setPlan] = useState<PackagePlan | null>(null);
  // Put-back files leave `excluded`, so the optional ones are remembered from the first plan.
  const [optional, setOptional] = useState<ExcludedEntry[]>([]);
  const [failed, setFailed] = useState(false);
  const [cache, setCache] = useState<{
    result: BuiltPackage;
    include: readonly string[];
    locale: Locale;
  } | null>(null);
  const [building, setBuilding] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [buildFailed, setBuildFailed] = useState(false);
  const hash = useRef<HTMLElement>(null);
  // A build can finish after the user has moved on to another project; it is not saved then.
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const built = cache?.include === include && cache.locale === locale ? cache.result : null;

  useEffect(() => {
    let current = true;
    client.planPackage({ app: app.root, include }).then(
      (next) => {
        if (!current) return;
        setPlan(next);
        if (include.length === 0) setOptional(next.excluded.filter((entry) => entry.optional));
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [app.root, include]);

  const ensureBuilt = async (): Promise<BuiltPackage | null> => {
    if (built) return built;
    setBuilding(true);
    setBuildFailed(false);
    try {
      const result = await client.buildPackage({
        app: app.root,
        include,
        locale,
        name: `${stem}-deploy.zip`,
      });
      setCache({ result, include, locale });
      return result;
    } catch {
      setBuildFailed(true);
      return null;
    } finally {
      setBuilding(false);
    }
  };

  const saveZip = async (): Promise<void> => {
    const result = await ensureBuilt();
    if (result && mounted.current)
      download(result.zip as Uint8Array<ArrayBuffer>, `${stem}-deploy.zip`, 'application/zip');
  };

  const saveManifest = async (): Promise<void> => {
    const result = await ensureBuilt();
    if (result && mounted.current)
      download(
        JSON.stringify(result.manifest, null, 2),
        `${stem}-deploy-manifest.json`,
        'application/json',
      );
  };

  const toggle = (path: string, on: boolean): void => {
    setInclude((current) => (on ? [...current, path] : current.filter((item) => item !== path)));
  };

  const fixed = plan?.excluded.filter((entry) => !entry.optional) ?? [];

  return (
    <section class="block" aria-labelledby="package-heading">
      <h2 id="package-heading">{t('package.title')}</h2>
      {failed ? (
        <p class="notice">{t('package.failed')}</p>
      ) : !plan ? (
        <p class="secondary">{t('package.preparing')}</p>
      ) : plan.blocked ? (
        <div class="verdict-panel tone-unknown">
          <Mark tone="unknown" class="verdict-word">
            {t('package.unavailable')}
          </Mark>
          <p>{msg(plan.blocked)}</p>
        </div>
      ) : (
        <>
          <p>{t('package.intro')}</p>
          <dl class="facts inline">
            <div>
              <dt>{t('package.folder')}</dt>
              <dd>{plan.root ? <code>{plan.root}</code> : t('package.root')}</dd>
            </div>
            <div>
              <dt>{t('package.files')}</dt>
              <dd class="number">
                {num(plan.files.length)} ({formatBytes(plan.totalBytes, locale)})
              </dd>
            </div>
          </dl>

          <details class="disclosure" onToggle={(event) => setFilesOpen(event.currentTarget.open)}>
            <summary>
              <Icon name="chevron" class="chevron" />
              <span>{t('package.list', { count: num(plan.files.length) })}</span>
            </summary>
            <div class="disclosure-body">
              {filesOpen && (
                <ul class="file-list">
                  {plan.files.map((file) => (
                    <li key={file.path}>
                      <code>{file.path}</code>
                      <span class="number">{formatBytes(file.size, locale)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </details>

          {(optional.length > 0 || fixed.length > 0) && (
            <fieldset class="excluded">
              <legend>{t('package.excluded')}</legend>
              {optional.length > 0 && <p class="secondary">{t('package.optionalHint')}</p>}
              <ul class="excluded-list">
                {optional.map((entry) => (
                  <li key={entry.path}>
                    <label class="check-option">
                      <input
                        type="checkbox"
                        disabled={building}
                        checked={include.includes(entry.path)}
                        onChange={(event) => toggle(entry.path, event.currentTarget.checked)}
                      />
                      <span>
                        <code>{entry.path}</code>{' '}
                        <span class="secondary">({lib(`exclusion.${entry.reason}`)})</span>
                      </span>
                    </label>
                  </li>
                ))}
                {fixed.map((entry) => (
                  <li key={entry.path} class="fixed-exclusion">
                    <code>{entry.path}</code>{' '}
                    <span class="secondary">
                      ({lib(`exclusion.${entry.reason}`)}, {t('package.always')})
                    </span>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}

          {plan.warnings.length > 0 && (
            <>
              <h3>{t('package.warnings')}</h3>
              <ul class="warnings">
                {plan.warnings.map((warning, index) => (
                  <li key={index}>
                    <Icon name="warning" />
                    <span>{msg(warning)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <div class="actions">
            <button
              type="button"
              class="button primary"
              disabled={building}
              onClick={() => void saveZip()}
            >
              <Icon name="download" />
              {t('package.download')}
            </button>
            <button
              type="button"
              class="button"
              disabled={building}
              onClick={() => void saveManifest()}
            >
              <Icon name="download" />
              {t('package.manifest')}
            </button>
          </div>
          <p class="status-line" role="status">
            {building ? t('package.building') : ''}
          </p>
          {buildFailed && (
            <p class="alert" role="alert">
              <Icon name="warning" />
              <span>{t('package.buildFailed')}</span>
            </p>
          )}
          {built && (
            <div class="hash">
              <p class="hash-label">{t('package.hash')}</p>
              <code class="hash-value" ref={hash}>
                {built.sha256}
              </code>
              <p class="secondary">{t('package.hashNote')}</p>
              <CopyButton
                text={built.sha256}
                label={t('package.copyHash')}
                done={t('package.copied')}
                source={hash}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
