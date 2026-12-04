import { VERSION, type Locale } from '@nijefila/preflight';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createI18n, I18nContext, initialLocale, rememberLocale, useI18n } from './i18n';
import { href, useRoute, type Route } from './lib/router';
import { Advisor } from './views/Advisor';
import { Analyze } from './views/Analyze';
import { Home } from './views/Home';

const REPOSITORY = 'https://github.com/NijeFila/preflight';

export function App() {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const route = useRoute();
  const i18n = useMemo(() => createI18n(locale), [locale]);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const changeLocale = (next: Locale): void => {
    rememberLocale(next);
    setLocale(next);
  };

  return (
    <I18nContext.Provider value={i18n}>
      <a
        class="skip-link"
        href="#main"
        onClick={(event) => {
          // A plain fragment link would change the hash and with it the route.
          event.preventDefault();
          main.current?.focus();
        }}
      >
        {i18n.t('skip')}
      </a>
      <Header route={route} onLocale={changeLocale} />
      <main id="main" ref={main} tabIndex={-1}>
        {route === 'advisor' ? <Advisor /> : route === 'analyze' ? <Analyze /> : <Home />}
      </main>
      <Footer />
    </I18nContext.Provider>
  );
}

function Header({ route, onLocale }: { route: Route; onLocale: (locale: Locale) => void }) {
  const { t, locale } = useI18n();
  const link = (target: Route, label: string) => (
    <li>
      <a href={href(target)} aria-current={route === target ? 'page' : undefined}>
        {label}
      </a>
    </li>
  );
  return (
    <header class="site-header">
      <div class="header-inner">
        <a class="wordmark" href={href('home')}>
          <svg class="wordmark-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <rect x="2" y="2" width="20" height="20" rx="4" />
            <path d="M7 12.5l3.5 3.5L17 8.5" />
          </svg>
          Preflight
        </a>
        <nav aria-label={t('nav.label')}>
          <ul>
            {link('advisor', t('nav.advisor'))}
            {link('analyze', t('nav.analyze'))}
          </ul>
        </nav>
        <div class="language" role="group" aria-label={t('language.label')}>
          {(['en', 'sr'] as const).map((option) => (
            <button
              key={option}
              type="button"
              lang={option}
              aria-pressed={locale === option}
              title={option === 'en' ? 'English' : 'Srpski'}
              onClick={() => onLocale(option)}
            >
              {option.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}

function Footer() {
  const { t } = useI18n();
  return (
    <footer class="site-footer">
      <div class="footer-inner">
        <p class="footer-privacy">{t('footer.privacy')}</p>
        <ul class="footer-meta">
          <li>Preflight {VERSION}</li>
          <li>
            <a href={REPOSITORY}>{t('footer.source')}</a>
          </li>
          <li>{t('footer.license')}</li>
        </ul>
      </div>
    </footer>
  );
}
