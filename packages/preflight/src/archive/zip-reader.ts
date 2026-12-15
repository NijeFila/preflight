import { Inflate } from 'fflate';
import { PreflightError } from '../errors.js';
import { maxArchiveEntries, resolveLimits, type Limits } from '../limits.js';
import { normalizeEntryPath } from '../source/paths.js';
import type { ProjectSource, SourceIssue } from '../source/source.js';
import { createTreeSource, type TreeEntry } from '../source/tree.js';
import { crc32 } from './crc32.js';

/** Random access to the bytes of an archive. Reads must return exactly `length` bytes. */
export interface RandomAccessReader {
  readonly size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
  close?(): Promise<void>;
}

export interface OpenZipOptions {
  name: string;
  limits?: Partial<Limits>;
}

interface ZipEntry {
  method: number;
  crc32: number;
  compressedSize: number;
  size: number;
  localHeaderOffset: number;
  /** Where the next record starts. The entry's data must end at or before this offset. */
  boundary: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const CENTRAL_SIGNATURE = 0x02014b50;
/** Optional record after the central directory in archives signed with PKWARE's tools. */
const DIGITAL_SIGNATURE = 0x05054b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_SIZE = 22;
const CENTRAL_HEADER_SIZE = 46;
const LOCAL_HEADER_SIZE = 30;
const MAX_COMMENT_LENGTH = 0xffff;
const RATIO_CHECK_FLOOR = 1024 * 1024;
const INFLATE_INPUT_CHUNK = 16 * 1024;
const UNIX_HOST = 3;
const FILE_TYPE_MASK = 0o170000;
const SYMLINK_TYPE = 0o120000;

// A byte order mark in a name is part of the name, as other extractors read it.
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const utf8Lenient = new TextDecoder('utf-8', { ignoreBOM: true });
const CP437_HIGH =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';

function malformed(detail: string): PreflightError {
  return new PreflightError('archive-malformed', `The ZIP archive is malformed: ${detail}.`);
}

function unsafe(detail: string): PreflightError {
  return new PreflightError('archive-unsafe', `The ZIP archive was rejected: ${detail}.`);
}

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function readUint64(data: DataView, offset: number): number {
  const low = data.getUint32(offset, true);
  const high = data.getUint32(offset + 4, true);
  if (high >= 0x200000) throw malformed('a 64-bit size exceeds the supported range');
  return high * 0x100000000 + low;
}

/** Shows an untrusted entry name in an error message without control characters or huge text. */
function printable(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, '?');
  return clean.length > 120 ? `${clean.slice(0, 117)}...` : clean;
}

function decodeCp437(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes)
    text += byte < 0x80 ? String.fromCharCode(byte) : CP437_HIGH.charAt(byte - 0x80);
  return text;
}

function decodeName(nameBytes: Uint8Array, flags: number, extra: Uint8Array): string {
  if (flags & 0x800) return utf8Lenient.decode(nameBytes);
  const unicodePath = findExtraField(extra, 0x7075);
  if (unicodePath && unicodePath.byteLength > 5 && unicodePath[0] === 1) {
    if (view(unicodePath).getUint32(1, true) === crc32(nameBytes)) {
      return utf8Lenient.decode(unicodePath.subarray(5));
    }
  }
  // Several common archivers write UTF-8 names without setting the flag. Valid UTF-8 with
  // non-ASCII bytes is very unlikely to be intended as CP437, so prefer it.
  try {
    return utf8.decode(nameBytes);
  } catch {
    return decodeCp437(nameBytes);
  }
}

function findExtraField(extra: Uint8Array, id: number): Uint8Array | undefined {
  const data = view(extra);
  let offset = 0;
  while (offset + 4 <= extra.byteLength) {
    const fieldId = data.getUint16(offset, true);
    const size = data.getUint16(offset + 2, true);
    const start = offset + 4;
    if (start + size > extra.byteLength) return undefined;
    if (fieldId === id) return extra.subarray(start, start + size);
    offset = start + size;
  }
  return undefined;
}

async function readExact(
  reader: RandomAccessReader,
  offset: number,
  length: number,
): Promise<Uint8Array> {
  if (offset < 0 || offset + length > reader.size)
    throw malformed('a record points outside the file');
  const bytes = await reader.read(offset, length);
  if (bytes.byteLength !== length) throw malformed('the file ended unexpectedly');
  return bytes;
}

interface CentralDirectoryLocation {
  offset: number;
  size: number;
  entries: number;
  /** Start of the end-of-central-directory records; the central directory must end before it. */
  end: number;
}

