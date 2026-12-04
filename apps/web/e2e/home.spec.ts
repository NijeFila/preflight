import { expect, test } from '@playwright/test';
import { watchPage } from './support/app';

test('home renders in English without errors, CSP violations or outside requests', async ({
  page,
}) => {
  const watch = await watchPage(page);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Preflight');
  await expect(page.getByRole('heading', { level: 1, name: 'Preflight' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Find the hosting I need' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Check an existing project' }),
  ).toBeVisible();
  await expect(
    page.getByText('Everything runs on this device. Your files are not uploaded.'),
  ).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText(
    'No files leave this device. No cookies, no analytics.',
  );
  await expect(page.getByRole('link', { name: 'Source code on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/NijeFila/preflight',
  );

  // The self-hosted font loads under font-src 'self'.
  const fontLoaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return document.fonts.check('16px "Atkinson Hyperlegible Next Variable"');
  });
  expect(fontLoaded).toBe(true);
  expect(watch.errors).toEqual([]);
  expect(watch.foreignRequests).toEqual([]);
});

test('home renders in Serbian with ?lang=sr', async ({ page }) => {
  const watch = await watchPage(page);
  await page.goto('./?lang=sr');
  await expect(page.locator('html')).toHaveAttribute('lang', 'sr');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Pronađi hosting koji mi treba' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Proveri postojeći projekat' }),
  ).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Nijedan fajl ne napušta ovaj uređaj.');
  expect(watch.errors).toEqual([]);
  expect(watch.foreignRequests).toEqual([]);
});

test('the language choice is remembered and is the only thing stored', async ({
  page,
  context,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'SR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'sr');
  await expect(page.getByRole('button', { name: 'SR', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)))).toEqual({
    'preflight.lang': 'sr',
  });
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  expect(await context.cookies()).toEqual([]);

  await page.reload();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Pronađi hosting koji mi treba' }),
  ).toBeVisible();
});

test('the starting points lead to the advisor and the analyzer', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Start the questions' }).click();
  await expect(page).toHaveURL(/#\/advisor$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Find the hosting you need' }),
  ).toBeFocused();
  await page.goBack();
  await page.getByRole('link', { name: 'Check a project' }).first().click();
  await expect(page).toHaveURL(/#\/analyze$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Check an existing project' }),
  ).toBeFocused();
});
