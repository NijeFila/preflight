// Bundles the action into one file that the runner can start without installing anything.
import { build } from 'esbuild';
import { copyFile, writeFile } from 'node:fs/promises';

await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  legalComments: 'eof',
  logLevel: 'warning',
});
await writeFile('dist/package.json', '{ "type": "module" }\n');
await Promise.all(
  ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md'].map((name) =>
    copyFile(new URL(`../${name}`, import.meta.url), new URL(`./dist/${name}`, import.meta.url)),
  ),
);
