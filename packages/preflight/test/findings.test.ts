import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import { AnalysisContext } from '../src/context.js';
import { walkSource } from '../src/inventory/walk.js';
import { DEFAULT_LIMITS } from '../src/limits.js';
import { readStylesheet } from '../src/findings/html.js';
import { planPackage } from '../src/package/package.js';
import type { Finding, Report } from '../src/report/types.js';
import { openDirectory } from '../src/node/index.js';
import { createMemorySource } from '../src/source/memory.js';
import type { ProjectSource } from '../src/source/source.js';
import { FIXTURES } from './helpers/fixtures.js';

/** Credential-shaped values are built at run time so the repository holds none. */
function chars(
  length: number,
  alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}

const GITHUB_TOKEN = ['gh', 'p_', chars(36)].join('');
const GOOGLE_KEY = ['AI', 'za', chars(35)].join('');
const KEY_LABEL = ['PRIVATE', 'KEY'].join(' ');

async function run(files: Record<string, string>): Promise<Report> {
  return analyze(createMemorySource(files, 'site'));
}

function ids(report: Report): string[] {
  return report.findings.map((f) => f.id);
}

function find(report: Report, id: string): Finding | undefined {
  return report.findings.find((f) => f.id === id);
}

const PAGE = '<!doctype html><html lang="en"><head><title>Site</title></head><body>';

describe('browser API keys', () => {
  it('reports a Google API key in page code as a key to restrict, not a leaked secret', async () => {
    const report = await run({
      'index.html': `${PAGE}<script src="https://maps.googleapis.com/maps/api/js?key=${GOOGLE_KEY}"></script><script src="app.js"></script>`,
      'app.js': `initializeApp({ apiKey: "${GOOGLE_KEY}", projectId: "demo" });`,
    });
    expect(ids(report)).not.toContain('secret.token');
    const finding = find(report, 'secret.browser-key');
    expect(finding?.severity).toBe('medium');
    expect(finding?.occurrences).toBe(2);
  });

  it('keeps pages with a Google API key in the deployment package', async () => {
    const source = createMemorySource({
      'index.html': `${PAGE}<script src="app.js"></script>`,
      'app.js': `initializeApp({ apiKey: "${GOOGLE_KEY}" });`,
    });
    const plan = await planPackage(source, await analyze(source));
    expect(plan.files.map((f) => f.path)).toEqual(['app.js', 'index.html']);
  });

  it('matches Google API keys that end with a hyphen', async () => {
    const key = ['AI', 'za', chars(34), '-'].join('');
    const report = await run({ 'index.html': PAGE, 'app.js': `const key = "${key}";` });
    expect(find(report, 'secret.browser-key')?.occurrences).toBe(1);
  });
});

