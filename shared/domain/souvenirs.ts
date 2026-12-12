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

export type SouvenirPage = {
  shows: number;
  artists: number;
  cities: number;
  returning: SouvenirReturning[];
  returningMore: number;
  bubbles: SouvenirBubble[];
  unresolved: string[];
  busiestMonth: string | null;
  quietStretch: string | null;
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

const monthLabel = (monthKey: string) => {
  const [yearText, monthText] = monthKey.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const formatted = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    timeZone: 'UTC'
  }).format(new Date(Date.UTC(year, month - 1, 1)));
  return `${formatted} ${year}`;
};

const busiestMonth = (concerts: SouvenirConcertInput[]) => {
  const counts = new Map<string, number>();
  for (const concert of concerts) {
    const key = concert.date.slice(0, 7);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  let bestKey = '';
  let bestCount = -1;
  for (const [key, count] of counts) {
    if (count > bestCount || (count === bestCount && key < bestKey)) {
      bestKey = key;
      bestCount = count;
    }
  }

  return bestKey ? monthLabel(bestKey) : null;
};

const utcDay = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number);
  return Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1);
};

const shiftDay = (iso: string, days: number) => {
  return new Date(utcDay(iso) + days * 86400000).toISOString().slice(0, 10);
};

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const quietDayLabel = (iso: string, withYear: boolean) => {
  const [yearText, monthText, dayText] = iso.split('-');
  const day = Number(dayText);
  const month = SHORT_MONTHS[Number(monthText) - 1] ?? monthText;
  return withYear ? `${day} ${month} ${yearText}` : `${day} ${month}`;
};

const quietStretch = (concerts: SouvenirConcertInput[]) => {
  const dates = [...new Set(concerts.map(concert => concert.date))].sort();
  let best: { start: string; end: string; days: number; anchor: string } | null = null;

  for (let index = 1; index < dates.length; index += 1) {
    const earlier = dates[index - 1] ?? '';
    const later = dates[index] ?? '';
    const start = shiftDay(earlier, 1);
    const end = shiftDay(later, -1);
    if (start > end) {
      continue;
    }

    const days = Math.round((utcDay(end) - utcDay(start)) / 86400000) + 1;
    if (!best || days > best.days || (days === best.days && earlier < best.anchor)) {
      best = { start, end, days, anchor: earlier };
    }
  }

  if (!best) {
    return null;
  }

  const withYear = best.start.slice(0, 4) !== best.end.slice(0, 4);
  return `${quietDayLabel(best.start, withYear)} – ${quietDayLabel(best.end, withYear)}`;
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
    busiestMonth: busiestMonth(attended),
    quietStretch: quietStretch(attended),
    detailed: attended.length >= SOUVENIR_DETAIL_MINIMUM
  };
};
