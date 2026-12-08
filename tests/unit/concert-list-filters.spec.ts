import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { splitEventsForConcerts, type EventRecord } from '../../shared/domain/events';
import { groupConcertsByDate } from '../../app/utils/concert-groups';
import type { ConcertRecord } from '../../shared/domain/concerts';
import {
  buildConcertFilterCatalog,
  concertFilterChips,
  concertListFilterCount,
  concertsVisibleOnList,
  emptyConcertListFilters,
  eventIdsMissingBills,
  eventMatchesConcertFilters,
  eventVisibleOnConcertList,
  EVENTS_LIST_WINDOW,
  filterEventsByConcertFilters,
  groupEventsByYear,
  paginateConcertEvents,
  placeFilterId
} from '../../app/utils/concert-list-filters';

const eventAt = (
  id: string,
  name: string,
  start: string,
  extras?: Partial<EventRecord>
): EventRecord => ({
  id,
  owner_id: 'owner-1',
  kind: extras?.kind ?? 'single_night',
  name,
  start_date: start,
  end_date: extras?.end_date ?? start,
  place: extras?.place ?? 'Paris'
});

const concertAt = (
  id: string,
  eventId: string,
  artist: string,
  date: string
): ConcertRecord => ({
  id,
  event_id: eventId,
  owner_id: 'owner-1',
  artist,
  date,
  time: null,
  place: 'Paris'
});

describe('concerts list hides missed artists', () => {
  const seen = concertAt('seen', 'fest', 'Swamp Coffin', '2026-08-19');
  const missed = concertAt('missed', 'fest', 'The Grey', '2026-08-19');
  const unset = concertAt('unset', 'fest', 'Svalbard', '2026-08-19');

  it('drops missed concerts and keeps seen ones, including a day that becomes empty', () => {
    const attendance = {
      seen: 'attended' as const,
      missed: 'missed' as const,
      later: 'missed' as const,
      going: 'going' as const
    };
    const later = concertAt('later', 'fest', 'CHALK HANDS', '2026-08-20');
    const going = concertAt('going', 'fest', 'Muse', '2026-12-01');

    expect(concertsVisibleOnList([seen, missed, unset, later, going], attendance).map(row => row.artist)).toEqual([
      'Swamp Coffin',
      'Svalbard',
      'Muse'
    ]);
    expect(eventVisibleOnConcertList(['going'], attendance)).toBe(true);
    expect(groupConcertsByDate(concertsVisibleOnList([seen, missed, later], attendance)).map(group => group.date)).toEqual([
      '2026-08-19'
    ]);
    expect(eventVisibleOnConcertList(['seen', 'missed'], attendance)).toBe(true);
    expect(eventVisibleOnConcertList(['missed'], attendance)).toBe(false);
    expect(eventVisibleOnConcertList([], attendance)).toBe(true);
  });

  it('does not keep an event in the filtered list when the only artist match is missed', () => {
    const festival = eventAt('fest', 'ArcTanGent 2026', '2026-08-19', {
      kind: 'festival',
      end_date: '2026-08-22',
      place: 'Compton Martin'
    });
    const visible = concertsVisibleOnList(
      [seen, missed],
      { seen: 'attended', missed: 'missed' }
    );

    expect(filterEventsByConcertFilters(
      [festival],
      () => visible,
      { seen: 'attended', missed: 'missed' },
      { ids: [], artistQuery: 'grey' }
    )).toEqual([]);
    expect(filterEventsByConcertFilters(
      [festival],
      () => visible,
      { seen: 'attended', missed: 'missed' },
      { ids: [], artistQuery: 'swamp' }
    )).toEqual([festival]);
  });
});

describe('splitEventsForConcerts', () => {
  it('splits on Paris civil date and keeps upcoming ASC then past DESC', () => {
    const now = new Date('2026-08-19T12:00:00Z');
    const upcomingLate = eventAt('b', 'Later', '2026-12-01');
    const upcomingSoon = eventAt('a', 'Soon', '2026-08-19');
    const pastNew = eventAt('c', 'Yesterday', '2026-08-18');
    const pastOld = eventAt('d', 'Last year', '2025-01-01');

    const { upcoming, past } = splitEventsForConcerts(
      [pastOld, upcomingLate, pastNew, upcomingSoon],
      now
    );

    expect(upcoming.map(event => event.name)).toEqual(['Soon', 'Later']);
    expect(past.map(event => event.name)).toEqual(['Yesterday', 'Last year']);
  });
});

