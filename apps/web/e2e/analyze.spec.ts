import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { analyzeZip, chooseZip, en, sr, strip, watchPage } from './support/app';
import { FIXTURES_DIR, zipPath } from './support/fixtures';

test('small projects show the checks before the completed report', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const phases: { name: string; time: number }[] = [];
    (window as unknown as { analysisPhases: typeof phases }).analysisPhases = phases;
    new MutationObserver(() => {
      const phase = document.querySelector('.phase[aria-current="step"]');
      const name = phase?.textContent.trim() ?? '';
      if (name && phases.at(-1)?.name !== name) phases.push({ name, time: performance.now() });
    }).observe(document, { childList: true, subtree: true, attributes: true });
  });
  await analyzeZip(page, 'build-output');
  const phases = await page.evaluate(
    () =>
      (window as unknown as { analysisPhases: { name: string; time: number }[] }).analysisPhases,
  );
  expect(phases.map((phase) => phase.name)).toEqual([
    'Reading the file list, in progress',
    'Recognizing frameworks and requirements, in progress',
    'Checking file contents, in progress',
    'Preparing the results, in progress',
  ]);
  expect((phases.at(-1)?.time ?? 0) - (phases[0]?.time ?? 0)).toBeGreaterThan(600);
  await expect(
    page.getByRole('status', { name: '' }).filter({ hasText: 'Analysis complete' }),
  ).toBeVisible();
  await expect(page.locator('h1')).toBeFocused();
});

test('a completed small analysis can still be cancelled before its results are shown', async ({
  page,
}) => {
  await page.goto('./#/analyze');
  await chooseZip(page, 'build-output');
  await expect(page.locator('.phase.current')).toContainText('Preparing the results');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('The analysis was cancelled.');
  await chooseZip(page, 'react-vite');
  await expect(page.locator('h1')).toHaveText('Results for react-vite.zip');
});

test('a React SPA is a static site that needs a routing fallback', async ({ page }) => {
  const watch = await watchPage(page);
  await analyzeZip(page, 'react-vite');
  await expect(page).toHaveTitle('Results for react-vite.zip – Preflight');
  await expect(page.getByText(en('recommend.compatible', { category: 'static' }))).toBeVisible();
  await expect(strip(page).getByLabel('Hosting to check against')).toHaveValue('builtin:static');
  await expect(strip(page)).toContainText('Compatible');

  const summary = page.getByRole('region', { name: 'What this project needs' });
  await expect(summary).toContainText(en('execution.none'), { ignoreCase: true });
  await expect(summary.locator('dd code').first()).toHaveText('npm run build');
  await expect(summary).toContainText(en('requirement.spa-fallback'));

  const findings = page.getByRole('region', { name: 'Findings', exact: true });
  const fallback = findings.locator('details', {
    hasText: en('finding.deploy.spa-fallback.title'),
  });
  await expect(fallback).toBeVisible();
  await fallback.locator('summary').click();
  await expect(fallback).toContainText('deploy.spa-fallback');
  await expect(fallback).toContainText('Heuristic: likely, but not proven.');
  expect(watch.errors).toEqual([]);
  expect(watch.foreignRequests).toEqual([]);
});

test('problems in a static site are grouped by priority', async ({ page }) => {
  await analyzeZip(page, 'static-broken');
  const findings = page.getByRole('region', { name: 'Findings', exact: true });
  const fixFirst = findings.getByRole('region', { name: /^Fix before deploying/ });
  await expect(fixFirst.getByRole('heading')).toHaveText('Fix before deploying (6)');
  const phpinfo = fixFirst.locator('details', { hasText: en('finding.exposure.phpinfo.title') });
  await phpinfo.locator('summary').click();
  await expect(phpinfo).toContainText(en('finding.exposure.phpinfo.fix'));
  await expect(phpinfo.locator('.locations code')).toHaveText('phpinfo.php:1');
  await expect(phpinfo).toContainText('Confirmed: observed directly in the files.');
  await expect(findings.getByRole('region', { name: /^Good to know/ })).toContainText(
    en('finding.exposure.source-map.title'),
  );
  await expect(strip(page).locator('.cell', { hasText: 'Security' })).toContainText('Fix first');
});

