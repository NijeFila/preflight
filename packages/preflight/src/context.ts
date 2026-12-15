import { isPreflightError, throwIfAborted } from './errors.js';
import type { Inventory } from './inventory/inventory.js';
import type { Limits } from './limits.js';
import type { ProjectSource } from './source/source.js';

const decoder = new TextDecoder('utf-8');
const BINARY_SNIFF_BYTES = 8000;

export type ReadSkipReason = 'too-large' | 'binary' | 'unreadable' | 'unsafe';

/**
 * Shared state for one analysis run: the source, what the walk found, and a bounded, cached way
 * to read text. Nothing here executes or interprets project files beyond decoding text.
 */
export class AnalysisContext {
  readonly unreadable = new Map<string, ReadSkipReason>();
  private readonly textCache = new Map<string, Promise<string | null>>();

  constructor(
    readonly source: ProjectSource,
    readonly inventory: Inventory,
    readonly limits: Limits,
    readonly signal?: AbortSignal,
  ) {}

  /** Text content of a file, or null for missing, binary, oversized or unreadable files. */
  readText(path: string): Promise<string | null> {
    let pending = this.textCache.get(path);
    if (!pending) {
      pending = this.load(path);
      this.textCache.set(path, pending);
    }
    return pending;
  }

  /** Parsed JSON, or undefined when the file is missing or not valid JSON. */
  async readJson(path: string): Promise<unknown> {
    const text = await this.readText(path);
    if (text === null) return undefined;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return undefined;
    }
  }

  private async load(path: string): Promise<string | null> {
    throwIfAborted(this.signal);
    const record = this.inventory.files.get(path);
    if (!record) return null;
    if (record.size > this.limits.maxTextFileBytes) {
      this.unreadable.set(path, 'too-large');
      return null;
    }
    let bytes: Uint8Array;
    try {
      bytes = await this.source.read(path);
    } catch (error) {
      if (this.signal?.aborted) throw error;
      const unsafe = isPreflightError(error) && error.code === 'archive-unsafe';
      this.unreadable.set(path, unsafe ? 'unsafe' : 'unreadable');
      return null;
    }
    // UTF-16 text, as Windows PowerShell writes by default, is full of zero bytes.
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
    if (bytes.subarray(0, BINARY_SNIFF_BYTES).includes(0)) {
      this.unreadable.set(path, 'binary');
      return null;
    }
    const text = decoder.decode(bytes);
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  }
}
