import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FINDING_RULES } from '../src/findings/rules.js';
import { formatBytes, formatMessage } from '../src/i18n/format.js';
import { en } from '../src/i18n/en.js';
import { translate, type MessageKey } from '../src/i18n/messages.js';
import { sr } from '../src/i18n/sr.js';
import { localizeReport } from '../src/report/localize.js';
import type { Params } from '../src/report/types.js';
import { VERSION } from '../src/version.js';
import { analyzeFixture } from './helpers/fixtures.js';

type Arguments = Map<string, { type: string; branches: Set<string> }>;

function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return i;
  }
  throw new Error(`Unbalanced braces: ${text}`);
}

/** The arguments a message uses, read the same way the formatter reads them. */
function argumentsOf(template: string, found: Arguments = new Map()): Arguments {
  for (let i = 0; i < template.length; i++) {
    if (template[i] !== '{') continue;
    const end = closing(template, i);
    const body = template.slice(i + 1, end);
    const first = body.indexOf(',');
    const name = (first === -1 ? body : body.slice(0, first)).trim();
    const rest = first === -1 ? '' : body.slice(first + 1);
    const second = rest.indexOf(',');
    const type = first === -1 ? 'simple' : (second === -1 ? rest : rest.slice(0, second)).trim();
    const entry = found.get(name) ?? { type, branches: new Set<string>() };
    found.set(name, entry);
    if (type === 'plural' || type === 'select') {
      const branches = rest.slice(second + 1);
      for (let j = 0; j < branches.length; j++) {
        if (branches[j] !== '{') continue;
        const close = closing(branches, j);
        entry.branches.add(branches.slice(0, j).trim().split(/\s+/).pop() ?? '');
        argumentsOf(branches.slice(j + 1, close), found);
        j = close;
      }
    }
    i = end;
  }
  return found;
}

function sampleParams(args: Arguments): Params {
  const params: Record<string, string | number> = {};
  for (const [name, { type }] of args)
    params[name] = type === 'plural' || type === 'size' ? 3 : type === 'select' ? 'other' : 'x';
  return params;
}

const keys = Object.keys(en) as MessageKey[];

describe('message catalogs', () => {
  it('have the same keys in English and Serbian', () => {
    expect(Object.keys(sr).sort()).toEqual([...keys].sort());
  });

  it('use the same arguments in both languages', () => {
    const mismatched: string[] = [];
    for (const key of keys) {
      const a = argumentsOf(en[key]);
      const b = argumentsOf(sr[key]);
      const names = (args: Arguments) => [...args].map(([n, v]) => `${n}:${v.type}`).sort();
      if (JSON.stringify(names(a)) !== JSON.stringify(names(b))) mismatched.push(key);
    }
    expect(mismatched).toEqual([]);
  });

  it('give Serbian plurals a "few" form wherever they have a "one" form', () => {
    const missing = keys.filter((key) =>
      [...argumentsOf(sr[key]).values()].some(
        (arg) => arg.type === 'plural' && arg.branches.has('one') && !arg.branches.has('few'),
      ),
    );
    expect(missing).toEqual([]);
  });

  it('format every message without leftover placeholders', () => {
    for (const locale of ['en', 'sr'] as const) {
      for (const key of keys) {
        const text = translate(locale, key, sampleParams(argumentsOf(en[key])));
        expect(text, `${locale}:${key}`).not.toMatch(/\{[\w-]+\}/);
        expect(text.trim(), `${locale}:${key}`).not.toBe('');
      }
    }
  });

  it('write Serbian in the Latin script and the ekavian standard', () => {
    const text = Object.values(sr).join('\n');
    expect(text).not.toMatch(/[Ѐ-ӿ]/);
    expect(text).not.toMatch(
      /\b(prije|poslije|vrijeme|mjesto|uvijek|gdje|cijen\w*|svijet\w*|rješ\w*|riješ\w*|bilješ\w*|primjer\w*|mjesec\w*|vrijednost\w*)\b/i,
    );
  });

  it('have a title, detail and fix for every finding rule', () => {
    for (const id of Object.keys(FINDING_RULES)) {
      for (const part of ['title', 'detail', 'fix'])
        expect(keys).toContain(`finding.${id}.${part}`);
    }
  });

  it('choose Serbian plural forms correctly', () => {
    const template = '{n, plural, one {# fajl} few {# fajla} other {# fajlova}}';
    expect([1, 2, 5, 11, 21, 22, 25].map((n) => formatMessage(template, { n }, 'sr'))).toEqual([
      '1 fajl',
      '2 fajla',
      '5 fajlova',
      '11 fajlova',
      '21 fajl',
      '22 fajla',
      '25 fajlova',
    ]);
  });

  it('mentions the total of large files from two files on, also for 21 in Serbian', () => {
    const detail = (locale: 'en' | 'sr', count: number) =>
      translate(locale, 'finding.deploy.large-file.detail', { path: 'a.mp4', size: 120, count });
    expect(detail('en', 1)).not.toContain('(');
    expect(detail('sr', 1)).not.toContain('(');
    expect(detail('sr', 21)).toContain('(ukupno 21 ');
    expect(detail('en', 21)).toContain('(21 large files in total)');
  });

  it('keeps # in argument values inside plural branches', () => {
    expect(
      formatMessage('{n, plural, other {# files in {path}}}', { n: 3, path: 'docs/#notes' }, 'en'),
    ).toBe('3 files in docs/#notes');
  });

  it('formats sizes for each language', () => {
    expect(formatBytes(1536, 'en')).toBe('1.5 KB');
    expect(formatBytes(1536, 'sr')).toBe('1,5 KB');
    expect(formatBytes(0, 'en')).toBe('0 B');
  });
});

describe('report localization', () => {
  it('re-renders every explanation without analysing again', async () => {
    const english = await analyzeFixture('laravel');
    const serbian = localizeReport(structuredClone(english), 'sr');
    expect(serbian.locale).toBe('sr');
    expect(serbian.findings[0]?.title).not.toBe(english.findings[0]?.title);
    expect(serbian.apps[0]?.server.reasons[0]?.message).not.toBe(
      english.apps[0]?.server.reasons[0]?.message,
    );
    const back = localizeReport(structuredClone(serbian), 'en');
    expect(JSON.stringify(back)).toBe(JSON.stringify(english));
  });
});

describe('version', () => {
  it('matches package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    expect(VERSION).toBe(pkg.version);
  });
});

describe('Serbian plural forms', () => {
  it('keeps the count of PHP extensions for 21, 31 and so on', () => {
    expect(translate('sr', 'compat.extensions.met', { count: 1 })).toBe(
      'Potrebna PHP ekstenzija je dostupna.',
    );
    expect(translate('sr', 'compat.extensions.met', { count: 21 })).toBe(
      'Sve potrebne PHP ekstenzije (21) su dostupne.',
    );
  });
});
