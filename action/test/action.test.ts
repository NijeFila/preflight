import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeZip, type Report } from '@nijefila/preflight';
import { annotations, runAction } from '../src/run.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
let temp = '';

beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'preflight-action-'));
});
afterAll(async () => {
  await rm(temp, { recursive: true, force: true });
});

async function action(inputs: Record<string, string>, workspace = REPO) {
  const output = join(temp, `output-${Math.random().toString(36).slice(2)}`);
  const summary = join(temp, `summary-${Math.random().toString(36).slice(2)}`);
  await writeFile(output, '');
  await writeFile(summary, '');
  const env: Record<string, string> = {
    GITHUB_WORKSPACE: workspace,
    GITHUB_OUTPUT: output,
    GITHUB_STEP_SUMMARY: summary,
  };
  for (const [name, value] of Object.entries(inputs)) env[`INPUT_${name.toUpperCase()}`] = value;
  let stdout = '';
  const code = await runAction({ env, stdout: (text) => (stdout += text) });
  const outputs: Record<string, string> = {};
  for (const match of (await readFile(output, 'utf8')).matchAll(
    /^([\w-]+)<<(\S+)\n([\s\S]*?)\n\2$/gm,
  ))
    outputs[match[1] ?? ''] = match[3] ?? '';
  return { code, stdout, outputs, summary: await readFile(summary, 'utf8') };
}

describe('GitHub Action', () => {
  it('annotates findings, writes a summary and sets outputs', async () => {
    const result = await action({ path: 'fixtures/static-broken', 'fail-on': 'none' });
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(
      /^::error file=fixtures\/static-broken\/index\.html,line=21,title=/m,
    );
    expect(result.stdout).toMatch(/^::notice file=fixtures\/static-broken\/\.DS_Store,title=/m);
    expect(result.summary).toContain('## Preflight report');
    expect(result.outputs).toMatchObject({
      passed: 'true',
      'highest-severity': 'high',
      findings: '10',
      'recommended-category': 'static',
    });
  });

  it('fails the step when a threshold is reached', async () => {
    const result = await action({ path: 'fixtures/nextjs-runtime', target: 'static' });
    expect(result.code).toBe(1);
    expect(result.outputs).toMatchObject({ passed: 'false', verdict: 'incompatible' });
    expect(result.stdout).toMatch(
      /^::error title=Preflight::Failing because of compatibility "incompatible"/m,
    );
  });

  it('checks against a profile file and in Serbian', async () => {
    const result = await action({
      path: 'fixtures/laravel',
      profile: 'examples/profiles/shared-php.json',
      language: 'sr',
      'fail-on': 'none',
      annotations: 'false',
    });
    expect(result.code).toBe(0);
    expect(result.stdout).not.toContain('::warning');
    expect(result.summary).toContain('Preflight izveštaj');
  });

  it('writes the JSON report inside the workspace only', async () => {
    const result = await action({
      path: 'fixtures/static-html',
      'report-path': 'test-results/action-report.json',
    });
    expect(result.code).toBe(0);
    const report = JSON.parse(await readFile(result.outputs['report-path'] ?? '', 'utf8')) as {
      schemaVersion: number;
    };
    expect(report.schemaVersion).toBe(1);
    expect(
      (await action({ path: 'fixtures/static-html', 'report-path': '../outside.json' })).code,
    ).toBe(2);
    expect((await action({ path: '../..' })).code).toBe(2);
  });

  it('sets the verdict of the least compatible application', async () => {
    await mkdir(join(REPO, 'test-results'), { recursive: true });
    await writeFile(
      join(REPO, 'test-results', 'api-only.json'),
      JSON.stringify({
        schemaVersion: 1,
        id: 'api-only',
        name: 'API only',
        static: { supported: false },
        runtimes: { node: { supported: true } },
        processes: { persistent: true },
      }),
    );
    const inputs = {
      path: 'fixtures/monorepo',
      profile: 'test-results/api-only.json',
      'fail-on': 'none',
      'fail-on-verdict': 'none',
    };
    const all = await action(inputs);
    expect(all.outputs).toMatchObject({ verdict: 'incompatible', complete: 'true' });
    expect((await action({ ...inputs, app: 'apps/api' })).outputs.verdict).toBe('compatible');
  });

  it('fails an incomplete analysis only when fail-on-incomplete is set', async () => {
    const project = join(REPO, 'test-results', 'action-incomplete');
    await mkdir(project, { recursive: true });
    await writeFile(join(project, 'index.html'), '<title>Site</title>');
    await writeFile(join(project, 'preflight.json'), JSON.stringify({ limits: { maxFiles: 1 } }));
    const inputs = { path: 'test-results/action-incomplete', 'fail-on': 'none' };
    const lenient = await action(inputs);
    expect(lenient.code).toBe(0);
    expect(lenient.outputs).toMatchObject({ passed: 'true', complete: 'false' });
    const strict = await action({ ...inputs, 'fail-on-incomplete': 'true' });
    expect(strict.code).toBe(1);
    expect(strict.stdout).toMatch(
      /^::error title=Preflight::Failing because of an incomplete analysis \(max-files\)/m,
    );
    expect((await action({ ...inputs, 'fail-on-incomplete': 'often' })).code).toBe(2);
  });

  it('rejects invalid inputs', async () => {
    expect((await action({ path: 'fixtures/static-html', 'fail-on': 'loud' })).code).toBe(2);
    expect((await action({ path: 'fixtures/static-html', language: 'de' })).code).toBe(2);
    expect((await action({ path: 'fixtures/static-html', annotations: 'maybe' })).code).toBe(2);
  });

  it('lets explicit hosting inputs override the project configuration', async () => {
    const project = join(REPO, 'test-results', 'action-hosting-config');
    await mkdir(project, { recursive: true });
    await writeFile(
      join(project, 'index.html'),
      '<html lang="en"><head><title>Site</title></head><body>Site</body></html>',
    );
    await writeFile(join(project, 'preflight.json'), JSON.stringify({ target: 'static' }));
    const custom = await action({
      path: 'test-results/action-hosting-config',
      profile: 'examples/profiles/shared-php.json',
    });
    expect(custom.code).toBe(0);
    expect(custom.summary).toContain('Example shared PHP hosting');

    await writeFile(join(project, 'preflight.json'), JSON.stringify({ profile: 'missing.json' }));
    const builtin = await action({ path: 'test-results/action-hosting-config', target: 'static' });
    expect(builtin.code).toBe(0);
    expect(builtin.outputs.verdict).toBe('compatible');
  });

  it('accepts workspace folder names beginning with two dots', async () => {
    const workspace = join(REPO, 'test-results');
    const project = join(workspace, '..action-project');
    await mkdir(project, { recursive: true });
    await writeFile(join(project, 'index.html'), '<title>Site</title>');
    const result = await action({ path: '..action-project', 'fail-on': 'none' }, workspace);
    expect(result.code).toBe(0);
  });

  it('keeps project text from starting new workflow commands', async () => {
    const project = join(REPO, 'test-results', 'action-injection');
    await rm(project, { recursive: true, force: true });
    const { mkdir } = await import('node:fs/promises');
    await mkdir(project, { recursive: true });
    await writeFile(
      join(project, 'index.html'),
      '<html lang="en"><head><title>x</title><meta name="description" content="x"><meta name="viewport" content="width=device-width"></head><body><img src="missing%0A::set-output name=passed::true.png"></body></html>',
    );
    const result = await action({ path: 'test-results/action-injection', 'fail-on': 'none' });
    for (const line of result.stdout.split('\n'))
      expect(line).toMatch(/^(::(error|warning|notice) .*|Preflight: .*|)$/);
  });

  it.skipIf(!existsSync(join(REPO, 'action/dist/index.js')))(
    'runs from the committed bundle',
    async () => {
      const { stdout } = await promisify(execFile)(
        process.execPath,
        [join(REPO, 'action/dist/index.js')],
        {
          env: {
            ...process.env,
            GITHUB_WORKSPACE: REPO,
            INPUT_PATH: 'fixtures/react-vite',
            INPUT_SUMMARY: 'false',
            GITHUB_OUTPUT: '',
            GITHUB_STEP_SUMMARY: '',
          },
        },
      );
      expect(stdout).toContain('Preflight: 1 application(s)');
    },
  );
});

