import { test, expect } from './fixtures/auth.fixture';
import {
  addSheetPlace,
  addSheetVenue,
  createFestivalFromAddSheet,
  E2E_VENUE,
  gotoConcertsPeriod,
  openAddSheetFromNav,
  selectAddSheetEvent
} from './helpers/add-concert-sheet';

const MOBILE = { width: 390, height: 844 };

const box = async (locator: import('@playwright/test').Locator) => {
  const rect = await locator.boundingBox();
  expect(rect).toBeTruthy();
  return rect!;
};

const createNightAndOpen = async (
  page: import('@playwright/test').Page,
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
  await expect(page.getByText('Concert added.', { exact: true })).toBeVisible();
  await gotoConcertsPeriod(page, 'upcoming');
  await page.getByRole('link', { name: `Open event, ${input.name}` }).first().click();
  await expect(page).toHaveURL(/\/e\/[0-9a-f-]{36}$/i);
  await expect(page.getByRole('heading', { name: input.name })).toBeVisible();
};

test('short Night title keeps composition A and a wide title at 390px', async ({ authenticatedPage }) => {
  test.setTimeout(60_000);
  await authenticatedPage.setViewportSize(MOBILE);
  await createNightAndOpen(authenticatedPage, {
    name: 'Muse — Lyon',
    date: '2099-07-11',
    place: 'Lyon',
    venue: 'Halle Tony Garnier',
    artist: 'Matt Bellamy'
  });

  const header = authenticatedPage.locator('.lm-event-header');
  const kind = header.getByText('Night', { exact: true });
  const edit = authenticatedPage.getByRole('button', { name: 'Edit event' });
  const share = authenticatedPage.getByRole('button', { name: 'Share event' });
  const title = authenticatedPage.getByRole('heading', { name: 'Muse — Lyon' });
  const titleRow = header.locator('.lm-event-header-title');
  const dateStack = header.locator('.lm-date-stack');
  const venue = header.locator('.lm-event-header-venue');
  const going = header.locator('.lm-event-header-going');

  await expect(kind).toBeVisible();
  await expect(edit).toBeVisible();
  await expect(share).toBeVisible();
  await expect(title).toBeVisible();
  await expect(authenticatedPage.getByTestId('event-header-place')).toHaveText('Halle Tony Garnier, Lyon');

  const kindBox = await box(kind);
  const editBox = await box(edit);
  const shareBox = await box(share);
  const titleBox = await box(title);
  const titleRowBox = await box(titleRow);
  const dateBox = await box(dateStack);
  const venueBox = await box(venue);
  const goingBox = await box(going);

  expect(Math.abs(kindBox.y - editBox.y)).toBeLessThan(16);
  expect(Math.abs(editBox.y - shareBox.y)).toBeLessThan(2);
  expect(shareBox.x - (editBox.x + editBox.width)).toBeGreaterThanOrEqual(7);
  expect(editBox.x - (kindBox.x + kindBox.width)).toBeGreaterThanOrEqual(16);
  expect(editBox.width).toBeGreaterThanOrEqual(44);
  expect(editBox.height).toBeGreaterThanOrEqual(44);
  expect(shareBox.width).toBeGreaterThanOrEqual(44);
  expect(shareBox.height).toBeGreaterThanOrEqual(44);

  expect(titleBox.y).toBeGreaterThan(editBox.y + editBox.height - 1);
  expect(Math.abs(titleBox.y - dateBox.y)).toBeLessThan(4);
  expect(dateBox.x - (titleBox.x + titleBox.width)).toBeGreaterThanOrEqual(16);
  expect(titleBox.width).toBeGreaterThan(260);
  expect(titleBox.width).toBeLessThan(300);
  expect(titleBox.height).toBeLessThan(42);

  expect(venueBox.y - (titleRowBox.y + titleRowBox.height)).toBeGreaterThanOrEqual(6);
  expect(venueBox.y - (titleRowBox.y + titleRowBox.height)).toBeLessThanOrEqual(12);
  expect(goingBox.y - (venueBox.y + venueBox.height)).toBeGreaterThanOrEqual(6);
  expect(goingBox.y - (venueBox.y + venueBox.height)).toBeLessThanOrEqual(12);
  expect(goingBox.height).toBeGreaterThanOrEqual(24);
  expect(goingBox.height).toBeLessThanOrEqual(28);

  const bill = authenticatedPage.getByRole('heading', { name: 'Bill' });
  const billBox = await box(bill);
  const headerBox = await box(header);
  expect(billBox.y - (headerBox.y + headerBox.height)).toBeGreaterThanOrEqual(16);
  expect(billBox.y - (headerBox.y + headerBox.height)).toBeLessThanOrEqual(24);
});

test('long Night title wraps beside a top-aligned date-stack at 390px', async ({ authenticatedPage }) => {
  test.setTimeout(60_000);
  await authenticatedPage.setViewportSize(MOBILE);
  await createNightAndOpen(authenticatedPage, {
    name: 'Soirée du 11/07/2019 à Stade San Siro (Milan)',
    date: '2099-07-11',
    place: 'Milan',
    venue: 'Stade San Siro',
    artist: 'Muse'
  });

  const title = authenticatedPage.getByRole('heading', {
    name: 'Soirée du 11/07/2019 à Stade San Siro (Milan)'
  });
  const dateStack = authenticatedPage.locator('.lm-event-header .lm-date-stack');
  const venue = authenticatedPage.getByTestId('event-header-place');

  await expect(title).toBeVisible();
  await expect(venue).toHaveText('Stade San Siro, Milan');
  await expect(venue).not.toHaveText('Soirée du 11/07/2019 à Stade San Siro (Milan)');

  const titleBox = await box(title);
  const dateBox = await box(dateStack);
  expect(titleBox.width).toBeGreaterThan(260);
  expect(titleBox.width).toBeLessThan(300);
  expect(Math.abs(titleBox.y - dateBox.y)).toBeLessThan(4);
  expect(titleBox.height).toBeGreaterThan(70);
  expect(titleBox.height).toBeLessThan(170);
});

test('festival header keeps the same two-row composition', async ({ authenticatedPage }) => {
  test.setTimeout(60_000);
  await authenticatedPage.setViewportSize(MOBILE);
  await createFestivalFromAddSheet(authenticatedPage, {
    name: 'Rock Week',
    start: '2099-08-20',
    end: '2099-08-22',
    place: 'Paris',
    artist: 'Justice',
    date: '2099-08-20'
  });

  const header = authenticatedPage.locator('.lm-event-header');
  const kind = header.getByText('Festival', { exact: true });
  const share = authenticatedPage.getByRole('button', { name: 'Share event' });
  const title = authenticatedPage.getByRole('heading', { name: 'Rock Week' });
  const dateStack = header.locator('.lm-date-stack');

  const kindBox = await box(kind);
  const shareBox = await box(share);
  const titleBox = await box(title);
  const dateBox = await box(dateStack);

  expect(Math.abs(kindBox.y - shareBox.y)).toBeLessThan(16);
  expect(titleBox.y).toBeGreaterThan(shareBox.y + shareBox.height - 1);
  expect(Math.abs(titleBox.y - dateBox.y)).toBeLessThan(4);
});