describe('concert list filters', () => {
  const night = eventAt('n1', 'Club', '2026-12-01', { place: 'Berlin' });
  const festival = eventAt('f1', 'Rock', '2026-12-02', { kind: 'festival', place: 'Paris', end_date: '2026-12-04' });
  const concerts = {
    n1: [concertAt('c1', 'n1', 'Justice', '2026-12-01')],
    f1: [concertAt('c2', 'f1', 'Air', '2026-12-02')]
  };

  it('ANDs selected criteria and artist query', () => {
    const matched = filterEventsByConcertFilters(
      [night, festival],
      eventId => concerts[eventId as keyof typeof concerts] ?? [],
      { c1: 'going' },
      { ids: ['type:night', 'status:going', placeFilterId('Berlin')], artistQuery: 'just' }
    );

    expect(matched.map(event => event.id)).toEqual(['n1']);
  });

  it('counts ids plus artist query and builds removable chips', () => {
    const filters = {
      ids: ['type:festival', 'year:2025'],
      artistQuery: 'Air'
    };
    expect(concertListFilterCount(filters)).toBe(3);
    expect(concertListFilterCount(emptyConcertListFilters())).toBe(0);

    const catalog = buildConcertFilterCatalog([festival], 'past');
    const chips = concertFilterChips(filters, catalog);
    expect(chips.map(chip => chip.id)).toEqual(['type:festival', 'year:2025', 'artist']);
    expect(chips.at(-1)?.label).toBe('Air');
  });

  it('matches this month in Paris and omits status options when asked', () => {
    const now = new Date('2026-12-10T12:00:00+01:00');
    expect(eventMatchesConcertFilters(night, concerts.n1, {}, {
      ids: ['period:month'],
      artistQuery: ''
    }, now)).toBe(true);

    expect(eventMatchesConcertFilters(eventAt('old', 'Old', '2026-11-30'), [], {}, {
      ids: ['period:month'],
      artistQuery: ''
    }, now)).toBe(false);

    const publicCatalog = buildConcertFilterCatalog([night], 'upcoming', { includeStatus: false });
    expect(publicCatalog.some(section => section.id === 'status')).toBe(false);
    expect(buildConcertFilterCatalog([night], 'upcoming').some(section => section.id === 'status')).toBe(true);
  });

  it('filters the full past bucket then paginates so a later year still matches', () => {
    const past = Array.from({ length: EVENTS_LIST_WINDOW + 1 }, (_, index) => {
      const isOlder = index === EVENTS_LIST_WINDOW;
      return eventAt(
        `p${index}`,
        isOlder ? 'Lyon 2024' : `Paris ${index}`,
        isOlder ? '2024-06-01' : `2025-12-${String(31 - index).padStart(2, '0')}`,
        { place: isOlder ? 'Lyon' : 'Paris' }
      );
    });

    const filters = { ids: ['year:2024', placeFilterId('Lyon')], artistQuery: '' };
    const filtered = filterEventsByConcertFilters(past, () => [], {}, filters);
    expect(filtered.map(event => event.id)).toEqual(['p20']);

    const listed = paginateConcertEvents(filtered, EVENTS_LIST_WINDOW);
    expect(listed.map(event => event.id)).toEqual(['p20']);
    expect(listed.length < filtered.length).toBe(false);

    const windowedFirst = paginateConcertEvents(past, EVENTS_LIST_WINDOW);
    expect(filterEventsByConcertFilters(windowedFirst, () => [], {}, filters)).toEqual([]);

    const manyPast = Array.from({ length: 25 }, (_, index) => eventAt(
      `y${index}`,
      `Night ${index}`,
      index < 21 ? '2024-06-01' : '2025-01-01'
    ));
    const yearFiltered = filterEventsByConcertFilters(
      manyPast,
      () => [],
      {},
      { ids: ['year:2024'], artistQuery: '' }
    );
    expect(yearFiltered).toHaveLength(21);
    const yearListed = paginateConcertEvents(yearFiltered, EVENTS_LIST_WINDOW);
    expect(yearListed).toHaveLength(EVENTS_LIST_WINDOW);
    expect(yearListed.length < yearFiltered.length).toBe(true);
  });
});

