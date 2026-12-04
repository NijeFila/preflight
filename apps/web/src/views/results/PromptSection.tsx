import {
  generatePrompt,
  promptTemplates,
  type HostingProfile,
  type Locale,
  type PromptTemplateId,
  type Report,
} from '@nijefila/preflight';
import { useId, useMemo, useRef, useState } from 'preact/hooks';
import { CopyButton } from '../../components/CopyButton';
import { Icon } from '../../components/Icon';
import { useI18n } from '../../i18n';
import { download } from '../../lib/files';
import { localizeProfile } from '../../lib/strip';

interface Props {
  /** The English report as analysed; prompts are rendered from it in the chosen language. */
  report: Report;
  app: string;
  profile: HostingProfile;
  stem: string;
}

export function PromptSection({ report, app, profile, stem }: Props) {
  const { t, lib, locale } = useI18n();
  const [chosen, setChosen] = useState<PromptTemplateId | null>(null);
  // null follows the interface language until the person picks one.
  const [promptLocale, setPromptLocale] = useState<Locale | null>(null);
  const language = promptLocale ?? locale;
  const preview = useRef<HTMLElement>(null);
  const languageField = useId();

  const templates = useMemo(
    () =>
      promptTemplates(report, { app, locale, profile }).sort(
        (a, b) => Number(b.available) - Number(a.available),
      ),
    [report, app, locale, profile],
  );
  const available = templates.filter((template) => template.available);
  const template = available.find((item) => item.id === chosen)?.id ?? available[0]?.id ?? null;
  const prompt = useMemo(
    () =>
      template
        ? generatePrompt(report, {
            template,
            app,
            locale: language,
            profile: localizeProfile(profile, language),
          })
        : null,
    [report, template, app, language, profile],
  );

  return (
    <section class="block" aria-labelledby="prompt-heading">
      <h2 id="prompt-heading">{t('prompt.title')}</h2>
      <p>{t('prompt.intro')}</p>
      <div class="prompt-layout">
        <fieldset class="templates">
          <legend>{t('prompt.choose')}</legend>
          {templates.map((item) => (
            <label
              key={item.id}
              class={`option${item.id === template ? ' selected' : ''}${item.available ? '' : ' disabled'}`}
            >
              <input
                type="radio"
                name="prompt-template"
                value={item.id}
                checked={item.id === template}
                disabled={!item.available}
                onChange={() => setChosen(item.id)}
              />
              <span class="option-text">
                <span class="option-title">{lib(`prompt.title.${item.id}`)}</span>
                <span class="option-hint">{item.reason}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <div class="prompt-output">
          {prompt ? (
            <>
              <div class="field">
                <label class="field-label" for={languageField}>
                  {t('prompt.language')}
                </label>
                <select
                  id={languageField}
                  value={language}
                  onChange={(event) =>
                    setPromptLocale(event.currentTarget.value === 'sr' ? 'sr' : 'en')
                  }
                >
                  <option value="en" lang="en">
                    English
                  </option>
                  <option value="sr" lang="sr">
                    Srpski
                  </option>
                </select>
              </div>
              <pre
                class="code-block"
                role="region"
                aria-label={t('prompt.preview')}
                tabIndex={0}
                lang={language}
              >
                <code ref={preview}>{prompt.text}</code>
              </pre>
              <div class="actions">
                <CopyButton
                  text={prompt.text}
                  label={t('prompt.copy')}
                  done={t('prompt.copied')}
                  source={preview}
                />
                <button
                  type="button"
                  class="button"
                  onClick={() =>
                    download(prompt.text, `${stem}-${prompt.template}.md`, 'text/markdown')
                  }
                >
                  <Icon name="download" />
                  {t('prompt.download')}
                </button>
              </div>
            </>
          ) : (
            <p class="empty">{t('prompt.none')}</p>
          )}
        </div>
      </div>
    </section>
  );
}
