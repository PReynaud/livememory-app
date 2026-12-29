import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

export const addSheetEventControl = (sheet: Locator) => sheet.locator('#add-concert-event');

export const addSheetArtist = (sheet: Locator, label = 'Artist') => {
  return sheet.getByRole('combobox', { name: label });
};

export const addSheetPlace = (sheet: Locator) => sheet.getByRole('combobox', { name: 'City' });

export const addSheetVenue = (sheet: Locator) => sheet.getByRole('combobox', { name: 'Venue' });

export const E2E_VENUE = 'E2E Hall';

export const selectAddSheetEvent = async (page: Page, sheet: Locator, option: string) => {
  await addSheetEventControl(sheet).click();
  await page.getByRole('option', { name: option }).click();
};

export const openAddSheetFromNav = async (page: Page) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add concert' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  return sheet;
};

const parisToday = () => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
};

export const selectConcertsPeriodTab = async (page: Page, tab: 'upcoming' | 'past') => {
  const label = tab === 'past' ? /Souvenirs/ : /Coming up/;
  // Toasts can sit over the tablist briefly after Save; force avoids pointer-intercept flakes.
  await page.getByRole('tab', { name: label }).click({ force: true });
};

export const gotoConcertsPeriod = async (page: Page, tab: 'upcoming' | 'past' = 'upcoming') => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Concerts' }).click();
  await expect(page).toHaveURL(/\/concerts/);
  await selectConcertsPeriodTab(page, tab);
};

const concertAddedToast = (page: Page) => {
  return page.getByText('Concert added.', { exact: true }).or(page.getByText('Concerts added.', { exact: true }));
};

const openCreatedEventFromConcerts = async (
  page: Page,
  input: { name: string; date: string; artist: string }
) => {
  await expect(concertAddedToast(page)).toBeVisible();
  await gotoConcertsPeriod(page, input.date >= parisToday() ? 'upcoming' : 'past');
  const eventLink = page.getByRole('link', { name: new RegExp(`Open event, ${input.name}`) }).first();
  await expect(eventLink).toBeVisible();
  await eventLink.click();
  await expect(page).toHaveURL(/\/e\/[0-9a-f-]{36}$/i);
  await expect(page.getByText(input.artist)).toBeVisible();
  return new URL(page.url()).pathname;
};

export const createNightFromAddSheet = async (
  page: Page,
  input: { name: string; date: string; place: string; artist: string; venue?: string }
) => {
  const sheet = await openAddSheetFromNav(page);
  await selectAddSheetEvent(page, sheet, 'New night');
  await sheet.getByLabel('Artist').fill(input.artist);
  await sheet.getByLabel('Name').fill(input.name);
  await sheet.getByLabel('Date').fill(input.date);
  await addSheetPlace(sheet).fill(input.place);
  await addSheetVenue(sheet).fill(input.venue ?? E2E_VENUE);
  await addSheetVenue(sheet).press('Tab');
  await expect(addSheetVenue(sheet)).toHaveValue(input.venue ?? E2E_VENUE);
  await sheet.getByRole('button', { name: 'Save' }).click();
  return openCreatedEventFromConcerts(page, input);
};

export const createFestivalFromAddSheet = async (
  page: Page,
  input: { name: string; start: string; end: string; place: string; artist: string; date: string }
) => {
  const sheet = await openAddSheetFromNav(page);
  await selectAddSheetEvent(page, sheet, 'New festival');
  await sheet.getByLabel('Artist').fill(input.artist);
  await sheet.getByLabel('Name').fill(input.name);
  await sheet.getByLabel('Start date').fill(input.start);
  await sheet.getByLabel('End date').fill(input.end);
  await addSheetPlace(sheet).fill(input.place);
  await expect(sheet.getByRole('button', { name: input.date })).toBeVisible();
  await sheet.getByRole('button', { name: input.date }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  return openCreatedEventFromConcerts(page, {
    name: input.name,
    date: input.start,
    artist: input.artist
  });
};
