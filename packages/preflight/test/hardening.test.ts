import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import { openZipArchive } from '../src/archive/zip-reader.js';
import { writeZip } from '../src/archive/zip-writer.js';
import { PreflightError } from '../src/errors.js';
import { openDirectory } from '../src/node/index.js';
import { createMemorySource } from '../src/source/memory.js';
import { normalizeEntryPath } from '../src/source/paths.js';
import type { ProjectSource } from '../src/source/source.js';
import { craftZip, memoryReader } from './helpers/zip.js';

const open = (bytes: Uint8Array) => openZipArchive(memoryReader(bytes), { name: 'test.zip' });

describe('entry names', () => {
  it('refuses a drive letter that appears once dot segments are removed', () => {
    expect(normalizeEntryPath('./C:/Windows/win.ini')).toEqual({ ok: false, reason: 'absolute' });
    expect(normalizeEntryPath('site/C:/x.html').ok).toBe(true);
  });

  it('refuses to write archive entries that would be unsafe or ambiguous', () => {
    const file = (path: string) => ({ path, content: new Uint8Array([1]) });
    for (const path of ['C:/Windows/evil.html', '../x', '/abs', 'a\\b', 'a//b', './a'])
      expect(() => writeZip([file(path)]), path).toThrow(PreflightError);
    expect(() => writeZip([file('a.txt'), file('a.txt')])).toThrow(PreflightError);
  });

  it('keeps a byte order mark that is part of an entry name', async () => {
    const source = await open(craftZip([{ name: '\uFEFFindex.html', data: 'x' }]));
    expect((await source.list('')).map((e) => e.name)).toEqual(['\uFEFFindex.html']);
  });

  it('leaves out entries with control characters instead of refusing the archive', async () => {
    const source = await open(
      craftZip([
        { name: 'site/index.html', data: '<h1>Site</h1>' },
        { name: 'site/Icon\r', data: '' },
      ]),
    );
    expect((await source.list('site')).map((e) => e.name)).toEqual(['index.html']);
    expect(source.issues).toContainEqual({ code: 'invalid-name', path: 'site/Icon?' });
  });

  it('reports names that differ only in Unicode normalization', async () => {
    const source = await open(
      craftZip([
        { name: 'caf\u00e9.txt', data: 'a' },
        { name: 'cafe\u0301.txt', data: 'b' },
      ]),
    );
    expect(source.issues?.map((i) => i.code)).toContain('case-collision');
  });
});

describe('central directory', () => {
  it('refuses an archive whose end record lists fewer entries than it holds', async () => {
    const bytes = craftZip([
      { name: 'index.html', data: 'x' },
      { name: '.env', data: 'SECRET=1' },
      { name: 'server.js', data: 'listen()' },
    ]);
    const end = new DataView(bytes.buffer, bytes.length - 22);
    end.setUint16(8, 1, true);
    end.setUint16(10, 1, true);
    const error = await open(bytes).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PreflightError);
    expect((error as PreflightError).code).toBe('archive-malformed');
  });

  it('refuses an archive whose central directory does not end at the end record', async () => {
    // Extractors that locate the central directory from the end record would see only the
    // second entry here, and Preflight only the first.
    const encoder = new TextEncoder();
    const bytes = writeZip([
      { path: 'index.html', content: encoder.encode('<title>Hello</title>') },
      { path: 'x/.env', content: encoder.encode('DB_PASSWORD=Sup3rS3cretValue!2024') },
    ]);
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = bytes.byteLength - 22;
    const start = data.getUint32(end + 16, true);
    const first =
      46 +
      data.getUint16(start + 28, true) +
      data.getUint16(start + 30, true) +
      data.getUint16(start + 32, true);
    data.setUint16(end + 8, 1, true);
    data.setUint16(end + 10, 1, true);
    data.setUint32(end + 12, first, true);
    data.setUint32(start + first + 42, data.getUint32(start + first + 42, true) - first, true);
    const error = await open(bytes).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'archive-malformed' });
  });

  it('opens an archive with ZIP64 end records whose end record is not saturated', async () => {
    const bytes = writeZip([{ path: 'index.html', content: new TextEncoder().encode('<p>x</p>') }]);
    const end = bytes.byteLength - 22;
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const entries = data.getUint16(end + 10, true);
    const size = data.getUint32(end + 12, true);
    const offset = data.getUint32(end + 16, true);
    // A ZIP64 end record and locator between the central directory and the end record, as some
    // writers add even when the archive does not need them.
    const record = new DataView(new ArrayBuffer(56));
    record.setUint32(0, 0x06064b50, true);
    record.setBigUint64(4, 44n, true);
    record.setUint16(12, 45, true);
    record.setUint16(14, 45, true);
    record.setBigUint64(24, BigInt(entries), true);
    record.setBigUint64(32, BigInt(entries), true);
    record.setBigUint64(40, BigInt(size), true);
    record.setBigUint64(48, BigInt(offset), true);
    const locator = new DataView(new ArrayBuffer(20));
    locator.setUint32(0, 0x07064b50, true);
    locator.setBigUint64(8, BigInt(end), true);
    locator.setUint32(16, 1, true);
    const result = new Uint8Array(bytes.byteLength + 76);
    result.set(bytes.subarray(0, end));
    result.set(new Uint8Array(record.buffer), end);
    result.set(new Uint8Array(locator.buffer), end + 56);
    result.set(bytes.subarray(end), end + 76);
    const source = await open(result);
    expect((await source.list('')).map((entry) => entry.name)).toEqual(['index.html']);
  });
});

describe('reading text', () => {
  it('reads UTF-16 text with a byte order mark', async () => {
    const token = ['gh', 'p_', 'A1b2C3d4'.repeat(4), 'E5f6'].join('');
    // Little-endian UTF-16 with a byte order mark, as Windows PowerShell 5.1 writes it.
    const text = `\uFEFFGITHUB_TOKEN=${token}\n`;
    const units = Uint16Array.from({ length: text.length }, (_, i) => text.charCodeAt(i));
    const utf16 = new Uint8Array(units.buffer);
    const report = await analyze(createMemorySource({ 'notes.txt': utf16 }));
    expect(report.findings.map((f) => f.id)).toContain('secret.token');
  });
});

describe('folder sources', () => {
  it('continues when a folder cannot be listed and says so', async () => {
    const source: ProjectSource = {
      kind: 'directory',
      name: 'site',
      list: (directory) => {
        if (directory === 'pgdata')
          return Promise.reject(new Error('EPERM: operation not permitted'));
        return Promise.resolve(
          directory === ''
            ? [
                { name: 'index.html', kind: 'file', size: 13 },
                { name: 'pgdata', kind: 'directory', size: 0 },
              ]
            : [],
        );
      },
      read: () => Promise.resolve(new TextEncoder().encode('<h1>Site</h1>')),
    };
    const report = await analyze(source);
    expect(report.inventory.files).toBe(1);
    expect(report.inventory.complete).toBe(false);
    expect(report.inventory.omissions).toContainEqual({
      reason: 'unreadable-directory',
      files: 1,
      bytes: 0,
    });
    expect(report.limitations.map((l) => l.code)).toContain('limitation.unreadable-directory');
  });

  it('reads only files it has listed', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'preflight-source-'));
    try {
      await writeFile(join(directory, 'index.html'), '<h1>Site</h1>');
      const source = await openDirectory(directory);
      await expect(source.read('index.html')).rejects.toMatchObject({ code: 'input-unreadable' });
      await source.list('');
      expect(new TextDecoder().decode(await source.read('index.html'))).toBe('<h1>Site</h1>');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
