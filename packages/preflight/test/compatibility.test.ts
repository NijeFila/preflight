import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import { BUILTIN_PROFILES } from '../src/compat/builtin.js';
import { evaluateApp, evaluateCompatibility } from '../src/compat/evaluate.js';
import { parseProfile, validateProfile, type HostingProfile } from '../src/compat/profile.js';
import { matchingVersions } from '../src/compat/version-range.js';
import { createMemorySource } from '../src/source/memory.js';
import { analyzeFixture, appAt } from './helpers/fixtures.js';

function profile(overrides: Partial<HostingProfile>): HostingProfile {
  return { schemaVersion: 1, id: 'test', name: 'Test hosting', ...overrides };
}

describe('version ranges', () => {
  it.each([
    ['^8.2', ['7.4', '8.1', '8.2', '8.3', '8.4'], 'composer', ['8.2', '8.3', '8.4']],
    ['>=8.2 <8.4', ['8.1', '8.2', '8.3', '8.4'], 'composer', ['8.2', '8.3']],
    ['^7.4 || ^8.0', ['7.3', '7.4', '8.0', '8.3'], 'composer', ['7.4', '8.0', '8.3']],
    ['>=20.9', ['18', '20', '22', '24'], 'npm', ['20', '22', '24']],
    ['20.x', ['18', '20', '22'], 'npm', ['20']],
    ['^22', ['20', '22', '24'], 'npm', ['22']],
    ['18 - 20', ['16', '18', '20', '22'], 'npm', ['18', '20']],
    ['>=3.11', ['3.9', '3.10', '3.11', '3.12', '3.13'], 'pep440', ['3.11', '3.12', '3.13']],
    ['==3.12.*', ['3.11', '3.12', '3.13'], 'pep440', ['3.12']],
    ['~=3.11', ['3.10', '3.11', '3.12', '4.0'], 'pep440', ['3.11', '3.12']],
    ['>=3.10,<3.13', ['3.9', '3.10', '3.12', '3.13'], 'pep440', ['3.10', '3.12']],
    ['>=3.10,<3.13,!=3.11.*', ['3.10', '3.11', '3.12'], 'pep440', ['3.10', '3.12']],
    ['>=8.1 !=8.2.*', ['8.1', '8.2', '8.3'], 'composer', ['8.1', '8.3']],
    ['!=8.2.15', ['8.2.14', '8.2.15', '8.2.16'], 'composer', ['8.2.14', '8.2.16']],
    ['!=3.11.0', ['3.11', '3.11.0', '3.11.1'], 'pep440', ['3.11', '3.11.1']],
    ['>=3.10,<3.13,!=3.10.*,!=3.12.*', ['3.10', '3.11', '3.12'], 'pep440', ['3.11']],
    // A partial version after > means "above 3.8.0" in PEP 440 and Composer, but ">=3.9" in npm.
    ['>3.8', ['3.8', '3.9'], 'pep440', ['3.8', '3.9']],
    ['>8.1', ['8.1', '8.2'], 'composer', ['8.1', '8.2']],
    ['>3.8', ['3.8', '3.9'], 'npm', ['3.9']],
  ] as const)('%s against %j (%s)', (range, available, flavor, expected) => {
    expect(matchingVersions(range, available, flavor)).toEqual(expected);
  });

  it('returns null for ranges it cannot read, so the result is "unknown" and not "unmet"', () => {
    expect(matchingVersions('lts/*', ['20', '22'], 'npm')).toBeNull();
    expect(matchingVersions('dev-main', ['8.2'], 'composer')).toBeNull();
    expect(matchingVersions('!=20', ['20', '22'], 'npm')).toBeNull();
  });

  it('counts a version line as matching when any release in it can satisfy the range', () => {
    expect(matchingVersions('>=20.19', ['20', '22'], 'npm')).toEqual(['20', '22']);
    expect(matchingVersions('>=8.2.15', ['8.2', '8.3'], 'composer')).toEqual(['8.2', '8.3']);
  });
});

