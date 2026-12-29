import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/auth.fixture';
import { waitForNuxtHydration } from './helpers/wait-for-hydration';
import {
  addSheetArtist,
  addSheetPlace,
  gotoConcertsPeriod,
  selectAddSheetEvent
} from './helpers/add-concert-sheet';
import { createOwnedEventRest } from './helpers/owned-event-rest';

const expectConcertAddedToast = async (page: Page) => {
  await expect(
    page.getByText('Concert added.', { exact: true }).or(page.getByText('Concerts added.', { exact: true }))
  ).toBeVisible({ timeout: 10000 });
};

const expectConcertAddedToastGone = async (page: Page) => {
  await expect(page.getByText('Concert added.', { exact: true })).toHaveCount(0, { timeout: 15000 });
};

const openAddOnThisNight = async (page: Page, date = '2026-08-18') => {
  await page.getByRole('button', { name: 'Add to this night' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Date' })).toHaveValue(date);
  return sheet;
};

test('adds a concert to an owned night with locked date and Place', async ({ authenticatedPage, account }) => {
  const created = await createOwnedEventRest(account, {
    name: 'Club Night',
    start: '2026-08-18',
    place: 'Berlin'
  });
  await authenticatedPage.goto(created.path);
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.getByText('No concerts on this bill.')).toBeVisible();

  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Add concert' })).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Event' })).toHaveValue('Club Night');
  await expect(sheet.getByRole('textbox', { name: 'Date' })).toHaveValue('2026-08-18');
  await expect(addSheetPlace(sheet)).toHaveValue('Berlin');

  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText('Artist is required.')).toBeVisible();
  await expect(addSheetArtist(sheet)).toHaveAttribute('aria-invalid', 'true');
  await expect(sheet).toBeVisible();

  await sheet.getByLabel('Artist').click();
  await authenticatedPage.keyboard.type('n');
  await expect(addSheetArtist(sheet)).toHaveValue('n');
  await expect(sheet.getByRole('textbox', { name: 'Event' })).toHaveValue('Club Night');

  await sheet.getByLabel('Artist', { exact: true }).fill('Justice');
  await sheet.getByLabel('Time').fill('20:15');
  await sheet.getByRole('button', { name: 'Add another artist' }).click();
  await sheet.getByLabel('Artist 2').fill('Fontaines D.C.');
  await sheet.getByText('Details', { exact: true }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expectConcertAddedToast(authenticatedPage);
  await expect(sheet).toHaveCount(0);
  await expect(authenticatedPage.getByText('No concerts on this bill.')).toHaveCount(0);
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(1);
  await expect(authenticatedPage.getByText('Fontaines D.C.')).toHaveCount(1);
  await expect(authenticatedPage.getByText('20:15')).toHaveCount(2);
  await expect(authenticatedPage.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(0);
  await expect(authenticatedPage.getByRole('button', { name: 'Seen: Justice' })).toHaveAttribute('aria-pressed', 'true');
  await expect(authenticatedPage.getByRole('button', { name: 'Seen: Fontaines D.C.' })).toHaveAttribute('aria-pressed', 'true');
  await expect(authenticatedPage.getByRole('button', { name: 'Attend this night' })).toHaveCount(0);

  await gotoConcertsPeriod(authenticatedPage, 'past');
  const nightGroup = authenticatedPage.locator('[data-event-card="group"]').filter({ hasText: 'Club Night' });
  await expect(nightGroup).toBeVisible();
  await expect(authenticatedPage.getByText('Justice').first()).toBeVisible();
  await expect(authenticatedPage.getByText('20:15').first()).toBeVisible();
  await expect(nightGroup.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(0);
  await expect(nightGroup.getByTestId('seen-toggle')).toHaveCount(2);
});

test('adds a festival concert on a picked day and groups it', async ({ authenticatedPage, account }) => {
  const created = await createOwnedEventRest(account, {
    kind: 'festival',
    name: 'Rock Week',
    start: '2026-08-20',
    end: '2026-08-22',
    place: 'Paris'
  });
  await authenticatedPage.goto(created.path);
  await waitForNuxtHydration(authenticatedPage);

  await authenticatedPage.getByRole('button', { name: 'Add to this festival' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await expect(sheet.getByRole('textbox', { name: 'Event' })).toHaveValue('Rock Week');
  await expect(addSheetPlace(sheet)).toHaveValue('Paris');
  await sheet.getByLabel('Artist').fill('The Last Dinner Party');
  await sheet.getByRole('button', { name: '2026-08-22' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(authenticatedPage.getByText('The Last Dinner Party')).toBeVisible();
  await expect(authenticatedPage.getByText('Saturday 22 Aug')).toBeVisible();
  await expect(authenticatedPage.getByText('Paris').first()).toBeVisible();

  await gotoConcertsPeriod(authenticatedPage, 'past');
  const compact = authenticatedPage.locator('[data-event-card="compact"]');
  await expect(compact).toBeVisible();
  await expect(compact.getByText('The Last Dinner Party')).toBeVisible();
  await expect(compact.getByTestId('event-card-meta')).toHaveText('Paris');
  await expect(compact.getByTestId('event-card-date')).toHaveText('22/08/2026');
  await expect(compact.getByText('Rock Week')).toHaveCount(0);
  await expect(compact.getByRole('link', { name: /Open event, Rock Week/ }).first()).toBeVisible();
  await expect(authenticatedPage.getByText('Saturday 22 Aug')).toHaveCount(0);
});

test('opens Add from nav, creates a New night with a concert, and persists', async ({ authenticatedPage, account }) => {
  test.setTimeout(60_000);
  await authenticatedPage.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add concert' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Add concert' })).toBeVisible();

  await selectAddSheetEvent(authenticatedPage, sheet, 'New night');
  await sheet.getByLabel('Artist').fill('Local Band');
  await sheet.getByLabel('Name').fill('Warehouse');
  await sheet.getByLabel('Date').fill('2099-12-01');
  await sheet.getByLabel('City').fill('Lyon');
  await sheet.getByRole('combobox', { name: 'Venue' }).fill('Le Sucre');
  await sheet.getByText('Details', { exact: true }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expectConcertAddedToast(authenticatedPage);
  await authenticatedPage.getByRole('link', { name: 'Concerts' }).click();
  await expect(authenticatedPage).toHaveURL(/\/concerts/);
  await expect(authenticatedPage.getByRole('link', { name: /Open event, Warehouse/ }).first()).toBeVisible();
  await expect(authenticatedPage.getByText('Local Band', { exact: true })).toBeVisible();

  const eventLink = authenticatedPage.getByRole('link', { name: /Open event, Warehouse/ }).first();
  await eventLink.click();
  await expect(authenticatedPage).toHaveURL(/\/e\/[0-9a-f-]{36}$/i);
  const eventPath = new URL(authenticatedPage.url()).pathname;
  await expect(authenticatedPage.getByText('Local Band')).toBeVisible();

  await authenticatedPage.getByRole('link', { name: 'Profile' }).click();
  await authenticatedPage.getByRole('button', { name: 'Sign out' }).click();
  await expect(authenticatedPage).toHaveURL(/\/login/);

  await waitForNuxtHydration(authenticatedPage);
  const form = authenticatedPage.locator('form').first();
  await form.getByLabel('Email').fill(account.email);
  await form.locator('input[name="password"]').fill(account.password);
  await form.locator('input[name="password"]').press('Enter');
  await expect(authenticatedPage).not.toHaveURL(/\/login/);
  await waitForNuxtHydration(authenticatedPage);

  await authenticatedPage.goto(eventPath);
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.getByRole('heading', { name: 'Warehouse' })).toBeVisible({ timeout: 15_000 });
  await expect(authenticatedPage.getByText('Local Band')).toBeVisible();
});

test('n opens the sheet and Escape closes it', async ({ authenticatedPage }) => {
  await expect(authenticatedPage.getByRole('heading', { name: 'Home' })).toBeVisible();
  await authenticatedPage.locator('body').click({ position: { x: 8, y: 8 } });
  await authenticatedPage.keyboard.press('Control+n');
  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);
  await authenticatedPage.keyboard.press('n');
  await expect(authenticatedPage.getByRole('dialog')).toBeVisible();
  await expect(authenticatedPage.getByRole('heading', { name: 'Add concert' })).toBeVisible();
  await authenticatedPage.keyboard.press('Escape');
  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);
});

