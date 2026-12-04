import { writeZip, type ZipInput } from '@nijefila/preflight';
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repository = path.resolve(here, '../../../..');

export const FIXTURES_DIR = path.join(repository, 'fixtures');

/** ZIP files built from the repository fixtures, written before the tests run. */
export const ZIP_DIR = path.resolve(here, '../../test-results/zips');

export const FIXTURE_ZIPS = [
  'react-vite',
  'static-broken',
  'nextjs-runtime',
  'build-output',
  'monorepo',
] as const;
export type FixtureZip = (typeof FIXTURE_ZIPS)[number] | 'large' | 'invalid';

export function zipPath(name: FixtureZip): string {
  return path.join(ZIP_DIR, `${name}.zip`);
}

async function collect(directory: string, prefix = ''): Promise<ZipInput[]> {
  const files: ZipInput[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await collect(full, relative)));
    else if (entry.isFile())
      files.push({ path: relative, content: new Uint8Array(await readFile(full)) });
  }
  return files;
}

/** A project with thousands of small files, large enough that analysis takes a while. */
function largeProject(count: number): ZipInput[] {
  const encoder = new TextEncoder();
  const files: ZipInput[] = [
    {
      path: 'package.json',
      content: encoder.encode(
        JSON.stringify({
          name: 'large',
          private: true,
          scripts: { build: 'vite build' },
          dependencies: { react: '^19.0.0' },
          devDependencies: { vite: '^7.0.0' },
        }),
      ),
    },
    {
      path: 'index.html',
      content: encoder.encode(
        '<!doctype html><html lang="en"><head><title>Large</title></head><body><script type="module" src="/src/main.js"></script></body></html>',
      ),
    },
  ];
  for (let i = 0; i < count; i++) {
    const lines = Array.from(
      { length: 40 },
      (_, line) => `export const value${line} = 'module ${i} line ${line} ${'x'.repeat(40)}';`,
    );
    files.push({
      path: `src/modules/group-${i % 50}/module-${i}.js`,
      content: encoder.encode(lines.join('\n')),
    });
  }
  return files;
}

export async function writeFixtureZips(): Promise<void> {
  await mkdir(ZIP_DIR, { recursive: true });
  for (const name of FIXTURE_ZIPS) {
    const files = await collect(path.join(FIXTURES_DIR, name));
    await writeFile(zipPath(name), writeZip(files));
  }
  await writeFile(zipPath('large'), writeZip(largeProject(6000)));
  // Random bytes with a .zip name: not an archive at all.
  await writeFile(zipPath('invalid'), randomBytes(4096));
}
