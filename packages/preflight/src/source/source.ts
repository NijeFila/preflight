export type SourceKind = 'directory' | 'archive' | 'files' | 'memory';

export type EntryKind = 'file' | 'directory' | 'symlink' | 'other';

export interface SourceEntry {
  name: string;
  kind: EntryKind;
  /** Size in bytes for files; for archive entries this is the declared expanded size. */
  size: number;
}

/**
 * A read-only view of a project. Paths are relative, use `/` and never start with a slash; the
 * root directory is the empty string. Implementations must never follow symbolic links and must
 * never return more bytes from `read` than `list` reported for that file.
 */
export interface ProjectSource {
  readonly kind: SourceKind;
  /** A display name such as the folder or archive name. Not a path on disk. */
  readonly name: string;
  list(directory: string): Promise<SourceEntry[]>;
  read(path: string): Promise<Uint8Array>;
  close?(): Promise<void>;
  /** Problems found while opening the source, such as unsafe archive entries that were left out. */
  readonly issues?: readonly SourceIssue[];
}

export type SourceIssueCode =
  | 'symlink'
  | 'encrypted-entry'
  | 'unsupported-compression'
  | 'suspicious-compression'
  | 'case-collision'
  | 'invalid-name';

export interface SourceIssue {
  code: SourceIssueCode;
  path: string;
}