test('creates a New festival from the Add sheet on a non-start day', async ({ authenticatedPage }) => {
  await authenticatedPage.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add concert' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Add concert' })).toBeVisible();

  await selectAddSheetEvent(authenticatedPage, sheet, 'New festival');
  await sheet.getByLabel('Artist').fill('Justice');
  await sheet.getByLabel('Name').fill('Rock en Seine');
  await sheet.getByLabel('Start date').fill('2026-08-20');
  await sheet.getByLabel('End date').fill('2026-08-22');
  await sheet.getByLabel('City').fill('Saint-Cloud');
  await sheet.getByRole('button', { name: '2026-08-21' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expectConcertAddedToast(authenticatedPage);
  await gotoConcertsPeriod(authenticatedPage, 'past');
  await authenticatedPage.getByRole('link', { name: /Open event, Rock en Seine/ }).first().click();
  await expect(authenticatedPage.getByText('Justice')).toBeVisible();
  await expect(authenticatedPage.getByText('Friday 21 Aug')).toBeVisible();
});

test('nav Add onto an existing Event stores the concert', async ({ authenticatedPage, account }) => {
  const created = await createOwnedEventRest(account, {
    name: 'Club Night',
    start: '2026-08-18',
    place: 'Berlin'
  });
  await authenticatedPage.goto(created.path);
  await waitForNuxtHydration(authenticatedPage);

  await authenticatedPage.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add concert' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await selectAddSheetEvent(authenticatedPage, sheet, 'Club Night');
  await sheet.getByLabel('Artist').fill('Fontaines D.C.');
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(authenticatedPage.getByText('Fontaines D.C.')).toBeVisible();
  await expect(authenticatedPage.getByText('No concerts on this bill.')).toHaveCount(0);
  await expect(authenticatedPage.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(0);
  await expect(authenticatedPage.getByRole('button', { name: 'Seen: Fontaines D.C.' })).toHaveAttribute('aria-pressed', 'true');
  await expect(authenticatedPage.getByRole('button', { name: 'Attend this night' })).toHaveCount(0);
});

test('City refuses a Venue name and Venue suggests only venues of the City', async ({ authenticatedPage, account }) => {
  await createOwnedEventRest(account, {
    name: 'Transbo Night',
    start: '2026-08-18',
    place: 'Villeurbanne',
    venue: 'Transbordeur'
  });
  await authenticatedPage.goto('/concerts');
  await waitForNuxtHydration(authenticatedPage);

  await authenticatedPage.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add concert' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await selectAddSheetEvent(authenticatedPage, sheet, 'New night');
  await sheet.getByLabel('Artist').fill('Eluveitie');
  await sheet.getByLabel('Date').fill('2026-08-25');
  const venue = sheet.getByRole('combobox', { name: 'Venue' });
  await expect(venue).toBeDisabled();

  await sheet.getByLabel('City').fill('Transbordeur');
  await venue.fill('Main Hall');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText(
    'Transbordeur is a Venue in Villeurbanne. Choose Villeurbanne as the City and Transbordeur as the Venue.'
  )).toBeVisible();

  await sheet.getByLabel('City').fill('Villeurbanne');
  await expect(venue).toHaveValue('');
  await venue.click();
  await venue.pressSequentially('Trans');
  await authenticatedPage.getByRole('option', { name: 'Transbordeur', exact: true }).click();
  await expect(venue).toHaveValue('Transbordeur');
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expectConcertAddedToast(authenticatedPage);
  await gotoConcertsPeriod(authenticatedPage, 'past');
  const card = authenticatedPage.locator('[data-event-card="compact"]').filter({ hasText: 'Eluveitie' });
  await expect(card.getByTestId('event-card-meta')).toHaveText('Transbordeur, Villeurbanne');
});

