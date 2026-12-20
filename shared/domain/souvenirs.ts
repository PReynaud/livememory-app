import { civilDateInTimeZone, PARIS_TIME_ZONE } from './dates';
import { placeNameKey } from './events';
import { resolvePlace } from './place-regions';

export const SOUVENIR_DETAIL_MINIMUM = 5;
export const SOUVENIR_RETURNING_LIMIT = 5;

export type SouvenirRange = 'year' | 'all';

export type SouvenirConcertInput = {
  id: string;
  artist: string;
  artists?: string[];
  date: string;
  place: string;
  status: 'going' | 'attended' | 'missed' | null;
};

export type SouvenirSighting = {
  date: string;
  place: string;
};

export type SouvenirReturning = {
  key: string;
  name: string;
  count: number;
  sightings: SouvenirSighting[];
};

export type SouvenirBubble = {
  label: string;
  count: number;
  latitude: number;
  longitude: number;
};

export type SouvenirBar = {
  key: string;
  label: string;
  count: number;
};

export type SouvenirPage = {
  shows: number;
  artists: number;
  cities: number;
  returning: SouvenirReturning[];
  bubbles: SouvenirBubble[];
  unresolved: string[];
  bars: SouvenirBar[];
  detailed: boolean;
};

export const parseSouvenirRange = (value: unknown): SouvenirRange | null => {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === 'year' || raw === 'all' ? raw : null;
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

const chartBars = (
  concerts: SouvenirConcertInput[],
  range: SouvenirRange,
  today: string
): SouvenirBar[] => {
  if (range === 'year') {
    const counts = new Map<string, number>();
    for (const concert of concerts) {
      const key = concert.date.slice(0, 7);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const year = Number(today.slice(0, 4));
    return Array.from({ length: 12 }, (_, index) => {
      const key = monthKey(year, index + 1);
      return {
        key,
        label: SHORT_MONTHS[index] ?? key,
        count: counts.get(key) ?? 0
      };
    });
  }

  const counts = new Map<string, number>();
  for (const concert of concerts) {
    const key = concert.date.slice(0, 4);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const years = [...counts.keys()].sort();
  const start = Number(years[0]);
  const end = Number(years[years.length - 1]);
  if (!start || !end) {
    return [];
  }

  const bars: SouvenirBar[] = [];
  for (let year = start; year <= end && bars.length < 80; year += 1) {
    const key = String(year);
    bars.push({ key, label: key, count: counts.get(key) ?? 0 });
  }

  return bars;
};

export const buildSouvenirPage = (
  concerts: SouvenirConcertInput[],
  options: { range: SouvenirRange; today?: string }
): SouvenirPage => {
  const today = options.today ?? civilDateInTimeZone(new Date(), PARIS_TIME_ZONE);
  const attended = attendedInRange(concerts, options.range, today);
  const artistSpellings = new Map<string, Map<string, number>>();
  const artistCounts = new Map<string, number>();
  const artistSightings = new Map<string, SouvenirSighting[]>();
  const citySpellings = new Map<string, Map<string, number>>();
  const bubbles = new Map<string, SouvenirBubble>();

  for (const concert of attended) {
    const named = concert.artists?.length
      ? concert.artists
      : [concert.artist];

    for (const name of named) {
      const artistKey = placeNameKey(name);
      if (!artistKey) {
        continue;
      }

      const spellings = artistSpellings.get(artistKey) ?? new Map<string, number>();
      const spelling = name.trim().replace(/\s+/g, ' ');
      spellings.set(spelling, (spellings.get(spelling) ?? 0) + 1);
      artistSpellings.set(artistKey, spellings);
      artistCounts.set(artistKey, (artistCounts.get(artistKey) ?? 0) + 1);
      const seen = artistSightings.get(artistKey) ?? [];
      seen.push({
        date: concert.date,
        place: concert.place.trim().replace(/\s+/g, ' ')
      });
      artistSightings.set(artistKey, seen);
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
      key,
      name: preferredSpelling(artistSpellings.get(key) ?? new Map()),
      count,
      sightings: [...(artistSightings.get(key) ?? [])].sort((left, right) => {
        return left.date.localeCompare(right.date) || left.place.localeCompare(right.place);
      })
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
    returning,
    bubbles: [...bubbles.values()].sort((left, right) => right.count - left.count || left.label.localeCompare(right.label)),
    unresolved,
    bars: chartBars(attended, options.range, today),
    detailed: attended.length >= SOUVENIR_DETAIL_MINIMUM
  };
};
