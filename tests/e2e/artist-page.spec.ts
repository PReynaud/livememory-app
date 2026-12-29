import { test, expect } from './fixtures/auth.fixture';
import { concertsRest } from './helpers/concert-rest';
import { createE2EAccountForTest, deleteE2EAccountForTest } from './helpers/e2e-account';
import { gotoConcertsPeriod } from './helpers/add-concert-sheet';
import { addNightVenueRest, signInRest } from './helpers/owned-event-rest';
import { waitForNuxtHydration } from './helpers/wait-for-hydration';
import { placeNameKey } from '../../shared/domain/events';

const postJson = async <T>(url: string, headers: Record<string, string>, body: unknown) => {
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    throw new Error(`POST ${url} failed: ${await response.text()}`);
  }

  return await response.json() as T;
};

const setAttendance = async (
  session: Awaited<ReturnType<typeof signInRest>>,
  concertId: string,
  status: 'going' | 'attended' | 'missed'
) => {
  await postJson(`${session.supabaseUrl}/rest/v1/attendance`, session.headers, {
    concert_id: concertId,
    status
  });
};

const createFestivalBill = async (session: Awaited<ReturnType<typeof signInRest>>) => {
  const events = await postJson<{ id: string }[]>(`${session.supabaseUrl}/rest/v1/events`, session.headers, {
    kind: 'festival',
    name: 'Artist Page Fest',
    start_date: '2026-07-11',
    end_date: '2026-07-12',
    place: 'Clisson'
  });
  const eventId = events[0]?.id;
  expect(eventId).toBeTruthy();

  const artists = [
    { artist: 'Air', date: '2026-07-11' },
    { artist: 'Justice', date: '2026-07-11' },
    { artist: 'M83', date: '2026-07-11' },
    { artist: 'Phoenix', date: '2026-07-12' }
  ];

  const concertIds: Record<string, string> = {};
  for (const row of artists) {
    const created = await postJson<{ id: string }[]>(concertsRest(session.supabaseUrl), session.headers, {
      event_id: eventId,
      artist: row.artist,
      date: row.date,
      place: 'Clisson'
    });
    const id = created[0]?.id;
    expect(id).toBeTruthy();
    concertIds[row.artist] = id!;
  }

  return { eventId: eventId!, concertIds };
};

test('opens artist from Event bill, shows attended co-artists, and opens the Event', async ({
  authenticatedPage,
  account
}) => {
  const session = await signInRest(account);
  const { eventId, concertIds } = await createFestivalBill(session);

  await setAttendance(session, concertIds.Air!, 'attended');
  await setAttendance(session, concertIds.Justice!, 'attended');
  // Past concerts coerce `going` → attended; use missed to exclude a bill mate.
  await setAttendance(session, concertIds.M83!, 'missed');
  await setAttendance(session, concertIds.Phoenix!, 'attended');

  await authenticatedPage.goto(`/e/${eventId}`);
  await waitForNuxtHydration(authenticatedPage);

  const airLink = authenticatedPage.getByTestId('artist-entry-link').filter({ hasText: 'Air' });
  await expect(airLink).toBeVisible();
  await airLink.click();
  await waitForNuxtHydration(authenticatedPage);

  await expect(authenticatedPage).toHaveURL(new RegExp(`/artists/${placeNameKey('Air')}`));
  await expect(authenticatedPage.getByRole('heading', { level: 1, name: 'Air' })).toBeVisible();
  await expect(authenticatedPage.getByTestId('artist-page-count')).toHaveText('1 night attended');
  await expect(authenticatedPage.getByTestId('artist-page-enrichment')).toBeVisible();
  await expect(authenticatedPage.getByTestId('artist-page-co-artists')).toContainText('Justice');
  await expect(authenticatedPage.getByTestId('artist-page-co-artists')).not.toContainText('M83');
  await expect(authenticatedPage.getByTestId('artist-page-co-artists')).not.toContainText('Phoenix');

  await authenticatedPage.getByTestId('artist-page-open-event').click();
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage).toHaveURL(new RegExp(`/e/${eventId}`));
  await expect(authenticatedPage.getByRole('heading', { name: 'Artist Page Fest' })).toBeVisible();
});

