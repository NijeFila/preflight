import { constants } from 'node:fs';
import { lstat, open, readdir, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { openZipArchive, type RandomAccessReader } from '../archive/zip-reader.js';
import { PreflightError } from '../errors.js';
import type { Limits } from '../limits.js';
import type { EntryKind, ProjectSource, SourceEntry } from '../source/source.js';

// Refuse to follow a symbolic link that replaced a file between listing and reading. Windows has
// no O_NOFOLLOW; there the listing's lstat is the only guard.
const READ_FLAGS = constants.O_RDONLY | ((constants as { O_NOFOLLOW?: number }).O_NOFOLLOW ?? 0);
// eslint-disable-next-line no-control-regex -- control characters are exactly what is matched
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

function notFound(path: string, cause: unknown): PreflightError {
  return new PreflightError('input-not-found', `"${path}" does not exist or cannot be opened.`, {
    cause,
  });
}

/**
 * A project directory on disk. Symbolic links are reported but never followed, and reads are
 * limited to the size seen when the directory was listed.
 */
export async function openDirectory(path: string): Promise<ProjectSource> {
  const root = resolve(path);
  try {
    if (!(await stat(root)).isDirectory())
      throw new PreflightError('input-unreadable', `"${path}" is not a directory.`);
  } catch (error) {
    if (error instanceof PreflightError) throw error;
    throw notFound(path, error);
  }
  const sizes = new Map<string, number>();

  const absolute = (relativePath: string): string => {
    const target = relativePath === '' ? root : join(root, ...relativePath.split('/'));
    const back = relative(root, target);
    if (back === '..' || back.startsWith(`..${sep}`) || isAbsolute(back)) {
      throw new PreflightError(
        'input-unreadable',
        `"${relativePath}" is outside the project directory.`,
      );
    }
    return target;
  };

  return {
    kind: 'directory',
    name: basename(root),
    async list(directory) {
      const entries = await readdir(absolute(directory), { withFileTypes: true });
      return Promise.all(
        entries
          // Names with control characters cannot be shown or packaged safely; macOS's `Icon\r`
          // is the usual one, and it is folder metadata.
          .filter((entry) => !CONTROL_CHARACTERS.test(entry.name))
          .map(async (entry): Promise<SourceEntry> => {
            const childPath = directory === '' ? entry.name : `${directory}/${entry.name}`;
            let kind: EntryKind = 'other';
            let size = 0;
            if (entry.isSymbolicLink()) kind = 'symlink';
            else if (entry.isDirectory()) kind = 'directory';
            else if (entry.isFile()) {
              try {
                size = (await lstat(absolute(childPath))).size;
                kind = 'file';
                sizes.set(childPath, size);
              } catch {
                // Removed or locked since the listing: left out like other special entries.
              }
            }
            return { name: entry.name, kind, size };
          }),
      );
    },
    async read(relativePath) {
      // Only listed files: a path through a link or junction that was never listed is refused.
      const expected = sizes.get(relativePath);
      if (expected === undefined)
        throw new PreflightError('input-unreadable', `"${relativePath}" was not listed.`);
      const handle = await open(absolute(relativePath), READ_FLAGS);
      try {
        const buffer = new Uint8Array(expected);
        let offset = 0;
        while (offset < expected) {
          const { bytesRead } = await handle.read(buffer, offset, expected - offset, offset);
          if (bytesRead === 0) break;
          offset += bytesRead;
        }
        return offset === expected ? buffer : buffer.subarray(0, offset);
      } finally {
        await handle.close();
      }
    },
  };
}

async function fileReader(path: string): Promise<RandomAccessReader> {
  let handle;
  try {
    // The archive path is the one the person gave, so a link to it is followed.
    handle = await open(path, constants.O_RDONLY);
  } catch (error) {
    throw notFound(path, error);
  }
  let size: number;
  try {
    ({ size } = await handle.stat());
  } catch (error) {
    await handle.close();
    throw notFound(path, error);
  }
  return {
    size,
    async read(offset, length) {
      const buffer = new Uint8Array(length);
      let done = 0;
      while (done < length) {
        const { bytesRead } = await handle.read(buffer, done, length - done, offset + done);
        if (bytesRead === 0) break;
        done += bytesRead;
      }
      return done === length ? buffer : buffer.subarray(0, done);
    },
    close: () => handle.close(),
  };
}

/** A ZIP archive on disk, read in place without extracting it. */
export async function openArchive(
  path: string,
  options: { limits?: Partial<Limits> } = {},
): Promise<ProjectSource> {
  const reader = await fileReader(path);
  try {
    return await openZipArchive(reader, {
      name: basename(path),
      ...(options.limits ? { limits: options.limits } : {}),
    });
  } catch (error) {
    await reader.close?.();
    throw error;
  }
}

/** Opens a directory or a `.zip` file, whichever `path` is. */
export async function openPath(
  path: string,
  options: { limits?: Partial<Limits> } = {},
): Promise<ProjectSource> {
  let info;
  try {
    info = await stat(path);
  } catch (error) {
    throw notFound(path, error);
  }
  if (info.isDirectory()) return openDirectory(path);
  if (info.isFile()) return openArchive(path, options);
  throw new PreflightError('input-unreadable', `"${path}" is neither a directory nor a file.`);
}
