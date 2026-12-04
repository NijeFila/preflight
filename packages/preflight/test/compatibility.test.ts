import { describe, expect, it } from 'vitest';
import { BUILTIN_PROFILES } from '../src/compat/builtin.js';
import { evaluateApp, evaluateCompatibility } from '../src/compat/evaluate.js';
import { parseProfile, validateProfile, type HostingProfile } from '../src/compat/profile.js';
import { matchingVersions } from '../src/compat/version-range.js';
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

  it('rejects other schema versions', () => {
    expect(() => parseProfile({ schemaVersion: 2, id: 'a', name: 'A' })).toThrow(/schemaVersion/);
  });

  it('keeps the built-in categories free of prices, limits and versions', () => {
    const text = JSON.stringify(BUILTIN_PROFILES);
    expect(text).not.toMatch(/price|eur|usd|rsd|diskMB|memoryMB|"versions"/i);
  });
});