async function locateCentralDirectory(
  reader: RandomAccessReader,
): Promise<CentralDirectoryLocation> {
  if (reader.size < EOCD_SIZE) throw malformed('the file is too small to be a ZIP archive');
  const tailLength = Math.min(reader.size, EOCD_SIZE + MAX_COMMENT_LENGTH);
  const tailStart = reader.size - tailLength;
  const tail = await readExact(reader, tailStart, tailLength);
  const data = view(tail);

  let eocd = -1;
  for (let i = tail.byteLength - EOCD_SIZE; i >= 0; i--) {
    if (data.getUint32(i, true) === EOCD_SIGNATURE) {
      const commentLength = data.getUint16(i + 20, true);
      if (i + EOCD_SIZE + commentLength <= tail.byteLength) {
        eocd = i;
        break;
      }
    }
  }
  if (eocd === -1) throw malformed('the end of the central directory was not found');

  const disk = data.getUint16(eocd + 4, true);
  const centralDisk = data.getUint16(eocd + 6, true);
  let entries = data.getUint16(eocd + 10, true);
  let size = data.getUint32(eocd + 12, true);
  let offset = data.getUint32(eocd + 16, true);
  let end = tailStart + eocd;

  if (entries === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
    const locatorOffset = end - 20;
    if (locatorOffset < 0) throw malformed('the ZIP64 locator is missing');
    const locator = view(await readExact(reader, locatorOffset, 20));
    if (locator.getUint32(0, true) !== ZIP64_LOCATOR_SIGNATURE) {
      throw malformed('the ZIP64 locator is missing');
    }
    const zip64Offset = readUint64(locator, 8);
    const record = view(await readExact(reader, zip64Offset, 56));
    if (record.getUint32(0, true) !== ZIP64_EOCD_SIGNATURE) {
      throw malformed('the ZIP64 end record is invalid');
    }
    if (record.getUint32(16, true) !== 0 || record.getUint32(20, true) !== 0) {
      throw new PreflightError('archive-unsupported', 'Multi-part ZIP archives are not supported.');
    }
    entries = readUint64(record, 32);
    size = readUint64(record, 40);
    offset = readUint64(record, 48);
    end = zip64Offset;
  } else if (disk !== 0 || centralDisk !== 0) {
    throw new PreflightError('archive-unsupported', 'Multi-part ZIP archives are not supported.');
  }

  // Some writers add ZIP64 end records an archive does not need; the central directory then ends
  // where they begin.
  if (offset + size !== end && end >= 20) {
    const locator = view(await readExact(reader, end - 20, 20));
    if (locator.getUint32(0, true) === ZIP64_LOCATOR_SIGNATURE) {
      const zip64Offset = readUint64(locator, 8);
      if (offset + size === zip64Offset) end = zip64Offset;
    }
  }
  // Extractors find the central directory by counting back from the end record. Anything between
  // them, or an overlap, would let an extractor see different entries than this analysis.
  if (offset + size !== end)
    throw malformed('the central directory does not end where the end record begins');
  return { offset, size, entries, end };
}

/**
 * Opens a ZIP archive for analysis without extracting it. Only the central directory is parsed
 * up front; entry contents are inflated on demand with the declared size as a hard ceiling.
 *
 * The archive is rejected outright for path traversal, absolute paths, duplicate names and
 * overlapping entries. Symbolic links, encrypted entries, unknown compression methods and
 * suspicious compression ratios are kept out of the analysis and reported as issues.
 */
