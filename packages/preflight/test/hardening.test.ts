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
