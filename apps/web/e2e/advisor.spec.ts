import { expect, test, type Page } from '@playwright/test';
import { en, sr, watchPage } from './support/app';

async function answer(page: Page, option: string): Promise<void> {
  await page.getByRole('radio', { name: option, exact: true }).check();
  await page.locator('form button[type="submit"]').click();
}

function question(page: Page) {
  return page.getByRole('group').getByRole('heading', { level: 2 });
}

test('a WordPress site leads to shared hosting, with going back and changing an answer', async ({
  page,
}) => {
  const watch = await watchPage(page);
  await page.goto('./#/advisor');
  await expect(page).toHaveTitle('Find the hosting you need – Preflight');
  await expect(page.getByText('Question 1 of', { exact: false })).toBeVisible();

  await answer(page, en('advisor.o.purpose.website'));
  await answer(page, en('advisor.o.platform.static'));
  // Static files make the database question relevant: nine questions in all.
  await expect(question(page)).toHaveText(en('advisor.q.database'));
  await expect(page.getByText('Question 3 of 9')).toBeVisible();
  await expect(page.getByText(en('advisor.h.database'))).toBeVisible();
  await expect(question(page)).toBeFocused();

  await page.getByRole('button', { name: 'Back' }).click();
  await expect(question(page)).toHaveText(en('advisor.q.platform'));
  await expect(page.getByRole('radio', { name: en('advisor.o.platform.static') })).toBeChecked();
  await answer(page, en('advisor.o.platform.wordpress'));
  // WordPress always has a database, so that question disappears.
  await expect(question(page)).toHaveText(en('advisor.q.sites'));
  await expect(page.getByText('Question 3 of 8')).toBeVisible();

  await answer(page, en('advisor.o.sites.one'));
  await answer(page, en('advisor.o.storage.under-1'));
  await answer(page, en('advisor.o.email.yes'));
  await answer(page, en('advisor.o.traffic.small'));
  await answer(page, en('advisor.o.experience.basic'));
  await expect(page.getByRole('button', { name: 'Show the result' })).toBeVisible();
  await answer(page, en('advisor.o.location.none'));

  await expect(
    page.getByRole('heading', { level: 1, name: 'Your hosting recommendation' }),
  ).toBeFocused();
  await expect(page).toHaveTitle('Hosting recommendation – Preflight');
  await expect(page.getByRole('heading', { level: 2, name: en('category.shared') })).toBeVisible();
  await expect(page.getByText('A clear match for your answers.')).toBeVisible();
  await expect(page.getByText(en('advisor.reason.wordpress'))).toBeVisible();
  const known = page.getByRole('region', { name: 'Follows from your answers' });
  await expect(known).toContainText(en('advisor.known.database-mysql'));
  await expect(known).toContainText(en('advisor.known.email'));
  await expect(page.getByRole('region', { name: 'Based on your estimates' })).toContainText(
    en('advisor.estimate.storage-under', { max: 1 }),
  );
  await expect(page.getByRole('region', { name: 'Still unknown' })).toContainText('Nothing here.');
  await expect(page.getByRole('region', { name: 'Alternatives' })).toContainText(
    en('category.managed'),
  );
  await expect(page.getByRole('region', { name: 'Next steps' })).toContainText(
    en('advisor.step.compare', { category: 'shared' }),
  );

  // Changing answers returns to the last question with the answer kept.
  await page.getByRole('button', { name: 'Change answers' }).click();
  await expect(question(page)).toHaveText(en('advisor.q.location'));
  await expect(
    page.getByRole('radio', { name: en('advisor.o.location.none'), exact: true }),
  ).toBeChecked();

  // The language switch re-renders the result without losing the answers.
  await answer(page, en('advisor.o.location.none'));
  await page.getByRole('button', { name: 'SR', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: sr('category.shared') })).toBeVisible();

  await page.getByRole('button', { name: 'Počni ispočetka' }).click();
  await expect(page.getByText('Pitanje 1 od')).toBeVisible();
  expect(watch.errors).toEqual([]);
});

test('answering "I don\'t know" keeps the unknowns visible in the result', async ({ page }) => {
  await page.goto('./#/advisor');
  // Every question offers an "I don't know" answer.
  for (const id of [
    'purpose',
    'platform',
    'database',
    'sites',
    'storage',
    'email',
    'traffic',
    'experience',
    'location',
  ]) {
    await expect(question(page)).toHaveText(en(`advisor.q.${id}`));
    await answer(page, en(`advisor.o.${id}.unknown`));
  }

  await expect(page.getByRole('heading', { level: 2, name: en('category.shared') })).toBeVisible();
  await expect(page.getByText('A likely match.', { exact: false })).toBeVisible();
  const unknowns = page.getByRole('region', { name: 'Still unknown' });
  await expect(unknowns).toContainText(en('advisor.unknown.database'));
  await expect(unknowns).toContainText(en('advisor.unknown.storage'));
  await expect(unknowns).toContainText(en('advisor.unknown.traffic'));
  await expect(page.getByRole('region', { name: 'Based on your estimates' })).toContainText(
    'Nothing here.',
  );
  await expect(page.getByRole('region', { name: 'Alternatives' })).toContainText(
    en('category.static'),
  );
});

test('having a project already points to the analyzer', async ({ page }) => {
  await page.goto('./#/advisor');
  await answer(page, en('advisor.o.purpose.existing'));
  await expect(
    page.getByRole('heading', { level: 2, name: 'No single recommendation for these answers' }),
  ).toBeVisible();
  await expect(
    page.getByText('There is not enough information for a recommendation yet.'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Check a project' }).last().click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Check an existing project' }),
  ).toBeVisible();
});

test('a step can be completed with the keyboard alone', async ({ page }) => {
  await page.goto('./#/advisor');
  // Tab from the top of the page until the first answer has focus.
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    if (
      await page.evaluate(
        () => (document.activeElement as HTMLInputElement | null)?.type === 'radio',
      )
    )
      break;
  }
  await expect(page.getByRole('radio', { name: en('advisor.o.purpose.website') })).toBeFocused();

  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: en('advisor.o.purpose.blog') })).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Back' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByText('Question 2 of')).toBeVisible();
  await expect(question(page)).toHaveText(en('advisor.q.platform'));
  await expect(question(page)).toBeFocused();

  // Continuing without an answer says what is missing.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Choose an answer to continue.');
});