describe('compatibility verdicts', () => {
  it('rejects a Node server on static hosting and explains why', async () => {
    const report = await analyzeFixture('nextjs-runtime');
    const [result] = evaluateCompatibility(report, BUILTIN_PROFILES.static);
    expect(result?.verdict).toBe('incompatible');
    const unmet = result?.checks.filter((c) => c.status === 'unmet') ?? [];
    expect(unmet.length).toBeGreaterThan(0);
    expect(unmet.every((c) => c.reason.message.length > 0)).toBe(true);
  });

  it('asks for changes when an SPA needs a rewrite on Apache hosting', async () => {
    const app = appAt(await analyzeFixture('react-vite'));
    const result = evaluateApp(app, BUILTIN_PROFILES.shared);
    expect(result.verdict).toBe('compatible-with-changes');
    const spa = result.checks.find((c) => c.requirement === 'spa-fallback');
    expect(spa?.status).toBe('change-required');
    expect(spa?.changes.length).toBeGreaterThan(0);
  });

  it('finds a PHP version mismatch', async () => {
    const app = appAt(await analyzeFixture('laravel'));
    const old = profile({
      static: { supported: true },
      runtimes: { php: { supported: true, versions: ['7.4', '8.1'] } },
    });
    const result = evaluateApp(app, old);
    expect(result.verdict).toBe('incompatible');
    expect(result.checks.find((c) => c.requirement === 'runtime:php')?.status).toBe('unmet');
    const current = profile({
      static: { supported: true },
      runtimes: { php: { supported: true, versions: ['8.2', '8.3'] } },
    });
    expect(
      evaluateApp(app, current).checks.find((c) => c.requirement === 'runtime:php')?.status,
    ).toBe('met');
  });

  it('reports missing PHP extensions only when the profile lists them', async () => {
    const app = appAt(await analyzeFixture('laravel'));
    const listed = evaluateApp(
      app,
      profile({
        runtimes: { php: { supported: true, versions: ['8.3'], extensions: ['ctype', 'curl'] } },
      }),
    );
    expect(listed.checks.find((c) => c.requirement.startsWith('php-extension'))?.status).toBe(
      'unmet',
    );
    const unlisted = evaluateApp(
      app,
      profile({ runtimes: { php: { supported: true, versions: ['8.3'] } } }),
    );
    expect(unlisted.checks.find((c) => c.requirement.startsWith('php-extension'))?.status).not.toBe(
      'unmet',
    );
  });

  it('never calls a project incompatible because of something the profile does not state', async () => {
    const app = appAt(await analyzeFixture('python-fastapi'));
    const result = evaluateApp(app, profile({}));
    expect(result.verdict).toBe('insufficient-information');
    expect(result.checks.some((c) => c.status === 'unmet')).toBe(false);
  });

  it('accepts a container platform for a project that only has a Dockerfile', async () => {
    const app = appAt(await analyzeFixture('docker-app'));
    expect(evaluateApp(app, BUILTIN_PROFILES.container).verdict).not.toBe('incompatible');
    expect(evaluateApp(app, BUILTIN_PROFILES.shared).verdict).toBe('incompatible');
  });

  it('accepts static files everywhere that serves static files', async () => {
    const app = appAt(await analyzeFixture('static-html'));
    for (const id of ['static', 'shared', 'php', 'node', 'vps'] as const) {
      expect(evaluateApp(app, BUILTIN_PROFILES[id]).verdict).not.toBe('incompatible');
    }
  });

  it('rejects a server on hosting that states it runs no long-running processes', async () => {
    const app = appAt(await analyzeFixture('node-express'));
    const result = evaluateApp(
      app,
      profile({ static: { supported: true }, processes: { persistent: false } }),
    );
    expect(result.verdict).toBe('incompatible');
  });

  it('does not say processes are unsupported when only the language is unknown', async () => {
    const app = appAt(await analyzeFixture('docker-app'));
    const result = evaluateApp(app, BUILTIN_PROFILES.node);
    const process = result.checks.find((c) => c.requirement.startsWith('persistent-process'));
    expect(process?.reason.code).not.toBe('compat.process.unsupported');
  });

  it('treats an unstated external database setting as unknown', async () => {
    const app = appAt(await analyzeFixture('symfony'));
    const result = evaluateApp(
      app,
      profile({
        runtimes: { php: { supported: true } },
        databases: { engines: [{ engine: 'mysql' }] },
      }),
    );
    expect(result.checks.find((c) => c.requirement === 'database:postgresql')?.status).toBe(
      'unknown',
    );
  });

  it('does not say the hosting cannot build when the profile does not tell', async () => {
    const app = appAt(await analyzeFixture('react-vite'));
    const result = evaluateApp(app, profile({ static: { supported: true } }));
    const build = result.checks.find((c) => c.requirement.startsWith('build-step'));
    expect(build?.reason.code).toBe('compat.build.unknown');
  });

  it('leaves the storage of an SQLite database to the writable storage check', async () => {
    const source = createMemorySource({
      'package.json': JSON.stringify({
        name: 'api',
        scripts: { start: 'node server.js' },
        dependencies: { express: '^5.0.0', 'better-sqlite3': '^11.0.0' },
      }),
      'server.js': "const app = require('express')();\napp.listen(3000);\n",
    });
    const app = appAt(await analyze(source));
    expect(app.requirements.map((r) => r.id)).toEqual(
      expect.arrayContaining(['database:sqlite', 'writable-storage']),
    );
    const result = (storage?: HostingProfile['storage']) =>
      evaluateApp(
        app,
        profile({
          runtimes: { node: { supported: true, versions: ['22'] } },
          processes: { persistent: true },
          databases: { engines: [{ engine: 'mysql' }], external: true },
          ...(storage ? { storage } : {}),
        }),
      );
    const statuses = (storage?: HostingProfile['storage']) =>
      Object.fromEntries(
        result(storage)
          .checks.filter((c) => ['database:sqlite', 'writable-storage'].includes(c.requirement))
          .map((c) => [c.requirement, c.status]),
      );
    expect(statuses()).toEqual({ 'database:sqlite': 'met', 'writable-storage': 'verify' });
    expect(result().summary.message).toMatch(/Confirm one point with the provider\.$/);
    expect(statuses({ writable: true })).toEqual({
      'database:sqlite': 'met',
      'writable-storage': 'met',
    });
    expect(statuses({ writable: false })).toEqual({
      'database:sqlite': 'met',
      'writable-storage': 'unmet',
    });
    expect(result({ writable: false }).summary.params.unmet).toBe(1);
  });

  it('builds locally when the build servers lack a matching runtime version', async () => {
    const app = appAt(await analyzeFixture('react-vite'));
    const build = app.requirements.find((r) => r.kind === 'build-step');
    expect(build?.runtime).toBe('node');
    build!.range = '>=22';
    const evaluate = (versions: string[]) =>
      evaluateApp(
        app,
        profile({
          static: { supported: true, spaFallback: 'automatic' },
          deployment: { buildOnServer: true },
          runtimes: { node: { supported: true, versions } },
        }),
      );
    const old = evaluate(['18', '20']);
    expect(old.verdict).toBe('compatible-with-changes');
    expect(old.checks.find((c) => c.requirement === build!.id)).toMatchObject({
      status: 'change-required',
      reason: {
        code: 'compat.build.local-version',
        params: { runtime: 'node', range: '>=22', available: '18, 20' },
      },
      changes: [{ code: 'compat.change.build-locally' }],
    });
    const current = evaluate(['20', '22']);
    expect(current.verdict).toBe('compatible');
    expect(current.checks.find((c) => c.requirement === build!.id)?.reason.code).toBe(
      'compat.build.on-server',
    );
  });

  it('mentions what to confirm with the provider in a compatible verdict', async () => {
    const app = appAt(await analyzeFixture('react-vite'));
    const fallback = (spaFallback: 'configurable' | 'automatic') =>
      evaluateApp(
        app,
        profile({ static: { supported: true, spaFallback }, deployment: { buildOnServer: false } }),
      );
    const configurable = fallback('configurable');
    expect(configurable.verdict).toBe('compatible');
    expect(configurable.checks.filter((c) => c.status === 'verify')).toHaveLength(1);
    expect(configurable.summary.message).toMatch(/Confirm one point with the provider\.$/);
    const automatic = fallback('automatic');
    expect(automatic.verdict).toBe('compatible');
    expect(automatic.summary.message).toMatch(/based on the available evidence\.$/);
  });

  it('orders verdicts: one unmet check makes the whole result incompatible', async () => {
    const app = appAt(await analyzeFixture('node-express'));
    const result = evaluateApp(
      app,
      profile({
        runtimes: { node: { supported: true } },
        processes: { persistent: true, websockets: false },
      }),
    );
    expect(result.checks.find((c) => c.requirement === 'websockets')?.status).toBe('unmet');
    expect(result.verdict).toBe('incompatible');
  });
});

