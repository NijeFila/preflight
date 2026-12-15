import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { analyze } from '../src/analyze.js';
import { readDrop, sourceFromDirectoryHandle, sourceFromFiles } from '../src/browser/sources.js';
import { openDirectory } from '../src/node/index.js';

describe('directory sources', () => {
  it('lists and reads names that begin with two dots without leaving the root', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'preflight-source-'));
    try {
      await writeFile(join(directory, '..draft.js'), 'export const draft = true;');
      const source = await openDirectory(directory);
      expect(await source.list('')).toEqual([{ name: '..draft.js', kind: 'file', size: 26 }]);
      expect(new TextDecoder().decode(await source.read('..draft.js'))).toBe(
        'export const draft = true;',
      );
      await expect(source.list('..')).rejects.toMatchObject({ code: 'input-unreadable' });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('refuses a browser file that grew after listing before reading its bytes', async () => {
    const original = new File(['small'], 'app.js');
    const changed = new File(['larger file content'], 'app.js');
    const read = vi.spyOn(changed, 'arrayBuffer');
    const handle = {
      name: 'site',
      async *values() {
        yield await Promise.resolve({
          kind: 'file',
          name: 'app.js',
          getFile: vi.fn().mockResolvedValueOnce(original).mockResolvedValue(changed),
        });
      },
    } as unknown as FileSystemDirectoryHandle;
    const source = sourceFromDirectoryHandle(handle);
    expect(await source.list('')).toEqual([{ name: 'app.js', kind: 'file', size: 5 }]);
    await expect(source.read('app.js')).rejects.toMatchObject({ code: 'input-unreadable' });
    expect(read).not.toHaveBeenCalled();
  });

  it('reads a browser file when its listed size is unchanged', async () => {
    const file = new File(['small'], 'app.js');
    const handle = {
      name: 'site',
      async *values() {
        yield await Promise.resolve({
          kind: 'file',
          name: 'app.js',
          getFile: () => Promise.resolve(file),
        });
      },
    } as unknown as FileSystemDirectoryHandle;
    const source = sourceFromDirectoryHandle(handle);
    await source.list('');
    expect(new TextDecoder().decode(await source.read('app.js'))).toBe('small');
  });
});

describe('dropped folders', () => {
  type FakeEntry = FileSystemFileEntry | FileSystemDirectoryEntry;

  function file(name: string): FakeEntry {
    return {
      isFile: true,
      isDirectory: false,
      name,
      file: (resolve: (file: File) => void) => resolve(new File(['x'], name)),
    } as unknown as FileSystemFileEntry;
  }

  function folder(name: string, children: FakeEntry[]): FakeEntry {
    return {
      isFile: false,
      isDirectory: true,
      name,
      createReader: () => {
        let done = false;
        return {
          readEntries: (resolve: (entries: FakeEntry[]) => void) => {
            resolve(done ? [] : children);
            done = true;
          },
        };
      },
    } as unknown as FileSystemDirectoryEntry;
  }

  function drop(root: FakeEntry): DataTransfer {
    return {
      items: [{ kind: 'file', webkitGetAsEntry: () => root, getAsFile: () => null }],
    } as unknown as DataTransfer;
  }

  it('skips the same folders as the analysis and stops after the file limit', async () => {
    const many = Array.from({ length: 50 }, (_, i) => file(`page-${i}.html`));
    const root = folder('site', [
      file('index.html'),
      folder('coverage', [file('lcov.info')]),
      folder('pages', many),
    ]);
    const result = await readDrop(drop(root), undefined, { maxFiles: 10 });
    expect(result.kind).toBe('files');
    if (result.kind !== 'files') return;
    expect(result.selection.skipped).toEqual(['coverage']);
    expect(result.selection.files.length).toBe(11);
  });

  it('reports folders nested deeper than the limit', async () => {
    const root = folder('site', [
      file('index.html'),
      folder('a', [folder('b', [folder('c', [file('deep.html')])])]),
    ]);
    const result = await readDrop(drop(root), undefined, { maxDepth: 2 });
    if (result.kind !== 'files') throw new Error('expected files');
    expect(result.selection.files.map((f) => f.path)).toEqual(['index.html']);
    const report = await analyze(sourceFromFiles(result.selection), { limits: { maxDepth: 2 } });
    expect(report.inventory.complete).toBe(false);
    expect(report.inventory.omissions.map((o) => o.reason)).toContain('max-depth');
  });
});
