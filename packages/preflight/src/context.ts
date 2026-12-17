import { isPreflightError, throwIfAborted } from './errors.js';
import type { Inventory } from './inventory/inventory.js';
import type { Limits } from './limits.js';
import type { ProjectSource } from './source/source.js';

const decoder = new TextDecoder('utf-8');
const BINARY_SNIFF_BYTES = 8000;
/** Bytes of each neighbour a part of a large text carries, so matches across its edges are seen. */
const PART_MARGIN = 4096;
/** Parts are never smaller than this, so the margins stay small next to them. */
const MIN_PART_BYTES = 64 * 1024;

type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be';

export type ReadSkipReason = 'too-large' | 'binary' | 'unreadable' | 'unsafe';

/** A piece of a file's text with some of the text around it. */
export interface TextPart {
  text: string;
  /** Where the part itself begins and ends in `text`; the rest belongs to its neighbours. */
  start: number;
  end: number;
  /** Line number of the first character of `text`. */
  line: number;
}

function newlines(text: string): number {
  let count = 0;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) count++;
  return count;
}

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

  /**
   * The text of a file of any size, in parts the size of the text limit (at least 64 KiB), for
   * checks that look for short patterns. Text read this way is not kept, so a pass over every file
   * holds one at a time.
   */
  async *textParts(path: string): AsyncGenerator<TextPart> {
    const record = this.inventory.files.get(path);
    if (!record) return;
    if (record.size <= this.limits.maxTextFileBytes) {
      const text = await (this.textCache.get(path) ?? this.load(path));
      if (text !== null) yield { text, start: 0, end: text.length, line: 1 };
      return;
    }
    throwIfAborted(this.signal);
    const bytes = await this.readBytes(path);
    const encoding = bytes && this.encodingOf(path, bytes);
    if (!bytes || !encoding) return;
    const first = new TextDecoder(encoding);
    const rest = new TextDecoder(encoding, { ignoreBOM: true });
    const decode = (from: number, to: number): string =>
      (from === 0 ? first : rest).decode(bytes.subarray(from, to));
    // An even size keeps UTF-16 code units whole.
    const limit = Math.max(MIN_PART_BYTES, this.limits.maxTextFileBytes);
    const size = limit - (limit % 2);
    let line = 1;
    for (let start = 0; start < bytes.length; start += size) {
      throwIfAborted(this.signal);
      const end = Math.min(bytes.length, start + size);
      const before = decode(Math.max(0, start - PART_MARGIN), start);
      const own = decode(start, end);
      const after = decode(end, Math.min(bytes.length, end + PART_MARGIN));
      yield {
        text: before + own + after,
        start: before.length,
        end: before.length + own.length,
        line: line - newlines(before),
      };
      line += newlines(own);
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
    const bytes = await this.readBytes(path);
    const encoding = bytes && this.encodingOf(path, bytes);
    if (!bytes || !encoding) return null;
    if (encoding !== 'utf-8') return new TextDecoder(encoding).decode(bytes);
    const text = decoder.decode(bytes);
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  }

  private async readBytes(path: string): Promise<Uint8Array | null> {
    try {
      return await this.source.read(path);
    } catch (error) {
      if (this.signal?.aborted) throw error;
      const unsafe = isPreflightError(error) && error.code === 'archive-unsafe';
      this.unreadable.set(path, unsafe ? 'unsafe' : 'unreadable');
      return null;
    }
  }

  /** How a file's text is encoded, or null for binary content. */
  private encodingOf(path: string, bytes: Uint8Array): TextEncoding | null {
    // UTF-16 text, as Windows PowerShell writes by default, is full of zero bytes.
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
    if (bytes.subarray(0, BINARY_SNIFF_BYTES).includes(0)) {
      this.unreadable.set(path, 'binary');
      return null;
    }
    return 'utf-8';
  }
}
