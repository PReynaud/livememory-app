import { test, expect } from './fixtures/auth.fixture';
import { createFestivalFromAddSheet, createNightFromAddSheet } from './helpers/add-concert-sheet';

const createFestivalWithConcert = async (
  page: import('@playwright/test').Page,
  input: { name: string; start: string; end: string; place: string; artist: string; date: string }
) => {
  await createFestivalFromAddSheet(page, input);
};

test('owner edits Event name and City from the glass sheet', async ({ authenticatedPage }) => {
  await createFestivalWithConcert(authenticatedPage, {
    name: 'Rock Week',
    start: '2026-08-20',
    end: '2026-08-22',
    place: 'Paris',
    artist: 'Justice',
    date: '2026-08-20'
  });

  await authenticatedPage.getByRole('button', { name: 'Edit event' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Edit event' })).toBeVisible();
  await expect(sheet.getByLabel('Name')).toHaveValue('Rock Week');
  await expect(sheet.getByRole('combobox', { name: 'City' })).toHaveValue('Paris');
  await expect(sheet.getByText('Allow a different City on each Concert')).toHaveCount(0);
  await expect(sheet.getByRole('combobox', { name: 'Venue' })).toHaveCount(0);

  await sheet.getByLabel('Name').fill('Rock Week Paris');
  await sheet.getByRole('combobox', { name: 'City' }).fill('Saint-Denis');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(authenticatedPage.getByRole('heading', { name: 'Rock Week Paris' })).toBeVisible();
  await expect(authenticatedPage.getByText(/Saint-Denis/).first()).toBeVisible();
});

test('a night shows Venue, City; a new City drops a Venue that is not there', async ({ authenticatedPage }) => {
  // Cities and venues are shared and outlive E2E accounts, so the venue name is unique per run.
  const lyonVenue = `Sucre ${Date.now().toString(36)}`;
  await createNightFromAddSheet(authenticatedPage, {
    name: 'Sucre Night',
    date: '2026-08-18',
    place: 'Lyon',
    venue: lyonVenue,
    artist: 'Justice'
  });
  await expect(authenticatedPage.getByTestId('event-header-place')).toHaveText(`${lyonVenue}, Lyon`);

  await authenticatedPage.getByRole('button', { name: 'Edit event' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  const venue = sheet.getByRole('combobox', { name: 'Venue' });
  await expect(venue).toHaveValue(lyonVenue);

  await sheet.getByRole('combobox', { name: 'City' }).fill('Paris');
  await expect(venue).toHaveValue('');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText('Venue is required.')).toBeVisible();

  await venue.fill('Bataclan');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(authenticatedPage.getByTestId('event-header-place')).toHaveText('Bataclan, Paris');
});

test('invalid Concert date shows the named Event range copy', async ({ authenticatedPage }) => {
  await createFestivalWithConcert(authenticatedPage, {
    name: 'Rock Week',
    start: '2026-08-20',
    end: '2026-08-22',
    place: 'Paris',
    artist: 'Justice',
    date: '2026-08-20'
  });

  await authenticatedPage.getByRole('button', { name: 'Edit event' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await sheet.getByLabel('Start date').fill('2026-08-10');
  await sheet.getByLabel('End date').fill('2026-08-12');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText('This date is outside the Event.')).toBeVisible();
  await expect(sheet.getByText(/20\/08\/2026/)).toBeVisible();
  await expect(sheet.getByText(/These concerts would break the Event rules/)).toBeVisible();
  await expect(sheet).toBeVisible();
});

test('adding a Stage without assigning Concerts still saves the Event', async ({ authenticatedPage }) => {
  await createFestivalWithConcert(authenticatedPage, {
    name: 'Rock Week',
    start: '2026-08-20',
    end: '2026-08-22',
    place: 'Paris',
    artist: 'Justice',
    date: '2026-08-20'
  });

  await authenticatedPage.getByRole('button', { name: 'Edit event' }).click();
  const sheet = authenticatedPage.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Add stage' }).click();
  await sheet.getByLabel('Stage 1').fill('Main');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(authenticatedPage.getByRole('heading', { name: 'Rock Week' })).toBeVisible();
  await expect(authenticatedPage.getByText('Justice')).toBeVisible();
});