const createOwnedNight = async (
  page: Page,
  account: { email: string; password: string },
  name: string,
  date: string,
  place: string
) => {
  const created = await createOwnedEventRest(account, { name, start: date, place });
  await page.goto(created.path);
  await waitForNuxtHydration(page);
  await expect(page).toHaveURL(/\/e\/[0-9a-f-]{36}$/i);
  return created.path;
};

test('attaches a timed concert on the same Event without inserting', async ({ authenticatedPage, account }) => {
  await createOwnedNight(authenticatedPage, account, 'Club Night', '2026-08-18', 'Berlin');
  const sheet = await openAddOnThisNight(authenticatedPage);
  await sheet.getByLabel('Artist').fill('Justice');
  await sheet.getByLabel('Time').fill('20:15');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expectConcertAddedToast(authenticatedPage);
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(1);
  await expectConcertAddedToastGone(authenticatedPage);

  const again = await openAddOnThisNight(authenticatedPage);
  await again.getByLabel('Artist').fill('Justice');
  await again.getByLabel('Time').fill('20:15');
  await again.getByRole('button', { name: 'Save' }).click();

  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(1);
  await expect(authenticatedPage.getByText('Concert added.', { exact: true })).toHaveCount(0);
  await expect(authenticatedPage.getByText('This concert already exists on another Event.')).toHaveCount(0);
});

