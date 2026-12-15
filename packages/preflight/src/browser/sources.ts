import { openZipArchive } from '../archive/zip-reader.js';
import { PreflightError, throwIfAborted } from '../errors.js';
import { SKIPPED_DIRECTORY_NAMES } from '../inventory/walk.js';
import { resolveLimits, type Limits } from '../limits.js';
import { normalizeEntryPath } from '../source/paths.js';
import type { ProjectSource, SourceEntry } from '../source/source.js';
import { createTreeSource, type TreeEntry } from '../source/tree.js';

export interface FileWithPath {
  /** Relative path with `/` separators, without the selected folder's own name. */
  path: string;
  file: Blob;
}

export interface SelectedFiles {
  /** Name of the selected folder. */
  name: string;
  files: FileWithPath[];
  /** Folders that were not read (dependencies, version control); kept so findings can mention them. */
  skipped: string[];
}

/** Folder names never read in the browser: the same large, generated folders the walk skips. */
const SKIPPED = SKIPPED_DIRECTORY_NAMES;

function skippedPrefix(path: string): string | null {
  const segments = path.split('/');
  for (let i = 0; i < segments.length - 1; i++) {
    if (SKIPPED.has(segments[i] ?? '')) return segments.slice(0, i + 1).join('/');
  }
  return null;
}

function collect(entries: Iterable<{ path: string; file: Blob }>, name: string): SelectedFiles {
  const files: FileWithPath[] = [];
  const skipped = new Set<string>();
  for (const entry of entries) {
    const prefix = skippedPrefix(entry.path);
    if (prefix) skipped.add(prefix);
    else files.push(entry);
  }
  return { name, files, skipped: [...skipped] };
}

/**
 * Files from `<input type="file" webkitdirectory>`. Browsers report paths that start with the
 * selected folder's name; that prefix is removed.
 */
export function filesFromInput(list: ArrayLike<File>): SelectedFiles {
  const all = Array.from(list);
  const first = all[0]?.webkitRelativePath ?? '';
  const top = first.includes('/') ? first.slice(0, first.indexOf('/')) : '';
  const prefix = top ? `${top}/` : '';
  const sameTop = top !== '' && all.every((file) => file.webkitRelativePath.startsWith(prefix));
  return collect(
    all.map((file) => {
      const relative = file.webkitRelativePath || file.name;
      return { path: sameTop ? relative.slice(prefix.length) : relative, file };
    }),
    top || 'project',
  );
}

function readEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => {
    reader.readEntries(resolve, reject);
  });
}

