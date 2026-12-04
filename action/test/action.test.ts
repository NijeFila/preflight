import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runAction } from '../src/run.js';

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
