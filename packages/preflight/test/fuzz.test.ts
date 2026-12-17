import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import { openZipArchive } from '../src/archive/zip-reader.js';
import { writeZip } from '../src/archive/zip-writer.js';
import { isPreflightError } from '../src/errors.js';
import type { Limits } from '../src/limits.js';
import type { ProjectSource } from '../src/source/source.js';
import { memoryReader } from './helpers/zip.js';

/** A small seeded generator (mulberry32), so a failing case can be replayed from its seed. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const encoder = new TextEncoder();
const ARCHIVE = writeZip([
  {
    path: 'index.html',
    content: encoder.encode(
      '<!doctype html><html lang="en"><head><title>Site</title></head><body><script src="app.js"></script></body></html>',
    ),
  },
  { path: 'app.js', content: encoder.encode('const api = "/api/items";\n'.repeat(200)) },
  { path: 'data.json', content: encoder.encode(`[${'{"id":1,"name":"item"},'.repeat(4000)}{}]`) },
  { path: 'assets/logo.png', content: new Uint8Array(512).map((_, i) => (i * 7) % 251) },
  {
    path: 'package.json',
    content: encoder.encode(
      JSON.stringify({
        name: 'site',
        scripts: { build: 'vite build' },
        devDependencies: { vite: '^6.0.0' },
      }),
    ),
  },
]);
const SIGNATURES = [0x04034b50, 0x02014b50, 0x06054b50];
const HEADERS = [...ARCHIVE.keys()]
  .slice(0, -3)
  .filter((offset) => SIGNATURES.includes(new DataView(ARCHIVE.buffer).getUint32(offset, true)));
const EXTREMES = [0, 1, 0x7f, 0xff, 0x7fff, 0xffff, 0x7fffffff, 0xffffffff];

function mutate(bytes: Uint8Array, random: () => number): Uint8Array {
  const pick = (count: number): number => Math.floor(random() * count);
  const kind = pick(4);
  if (kind === 0) {
    const copy = bytes.slice();
    for (let i = 1 + pick(8); i > 0; i--) copy[pick(copy.length)] = pick(256);
    return copy;
  }
  if (kind === 1) return bytes.slice(0, pick(bytes.length));
  if (kind === 2 && bytes.length >= 4) {
    const copy = bytes.slice();
    const at = Math.min((HEADERS[pick(HEADERS.length)] ?? 0) + pick(46), copy.length - 4);
    const value = EXTREMES[pick(EXTREMES.length)] ?? 0;
    const view = new DataView(copy.buffer);
    if (random() < 0.5) view.setUint16(at, value & 0xffff, true);
    else view.setUint32(at, value, true);
    return copy;
  }
  const start = pick(bytes.length);
  const slice = bytes.slice(start, start + 1 + pick(64));
  const at = pick(bytes.length);
  const copy = new Uint8Array(bytes.length + slice.length);
  copy.set(bytes.subarray(0, at));
  copy.set(slice, at);
  copy.set(bytes.subarray(at), at + slice.length);
  return copy;
}

/** Lists and reads everything, then analyzes the archive; only Preflight's own errors may occur. */
async function exercise(bytes: Uint8Array, limits: Partial<Limits> = {}): Promise<void> {
  const expected = (error: unknown): void => {
    if (!isPreflightError(error)) throw error;
  };
  let source: ProjectSource;
  try {
    source = await openZipArchive(memoryReader(bytes), { name: 'site.zip' });
  } catch (error) {
    expected(error);
    return;
  }
  const folders = [''];
  for (const folder of folders) {
    for (const entry of await source.list(folder)) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.kind === 'directory') folders.push(path);
      if (entry.kind !== 'file') continue;
      try {
        expect((await source.read(path)).byteLength).toBeLessThanOrEqual(entry.size);
      } catch (error) {
        expected(error);
      }
    }
  }
  await analyze(source, { limits }).catch(expected);
}

describe('corrupted archives', () => {
  it('opens, reads and analyzes damaged archives without failing in unexpected ways', async () => {
    await exercise(ARCHIVE);
    for (let seed = 1; seed <= 1500; seed++) {
      const random = generator(seed);
      let bytes = ARCHIVE;
      for (let round = 1 + Math.floor(random() * 3); round > 0; round--)
        bytes = mutate(bytes, random);
      // Every other case uses a small text limit, so files above it are read in parts.
      await exercise(bytes, seed % 2 ? {} : { maxTextFileBytes: 64 }).catch((error: unknown) => {
        throw new Error(`Seed ${seed}: ${error instanceof Error ? error.message : String(error)}`, {
          cause: error,
        });
      });
    }
  });
});