export async function openZipArchive(
  reader: RandomAccessReader,
  options: OpenZipOptions,
): Promise<ProjectSource> {
  const limits = resolveLimits(options.limits);
  if (reader.size > limits.maxArchiveBytes) {
    throw new PreflightError(
      'archive-too-large',
      `The archive is ${reader.size} bytes; the limit is ${limits.maxArchiveBytes} bytes.`,
    );
  }

  const location = await locateCentralDirectory(reader);
  if (location.entries > maxArchiveEntries(limits)) {
    throw new PreflightError(
      'archive-too-large',
      `The archive lists ${location.entries} entries; the limit is ${maxArchiveEntries(limits)}.`,
    );
  }

  const central = await readExact(reader, location.offset, location.size);
  const data = view(central);
  const tree: TreeEntry<ZipEntry>[] = [];
  const directories: string[] = [];
  const issues: SourceIssue[] = [];
  const seen = new Set<string>();
  const seenFolded = new Map<string, string>();
  const records: { offset: number; minimumEnd: number; entry?: ZipEntry }[] = [];

  // Records are read until the central directory ends, the way extractors read it, so a smaller
  // count in the end record cannot hide entries from the analysis.
  let cursor = 0;
  let count = 0;
  while (cursor < central.byteLength) {
    if (data.byteLength - cursor >= 4 && data.getUint32(cursor, true) === DIGITAL_SIGNATURE) break;
    if (++count > maxArchiveEntries(limits)) {
      throw new PreflightError(
        'archive-too-large',
        `The archive lists more than ${maxArchiveEntries(limits)} entries.`,
      );
    }
    if (cursor + CENTRAL_HEADER_SIZE > central.byteLength)
      throw malformed('the central directory is truncated');
    if (data.getUint32(cursor, true) !== CENTRAL_SIGNATURE)
      throw malformed('a central directory record is invalid');

    const madeBy = data.getUint16(cursor + 4, true);
    const flags = data.getUint16(cursor + 8, true);
    const method = data.getUint16(cursor + 10, true);
    const checksum = data.getUint32(cursor + 16, true);
    let compressedSize = data.getUint32(cursor + 20, true);
    let size = data.getUint32(cursor + 24, true);
    const nameLength = data.getUint16(cursor + 28, true);
    const extraLength = data.getUint16(cursor + 30, true);
    const commentLength = data.getUint16(cursor + 32, true);
    const externalAttributes = data.getUint32(cursor + 38, true);
    let localHeaderOffset = data.getUint32(cursor + 42, true);

    const nameStart = cursor + CENTRAL_HEADER_SIZE;
    const extraStart = nameStart + nameLength;
    const next = extraStart + extraLength + commentLength;
    if (next > central.byteLength) throw malformed('the central directory is truncated');
    const nameBytes = central.subarray(nameStart, extraStart);
    const extra = central.subarray(extraStart, extraStart + extraLength);
    cursor = next;

    if (size === 0xffffffff || compressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      const zip64 = findExtraField(extra, 0x0001);
      if (!zip64) throw malformed('a ZIP64 entry has no size information');
      const fields = view(zip64);
      let position = 0;
      const take = (): number => {
        if (position + 8 > zip64.byteLength) throw malformed('a ZIP64 field is truncated');
        const value = readUint64(fields, position);
        position += 8;
        return value;
      };
      if (size === 0xffffffff) size = take();
      if (compressedSize === 0xffffffff) compressedSize = take();
      if (localHeaderOffset === 0xffffffff) localHeaderOffset = take();
    }

    const rawName = decodeName(nameBytes, flags, extra);
    const normalized = normalizeEntryPath(rawName);
    if (!normalized.ok) {
      if (normalized.reason === 'empty') continue;
      // Names with control characters, such as macOS's `Icon\r`, are left out and reported.
      if (normalized.reason === 'control-character') {
        if (localHeaderOffset + LOCAL_HEADER_SIZE > location.offset)
          throw malformed(`"${printable(rawName)}" points outside the archive data`);
        records.push({
          offset: localHeaderOffset,
          minimumEnd: localHeaderOffset + LOCAL_HEADER_SIZE + nameLength + compressedSize,
        });
        issues.push({ code: 'invalid-name', path: printable(rawName) });
        continue;
      }
      const reason =
        normalized.reason === 'traversal'
          ? 'it contains a path that leaves the archive folder'
          : normalized.reason === 'absolute'
            ? 'it contains an absolute path'
            : 'it contains an invalid file name';
      throw unsafe(`${reason} ("${printable(rawName)}")`);
    }
    const path = normalized.path;
    if (seen.has(path)) throw unsafe(`"${printable(path)}" appears more than once`);
    seen.add(path);
    // Names that differ only in case or in Unicode normalization collide on macOS and Windows.
    const folded = path.normalize('NFC').toLowerCase();
    const sameButCase = seenFolded.get(folded);
    if (sameButCase !== undefined) issues.push({ code: 'case-collision', path });
    else seenFolded.set(folded, path);

    if (localHeaderOffset + LOCAL_HEADER_SIZE > location.offset) {
      throw malformed(`"${printable(path)}" points outside the archive data`);
    }
    const minimumEnd = localHeaderOffset + LOCAL_HEADER_SIZE + nameLength + compressedSize;
    const isDirectory = normalized.directory || ((externalAttributes & 0x10) !== 0 && size === 0);
    if (isDirectory) {
      directories.push(path);
      records.push({ offset: localHeaderOffset, minimumEnd });
      continue;
    }

    const entry: ZipEntry = {
      method,
      crc32: checksum,
      compressedSize,
      size,
      localHeaderOffset,
      boundary: location.offset,
    };
    records.push({ offset: localHeaderOffset, minimumEnd, entry });

    const isSymlink =
      madeBy >> 8 === UNIX_HOST && ((externalAttributes >>> 16) & FILE_TYPE_MASK) === SYMLINK_TYPE;
    let kind: TreeEntry<ZipEntry>['kind'] = 'file';
    if (isSymlink) {
      kind = 'symlink';
      issues.push({ code: 'symlink', path });
    } else if (flags & 0x1) {
      kind = 'other';
      issues.push({ code: 'encrypted-entry', path });
    } else if (method !== 0 && method !== 8) {
      kind = 'other';
      issues.push({ code: 'unsupported-compression', path });
    } else if (method === 0 && compressedSize !== size) {
      throw malformed(`the stored entry "${printable(path)}" has inconsistent sizes`);
    } else if (
      size > RATIO_CHECK_FLOOR &&
      size / Math.max(compressedSize, 1) > limits.maxCompressionRatio
    ) {
      kind = 'other';
      issues.push({ code: 'suspicious-compression', path });
    }
    tree.push({ path, kind, size, handle: entry });
  }
  // Writers without ZIP64 store the entry count modulo 65536; any other difference means the
  // archive was written inconsistently and extractors would disagree about its contents.
  if (count % 0x10000 !== location.entries % 0x10000)
    throw malformed('the end record does not match the central directory');

  // Overlapping entries are the basis of non-recursive zip bombs: many central records pointing
  // into the same compressed data. Well-formed archives never overlap.
  records.sort((a, b) => a.offset - b.offset);
  for (let i = 0; i < records.length; i++) {
    const current = records[i];
    const following = records[i + 1];
    if (!current) continue;
    const boundary = following ? following.offset : location.offset;
    if (current.minimumEnd > boundary) throw unsafe('entries overlap each other');
    if (current.entry) current.entry.boundary = boundary;
  }

  return createTreeSource({
    kind: 'archive',
    name: options.name,
    entries: tree,
    directories,
    issues,
    read: (entry) => readEntry(reader, entry),
    ...(reader.close ? { close: () => reader.close?.() ?? Promise.resolve() } : {}),
  });
}