describe('secret patterns', () => {
  it('does not take a private key header without a key for a private key', async () => {
    const report = await run({
      'index.html': PAGE,
      'jsencrypt.js': `var key="-----BEGIN RSA ${KEY_LABEL}-----\\n";key+=this.wordwrap(this.getPrivateBaseKeyB64())+"\\n";`,
    });
    expect(ids(report)).not.toContain('secret.private-key');
  });

  it('finds a private key in PEM form and inside a JSON string', async () => {
    const body = chars(64, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/');
    const report = await run({
      'deploy/key.pem': `-----BEGIN ${KEY_LABEL}-----\n${body}\n-----END ${KEY_LABEL}-----\n`,
      'deploy/service-account.json': `{"private_key": "-----BEGIN ${KEY_LABEL}-----\\n${body}\\n-----END ${KEY_LABEL}-----\\n"}`,
    });
    const finding = find(report, 'secret.private-key');
    expect(finding?.occurrences).toBe(2);
    expect(JSON.stringify(report)).not.toContain(body.slice(0, 20));
  });

  it('skips the documented AWS example key', async () => {
    const example = ['AK', 'IA', 'IOSFODNN7', 'EXAMPLE'].join('');
    const report = await run({ 'README.md': `Set AWS_ACCESS_KEY_ID=${example}` });
    expect(ids(report)).not.toContain('secret.token');
  });

  it('finds connection strings with an empty user or a driver suffix', async () => {
    const password = `pw${chars(16)}`;
    const report = await run({
      'app.py': `REDIS_URL = "redis://:${password}@cache.internal:6379/0"\nDB = "mysql+pymysql://app:${password}@db.internal/app"\n`,
    });
    expect(find(report, 'secret.connection-string')?.occurrences).toBe(2);
  });

  it('finds secrets assigned to prefixed and camel-case names', async () => {
    const value = `v${chars(20)}1`;
    const report = await run({
      'src/db-connection.js': `const JWT_SECRET = "${value}";\nconst config = { adminPassword: "${value}" };\n`,
    });
    const finding = find(report, 'secret.assignment');
    expect(finding?.occurrences).toBe(2);
    expect(finding?.locations.map((l) => l.line)).toEqual([1, 2]);
  });

  it('does not take translations or validation rules for passwords', async () => {
    const report = await run({
      'locales/de/translation.json': '{ "password": "Passwort", "secret": "Geheimnis" }',
      'locales/es/translation.json': '{ "password": "Contraseña" }',
      'app/Http/Requests/Register.php':
        "<?php return ['password' => 'required|string|min:8|confirmed'];",
      'src/rules.js': "export const rules = { password: 'required|min:8' };",
    });
    expect(ids(report)).not.toContain('secret.assignment');
  });

  it('keeps full severity for credentials in public example folders', async () => {
    const report = await run({
      'index.html': PAGE,
      'examples/checkout.js': `const stripe = Stripe("${['sk', 'live', chars(28)].join('_')}");`,
    });
    const finding = report.findings.find(
      (f) => f.id === 'secret.token' && f.params.kind === 'Stripe live secret key',
    );
    expect(finding?.severity).toBe('critical');
  });

  it('finds private keys written as concatenated string literals', async () => {
    const lines = Array.from({ length: 3 }, () =>
      chars(64, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'),
    );
    const report = await run({
      'src/key.js': `const key = '-----BEGIN RSA ${KEY_LABEL}-----\\n' +\n${lines.map((line) => `  '${line}\\n' +`).join('\n')}\n  '-----END RSA ${KEY_LABEL}-----';\n`,
      'key.py': `KEY = (\n    "-----BEGIN ${KEY_LABEL}-----\\n"\n${lines.map((line) => `    "${line}\\n"`).join('\n')}\n)\n`,
    });
    expect(find(report, 'secret.private-key')?.occurrences).toBe(2);
    expect(JSON.stringify(report)).not.toContain(lines[0]?.slice(0, 20));
  });

  it('does not take route paths and form field names for passwords', async () => {
    const report = await run({
      'src/routes.js':
        "export const routes = { forgotPassword: '/forgot-password', resetPassword: '/auth/reset-password' };\nconst changePassword = 'change_password';",
      'src/login.js':
        "const fields = { currentPassword: 'current-password', loginPassword: 'login-password-input' };",
    });
    expect(ids(report)).not.toContain('secret.assignment');
  });

  it('reports a Gemini API key as a secret', async () => {
    const report = await run({
      'index.html': `${PAGE}<script src="assets/index.js"></script>`,
      'assets/index.js': `const ai = new GoogleGenAI({ apiKey: "${GOOGLE_KEY}" });`,
    });
    const finding = report.findings.find(
      (f) => f.id === 'secret.token' && f.params.kind === 'Gemini API key',
    );
    expect(finding?.severity).toBe('critical');
    expect(ids(report)).not.toContain('secret.browser-key');
  });

  it.each([
    [
      'a private key header followed by name-value pairs',
      'notes.txt',
      `-----BEGIN ${KEY_LABEL}-----\n${'Ab: c d '.repeat(40)}`,
    ],
    [
      'a private key header followed by spaces',
      'notes.txt',
      `-----BEGIN ${KEY_LABEL}-----\nA: ${' '.repeat(20_000)}`,
    ],
    ['repeated connection string prefixes', 'notes.js', 'redis://:'.repeat(50_000)],
    ['unclosed svg tags', 'index.html', `${PAGE}${'<svg>'.repeat(100_000)}`],
  ])(
    'scans %s quickly',
    async (_, path, content) => {
      const started = Date.now();
      await run({ [path]: content });
      expect(Date.now() - started).toBeLessThan(2000);
    },
    10_000,
  );

  it('scans a large file with many matches in linear time', async () => {
    const line = `${['AK', 'IA'].join('')}ABCDEFGHIJKLMNOP `;
    const report = await run({ 'dump.txt': `${line}\n`.repeat(50_000) });
    expect(find(report, 'secret.token')?.occurrences).toBe(50_000);
  }, 3000);
});

describe('references in built pages', () => {
  it('reads url() and @import references from stylesheets', () => {
    const css = [
      '@import "base.css";',
      "a { background: url('a.png'); }",
      'b { background: url( "b.png" ) url(c.png) url(  d.png  ); }',
      '/* url(commented.png) */ c { background: url(data:image/png;base64,xx) }',
      'd { background: url("mismatched.png\'); mask: url(#mask); }',
    ].join('\n');
    expect(readStylesheet(css)).toEqual([
      { value: 'base.css', line: 1 },
      { value: 'a.png', line: 2 },
      { value: 'b.png', line: 3 },
      { value: 'c.png', line: 3 },
      { value: 'd.png', line: 3 },
    ]);
  });

  it('reads a stylesheet full of unclosed url( quickly', () => {
    const started = Date.now();
    readStylesheet('url('.repeat(200_000));
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('keeps query strings out of the report', async () => {
    const report = await run({
      'index.html': `${PAGE}<img src="/pixel.gif?token=${GITHUB_TOKEN}">`,
    });
    expect(find(report, 'deploy.broken-reference')?.params.reference).toBe('/pixel.gif');
    expect(JSON.stringify(report)).not.toContain(GITHUB_TOKEN);
  });

  it('does not report references into folders the walk skips', async () => {
    const report = await run({
      'index.html': `${PAGE}<script src="js/vendor/modernizr.min.js"></script>`,
      'js/vendor/modernizr.min.js': '/* library */',
    });
    expect(ids(report)).not.toContain('deploy.broken-reference');
  });

  it('reads srcset candidates whose URLs contain commas', async () => {
    const report = await run({
      'index.html': `${PAGE}<img srcset="data:image/gif;base64,R0lGODlhAQABAAAAACw= 1x, /img/w_400,h_300/photo.jpg 2x" src="/img/w_400,h_300/photo.jpg">`,
      'img/w_400,h_300/photo.jpg': 'jpeg',
    });
    expect(ids(report)).not.toContain('deploy.broken-reference');
  });

  it('still reports a missing srcset candidate', async () => {
    const report = await run({ 'index.html': `${PAGE}<img srcset="/a.png 1x, /b.png 2x">` });
    expect(find(report, 'deploy.broken-reference')?.occurrences).toBe(2);
  });

  it('accepts references that carry the base path of a project site', async () => {
    const report = await run({
      'index.html': `${PAGE}<link rel="icon" href="/my-app/vite.svg"><script type="module" src="/my-app/assets/index-Dx8f2kL1.js"></script>`,
      'assets/index-Dx8f2kL1.js': 'console.log(1)',
      'vite.svg': '<svg></svg>',
    });
    expect(ids(report)).not.toContain('deploy.broken-reference');
  });

  it('reports a reference into a missing folder that only one file would explain', async () => {
    const report = await run({
      'index.html': `${PAGE}<script src="/static/app.js"></script><link rel="stylesheet" href="/site.css">`,
      'app.js': 'console.log(1)',
      'site.css': 'body { margin: 0 }',
    });
    expect(find(report, 'deploy.broken-reference')?.params.reference).toBe('/static/app.js');
  });

  it('reads pages full of unclosed meta tags quickly', async () => {
    const started = Date.now();
    await run({ 'index.html': `${PAGE}${'<meta'.repeat(100_000)}` });
    expect(Date.now() - started).toBeLessThan(2000);
  }, 10_000);
});

describe('file classification', () => {
  it('reports Thumbs.db as a system file, not a database export', async () => {
    const report = await run({ 'index.html': PAGE, 'images/Thumbs.db': 'x' });
    expect(ids(report)).toContain('exposure.dev-files');
    expect(ids(report)).not.toContain('exposure.database-dump');
  });

  it('reports source maps of ES and CommonJS modules', async () => {
    const report = await run({
      'index.html': PAGE,
      'app.mjs.map': '{}',
      'legacy.cjs.map': '{}',
    });
    expect(find(report, 'exposure.source-map')?.occurrences).toBe(2);
  });

  it('names every hosting provider that has its own settings', async () => {
    const report = await run({
      'index.html': PAGE,
      'netlify.toml': '[build]\npublish = "."\n',
      'vercel.json': '{}',
    });
    const providers = report.findings
      .filter((f) => f.id === 'deploy.provider-config')
      .map((f) => f.params.provider)
      .sort();
    expect(providers).toEqual(['netlify', 'vercel']);
  });

  it('does not count an SVG title as the page title', async () => {
    const report = await run({
      'index.html':
        '<!doctype html><html lang="en"><head></head><body><svg><title>Logo</title></svg></body></html>',
    });
    expect(ids(report)).toContain('seo.missing-title');
  });

  it('does not ask for a 404 page to be indexed', async () => {
    const report = await run({
      'index.html': PAGE,
      '404.html': `${PAGE}<meta name="robots" content="noindex">`,
    });
    expect(ids(report)).not.toContain('seo.noindex');
  });
});

describe('deployment packages and credentials', () => {
  it('always leaves out credential files', async () => {
    const source = createMemorySource({
      'index.html': PAGE,
      '.git-credentials': 'https://user:token@example.com',
      '.pgpass': 'db:5432:app:app:secret',
      '.my.cnf': '[client]\npassword=x',
      '.dev.vars': 'API_TOKEN=x',
      '.envrc': 'export API_TOKEN=x',
      '.aws/credentials': '[default]',
      'certs/site.p12': 'binary',
    });
    const plan = await planPackage(source, await analyze(source), {
      include: ['certs/site.p12', '.envrc'],
    });
    expect(plan.files.map((f) => f.path)).toEqual(['index.html']);
    expect(plan.excluded.every((e) => !e.optional)).toBe(true);
  });

  it('lets a file with only a heuristic secret match be put back', async () => {
    const value = `v${chars(20)}1`;
    const source = createMemorySource({
      'index.html': `${PAGE}<script src="config.js"></script>`,
      'config.js': `window.config = { api_key: "${value}" };`,
    });
    const report = await analyze(source);
    const plan = await planPackage(source, report);
    expect(plan.excluded).toContainEqual({
      path: 'config.js',
      reason: 'secret-finding',
      optional: true,
    });
    const restored = await planPackage(source, report, { include: ['config.js'] });
    expect(restored.files.map((f) => f.path)).toEqual(['config.js', 'index.html']);
  });

  it('refuses a package whose index.html had to be left out', async () => {
    const source = createMemorySource({
      'index.html': `${PAGE}<script>const t = "${GITHUB_TOKEN}";</script>`,
    });
    const plan = await planPackage(source, await analyze(source));
    expect(plan.blocked?.code).toBe('package.blocked.index-excluded');
  });

  it('warns about files left out because of a credential', async () => {
    const source = createMemorySource({
      'index.html': `${PAGE}<script src="app.js"></script>`,
      'app.js': `const t = "${GITHUB_TOKEN}";`,
    });
    const plan = await planPackage(source, await analyze(source));
    const warning = plan.warnings.find((w) => w.code === 'package.warning.secret-exclusions');
    expect(warning?.params.files).toBe('app.js');
  });

  it('leaves out a text file larger than the text limit when it holds a credential', async () => {
    const limits = { maxTextFileBytes: 1024 };
    const source = createMemorySource({
      'index.html': `${PAGE}<script src="app.js"></script>`,
      'app.js': `${'x'.repeat(2048)}\nconst t = "${GITHUB_TOKEN}";`,
    });
    const plan = await planPackage(source, await analyze(source, { limits }), { limits });
    expect(plan.files.map((f) => f.path)).toEqual(['index.html']);
    expect(plan.excluded).toContainEqual(
      expect.objectContaining({ path: 'app.js', reason: 'secret-finding' }),
    );
    expect(plan.warnings.map((w) => w.code)).not.toContain('package.warning.unscanned');
  });

  it('checks large files in any text format and keeps large binary files', async () => {
    const limits = { maxTextFileBytes: 1024 };
    const source = createMemorySource({
      'index.html': PAGE,
      'events.ics': `${'BEGIN:VCALENDAR\n'.repeat(200)}X-TOKEN:${GITHUB_TOKEN}\n`,
      'downloads/app.dmg': new Uint8Array(4096).map((_, i) => i % 7),
    });
    const plan = await planPackage(source, await analyze(source, { limits }), { limits });
    expect(plan.files.map((f) => f.path)).toEqual(['downloads/app.dmg', 'index.html']);
    expect(plan.excluded).toContainEqual(
      expect.objectContaining({ path: 'events.ics', reason: 'secret-finding' }),
    );
  });
});

describe('scanning large files', () => {
  const limits = { maxTextFileBytes: 1024 };
  /** Lines of 100 bytes, so line n starts at byte 100 * (n - 1). */
  const line = (text = '') => text.padEnd(99, ' ');
  const counting = (source: ProjectSource, reads: Map<string, number>): ProjectSource => ({
    kind: source.kind,
    name: source.name,
    list: (directory) => source.list(directory),
    read: (path) => {
      reads.set(path, (reads.get(path) ?? 0) + 1);
      return source.read(path);
    },
  });

  it('checks text of any size for credentials, part by part, with the right lines', async () => {
    // Parts are 64 KiB: the token on line 656 crosses the first boundary at byte 65,536.
    const lines = Array.from({ length: 2000 }, () => line('let a = 1;'));
    for (const index of [0, 655, 1999]) lines[index] = line(`const t = "${GITHUB_TOKEN}";`);
    const report = await analyze(
      createMemorySource({ 'index.html': PAGE, 'bundle.js': lines.join('\n') }),
      { limits },
    );
    const token = find(report, 'secret.token');
    expect(token?.occurrences).toBe(3);
    expect(token?.locations.map((l) => l.line)).toEqual([1, 656, 2000]);
  });

  it('keeps line numbers when a character is split between two parts', async () => {
    const lines = Array.from({ length: 2000 }, () => line('let a = 1;'));
    // Three-byte characters from byte 65,501 put one across the boundary at 65,536.
    lines[655] = line(`x${'€'.repeat(20)}`);
    lines[656] = line(`const t = "${GITHUB_TOKEN}";`);
    const report = await analyze(
      createMemorySource({ 'index.html': PAGE, 'bundle.js': lines.join('\n') }),
      { limits },
    );
    expect(find(report, 'secret.token')?.locations).toEqual([
      expect.objectContaining({ path: 'bundle.js', line: 657 }),
    ]);
  });

  it('keeps UTF-16 code units whole when the text limit is odd', async () => {
    const lines = Array.from({ length: 400 }, () => line('let a = 1;'));
    lines[330] = line(`const t = "${GITHUB_TOKEN}";`);
    const text = `\ufeff${lines.join('\n')}`;
    const bytes = new Uint8Array(text.length * 2);
    for (let i = 0; i < text.length; i++) {
      bytes[2 * i] = text.charCodeAt(i) & 0xff;
      bytes[2 * i + 1] = text.charCodeAt(i) >> 8;
    }
    const report = await analyze(createMemorySource({ 'index.html': PAGE, 'data.json': bytes }), {
      limits: { maxTextFileBytes: 65_537 },
    });
    expect(find(report, 'secret.token')?.locations).toEqual([
      expect.objectContaining({ path: 'data.json', line: 331 }),
    ]);
  });

  it('checks large source files of the languages it analyzes', async () => {
    const report = await analyze(
      createMemorySource({
        'index.php': `<?php\n${'// x\n'.repeat(400)}$token = "${GITHUB_TOKEN}";\n`,
      }),
      { limits },
    );
    expect(find(report, 'secret.token')?.locations).toEqual([
      expect.objectContaining({ path: 'index.php', line: 402 }),
    ]);
  });

  it('reads large files only when their format may hold text', async () => {
    const reads = new Map<string, number>();
    const source = createMemorySource({
      'index.html': PAGE,
      'hero.png': new Uint8Array(4096),
      'build/game.data': new Uint8Array(4096).map((_, i) => i % 7),
      'backup/data.sql': `${'-- x\n'.repeat(1000)}INSERT INTO keys VALUES ('${GITHUB_TOKEN}');\n`,
    });
    const report = await analyze(counting(source, reads), { limits });
    expect([...reads.keys()].sort()).toEqual(['backup/data.sql', 'build/game.data', 'index.html']);
    expect(find(report, 'secret.token')?.locations).toEqual([
      expect.objectContaining({ path: 'backup/data.sql', line: 1001 }),
    ]);
    expect(report.limitations.map((l) => l.code)).not.toContain('limitation.text-too-large');
  });

  it('reads each file of an analysis once', async () => {
    for (const name of ['react-vite', 'monorepo', 'static-broken', 'laravel']) {
      const reads = new Map<string, number>();
      await analyze(counting(await openDirectory(`${FIXTURES}${name}`), reads));
      expect([...reads].filter(([, count]) => count > 1)).toEqual([]);
    }
  });

  it('does not keep the text of scanned files', async () => {
    const reads = new Map<string, number>();
    const source = counting(
      createMemorySource({ 'index.html': PAGE, 'notes.txt': 'hello' }),
      reads,
    );
    const inventory = await walkSource(source, { limits: DEFAULT_LIMITS });
    const context = new AnalysisContext(source, inventory, DEFAULT_LIMITS);
    const text = async () => {
      const parts: string[] = [];
      for await (const part of context.textParts('notes.txt')) parts.push(part.text);
      return parts;
    };
    expect(await text()).toEqual(['hello']);
    expect(await context.readText('notes.txt')).toBe('hello');
    expect(reads.get('notes.txt')).toBe(2);
    expect(await text()).toEqual(['hello']);
    expect(reads.get('notes.txt')).toBe(2);
  });
});
