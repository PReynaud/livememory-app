import { test, expect } from './fixtures/auth.fixture';
import { concertsRest } from './helpers/concert-rest';
import { openAddSheetFromNav, selectConcertsPeriodTab } from './helpers/add-concert-sheet';
import { addNightVenueRest, signInRest } from './helpers/owned-event-rest';
import { waitForNuxtHydration } from './helpers/wait-for-hydration';
import { formatConcertDayLabel } from '../../shared/domain/bill-catalog';
import { formatEventDateRange } from '../../shared/domain/dates';
import { formatDateStack } from '../../app/utils/event-dates';

const parisToday = () => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
};

const addUtcDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

test('shows a festival date range and collapses one bill day', async ({ authenticatedPage, account }) => {
  test.setTimeout(60_000);
  const today = parisToday();
  const festStart = addUtcDays(today, 7);
  const festEnd = addUtcDays(today, 10);
  const oneDayStart = addUtcDays(today, 3);
  const oneDayEnd = addUtcDays(today, 4);
  const nightDate = addUtcDays(today, 5);
  const festStack = formatDateStack(festStart, festEnd);
  const oneDayStack = formatDateStack(oneDayStart, oneDayEnd);
  const nightStack = formatDateStack(nightDate);
  const festRangeLabel = formatEventDateRange(festStart, festEnd);
  const festFirstDayLabel = formatConcertDayLabel(festStart);
  const festLastDayLabel = formatConcertDayLabel(festEnd);
  const oneDayLabel = formatConcertDayLabel(oneDayStart);

  const session = await signInRest(account);
  const festival = await fetch(`${session.supabaseUrl}/rest/v1/events`, {
    method: 'POST',
    headers: session.headers,
    body: JSON.stringify({
      kind: 'festival',
      name: 'Harbour Week',
      start_date: festStart,
      end_date: festEnd,
      place: 'Bristol'
    })
  });
  expect(festival.ok).toBe(true);
  const festivalId = ((await festival.json()) as { id: string }[])[0]?.id;
  expect(festivalId).toBeTruthy();

  const oneDay = await fetch(`${session.supabaseUrl}/rest/v1/events`, {
    method: 'POST',
    headers: session.headers,
    body: JSON.stringify({
      kind: 'festival',
      name: 'One Day Fest',
      start_date: oneDayStart,
      end_date: oneDayEnd,
      place: 'Bristol'
    })
  });
  expect(oneDay.ok).toBe(true);
  const oneDayId = ((await oneDay.json()) as { id: string }[])[0]?.id;
  expect(oneDayId).toBeTruthy();

  const night = await fetch(`${session.supabaseUrl}/rest/v1/events`, {
    method: 'POST',
    headers: session.headers,
    body: JSON.stringify({
      kind: 'single_night',
      name: 'Lantern Night',
      start_date: nightDate,
      end_date: nightDate,
      place: 'Bristol'
    })
  });
  expect(night.ok).toBe(true);
  const nightId = ((await night.json()) as { id: string }[])[0]?.id;
  await addNightVenueRest(session.supabaseUrl, session.headers, nightId!);
  expect(nightId).toBeTruthy();

  for (const concert of [
    { event_id: festivalId, artist: 'North Lantern', date: festStart, place: 'Bristol' },
    { event_id: festivalId, artist: 'South Harbour', date: festEnd, place: 'Bristol' },
    { event_id: nightId, artist: 'The Lanterns', date: nightDate, place: 'Bristol' },
    { event_id: oneDayId, artist: 'Solo Stage', date: oneDayStart, place: 'Bristol' }
  ]) {
    const created = await fetch(concertsRest(session.supabaseUrl), {
      method: 'POST',
      headers: session.headers,
      body: JSON.stringify(concert)
    });
    expect(created.ok, await created.text()).toBe(true);
  }

  await authenticatedPage.goto(`/e/${festivalId}`);
  await waitForNuxtHydration(authenticatedPage);

  const badge = authenticatedPage.locator('header .lm-date-stack');
  await expect(badge).toHaveAttribute('data-range', 'true');
  await expect(badge.locator('.lm-date-stack-day')).toHaveText(festStack.day);
  await expect(badge.locator('.lm-date-stack-month')).toHaveText(festStack.month);
  await expect(badge.locator('.lm-date-stack-year')).toHaveText(festStack.year);
  await expect(authenticatedPage.locator('header h1').locator('..').locator('.lm-date-stack')).toBeVisible();
  await expect(authenticatedPage.locator('header p').filter({ hasText: 'Bristol' })).not.toContainText(festStack.year);
  await expect(authenticatedPage.locator('header .sr-only')).toHaveText(festRangeLabel);

  const firstDay = authenticatedPage.getByRole('button', { name: festFirstDayLabel });
  const secondDay = authenticatedPage.getByRole('button', { name: festLastDayLabel });
  await expect(firstDay).toHaveAttribute('aria-expanded', 'true');
  await expect(secondDay).toHaveAttribute('aria-expanded', 'true');
  await expect(firstDay).toContainText('1 concert');
  await expect(firstDay.locator('.iconify, svg').first()).toBeVisible();
  await firstDay.click();
  await expect(firstDay).toHaveAttribute('aria-expanded', 'false');
  const firstPanel = authenticatedPage.locator(`[id="${await firstDay.getAttribute('aria-controls')}"]`);
  await expect(firstPanel).toBeHidden();
  await expect(authenticatedPage.getByText('North Lantern')).toBeHidden();
  await expect(authenticatedPage.getByText('South Harbour')).toBeVisible();
  await expect(secondDay).toHaveAttribute('aria-expanded', 'true');
  await firstDay.click();
  await expect(firstDay).toHaveAttribute('aria-expanded', 'true');
  await expect(authenticatedPage.getByText('North Lantern')).toBeVisible();

  await authenticatedPage.goto(`/e/${oneDayId}`);
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.getByText('Solo Stage')).toBeVisible();
  await expect(authenticatedPage.getByRole('button', { name: oneDayLabel })).toHaveCount(0);
  await expect(authenticatedPage.locator('header .lm-date-stack-day')).toHaveText(oneDayStack.day);

  await authenticatedPage.goto(`/e/${nightId}`);
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.locator('header .lm-date-stack')).not.toHaveAttribute('data-range', 'true');
  await expect(authenticatedPage.locator('header .lm-date-stack-weekday')).toHaveText(nightStack.weekday);
  await expect(authenticatedPage.locator('button[aria-controls^="bill-day-"]')).toHaveCount(0);

  await authenticatedPage.goto('/concerts');
  await waitForNuxtHydration(authenticatedPage);
  await selectConcertsPeriodTab(authenticatedPage, 'upcoming');
  const card = authenticatedPage.locator('[data-event-card="group"]', { hasText: 'Harbour Week' });
  await expect(card).toBeVisible();
  await expect(card.locator('.lm-date-stack')).toHaveAttribute('data-range', 'true');
  await expect(card.locator('.lm-date-stack-day')).toHaveText(festStack.day);
  await expect(card.locator('.lm-date-stack-year')).toHaveText(festStack.year);
  await expect(card.getByTestId('event-card-date')).toHaveText(festRangeLabel);
});

test('Save spans the Add sheet on a phone', async ({ authenticatedPage }) => {
  await authenticatedPage.setViewportSize({ width: 390, height: 844 });
  const sheet = await openAddSheetFromNav(authenticatedPage);
  await expect(sheet.getByRole('combobox', { name: 'City' })).toBeVisible();
  const save = sheet.getByRole('button', { name: 'Save' });
  const sheetBox = await sheet.boundingBox();
  const saveBox = await save.boundingBox();
  expect(sheetBox).toBeTruthy();
  expect(saveBox).toBeTruthy();
  expect(saveBox!.width).toBeGreaterThan((sheetBox!.width) - 48);
});
