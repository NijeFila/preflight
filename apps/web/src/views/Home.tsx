import { useRef } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { useI18n } from '../i18n';
import { href } from '../lib/router';
import { useView } from '../lib/view';

export function Home() {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  useView('Preflight', heading);

  return (
    <div class="page home">
      <h1 ref={heading} tabIndex={-1}>
        Preflight
      </h1>
      <p class="lead">{t('home.lead')}</p>

      <div class="starts">
        <section class="start" aria-labelledby="start-advisor">
          <h2 id="start-advisor">{t('home.advisor.title')}</h2>
          <p>{t('home.advisor.text')}</p>
          <ul class="checklist">
            <li>
              <Icon name="check" />
              {t('home.advisor.get1')}
            </li>
            <li>
              <Icon name="check" />
              {t('home.advisor.get2')}
            </li>
            <li>
              <Icon name="check" />
              {t('home.advisor.get3')}
            </li>
          </ul>
          <a class="button primary" href={href('advisor')}>
            {t('home.advisor.action')}
          </a>
        </section>

        <section class="start" aria-labelledby="start-analyze">
          <h2 id="start-analyze">{t('home.analyze.title')}</h2>
          <p>{t('home.analyze.text')}</p>
          <ul class="checklist">
            <li>
              <Icon name="check" />
              {t('home.analyze.get1')}
            </li>
            <li>
              <Icon name="check" />
              {t('home.analyze.get2')}
            </li>
            <li>
              <Icon name="check" />
              {t('home.analyze.get3')}
            </li>
          </ul>
          <a class="button primary" href={href('analyze')}>
            {t('home.analyze.action')}
          </a>
        </section>
      </div>

      <p class="privacy-note">{t('home.privacy')}</p>
    </div>
  );
}
