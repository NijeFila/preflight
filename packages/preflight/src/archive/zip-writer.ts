import { deflateSync } from 'fflate';
import { crc32 } from './crc32.js';

export interface ZipInput {
  path: string;
  content: Uint8Array;
}

const encoder = new TextEncoder();
// 1980-01-01 00:00, the earliest DOS timestamp. A fixed time keeps archives byte-identical for
// identical input, which makes the published SHA-256 digest reproducible.
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
const DOS_TIME = 0;
const UTF8_FLAG = 0x800;
const VERSION = 20;
const STORE_EXTENSIONS = /\.(png|jpe?g|gif|webp|avif|woff2?|zip|gz|br|mp4|webm|mp3|ogg|pdf)$/i;

/**
 * Writes a ZIP archive deterministically: entries sorted by path, fixed timestamps, no extra
 * fields. Already-compressed formats are stored; everything else is deflated.
 */
export function writeZip(files: readonly ZipInput[]): Uint8Array {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const file of sorted) {
    const name = encoder.encode(file.path);
    const checksum = crc32(file.content);
    const deflated = STORE_EXTENSIONS.test(file.path)
      ? null
      : deflateSync(file.content, { level: 6 });
    const useDeflate = deflated !== null && deflated.byteLength < file.content.byteLength;
    const data = useDeflate ? deflated : file.content;
    const method = useDeflate ? 8 : 0;

    const local = new Uint8Array(30 + name.byteLength);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, VERSION, true);
    localView.setUint16(6, UTF8_FLAG, true);
    localView.setUint16(8, method, true);
    localView.setUint16(10, DOS_TIME, true);
    localView.setUint16(12, DOS_DATE, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, data.byteLength, true);
    localView.setUint32(22, file.content.byteLength, true);
    localView.setUint16(26, name.byteLength, true);
    local.set(name, 30);

    const header = new Uint8Array(46 + name.byteLength);
    const headerView = new DataView(header.buffer);
    headerView.setUint32(0, 0x02014b50, true);
    // Made by Unix (3) so that the permission bits below are honoured: regular file, 0644.
    headerView.setUint16(4, (3 << 8) | VERSION, true);
    headerView.setUint16(6, VERSION, true);
    headerView.setUint16(8, UTF8_FLAG, true);
    headerView.setUint16(10, method, true);
    headerView.setUint16(12, DOS_TIME, true);
    headerView.setUint16(14, DOS_DATE, true);
    headerView.setUint32(16, checksum, true);
    headerView.setUint32(20, data.byteLength, true);
    headerView.setUint32(24, file.content.byteLength, true);
    headerView.setUint16(28, name.byteLength, true);
    headerView.setUint32(38, (0o100644 << 16) >>> 0, true);
    headerView.setUint32(42, offset, true);
    header.set(name, 46);

    chunks.push(local, data);
    central.push(header);
    offset += local.byteLength + data.byteLength;
  }

  const centralSize = central.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, sorted.length, true);
  endView.setUint16(10, sorted.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);

  const total = offset + centralSize + end.byteLength;
  const archive = new Uint8Array(total);
  let position = 0;
  for (const chunk of [...chunks, ...central, end]) {
    archive.set(chunk, position);
    position += chunk.byteLength;
  }
  return archive;
}
