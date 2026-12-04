import { test, type Locator, type Page } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeZip, settle, strip } from './support/app';

const OUTPUT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../docs/screenshots',
);

async function capture(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await settle(page);
  // Focus rings and hover states from scripted clicks are not part of the picture.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(0, 0);
  await page.screenshot({ path: path.join(OUTPUT, name) });
}

/** Scrolls so the element sits a little below the top of the viewport. */
async function scrollTo(page: Page, target: Locator): Promise<void> {
  await target.evaluate((element) =>
    window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 24),
  );
}

async function answer(page: Page, option: string): Promise<void> {
  await page.getByRole('radio', { name: option }).check();
  await page.locator('form button[type="submit"]').click();
}

test('home', async ({ page }) => {
  await page.goto('./');
  await capture(page, 'home.png');
});

test('advisor question', async ({ page }) => {
  await page.goto('./#/advisor');
  await answer(page, 'A website for a company, a person or a project');
  await answer(page, 'Ready-made HTML files, or an export from a site builder');
  await page.getByRole('radio', { name: 'Yes' }).check();
  await capture(page, 'advisor-question.png');
});

test('advisor result', async ({ page }) => {
  await page.goto('./#/advisor');
  await answer(page, 'A website for a company, a person or a project');
  await answer(page, 'With WordPress');
  await answer(page, 'One');
  await answer(page, 'Less than 1 GB');
  await answer(page, 'Yes');
  await answer(page, 'Up to 10,000');
  await answer(page, 'Some: I can use a control panel and upload files');
  await answer(page, "I don't know");
  await capture(page, 'advisor-result.png');
});

test('analysis summary', async ({ page }) => {
  await analyzeZip(page, 'nextjs-runtime');
  await strip(page)
    .getByLabel('Hosting to check against')
    .selectOption({ label: 'Static hosting' });
  await capture(page, 'analysis-summary.png');
});

test('analysis findings', async ({ page }) => {
  await analyzeZip(page, 'static-broken');
  const findings = page.getByRole('region', { name: 'Findings', exact: true });
  await findings.getByText('phpinfo() page').click();
  await scrollTo(page, findings);
  await capture(page, 'analysis-findings.png');
});

test('analysis package', async ({ page }) => {
  await analyzeZip(page, 'build-output');
  const section = page.getByRole('region', { name: 'Deployment package' });
  await section.getByRole('button', { name: 'Download ZIP' }).click();
  await section.getByText('SHA-256 of the ZIP file').waitFor();
  await scrollTo(page, section);
  await capture(page, 'analysis-package.png');
});

test('ai instructions', async ({ page }) => {
  await analyzeZip(page, 'nextjs-runtime');
  const section = page.getByRole('region', { name: 'Instructions for an AI coding assistant' });
  await scrollTo(page, section);
  await capture(page, 'ai-instructions.png');
});

test('mobile home', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto('http://localhost:4173/');
  await capture(page, 'mobile-home.png');
  await context.close();
});
