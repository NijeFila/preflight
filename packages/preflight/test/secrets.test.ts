import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import { renderText, plain } from '../src/cli/text.js';
import { buildPackage, planPackage } from '../src/package/package.js';
import { generatePrompt, promptTemplates, PROMPT_TEMPLATES } from '../src/prompts/prompts.js';
import { localizeReport } from '../src/report/localize.js';
import { renderHtml, renderMarkdown } from '../src/report/render.js';
import type { Report } from '../src/report/types.js';
import { createMemorySource } from '../src/source/memory.js';
import { fixtureFiles } from './helpers/fixtures.js';

/**
 * Credentials are assembled at run time from harmless parts, so the repository never holds a
 * string that looks like a real key. The random tail makes every run different.
 */
function randomChars(
  length: number,
  alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}

const SECRETS = {
  stripe: ['sk', 'live', randomChars(28)].join('_'),
  aws: ['AK', 'IA', randomChars(16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')].join(''),
  github: ['gh', 'p_', randomChars(36)].join(''),
  dbPassword: `pw${randomChars(18)}`,
  assignment: `v${randomChars(23)}`,
  jwt: `jwt${randomChars(29)}`,
};
const KEY_LABEL = ['RSA', 'PRIVATE', 'KEY'].join(' ');
const PRIVATE_KEY = [
  `-----BEGIN ${KEY_LABEL}-----`,
  randomChars(64),
  `-----END ${KEY_LABEL}-----`,
].join('\n');

async function projectWithSecrets(): Promise<{
  report: Report;
  files: Record<string, Uint8Array | string>;
}> {
  const files: Record<string, Uint8Array | string> = {
    ...(await fixtureFiles('secrets')),
    '.env': `STRIPE_KEY=${SECRETS.stripe}\nJWT_SECRET=${SECRETS.jwt}\nDATABASE_URL=postgres://app:${SECRETS.dbPassword}@db.internal:5432/app\n`,
    'src/config.js': `export const aws = '${SECRETS.aws}';\nexport const token = "${SECRETS.github}";\nconst settings = { api_key: "${SECRETS.assignment}" };\nexport default settings;\n`,
    'deploy/id_rsa': PRIVATE_KEY,
    'public/app.js': `fetch('/x', { headers: { authorization: 'Bearer ${SECRETS.github}' } });\n`,
    'src/placeholders.js': `const password = "changeme";\nconst api_key = "\${API_KEY}";\nconst secret = "your-secret-here";\n`,
  };
  return { report: await analyze(createMemorySource(files, 'secrets')), files };
}

function expectNoSecret(text: string, where: string): void {
  for (const [name, value] of Object.entries(SECRETS)) {
    expect(text.includes(value), `${name} leaked into ${where}`).toBe(false);
  }
  expect(
    text.includes(PRIVATE_KEY.split('\n')[1] ?? ''),
    `private key body leaked into ${where}`,
  ).toBe(false);
}

describe('secret detection', () => {
  it('finds each kind of credential', async () => {
    const { report } = await projectWithSecrets();
    const ids = report.findings.map((f) => f.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'secret.token',
        'secret.private-key',
        'secret.assignment',
        'secret.env-file',
      ]),
    );
    // Each kind of token is its own finding, named in the title.
    const kinds = report.findings.filter((f) => f.id === 'secret.token').map((f) => f.params.kind);
    expect(kinds).toEqual(expect.arrayContaining(['AWS access key ID', 'GitHub token']));
    const token = report.findings
      .filter((f) => f.id === 'secret.token')
      .flatMap((f) => f.locations);
    expect(token.map((l) => l.path)).toEqual(
      expect.arrayContaining(['src/config.js', 'public/app.js']),
    );
  });

  it('marks credentials in public files as more severe', async () => {
    const { report } = await projectWithSecrets();
    const publicToken = report.findings.find(
      (f) => f.id === 'secret.token' && f.locations.some((l) => l.path === 'public/app.js'),
    );
    expect(publicToken?.severity).toBe('critical');
  });

  it('ignores obvious placeholders', async () => {
    const { report } = await projectWithSecrets();
    const locations = report.findings.flatMap((f) => f.locations).map((l) => l.path);
    expect(locations).not.toContain('src/placeholders.js');
  });

  it('shows only a masked prefix', async () => {
    const { report } = await projectWithSecrets();
    const redacted = report.findings
      .flatMap((f) => f.locations)
      .flatMap((l) => (l.redacted ? [l.redacted] : []));
    expect(redacted.length).toBeGreaterThan(0);
    // A private key is shown by its header line only, which is not secret.
    for (const value of redacted)
      expect(value).toMatch(/\*{4,}|^-----BEGIN [A-Z ]*PRIVATE KEY-----$/);
  });

  it('never puts a secret value into reports, renderings or AI instructions', async () => {
    const { report } = await projectWithSecrets();
    expectNoSecret(JSON.stringify(report), 'JSON report');
    expectNoSecret(renderMarkdown(report), 'Markdown');
    expectNoSecret(renderHtml(report), 'HTML');
    expectNoSecret(renderText(report, plain, { verbose: true }), 'terminal output');
    const serbian = localizeReport(structuredClone(report), 'sr');
    expectNoSecret(JSON.stringify(serbian), 'Serbian report');
    let checked = 0;
    for (const template of PROMPT_TEMPLATES) {
      for (const locale of ['en', 'sr'] as const) {
        const available = promptTemplates(report, { locale }).find((t) => t.id === template);
        if (!available?.available) continue;
        expectNoSecret(
          generatePrompt(report, { template, locale }).text,
          `prompt ${template}/${locale}`,
        );
        checked++;
      }
    }
    // security-fixes and runtime-deploy at least, in both languages.
    expect(checked).toBeGreaterThanOrEqual(4);
  });

  it('keeps files with secrets out of deployment packages', async () => {
    const files: Record<string, Uint8Array | string> = {
      ...(await fixtureFiles('build-output')),
      '.env.production': `API_TOKEN=${SECRETS.jwt}\n`,
      'assets/config.js': `window.key = '${SECRETS.stripe}';\n`,
    };
    const source = createMemorySource(files, 'site');
    const report = await analyze(source);
    const plan = await planPackage(source, report);
    expect(plan.blocked).toBeNull();
    const excluded = Object.fromEntries(plan.excluded.map((e) => [e.path, e]));
    expect(excluded['.env.production']).toMatchObject({
      reason: 'environment-file',
      optional: false,
    });
    expect(excluded['assets/config.js']).toMatchObject({
      reason: 'secret-finding',
      optional: false,
    });
    const forced = await planPackage(source, report, {
      include: ['.env.production', 'assets/config.js'],
    });
    expect(forced.files.map((f) => f.path)).not.toContain('.env.production');
    expect(forced.files.map((f) => f.path)).not.toContain('assets/config.js');
    const built = await buildPackage(source, plan, report);
    expectNoSecret(new TextDecoder('latin1').decode(built.zip), 'package ZIP');
    expectNoSecret(JSON.stringify(built.manifest), 'package manifest');
  });

  it('warns about secret-looking variables exposed to browser code', async () => {
    const files = {
      ...(await fixtureFiles('react-vite')),
      '.env.example': 'VITE_API_URL=https://api.example.test\nVITE_STRIPE_SECRET_KEY=\n',
    };
    const report = await analyze(createMemorySource(files, 'spa'));
    const finding = report.findings.find((f) => f.id === 'secret.public-variable');
    expect(finding?.detail).toContain('VITE_STRIPE_SECRET_KEY');
  });
});