test('switching the hosting profile re-evaluates compatibility without a new analysis', async ({
  page,
}) => {
  await analyzeZip(page, 'nextjs-runtime');
  await expect(page.getByText(en('recommend.compatible', { category: 'node' }))).toBeVisible();
  const checklist = strip(page);
  await expect(checklist.locator('.strip-verdict')).toHaveText('Compatible');

  await checklist.getByLabel('Hosting to check against').selectOption({ label: 'Static hosting' });
  await expect(checklist.locator('.strip-verdict')).toHaveText('Not compatible');
  const server = checklist.locator('.cell', { hasText: 'Server' });
  await expect(server).toContainText('Not met');
  await expect(server).toContainText('Node.js process');
  await expect(checklist.locator('.cell', { hasText: 'Database' })).toContainText('PostgreSQL');

  const hosting = page.getByRole('region', { name: 'Hosting check' });
  await expect(hosting).toContainText(
    en('compat.verdict.incompatible', { profile: 'Static hosting', unmet: 1 }),
  );
  await expect(hosting).toContainText(en('compat.process.unsupported', { runtime: 'node' }));

  await checklist
    .getByLabel('Hosting to check against')
    .selectOption({ label: 'Container hosting' });
  await expect(hosting).toContainText('Container hosting');
});

test('a hosting profile can be loaded from a JSON file, and invalid ones are explained', async ({
  page,
}) => {
  await analyzeZip(page, 'nextjs-runtime');
  const hosting = page.getByRole('region', { name: 'Hosting check' });

  let chooser = page.waitForEvent('filechooser');
  await hosting.getByRole('button', { name: 'Load a hosting profile (JSON)' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, id: 'Bad Id', name: 'Broken' })),
  });
  await expect(hosting.getByRole('alert')).toContainText(
    'The profile was not loaded because it has these problems:',
  );
  await expect(hosting.getByRole('alert')).toContainText('profile.id');

  const profile = {
    schemaVersion: 1,
    id: 'acme-node',
    name: 'Acme Node plan',
    runtimes: { node: { supported: true, versions: ['18'] } },
    processes: { persistent: true },
    databases: { engines: [{ engine: 'postgresql' }] },
    deployment: { buildOnServer: true },
  };
  chooser = page.waitForEvent('filechooser');
  await hosting.getByRole('button', { name: 'Load a hosting profile (JSON)' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'acme.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(profile)),
  });
  await expect(hosting.getByRole('status')).toHaveText(
    'Loaded Acme Node plan. It is now selected in the checklist.',
  );
  await expect(strip(page).getByLabel('Hosting to check against')).toHaveValue('custom:0');
  // The project needs Node.js >=20.9; the plan offers only 18.
  await expect(hosting).toContainText(
    en('compat.runtime.version-unmet', { runtime: 'node', range: '>=20.9', available: '18' }),
  );
});

test('an invalid archive shows the malformed-archive error', async ({ page }) => {
  const watch = await watchPage(page);
  await page.goto('./#/analyze');
  await chooseZip(page, 'invalid');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('The project could not be analyzed.');
  await expect(alert).toContainText('This file is not a valid ZIP archive, or it is damaged.');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Check an existing project' }),
  ).toBeVisible();
  expect(watch.errors).toEqual([]);
});

test('cancelling a large analysis returns to the input view', async ({ page }) => {
  await page.goto('./#/analyze');
  await chooseZip(page, 'large');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Analyzing the project' }),
  ).toBeVisible();
  await expect(page.getByText(/^Files (found|checked):/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Check an existing project' }),
  ).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('The analysis was cancelled.');

  // A fresh worker takes the next analysis.
  await chooseZip(page, 'react-vite');
  await expect(page.locator('h1')).toHaveText('Results for react-vite.zip');
});

