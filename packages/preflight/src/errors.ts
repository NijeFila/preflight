export type PreflightErrorCode =
  | 'aborted'
  | 'input-not-found'
  | 'input-unreadable'
  | 'input-empty'
  | 'archive-too-large'
  | 'archive-malformed'
  | 'archive-unsafe'
  | 'archive-unsupported'
  | 'profile-invalid'
  | 'options-invalid';

/**
 * The only error type the library throws on purpose. `code` is stable and safe to branch on;
 * `message` is English and meant for logs and the CLI.
 */
export class PreflightError extends Error {
  readonly code: PreflightErrorCode;

  constructor(code: PreflightErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PreflightError';
    this.code = code;
  }
}

export function isPreflightError(value: unknown): value is PreflightError {
  return value instanceof PreflightError;
}

export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new PreflightError('aborted', 'The analysis was cancelled.');
  }
}
