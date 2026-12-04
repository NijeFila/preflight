import {
  BUILTIN_PROFILES,
  CATEGORY_ORDER,
  evaluateCompatibility,
  formatBytes,
  isDeployable,
  localizeReport,
  renderHtml,
  type HostingProfile,
  type Report,
} from '@nijefila/preflight';
import { useId, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../../components/Icon';
import { useI18n } from '../../i18n';
import { download, fileStem } from '../../lib/files';
import { localizeProfile } from '../../lib/strip';
import { useView } from '../../lib/view';
import { Details } from './Details';
import { Findings } from './Findings';
import { HostingCheck } from './HostingCheck';
import { PackageSection } from './PackageSection';
import { PromptSection } from './PromptSection';
import { Summary } from './Summary';
import { VerdictStrip, type ProfileOption } from './VerdictStrip';

export function Results({ report, onAnother }: { report: Report; onAnother: () => void }) {
  const i18n = useI18n();
  const { t, lib, msg, locale } = i18n;
  const heading = useRef<HTMLHeadingElement>(null);
  const appField = useId();
  useView(t('title.results', { name: report.source.name }), heading);

  // The report from the worker stays in English; every view is re-rendered from it.
  const view = useMemo(() => localizeReport(structuredClone(report), locale), [report, locale]);
  const [appRoot, setAppRoot] = useState(
    () => (report.apps.find(isDeployable) ?? report.apps[0])?.root ?? null,
  );
  const [customProfiles, setCustomProfiles] = useState<HostingProfile[]>([]);
  const [profileKey, setProfileKey] = useState<string | null>(null);

  const app = view.apps.find((candidate) => candidate.root === appRoot);
  const recommendation =
    view.recommendations.find((candidate) => candidate.app === appRoot) ?? null;
  const findings = view.findings.filter(
    (finding) => app === undefined || finding.app === app.root || finding.app === null,
  );

  const options: ProfileOption[] = [
    ...CATEGORY_ORDER.map((category) => ({
      key: `builtin:${category}`,
      profile: BUILTIN_PROFILES[category],
      suggested: category === recommendation?.category,
    })),
    ...customProfiles.map((profile, index) => ({
      key: `custom:${index}`,
      profile,
      suggested: false,
    })),
  ];
  // Until the person picks one, the check uses the suggested category.
  const selectedKey = profileKey ?? `builtin:${recommendation?.category ?? 'static'}`;
  const selected = options.find((option) => option.key === selectedKey) ?? options[0];
  const profile = selected?.profile ?? BUILTIN_PROFILES.static;

  const compatibility = useMemo(
    () =>
      app && isDeployable(app)
        ? (evaluateCompatibility({ apps: [app] }, localizeProfile(profile, locale))[0] ?? null)
        : null,
    [app, profile, locale],
  );

  const exportReport = (): Report =>
    localizeReport(
      structuredClone({ ...report, compatibility: compatibility ? [compatibility] : [] }),
      locale,
    );

  const stem = fileStem(report.source.name);

  return (
    <div class="page results">
      <div class="results-head">
        <p class="analysis-status" role="status">
          <Icon name={view.inventory.complete ? 'check' : 'warning'} />
          {t(view.inventory.complete ? 'results.complete' : 'results.limited')}
        </p>
        <h1 ref={heading} tabIndex={-1}>
          {t('results.title', { name: report.source.name })}
        </h1>
        <p class="meta">
          {lib('report.summary', {
            files: i18n.num(view.inventory.files),
            size: formatBytes(view.inventory.bytes, locale),
            apps: view.summary.deployableApps,
          })}
        </p>
        {view.apps.length > 1 && (
          <div class="field">
            <label class="field-label" for={appField}>
              {t('results.app')}
            </label>
            <select
              id={appField}
              value={appRoot ?? ''}
              onChange={(event) => {
                setAppRoot(event.currentTarget.value);
                setProfileKey(null);
              }}
            >
              {view.apps.map((candidate) => (
                <option key={candidate.root} value={candidate.root}>
                  {t('results.appOption', {
                    name: candidate.name ?? (candidate.root || t('results.rootApp')),
                    folder: candidate.root || t('results.rootApp'),
                    role: lib(`role.${candidate.role}`),
                  })}
                </option>
              ))}
            </select>
          </div>
        )}
        {app && (
          <p class="lead answer-line">
            {recommendation ? msg(recommendation.explanation) : t('results.notDeployable')}
          </p>
        )}
        {!app && <p class="lead">{t('results.noApps')}</p>}
      </div>

      {app && compatibility && (
        <VerdictStrip
          app={app}
          compatibility={compatibility}
          findings={findings}
          options={options}
          selected={selectedKey}
          onSelect={setProfileKey}
        />
      )}

      {app && <Summary app={app} recommendation={recommendation} />}
      <Findings findings={findings} />
      {app && compatibility && (
        <HostingCheck
          compatibility={compatibility}
          onLoaded={(loaded) => {
            setCustomProfiles((current) => [...current, loaded]);
            setProfileKey(`custom:${customProfiles.length}`);
          }}
        />
      )}
      <Details app={app} report={view} />
      {app && isDeployable(app) && <PackageSection key={app.root} app={app} stem={stem} />}
      {app && <PromptSection report={report} app={app.root} profile={profile} stem={stem} />}

      <section class="block" aria-labelledby="export-heading">
        <h2 id="export-heading">{t('export.title')}</h2>
        <p>{t('export.text')}</p>
        <div class="actions">
          <button
            type="button"
            class="button"
            onClick={() =>
              download(
                JSON.stringify(exportReport(), null, 2),
                `preflight-${stem}.json`,
                'application/json',
              )
            }
          >
            <Icon name="download" />
            {t('export.json')}
          </button>
          <button
            type="button"
            class="button"
            onClick={() =>
              download(renderHtml(exportReport()), `preflight-${stem}.html`, 'text/html')
            }
          >
            <Icon name="download" />
            {t('export.html')}
          </button>
        </div>
      </section>

      <div class="actions results-end">
        <button type="button" class="button primary" onClick={onAnother}>
          {t('results.another')}
        </button>
      </div>
    </div>
  );
}
