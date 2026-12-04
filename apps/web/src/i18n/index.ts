import {
  isLocale,
  messageIn,
  translate,
  type Explanation,
  type Locale,
  type MessageKey,
  type Params,
} from '@nijefila/preflight';
import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import { en } from './en';
import { sr } from './sr';

/** Keys of the app's own messages; engine messages use the library's `MessageKey`. */
export type UiKey = keyof typeof en;

const catalogs: Readonly<Record<Locale, Readonly<Record<UiKey, string>>>> = { en, sr };

function format(template: string, params: Params): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export interface I18n {
  locale: Locale;
  /** The app's own messages. */
  t: (key: UiKey, params?: Params) => string;
  /** Messages from the analysis engine's catalog (categories, statuses, severities…). */
  lib: (key: MessageKey, params?: Params) => string;
  /** An engine explanation in the current language. */
  msg: (explanation: Explanation) => string;
  num: (value: number) => string;
}

export function createI18n(locale: Locale): I18n {
  const numbers = new Intl.NumberFormat(locale);
  return {
    locale,
    t: (key, params = {}) => format(catalogs[locale][key], params),
    lib: (key, params = {}) => translate(locale, key, params),
    msg: (explanation) => messageIn(explanation, locale),
    num: (value) => numbers.format(value),
  };
}

export const I18nContext = createContext<I18n>(createI18n('en'));

export function useI18n(): I18n {
  return useContext(I18nContext);
}

const STORAGE_KEY = 'preflight.lang';

function storedLocale(): Locale | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

/** `?lang=` in the address, then the stored choice, then the browser language. */
export function initialLocale(): Locale {
  const requested = new URLSearchParams(location.search).get('lang');
  if (isLocale(requested)) return requested;
  const stored = storedLocale();
  if (stored) return stored;
  return /^(sr|hr|bs|sh)(-|$)/i.test(navigator.language) ? 'sr' : 'en';
}

/** Remembers the choice and keeps a `?lang=` parameter in the address in step with it. */
export function rememberLocale(locale: Locale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Storage can be unavailable (private mode, sandboxed frames); the choice then lasts for this visit.
  }
  const url = new URL(location.href);
  if (url.searchParams.has('lang')) {
    url.searchParams.set('lang', locale);
    history.replaceState(history.state, '', url);
  }
}
