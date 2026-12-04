import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { analyzeZip, settle } from './support/app';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function audit(page: Page): Promise<void> {
  await settle(page);
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const violations = results.violations.map(
    (violation) =>
      `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`,
  );
  expect(violations).toEqual([]);
}

async function answerFirst(page: Page): Promise<void> {
  await page.getByRole('radio').first().check();
  await page.locator('form button[type="submit"]').click();
}

for (const lang of ['en', 'sr'] as const) {
  test.describe(`accessibility (${lang})`, () => {
    test('home', async ({ page }) => {
      await page.goto(`./?lang=${lang}`);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await audit(page);
    });

    test('advisor step', async ({ page }) => {
      await page.goto(`./?lang=${lang}#/advisor`);
      await answerFirst(page);
      // A step with help text and a missing-answer message.
      await answerFirst(page);
      await page.locator('form button[type="submit"]').click();
      await expect(page.getByRole('alert')).toBeVisible();
      await audit(page);
    });

    test('advisor result', async ({ page }) => {
      await page.goto(`./?lang=${lang}#/advisor`);
      while ((await page.locator('form').count()) > 0) await answerFirst(page);
      await expect(page.locator('.answer-panel')).toBeVisible();
      await audit(page);
    });

    test('analysis results', async ({ page }) => {
      await analyzeZip(page, 'static-broken', `?lang=${lang}`);
      // Audit the folded content too.
      await page
        .locator('details')
        .evaluateAll((elements) =>
          elements.forEach((element) => ((element as HTMLDetailsElement).open = true)),
        );
      await audit(page);
    });

    test('analysis results of a server application', async ({ page }) => {
      await analyzeZip(page, 'nextjs-runtime', `?lang=${lang}`);
      await page.locator('.strip select').selectOption('builtin:static');
      await page
        .locator('details')
        .evaluateAll((elements) =>
          elements.forEach((element) => ((element as HTMLDetailsElement).open = true)),
        );
      await audit(page);
    });
  });
}