describe('groupEventsByYear', () => {
  it('groups consecutive Events by start year and keeps list order', () => {
    const a = eventAt('a', 'Moonrise', '2025-04-26');
    const b = eventAt('b', 'Solar Coast', '2025-03-14');
    const c = eventAt('c', 'Arctic Lane', '2024-11-09');

    expect(groupEventsByYear([a, b, c])).toEqual([
      { year: '2025', events: [a, b] },
      { year: '2024', events: [c] }
    ]);
  });

  it('keeps ascending upcoming order across a year boundary', () => {
    const dec = eventAt('d', 'Winter Lights', '2026-12-05', { end_date: '2027-01-02', kind: 'festival' });
    const jan = eventAt('j', 'New Year', '2027-01-18');

    expect(groupEventsByYear([dec, jan]).map(group => group.year)).toEqual(['2026', '2027']);
  });

  it('starts a new group when a year reappears out of order', () => {
    const groups = groupEventsByYear([
      eventAt('1', 'One', '2025-01-01'),
      eventAt('2', 'Two', '2024-01-01'),
      eventAt('3', 'Three', '2025-06-01')
    ]);

    expect(groups.map(group => group.year)).toEqual(['2025', '2024', '2025']);
  });

  it('extends the last year when a later page continues it', () => {
    const page1 = [eventAt('1', 'One', '2025-06-01'), eventAt('2', 'Two', '2025-03-01')];
    const page2 = [...page1, eventAt('3', 'Three', '2025-01-10'), eventAt('4', 'Four', '2024-12-31')];

    expect(groupEventsByYear(paginateConcertEvents(page2, 2))).toEqual([{ year: '2025', events: page1 }]);
    expect(groupEventsByYear(page2).map(group => [group.year, group.events.length])).toEqual([['2025', 3], ['2024', 1]]);
  });

  it('returns no groups for an empty list', () => {
    expect(groupEventsByYear([])).toEqual([]);
  });
});

describe('eventIdsMissingBills', () => {
  it('asks for an older filtered event whose artists are not loaded yet', () => {
    const recent = eventAt('recent', 'Recent night', '2026-08-01');
    const older = eventAt('halle', 'Soirée du 11/09/2017 à Halle Tony Garnier (Lyon)', '2017-09-11');
    const index = [
      { id: 'c-recent', event_id: recent.id },
      { id: 'c-halle-1', event_id: older.id },
      { id: 'c-halle-2', event_id: older.id }
    ];
    const loaded = new Set(['c-recent']);
    const filtered = filterEventsByConcertFilters(
      [recent, older],
      () => [],
      {},
      { ids: ['year:2017'], artistQuery: '' }
    );

    expect(eventIdsMissingBills(filtered.map(event => event.id), index, loaded)).toEqual([older.id]);
    expect(eventIdsMissingBills([recent.id], index, loaded)).toEqual([]);
    expect(eventIdsMissingBills([older.id], index, new Set(['c-halle-1', 'c-halle-2']))).toEqual([]);
    expect(eventIdsMissingBills(['unknown'], index, loaded)).toEqual([]);
  });
});

describe('concerts list wiring', () => {
  const read = (relative: string) => readFileSync(resolve(process.cwd(), relative), 'utf8');

  it('filters the concerts list bill and leaves the event page bill intact', () => {
    const list = read('app/pages/concerts.vue');
    const eventPage = read('app/pages/e/[id].vue');

    expect(list).toMatch(/concertsVisibleOnList/);
    expect(list).toMatch(/eventVisibleOnConcertList/);
    expect(list).toMatch(/concertIdsForEvent/);
    expect(list).toMatch(/buckets\.value\.upcoming\.length/);
    expect(list).toMatch(/:concerts="billFor\(event\.id\)"/);
    expect(list).toMatch(/:past-count="pastEvents\.length"/);
    expect(list).toMatch(/pastEvents\.value/);
    expect(list).toMatch(/eventBillReady/);
    expect(list).toMatch(/ensureConcertBillsLoaded/);
    expect(read('app/stores/events.ts')).toMatch(/ensureConcertBillsLoaded/);
    expect(eventPage).not.toMatch(/concertsVisibleOnList/);
    expect(read('app/pages/home.vue')).not.toMatch(/concertsVisibleOnList/);
  });
});
