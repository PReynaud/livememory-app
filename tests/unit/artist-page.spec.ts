import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  artistPagePath,
  buildArtistPage,
  normalizeArtistPageKey,
  type ArtistPageConcertInput
} from '../../shared/domain/artist-page';
import { placeNameKey } from '../../shared/domain/events';
import { listArtistJournalConcerts } from '../../shared/domain/concerts';
import { listMyAttendance } from '../../shared/domain/attendance';
import { useArtistPageStore } from '../../app/stores/artist-page';

vi.mock('../../shared/domain/concerts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../shared/domain/concerts')>();
  return {
    ...actual,
    listArtistJournalConcerts: vi.fn()
  };
});

vi.mock('../../shared/domain/attendance', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../shared/domain/attendance')>();
  return {
    ...actual,
    listMyAttendance: vi.fn()
  };
});

const read = (relative: string) => readFileSync(resolve(process.cwd(), relative), 'utf8');
const listConcertsMock = vi.mocked(listArtistJournalConcerts);
const listAttendanceMock = vi.mocked(listMyAttendance);

const concert = (
  id: string,
  artist: string,
  date: string,
  place: string,
  eventId: string
): ArtistPageConcertInput => ({
  id,
  event_id: eventId,
  artist,
  date,
  place
});

describe('buildArtistPage', () => {
  it('builds preferred name, attended count, and chronological attended sightings', () => {
    const page = buildArtistPage([
      concert('c1', 'phoenix', '2026-06-12', 'Lyon', 'e1'),
      concert('c2', 'Phoenix', '2026-07-01', 'Paris', 'e2'),
      concert('c3', 'Phoenix', '2026-08-01', 'Nantes', 'e3'),
      concert('c4', 'Phoenix', '2026-05-01', 'Nantes', 'e4')
    ], {
      c1: 'attended',
      c2: 'attended',
      c3: 'attended',
      c4: 'going'
    }, 'phoenix');

    expect(page.key).toBe('phoenix');
    expect(page.preferredName).toBe('Phoenix');
    expect(page.attendedCount).toBe(3);
    expect(page.sightings.map(row => row.concertId)).toEqual(['c1', 'c2', 'c3']);
    expect(page.enrichment).toEqual({
      imageUrl: null,
      description: null,
      genre: null
    });
  });

  it('collapses placeNameKey whitespace and excludes non-attended page-artist rows', () => {
    expect(normalizeArtistPageKey('  The   National  ')).toBe(placeNameKey('The National'));
    expect(artistPagePath('The   National')).toBe('/artists/the%20national');

    const page = buildArtistPage([
      concert('a', 'The  National', '2026-01-02', 'Paris', 'e1'),
      concert('b', 'The National', '2026-02-02', 'Lyon', 'e2'),
      concert('c', 'The National', '2026-03-02', 'Lyon', 'e3')
    ], {
      a: 'attended',
      b: 'missed',
      c: null
    }, 'the national');

    expect(page.attendedCount).toBe(1);
    expect(page.sightings[0]?.place).toBe('Paris');
  });

  it('keeps only also-attended same-event same-day co-artists and excludes the page artist', () => {
    const page = buildArtistPage([
      concert('main', 'Air', '2026-07-11', 'Clisson', 'fest'),
      concert('mate-attended', 'Justice', '2026-07-11', 'Clisson', 'fest'),
      concert('mate-going', 'M83', '2026-07-11', 'Clisson', 'fest'),
      concert('other-day', 'Phoenix', '2026-07-12', 'Clisson', 'fest'),
      concert('other-event', 'Justice', '2026-07-11', 'Paris', 'other')
    ], {
      'main': 'attended',
      'mate-attended': 'attended',
      'mate-going': 'going',
      'other-day': 'attended',
      'other-event': 'attended'
    }, 'air');

    expect(page.sightings).toHaveLength(1);
    expect(page.sightings[0]?.coArtists).toEqual([{ key: 'justice', name: 'Justice' }]);
  });

  it('credits every named artist on a multi-artist Concert and lists same-Concert co-artists', () => {
    const collab: ArtistPageConcertInput = {
      id: 'collab',
      event_id: 'agt',
      artist: 'Cult of Luna and Julie Christmas',
      artists: ['Cult of Luna', 'Julie Christmas'],
      date: '2026-08-20',
      place: 'Fernhill Farm'
    };

    const cult = buildArtistPage([collab], { collab: 'attended' }, 'cult of luna');
    const julie = buildArtistPage([collab], { collab: 'attended' }, 'julie christmas');

    expect(cult.attendedCount).toBe(1);
    expect(julie.attendedCount).toBe(1);
    expect(cult.sightings[0]?.coArtists).toEqual([
      { key: 'julie christmas', name: 'Julie Christmas' }
    ]);
    expect(julie.sightings[0]?.coArtists).toEqual([
      { key: 'cult of luna', name: 'Cult of Luna' }
    ]);
  });

  it('falls back to any journal spelling when the artist has no attended nights', () => {
    const page = buildArtistPage([
      concert('g1', 'Future Act', '2026-12-20', 'Paris', 'e1')
    ], {
      g1: 'going'
    }, 'future act');

    expect(page.preferredName).toBe('Future Act');
    expect(page.attendedCount).toBe(0);
    expect(page.sightings).toEqual([]);
  });

  it('lists future going and unset nights in upcoming soonest first without changing history', () => {
    const page = buildArtistPage([
      concert('past', 'Muse', '2019-07-11', 'Milan', 'e1'),
      concert('later', 'Muse', '2027-02-01', 'Paris', 'e2'),
      concert('soon', 'Muse', '2027-01-17', 'Lyon', 'e3'),
      concert('unset', 'Muse', '2027-01-20', 'Nantes', 'e4'),
      concert('missed-past', 'Muse', '2018-01-01', 'Berlin', 'e5'),
      concert('missed-future', 'Muse', '2027-03-01', 'Lille', 'e6')
    ], {
      'past': 'attended',
      'later': 'going',
      'soon': 'going',
      'unset': null,
      'missed-past': 'missed',
      'missed-future': 'missed'
    }, 'muse', '2026-12-26');

    expect(page.attendedCount).toBe(1);
    expect(page.sightings.map(row => row.concertId)).toEqual(['past']);
    expect(page.upcoming.map(row => row.concertId)).toEqual(['soon', 'unset', 'later']);
    expect(page.upcoming[0]).toMatchObject({
      eventId: 'e3',
      date: '2027-01-17',
      place: 'Lyon',
      status: 'going'
    });
    expect(page.upcoming[1]?.status).toBeNull();
  });

  it('includes a going or unset night dated today and omits past going or unset nights', () => {
    const page = buildArtistPage([
      concert('today-going', 'Muse', '2026-12-26', 'Lyon', 'e1'),
      concert('today-unset', 'Muse', '2026-12-26', 'Paris', 'e2'),
      concert('past-going', 'Muse', '2026-12-25', 'Nantes', 'e3')
    ], {
      'today-going': 'going',
      'past-going': 'going'
    }, 'muse', '2026-12-26');

    expect(page.upcoming.map(row => row.concertId)).toEqual(['today-going', 'today-unset']);
    expect(page.sightings).toEqual([]);
    expect(page.attendedCount).toBe(0);
  });

  it('keeps upcoming empty when the artist has only past attended nights', () => {
    const page = buildArtistPage([
      concert('c1', 'Air', '2026-07-11', 'Clisson', 'e1')
    ], {
      c1: 'attended'
    }, 'air', '2026-12-26');

    expect(page.upcoming).toEqual([]);
    expect(page.attendedCount).toBe(1);
  });
});

