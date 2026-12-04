import type { AppReport, CompatibilityResult, Finding, HostingProfile } from '@nijefila/preflight';
import { useId } from 'preact/hooks';
import { Icon } from '../../components/Icon';
import { useI18n } from '../../i18n';
import { TONE_ICON, verdictTone } from '../../lib/status';
import { categoryName, stripCells } from '../../lib/strip';

export interface ProfileOption {
  key: string;
  profile: HostingProfile;
  suggested: boolean;
}

interface Props {
  app: AppReport;
  compatibility: CompatibilityResult;
  findings: readonly Finding[];
  options: readonly ProfileOption[];
  selected: string;
  onSelect: (key: string) => void;
}

/** The checklist band at the top of the results: one cell per area, like an annunciator panel. */
export function VerdictStrip({ app, compatibility, findings, options, selected, onSelect }: Props) {
  const i18n = useI18n();
  const { t, lib } = i18n;
  const profileField = useId();
  const cells = stripCells(app, compatibility, findings, i18n);
  const tone = verdictTone(compatibility.verdict);
  const label = (option: ProfileOption): string => {
    if (option.key.startsWith('custom:')) return t('profile.custom', { name: option.profile.name });
    const name = categoryName(i18n, option.profile.category ?? option.profile.id);
    return option.suggested ? t('strip.suggested', { name }) : name;
  };

  return (
    <section class="strip" aria-labelledby="strip-heading">
      <div class="strip-head">
        <h2 id="strip-heading">{t('strip.title')}</h2>
        <div class="strip-profile">
          <label class="field-label" for={profileField}>
            {t('strip.profile')}
          </label>
          <select
            id={profileField}
            value={selected}
            onChange={(event) => onSelect(event.currentTarget.value)}
          >
            {options.map((option) => (
              <option key={option.key} value={option.key}>
                {label(option)}
              </option>
            ))}
          </select>
        </div>
        <p class={`strip-verdict tone-${tone}`}>
          <Icon name={TONE_ICON[tone]} />
          <span>{lib(`verdict.${compatibility.verdict}`)}</span>
        </p>
      </div>
      <ul class="strip-cells">
        {cells.map((cell) => (
          <li key={cell.id} class={`cell tone-${cell.tone}`}>
            <span class="cell-label">
              {t(`strip.${cell.id}`)}
              <span class="visually-hidden">:</span>
            </span>
            <span class="cell-status">
              <Icon name={TONE_ICON[cell.tone]} />
              <span>{cell.word}</span>
            </span>
            <span class="cell-detail">{cell.detail}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
