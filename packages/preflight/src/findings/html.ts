/**
 * Tag-level reading of HTML and CSS for reference and metadata checks. This is not a parser:
 * it reads start tags and attributes, which is enough for built pages and hand-written sites and
 * never executes or follows anything.
 */
export interface PageFacts {
  title: boolean;
  description: boolean;
  lang: boolean;
  viewport: boolean;
  noindex: boolean;
  hasBase: boolean;
  /** Local asset references with the attribute they came from. */
  assets: { value: string; line: number }[];
  insecure: { value: string; line: number }[];
}

const TAG = /<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g;
const ATTRIBUTE = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
const ASSET_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  script: ['src'],
  img: ['src', 'srcset'],
  source: ['src', 'srcset'],
  video: ['src', 'poster'],
  audio: ['src'],
  track: ['src'],
  link: ['href'],
};
const LINK_ASSET_REL =
  /\b(stylesheet|icon|apple-touch-icon|manifest|preload|modulepreload|mask-icon)\b/i;

function attributes(raw: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const match of raw.matchAll(ATTRIBUTE)) {
    if (!match[1]) continue;
    result.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? '');
  }
  return result;
}

function lineAt(index: number, lineStarts: number[]): number {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((lineStarts[mid] ?? 0) <= index) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}

function lineStartsOf(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

function splitSrcset(value: string): string[] {
  return value
    .split(',')
    .map((candidate) => candidate.trim().split(/\s+/)[0] ?? '')
    .filter((url) => url !== '');
}

export function readPage(html: string): PageFacts {
  const lines = lineStartsOf(html);
  const facts: PageFacts = {
    title: /<title[^>]*>\s*[^<\s][^<]*<\/title>/i.test(html),
    description: false,
    lang: false,
    viewport: false,
    noindex: false,
    hasBase: false,
    assets: [],
    insecure: [],
  };
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, (comment) => ' '.repeat(comment.length));
  for (const match of withoutComments.matchAll(TAG)) {
    const tag = (match[1] ?? '').toLowerCase();
    const attrs = attributes(match[2] ?? '');
    const line = lineAt(match.index, lines);
    if (tag === 'html' && (attrs.get('lang') ?? '').trim() !== '') facts.lang = true;
    if (tag === 'base' && attrs.has('href')) facts.hasBase = true;
    if (tag === 'meta') {
      const name = (attrs.get('name') ?? '').toLowerCase();
      const content = attrs.get('content') ?? '';
      if (name === 'description' && content.trim() !== '') facts.description = true;
      if (name === 'viewport') facts.viewport = true;
      if (name === 'robots' && /noindex/i.test(content)) facts.noindex = true;
    }
    const names = ASSET_ATTRIBUTES[tag];
    if (!names) continue;
    if (tag === 'link' && !LINK_ASSET_REL.test(attrs.get('rel') ?? '')) continue;
    for (const name of names) {
      const value = attrs.get(name);
      if (value === undefined) continue;
      for (const url of name === 'srcset' ? splitSrcset(value) : [value.trim()]) {
        if (/^http:\/\//i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/i.test(url))
          facts.insecure.push({ value: url, line });
        if (isLocalReference(url)) facts.assets.push({ value: url, line });
      }
    }
  }
  return facts;
}

/** `url()` and `@import` references in a stylesheet. */
export function readStylesheet(css: string): { value: string; line: number }[] {
  const lines = lineStartsOf(css);
  const references: { value: string; line: number }[] = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => ' '.repeat(comment.length));
  for (const match of clean.matchAll(
    /url\(\s*(['"]?)([^'")]+)\1\s*\)|@import\s+(['"])([^'"]+)\3/g,
  )) {
    const value = (match[2] ?? match[4] ?? '').trim();
    if (isLocalReference(value)) references.push({ value, line: lineAt(match.index, lines) });
  }
  return references;
}

export function isLocalReference(value: string): boolean {
  if (value === '' || value.startsWith('#')) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//')) return false;
  // Template placeholders mean the page is not final output.
  if (/\{\{|\{%|<\?|\$\{|%[A-Z_]+%/.test(value)) return false;
  return true;
}

/** Strips the query and fragment and decodes percent-escapes. */
export function referencePath(value: string): string {
  const path = value.split(/[?#]/)[0] ?? '';
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}