async function readEntry(reader: RandomAccessReader, entry: ZipEntry): Promise<Uint8Array> {
  const header = view(await readExact(reader, entry.localHeaderOffset, LOCAL_HEADER_SIZE));
  if (header.getUint32(0, true) !== LOCAL_SIGNATURE)
    throw malformed('a local file header is invalid');
  const dataStart =
    entry.localHeaderOffset +
    LOCAL_HEADER_SIZE +
    header.getUint16(26, true) +
    header.getUint16(28, true);
  if (dataStart + entry.compressedSize > entry.boundary) throw unsafe('entries overlap each other');

  const compressed = await readExact(reader, dataStart, entry.compressedSize);
  const content = entry.method === 0 ? compressed : inflateBounded(compressed, entry.size);
  if (crc32(content) !== entry.crc32) throw malformed('an entry failed its checksum');
  return content;
}

class OutputLimitReached extends Error {}

/**
 * Inflates in small input slices so that an entry that lies about its size is stopped after a
 * bounded amount of work instead of after it has expanded completely.
 */
function inflateBounded(compressed: Uint8Array, expectedSize: number): Uint8Array {
  const output = new Uint8Array(expectedSize);
  let written = 0;
  const inflater = new Inflate();
  inflater.ondata = (chunk) => {
    if (written + chunk.byteLength > expectedSize) throw new OutputLimitReached();
    output.set(chunk, written);
    written += chunk.byteLength;
  };
  try {
    for (let offset = 0; offset < compressed.byteLength; offset += INFLATE_INPUT_CHUNK) {
      const end = Math.min(offset + INFLATE_INPUT_CHUNK, compressed.byteLength);
      inflater.push(compressed.subarray(offset, end), end === compressed.byteLength);
    }
  } catch (error) {
    if (error instanceof OutputLimitReached)
      throw unsafe('an entry expands beyond its declared size');
    throw malformed('an entry could not be decompressed');
  }
  if (written !== expectedSize) throw malformed('an entry is shorter than its declared size');
  return output;
}
