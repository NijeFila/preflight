import { translate, type MessageKey } from '@nijefila/preflight';
import { expect, type Page } from '@playwright/test';
import { zipPath, type FixtureZip } from './fixtures';

export const ORIGIN = 'http://localhost:4173';

export interface PageWatch {
  /** Console errors, uncaught exceptions and Content-Security-Policy violations. */
  errors: string[];
  /** Requests to anything other than the app's own origin. */
  foreignRequests: string[];
}

export async function watchPage(page: Page): Promise<PageWatch> {
  const watch: PageWatch = { errors: [], foreignRequests: [] };
  page.on('console', (message) => {
    if (message.type() === 'error') watch.errors.push(message.text());
  });
  page.on('pageerror', (error) => watch.errors.push(error.message));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') return;
    if (url.origin !== ORIGIN) watch.foreignRequests.push(request.url());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  return watch;
}

export async function chooseZip(
  page: Page,
  name: FixtureZip,
  button: string | RegExp = 'Choose a ZIP file',
): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button, exact: typeof button === 'string' }).click();
  await (await chooser).setFiles(zipPath(name));
}

/** Opens the analyze view, picks a fixture ZIP and waits for the results. */
export async function analyzeZip(page: Page, name: FixtureZip, query = ''): Promise<void> {
  await page.goto(`./${query}#/analyze`);
  await chooseZip(page, name, query.includes('lang=sr') ? 'Izaberi ZIP fajl' : 'Choose a ZIP file');
  await expect(page.locator('h1')).toHaveText(
    new RegExp(`(Results for|Rezultati za) ${name}\\.zip`),
    { timeout: 30_000 },
  );
}

/** Waits for the verdict strip's one-time animation to end. */
export async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
}

export function strip(page: Page) {
  return page.getByRole('region', { name: /^(Checklist|Kontrolna lista)$/ });
}

/** Engine messages in English or Serbian, so tests follow the library's wording. */
export function en(key: string, params: Record<string, string | number> = {}): string {
  return translate('en', key as MessageKey, params);
}

export function sr(key: string, params: Record<string, string | number> = {}): string {
  return translate('sr', key as MessageKey, params);
}

/** Matches text that contains `text` literally. */
export function containing(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
}