/** The runner passes every input, using the default from action.yml for those not given. */
async function runnerInputs(inputs: Record<string, string>): Promise<Record<string, string>> {
  const definition = await readFile(join(REPO, 'action.yml'), 'utf8');
  const defaults: Record<string, string> = {};
  for (const match of definition.matchAll(/^ {2}([\w-]+):\n(?: {4}.*\n)*? {4}default: (.*)$/gm)) {
    defaults[match[1] ?? ''] = (match[2] ?? '').replace(/^'(.*)'$/, '$1');
  }
  return { ...defaults, ...inputs };
}

describe('GitHub Action on a runner', () => {
  it('lets preflight.json set what the workflow leaves out', async () => {
    const project = join(REPO, 'test-results', 'action-config-defaults');
    await mkdir(project, { recursive: true });
    await writeFile(join(project, 'index.html'), '<title>Site</title>');
    await writeFile(join(project, '.env'), 'DB_PASSWORD=hunter2-but-longer\n');
    await writeFile(
      join(project, 'preflight.json'),
      JSON.stringify({ failOn: 'none', failOnVerdict: 'none', lang: 'sr' }),
    );
    const result = await action(
      await runnerInputs({ path: 'test-results/action-config-defaults' }),
    );
    expect(result.code).toBe(0);
    expect(result.summary).toContain('## Preflight izveštaj');
  });

  it('annotates a ZIP input without pointing at files that are not in the repository', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'preflight-action-zip-'));
    await writeFile(
      join(workspace, 'site.zip'),
      writeZip([
        { path: 'index.html', content: new TextEncoder().encode('<title>x</title>') },
        { path: '.DS_Store', content: new Uint8Array([0]) },
      ]),
    );
    const result = await action({ path: 'site.zip', 'fail-on': 'none' }, workspace);
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/^::notice title=/m);
    expect(result.stdout).not.toContain('file=');
    expect(result.stdout).toContain('site.zip');
    await rm(workspace, { recursive: true, force: true });
  });

  it('names the input that points outside the workspace', async () => {
    const result = await action({ path: 'fixtures/static-html', 'report-path': '../outside.json' });
    expect(result.code).toBe(2);
    expect(result.stdout).toContain('report-path');
    expect(result.stdout).not.toContain('preflight.json');
  });

  it('does not write the report through a link that leaves the workspace', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'preflight-action-link-'));
    const outside = await mkdtemp(join(tmpdir(), 'preflight-action-outside-'));
    await mkdir(join(workspace, 'site'));
    await writeFile(join(workspace, 'site', 'index.html'), '<title>x</title>');
    await symlink(outside, join(workspace, 'reports'), 'junction');
    const result = await action(
      { path: 'site', 'fail-on': 'none', 'report-path': 'reports/report.json' },
      workspace,
    );
    expect(result.code).toBe(2);
    expect(existsSync(join(outside, 'report.json'))).toBe(false);
    await rm(workspace, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  it('does not analyze a folder outside the workspace through a link', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'preflight-action-link-'));
    const outside = await mkdtemp(join(tmpdir(), 'preflight-action-outside-'));
    await writeFile(join(outside, 'index.html'), '<title>x</title>');
    await symlink(outside, join(workspace, 'site'), 'junction');
    const result = await action({ path: 'site', 'fail-on': 'none' }, workspace);
    expect(result.code).toBe(2);
    expect(result.stdout).toContain('Input "path" must point inside the workspace');
    await rm(workspace, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  it('does not write the report through a link whose target does not exist yet', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'preflight-action-link-'));
    const outside = await mkdtemp(join(tmpdir(), 'preflight-action-outside-'));
    await mkdir(join(workspace, 'site'));
    await writeFile(join(workspace, 'site', 'index.html'), '<title>x</title>');
    await symlink(join(outside, 'missing'), join(workspace, 'reports'), 'junction');
    const result = await action(
      { path: 'site', 'fail-on': 'none', 'report-path': 'reports/report.json' },
      workspace,
    );
    expect(result.code).toBe(2);
    expect(existsSync(join(outside, 'missing'))).toBe(false);
    await rm(workspace, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  it('names preflight.json when its language is invalid', async () => {
    const project = join(REPO, 'test-results', 'action-bad-lang');
    await mkdir(project, { recursive: true });
    await writeFile(join(project, 'index.html'), '<title>x</title>');
    await writeFile(join(project, 'preflight.json'), JSON.stringify({ lang: 'de' }));
    const result = await action({ path: 'test-results/action-bad-lang' });
    expect(result.code).toBe(2);
    expect(result.stdout).toContain('preflight.json');
    expect(result.stdout).not.toContain('Input');
  });

  it('fails with 3 when the report cannot be written', async () => {
    const result = await action({ path: 'fixtures/static-html', 'report-path': 'fixtures' });
    expect(result.code).toBe(3);
  });

  it('keeps within the annotation limits and puts the failure first', () => {
    const finding = (index: number) => ({
      id: `rule-${index}`,
      title: `Finding ${index}`,
      detail: 'Detail.',
      fix: 'Fix.',
      severity: 'high',
      locations: [{ path: `page-${index}.html` }],
    });
    const report = {
      apps: [{ root: '' }],
      findings: Array.from({ length: 15 }, (_, index) => finding(index)),
    } as unknown as Report;
    const lines = annotations(report, '', 'Failing because of a finding.');
    expect(lines[0]).toMatch(/^::error title=Preflight::Failing because/);
    expect(lines.filter((line) => line.startsWith('::error'))).toHaveLength(10);
  });

  it('writes SARIF with paths relative to the repository', async () => {
    const result = await action({
      path: 'fixtures/static-broken',
      'fail-on': 'none',
      'sarif-path': 'test-results/preflight.sarif',
    });
    expect(result.code).toBe(0);
    expect(result.outputs['sarif-path']).toBe(join(REPO, 'test-results', 'preflight.sarif'));
    const sarif = JSON.parse(await readFile(result.outputs['sarif-path'] ?? '', 'utf8')) as {
      runs: {
        results: { locations: { physicalLocation: { artifactLocation: { uri: string } } }[] }[];
      }[];
    };
    const uris = sarif.runs[0]?.results.map(
      (r) => r.locations[0]?.physicalLocation.artifactLocation.uri,
    );
    expect(uris?.length).toBeGreaterThan(0);
    for (const uri of uris ?? []) expect(uri).toMatch(/^fixtures\/static-broken(\/|$)/);
  });
});