test('attaches onto another Event and shows the other-Event copy', async ({ authenticatedPage, account }) => {
  const firstPath = await createOwnedNight(authenticatedPage, account, 'Club Night', '2026-08-18', 'Berlin');
  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const firstSheet = authenticatedPage.getByRole('dialog');
  await firstSheet.getByLabel('Artist').fill('Justice');
  await firstSheet.getByLabel('Time').fill('20:15');
  await firstSheet.getByRole('button', { name: 'Save' }).click();
  await expect(authenticatedPage.getByText('Justice')).toBeVisible();

  await createOwnedNight(authenticatedPage, account, 'Other Night', '2026-08-18', 'Berlin');
  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await sheet.getByLabel('Artist').fill('Justice');
  await sheet.getByLabel('Time').fill('20:15');
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(authenticatedPage.getByText('This concert already exists on another Event.', { exact: true })).toBeVisible();
  await expect(authenticatedPage).toHaveURL(new RegExp(`${firstPath}$`));
  await expect(authenticatedPage.getByRole('heading', { name: 'Club Night' })).toBeVisible();
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(1);
});

test('refuses a timed match at a different Place and stays in the sheet', async ({ authenticatedPage, account }) => {
  await createOwnedNight(authenticatedPage, account, 'Club Night', '2026-08-18', 'Berlin');
  const firstSheet = await openAddOnThisNight(authenticatedPage);
  await firstSheet.getByLabel('Artist').fill('Justice');
  await firstSheet.getByLabel('Time').fill('20:15');
  await firstSheet.getByRole('button', { name: 'Save' }).click();
  await expect(authenticatedPage.getByText('Justice')).toBeVisible();

  const parisPath = await createOwnedNight(authenticatedPage, account, 'Paris Night', '2026-08-18', 'Paris');
  const sheet = await openAddOnThisNight(authenticatedPage);
  await sheet.getByLabel('Artist').fill('Justice');
  await sheet.getByLabel('Time').fill('20:15');
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('This concert already exists at a different Place.')).toBeVisible();
  await expect(authenticatedPage).toHaveURL(new RegExp(`${parisPath}$`));
  await expect(sheet.getByRole('combobox', { name: 'Artist' })).toHaveValue('Justice');
});

