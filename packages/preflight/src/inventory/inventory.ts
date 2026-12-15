import { baseName, joinPath, parentOf, relativeTo } from '../source/paths.js';

export type SkipReason =
  | 'dependencies'
  | 'version-control'
  | 'build-cache'
  | 'virtual-environment'
  | 'editor'
  | 'os-metadata'
  | 'provider-cache';

export interface SkippedDirectory {
  path: string;
  reason: SkipReason;
}

export type OmissionReason = 'max-files' | 'max-total-bytes' | 'max-depth' | 'unreadable-directory';

export interface Omission {
  reason: OmissionReason;
  /**
   * Files left out for this reason. For `max-files` the walk stopped, so this is a lower bound; for
   * `unreadable-directory` it counts the folders that could not be listed.
   */
  files: number;
  bytes: number;
}

export interface FileRecord {
  path: string;
  size: number;
}

/**
 * Everything the walk saw: the files taken into the analysis, directories, and what was skipped
 * or left out. Lookups are by relative path.
 */
export class Inventory {
  readonly files: ReadonlyMap<string, FileRecord>;
  readonly directories: ReadonlySet<string>;
  readonly skipped: readonly SkippedDirectory[];
  readonly symlinks: readonly string[];
  readonly omissions: readonly Omission[];
  readonly totalBytes: number;
  private readonly childNames = new Map<string, string[]>();

  constructor(init: {
    files: Map<string, FileRecord>;
    directories: Set<string>;
    skipped: SkippedDirectory[];
    symlinks: string[];
    omissions: Omission[];
  }) {
    this.files = init.files;
    this.directories = init.directories;
    this.skipped = init.skipped;
    this.symlinks = init.symlinks;
    this.omissions = init.omissions;
    let total = 0;
    for (const file of init.files.values()) {
      total += file.size;
      this.addChild(file.path);
    }
    for (const directory of init.directories) if (directory !== '') this.addChild(directory);
    for (const skipped of init.skipped) this.addChild(skipped.path);
    this.totalBytes = total;
  }

  private addChild(path: string): void {
    const parent = parentOf(path);
    const list = this.childNames.get(parent);
    if (list) list.push(baseName(path));
    else this.childNames.set(parent, [baseName(path)]);
  }

  get complete(): boolean {
    return this.omissions.length === 0;
  }

  hasFile(path: string): boolean {
    return this.files.has(path);
  }

  hasDirectory(path: string): boolean {
    return this.directories.has(path) || this.skipped.some((entry) => entry.path === path);
  }

  skippedAt(path: string): SkippedDirectory | undefined {
    return this.skipped.find((entry) => entry.path === path);
  }

  /** Names of files and directories directly inside `directory`, including skipped ones. */
  children(directory: string): readonly string[] {
    return this.childNames.get(directory) ?? [];
  }

  /** Files under `directory` (recursively), in walk order. */
  *filesUnder(directory: string): Iterable<FileRecord> {
    for (const file of this.files.values()) {
      if (relativeTo(file.path, directory) !== null) yield file;
    }
  }

  /** First existing file among `names`, resolved relative to `directory`. */
  firstFile(directory: string, names: readonly string[]): string | undefined {
    for (const name of names) {
      const path = joinPath(directory, name);
      if (this.files.has(path)) return path;
    }
    return undefined;
  }
}
