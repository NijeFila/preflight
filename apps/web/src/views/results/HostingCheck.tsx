import {
  validateProfile,
  type CompatibilityResult,
  type HostingProfile,
  type ProfileIssue,
} from '@nijefila/preflight';
import { useRef, useState } from 'preact/hooks';
import { Icon } from '../../components/Icon';
import { Mark } from '../../components/Mark';
import { useI18n } from '../../i18n';
import { checkTone, verdictTone } from '../../lib/status';

export function HostingCheck({
  compatibility,
  onLoaded,
}: {
  compatibility: CompatibilityResult;
  onLoaded: (profile: HostingProfile) => void;
}) {
  const { t, lib, msg } = useI18n();
  return (
    <section class="block" aria-labelledby="hosting-heading">
      <h2 id="hosting-heading">{t('hosting.title')}</h2>
      <p>{t('hosting.intro')}</p>
      <div class={`verdict-panel tone-${verdictTone(compatibility.verdict)}`}>
        <Mark tone={verdictTone(compatibility.verdict)} class="verdict-word">
          {lib(`verdict.${compatibility.verdict}`)}
        </Mark>
        <p>{msg(compatibility.summary)}</p>
      </div>
      {compatibility.checks.length === 0 ? (
        <p class="empty">{t('hosting.noChecks')}</p>
      ) : (
        <ul class="checks">
          {compatibility.checks.map((check) => (
            <li key={check.requirement} class="check">
              <Mark tone={checkTone(check.status)} class="check-status">
                {lib(`status.${check.status}`)}
              </Mark>
              <div class="check-body">
                <p>{msg(check.reason)}</p>
                {check.changes.length > 0 && (
                  <>
                    <p class="changes-label">{t('hosting.changes')}</p>
                    <ul class="text-list compact">
                      {check.changes.map((change, index) => (
                        <li key={index}>{msg(change)}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ProfileLoader onLoaded={onLoaded} />
    </section>
  );
}

function ProfileLoader({ onLoaded }: { onLoaded: (profile: HostingProfile) => void }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [issues, setIssues] = useState<ProfileIssue[] | null>(null);
  const [notJson, setNotJson] = useState(false);
  const [loaded, setLoaded] = useState('');

  const load = async (file: File): Promise<void> => {
    setIssues(null);
    setNotJson(false);
    setLoaded('');
    let value: unknown;
    try {
      value = JSON.parse(await file.text());
    } catch {
      setNotJson(true);
      return;
    }
    const result = validateProfile(value);
    if (!result.ok) {
      setIssues(result.issues);
      return;
    }
    onLoaded(result.profile);
    setLoaded(t('profile.loaded', { name: result.profile.name }));
  };

  return (
    <div class="profile-loader">
      <h3>{t('profile.title')}</h3>
      <p>{t('profile.text')}</p>
      <button type="button" class="button" onClick={() => input.current?.click()}>
        <Icon name="upload" />
        {t('profile.load')}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept=".json,application/json"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void load(file);
        }}
      />
      <p class="status-line" role="status">
        {loaded}
      </p>
      {notJson && (
        <div class="alert" role="alert">
          <Icon name="warning" />
          <p>{t('profile.notJson')}</p>
        </div>
      )}
      {issues && (
        <div class="alert" role="alert">
          <Icon name="warning" />
          <div>
            <p>{t('profile.invalid')}</p>
            <ul class="issues">
              {issues.map((issue, index) => (
                <li key={index}>
                  <code>{issue.path}</code> {issue.message}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
