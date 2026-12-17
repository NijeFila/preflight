import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import { openZipArchive } from '../src/archive/zip-reader.js';
import { buildPackage, planPackage, sha256 } from '../src/package/package.js';
import { createMemorySource } from '../src/source/memory.js';
import { openDirectory } from '../src/node/index.js';
import { FIXTURES, fixtureFiles } from './helpers/fixtures.js';
import { memoryReader } from './helpers/zip.js';

async function fixtureSource(name: string) {
  const source = await openDirectory(`${FIXTURES}${name}`);
  return { source, report: await analyze(source) };
}

describe('deployment package', () => {
  it('includes the site, keeps hosting files and leaves development files out', async () => {
    const { source, report } = await fixtureSource('build-output');
    const plan = await planPackage(source, report);
    expect(plan.blocked).toBeNull();
    expect(plan.confidence).toBe('high');
    const paths = plan.files.map((f) => f.path);
    expect(paths).toContain('index.html');
    expect(paths).toContain('.htaccess');
    expect(paths).toContain('.well-known/security.txt');
    expect(paths).toEqual([...paths].sort());
    const maps = plan.excluded.filter((e) => e.reason === 'source-map');
    expect(maps.length).toBeGreaterThan(0);
    expect(maps.every((e) => e.optional)).toBe(true);
  });

  it('puts an optional exclusion back on request', async () => {
    const { source, report } = await fixtureSource('build-output');
    const map = (await planPackage(source, report)).excluded.find((e) => e.reason === 'source-map');
    const plan = await planPackage(source, report, { include: [map?.path ?? ''] });
    expect(plan.files.map((f) => f.path)).toContain(map?.path);
  });

  it('builds byte-identical archives and a manifest that matches them', async () => {
    const { source, report } = await fixtureSource('build-output');
    const plan = await planPackage(source, report);
    const first = await buildPackage(source, plan, report, {
      now: new Date('2026-01-01T00:00:00Z'),
    });
    const second = await buildPackage(source, plan, report, {
      now: new Date('2027-06-01T12:00:00Z'),
    });
    expect(second.sha256).toBe(first.sha256);
    expect(second.zip).toEqual(first.zip);
    expect(first.sha256).toBe(await sha256(first.zip));
    expect(first.manifest.archive).toMatchObject({
      size: first.zip.byteLength,
      sha256: first.sha256,
    });
    expect(first.manifest.files.map((f) => f.path)).toEqual(plan.files.map((f) => f.path));

    const unpacked = await openZipArchive(memoryReader(first.zip), { name: 'package.zip' });
    for (const file of first.manifest.files) {
      expect(await sha256(await unpacked.read(file.path))).toBe(file.sha256);
    }
    expect(first.manifest.notes.length).toBeGreaterThan(0);
  });

  it('packages the build folder of a source project', async () => {
    const { source, report } = await fixtureSource('react-vite');
    const plan = await planPackage(source, report);
    expect(plan.root).toBe('dist');
    expect(plan.files.map((f) => f.path)).toContain('index.html');
    expect(plan.warnings.map((w) => w.code)).toContain('package.warning.spa-fallback');
  });

  it('removes stray files from a static site', async () => {
    const { source, report } = await fixtureSource('static-broken');
    const plan = await planPackage(source, report);
    const reasons = Object.fromEntries(plan.excluded.map((e) => [e.path, e.reason]));
    expect(reasons).toMatchObject({
      'index.html.bak': 'backup',
      'backup.sql': 'database-dump',
      '.DS_Store': 'system-file',
    });
    expect(plan.warnings.map((w) => w.code)).toContain('package.warning.localhost');
  });

  it('excludes secret-bearing files beyond the report location limit', async () => {
    const token = 'ghp_' + 'Ab12'.repeat(9);
    const files: Record<string, string> = { 'index.html': '<h1>Site</h1>' };
    for (let index = 0; index < 25; index++)
      files[`app-${index}.js`] = `export const key = '${token}';`;
    const source = createMemorySource(files, 'site');
    const report = await analyze(source);
    const finding = report.findings.find((entry) => entry.id === 'secret.token');
    expect(finding?.occurrences).toBe(25);
    expect(finding?.locations).toHaveLength(20);

    const plan = await planPackage(source, report);
    expect(plan.files.map((file) => file.path)).toEqual(['index.html']);
    expect(plan.excluded.filter((entry) => entry.reason === 'secret-finding')).toHaveLength(25);
  });

  it('excludes later secret-bearing files when one file fills the report locations', async () => {
    const token = 'ghp_' + 'Ab12'.repeat(9);
    const source = createMemorySource({
      'index.html': '<h1>Site</h1>',
      'a.js': Array.from({ length: 20 }, () => `console.log('${token}');`).join('\n'),
      'b.js': `console.log('${token}');`,
    });
    const report = await analyze(source);
    expect(report.findings.find((entry) => entry.id === 'secret.token')?.locations).toHaveLength(
      20,
    );
    const plan = await planPackage(source, report);
    expect(plan.files.map((file) => file.path)).toEqual(['index.html']);
  });

  it('keeps secret exclusions when findings are filtered and cannot restore them with include', async () => {
    const token = 'ghp_' + 'Ab12'.repeat(9);
    const source = createMemorySource({
      'index.html': '<h1>Site</h1>',
      'app.js': `console.log('${token}');`,
    });
    const report = await analyze(source);
    report.findings = [];
    const plan = await planPackage(source, report, { include: ['app.js'] });
    expect(plan.files.map((file) => file.path)).toEqual(['index.html']);
    expect(plan.excluded).toContainEqual({
      path: 'app.js',
      reason: 'secret-finding',
      optional: false,
    });
    const built = await buildPackage(source, plan, report);
    const unpacked = await openZipArchive(memoryReader(built.zip), { name: 'site.zip' });
    expect((await unpacked.list('')).map((file) => file.name)).toEqual(['index.html']);
  });

  it('records what was checked and refuses a file that changed since', async () => {
    const page = '<!doctype html><html lang="en"><head><title>A</title></head></html>';
    const source = createMemorySource({ 'index.html': page });
    const report = await analyze(source);
    const plan = await planPackage(source, report);
    expect(plan.files).toEqual([
      {
        path: 'index.html',
        size: page.length,
        sha256: await sha256(new TextEncoder().encode(page)),
      },
    ]);
    const changed = createMemorySource({ 'index.html': page.replace('A', 'B') });
    await expect(buildPackage(changed, plan, report)).rejects.toThrow(
      '"index.html" changed after it was checked',
    );
  });

  it('refuses projects that need a server', async () => {
    const { source, report } = await fixtureSource('nextjs-runtime');
    const plan = await planPackage(source, report, { app: '' });
    expect(plan.blocked?.code).toBe('package.blocked.server');
    await expect(buildPackage(source, plan, report)).rejects.toMatchObject({
      code: 'options-invalid',
    });
  });

  it('refuses a project that has not been built', async () => {
    const { source, report } = await fixtureSource('angular');
    const plan = await planPackage(source, report, { app: '' });
    expect(plan.blocked?.code).toBe('package.blocked.no-output');
  });

  it('writes the manifest in the requested language', async () => {
    const source = createMemorySource(await fixtureFiles('build-output'), 'site');
    const report = await analyze(source);
    const built = await buildPackage(source, await planPackage(source, report), report, {
      locale: 'sr',
    });
    expect(built.manifest.notes[0]).toMatch(/Preflight/);
    expect(built.manifest.notes.join(' ')).toMatch(/paket/);
  });
});
