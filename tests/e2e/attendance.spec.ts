import { test, expect } from './fixtures/auth.fixture';
import { concertsRest } from './helpers/concert-rest';
import { createNightFromAddSheet, gotoConcertsPeriod } from './helpers/add-concert-sheet';
import { createE2EAccountForTest, deleteE2EAccountForTest } from './helpers/e2e-account';
import { waitForNuxtHydration } from './helpers/wait-for-hydration';
import { LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_URL } from './local-supabase';
import { addNightVenueRest } from './helpers/owned-event-rest';

const restHeaders = (accessToken: string, anonKey: string) => ({
  'apikey': anonKey,
  'Authorization': `Bearer ${accessToken}`,
  'Content-Type': 'application/json',
  'Prefer': 'return=representation'
});

const signIn = async (email: string, password: string) => {
  const supabaseUrl = (process.env.NUXT_PUBLIC_SUPABASE_URL || LOCAL_SUPABASE_URL).replace(/\/$/, '');
  const anonKey = process.env.NUXT_PUBLIC_SUPABASE_KEY || LOCAL_SUPABASE_ANON_KEY;
  const sessionResponse = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      'apikey': anonKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ email, password })
  });

  if (!sessionResponse.ok) {
    throw new Error(`Failed to sign in E2E account: ${await sessionResponse.text()}`);
  }

  const session = await sessionResponse.json() as { access_token: string };
  return { supabaseUrl, anonKey, headers: restHeaders(session.access_token, anonKey) };
};

const createOwnedConcert = async (
  headers: ReturnType<typeof restHeaders>,
  supabaseUrl: string,
  input: { name: string; date: string; place: string; artist: string }
) => {
  const eventResponse = await fetch(`${supabaseUrl}/rest/v1/events`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      kind: 'single_night',
      name: input.name,
      start_date: input.date,
      end_date: input.date,
      place: input.place
    })
  });
  if (!eventResponse.ok) {
    throw new Error(`Failed to create event: ${await eventResponse.text()}`);
  }

  const events = await eventResponse.json() as { id: string }[];
  const eventId = events[0]?.id;
  await addNightVenueRest(supabaseUrl, headers, eventId!);
  if (!eventId) {
    throw new Error('Failed to create event');
  }

  const concertResponse = await fetch(concertsRest(supabaseUrl), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      event_id: eventId,
      artist: input.artist,
      date: input.date,
      place: input.place
    })
  });
  if (!concertResponse.ok) {
    throw new Error(`Failed to create concert: ${await concertResponse.text()}`);
  }

  const concerts = await concertResponse.json() as { id: string }[];
  const concertId = concerts[0]?.id;
  if (!concertId) {
    throw new Error('Failed to create concert');
  }

  return { eventId, concertId };
};

const isUuid = (value: string) => {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
};

const patchConcertDate = async (
  headers: ReturnType<typeof restHeaders>,
  supabaseUrl: string,
  concertId: string,
  date: string
) => {
  if (!isUuid(concertId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Invalid concert date patch');
  }

  const concertResponse = await fetch(
    concertsRest(supabaseUrl, `id=eq.${concertId}`),
    { headers }
  );
  if (!concertResponse.ok) {
    throw new Error(`Failed to load concert for date patch: ${await concertResponse.text()}`);
  }

  const concerts = await concertResponse.json() as { event_id: string }[];
  const eventId = concerts[0]?.event_id;
  if (!eventId) {
    throw new Error('Concert for date patch was not found');
  }

  const saved = await fetch(`${supabaseUrl}/rest/v1/rpc/save_event_and_concert_dates`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      p_event_id: eventId,
      p_start_date: date,
      p_end_date: date,
      p_concert_dates: [{ id: concertId, date }]
    })
  });

  if (!saved.ok) {
    throw new Error(`Failed to save concert date: ${await saved.text()}`);
  }
};

