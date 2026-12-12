import { civilDateInTimeZone, PARIS_TIME_ZONE } from './dates';
import { placeNameKey } from './events';
import { resolvePlace } from './place-regions';

export const SOUVENIR_DETAIL_MINIMUM = 5;
export const SOUVENIR_RETURNING_LIMIT = 5;

export type SouvenirRange = 'year' | 'all';

export type SouvenirConcertInput = {
  id: string;
  artist: string;
  date: string;
  place: string;
  status: 'going' | 'attended' | 'missed' | null;
};

export type SouvenirReturning = {
  name: string;
  count: number;
};

export type SouvenirBubble = {
  label: string;
  count: number;
  latitude: number;
  longitude: number;
};

export type SouvenirMonth = {
  key: string;
  label: string;
  yearLabel: string | null;
  count: number;
};

export type SouvenirPage = {
  shows: number;
  artists: number;
  cities: number;
  returning: SouvenirReturning[];
  returningMore: number;
  bubbles: SouvenirBubble[];
  unresolved: string[];
  months: SouvenirMonth[];
  detailed: boolean;
};

const attendedInRange = (
  concerts: SouvenirConcertInput[],
  range: SouvenirRange,
  today: string
) => {
  const year = today.slice(0, 4);
  return concerts.filter((concert) => {
    if (concert.status !== 'attended') {
      return false;
    }

    return range === 'all' || concert.date.startsWith(year);
  });
};

const preferredSpelling = (spellings: Map<string, number>) => {
  let best = '';
  let bestCount = -1;
  for (const [spelling, count] of spellings) {
    if (count > bestCount || (count === bestCount && spelling.localeCompare(best) < 0)) {
      best = spelling;
      bestCount = count;
    }
  }

  return best;
};

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

const nextMonth = (key: string) => {
  const [yearText, monthText] = key.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  return month === 12 ? monthKey(year + 1, 1) : monthKey(year, month + 1);
};

const monthBars = (
  concerts: SouvenirConcertInput[],
  range: SouvenirRange,
  today: string
): SouvenirMonth[] => {
  const counts = new Map<string, number>();
  for (const concert of concerts) {
    const key = concert.date.slice(0, 7);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const bar = (key: string, yearLabel: string | null): SouvenirMonth => {
    const monthIndex = Number(key.slice(5, 7)) - 1;
    return {
      key,
      label: SHORT_MONTHS[monthIndex] ?? key,
      yearLabel,
      count: counts.get(key) ?? 0
    };
  };

  if (range === 'year') {
    const year = Number(today.slice(0, 4));
    return Array.from({ length: 12 }, (_, index) => bar(monthKey(year, index + 1), null));
  }

  const keys = [...counts.keys()].sort();
  const start = keys[0];
  const end = keys[keys.length - 1];
  if (!start || !end) {
    return [];
  }

  const months: SouvenirMonth[] = [];
  let key = start;
  let seenYear = '';
  while (key <= end && months.length < 240) {
    const year = key.slice(0, 4);
    months.push(bar(key, year === seenYear ? null : year));
    seenYear = year;
    key = nextMonth(key);
  }

  return months;
};

export const buildSouvenirPage = (
  concerts: SouvenirConcertInput[],
  options: { range: SouvenirRange; today?: string }
): SouvenirPage => {
  const today = options.today ?? civilDateInTimeZone(new Date(), PARIS_TIME_ZONE);
  const attended = attendedInRange(concerts, options.range, today);
  const artistSpellings = new Map<string, Map<string, number>>();
  const artistCounts = new Map<string, number>();
  const citySpellings = new Map<string, Map<string, number>>();
  const bubbles = new Map<string, SouvenirBubble>();

  for (const concert of attended) {
    const artistKey = placeNameKey(concert.artist);
    if (artistKey) {
      const spellings = artistSpellings.get(artistKey) ?? new Map<string, number>();
      const spelling = concert.artist.trim().replace(/\s+/g, ' ');
      spellings.set(spelling, (spellings.get(spelling) ?? 0) + 1);
      artistSpellings.set(artistKey, spellings);
      artistCounts.set(artistKey, (artistCounts.get(artistKey) ?? 0) + 1);
    }

    const cityKey = placeNameKey(concert.place);
    if (!cityKey) {
      continue;
    }

    const citySpelling = concert.place.trim().replace(/\s+/g, ' ');
    const spellings = citySpellings.get(cityKey) ?? new Map<string, number>();
    spellings.set(citySpelling, (spellings.get(citySpelling) ?? 0) + 1);
    citySpellings.set(cityKey, spellings);

    const fix = resolvePlace(concert.place);
    if (!fix) {
      continue;
    }

    const current = bubbles.get(fix.label);
    if (current) {
      current.count += 1;
      continue;
    }

    bubbles.set(fix.label, {
      label: fix.label,
      count: 1,
      latitude: fix.latitude,
      longitude: fix.longitude
    });
  }

  const returning = [...artistCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([key, count]) => ({
      name: preferredSpelling(artistSpellings.get(key) ?? new Map()),
      count
    }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name));

  const unresolved = [...citySpellings.entries()]
    .filter(([key]) => !resolvePlace(key))
    .map(([, spellings]) => preferredSpelling(spellings))
    .sort((left, right) => left.localeCompare(right));

  return {
    shows: attended.length,
    artists: artistCounts.size,
    cities: citySpellings.size,
    returning: returning.slice(0, SOUVENIR_RETURNING_LIMIT),
    returningMore: Math.max(0, returning.length - SOUVENIR_RETURNING_LIMIT),
    bubbles: [...bubbles.values()].sort((left, right) => right.count - left.count || left.label.localeCompare(right.label)),
    unresolved,
    months: monthBars(attended, options.range, today),
    detailed: attended.length >= SOUVENIR_DETAIL_MINIMUM
  };
};
