/**
 * Bill catalog: how the Concerts on an Event are grouped and labeled.
 *
 * Callers pass Concerts already ordered by date, then clock, then artist.
 * Consecutive rows that share a date stay in one day. A later repeat of an
 * earlier date starts another day. A Bill of one Concert is compact. Day
 * headers show for a festival, and for a night once it has two Concerts.
 * Place is the city. A Stage name, when present, leads the venue line.
 */

import { formatCivilDate } from './dates';

export type BillConcert = {
  date: string;
};

export type BillDateGroup<T extends BillConcert = BillConcert> = {
  date: string;
  concerts: T[];
};

const trim = (value: string | null | undefined) => (value ?? '').trim();

export const groupConcertsByDate = <T extends BillConcert>(
  concerts: readonly T[]
): BillDateGroup<T>[] => {
  const groups: BillDateGroup<T>[] = [];

  for (const concert of concerts) {
    const last = groups[groups.length - 1];
    if (last && last.date === concert.date) {
      last.concerts.push(concert);
    } else {
      groups.push({ date: concert.date, concerts: [concert] });
    }
  }

  return groups;
};

export const shouldShowDayHeaders = (
  event: { kind: string },
  concerts: readonly unknown[]
) => {
  return event.kind === 'festival' || concerts.length >= 2;
};

export const eachCivilDateInclusive = (start: string, end: string): string[] => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start) {
    return [];
  }

  const dates: string[] = [];
  const current = new Date(`${start}T00:00:00.000Z`);
  const last = new Date(`${end}T00:00:00.000Z`);

  while (current.getTime() <= last.getTime()) {
    dates.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return dates;
};

export const dayConcertCountLabel = (count: number): string => {
  return count === 1 ? '1 concert' : `${count} concerts`;
};

export const formatConcertDayLabel = (iso: string): string => {
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC'
  }).format(date);
};

export const formatDayChipParts = (iso: string): { weekday: string; rest: string } => {
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    return { weekday: iso, rest: '' };
  }

  return {
    weekday: new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      timeZone: 'UTC'
    }).format(date),
    rest: new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC'
    }).format(date)
  };
};

export const formatConcertClock = (time: string | null): string => {
  if (!time) {
    return '';
  }

  return time.slice(0, 5);
};

export const earliestConcertClock = (
  concerts: ReadonlyArray<{ date: string; time: string | null }>
): string => {
  const timed = concerts.filter(concert => concert.time);
  if (!timed.length) {
    return '';
  }

  const first = [...timed].sort((left, right) => {
    return `${left.date}T${left.time}`.localeCompare(`${right.date}T${right.time}`);
  })[0];

  return formatConcertClock(first?.time ?? null);
};

export const formatVenueLine = (
  venue: string | null | undefined,
  city: string | null | undefined
) => {
  return [venue?.trim(), city?.trim()].filter(Boolean).join(', ');
};

export const isCompactBill = (concerts: readonly unknown[]) => {
  return concerts.length === 1;
};

export const eventNameDiffersFromArtist = (eventName: string, artist: string) => {
  return trim(eventName).toLowerCase() !== trim(artist).toLowerCase();
};

export const formatConcertMetaLine = (
  concert: { date: string; place: string; time: string | null },
  stageName?: string | null
) => {
  const parts = [formatCivilDate(concert.date), formatVenueLine(stageName, concert.place)];
  const clock = formatConcertClock(concert.time);
  if (clock) {
    parts.push(clock);
  }

  return parts.join(' · ');
};