test('the page stays responsive while a large project is analyzed', async ({ page }) => {
  await page.goto('./#/analyze');
  // Records the longest gap between animation frames while the progress view is shown.
  await page.evaluate(() => {
    const state = { longest: 0, frames: 0, last: 0 };
    (window as unknown as { frameGaps: typeof state }).frameGaps = state;
    const tick = (now: number): void => {
      const working = document.querySelector('.working') !== null;
      if (working && state.last > 0) {
        state.longest = Math.max(state.longest, now - state.last);
        state.frames++;
      }
      state.last = working ? now : 0;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await chooseZip(page, 'large');
  await expect(page.locator('h1')).toHaveText('Results for large.zip', { timeout: 60_000 });
  const gaps = await page.evaluate(
    () => (window as unknown as { frameGaps: { longest: number; frames: number } }).frameGaps,
  );
  test.info().annotations.push({
    type: 'frame gap',
    description: `longest ${Math.round(gaps.longest)} ms over ${gaps.frames} frames`,
  });
  expect(gaps.frames).toBeGreaterThan(10);
  expect(gaps.longest).toBeLessThan(250);
});

test('switching the language keeps the results and changes their text', async ({ page }) => {
  await analyzeZip(page, 'nextjs-runtime');
  await strip(page)
    .getByLabel('Hosting to check against')
    .selectOption({ label: 'Static hosting' });
  await page.getByRole('button', { name: 'SR', exact: true }).click();

  await expect(page.locator('html')).toHaveAttribute('lang', 'sr');
  await expect(page.locator('h1')).toHaveText('Rezultati za nextjs-runtime.zip');
  await expect(page.getByText(sr('recommend.compatible', { category: 'node' }))).toBeVisible();
  const checklist = strip(page);
  await expect(checklist.locator('.strip-verdict')).toHaveText('Nije kompatibilno');
  await expect(checklist.getByLabel('Hosting za proveru')).toHaveValue('builtin:static');
  const hosting = page.getByRole('region', { name: 'Provera hostinga' });
  await expect(hosting).toContainText(sr('compat.process.unsupported', { runtime: 'node' }));
  // Built-in hosting is named in the reader's language.
  await expect(hosting).toContainText(
    sr('compat.verdict.incompatible', { profile: sr('category.static'), unmet: 1 }),
  );

  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('Results for nextjs-runtime.zip');
  await expect(strip(page).locator('.strip-verdict')).toHaveText('Not compatible');
});

test('a monorepo offers one result per application', async ({ page }) => {
  await analyzeZip(page, 'monorepo');
  const select = page.getByLabel('Application', { exact: true });
  // The first deployable application is shown first, not the workspace root.
  await expect(select).toHaveValue('apps/api');
  await expect(page.getByText(en('recommend.compatible', { category: 'node' }))).toBeVisible();
  await expect(page.getByRole('region', { name: 'Deployment package' })).toContainText(
    en('package.blocked.server'),
  );

  await select.selectOption('apps/docs');
  await expect(page.getByText(en('recommend.compatible', { category: 'static' }))).toBeVisible();
  await expect(strip(page).getByLabel('Hosting to check against')).toHaveValue('builtin:static');

  await select.selectOption('packages/ui');
  await expect(
    page.getByText('This part of the project is not deployed on its own.', { exact: false }),
  ).toBeVisible();
  await expect(strip(page)).toHaveCount(0);
});

test('a folder can be chosen where the browser offers only the folder input', async ({
  page,
  isMobile,
}) => {
  // Without the File System Access API the app falls back to <input webkitdirectory>.
  await page.addInitScript(() => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });
  await page.goto('./#/analyze');
  if (isMobile) {
    // Phones cannot pick folders: the option is hidden and the page says why.
    await expect(page.getByRole('button', { name: 'Choose a folder', exact: true })).toHaveCount(0);
    await expect(
      page.getByText('This browser cannot open folders', { exact: false }),
    ).toBeVisible();
    return;
  }
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a folder', exact: true }).click();
  await (await chooser).setFiles(path.join(FIXTURES_DIR, 'react-vite'));
  await expect(page.locator('h1')).toHaveText('Results for react-vite', { timeout: 30_000 });
  await expect(page.getByText(en('recommend.compatible', { category: 'static' }))).toBeVisible();
});

test('a ZIP file dropped on the drop zone is analyzed', async ({ page }) => {
  await page.goto('./#/analyze');
  const base64 = (await readFile(zipPath('build-output'))).toString('base64');
  await page.locator('.dropzone').evaluate((zone, data) => {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'build-output.zip', { type: 'application/zip' }));
    zone.dispatchEvent(
      new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }),
    );
  }, base64);
  await expect(page.locator('h1')).toHaveText('Results for build-output.zip', { timeout: 30_000 });
});
