import type { Evidence, Explanation, Locale, Params } from '../report/types.js';
import { en } from './en.js';
import { formatMessage } from './format.js';
import { sr } from './sr.js';

export type MessageKey = keyof typeof en;
export type Catalog = Readonly<Record<MessageKey, string>>;

export const LOCALES: readonly Locale[] = ['en', 'sr'];

const catalogs: Readonly<Record<Locale, Catalog>> = { en, sr };

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'sr';
}

export function hasMessage(key: string): key is MessageKey {
  return Object.hasOwn(en, key);
}

export function translate(locale: Locale, key: MessageKey, params: Params = {}): string {
  const catalog = catalogs[locale];
  const resolve = (ref: string): string | undefined =>
    hasMessage(ref) ? formatMessage(catalog[ref], {}, locale) : undefined;
  return formatMessage(catalog[key], params, locale, resolve);
}

/** Creates an explanation rendered in English; `localizeReport` re-renders it in other languages. */
export function explain(key: MessageKey, params: Params = {}, evidence?: Evidence[]): Explanation {
  const explanation: Explanation = { code: key, params, message: translate('en', key, params) };
  if (evidence && evidence.length > 0) explanation.evidence = evidence;
  return explanation;
}

export function relocalize(explanation: Explanation, locale: Locale): void {
  if (hasMessage(explanation.code))
    explanation.message = translate(locale, explanation.code, explanation.params);
}

/** The message of an explanation in another language, without changing the explanation. */
export function messageIn(explanation: Explanation, locale: Locale): string {
  return hasMessage(explanation.code)
    ? translate(locale, explanation.code, explanation.params)
    : explanation.message;
}
