import { describe, expect, it } from 'vitest';
import {
  dayConcertCountLabel,
  eachCivilDateInclusive,
  earliestConcertClock,
  eventNameDiffersFromArtist,
  formatConcertClock,
  formatConcertDayLabel,
  formatConcertMetaLine,
  formatDayChipParts,
  formatVenueLine,
  groupConcertsByDate,
  isCompactBill,
  shouldShowDayHeaders
} from '../../shared/domain/bill-catalog';

const concert = (
  overrides: Partial<{
    id: string;
    date: string;
    time: string | null;
    artist: string;
    place: string;
  }> = {}
) => ({
  id: 'concert-1',
  date: '2026-08-20',
  time: '20:15:00' as string | null,
  artist: 'The Last Dinner Party',
  place: 'Paris',
  ...overrides
});

describe('groupConcertsByDate', () => {
  it('keeps consecutive same-day concerts together and starts a group when the date changes', () => {
    const friday = concert();
    const fridayLater = concert({ id: 'concert-2', artist: 'Fontaines D.C.', time: '22:00' });
    const saturday = concert({ id: 'concert-3', artist: 'Justice', date: '2026-08-22', time: null });
    const fridayAgain = concert({ id: 'concert-4', date: '2026-08-20', time: '18:00' });

    const groups = groupConcertsByDate([friday, fridayLater, saturday, fridayAgain]);

    expect(groups.map(group => group.date)).toEqual(['2026-08-20', '2026-08-22', '2026-08-20']);
    expect(groups[0]?.concerts).toEqual([friday, fridayLater]);
    expect(groups[1]?.concerts).toEqual([saturday]);
    expect(groupConcertsByDate([])).toEqual([]);
  });
});

describe('Bill shape', () => {
  const festival = { kind: 'festival' };
  const night = { kind: 'single_night' };

  it('treats one concert as a compact Bill and a festival or a longer night as day headers', () => {
    const only = concert();
    expect(isCompactBill([only])).toBe(true);
    expect(isCompactBill([only, concert({ id: 'concert-2' })])).toBe(false);
    expect(isCompactBill([])).toBe(false);

    expect(shouldShowDayHeaders(festival, [only])).toBe(true);
    expect(shouldShowDayHeaders(festival, [])).toBe(true);
    expect(shouldShowDayHeaders(night, [only])).toBe(false);
    expect(shouldShowDayHeaders(night, [only, concert({ id: 'concert-2' })])).toBe(true);
  });

  it('treats an Event name that only differs by case or space as the artist', () => {
    expect(eventNameDiffersFromArtist(' Justice ', 'justice')).toBe(false);
    expect(eventNameDiffersFromArtist('Concerts on 20/08/2026 at Paris', 'The Last Dinner Party')).toBe(true);
  });
});

describe('Bill lines', () => {
  it('joins the civil date, Stage and Place, and a five-character clock', () => {
    expect(formatConcertMetaLine(concert())).toBe('20/08/2026 · Paris · 20:15');
    expect(formatConcertMetaLine(concert(), 'Olympia')).toBe('20/08/2026 · Olympia, Paris · 20:15');
    expect(formatConcertMetaLine(concert({ time: null }))).toBe('20/08/2026 · Paris');
    expect(formatVenueLine('Bataclan', 'Paris')).toBe('Bataclan, Paris');
    expect(formatVenueLine('  ', 'Paris')).toBe('Paris');
    expect(formatVenueLine('Bataclan', '  ')).toBe('Bataclan');
    expect(formatVenueLine(null, null)).toBe('');
    expect(formatConcertClock('21:00:00')).toBe('21:00');
    expect(formatConcertClock(null)).toBe('');
  });

  it('uses the earliest timed concert and skips concerts with no clock', () => {
    expect(earliestConcertClock([])).toBe('');
    expect(earliestConcertClock([concert({ time: null })])).toBe('');
    expect(earliestConcertClock([
      concert({ date: '2026-08-22', time: '18:00' }),
      concert({ date: '2026-08-20', time: null }),
      concert({ date: '2026-08-20', time: '22:00' })
    ])).toBe('22:00');
  });

  it('labels a civil day in English and counts concerts', () => {
    expect(formatConcertDayLabel('2026-08-20')).toBe('Thursday 20 Aug');
    expect(formatConcertDayLabel('not-a-date')).toBe('not-a-date');
    expect(formatDayChipParts('2026-08-20')).toEqual({ weekday: 'Thu', rest: '20 Aug' });
    expect(formatDayChipParts('not-a-date')).toEqual({ weekday: 'not-a-date', rest: '' });
    expect(dayConcertCountLabel(1)).toBe('1 concert');
    expect(dayConcertCountLabel(0)).toBe('0 concerts');
    expect(dayConcertCountLabel(27)).toBe('27 concerts');
  });

  it('lists every civil date from the start through the end', () => {
    expect(eachCivilDateInclusive('2026-08-20', '2026-08-22')).toEqual([
      '2026-08-20',
      '2026-08-21',
      '2026-08-22'
    ]);
    expect(eachCivilDateInclusive('2026-08-20', '2026-08-20')).toEqual(['2026-08-20']);
    expect(eachCivilDateInclusive('2026-08-22', '2026-08-20')).toEqual([]);
    expect(eachCivilDateInclusive('20/08/2026', '2026-08-22')).toEqual([]);
  });
});
