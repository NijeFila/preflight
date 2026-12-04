import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import type { FrameworkId } from '../src/report/types.js';
import { createMemorySource } from '../src/source/memory.js';
import { analyzeFixture, appAt } from './helpers/fixtures.js';

interface Expectation {
  fixture: string;
  primary: FrameworkId | null;
  execution: 'none' | 'per-request' | 'persistent' | 'unknown';
  category: string | null;
  output?: string | null;
}

const CASES: Expectation[] = [
  { fixture: 'static-html', primary: 'static-html', execution: 'none', category: 'static' },
  { fixture: 'build-output', primary: 'static-html', execution: 'none', category: 'static' },
  {
    fixture: 'react-vite',
    primary: 'react',
    execution: 'none',
    category: 'static',
    output: 'dist',
  },
  {
    fixture: 'vue-cli-hash',
    primary: 'vue',
    execution: 'none',
    category: 'static',
    output: 'dist',
  },
  {
    fixture: 'angular',
    primary: 'angular',
    execution: 'none',
    category: 'static',
    output: 'dist/storefront/browser',
  },
  { fixture: 'astro', primary: 'astro', execution: 'none', category: 'static', output: 'dist' },
  {
    fixture: 'sveltekit-static',
    primary: 'sveltekit',
    execution: 'none',
    category: 'static',
    output: 'build',
  },
  {
    fixture: 'nextjs-static-export',
    primary: 'nextjs',
    execution: 'none',
    category: 'static',
    output: 'out',
  },
  {
    fixture: 'eleventy',
    primary: 'eleventy',
    execution: 'none',
    category: 'static',
    output: '_site',
  },
  { fixture: 'hugo', primary: 'hugo', execution: 'none', category: 'static', output: 'public' },
  { fixture: 'jekyll', primary: 'jekyll', execution: 'none', category: 'static', output: '_site' },
  { fixture: 'nextjs-runtime', primary: 'nextjs', execution: 'persistent', category: 'node' },
  { fixture: 'nuxt-ssr', primary: 'nuxt', execution: 'persistent', category: 'node' },
  { fixture: 'gatsby', primary: 'gatsby', execution: 'persistent', category: 'node' },
  { fixture: 'node-express', primary: 'express', execution: 'persistent', category: 'node' },
  { fixture: 'nestjs', primary: 'nestjs', execution: 'persistent', category: 'node' },
  { fixture: 'laravel', primary: 'laravel', execution: 'per-request', category: 'php' },
  { fixture: 'symfony', primary: 'symfony', execution: 'per-request', category: 'php' },
  { fixture: 'wordpress', primary: 'wordpress', execution: 'per-request', category: 'shared' },
  { fixture: 'php-plain', primary: 'php', execution: 'per-request', category: 'shared' },
  { fixture: 'python-django', primary: 'django', execution: 'persistent', category: 'python' },
  { fixture: 'python-fastapi', primary: 'fastapi', execution: 'persistent', category: 'python' },
  { fixture: 'flask', primary: 'flask', execution: 'persistent', category: 'python' },
  { fixture: 'go-gin', primary: 'gin', execution: 'persistent', category: 'managed' },
  { fixture: 'rust-axum', primary: 'axum', execution: 'persistent', category: 'managed' },
  { fixture: 'docker-app', primary: 'docker', execution: 'persistent', category: 'container' },
];