function entryFile(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

export type DropResult =
  { kind: 'files'; selection: SelectedFiles } | { kind: 'archive'; file: File } | { kind: 'empty' };

/**
 * Reads what was dropped on the page. Must be called synchronously inside the `drop` event
 * handler: browsers clear the data transfer once the handler returns. Folders are walked lazily
 * and dependency folders are not entered.
 */
export function readDrop(
  transfer: DataTransfer,
  signal?: AbortSignal,
  limits?: Partial<Limits>,
): Promise<DropResult> {
  const { maxFiles, maxDepth } = resolveLimits(limits);
  const entries: FileSystemEntry[] = [];
  const looseFiles: File[] = [];
  for (const item of Array.from(transfer.items)) {
    if (item.kind !== 'file') continue;
    const entry = item.webkitGetAsEntry();
    if (entry) entries.push(entry);
    else {
      const file = item.getAsFile();
      if (file) looseFiles.push(file);
    }
  }
  return (async () => {
    const single = entries.length === 1 ? entries[0] : undefined;
    if (single?.isFile && /\.zip$/i.test(single.name))
      return { kind: 'archive', file: await entryFile(single as FileSystemFileEntry) };
    if (
      entries.length === 0 &&
      looseFiles.length === 1 &&
      looseFiles[0] &&
      /\.zip$/i.test(looseFiles[0].name)
    ) {
      return { kind: 'archive', file: looseFiles[0] };
    }
    const files: FileWithPath[] = [];
    const skipped: string[] = [];
    const rootDirectory = single?.isDirectory ? (single as FileSystemDirectoryEntry) : undefined;
    // One file over the limit is enough for the analysis to report that the limit was reached;
    // collecting more would only hold on to memory.
    const full = (): boolean => files.length > maxFiles;
    const walk = async (entry: FileSystemEntry, path: string): Promise<void> => {
      throwIfAborted(signal);
      if (full()) return;
      if (entry.isFile) {
        files.push({ path, file: await entryFile(entry as FileSystemFileEntry) });
        return;
      }
      if (SKIPPED.has(entry.name) && path !== '') {
        skipped.push(path);
        return;
      }
      // A folder past the depth limit is not read, but it is listed (as an empty folder) so the
      // analysis reports the limit instead of looking complete.
      if (path.split('/').length > maxDepth) {
        skipped.push(path);
        return;
      }
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (
        let batch = await readEntries(reader);
        batch.length > 0;
        batch = await readEntries(reader)
      ) {
        for (const child of batch) {
          if (full()) return;
          await walk(child, path ? `${path}/${child.name}` : child.name);
        }
      }
    };
    if (rootDirectory) await walk(rootDirectory, '');
    else for (const entry of entries) await walk(entry, entry.name);
    for (const file of looseFiles) files.push({ path: file.name, file });
    if (files.length === 0 && skipped.length === 0) return { kind: 'empty' };
    return { kind: 'files', selection: { name: rootDirectory?.name ?? 'project', files, skipped } };
  })();
}

async function readBlob(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

/** A project from files the person selected. Nothing is uploaded; files are read on demand. */
export function sourceFromFiles(selection: SelectedFiles): ProjectSource {
  const entries: TreeEntry<Blob>[] = [];
  for (const { path, file } of selection.files) {
    const normalized = normalizeEntryPath(path);
    if (!normalized.ok || normalized.directory) continue;
    entries.push({ path: normalized.path, kind: 'file', size: file.size, handle: file });
  }
  return createTreeSource({
    kind: 'files',
    name: selection.name,
    entries,
    directories: selection.skipped
      .map((path) => normalizeEntryPath(path))
      .flatMap((n) => (n.ok ? [n.path] : [])),
    read: async (blob, entry) => {
      const bytes = await readBlob(blob);
      if (bytes.byteLength > entry.size)
        throw new PreflightError(
          'input-unreadable',
          `"${entry.path}" changed after it was selected.`,
        );
      return bytes;
    },
  });
}

/** A ZIP file chosen by the person, read in slices without loading the whole archive. */
export function sourceFromZip(
  blob: Blob,
  name: string,
  options: { limits?: Partial<Limits> } = {},
): Promise<ProjectSource> {
  return openZipArchive(
    {
      size: blob.size,
      read: async (offset, length) => readBlob(blob.slice(offset, offset + length)),
    },
    { name, ...(options.limits ? { limits: options.limits } : {}) },
  );
}

/**
 * A folder opened with the File System Access API (`showDirectoryPicker`). Handles can be sent
 * to a worker, which then reads the folder lazily and never enters skipped folders.
 */
export function sourceFromDirectoryHandle(root: FileSystemDirectoryHandle): ProjectSource {
  const directories = new Map<string, FileSystemDirectoryHandle>([['', root]]);
  const files = new Map<string, FileSystemFileHandle>();
  const sizes = new Map<string, number>();
  return {
    kind: 'directory',
    name: root.name,
    async list(directory) {
      const handle = directories.get(directory);
      if (!handle) return [];
      const listing: SourceEntry[] = [];
      for await (const child of handle.values()) {
        const path = directory ? `${directory}/${child.name}` : child.name;
        if (child.kind === 'directory') {
          directories.set(path, child);
          listing.push({ name: child.name, kind: 'directory', size: 0 });
        } else {
          files.set(path, child);
          const size = (await child.getFile()).size;
          sizes.set(path, size);
          listing.push({ name: child.name, kind: 'file', size });
        }
      }
      return listing;
    },
    async read(path) {
      const handle = files.get(path);
      if (!handle)
        throw new PreflightError('input-unreadable', `"${path}" is not a readable file.`);
      const file = await handle.getFile();
      if (file.size > (sizes.get(path) ?? 0))
        throw new PreflightError('input-unreadable', `"${path}" changed after it was listed.`);
      return readBlob(file);
    },
  };
}

/**
 * Limits for the current device. Phones and devices reporting little memory get smaller limits,
 * because a browser tab there is closed long before the desktop defaults are reached.
 */
export function recommendedLimits(
  environment: Pick<Navigator, 'userAgent'> & { deviceMemory?: number } = globalThis.navigator,
): Partial<Limits> {
  const MB = 1024 * 1024;
  const memory = environment.deviceMemory;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(environment.userAgent);
  if (memory !== undefined && memory <= 2)
    return { maxArchiveBytes: 50 * MB, maxTotalBytes: 150 * MB, maxFiles: 10_000 };
  if (mobile || (memory !== undefined && memory <= 4))
    return { maxArchiveBytes: 100 * MB, maxTotalBytes: 200 * MB, maxFiles: 15_000 };
  return {};
}
