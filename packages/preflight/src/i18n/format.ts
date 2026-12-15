import type { Locale, Params } from '../report/types.js';

/** Looks up another message by key, for `{value, ref, prefix}` arguments. */
export type Resolve = (key: string) => string | undefined;

/**
 * A small subset of ICU MessageFormat: `{name}`, `{n, plural, one {...} few {...} other {...}}`
 * with `#` for the number, and `{key, select, a {...} other {...}}`. Serbian needs three plural
 * forms, which `Intl.PluralRules` supplies. Two additions: `{bytes, size}` formats a byte count,
 * and `{id, ref, prefix}` inserts the message `prefix.id`, so a category or provider name is
 * translated once and reused.
 */
export function formatMessage(
  template: string,
  params: Params,
  locale: Locale,
  resolve?: Resolve,
): string {
  let output = '';
  let i = 0;
  while (i < template.length) {
    const char = template.charAt(i);
    if (char !== '{') {
      output += char;
      i++;
      continue;
    }
    const end = matchingBrace(template, i);
    output += formatArgument(template.slice(i + 1, end), params, locale, resolve);
    i = end + 1;
  }
  return output;
}

function matchingBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error(`Unbalanced braces in message: ${text}`);
}

const pluralRules = new Map<Locale, Intl.PluralRules>();

function formatArgument(body: string, params: Params, locale: Locale, resolve?: Resolve): string {
  const firstComma = body.indexOf(',');
  if (firstComma === -1) {
    const value = params[body.trim()];
    return value === undefined ? `{${body}}` : String(value);
  }
  const name = body.slice(0, firstComma).trim();
  const rest = body.slice(firstComma + 1);
  const secondComma = rest.indexOf(',');
  const type = (secondComma === -1 ? rest : rest.slice(0, secondComma)).trim();
  const value = params[name];
  if (type === 'size') return formatBytes(Number(value), locale);
  if (type === 'ref') {
    const prefix = rest.slice(secondComma + 1).trim();
    return resolve?.(`${prefix}.${String(value)}`) ?? String(value);
  }
  const branches = parseBranches(rest.slice(secondComma + 1));

  if (type === 'plural') {
    const count = typeof value === 'number' ? value : Number(value);
    let rules = pluralRules.get(locale);
    if (!rules) {
      rules = new Intl.PluralRules(locale);
      pluralRules.set(locale, rules);
    }
    const branch =
      branches.get(`=${count}`) ?? branches.get(rules.select(count)) ?? branches.get('other') ?? '';
    return formatMessage(countSigns(branch, count), params, locale, resolve);
  }
  if (type === 'select') {
    const branch = branches.get(String(value)) ?? branches.get('other') ?? '';
    return formatMessage(branch, params, locale, resolve);
  }
  throw new Error(`Unsupported message argument type "${type}"`);
}

/**
 * Replaces `#` with the count in a plural branch, but not inside nested arguments: their values
 * come from the project and may contain `#`, and nested plurals have their own count.
 */
function countSigns(branch: string, count: number): string {
  let depth = 0;
  let output = '';
  for (const char of branch) {
    if (char === '{') depth++;
    else if (char === '}') depth--;
    output += char === '#' && depth === 0 ? String(count) : char;
  }
  return output;
}

function parseBranches(text: string): Map<string, string> {
  const branches = new Map<string, string>();
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i] ?? '')) i++;
    const keyStart = i;
    while (i < text.length && text[i] !== '{' && !/\s/.test(text[i] ?? '')) i++;
    const key = text.slice(keyStart, i);
    while (i < text.length && text[i] !== '{') i++;
    if (i >= text.length) break;
    const end = matchingBrace(text, i);
    branches.set(key, text.slice(i + 1, end));
    i = end + 1;
  }
  return branches;
}

const UNITS = ['B', 'KB', 'MB', 'GB'];

export function formatBytes(bytes: number, locale: Locale): string {
  if (!Number.isFinite(bytes)) return '?';
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)} ${UNITS[unit] ?? 'B'}`;
}

/** Names and types of the arguments a message uses, including those nested in plural branches. */
export function messageArguments(
  template: string,
  found = new Map<string, string>(),
): Map<string, string> {
  for (let i = 0; i < template.length; i++) {
    if (template[i] !== '{') continue;
    const end = matchingBrace(template, i);
    const body = template.slice(i + 1, end);
    const first = body.indexOf(',');
    if (first === -1) {
      found.set(body.trim(), 'simple');
    } else {
      const rest = body.slice(first + 1);
      const second = rest.indexOf(',');
      const type = (second === -1 ? rest : rest.slice(0, second)).trim();
      found.set(body.slice(0, first).trim(), type);
      if (type === 'plural' || type === 'select') {
        for (const branch of parseBranches(rest.slice(second + 1)).values())
          messageArguments(branch, found);
      }
    }
    i = end;
  }
  return found;
}