describe('artist page route and entry wiring', () => {
  it('declares auth middleware and reserved enrichment seams without catalog copy', () => {
    const page = read('app/pages/artists/[key].vue');
    expect(page).toMatch(/middleware:\s*['"]auth['"]/);
    expect(page).toMatch(/data-testid="artist-page-enrichment"/);
    expect(page).toMatch(/aria-hidden="true"/);
    expect(page).toMatch(/pageMatchesRoute/);
    expect(page).toMatch(/showSkeleton/);
    expect(page).toMatch(/hasInAppBack|history\.state|document\.referrer/);
    expect(page).not.toMatch(/Biography|Coming soon|Image unavailable|Discover this artist/i);
    expect(page).not.toMatch(/min-h-16|min-h-10|min-h-8/);
    expect(page).not.toMatch(/Loading biography|No upcoming/i);
    expect(page).toMatch(/data-testid="artist-page-upcoming"/);
    expect(page).not.toMatch(/artist-page-upcoming-going/);
    expect(page).not.toMatch(/>\s*Going\s*</);
    expect(page).not.toMatch(/>\s*Open event\s*</);
    expect(page).toMatch(/i-lucide-chevron-right/);
    expect(page).toMatch(/aria-label="`Open event, \$\{formatCivilDate/);
    expect(page).toMatch(/No attended nights yet\./);
    expect(page).toMatch(/0 nights attended/);
  });

  it('wires chrome, surface name, and entry links through placeNameKey paths', () => {
    expect(read('app/app.vue')).toMatch(/artists/);
    expect(read('app/utils/surface-name.ts')).toMatch(/\/artists/);
    expect(read('app/utils/artist-page.ts')).toMatch(/artistPagePath/);
    expect(read('app/components/AppEventCard.vue')).toMatch(/AppConcertArtistLinks/);
    expect(read('app/components/AppEventCard.vue')).toMatch(/Open event/);
    expect(read('app/components/AppConcertArtistLinks.vue')).toMatch(/artistPagePath/);
    expect(read('app/components/AppConcertArtistLinks.vue')).toMatch(/data-testid="artist-entry-link"/);
    expect(read('app/pages/e/[id].vue')).toMatch(/AppConcertArtistLinks/);
    expect(read('app/pages/e/[id].vue')).toMatch(/data-testid="event-row-edit"/);
    expect(read('app/pages/souvenirs/index.vue')).toMatch(/artistPagePath\(artist\.name\)/);
    expect(read('app/pages/souvenirs/returning.vue')).toMatch(/@\/utils\/artist-page/);
    expect(read('app/pages/souvenirs/returning.vue')).toMatch(/artistPagePath\(artist\.name\)/);
    expect(read('app/stores/artist-page.ts')).toMatch(/listArtistJournalConcerts/);
    expect(read('app/stores/artist-page.ts')).toMatch(/listMyAttendance/);
    expect(read('app/stores/artist-page.ts')).toMatch(/loadGeneration/);
    expect(read('app/stores/artist-page.ts')).not.toMatch(/enrichment.*fetch|fetchEnrichment/i);
    expect(read('shared/domain/concerts.ts')).toMatch(/listArtistJournalConcerts/);
  });
});

describe('useArtistPageStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    listConcertsMock.mockReset();
    listAttendanceMock.mockReset();
  });

  it('loads a built page, keeps enrichment null, and clears loading in finally', async () => {
    listConcertsMock.mockResolvedValue({
      data: [{
        id: 'c1',
        event_id: 'e1',
        artist: 'Air',
        date: '2026-07-11',
        place: 'Clisson'
      }],
      error: null
    });
    listAttendanceMock.mockResolvedValue({
      data: [{ id: 'a1', user_id: 'u1', concert_id: 'c1', status: 'attended' }],
      error: null
    });

    const store = useArtistPageStore();
    const pending = store.load('Air');
    expect(store.loading).toBe(true);
    expect(store.page).toBeNull();

    const result = await pending;
    expect(result.error).toBeNull();
    expect(store.loading).toBe(false);
    expect(store.key).toBe('air');
    expect(store.page?.preferredName).toBe('Air');
    expect(store.page?.attendedCount).toBe(1);
    expect(store.page?.upcoming).toEqual([]);
    expect(store.page?.enrichment).toEqual({
      imageUrl: null,
      description: null,
      genre: null
    });
    expect(listConcertsMock).toHaveBeenCalledTimes(1);
    expect(listAttendanceMock).toHaveBeenCalledTimes(1);
  });

  it('loads future going nights into upcoming without counting them as attended', async () => {
    listConcertsMock.mockResolvedValue({
      data: [
        {
          id: 'past',
          event_id: 'e1',
          artist: 'Muse',
          date: '2019-07-11',
          place: 'Milan'
        },
        {
          id: 'future',
          event_id: 'e2',
          artist: 'Muse',
          date: '2099-01-17',
          place: 'Lyon'
        }
      ],
      error: null
    });
    listAttendanceMock.mockResolvedValue({
      data: [
        { id: 'a1', user_id: 'u1', concert_id: 'past', status: 'attended' },
        { id: 'a2', user_id: 'u1', concert_id: 'future', status: 'going' }
      ],
      error: null
    });

    const store = useArtistPageStore();
    await store.load('Muse');
    expect(store.page?.attendedCount).toBe(1);
    expect(store.page?.sightings.map(row => row.concertId)).toEqual(['past']);
    expect(store.page?.upcoming).toEqual([
      {
        concertId: 'future',
        eventId: 'e2',
        date: '2099-01-17',
        place: 'Lyon',
        status: 'going'
      }
    ]);
  });

  it('returns load failures and supports retry after clearing the page', async () => {
    listConcertsMock.mockResolvedValue({
      data: null,
      error: { ruleId: 'list_failed', message: 'Concert list failed' }
    });
    listAttendanceMock.mockResolvedValue({ data: [], error: null });

    const store = useArtistPageStore();
    const failed = await store.load('Air');
    expect(failed.error).toBe('Concert list failed');
    expect(store.error).toBe('Concert list failed');
    expect(store.page).toBeNull();
    expect(store.loading).toBe(false);

    listConcertsMock.mockResolvedValue({
      data: [{
        id: 'c1',
        event_id: 'e1',
        artist: 'Air',
        date: '2026-07-11',
        place: 'Clisson'
      }],
      error: null
    });
    listAttendanceMock.mockResolvedValue({
      data: [{ id: 'a1', user_id: 'u1', concert_id: 'c1', status: 'attended' }],
      error: null
    });

    const retried = await store.retry();
    expect(retried.error).toBeNull();
    expect(store.page?.preferredName).toBe('Air');
    expect(store.error).toBeNull();
  });

  it('ignores a stale slower load when the key changes', async () => {
    let resolveAir: ((value: Awaited<ReturnType<typeof listArtistJournalConcerts>>) => void) | undefined;
    const airConcerts = new Promise<Awaited<ReturnType<typeof listArtistJournalConcerts>>>((resolve) => {
      resolveAir = resolve;
    });

    listConcertsMock
      .mockImplementationOnce(() => airConcerts)
      .mockResolvedValueOnce({
        data: [{
          id: 'j1',
          event_id: 'e2',
          artist: 'Justice',
          date: '2026-07-12',
          place: 'Paris'
        }],
        error: null
      });
    listAttendanceMock.mockResolvedValue({
      data: [
        { id: 'a1', user_id: 'u1', concert_id: 'c1', status: 'attended' },
        { id: 'a2', user_id: 'u1', concert_id: 'j1', status: 'attended' }
      ],
      error: null
    });

    const store = useArtistPageStore();
    const first = store.load('Air');
    const second = store.load('Justice');
    const secondResult = await second;
    expect(secondResult.error).toBeNull();
    expect(store.page?.preferredName).toBe('Justice');
    expect(store.key).toBe('justice');

    resolveAir?.({
      data: [{
        id: 'c1',
        event_id: 'e1',
        artist: 'Air',
        date: '2026-07-11',
        place: 'Clisson'
      }],
      error: null
    });
    await first;
    expect(store.page?.preferredName).toBe('Justice');
    expect(store.key).toBe('justice');
    expect(store.loading).toBe(false);
  });
});
