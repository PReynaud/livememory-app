import { test, expect } from './fixtures/auth.fixture';
import { addSheetArtist, addSheetEventControl, createNightFromAddSheet, gotoConcertsPeriod } from './helpers/add-concert-sheet';
import { createOwnedEventRest } from './helpers/owned-event-rest';
import { waitForNuxtHydration } from './helpers/wait-for-hydration';

const addOwnedNightWithConcert = async (
  page: import('@playwright/test').Page,
  input: { name: string; date: string; place: string; artist: string }
) => {
  return createNightFromAddSheet(page, input);
};

test('owner opens the glass edit sheet from the Event row, saves notes, and deletes the last Concert', async ({ authenticatedPage }) => {
  test.setTimeout(60_000);
  const eventPath = await addOwnedNightWithConcert(authenticatedPage, {
    name: 'Club Night',
    date: '2026-08-18',
    place: 'Berlin',
    artist: 'Justice'
  });

  await authenticatedPage.getByTestId('event-row-edit').click();
  const sheet = authenticatedPage.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Edit concert' })).toBeVisible();
  await expect(addSheetArtist(sheet)).toHaveValue('Justice');
  await expect(addSheetEventControl(sheet)).toContainText('Club Night');
  await expect(sheet.getByPlaceholder('Private. Never on your public profile.')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Add another artist' })).toHaveCount(0);

  await sheet.getByPlaceholder('Private. Never on your public profile.').fill('Back of the room.');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(authenticatedPage.getByText('Concert saved.', { exact: true })).toBeVisible();
  await authenticatedPage.getByRole('listitem').filter({ hasText: 'Concert saved.' }).getByRole('button', { name: 'Close' }).click();

  await authenticatedPage.getByTestId('event-row-edit').click();
  await expect(authenticatedPage.getByRole('dialog').getByPlaceholder('Private. Never on your public profile.')).toHaveValue('Back of the room.');

  const editDialog = authenticatedPage.getByRole('dialog');
  await editDialog.getByRole('button', { name: 'Delete', exact: true }).evaluate((node: HTMLElement) => node.click());
  await expect(editDialog.getByText('Delete this concert?')).toBeVisible();
  await editDialog.getByRole('button', { name: 'Delete concert' }).evaluate((node: HTMLElement) => node.click());
  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);
  await expect(authenticatedPage).toHaveURL(new RegExp(`${eventPath}$`));
  await expect(authenticatedPage.getByRole('heading', { name: 'Club Night' })).toBeVisible();
  await expect(authenticatedPage.getByText('No concerts on this bill.')).toBeVisible();
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(0);
});

test('owner moves a Concert between two owned Events without duplicating', async ({ authenticatedPage, account }) => {
  test.setTimeout(60_000);
  const sourcePath = await addOwnedNightWithConcert(authenticatedPage, {
    name: 'Club Night',
    date: '2026-08-18',
    place: 'Berlin',
    artist: 'Justice'
  });

  await authenticatedPage.getByTestId('event-row-edit').click();
  const notesSheet = authenticatedPage.getByRole('dialog');
  await expect(notesSheet.getByRole('heading', { name: 'Edit concert' })).toBeVisible();
  await expect(notesSheet.getByRole('combobox', { name: 'Artist' })).toHaveValue('Justice');
  await notesSheet.getByPlaceholder('Private. Never on your public profile.').fill('Back of the room.');
  await notesSheet.getByRole('button', { name: 'Save' }).click();
  await expect(notesSheet).toHaveCount(0);
  await expect(authenticatedPage.getByText('Concert saved.', { exact: true })).toBeVisible();
  await authenticatedPage.getByRole('listitem').filter({ hasText: 'Concert saved.' }).getByRole('button', { name: 'Close' }).click();
  await gotoConcertsPeriod(authenticatedPage, 'past');
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.locator('[data-event-card="compact"]').getByRole('button', { name: 'Seen: Justice' })).toHaveAttribute('aria-pressed', 'true');

  const other = await createOwnedEventRest(account, {
    name: 'Other Night',
    start: '2026-08-18',
    place: 'Berlin'
  });
  const targetPath = other.path;

  await authenticatedPage.goto(sourcePath);
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.getByRole('heading', { name: 'Club Night' })).toBeVisible();
  await expect(authenticatedPage.getByText('Justice')).toBeVisible();
  await authenticatedPage.getByTestId('event-row-edit').click();
  const sheet = authenticatedPage.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Edit concert' })).toBeVisible();
  await expect(sheet.getByPlaceholder('Private. Never on your public profile.')).toHaveValue('Back of the room.');
  await addSheetEventControl(sheet).evaluate((node: HTMLElement) => node.click());
  await authenticatedPage.getByRole('option', { name: 'Other Night' }).click();
  await expect(sheet.getByText(/joiner/i)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0, { timeout: 15000 });
  await expect(authenticatedPage).toHaveURL(new RegExp(`${targetPath}$`));
  await expect(authenticatedPage.getByRole('heading', { name: 'Other Night' })).toBeVisible();
  await expect(authenticatedPage.getByText('Justice')).toBeVisible();
  await expect(authenticatedPage.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(0);
  await expect(authenticatedPage.getByRole('button', { name: 'Seen: Justice' })).toHaveAttribute('aria-pressed', 'true');
  await expect(authenticatedPage.getByRole('button', { name: 'Attend this night' })).toHaveCount(0);

  await gotoConcertsPeriod(authenticatedPage, 'past');
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.locator('[data-event-card="compact"]').getByRole('button', { name: 'Seen: Justice' })).toHaveAttribute('aria-pressed', 'true');

  await authenticatedPage.getByRole('link', { name: /Open event, Other Night/ }).first().click();

  await authenticatedPage.getByTestId('event-row-edit').click();
  await expect(authenticatedPage.getByRole('dialog').getByPlaceholder('Private. Never on your public profile.')).toHaveValue('Back of the room.');
  await authenticatedPage.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);

  await authenticatedPage.goto(sourcePath);
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.getByRole('heading', { name: 'Club Night' })).toBeVisible();
  await expect(authenticatedPage.getByText('No concerts on this bill.')).toBeVisible();
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(0);
});

test('compact card eye toggles seen and does not open Edit', async ({ authenticatedPage }) => {
  await addOwnedNightWithConcert(authenticatedPage, {
    name: 'Solo Night',
    date: '2026-08-18',
    place: 'Berlin',
    artist: 'Justice'
  });

  await gotoConcertsPeriod(authenticatedPage, 'past');
  await waitForNuxtHydration(authenticatedPage);
  const compact = authenticatedPage.locator('[data-event-card="compact"]');
  await expect(compact).toBeVisible();
  await expect(compact.getByRole('button', { name: 'Seen: Justice' })).toHaveAttribute('aria-pressed', 'true');

  await compact.getByRole('button', { name: 'Seen: Justice' }).click();
  await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);
  await expect(authenticatedPage.locator('[data-event-card="compact"]')).toHaveCount(0);
  await expect(authenticatedPage.getByText('Justice')).toHaveCount(0);
});
