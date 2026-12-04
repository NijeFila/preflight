import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { analyze, type AnalyzeOptions } from '../../src/analyze.js';
import { openDirectory } from '../../src/node/index.js';
import type { AppReport, Report } from '../../src/report/types.js';

export const FIXTURES = fileURLToPath(new URL('../../../../fixtures/', import.meta.url));

export async function analyzeFixture(name: string, options: AnalyzeOptions = {}): Promise<Report> {
  return analyze(await openDirectory(`${FIXTURES}${name}`), {
    now: new Date('2026-01-01T00:00:00Z'),
    ...options,
  });
}

export function appAt(report: Report, root = ''): AppReport {
  const app = report.apps.find((a) => a.root === root);
  if (!app)
    throw new Error(`No app at "${root}". Found: ${report.apps.map((a) => a.root).join(', ')}`);
  return app;
}

/** Reads a fixture into memory so tests can add or change files without touching the disk. */
export async function fixtureFiles(name: string): Promise<Record<string, Uint8Array>> {
  const root = `${FIXTURES}${name}`.replace(/\\/g, '/');
  const files: Record<string, Uint8Array> = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = `${entry.parentPath.replace(/\\/g, '/')}/${entry.name}`;
    files[full.slice(root.length + 1)] = new Uint8Array(await readFile(full));
  }
  return files;
}
