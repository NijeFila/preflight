export type PathRejection = 'empty' | 'absolute' | 'traversal' | 'invalid' | 'control-character';

export type NormalizedPath =
  { ok: true; path: string; directory: boolean } | { ok: false; reason: PathRejection };

const MAX_PATH_LENGTH = 1024;
const MAX_SEGMENT_LENGTH = 255;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/**
 * Normalizes a path that came from outside (archive entry names, browser-provided relative
 * paths). Any `..` segment is rejected even when it would resolve inside the root: archives that
 * contain such names are either broken or hostile, and extractors disagree on how to treat them.
 */
export function normalizeEntryPath(raw: string): NormalizedPath {
  if (raw.length === 0) return { ok: false, reason: 'empty' };
  if (raw.length > MAX_PATH_LENGTH) return { ok: false, reason: 'invalid' };
  if (CONTROL_CHARACTERS.test(raw)) return { ok: false, reason: 'control-character' };
  const unified = raw.replaceAll('\\', '/');
  if (unified.startsWith('/') || /^[A-Za-z]:/.test(unified)) {
    return { ok: false, reason: 'absolute' };
  }
  const directory = unified.endsWith('/');
  const segments: string[] = [];
  for (const segment of unified.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') return { ok: false, reason: 'traversal' };
    if (segment.length > MAX_SEGMENT_LENGTH) return { ok: false, reason: 'invalid' };
    segments.push(segment);
  }
  if (segments.length === 0) return { ok: false, reason: 'empty' };
  // `./C:/x` only shows its drive letter once the dot segment is gone.
  if (/^[A-Za-z]:/.test(segments[0] ?? '')) return { ok: false, reason: 'absolute' };
  return { ok: true, path: segments.join('/'), directory };
}

/**
 * A project-relative path as people type it in options and configuration: `./web/`, `web\\` and
 * `web` are the same folder, and `.` is the top of the project.
 */
export function optionPath(raw: string): string {
  const normalized = normalizeEntryPath(raw.trim());
  return normalized.ok ? normalized.path : raw.trim() === '.' || raw.trim() === './' ? '' : raw;
}

export function joinPath(directory: string, name: string): string {
  return directory === '' ? name : `${directory}/${name}`;
}

export function parentOf(path: string): string {
  const index = path.lastIndexOf('/');
  return index === -1 ? '' : path.slice(0, index);
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

export function extensionOf(path: string): string {
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/** `relativeTo('apps/web/src/a.ts', 'apps/web')` → `'src/a.ts'`; null when outside. */
export function relativeTo(path: string, root: string): string | null {
  if (root === '') return path;
  if (path === root) return '';
  return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : null;
}

export function isWithin(path: string, root: string): boolean {
  return relativeTo(path, root) !== null;
}

export function depthOf(path: string): number {
  return path === '' ? 0 : path.split('/').length;
}

/**
 * Resolves a reference found inside a file (an HTML `src`, a CSS `url()`) against the file's
 * directory, or against `webRoot` for root-relative references. Returns null when the reference
 * escapes the web root.
 */
export function resolveReference(
  fromFile: string,
  reference: string,
  webRoot: string,
): string | null {
  const base = reference.startsWith('/') ? webRoot : parentOf(fromFile);
  const segments = base === '' ? [] : base.split('/');
  const floor = webRoot === '' ? 0 : webRoot.split('/').length;
  for (const segment of reference.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (segments.length <= floor) return null;
      segments.pop();
    } else {
      segments.push(segment);
    }
  }
  return segments.join('/');
}