test('opens artist from Concerts compact entry link', async ({ authenticatedPage, account }) => {
  const session = await signInRest(account);
  const events = await postJson<{ id: string }[]>(`${session.supabaseUrl}/rest/v1/events`, session.headers, {
    kind: 'single_night',
    name: 'Concerts Entry Night',
    start_date: '2026-08-10',
    end_date: '2026-08-10',
    place: 'Berlin'
  });
  const eventId = events[0]?.id;
  expect(eventId).toBeTruthy();
  await addNightVenueRest(session.supabaseUrl, session.headers, eventId!);

  const concerts = await postJson<{ id: string }[]>(concertsRest(session.supabaseUrl), session.headers, {
    event_id: eventId,
    artist: 'Justice',
    date: '2026-08-10',
    place: 'Berlin'
  });
  await setAttendance(session, concerts[0]!.id, 'attended');

  await gotoConcertsPeriod(authenticatedPage, 'past');
  await waitForNuxtHydration(authenticatedPage);

  const compact = authenticatedPage.locator('[data-event-card="compact"]');
  await expect(compact.getByTestId('artist-entry-link')).toContainText('Justice');
  await compact.getByTestId('artist-entry-link').click();
  await waitForNuxtHydration(authenticatedPage);

  await expect(authenticatedPage).toHaveURL(new RegExp(`/artists/${placeNameKey('Justice')}`));
  await expect(authenticatedPage.getByRole('heading', { level: 1, name: 'Justice' })).toBeVisible();
  await expect(authenticatedPage.getByTestId('artist-page-count')).toHaveText('1 night attended');
});

test('shows empty history when opening a going-only artist and keeps Edit separate', async ({
  authenticatedPage,
  account
}) => {
  const session = await signInRest(account);
  const events = await postJson<{ id: string }[]>(`${session.supabaseUrl}/rest/v1/events`, session.headers, {
    kind: 'single_night',
    name: 'Going Night',
    start_date: '2099-12-01',
    end_date: '2099-12-01',
    place: 'Paris'
  });
  const eventId = events[0]?.id;
  expect(eventId).toBeTruthy();
  await addNightVenueRest(session.supabaseUrl, session.headers, eventId!);

  const concerts = await postJson<{ id: string }[]>(concertsRest(session.supabaseUrl), session.headers, {
    event_id: eventId,
    artist: 'Future Act',
    date: '2099-12-01',
    place: 'Paris'
  });
  const concertId = concerts[0]?.id;
  expect(concertId).toBeTruthy();
  await setAttendance(session, concertId!, 'going');

  await authenticatedPage.goto(`/e/${eventId}`);
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.getByTestId('event-row-edit')).toBeVisible();
  await authenticatedPage.getByTestId('artist-entry-link').filter({ hasText: 'Future Act' }).click();
  await waitForNuxtHydration(authenticatedPage);

  await expect(authenticatedPage.getByRole('heading', { level: 1, name: 'Future Act' })).toBeVisible();
  await expect(authenticatedPage.getByTestId('artist-page-count')).toHaveText('0 nights attended');
  await expect(authenticatedPage.getByTestId('artist-page-history-empty')).toContainText('No attended nights yet.');
  await expect(authenticatedPage.getByTestId('artist-page-enrichment')).toBeVisible();
});

const boxOf = async (locator: import('@playwright/test').Locator) => {
  const rect = await locator.boundingBox();
  expect(rect).toBeTruthy();
  return rect!;
};

const overlaps = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
) => {
  const x = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return x * y;
};

