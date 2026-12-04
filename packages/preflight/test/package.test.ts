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