describe('hosting profiles', () => {
  it('accepts every built-in profile', () => {
    for (const builtin of Object.values(BUILTIN_PROFILES))
      expect(validateProfile(builtin).ok).toBe(true);
  });

  it('rejects unknown keys but allows x- extensions', () => {
    const result = validateProfile({ schemaVersion: 1, id: 'a', name: 'A', price: 5 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.path).toBe('profile.price');
    expect(validateProfile({ schemaVersion: 1, id: 'a', name: 'A', 'x-plan-code': 'S1' }).ok).toBe(
      true,
    );
  });

  it('names the exact place of each problem', () => {
    const result = validateProfile({
      schemaVersion: 1,
      id: 'a',
      name: 'A',
      runtimes: { php: { supported: 'yes', versions: [8.2] } },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((i) => i.path)).toEqual(
        expect.arrayContaining([
          'profile.runtimes.php.supported',
          'profile.runtimes.php.versions[0]',
        ]),
      );
    }
  });

  it('reports profile keys named like object built-ins instead of throwing', () => {
    for (const key of ['constructor', '__proto__', 'valueOf', 'hasOwnProperty', 'toString']) {
      const top = validateProfile(JSON.parse(`{"schemaVersion":1,"id":"a","name":"A","${key}":1}`));
      expect(top.ok, key).toBe(false);
      const nested = validateProfile(
        JSON.parse(`{"schemaVersion":1,"id":"a","name":"A","static":{"${key}":1}}`),
      );
      expect(nested.ok, key).toBe(false);
    }
  });

  it('counts characters, not UTF-16 units, in text limits', () => {
    expect(validateProfile({ schemaVersion: 1, id: 'a', name: '\u{1F680}'.repeat(100) }).ok).toBe(
      true,
    );
  });

  it('rejects other schema versions', () => {
    expect(() => parseProfile({ schemaVersion: 2, id: 'a', name: 'A' })).toThrow(/schemaVersion/);
  });

  it('keeps the built-in categories free of prices, limits and versions', () => {
    const text = JSON.stringify(BUILTIN_PROFILES);
    expect(text).not.toMatch(/price|eur|usd|rsd|diskMB|memoryMB|"versions"/i);
  });
});
