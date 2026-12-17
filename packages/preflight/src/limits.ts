import { PreflightError } from './errors.js';

const MB = 1024 * 1024;

export interface Limits {
  /** Largest archive accepted, measured as the size of the archive file itself. */
  maxArchiveBytes: number;
  /** Total size of all files taken into the analysis (the expanded size for archives). */
  maxTotalBytes: number;
  /** Number of files taken into the analysis. Skipped dependency and cache folders do not count. */
  maxFiles: number;
  /**
   * Text files larger than this are listed but not inspected, except by the credential scan, which
   * reads files of any size in parts unless their format holds no text, such as images.
   */
  maxTextFileBytes: number;
  /** Deepest directory nesting that is followed. */
  maxDepth: number;
  /**
   * Highest accepted ratio between the expanded and compressed size of an archive entry larger
   * than 1 MB. Ordinary source and assets stay far below 100; zip bombs go far above it.
   */
  maxCompressionRatio: number;
}

export const DEFAULT_LIMITS: Readonly<Limits> = Object.freeze({
  maxArchiveBytes: 100 * MB,
  maxTotalBytes: 300 * MB,
  maxFiles: 20_000,
  maxTextFileBytes: 2 * MB,
  maxDepth: 32,
  maxCompressionRatio: 200,
});

export function resolveLimits(overrides: Partial<Limits> = {}): Limits {
  const limits: Limits = { ...DEFAULT_LIMITS };
  for (const key of Object.keys(DEFAULT_LIMITS) as (keyof Limits)[]) {
    const value = overrides[key];
    if (value === undefined) continue;
    if (!Number.isFinite(value) || value <= 0 || !Number.isInteger(value)) {
      throw new PreflightError('options-invalid', `Limit "${key}" must be a positive integer.`);
    }
    limits[key] = value;
  }
  return limits;
}

/**
 * Central directories of archives are parsed before any skip rules apply, so they get their own
 * bound. Ten times the file limit leaves room for a zipped node_modules while keeping parsing
 * cheap.
 */
export function maxArchiveEntries(limits: Limits): number {
  return limits.maxFiles * 10;
}