test('keeps artist and Event hit targets separate at about 44px', async ({
  authenticatedPage,
  account
}) => {
  await authenticatedPage.setViewportSize({ width: 690, height: 980 });
  const session = await signInRest(account);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
  const upcoming = (() => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 5);
    return date.toISOString().slice(0, 10);
  })();

  const events = await postJson<{ id: string }[]>(`${session.supabaseUrl}/rest/v1/events`, session.headers, {
    kind: 'single_night',
    name: 'Hit Target Night',
    start_date: upcoming,
    end_date: upcoming,
    place: 'Berlin'
  });
  const eventId = events[0]?.id;
  expect(eventId).toBeTruthy();
  await addNightVenueRest(session.supabaseUrl, session.headers, eventId!);
  await postJson(concertsRest(session.supabaseUrl), session.headers, {
    event_id: eventId,
    artist: 'Air',
    date: upcoming,
    place: 'Berlin'
  });

  await authenticatedPage.goto('/home');
  await waitForNuxtHydration(authenticatedPage);

  const compact = authenticatedPage.getByTestId('home-featured').locator('[data-event-card="compact"]');
  const artist = compact.getByTestId('artist-entry-link').filter({ hasText: 'Air' });
  const dateLink = compact.locator('.lm-date-stack').locator('xpath=ancestor::a[1]');
  const eventLinks = compact.locator('a[href^="/e/"]');

  await expect(artist).toBeVisible();
  await expect(dateLink).toHaveAttribute('href', new RegExp(`/e/${eventId}`));
  await expect(eventLinks).not.toHaveCount(0);

  const artistBox = await boxOf(artist);
  const dateBox = await boxOf(dateLink);
  expect(artistBox.height).toBeGreaterThanOrEqual(44);
  expect(dateBox.height).toBeGreaterThanOrEqual(44);

  const eventCount = await eventLinks.count();
  for (let index = 0; index < eventCount; index += 1) {
    const eventBox = await boxOf(eventLinks.nth(index));
    expect(eventBox.height).toBeGreaterThanOrEqual(44);
    expect(overlaps(artistBox, eventBox)).toBe(0);
  }

  await dateLink.click();
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage).toHaveURL(new RegExp(`/e/${eventId}`));

  await authenticatedPage.goto('/home');
  await waitForNuxtHydration(authenticatedPage);
  await compact.getByTestId('artist-entry-link').filter({ hasText: 'Air' }).click();
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage).toHaveURL(new RegExp(`/artists/${placeNameKey('Air')}`));
});

test('redirects signed-out visitors and hides another owner journal via RLS', async ({ page, account }) => {
  const session = await signInRest(account);
  const events = await postJson<{ id: string }[]>(`${session.supabaseUrl}/rest/v1/events`, session.headers, {
    kind: 'single_night',
    name: 'Private Night',
    start_date: '2026-06-01',
    end_date: '2026-06-01',
    place: 'Lyon'
  });
  const eventId = events[0]?.id;
  await addNightVenueRest(session.supabaseUrl, session.headers, eventId!);
  const concerts = await postJson<{ id: string }[]>(concertsRest(session.supabaseUrl), session.headers, {
    event_id: eventId,
    artist: 'Private Artist',
    date: '2026-06-01',
    place: 'Lyon'
  });
  await setAttendance(session, concerts[0]!.id, 'attended');

  await page.goto(`/artists/${placeNameKey('Private Artist')}`);
  await expect(page).toHaveURL(/\/login/);

  const other = await createE2EAccountForTest('artist-page-rls');
  try {
    await page.goto('/login');
    await waitForNuxtHydration(page);
    const form = page.locator('form').first();
    await form.getByLabel('Email').fill(other.email);
    await form.locator('input[name="password"]').fill(other.password);
    await form.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/home/);

    await page.goto(`/artists/${placeNameKey('Private Artist')}`);
    await waitForNuxtHydration(page);
    await expect(page.getByRole('heading', { level: 1, name: 'private artist' })).toBeVisible();
    await expect(page.getByTestId('artist-page-count')).toHaveText('0 nights attended');
    await expect(page.getByTestId('artist-page-history-empty')).toBeVisible();
  } finally {
    await deleteE2EAccountForTest(other.userId);
  }
});
