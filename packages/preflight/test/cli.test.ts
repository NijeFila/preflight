import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EXIT, run } from '../src/cli/run.js';
import { FIXTURES } from './helpers/fixtures.js';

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