test('marks a future concert Going and a past concert Attended, then clear stays unset', async ({ authenticatedPage }) => {
  test.setTimeout(60_000);
  await createNightFromAddSheet(authenticatedPage, {
    name: 'Future Night',
    date: '2099-12-01',
    place: 'Lyon',
    artist: 'Justice'
  });
  const futureEventPath = new URL(authenticatedPage.url()).pathname;

  await expect(authenticatedPage.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(1);
  await expect(authenticatedPage.getByRole('button', { name: 'Attend this night' })).toHaveCount(0);

  await authenticatedPage.getByRole('link', { name: 'Concerts' }).click();
  const goingChip = authenticatedPage.getByRole('button', { name: 'Mark as going' });
  await expect(goingChip).toHaveAttribute('aria-pressed', 'true');
  await expect(goingChip).toHaveText('Going');

  await authenticatedPage.reload();
  await waitForNuxtHydration(authenticatedPage);
  const reloadedGoing = authenticatedPage.getByRole('button', { name: 'Mark as going' });
  await expect(reloadedGoing).toHaveAttribute('aria-pressed', 'true');
  await expect(reloadedGoing).toHaveText('Going');
  await reloadedGoing.click();
  await expect(reloadedGoing).toHaveAttribute('aria-pressed', 'false');

  await authenticatedPage.goto(futureEventPath);
  await waitForNuxtHydration(authenticatedPage);
  await expect(authenticatedPage.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(1);
  await expect(authenticatedPage.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(authenticatedPage.getByRole('button', { name: 'Attend this night' })).toHaveCount(0);

  await createNightFromAddSheet(authenticatedPage, {
    name: 'Past Night',
    date: '2026-08-18',
    place: 'Berlin',
    artist: 'Fontaines D.C.'
  });

  await gotoConcertsPeriod(authenticatedPage, 'past');
  const pastCard = authenticatedPage.locator('[data-event-card="compact"]').filter({ hasText: 'Fontaines D.C.' });
  await expect(pastCard.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(0);
  const concertsEye = pastCard.getByRole('button', { name: 'Seen: Fontaines D.C.' });
  await expect(concertsEye).toHaveAttribute('aria-pressed', 'true');

  await pastCard.getByRole('link', { name: /Open event, Past Night/ }).first().click();
  await expect(authenticatedPage).toHaveURL(/\/e\/[0-9a-f-]{36}$/i);
  await expect(authenticatedPage.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(0);
  await expect(authenticatedPage.getByRole('button', { name: 'Seen: Fontaines D.C.' })).toHaveAttribute('aria-pressed', 'true');
  await expect(authenticatedPage.getByRole('button', { name: 'Attend this night' })).toHaveCount(0);
});

test('a past concert is seen by default; the eye marks it not seen and back', async ({ authenticatedPage, account }) => {
  const session = await signIn(account.email, account.password);
  const { eventId } = await createOwnedConcert(session.headers, session.supabaseUrl, {
    name: 'Archive Night',
    date: '2026-08-18',
    place: 'Berlin',
    artist: 'Wolfheart'
  });
  const secondResponse = await fetch(concertsRest(session.supabaseUrl), {
    method: 'POST',
    headers: session.headers,
    body: JSON.stringify({ event_id: eventId, artist: 'Eluveitie', date: '2026-08-18', place: 'Berlin' })
  });
  expect(secondResponse.ok).toBe(true);

  const attendedStat = authenticatedPage.getByTestId('home-stats').locator('[data-stat="attended"]');
  await authenticatedPage.goto('/home');
  await waitForNuxtHydration(authenticatedPage);
  await expect(attendedStat).toHaveText(/2/);

  await gotoConcertsPeriod(authenticatedPage, 'past');
  const card = authenticatedPage.locator('[data-event-card="group"]').filter({ hasText: 'Archive Night' });
  const wolfheart = card.getByRole('button', { name: 'Seen: Wolfheart' });
  const eluveitie = card.getByRole('button', { name: 'Seen: Eluveitie' });
  await expect(card.getByRole('button', { name: /Mark as (going|attended)/ })).toHaveCount(0);
  await expect(wolfheart).toHaveAttribute('aria-pressed', 'true');
  await expect(eluveitie).toHaveAttribute('aria-pressed', 'true');

  await eluveitie.click();
  await expect(authenticatedPage.getByRole('button', { name: 'Seen: Eluveitie' })).toHaveCount(0);
  await expect(authenticatedPage.getByText('Eluveitie')).toHaveCount(0);
  const remaining = authenticatedPage.locator('[data-event-card="compact"]').filter({ hasText: 'Wolfheart' });
  await expect(remaining.getByRole('button', { name: 'Seen: Wolfheart' })).toHaveAttribute('aria-pressed', 'true');

  await authenticatedPage.reload();
  await waitForNuxtHydration(authenticatedPage);
  await gotoConcertsPeriod(authenticatedPage, 'past');
  await expect(authenticatedPage.getByRole('button', { name: 'Seen: Eluveitie' })).toHaveCount(0);
  await expect(authenticatedPage.getByRole('button', { name: 'Seen: Wolfheart' })).toHaveAttribute('aria-pressed', 'true');

  await authenticatedPage.goto('/home');
  await waitForNuxtHydration(authenticatedPage);
  await expect(attendedStat).toHaveText(/1/);

  const effective = await fetch(`${session.supabaseUrl}/rest/v1/attendance_effective?select=status`, {
    headers: session.headers
  });
  const statuses = (await effective.json() as { status: string }[]).map(row => row.status).sort();
  expect(statuses).toEqual(['attended', 'missed']);

  await authenticatedPage.goto(`/e/${eventId}`);
  await waitForNuxtHydration(authenticatedPage);
  const missedOnEvent = authenticatedPage.getByRole('button', { name: 'Seen: Eluveitie' });
  await expect(missedOnEvent).toHaveAttribute('aria-pressed', 'false');
  await missedOnEvent.click();
  await expect(missedOnEvent).toHaveAttribute('aria-pressed', 'true');

  await authenticatedPage.goto('/home');
  await waitForNuxtHydration(authenticatedPage);
  await expect(attendedStat).toHaveText(/2/);
});

test('hides another user attendance over REST and coerces past going to attended', async ({ page: _page }, testInfo) => {
  const owner = await createE2EAccountForTest(`${testInfo.project.name}-${testInfo.title}-owner-${testInfo.retry}`);
  const other = await createE2EAccountForTest(`${testInfo.project.name}-${testInfo.title}-other-${testInfo.retry}`);

  try {
    const ownerSession = await signIn(owner.email, owner.password);
    const otherSession = await signIn(other.email, other.password);

    const future = await createOwnedConcert(ownerSession.headers, ownerSession.supabaseUrl, {
      name: 'Future Night',
      date: '2099-12-01',
      place: 'Lyon',
      artist: 'Justice'
    });
    const past = await createOwnedConcert(ownerSession.headers, ownerSession.supabaseUrl, {
      name: 'Past Night',
      date: '2026-08-18',
      place: 'Berlin',
      artist: 'Fontaines D.C.'
    });

    const futureAttended = await fetch(`${ownerSession.supabaseUrl}/rest/v1/attendance`, {
      method: 'POST',
      headers: ownerSession.headers,
      body: JSON.stringify({
        concert_id: future.concertId,
        status: 'attended'
      })
    });
    expect(futureAttended.ok).toBe(false);

    const futureMissed = await fetch(`${ownerSession.supabaseUrl}/rest/v1/attendance`, {
      method: 'POST',
      headers: ownerSession.headers,
      body: JSON.stringify({
        concert_id: future.concertId,
        status: 'missed'
      })
    });
    expect(futureMissed.ok).toBe(false);
    expect(await futureMissed.text()).toMatch(/future_missed/);

    const pastDefault = await fetch(
      `${ownerSession.supabaseUrl}/rest/v1/attendance_effective?concert_id=eq.${past.concertId}&select=status`,
      { headers: ownerSession.headers }
    );
    expect(await pastDefault.json()).toEqual([{ status: 'attended' }]);

    const futureGoing = await fetch(`${ownerSession.supabaseUrl}/rest/v1/attendance`, {
      method: 'POST',
      headers: ownerSession.headers,
      body: JSON.stringify({
        concert_id: future.concertId,
        status: 'going'
      })
    });
    expect(futureGoing.ok).toBe(true);
    const futureRows = await futureGoing.json() as { status: string; concert_id: string }[];
    expect(futureRows[0]?.status).toBe('going');

    await patchConcertDate(ownerSession.headers, ownerSession.supabaseUrl, future.concertId, '2026-08-18');

    const storedAfterMove = await fetch(
      `${ownerSession.supabaseUrl}/rest/v1/attendance?concert_id=eq.${future.concertId}&select=status`,
      { headers: ownerSession.headers }
    );
    expect(storedAfterMove.ok).toBe(true);
    const storedRows = await storedAfterMove.json() as { status: string }[];
    expect(storedRows[0]?.status).toBe('going');

    const effectiveAfterMove = await fetch(
      `${ownerSession.supabaseUrl}/rest/v1/attendance_effective?concert_id=eq.${future.concertId}&select=status`,
      { headers: ownerSession.headers }
    );
    expect(effectiveAfterMove.ok).toBe(true);
    const effectiveRows = await effectiveAfterMove.json() as { status: string }[];
    expect(effectiveRows[0]?.status).toBe('attended');

    const pastGoing = await fetch(`${ownerSession.supabaseUrl}/rest/v1/attendance`, {
      method: 'POST',
      headers: ownerSession.headers,
      body: JSON.stringify({
        concert_id: past.concertId,
        status: 'going'
      })
    });
    expect(pastGoing.ok).toBe(true);
    const pastRows = await pastGoing.json() as { id: string; status: string }[];
    expect(pastRows[0]?.status).toBe('attended');

    const attendedToGoing = await fetch(
      `${ownerSession.supabaseUrl}/rest/v1/attendance?id=eq.${pastRows[0]?.id}`,
      {
        method: 'PATCH',
        headers: ownerSession.headers,
        body: JSON.stringify({ status: 'going' })
      }
    );
    expect(attendedToGoing.ok).toBe(false);

    const otherListed = await fetch(`${otherSession.supabaseUrl}/rest/v1/attendance?select=*`, {
      headers: otherSession.headers
    });
    expect(otherListed.ok).toBe(true);
    expect(await otherListed.json()).toEqual([]);

    const otherEffective = await fetch(
      `${otherSession.supabaseUrl}/rest/v1/attendance_effective?select=*`,
      { headers: otherSession.headers }
    );
    expect(otherEffective.ok).toBe(true);
    expect(await otherEffective.json()).toEqual([]);

    const ownerListed = await fetch(`${ownerSession.supabaseUrl}/rest/v1/attendance?select=*`, {
      headers: ownerSession.headers
    });
    expect(ownerListed.ok).toBe(true);
    const ownerRows = await ownerListed.json() as { concert_id: string }[];
    expect(ownerRows).toHaveLength(2);
  } finally {
    await deleteE2EAccountForTest(owner.userId);
    await deleteE2EAccountForTest(other.userId);
  }
});