describe('framework detection and hosting category', () => {
  it('includes folders whose names also exist on Object.prototype', async () => {
    const report = await analyze(
      createMemorySource({
        'index.html': '<html lang="en"><title>Site</title></html>',
        'constructor/page.html': '<title>Constructor</title>',
        'toString/page.html': '<title>String</title>',
        '__proto__/page.html': '<title>Prototype</title>',
        'node_modules/dependency.js': 'ignored',
      }),
    );
    expect(report.inventory.files).toBe(4);
    expect(report.inventory.skippedDirectories).toEqual([
      { path: 'node_modules', reason: 'dependencies' },
    ]);
  });

  it.each(CASES)('$fixture', async ({ fixture, primary, execution, category, output }) => {
    const report = await analyzeFixture(fixture);
    const app = appAt(report);
    expect(app.primary).toBe(primary);
    expect(app.server.execution).toBe(execution);
    expect(report.recommendations.find((r) => r.app === '')?.category ?? null).toBe(category);
    if (output !== undefined) expect(app.build.outputDir).toBe(output);
  });

  it('caps confidence below high when only dependencies point to a framework', async () => {
    const report = await analyzeFixture('ambiguous');
    const app = appAt(report);
    for (const framework of app.frameworks) expect(framework.confidence).not.toBe('high');
    expect(app.ambiguities.length).toBeGreaterThan(0);
    expect(report.recommendations.filter((r) => r.category !== null)).toHaveLength(0);
  });

  it('says what is missing instead of guessing', async () => {
    const report = await analyzeFixture('incomplete');
    const app = appAt(report);
    expect(app.primary).toBeNull();
    expect(app.role).toBe('unknown');
    expect(app.missing.length).toBeGreaterThan(0);
    expect(report.project.kind).toBe('unrecognized');
  });

  it('finds each application in a monorepo and leaves libraries out', async () => {
    const report = await analyzeFixture('monorepo');
    expect(report.project.kind).toBe('monorepo');
    expect(appAt(report).role).toBe('workspace');
    expect(appAt(report, 'apps/api').primary).toBe('fastify');
    expect(appAt(report, 'apps/web').routing.spaFallback).toBe('required');
    expect(appAt(report, 'apps/docs').primary).toBe('astro');
    expect(appAt(report, 'packages/ui').role).toBe('library');
    const categories = Object.fromEntries(report.recommendations.map((r) => [r.app, r.category]));
    expect(categories).toEqual({ 'apps/api': 'node', 'apps/docs': 'static', 'apps/web': 'static' });
  });

  it('returns the same report for the same input', async () => {
    const first = await analyzeFixture('laravel');
    const second = await analyzeFixture('laravel');
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

describe('runtime and deployment facts', () => {
  it('separates build-time Node from request-time PHP in Laravel', async () => {
    const app = appAt(await analyzeFixture('laravel'));
    expect(app.runtimes).toContainEqual(
      expect.objectContaining({ runtime: 'php', phase: 'runtime', range: '^8.2' }),
    );
    expect(app.runtimes).toContainEqual(
      expect.objectContaining({ runtime: 'node', phase: 'build' }),
    );
    expect(app.webRoot).toBe('public');
    const kinds = app.requirements.map((r) => r.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        'scheduled-tasks',
        'background-workers',
        'url-rewrites',
        'writable-storage',
      ]),
    );
    expect(
      app.requirements.filter((r) => r.kind === 'php-extension').map((r) => r.extension),
    ).toContain('mbstring');
  });

  it('reads the WordPress version and its database', async () => {
    const app = appAt(await analyzeFixture('wordpress'));
    expect(app.frameworks.find((f) => f.id === 'wordpress')?.version).toBe('6.7.1');
    expect(app.services.map((s) => s.engine)).toContain('mysql');
  });

  it('lists the server features that block a static Next.js export', async () => {
    const app = appAt(await analyzeFixture('nextjs-runtime'));
    const kinds = new Set(app.routing.serverRoutes.map((r) => r.kind));
    expect([...kinds]).toEqual(
      expect.arrayContaining(['route-handler', 'server-action', 'middleware']),
    );
    expect(app.static.status).toBe('not-possible');
    expect(app.environment.variables.map((v) => v.name)).toContain('DATABASE_URL');
  });

  it('records WebSockets, workers and databases for a FastAPI service', async () => {
    const app = appAt(await analyzeFixture('python-fastapi'));
    const kinds = app.requirements.map((r) => r.kind);
    expect(kinds).toEqual(expect.arrayContaining(['websockets', 'background-workers']));
    expect(app.services.map((s) => s.engine).sort()).toEqual(['postgresql', 'redis']);
    expect(app.runtimes).toContainEqual(
      expect.objectContaining({ runtime: 'python', range: '>=3.11' }),
    );
  });

  it('uses the compiler as the build runtime for Go and Rust', async () => {
    for (const [fixture, runtime] of [
      ['go-gin', 'go'],
      ['rust-axum', 'rust'],
    ] as const) {
      const app = appAt(await analyzeFixture(fixture));
      expect(app.requirements.find((r) => r.kind === 'build-step')?.runtime).toBe(runtime);
    }
  });

  it('notices a hard-coded port', async () => {
    const report = await analyzeFixture('nestjs');
    expect(report.findings.map((f) => f.id)).toContain('deploy.fixed-port');
  });

  it('does not ask for a server rewrite with hash routing', async () => {
    const app = appAt(await analyzeFixture('vue-cli-hash'));
    expect(app.routing.spaFallback).toBe('not-required');
  });

  it('reads container services from compose', async () => {
    const app = appAt(await analyzeFixture('docker-app'));
    expect(app.services.map((s) => s.engine).sort()).toEqual(['postgresql', 'redis']);
  });

  it('finds the deliberate mistakes in the broken static site', async () => {
    const report = await analyzeFixture('static-broken');
    expect(report.findings.map((f) => f.id).sort()).toEqual(
      [
        'deploy.broken-reference',
        'deploy.case-mismatch',
        'deploy.localhost-url',
        'exposure.backup-file',
        'exposure.database-dump',
        'exposure.dev-files',
        'exposure.phpinfo',
        'exposure.source-map',
        'seo.missing-description',
        'seo.noindex',
      ].sort(),
    );
  });

  it('reports nothing for the clean static site', async () => {
    const report = await analyzeFixture('static-html');
    expect(report.findings).toEqual([]);
  });
});
