import { PreflightError } from '../errors.js';
import { parentOf, baseName } from './paths.js';
import type { EntryKind, ProjectSource, SourceEntry, SourceIssue, SourceKind } from './source.js';

export interface TreeEntry<Handle> {
  /** Already normalized with `normalizeEntryPath`. */
  path: string;
  kind: Exclude<EntryKind, 'directory'>;
  size: number;
  handle: Handle;
}

export interface TreeSourceOptions<Handle> {
  kind: SourceKind;
  name: string;
  entries: Iterable<TreeEntry<Handle>>;
  /** Extra directories that have no files, such as empty folders inside an archive. */
  directories?: Iterable<string>;
  read(handle: Handle, entry: TreeEntry<Handle>): Promise<Uint8Array>;
  close?: () => Promise<void>;
  issues?: readonly SourceIssue[];
}

/**
 * Builds a `ProjectSource` from a flat list of paths. Used for archives, browser file lists and
 * in-memory projects, where every path is known up front.
 */
export function createTreeSource<Handle>(options: TreeSourceOptions<Handle>): ProjectSource {
  const children = new Map<string, Map<string, SourceEntry>>([['', new Map()]]);
  const files = new Map<string, TreeEntry<Handle>>();

  const ensureDirectory = (path: string): void => {
    if (children.has(path)) return;
    if (files.has(path)) {
      throw new PreflightError('input-unreadable', `"${path}" is both a file and a directory.`);
    }
    const parent = parentOf(path);
    ensureDirectory(parent);
    children.set(path, new Map());
    children.get(parent)?.set(baseName(path), { name: baseName(path), kind: 'directory', size: 0 });
  };

  for (const directory of options.directories ?? []) ensureDirectory(directory);

  for (const entry of options.entries) {
    if (files.has(entry.path) || children.has(entry.path)) {
      throw new PreflightError('input-unreadable', `"${entry.path}" appears more than once.`);
    }
    const parent = parentOf(entry.path);
    ensureDirectory(parent);
    files.set(entry.path, entry);
    children.get(parent)?.set(baseName(entry.path), {
      name: baseName(entry.path),
      kind: entry.kind,
      size: entry.size,
    });
  }

  const source: ProjectSource = {
    kind: options.kind,
    name: options.name,
    issues: options.issues ?? [],
    list(directory) {
      const listing = children.get(directory);
      return Promise.resolve(listing ? [...listing.values()] : []);
    },
    async read(path) {
      const entry = files.get(path);
      if (!entry || entry.kind !== 'file') {
        throw new PreflightError('input-unreadable', `"${path}" is not a readable file.`);
      }
      return options.read(entry.handle, entry);
    },
  };
  if (options.close) source.close = options.close;
  return source;
}
