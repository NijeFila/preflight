/**
 * Small, deliberately limited readers for configuration formats. They read the handful of keys
 * the analysis needs and ignore everything else; they never evaluate anything. Full TOML and
 * YAML parsers would add dependencies for no gain in what we can conclude.
 */

/** Removes `//` and `/* *\/` comments from JavaScript-like text while keeping string literals. */
export function stripJsComments(source: string): string {
  let output = '';
  let i = 0;
  while (i < source.length) {
    const char = source.charAt(i);
    const next = source.charAt(i + 1);
    if (char === '"' || char === "'" || char === '`') {
      const end = findStringEnd(source, i);
      output += source.slice(i, end);
      i = end;
    } else if (char === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
    } else if (char === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? source.length : end + 2;
      output += ' ';
    } else {
      output += char;
      i++;
    }
  }
  return output;
}

function findStringEnd(source: string, start: number): number {
  const quote = source[start];
  let i = start + 1;
  while (i < source.length) {
    const char = source.charAt(i);
    if (char === '\\') i += 2;
    else if (char === quote) return i + 1;
    else if (char === '\n' && quote !== '`') return i;
    else i++;
  }
  return source.length;
}

/** Removes `#` comments (outside quotes) from TOML, YAML, Python and shell-like text. */
export function stripHashComments(source: string): string {
  return source
    .split('\n')
    .map((line) => {
      let quote: string | null = null;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (quote) {
          if (char === quote && line[i - 1] !== '\\') quote = null;
        } else if (char === '"' || char === "'") {
          quote = char;
        } else if (char === '#') {
          return line.slice(0, i);
        }
      }
      return line;
    })
    .join('\n');
}

export interface TomlDocument {
  /** `table.key` → raw value text, e.g. `project.requires-python` → `">=3.11"`. */
  values: Map<string, string>;
  /** Table header names in order of appearance, e.g. `dependencies`, `tool.poetry.dependencies`. */
  tables: string[];
}

/**
 * Reads `key = value` pairs and table headers. Multi-line arrays are joined into one value.
 * Inline tables and dotted keys are kept as raw text.
 */
export function readToml(source: string): TomlDocument {
  const values = new Map<string, string>();
  const tables: string[] = [];
  let table = '';
  const lines = stripHashComments(source).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? '').trim();
    if (line === '') continue;
    const header = /^\[\[?\s*([^\]]+?)\s*\]\]?$/.exec(line);
    if (header?.[1]) {
      table = header[1].replaceAll('"', '');
      tables.push(table);
      continue;
    }
    const pair = /^("[^"]+"|'[^']+'|[A-Za-z0-9_.-]+)\s*=\s*(.*)$/.exec(line);
    if (!pair?.[1]) continue;
    let value = pair[2] ?? '';
    // A multi-line string can contain lines that look like table headers; it ends at its quotes.
    const triple = /^("""|''')/.exec(value)?.[1];
    if (triple && !value.slice(3).includes(triple)) {
      while (i + 1 < lines.length) {
        const next = lines[++i] ?? '';
        value += `\n${next}`;
        if (next.includes(triple)) break;
      }
    }
    if (value.startsWith('[') && !balanced(value)) {
      while (i + 1 < lines.length && !balanced(value)) value += ` ${(lines[++i] ?? '').trim()}`;
    }
    const key = pair[1].replace(/^["']|["']$/g, '');
    values.set(table ? `${table}.${key}` : key, value.trim());
  }
  return { values, tables };
}

function balanced(value: string): boolean {
  let depth = 0;
  for (const char of value) {
    if (char === '[') depth++;
    else if (char === ']') depth--;
  }
  return depth <= 0;
}

/** The string content of a TOML/JSON-ish scalar: `"8.2"` → `8.2`. */
export function unquote(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  const match = /^(["'])(.*)\1$/.exec(trimmed);
  return match ? match[2] : trimmed;
}

/** String items of an inline array: `["a", 'b']` → `['a', 'b']`. */
export function stringArray(value: string | undefined): string[] {
  if (!value) return [];
  return [...value.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2] ?? '');
}

/** Values of a simple `KEY=value` file such as `.env.example`. Values may be secrets: callers keep only names unless told otherwise. */
export function readDotenv(source: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*(.*)$/.exec(line);
    if (!match?.[1]) continue;
    let value = match[2] ?? '';
    const quoted = /^(["'])(.*)\1\s*(#.*)?$/.exec(value);
    if (quoted) value = quoted[2] ?? '';
    else value = value.replace(/\s+#.*$/, '').trim();
    result.set(match[1], value);
  }
  return result;
}

/**
 * Items of a top-level YAML list under `key`, e.g. the `packages:` list in
 * pnpm-workspace.yaml. Only block and flow lists of scalars are understood.
 */
export function yamlList(source: string, key: string): string[] {
  const lines = stripHashComments(source).split('\n');
  const items: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const match = new RegExp(`^${key}:\\s*(.*)$`).exec(line);
    if (!match) continue;
    const inline = (match[1] ?? '').trim();
    if (inline.startsWith('[')) return stringArray(inline).concat(plainFlowItems(inline));
    for (let j = i + 1; j < lines.length; j++) {
      // Block items may be indented or start at the key's own column.
      const item = /^\s*-\s+(.*)$/.exec(lines[j] ?? '')?.[1]?.trim();
      if (item) items.push(unquote(item) ?? '');
      else if ((lines[j] ?? '').trim() !== '') break;
    }
    return items;
  }
  return items;
}

function plainFlowItems(inline: string): string[] {
  return inline
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '' && !/^["']/.test(part));
}

/** Top-level keys of a YAML mapping nested under `parent:` (two-space or tab indentation). */
export function yamlChildKeys(source: string, parent: string): Map<string, string[]> {
  const lines = stripHashComments(source).split('\n');
  const result = new Map<string, string[]>();
  const start = lines.findIndex((line) => new RegExp(`^${parent}:\\s*$`).test(line));
  if (start === -1) return result;
  let childIndent = -1;
  let current: string | null = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (line.trim() === '') continue;
    const indent = line.length - line.trimStart().length;
    if (indent === 0) break;
    if (childIndent === -1) childIndent = indent;
    if (indent === childIndent) {
      const key = /^\s*([^:\s][^:]*):/.exec(line);
      current = key?.[1] ? key[1].trim().replace(/^["']|["']$/g, '') : null;
      if (current !== null) result.set(current, []);
    } else if (current !== null) {
      result.get(current)?.push(line.trim());
    }
  }
  return result;
}
