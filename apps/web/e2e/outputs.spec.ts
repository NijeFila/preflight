import { expect, test, type Download } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { analyzeZip, containing, en, sr, strip, watchPage } from './support/app';

async function bytes(download: Download): Promise<Buffer> {
  const file = await download.path();
  return readFile(file);
}

test('a static build becomes a deployment ZIP whose SHA-256 matches the download', async ({
  page,
}) => {
  const watch = await watchPage(page);
  await analyzeZip(page, 'build-output');
  const section = page.getByRole('region', { name: 'Deployment package' });
  await expect(section.getByText(/^Files in the package \(\d+\)$/)).toBeVisible();
  const before = Number(
    (await section.getByText(/^Files in the package/).textContent())?.match(/\d+/)?.[0],
  );
  await expect(section.locator('.file-list')).toHaveCount(0);
  await section.locator('details > summary').click();
  await expect(section.locator('.file-list li')).toHaveCount(before);
  await expect(section.locator('.file-list')).toContainText('index.html');
  await section.locator('details > summary').click();

  // A source map is left out by default and can be put back.
  const sourceMap = section.getByRole('checkbox', { name: /index-Dx8f2kL1\.js\.map/ });
  await expect(sourceMap).not.toBeChecked();
  await sourceMap.check();
  await expect(section.getByText(`Files in the package (${before + 1})`)).toBeVisible();
  await sourceMap.uncheck();
  await expect(section.getByText(`Files in the package (${before})`)).toBeVisible();
  await expect(section).toContainText(en('package.warning.not-built-here'));

  const zipDownload = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download ZIP' }).click();
  const zip = await zipDownload;
  expect(zip.suggestedFilename()).toBe('build-output-deploy.zip');
  const content = await bytes(zip);
  expect(content.byteLength).toBeGreaterThan(100);
  expect(content.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));

  const shown = (await section.locator('.hash-value').textContent())?.trim();
  expect(shown).toMatch(/^[0-9a-f]{64}$/);
  expect(createHash('sha256').update(content).digest('hex')).toBe(shown);

  const manifestDownload = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download manifest' }).click();
  const manifest = JSON.parse((await bytes(await manifestDownload)).toString('utf8')) as {
    archive: { name: string; sha256: string };
    files: { path: string }[];
  };
  expect(manifest.archive.sha256).toBe(shown);
  expect(manifest.archive.name).toBe(zip.suggestedFilename());
  expect(manifest.files.map((file) => file.path)).toContain('index.html');
  expect(manifest.files.map((file) => file.path)).not.toContain('assets/index-Dx8f2kL1.js.map');
  expect(watch.errors).toEqual([]);
  expect(watch.foreignRequests).toEqual([]);
});

test('a server application explains why there is no package', async ({ page }) => {
  await analyzeZip(page, 'nextjs-runtime');
  const section = page.getByRole('region', { name: 'Deployment package' });
  await expect(section).toContainText('No package for this application');
  await expect(section).toContainText(en('package.blocked.server'));
  await expect(section.getByRole('button', { name: 'Download ZIP' })).toHaveCount(0);
});

test('a cached package manifest follows the selected language', async ({ page }) => {
  await analyzeZip(page, 'build-output');
  const zipDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download ZIP', exact: true }).click();
  const zip = await bytes(await zipDownload);
  await page.getByRole('button', { name: 'SR', exact: true }).click();
  const manifestDownload = page.waitForEvent('download');
  await page
    .locator('#package-heading')
    .locator('..')
    .getByRole('button', { name: /manifest/i })
    .click();
  const manifest = JSON.parse((await bytes(await manifestDownload)).toString('utf8')) as {
    archive: { sha256: string };
    notes: string[];
  };
  expect(manifest.notes).toContain(sr('package.note.static-only'));
  expect(manifest.archive.sha256).toBe(createHash('sha256').update(zip).digest('hex'));
});