test('keeps the Add draft when needs_choice is cancelled', async ({ authenticatedPage, account }) => {
  await createOwnedNight(authenticatedPage, account, 'Club Night', '2026-08-18', 'Berlin');
  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await sheet.getByLabel('Artist').fill('Justice');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expectConcertAddedToast(authenticatedPage);
  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);

  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const again = authenticatedPage.getByRole('dialog');
  await again.getByLabel('Artist').fill('Justice');
  await again.getByRole('button', { name: 'Save' }).click();

  await expect(again.getByText('This artist and date already exist. Attach to the existing concert or create another.')).toBeVisible();
  await again.getByRole('button', { name: 'Cancel' }).click();
  await expect(again).toBeVisible();
  await expect(again.getByRole('combobox', { name: 'Artist' })).toHaveValue('Justice');
  await expect(again.getByRole('button', { name: 'Save' })).toBeVisible();
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(1);
});

test('attaches after needs_choice and writes the draft clock', async ({ authenticatedPage, account }) => {
  await createOwnedNight(authenticatedPage, account, 'Club Night', '2026-08-18', 'Berlin');
  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await sheet.getByLabel('Artist').fill('Justice');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expectConcertAddedToast(authenticatedPage);
  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);
  await expectConcertAddedToastGone(authenticatedPage);

  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const again = authenticatedPage.getByRole('dialog');
  await again.getByLabel('Artist').fill('Justice');
  await again.getByLabel('Time').fill('21:00');
  await again.getByRole('button', { name: 'Save' }).click();

  await expect(again.getByText('This artist and date already exist. Attach to the existing concert or create another.')).toBeVisible();
  await again.getByRole('button', { name: 'Attach' }).click();

  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(1);
  await expect(authenticatedPage.getByText('21:00')).toBeVisible();
  await expect(authenticatedPage.getByText('Concert added.', { exact: true })).toHaveCount(0);
});

test('creates a second row after needs_choice', async ({ authenticatedPage, account }) => {
  await createOwnedNight(authenticatedPage, account, 'Club Night', '2026-08-18', 'Berlin');
  const sheet = await openAddOnThisNight(authenticatedPage);
  await sheet.getByLabel('Artist').fill('Justice');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expectConcertAddedToast(authenticatedPage);
  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);
  await expectConcertAddedToastGone(authenticatedPage);

  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const again = authenticatedPage.getByRole('dialog');
  await again.getByLabel('Artist').fill('Justice');
  await again.getByRole('button', { name: 'Save' }).click();

  await expect(again.getByText('This artist and date already exist. Attach to the existing concert or create another.')).toBeVisible();
  await again.getByRole('button', { name: 'Create' }).click();

  await expectConcertAddedToast(authenticatedPage);
  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(2);
});

test('Escape dismisses needs_choice and keeps the Add draft', async ({ authenticatedPage, account }) => {
  await createOwnedNight(authenticatedPage, account, 'Club Night', '2026-08-18', 'Berlin');
  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await sheet.getByLabel('Artist').fill('Justice');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expectConcertAddedToast(authenticatedPage);
  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);

  await authenticatedPage.getByRole('button', { name: 'Add to this night' }).click();
  const again = authenticatedPage.getByRole('dialog');
  await again.getByLabel('Artist').fill('Justice');
  await again.getByRole('button', { name: 'Save' }).click();

  await expect(again.getByText('This artist and date already exist. Attach to the existing concert or create another.')).toBeVisible();
  await authenticatedPage.keyboard.press('Escape');

  await expect(again).toBeVisible();
  await expect(again.getByRole('combobox', { name: 'Artist' })).toHaveValue('Justice');
  await expect(again.getByRole('button', { name: 'Save' })).toBeVisible();
  await expect(again.getByRole('button', { name: 'Attach' })).toHaveCount(0);
});
