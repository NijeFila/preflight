import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { sourceFromDirectoryHandle } from '../src/browser/sources.js';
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
