import { deflateSync } from 'fflate';
import { crc32 } from '../../src/archive/crc32.js';

export interface CraftedEntry {
  name: string;
  data?: Uint8Array | string;
  /** 0 = stored, 8 = deflate, anything else is written as-is. */
  method?: number;
  flags?: number;
  externalAttributes?: number;
  madeBy?: number;
  /** Overrides the expanded size written in the headers. */
  declaredSize?: number;
  /** Writes the central record with the local header offset of another entry (by index). */
  pointAt?: number;
}

const encoder = new TextEncoder();

/**
 * Builds ZIP archives byte by byte, including malformed and hostile ones that no ordinary
 * archiver would produce.
 */
export function craftZip(entries: readonly CraftedEntry[]): Uint8Array {
  const locals: Uint8Array[] = [];
  const offsets: number[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  const prepared = entries.map((entry) => {
    const raw =
      typeof entry.data === 'string'
        ? encoder.encode(entry.data)
        : (entry.data ?? new Uint8Array());
    const method = entry.method ?? 8;
    const body = method === 8 ? deflateSync(raw) : raw;
    return { entry, raw, method, body, name: encoder.encode(entry.name) };
  });
  for (const { entry, raw, method, body, name } of prepared) {
    const local = new Uint8Array(30 + name.length + body.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, (entry.flags ?? 0) | 0x800, true);
    view.setUint16(8, method, true);
    view.setUint32(14, crc32(raw), true);
    view.setUint32(18, body.length, true);
    view.setUint32(22, entry.declaredSize ?? raw.length, true);
    view.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(body, 30 + name.length);
    offsets.push(offset);
    locals.push(local);
    offset += local.length;
  }
  prepared.forEach(({ entry, raw, method, body, name }, index) => {
    const central = new Uint8Array(46 + name.length);
    const view = new DataView(central.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, entry.madeBy ?? (3 << 8) | 20, true);
    view.setUint16(6, 20, true);
    view.setUint16(8, (entry.flags ?? 0) | 0x800, true);
    view.setUint16(10, method, true);
    view.setUint32(16, crc32(raw), true);
    view.setUint32(20, body.length, true);
    view.setUint32(24, entry.declaredSize ?? raw.length, true);
    view.setUint16(28, name.length, true);
    view.setUint32(38, entry.externalAttributes ?? (0o100644 << 16) >>> 0, true);
    view.setUint32(42, offsets[entry.pointAt ?? index] ?? 0, true);
    central.set(name, 46);
    centrals.push(central);
  });
  const centralSize = centrals.reduce((sum, c) => sum + c.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let position = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, position);
    position += part.length;
  }
  return out;
}

export function memoryReader(bytes: Uint8Array) {
  return {
    size: bytes.length,
    read: (offset: number, length: number) => Promise.resolve(bytes.slice(offset, offset + length)),
  };
}
