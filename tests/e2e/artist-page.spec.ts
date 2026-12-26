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
  await expect(authenticatedPage.getByTestId('artist-page-upcoming')).toHaveCount(0);
  await expect(authenticatedPage.getByTestId('artist-page-co-artists')).toContainText('Justice');
  await expect(authenticatedPage.getByTestId('artist-page-co-artists')).not.toContainText('M83');
  await expect(authenticatedPage.getByTestId('artist-page-co-artists')).not.toContainText('Phoenix');
  await expect(authenticatedPage.getByTestId('artist-page-open-event')).toHaveAttribute('aria-label', /Open event, /);
  await expect(authenticatedPage.getByTestId('artist-page-history')).not.toContainText('Open event');
  await expect(authenticatedPage.getByTestId('artist-page-co-artists').getByRole('link', { name: 'View Justice' })).toBeVisible();

  await authenticatedPage.getByTestId('artist-page-co-artists').getByRole('link', { name: 'View Justice' }).click();
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage).toHaveURL(new RegExp(`/artists/${placeNameKey('Justice')}`));
  await expect(authenticatedPage.getByRole('heading', { level: 1, name: 'Justice' })).toBeVisible();

  await authenticatedPage.goto(`/artists/${placeNameKey('Air')}`);
  await waitForNuxtHydration(authenticatedPage);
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

test('shows upcoming then history when the artist has a past attended night and a future going night', async ({
  authenticatedPage,
  account
}) => {
  const session = await signInRest(account);
  const pastEvents = await postJson<{ id: string }[]>(`${session.supabaseUrl}/rest/v1/events`, session.headers, {
    kind: 'single_night',
    name: 'Muse Milan',
    start_date: '2019-07-11',
    end_date: '2019-07-11',
    place: 'Milan'
  });
  const pastEventId = pastEvents[0]?.id;
  expect(pastEventId).toBeTruthy();
  await addNightVenueRest(session.supabaseUrl, session.headers, pastEventId!);
  const pastConcerts = await postJson<{ id: string }[]>(concertsRest(session.supabaseUrl), session.headers, {
    event_id: pastEventId,
    artist: 'Muse',
    date: '2019-07-11',
    place: 'Milan'
  });
  await setAttendance(session, pastConcerts[0]!.id, 'attended');

  const futureEvents = await postJson<{ id: string }[]>(`${session.supabaseUrl}/rest/v1/events`, session.headers, {
    kind: 'single_night',
    name: 'Muse Lyon',
    start_date: '2099-01-17',
    end_date: '2099-01-17',
    place: 'Lyon'
  });
  const futureEventId = futureEvents[0]?.id;
  expect(futureEventId).toBeTruthy();
  await addNightVenueRest(session.supabaseUrl, session.headers, futureEventId!);
  const futureConcerts = await postJson<{ id: string }[]>(concertsRest(session.supabaseUrl), session.headers, {
    event_id: futureEventId,
    artist: 'Muse',
    date: '2099-01-17',
    place: 'Lyon'
  });
  await setAttendance(session, futureConcerts[0]!.id, 'going');

  await authenticatedPage.goto(`/artists/${placeNameKey('Muse')}`);
  await waitForNuxtHydration(authenticatedPage);

  await expect(authenticatedPage.getByRole('heading', { level: 1, name: 'Muse' })).toBeVisible();
  await expect(authenticatedPage.getByTestId('artist-page-count')).toHaveText('1 night attended');
  await expect(authenticatedPage.getByTestId('artist-page-upcoming')).toBeVisible();
  await expect(authenticatedPage.getByTestId('artist-page-upcoming-list')).toContainText('17/01/2099');
  await expect(authenticatedPage.getByTestId('artist-page-upcoming-going')).toHaveCount(0);
  await expect(authenticatedPage.getByTestId('artist-page-upcoming')).not.toContainText('Going');
  await expect(authenticatedPage.getByTestId('artist-page-upcoming')).not.toContainText('Open event');
  await expect(authenticatedPage.getByTestId('artist-page-upcoming-open-event')).toHaveAttribute('aria-label', /Open event, /);
  await expect(authenticatedPage.getByTestId('artist-page-sightings')).toContainText('11/07/2019');
  await expect(authenticatedPage.getByTestId('artist-page-sightings')).toContainText('Milan');
  await expect(authenticatedPage.getByTestId('artist-page-history')).not.toContainText('Open event');
  await expect(authenticatedPage.getByTestId('artist-page-open-event')).toHaveAttribute('aria-label', /Open event, /);
  const upcomingBox = await authenticatedPage.getByTestId('artist-page-upcoming').boundingBox();
  const historyBox = await authenticatedPage.getByTestId('artist-page-history').boundingBox();
  expect(upcomingBox?.y ?? 0).toBeLessThan(historyBox?.y ?? 0);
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
  await expect(authenticatedPage.getByTestId('artist-page-upcoming')).toBeVisible();
  await expect(authenticatedPage.getByTestId('artist-page-upcoming-going')).toHaveCount(0);
  await expect(authenticatedPage.getByTestId('artist-page-upcoming')).not.toContainText('Going');
  await expect(authenticatedPage.getByTestId('artist-page-upcoming-list')).toContainText('01/12/2099');
  await expect(authenticatedPage.getByTestId('artist-page-upcoming')).not.toContainText('Open event');
  await expect(authenticatedPage.getByTestId('artist-page-history-empty')).toContainText('No attended nights yet.');
  const upcomingBox = await authenticatedPage.getByTestId('artist-page-upcoming').boundingBox();
  const historyBox = await authenticatedPage.getByTestId('artist-page-history').boundingBox();
  expect(upcomingBox?.y ?? 0).toBeLessThan(historyBox?.y ?? 0);
  await expect(authenticatedPage.getByTestId('artist-page-enrichment')).toBeVisible();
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
    await expect(page.getByTestId('artist-page-upcoming')).toHaveCount(0);
    await expect(page.getByTestId('artist-page-history-empty')).toBeVisible();
  } finally {
    await deleteE2EAccountForTest(other.userId);
  }
});
