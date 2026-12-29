import { test, expect } from './fixtures/auth.fixture';
import { addSheetVenue, gotoConcertsPeriod, selectAddSheetEvent } from './helpers/add-concert-sheet';

test('logs a past one-performer show from nav Add without picking an Event', async ({ authenticatedPage }) => {
  await authenticatedPage.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add concert' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Add concert' })).toBeVisible();
  await selectAddSheetEvent(authenticatedPage, sheet, 'New night');

  await sheet.getByLabel('Artist').fill('Justice');
  await sheet.getByLabel('Date').fill('2026-08-10');
  await expect(sheet.getByLabel('Date')).toHaveValue('2026-08-10');
  await sheet.getByLabel('City').fill('Berlin');
  await addSheetVenue(sheet).fill('Berghain');
  await sheet.getByLabel('Time').fill('20:15');
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(authenticatedPage.getByText('Concert added.', { exact: true })).toBeVisible();
  await gotoConcertsPeriod(authenticatedPage, 'past');

  const compact = authenticatedPage.locator('[data-event-card="compact"]');
  await expect(compact).toBeVisible();
  await expect(compact.getByTestId('artist-entry-link')).toContainText('Justice');
  await expect(compact.getByTestId('event-card-meta')).toHaveText('Berghain, Berlin · 20:15');
  await expect(compact.getByTestId('event-card-date')).toHaveText('10/08/2026');
  await expect(compact.getByText('Concerts on 10/08/2026 at Berghain, Berlin')).toHaveCount(0);
  await expect(compact.getByRole('link', { name: /Open event, Concerts on 10\/08\/2026 at Berghain, Berlin/ }).first()).toBeVisible();
  await expect(authenticatedPage.locator('[data-event-card="group"]')).toHaveCount(0);

  await expect(compact.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(0);
  const eye = compact.getByRole('button', { name: 'Seen: Justice' });
  await expect(eye).toHaveAttribute('aria-pressed', 'true');
  await expect(eye).toBeEnabled();
  const eventHref = await compact.locator('a[href^="/e/"]').first().getAttribute('href');

  await eye.click();
  await expect(authenticatedPage).toHaveURL(/\/concerts/);
  await expect(authenticatedPage.locator('[data-event-card="compact"]')).toHaveCount(0);
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(0);

  await authenticatedPage.goto(eventHref ?? '');
  await expect(authenticatedPage).toHaveURL(/\/e\/[0-9a-f-]{36}$/i);
  await expect(authenticatedPage.getByRole('heading', { name: 'Concerts on 10/08/2026 at Berghain, Berlin' })).toBeVisible();
  await expect(authenticatedPage.getByText('Justice')).toBeVisible();
  await expect(authenticatedPage.getByRole('button', { name: 'Seen: Justice' })).toHaveAttribute('aria-pressed', 'false');
});

test('defaults future transparent Attendance to Going and groups after a second Concert', async ({ authenticatedPage }) => {
  await authenticatedPage.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add concert' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await selectAddSheetEvent(authenticatedPage, sheet, 'New night');
  await sheet.getByLabel('Artist').fill('Fontaines D.C.');
  await sheet.getByLabel('Date').fill('2099-12-01');
  await sheet.getByLabel('City').fill('Lyon');
  await addSheetVenue(sheet).fill('Le Sucre');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(authenticatedPage.getByText('Concert added.', { exact: true })).toBeVisible();

  await authenticatedPage.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Concerts', exact: true }).click();
  const compact = authenticatedPage.locator('[data-event-card="compact"]');
  await expect(compact).toBeVisible();
  await expect(compact.getByRole('button', { name: 'Mark as going' })).toHaveAttribute('aria-pressed', 'true');
  await expect(compact.getByRole('button', { name: 'Mark as going' })).toHaveText('Going');

  await compact.locator('a[href^="/e/"]').first().click();
  await expect(authenticatedPage).toHaveURL(/\/e\/[0-9a-f-]{36}$/i);
  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const again = authenticatedPage.getByRole('dialog');
  await again.getByLabel('Artist').fill('Local Band');
  await again.getByRole('button', { name: 'Save' }).click();
  await expect(authenticatedPage.getByText('Concert added.', { exact: true })).toBeVisible();

  await expect(authenticatedPage.getByTestId('artist-entry-link').filter({ hasText: 'Fontaines D.C.' })).toBeVisible();
  await expect(authenticatedPage.getByTestId('artist-entry-link').filter({ hasText: 'Local Band' })).toBeVisible();
  await expect(authenticatedPage.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(1);
  await expect(authenticatedPage.getByRole('button', { name: 'Attend this night' })).toHaveCount(0);

  await authenticatedPage.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Concerts', exact: true }).click();
  const group = authenticatedPage.locator('[data-event-card="group"]');
  await expect(group).toBeVisible();
  await expect(authenticatedPage.locator('[data-event-card="compact"]')).toHaveCount(0);
  await expect(group.getByText('Concerts on 01/12/2099 at Le Sucre, Lyon')).toBeVisible();
  await expect(group.getByText('Fontaines D.C.')).toBeVisible();
  await expect(group.getByText('Local Band')).toBeVisible();
  await expect(group.getByRole('button', { name: 'Mark as going' })).toHaveCount(1);
  await expect(group.getByRole('button', { name: 'Mark as going' })).toHaveAttribute('aria-pressed', 'true');
});
