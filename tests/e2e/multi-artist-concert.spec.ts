import type { Locator } from '@playwright/test';
import { test, expect } from './fixtures/auth.fixture';
import { waitForNuxtHydration } from './helpers/wait-for-hydration';
import { createOwnedEventRest } from './helpers/owned-event-rest';
import { placeNameKey } from '../../shared/domain/events';

const artistPath = (name: string) => `/artists/${encodeURIComponent(placeNameKey(name))}`;

const dismissSheetPopups = async (sheet: Locator) => {
  await sheet.getByText('Details', { exact: true }).click();
};

test('collab create is one Concert with tappable names and dual artist-page sightings', async ({
  authenticatedPage,
  account
}) => {
  test.setTimeout(60_000);
  const created = await createOwnedEventRest(account, {
    kind: 'festival',
    name: 'ArcTanGent',
    start: '2026-08-20',
    end: '2026-08-22',
    place: 'Paris'
  });

  await authenticatedPage.goto(created.path);
  await waitForNuxtHydration(authenticatedPage);

  await authenticatedPage.getByRole('button', { name: 'Add to this festival' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await expect(sheet).toBeVisible();

  await sheet.getByRole('combobox', { name: 'Artist' }).fill('Cult of Luna');
  await sheet.getByRole('button', { name: 'Add collaborator' }).click();
  await sheet.getByRole('combobox', { name: 'Collaborator' }).fill('Julie Christmas');
  await dismissSheetPopups(sheet);
  await expect(sheet.getByText('Same performance — one attendance.')).toBeVisible();
  await expect(sheet.getByText('Separate set — another concert on this night.')).toBeVisible();
  await sheet.getByRole('button', { name: '2026-08-20' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(sheet).toHaveCount(0, { timeout: 15_000 });
  await expect(authenticatedPage.getByRole('link', { name: 'View Cult of Luna', exact: true })).toBeVisible();
  await expect(authenticatedPage.getByRole('link', { name: 'View Julie Christmas', exact: true })).toBeVisible();
  await expect(authenticatedPage.getByText('Cult of Luna and Julie Christmas')).toBeVisible();
  await expect(authenticatedPage.getByRole('button', { name: 'Edit Cult of Luna and Julie Christmas' })).toHaveCount(1);

  // Past concerts default to Seen/attended — do not toggle off.
  await expect(
    authenticatedPage.getByRole('button', { name: 'Seen: Cult of Luna and Julie Christmas' })
  ).toHaveAttribute('aria-pressed', 'true');

  await authenticatedPage.getByRole('link', { name: 'View Cult of Luna', exact: true }).click();
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage).toHaveURL(artistPath('Cult of Luna'));
  await expect(authenticatedPage.getByRole('heading', { level: 1, name: 'Cult of Luna' })).toBeVisible();
  await expect(authenticatedPage.getByTestId('artist-page-count')).toHaveText('1 night attended');
  await expect(authenticatedPage.getByTestId('artist-page-co-artists')).toContainText('Julie Christmas');

  await authenticatedPage.goto(artistPath('Julie Christmas'));
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.getByRole('heading', { level: 1, name: 'Julie Christmas' })).toBeVisible();
  await expect(authenticatedPage.getByTestId('artist-page-count')).toHaveText('1 night attended');
  await expect(authenticatedPage.getByTestId('artist-page-co-artists')).toContainText('Cult of Luna');
});

test('soirée Add another artist still creates N Concerts; Zeal & Ardor stays one artist', async ({
  authenticatedPage,
  account
}) => {
  test.setTimeout(60_000);
  const created = await createOwnedEventRest(account, {
    name: 'Club Night',
    start: '2026-08-18',
    place: 'Berlin'
  });
  await authenticatedPage.goto(created.path);
  await waitForNuxtHydration(authenticatedPage);

  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await sheet.getByRole('combobox', { name: 'Artist' }).fill('Zeal & Ardor');
  await sheet.getByRole('button', { name: 'Add another artist' }).click();
  await sheet.getByRole('combobox', { name: 'Artist 2' }).fill('Local Band');
  await dismissSheetPopups(sheet);
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(sheet).toHaveCount(0, { timeout: 15_000 });
  await expect(authenticatedPage.getByRole('link', { name: 'View Zeal & Ardor', exact: true })).toBeVisible();
  await expect(authenticatedPage.getByRole('link', { name: 'View Local Band', exact: true })).toBeVisible();
  await expect(authenticatedPage.getByRole('button', { name: 'Edit Zeal & Ardor' })).toBeVisible();
  await expect(authenticatedPage.getByRole('button', { name: 'Edit Local Band' })).toBeVisible();
  await expect(authenticatedPage.getByText('Zeal & Ardor and Local Band')).toHaveCount(0);
});

test('Edit migrates a legacy single-string collab into two named artists', async ({
  authenticatedPage,
  account
}) => {
  test.setTimeout(60_000);
  const created = await createOwnedEventRest(account, {
    kind: 'festival',
    name: 'Legacy Bill',
    start: '2026-08-21',
    end: '2026-08-21',
    place: 'Paris'
  });

  await authenticatedPage.goto(created.path);
  await waitForNuxtHydration(authenticatedPage);
  await authenticatedPage.getByRole('button', { name: 'Add to this festival' }).click();
  const addSheet = authenticatedPage.getByRole('dialog');
  await addSheet.getByRole('combobox', { name: 'Artist' }).fill('Cult of Luna and Julie Christmas');
  await dismissSheetPopups(addSheet);
  await addSheet.getByRole('button', { name: 'Save' }).click();
  await expect(addSheet).toHaveCount(0, { timeout: 15_000 });

  await authenticatedPage.getByRole('button', { name: 'Edit Cult of Luna and Julie Christmas' }).click();
  const editSheet = authenticatedPage.getByRole('dialog');
  await expect(editSheet.getByRole('heading', { name: 'Edit concert' })).toBeVisible();
  await expect(editSheet.getByRole('button', { name: 'Add another artist' })).toHaveCount(0);

  const primary = editSheet.getByRole('combobox', { name: 'Artist' });
  await primary.click();
  await authenticatedPage.keyboard.press('ControlOrMeta+A');
  await authenticatedPage.keyboard.press('Backspace');
  await authenticatedPage.keyboard.type('Cult of Luna', { delay: 20 });
  await expect(primary).toHaveValue('Cult of Luna');
  await editSheet.getByRole('button', { name: 'Add collaborator' }).click();
  await editSheet.getByRole('combobox', { name: 'Collaborator' }).fill('Julie Christmas');
  await dismissSheetPopups(editSheet);
  await editSheet.getByRole('button', { name: 'Save' }).click();
  await expect(editSheet).toHaveCount(0, { timeout: 15_000 });

  await expect(authenticatedPage.getByRole('link', { name: 'View Cult of Luna', exact: true })).toBeVisible();
  await expect(authenticatedPage.getByRole('link', { name: 'View Julie Christmas', exact: true })).toBeVisible();
  await expect(
    authenticatedPage.getByRole('link', { name: 'View Cult of Luna and Julie Christmas', exact: true })
  ).toHaveCount(0);
});