test.describe('instructions for an AI coding assistant', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('are generated, copied and downloaded', async ({ page }) => {
    await analyzeZip(page, 'nextjs-runtime');
    const section = page.getByRole('region', { name: 'Instructions for an AI coding assistant' });
    const preview = section.getByRole('region', { name: 'Instructions' });

    // Unavailable tasks stay visible, disabled, with the reason.
    const security = section.getByRole('radio', {
      name: containing(en('prompt.title.security-fixes')),
    });
    await expect(security).toBeDisabled();
    await expect(section).toContainText(en('prompt.na.security-fixes'));

    await section
      .getByRole('radio', { name: containing(en('prompt.title.runtime-deploy')) })
      .check();
    await expect(preview).toContainText(`# ${en('prompt.title.runtime-deploy')}`);
    await expect(preview).toContainText('npm run start');

    await section.getByRole('button', { name: 'Copy instructions' }).click();
    await expect(section.getByRole('status')).toHaveText('Instructions copied.');
    // The Windows clipboard turns line endings into CRLF.
    const copied = (await page.evaluate(() => navigator.clipboard.readText())).replaceAll(
      '\r\n',
      '\n',
    );
    expect(copied).toBe(await preview.textContent());

    const markdown = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Download as Markdown' }).click();
    const file = await markdown;
    expect(file.suggestedFilename()).toBe('nextjs-runtime-runtime-deploy.md');
    expect((await bytes(file)).toString('utf8')).toBe(copied);

    // The prompt language is separate from the interface language.
    await section.getByLabel('Language of the instructions').selectOption('sr');
    await expect(preview).toContainText(`# ${sr('prompt.title.runtime-deploy')}`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('target the hosting selected in the checklist', async ({ page }) => {
    await analyzeZip(page, 'nextjs-runtime');
    const section = page.getByRole('region', { name: 'Instructions for an AI coding assistant' });
    const fix = section.getByRole('radio', {
      name: containing(en('prompt.title.fix-compatibility')),
    });
    // Already compatible with the suggested Node.js hosting.
    await expect(fix).toBeDisabled();

    await strip(page)
      .getByLabel('Hosting to check against')
      .selectOption({ label: 'Static hosting' });
    await expect(fix).toBeEnabled();
    await fix.check();
    const preview = section.getByRole('region', { name: 'Instructions' });
    await expect(preview).toContainText(
      en('prompt.section.compatibility', { profile: 'Static hosting' }),
    );
  });
});

test('the report downloads as JSON and as HTML', async ({ page }) => {
  await analyzeZip(page, 'static-broken');
  const section = page.getByRole('region', { name: /^(Save the report|Čuvanje izveštaja)$/ });

  const json = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download JSON report' }).click();
  const jsonFile = await json;
  expect(jsonFile.suggestedFilename()).toBe('preflight-static-broken.json');
  const report = JSON.parse((await bytes(jsonFile)).toString('utf8')) as {
    schemaVersion: number;
    locale: string;
    source: { name: string };
    findings: unknown[];
  };
  expect(report.schemaVersion).toBe(1);
  expect(report.locale).toBe('en');
  expect(report.source.name).toBe('static-broken.zip');
  expect(report.findings.length).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'SR', exact: true }).click();
  const html = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Preuzmi izveštaj u HTML formatu' }).click();
  const htmlFile = await html;
  expect(htmlFile.suggestedFilename()).toBe('preflight-static-broken.html');
  const text = (await bytes(htmlFile)).toString('utf8');
  expect(text.startsWith('<!doctype html>')).toBe(true);
  expect(text).toContain('<html lang="sr">');
});

test('saved reports include the hosting check currently shown in the checklist', async ({
  page,
}) => {
  await analyzeZip(page, 'nextjs-runtime');
  await strip(page).getByLabel('Hosting to check against').selectOption('builtin:static');
  const section = page.getByRole('region', { name: /^(Save the report|Čuvanje izveštaja)$/ });
  const json = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download JSON report' }).click();
  const report = JSON.parse((await bytes(await json)).toString('utf8')) as {
    compatibility: { app: string; profile: { id: string }; verdict: string }[];
  };
  expect(report.compatibility).toEqual([
    expect.objectContaining({
      app: '',
      profile: expect.objectContaining({ id: 'static' }),
      verdict: 'incompatible',
    }),
  ]);

  await page.getByRole('button', { name: 'SR', exact: true }).click();
  const html = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Preuzmi izveštaj u HTML formatu' }).click();
  const content = (await bytes(await html)).toString('utf8');
  expect(content).toContain(sr('category.static'));
  expect(content).toContain(sr('compat.process.unsupported', { runtime: 'node' }));
});
