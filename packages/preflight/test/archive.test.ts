import { describe, expect, it } from 'vitest';
import { openZipArchive } from '../src/archive/zip-reader.js';
import { writeZip } from '../src/archive/zip-writer.js';
import { analyze } from '../src/analyze.js';
import { PreflightError } from '../src/errors.js';
import { normalizeEntryPath, resolveReference } from '../src/source/paths.js';
import { craftZip, memoryReader } from './helpers/zip.js';

const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

async function rejects(
  bytes: Uint8Array,
  code: PreflightError['code'],
  limits = {},
): Promise<PreflightError> {
  const error = await openZipArchive(memoryReader(bytes), { name: 'test.zip', limits }).catch(
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(PreflightError);
  expect((error as PreflightError).code).toBe(code);
  return error as PreflightError;
}

describe('path normalization', () => {
  it.each([
    ['a/b/c.txt', 'a/b/c.txt'],
    ['./a//b/./c.txt', 'a/b/c.txt'],
    ['a\\b\\c.txt', 'a/b/c.txt'],
    ['dir/', 'dir'],
  ])('accepts %s', (raw, expected) => {
    const result = normalizeEntryPath(raw);
    expect(result.ok && result.path).toBe(expected);
  });

  it.each([
    ['../etc/passwd', 'traversal'],
    ['a/../../b', 'traversal'],
    ['a/../b', 'traversal'],
    ['/etc/passwd', 'absolute'],
    ['C:/Windows/win.ini', 'absolute'],
    ['C:\\Windows', 'absolute'],
    ['bad\u0000name', 'control-character'],
    ['x'.repeat(2000), 'invalid'],
    ['', 'empty'],
  ])('rejects %s as %s', (raw, reason) => {
    const result = normalizeEntryPath(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe(reason);
  });

  it('resolves references without escaping the web root', () => {
    expect(resolveReference('site/blog/post.html', '../css/a.css', 'site')).toBe('site/css/a.css');
    expect(resolveReference('site/index.html', '/img/a.png', 'site')).toBe('site/img/a.png');
    expect(resolveReference('site/index.html', '../../secret', 'site')).toBeNull();
  });
});

describe('ZIP reading', () => {
  it('reads what the writer wrote, byte for byte', async () => {
    const source = await openZipArchive(
      memoryReader(
        writeZip([
          { path: 'index.html', content: new TextEncoder().encode('<h1>Hi</h1>') },
          {
            path: 'assets/app.js',
            content: new TextEncoder().encode('console.log(1)'.repeat(200)),
          },
          { path: 'img/logo.png', content: new Uint8Array([137, 80, 78, 71, 0, 1, 2]) },
        ]),
      ),
      { name: 'site.zip' },
    );
    expect((await source.list('')).map((e) => e.name).sort()).toEqual([
      'assets',
      'img',
      'index.html',
    ]);
    expect(text(await source.read('index.html'))).toBe('<h1>Hi</h1>');
    expect(text(await source.read('assets/app.js'))).toBe('console.log(1)'.repeat(200));
    expect([...(await source.read('img/logo.png'))]).toEqual([137, 80, 78, 71, 0, 1, 2]);
  });

  it('writes identical bytes for identical input', () => {
    const files = [
      { path: 'b.txt', content: new Uint8Array([1, 2, 3]) },
      { path: 'a.txt', content: new Uint8Array([4, 5, 6]) },
    ];
    expect(writeZip(files)).toEqual(writeZip([...files].reverse()));
  });

  it('rejects path traversal', async () => {
    const error = await rejects(craftZip([{ name: '../evil.sh', data: 'x' }]), 'archive-unsafe');
    expect(error.message).toContain('leaves the archive folder');
  });

  it('rejects absolute paths', async () => {
    await rejects(craftZip([{ name: '/etc/cron.d/x', data: 'x' }]), 'archive-unsafe');
  });

  it('rejects duplicate entries', async () => {
    await rejects(
      craftZip([
        { name: 'a.txt', data: '1' },
        { name: './a.txt', data: '2' },
      ]),
      'archive-unsafe',
    );
  });

  it('rejects overlapping entries', async () => {
    await rejects(
      craftZip([
        { name: 'a.txt', data: 'hello world' },
        { name: 'b.txt', data: 'hello world', pointAt: 0 },
      ]),
      'archive-unsafe',
    );
  });

  it('rejects archives above the size limit before parsing them', async () => {
    await rejects(craftZip([{ name: 'a.txt', data: 'x'.repeat(5000) }]), 'archive-too-large', {
      maxArchiveBytes: 100,
    });
  });

  it('rejects archives with more entries than allowed', async () => {
    const entries = Array.from({ length: 30 }, (_, i) => ({ name: `f${i}.txt`, data: 'x' }));
    await rejects(craftZip(entries), 'archive-too-large', { maxFiles: 2 });
  });

  it('rejects data that is not a ZIP archive', async () => {
    await rejects(
      new TextEncoder().encode('this is not a zip file at all, just text'),
      'archive-malformed',
    );
    await rejects(new Uint8Array(10), 'archive-malformed');
  });

  it('keeps entries with an extreme compression ratio out of the analysis', async () => {
    const zeros = new Uint8Array(4 * 1024 * 1024);
    const source = await openZipArchive(
      memoryReader(
        craftZip([
          { name: 'bomb.bin', data: zeros },
          { name: 'ok.txt', data: 'ok' },
        ]),
      ),
      { name: 'b.zip' },
    );
    expect(source.issues).toContainEqual({ code: 'suspicious-compression', path: 'bomb.bin' });
    const listing = await source.list('');
    expect(listing.find((e) => e.name === 'bomb.bin')?.kind).toBe('other');
  });

  it('stops inflating an entry that expands beyond its declared size', async () => {
    const source = await openZipArchive(
      memoryReader(craftZip([{ name: 'liar.txt', data: 'a'.repeat(100_000), declaredSize: 10 }])),
      { name: 'liar.zip' },
    );
    await expect(source.read('liar.txt')).rejects.toMatchObject({ code: 'archive-unsafe' });
  });

  it('reports symbolic links, encrypted entries and unsupported methods without reading them', async () => {
    const source = await openZipArchive(
      memoryReader(
        craftZip([
          {
            name: 'link',
            data: '/etc/passwd',
            method: 0,
            externalAttributes: (0o120777 << 16) >>> 0,
          },
          { name: 'secret.txt', data: 'x', method: 0, flags: 1 },
          { name: 'old.txt', data: 'x', method: 14 },
        ]),
      ),
      { name: 'mixed.zip' },
    );
    expect(source.issues?.map((i) => i.code).sort()).toEqual([
      'encrypted-entry',
      'symlink',
      'unsupported-compression',
    ]);
    const report = await analyze(source);
    expect(report.findings.map((f) => f.id)).toEqual(
      expect.arrayContaining(['archive.symlink', 'archive.unreadable-entry']),
    );
  });

  it('reports names that differ only in letter case', async () => {
    const source = await openZipArchive(
      memoryReader(
        craftZip([
          { name: 'Logo.png', data: '1' },
          { name: 'logo.png', data: '2' },
        ]),
      ),
      { name: 'c.zip' },
    );
    expect(source.issues).toContainEqual({ code: 'case-collision', path: 'logo.png' });
  });

  it('detects a corrupted entry by its checksum', async () => {
    const bytes = craftZip([{ name: 'a.txt', data: 'hello', method: 0 }]);
    bytes[30 + 'a.txt'.length] = 'j'.charCodeAt(0);
    const source = await openZipArchive(memoryReader(bytes), { name: 'x.zip' });
    await expect(source.read('a.txt')).rejects.toMatchObject({ code: 'archive-malformed' });
  });

  it('analyzes a project wrapped in a single folder', async () => {
    const zip = writeZip([
      {
        path: 'my-site/index.html',
        content: new TextEncoder().encode('<html lang="en"><title>x</title></html>'),
      },
      { path: 'my-site/style.css', content: new TextEncoder().encode('body{}') },
    ]);
    const report = await analyze(await openZipArchive(memoryReader(zip), { name: 'my-site.zip' }));
    expect(report.apps).toHaveLength(1);
    expect(report.apps[0]?.root).toBe('my-site');
    expect(report.apps[0]?.role).toBe('static-site');
  });
});
