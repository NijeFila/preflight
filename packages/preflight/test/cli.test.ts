import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  analysisGaps,
  applyIgnores,
  EXIT,
  insideProject,
  leastCompatible,
  run,
  thresholdReached,
} from '../src/cli/run.js';
import { explain } from '../src/i18n/messages.js';
import type { Report } from '../src/report/types.js';
import { analyzeFixture, FIXTURES } from './helpers/fixtures.js';

const EXAMPLES = join(FIXTURES, '..', 'examples', 'profiles');

async function cli(args: string[], cwd = FIXTURES) {
  let stdout = '';
  let stderr = '';
  const code = await run(args, {
    stdout: (t) => (stdout += t),
    stderr: (t) => (stderr += t),
    color: false,
    cwd,
  });
  return { code, stdout, stderr };
}

let temp = '';
beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'preflight-cli-'));
});
afterAll(async () => {
  await rm(temp, { recursive: true, force: true });
});

describe('command line', () => {
  it('allows in-project filenames beginning with two dots', () => {
    expect(insideProject(temp, '..host.json')).toBe(join(temp, '..host.json'));
    expect(() => insideProject(temp, '../outside.json')).toThrow(/inside the project/);
  });

  it.each([
    { paths: ['staging/a.html', 'public/index.html'], occurrences: 2, remaining: 1 },
    { paths: ['staging/a.html', 'staging-copy/b.html'], occurrences: 2, remaining: 1 },
    { paths: ['staging/a.html', 'staging/b.html'], occurrences: 3, remaining: 1 },
    { paths: ['staging/a.html', 'staging/b.html'], occurrences: 2, remaining: 0 },
  ])(
    'keeps grouped findings unless every occurrence is ignored: %j',
    async ({ paths, occurrences, remaining }) => {
      const report = await analyzeFixture('static-broken');
      const finding = report.findings.find((entry) => entry.id === 'deploy.broken-reference');
      expect(finding).toBeDefined();
      report.findings = [
        {
          ...finding!,
          locations: paths.map((path) => ({ path })),
          occurrences,
        },
      ];
      applyIgnores(report, [{ id: 'deploy.broken-reference', path: 'staging' }]);
      expect(report.findings).toHaveLength(remaining);
      expect(report.summary.findings.medium).toBe(remaining);
    },
  );

  it('prints the version and help', async () => {
    expect((await cli(['--version'])).stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
    const help = await cli(['--help']);
    expect(help.code).toBe(EXIT.ok);
    expect(help.stdout).toContain('Exit codes');
  });

  it('reports usage errors with exit code 2', async () => {
    expect((await cli([])).code).toBe(EXIT.usage);
    expect((await cli(['deploy'])).code).toBe(EXIT.usage);
    expect((await cli(['check', 'static-html', '--target', 'mainframe'])).code).toBe(EXIT.usage);
    expect((await cli(['check', 'static-html', '--fail-on', 'severe'])).code).toBe(EXIT.usage);
    expect((await cli(['check', 'static-html', '--format', 'pdf'])).code).toBe(EXIT.usage);
    expect((await cli(['check', 'static-html', '--unknown-flag'])).code).toBe(EXIT.usage);
    expect((await cli(['check', 'laravel', '--app', 'apps/missing'])).code).toBe(EXIT.usage);
  });

  it('passes a clean project', async () => {
    const result = await cli(['check', 'static-html', '--target', 'static']);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toContain('Static HTML');
    expect(result.stdout).toContain('Compatible');
  });

  it('fails on findings at or above the threshold', async () => {
    expect((await cli(['check', 'static-broken'])).code).toBe(EXIT.failed);
    expect((await cli(['check', 'static-broken', '--fail-on', 'none'])).code).toBe(EXIT.ok);
    expect((await cli(['check', 'react-vite', '--fail-on', 'medium'])).code).toBe(EXIT.failed);
    expect((await cli(['check', 'react-vite', '--fail-on', 'high'])).code).toBe(EXIT.ok);
  });

  it('fails when the project does not fit the target', async () => {
    const result = await cli(['check', 'nextjs-runtime', '--target', 'static']);
    expect(result.code).toBe(EXIT.failed);
    expect(result.stderr).toContain('incompatible');
    expect(
      (await cli(['check', 'nextjs-runtime', '--target', 'static', '--fail-on-verdict', 'none']))
        .code,
    ).toBe(EXIT.ok);
    expect(
      (
        await cli([
          'check',
          'react-vite',
          '--target',
          'shared',
          '--fail-on-verdict',
          'compatible-with-changes',
        ])
      ).code,
    ).toBe(EXIT.failed);
  });

  it('fails an analysis that stopped at a limit only with --fail-on-incomplete', async () => {
    const limited = ['check', 'static-broken', '--max-files', '1', '--fail-on', 'none'];
    expect((await cli(limited)).code).toBe(EXIT.ok);
    const strict = await cli([...limited, '--fail-on-incomplete']);
    expect(strict.code).toBe(EXIT.failed);
    expect(strict.stderr).toContain('an incomplete analysis (max-files)');
    expect(
      (await cli(['check', 'static-broken', '--fail-on', 'none', '--fail-on-incomplete'])).code,
    ).toBe(EXIT.ok);
  });

  it('names every limitation that makes an analysis incomplete', async () => {
    const report = await analyzeFixture('static-html');
    expect(thresholdReached(report, 'none', 'none', true)).toBeNull();
    report.limitations.push(
      explain('limitation.unreadable', { count: 1 }),
      explain('limitation.text-too-large', { count: 2, limit: 1024 }),
    );
    expect(thresholdReached(report, 'none', 'none', false)).toBeNull();
    expect(thresholdReached(report, 'none', 'none', true)).toBe(
      'an incomplete analysis (unreadable, text-too-large)',
    );
  });

  it('counts archive entries that were left out as an incomplete analysis', async () => {
    const report = await analyzeFixture('static-broken');
    const [finding] = report.findings;
    report.findings = [
      { ...finding!, id: 'archive.unreadable-entry', severity: 'medium' },
      { ...finding!, id: 'archive.compression-bomb', severity: 'high' },
    ];
    expect(analysisGaps(report)).toEqual(['unreadable-entry', 'compression-bomb']);
    expect(thresholdReached(report, 'none', 'none', true)).toBe(
      'an incomplete analysis (unreadable-entry, compression-bomb)',
    );
  });

  it('names a finding over the threshold before an incomplete analysis', async () => {
    const report = await analyzeFixture('static-broken');
    report.limitations.push(explain('limitation.unreadable', { count: 1 }));
    expect(thresholdReached(report, 'high', 'none', true)).toMatch(/^a finding with severity/);
    expect(leastCompatible(report)).toBeNull();
  });

  it('writes JSON, Markdown and HTML', async () => {
    const json = await cli(['check', 'laravel', '--format', 'json', '--fail-on', 'none']);
    expect(JSON.parse(json.stdout)).toMatchObject({
      schemaVersion: 1,
      apps: [expect.objectContaining({ primary: 'laravel' })],
    });
    expect(
      (await cli(['check', 'laravel', '--format', 'markdown', '--fail-on', 'none'])).stdout,
    ).toMatch(/^## /);
    const output = join(temp, 'report.html');
    expect(
      (await cli(['check', 'laravel', '--format', 'html', '--output', output, '--fail-on', 'none']))
        .code,
    ).toBe(EXIT.ok);
    expect(await readFile(output, 'utf8')).toContain('Content-Security-Policy');
  });

  it('checks against a custom profile and in Serbian', async () => {
    const result = await cli([
      'check',
      'laravel',
      '--profile',
      join(EXAMPLES, 'shared-php.json'),
      '--lang',
      'sr',
      '--fail-on',
      'none',
    ]);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toContain('example-shared-php');
    expect(result.stdout).toContain('Nalazi');
  });

  it('rejects an invalid profile with exit code 2', async () => {
    const bad = join(temp, 'bad-profile.json');
    await writeFile(bad, JSON.stringify({ schemaVersion: 1, id: 'x', name: 'X', price: 1 }));
    const result = await cli(['check', 'static-html', '--profile', bad]);
    expect(result.code).toBe(EXIT.usage);
    expect(result.stderr).toContain('profile.price');
  });

  it('returns 3 when the project cannot be read', async () => {
    expect((await cli(['check', 'no-such-folder'])).code).toBe(EXIT.error);
  });

  it('reads preflight.json from the project and confines its paths', async () => {
    const project = join(temp, 'configured');
    const { cp } = await import('node:fs/promises');
    await cp(join(FIXTURES, 'static-broken'), project, { recursive: true });
    await writeFile(
      join(project, 'preflight.json'),
      JSON.stringify({
        target: 'static',
        failOn: 'medium',
        ignore: [
          { id: 'seo.noindex' },
          { id: 'deploy.case-mismatch' },
          { id: 'deploy.localhost-url' },
          { id: 'exposure.backup-file' },
          { id: 'exposure.database-dump' },
          { id: 'exposure.phpinfo' },
          { id: 'deploy.broken-reference' },
        ],
      }),
    );
    const result = await cli(['check', project, '--format', 'json']);
    const report = JSON.parse(result.stdout) as { findings: { id: string }[] };
    expect(report.findings.map((f) => f.id)).not.toContain('seo.noindex');
    expect(result.code).toBe(EXIT.ok);
    await writeFile(
      join(project, 'preflight.json'),
      JSON.stringify({ profile: '../../outside.json' }),
    );
    expect((await cli(['check', project])).code).toBe(EXIT.usage);
  });

  it('reads failOnIncomplete from preflight.json', async () => {
    const project = join(temp, 'strict');
    await cp(join(FIXTURES, 'static-html'), project, { recursive: true });
    await writeFile(join(project, 'preflight.json'), JSON.stringify({ failOnIncomplete: true }));
    expect((await cli(['check', project])).code).toBe(EXIT.ok);
    const limited = await cli(['check', project, '--max-files', '1']);
    expect(limited.code).toBe(EXIT.failed);
    expect(limited.stderr).toContain('incomplete analysis');
    expect(
      (await cli(['check', project, '--max-files', '1', '--no-fail-on-incomplete'])).code,
    ).toBe(EXIT.ok);
    expect(
      (await cli(['check', project, '--fail-on-incomplete', '--no-fail-on-incomplete'])).code,
    ).toBe(EXIT.usage);
    await writeFile(join(project, 'preflight.json'), JSON.stringify({ failOnIncomplete: 'yes' }));
    const invalid = await cli(['check', project]);
    expect(invalid.code).toBe(EXIT.usage);
    expect(invalid.stderr).toContain('"failOnIncomplete" must be true or false');
  });

  it('writes a deployment package and its manifest', async () => {
    const output = join(temp, 'site.zip');
    const result = await cli(['package', 'build-output', '--output', output]);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toMatch(/sha256 [0-9a-f]{64}/);
    const manifest = JSON.parse(await readFile(join(temp, 'site.manifest.json'), 'utf8')) as {
      archive: { sha256: string };
    };
    expect(result.stdout).toContain(manifest.archive.sha256);
    expect((await cli(['package', 'nextjs-runtime', '--output', join(temp, 'x.zip')])).code).toBe(
      EXIT.failed,
    );
  });

  it('lets explicit hosting flags override the configured hosting selection', async () => {
    const config = join(temp, 'hosting-config.json');
    await writeFile(config, JSON.stringify({ target: 'static' }));
    const custom = await cli([
      'check',
      'static-html',
      '--config',
      config,
      '--profile',
      join(EXAMPLES, 'shared-php.json'),
      '--format',
      'json',
    ]);
    expect(custom.code).toBe(EXIT.ok);
    const customReport = JSON.parse(custom.stdout) as Report;
    expect(customReport.compatibility[0]?.profile.id).toBe('example-shared-php');

    await writeFile(config, JSON.stringify({ profile: 'missing-profile.json' }));
    const builtin = await cli([
      'check',
      'static-html',
      '--config',
      config,
      '--target',
      'static',
      '--format',
      'json',
    ]);
    expect(builtin.code).toBe(EXIT.ok);
    const builtinReport = JSON.parse(builtin.stdout) as Report;
    expect(builtinReport.compatibility[0]?.profile.id).toBe('static');

    expect(
      (
        await cli([
          'check',
          'static-html',
          '--target',
          'static',
          '--profile',
          join(EXAMPLES, 'shared-php.json'),
        ])
      ).code,
    ).toBe(EXIT.usage);
  });

  it.each([
    { target: 12 },
    { profile: true },
    { app: null },
    { ignore: [{ id: 'seo.noindex', path: false }] },
    { limits: [] },
    { limits: null },
    { limits: 'large' },
  ])('reports malformed configuration as a usage error: %j', async (config) => {
    const path = join(
      temp,
      `invalid-${Object.keys(config)[0]}-${String(Object.values(config)[0])}.json`,
    );
    await writeFile(path, JSON.stringify(config));
    const result = await cli(['check', 'static-html', '--config', path]);
    expect(result.code).toBe(EXIT.usage);
    expect(result.stderr).toContain('Configuration');
  });

  it('prints AI instructions', async () => {
    const result = await cli(['prompt', 'laravel', '--template', 'php-deploy']);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toContain('composer install --no-dev');
    expect((await cli(['prompt', 'laravel', '--template', 'nonsense'])).code).toBe(EXIT.usage);
  });

  it('lists, shows and validates hosting profiles', async () => {
    expect((await cli(['profiles'])).stdout).toContain('static');
    expect(JSON.parse((await cli(['profiles', 'show', 'php'])).stdout)).toMatchObject({
      id: 'php',
    });
    expect((await cli(['profiles', 'validate', join(EXAMPLES, 'node-platform.json')])).code).toBe(
      EXIT.ok,
    );
    const bad = join(temp, 'bad.json');
    await writeFile(bad, '{"schemaVersion":1}');
    expect((await cli(['profiles', 'validate', bad])).code).toBe(EXIT.failed);
  });
});

describe('command line options and errors', () => {
  it('keeps -v for the version only when no command is given', async () => {
    const version = await cli(['-v']);
    expect(version.code).toBe(EXIT.ok);
    expect(version.stdout).toMatch(/^\d/);
    const withCommand = await cli(['check', 'static-html', '-v']);
    expect(withCommand.code).toBe(EXIT.usage);
    expect(withCommand.stderr).toContain('--verbose');
  });

  it('accepts . and trailing slashes for --app', async () => {
    expect((await cli(['check', 'static-html', '--app', '.'])).code).toBe(EXIT.ok);
    expect(
      (await cli(['check', 'monorepo', '--app', './apps/web/', '--fail-on', 'none'])).code,
    ).toBe(EXIT.ok);
  });

  it('matches ignore paths written with ./ or a trailing slash', () => {
    const report = {
      findings: [
        {
          id: 'x',
          severity: 'high',
          occurrences: 1,
          locations: [{ path: 'staging/a.html' }],
        },
      ],
      summary: { findings: {}, highestSeverity: 'high' },
    } as unknown as Report;
    expect(applyIgnores(report, [{ id: 'x', path: './staging/' }]).findings).toEqual([]);
  });

  it('does not read a profile from preflight.json through a link out of the project', async () => {
    const project = join(temp, 'linked-profile');
    const outside = join(temp, 'outside-profiles');
    await mkdir(project, { recursive: true });
    await mkdir(outside, { recursive: true });
    await writeFile(join(project, 'index.html'), '<title>x</title>');
    await cp(join(EXAMPLES, 'node-platform.json'), join(outside, 'host.json'));
    await symlink(outside, join(project, 'profiles'), 'junction');
    await writeFile(
      join(project, 'preflight.json'),
      JSON.stringify({ profile: 'profiles/host.json' }),
    );
    const result = await cli(['check', project]);
    expect(result.code).toBe(EXIT.usage);
    expect(result.stderr).toContain('must be inside the project');
  });

  it('treats a missing --config or --profile file as a usage error', async () => {
    expect((await cli(['check', 'static-html', '--config', 'missing.json'])).code).toBe(EXIT.usage);
    expect((await cli(['check', 'static-html', '--profile', 'missing.json'])).code).toBe(
      EXIT.usage,
    );
  });

  it('reports an output file that cannot be written without a stack trace', async () => {
    const result = await cli([
      'check',
      'static-html',
      '--format',
      'json',
      '--output',
      join(temp, 'missing-folder', 'report.json'),
    ]);
    expect(result.code).toBe(EXIT.error);
    expect(result.stderr).toMatch(/^preflight: Cannot write /);
    expect(result.stderr).not.toContain('    at ');
  });

  it('writes AI instructions to --output', async () => {
    const output = join(temp, 'prompt.md');
    const result = await cli(['prompt', 'laravel', '--template', 'php-deploy', '--output', output]);
    expect(result).toMatchObject({ code: EXIT.ok, stdout: '' });
    expect(await readFile(output, 'utf8')).toContain('composer install --no-dev');
  });

  it('asks for hosting when the fix-compatibility template has none', async () => {
    const result = await cli(['prompt', 'static-html', '--template', 'fix-compatibility']);
    expect(result.code).toBe(EXIT.usage);
    expect(result.stderr).toContain('--target or --profile');
  });

  it('explains why a template does not apply', async () => {
    const result = await cli(['prompt', 'static-html', '--template', 'runtime-deploy']);
    expect(result.code).toBe(EXIT.failed);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('runtime-deploy');
  });

  it('explains a refused package in the chosen language', async () => {
    const result = await cli(['package', 'nextjs-runtime', '--lang', 'sr']);
    expect(result.code).toBe(EXIT.failed);
    expect(result.stderr).toContain('Nema statičke aplikacije');
  });

  it('puts back a file given with ./ and warns about an --include that matches nothing', async () => {
    const output = join(temp, 'include.zip');
    const result = await cli([
      'package',
      'build-output',
      '--output',
      output,
      '--include',
      './assets/index-Dx8f2kL1.js.map',
      '--include',
      'assets/missing.map',
    ]);
    expect(result.code).toBe(EXIT.ok);
    const manifest = JSON.parse(await readFile(join(temp, 'include.manifest.json'), 'utf8')) as {
      files: { path: string }[];
    };
    expect(manifest.files.map((f) => f.path)).toContain('assets/index-Dx8f2kL1.js.map');
    expect(result.stderr).toContain('assets/missing.map');
  });

  it('leaves earlier deployment packages out of a new one', async () => {
    const site = join(temp, 'site');
    await mkdir(site);
    await cp(join(FIXTURES, 'static-html'), site, { recursive: true });
    expect((await cli(['package', '.'], site)).code).toBe(EXIT.ok);
    expect((await cli(['package', '.'], site)).code).toBe(EXIT.ok);
    const manifest = JSON.parse(
      await readFile(join(site, 'site-deploy.manifest.json'), 'utf8'),
    ) as { files: { path: string }[] };
    expect(manifest.files.map((f) => f.path).filter((path) => path.includes('deploy'))).toEqual([]);
  });

  it('writes SARIF for code scanning', async () => {
    const result = await cli(['check', 'static-broken', '--format', 'sarif', '--fail-on', 'none']);
    expect(result.code).toBe(EXIT.ok);
    const sarif = JSON.parse(result.stdout) as {
      version: string;
      runs: {
        results: { locations: { physicalLocation: { artifactLocation: { uri: string } } }[] }[];
      }[];
    };
    expect(sarif.version).toBe('2.1.0');
    expect(sarif.runs[0]?.results.length).toBeGreaterThan(0);
  });
});
