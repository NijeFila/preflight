import { isPreflightError, throwIfAborted } from '../errors.js';
import type { Limits } from '../limits.js';
import { depthOf, joinPath } from '../source/paths.js';
import type { ProjectSource, SourceEntry } from '../source/source.js';
import {
  Inventory,
  type FileRecord,
  type Omission,
  type SkipReason,
  type SkippedDirectory,
} from './inventory.js';

const SKIPPED_BY_NAME: Readonly<Record<string, SkipReason>> = {
  node_modules: 'dependencies',
  bower_components: 'dependencies',
  jspm_packages: 'dependencies',
  vendor: 'dependencies',
  '.git': 'version-control',
  '.svn': 'version-control',
  '.hg': 'version-control',
  '.bzr': 'version-control',
  '.next': 'build-cache',
  '.nuxt': 'build-cache',
  '.svelte-kit': 'build-cache',
  '.astro': 'build-cache',
  '.angular': 'build-cache',
  '.turbo': 'build-cache',
  '.cache': 'build-cache',
  '.parcel-cache': 'build-cache',
  '.docusaurus': 'build-cache',
  '.gradle': 'build-cache',
  '.terraform': 'build-cache',
  __pycache__: 'build-cache',
  '.pytest_cache': 'build-cache',
  '.mypy_cache': 'build-cache',
  '.ruff_cache': 'build-cache',
  '.tox': 'build-cache',
  '.nox': 'build-cache',
  coverage: 'build-cache',
  '.nyc_output': 'build-cache',
  '.venv': 'virtual-environment',
  __MACOSX: 'os-metadata',
  '.idea': 'editor',
  '.vscode': 'editor',
  '.vercel': 'provider-cache',
  '.netlify': 'provider-cache',
  '.wrangler': 'provider-cache',
  '.firebase': 'provider-cache',
};

/** Folder names that are never entered, whatever is beside them. */
export const SKIPPED_DIRECTORY_NAMES: ReadonlySet<string> = new Set(Object.keys(SKIPPED_BY_NAME));

function skipReason(name: string, siblings: readonly SourceEntry[]): SkipReason | undefined {
  const byName = Object.hasOwn(SKIPPED_BY_NAME, name) ? SKIPPED_BY_NAME[name] : undefined;
  if (byName) return byName;
  // `target` is only a build directory next to a Cargo or Maven manifest; elsewhere it may be
  // an ordinary folder.
  if (name === 'target' && siblings.some((s) => s.name === 'Cargo.toml' || s.name === 'pom.xml')) {
    return 'build-cache';
  }
  return undefined;
}

export interface Progress {
  phase: 'reading' | 'analyzing' | 'scanning' | 'finishing';
  /** Files listed so far during `reading`; files inspected so far during `scanning`. */
  done: number;
  /** Known total for `scanning`; absent while the total is not known yet. */
  total?: number;
}

export interface WalkOptions {
  limits: Limits;
  signal?: AbortSignal | undefined;
  onProgress?: ((progress: Progress) => void) | undefined;
}

/**
 * Lists the project breadth-first so that top-level manifests are always seen before the limits
 * can cut the walk short. Dependency, version-control and cache directories are recorded but not
 * entered.
 */
export async function walkSource(source: ProjectSource, options: WalkOptions): Promise<Inventory> {
  const { limits, signal, onProgress } = options;
  const files = new Map<string, FileRecord>();
  const directories = new Set<string>(['']);
  const skipped: SkippedDirectory[] = [];
  const symlinks: string[] = [];
  const omitted = new Map<Omission['reason'], Omission>();
  const omit = (reason: Omission['reason'], bytes: number): void => {
    const entry = omitted.get(reason) ?? { reason, files: 0, bytes: 0 };
    entry.files += 1;
    entry.bytes += bytes;
    omitted.set(reason, entry);
  };

  let totalBytes = 0;
  let lastReport = 0;
  const queue: string[] = [''];

  walk: for (let head = 0; head < queue.length; head++) {
    throwIfAborted(signal);
    const directory = queue[head] ?? '';
    let listing: SourceEntry[];
    try {
      listing = await source.list(directory);
    } catch (error) {
      // A folder without read permission (a database volume, for example) is left out; the
      // analysis goes on with the rest. An unreadable top folder is still an error.
      if (directory === '' || signal?.aborted || isPreflightError(error)) throw error;
      omit('unreadable-directory', 0);
      continue;
    }
    const entries = listing.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
      const path = joinPath(directory, entry.name);
      switch (entry.kind) {
        case 'directory': {
          let reason = skipReason(entry.name, entries);
          if (!reason && (entry.name === 'venv' || entry.name === 'env')) {
            const inside = await source.list(path).catch(() => []);
            if (inside.some((child) => child.name === 'pyvenv.cfg')) reason = 'virtual-environment';
          }
          if (reason) {
            skipped.push({ path, reason });
          } else if (depthOf(path) > limits.maxDepth) {
            omit('max-depth', 0);
          } else {
            directories.add(path);
            queue.push(path);
          }
          break;
        }
        case 'file': {
          if (files.size >= limits.maxFiles) {
            omit('max-files', entry.size);
            break walk;
          }
          if (totalBytes + entry.size > limits.maxTotalBytes) {
            omit('max-total-bytes', entry.size);
            break;
          }
          files.set(path, { path, size: entry.size });
          totalBytes += entry.size;
          if (onProgress && files.size - lastReport >= 250) {
            lastReport = files.size;
            onProgress({ phase: 'reading', done: files.size });
          }
          break;
        }
        case 'symlink':
          symlinks.push(path);
          break;
        case 'other':
          break;
      }
    }
  }

  onProgress?.({ phase: 'reading', done: files.size });
  return new Inventory({ files, directories, skipped, symlinks, omissions: [...omitted.values()] });
}
