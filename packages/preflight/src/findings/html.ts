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
  /** A `<meta http-equiv="refresh">` redirect, which makes the page a forwarding stub. */
  refresh: boolean;
  /** The content of `<meta name="generator">`, such as `Hugo 0.140.0`. */
  generator: string | null;
  /** Local asset references with the attribute they came from. */
  assets: { value: string; line: number }[];
  insecure: { value: string; line: number }[];
}

const TAG_OPEN = /<([a-zA-Z][a-zA-Z0-9-]*)/g;

/*
 * Pages are untrusted and can be up to the text limit in size, so they are scanned in one pass:
 * a pattern such as `<title[^>]*>` tries every position again when the closing character never
 * comes, which takes minutes on a few hundred kilobytes of `<a<a<a`.
 */

/** Opening tags with their attribute text, in document order, skipping text inside a tag. */
function* tagsOf(html: string): Generator<{ name: string; attributes: string; index: number }> {
  let close = -1;
  for (const match of html.matchAll(TAG_OPEN)) {
    if (match.index <= close) continue;
    const start = match.index + match[0].length;
    close = html.indexOf('>', start);
    if (close === -1) return;
    yield { name: match[1] ?? '', attributes: html.slice(start, close), index: match.index };
  }
}

/** The text with every `open … close` block replaced by spaces, so positions stay the same. */
export function blankBlocks(text: string, open: string, close: string): string {
  const parts: string[] = [];
  let position = 0;
  for (;;) {
    const start = text.indexOf(open, position);
    if (start === -1) break;
    const found = text.indexOf(close, start + open.length);
    const end = found === -1 ? text.length : found + close.length;
    parts.push(text.slice(position, start), ' '.repeat(end - start));
    position = end;
  }
  parts.push(text.slice(position));
  return parts.join('');
}

/** A non-empty <title> outside SVG graphics, whose own <title> names the graphic. */
function hasTitle(html: string): boolean {
  const lower = html.toLowerCase();
  let position = 0;
  for (;;) {
    const title = lower.indexOf('<title', position);
    if (title === -1) return false;
    const svg = lower.indexOf('<svg', position);
    if (svg !== -1 && svg < title) {
      const end = lower.indexOf('</svg>', svg);
      if (end === -1) return false;
      position = end + 6;
      continue;
    }
    const open = lower.indexOf('>', title);
    if (open === -1) return false;
    const close = lower.indexOf('</title>', open);
    if (close === -1) return false;
    const text = html.slice(open + 1, close);
    if (!text.includes('<') && text.trim() !== '') return true;
    position = close + 8;
  }
}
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

/**
 * URLs of a `srcset`, read the way browsers do: a URL runs to the next whitespace (so it may
 * contain commas, as data: URLs and image CDN paths do), and its descriptors run to the next
 * comma.
 */
export function splitSrcset(value: string): string[] {
  const urls: string[] = [];
  let i = 0;
  while (i < value.length) {
    while (i < value.length && /[\s,]/.test(value.charAt(i))) i++;
    const start = i;
    while (i < value.length && !/\s/.test(value.charAt(i))) i++;
    const raw = value.slice(start, i);
    const url = raw.replace(/,+$/, '');
    if (url !== '') urls.push(url);
    if (url !== raw) continue;
    let depth = 0;
    for (; i < value.length; i++) {
      const char = value.charAt(i);
      if (char === '(') depth++;
      else if (char === ')') depth = Math.max(0, depth - 1);
      else if (char === ',' && depth === 0) break;
    }
  }
  return urls;
}

export function readPage(html: string): PageFacts {
  const lines = lineStartsOf(html);
  const facts: PageFacts = {
    title: hasTitle(html),
    description: false,
    lang: false,
    viewport: false,
    noindex: false,
    hasBase: false,
    refresh: false,
    generator: null,
    assets: [],
    insecure: [],
  };
  for (const match of tagsOf(blankBlocks(html, '<!--', '-->'))) {
    const tag = match.name.toLowerCase();
    const attrs = attributes(match.attributes);
    const line = lineAt(match.index, lines);
    if (tag === 'html' && (attrs.get('lang') ?? '').trim() !== '') facts.lang = true;
    if (tag === 'base' && attrs.has('href')) facts.hasBase = true;
    if (tag === 'meta') {
      const name = (attrs.get('name') ?? '').toLowerCase();
      const content = attrs.get('content') ?? '';
      if (name === 'description' && content.trim() !== '') facts.description = true;
      if (name === 'viewport') facts.viewport = true;
      if (name === 'robots' && /noindex/i.test(content)) facts.noindex = true;
      if ((attrs.get('http-equiv') ?? '').toLowerCase() === 'refresh') facts.refresh = true;
      if (name === 'generator' && content.trim() !== '') facts.generator ??= content.trim();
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
  const clean = blankBlocks(css, '/*', '*/');
  const found: { value: string; index: number }[] = [];
  // `url(` is matched by hand: a pattern would try every position again when `)` never comes.
  let close = -1;
  for (const match of clean.matchAll(/url\(/g)) {
    if (match.index < close) continue;
    close = clean.indexOf(')', match.index + 4);
    if (close === -1) break;
    const inner = clean.slice(match.index + 4, close).trim();
    const quote = /^['"]/.test(inner) ? inner.charAt(0) : '';
    const value = quote ? inner.slice(1, inner.endsWith(quote) ? -1 : undefined) : inner;
    if (quote && (inner.length < 2 || !inner.endsWith(quote))) continue;
    if (/['"]/.test(value)) continue;
    found.push({ value: value.trim(), index: match.index });
  }
  for (const match of clean.matchAll(/@import\s+(['"])([^'"]+)\1/g))
    found.push({ value: (match[2] ?? '').trim(), index: match.index });
  found.sort((a, b) => a.index - b.index);
  for (const { value, index } of found)
    if (isLocalReference(value)) references.push({ value, line: lineAt(index, lines) });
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
