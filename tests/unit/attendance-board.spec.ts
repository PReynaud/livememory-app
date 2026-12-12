import { describe, expect, it } from 'vitest';
import {
  applyCycleAttendance,
  applyToggleSeen,
  decideCycleAttendance,
  decideCycleEventGoing,
  decideToggleSeen,
  eventGoingStatusForConcerts,
  mergeAttendanceBoard,
  omitAttendance,
  replaceAttendanceBoard,
  type AttendanceBoard
} from '../../shared/domain/attendance-board';

const now = new Date('2026-12-12T15:00:00.000Z');

const concert = (id: string, date: string, time: string | null = null) => ({
  id,
  date,
  time
});

const past = concert('past', '2026-12-11', '21:00');
const future = concert('future', '2026-12-13', '21:00');
const tonight = concert('tonight', '2026-12-12', '23:00');

describe('replaceAttendanceBoard', () => {
  it('replaces the board from listed rows and lets a later row win', () => {
    expect(replaceAttendanceBoard([
      { concert_id: 'a', status: 'going' },
      { concert_id: 'b', status: 'missed' },
      { concert_id: 'a', status: 'attended' }
    ])).toEqual({ a: 'attended', b: 'missed' });
    expect(replaceAttendanceBoard([])).toEqual({});
  });
});

describe('mergeAttendanceBoard', () => {
  it('keeps unrelated concerts and overwrites the written ones', () => {
    const board: AttendanceBoard = { keep: 'going', night: 'missed' };
    expect(mergeAttendanceBoard(board, [
      { concert_id: 'night', status: 'attended' },
      { concert_id: 'added', status: 'going' }
    ])).toEqual({
      keep: 'going',
      night: 'attended',
      added: 'going'
    });
    expect(board).toEqual({ keep: 'going', night: 'missed' });
  });
});

describe('omitAttendance', () => {
  it('drops one concert and leaves the rest', () => {
    expect(omitAttendance({ a: 'going', b: 'attended' }, 'a')).toEqual({ b: 'attended' });
    expect(omitAttendance({ b: 'attended' }, 'missing')).toEqual({ b: 'attended' });
  });
});

describe('eventGoingStatusForConcerts', () => {
  it('is null until every concert on the night is going or attended', () => {
    expect(eventGoingStatusForConcerts([], {}, now)).toBeNull();
    expect(eventGoingStatusForConcerts([past, future], { past: 'going' }, now)).toBeNull();
    expect(eventGoingStatusForConcerts(
      [past, future],
      { past: 'attended', future: 'missed' },
      now
    )).toBeNull();
  });

  it('reads going while any pressed concert is still ahead, and attended once all are past', () => {
    expect(eventGoingStatusForConcerts(
      [past, tonight],
      { past: 'attended', tonight: 'going' },
      now
    )).toBe('going');
    expect(eventGoingStatusForConcerts(
      [past, concert('earlier', '2026-12-12', '10:00')],
      { past: 'going', earlier: 'attended' },
      now
    )).toBe('attended');
  });
});

describe('decideCycleAttendance', () => {
  it('does nothing while that concert is busy', () => {
    expect(decideCycleAttendance(future, {}, true, now)).toEqual({ kind: 'skip' });
  });

  it('clears an existing status and sets going or attended when the chip is empty', () => {
    expect(decideCycleAttendance(future, { future: 'missed' }, false, now)).toEqual({
      kind: 'write',
      hadStatus: true,
      write: { kind: 'clear', concertId: 'future' }
    });
    expect(decideCycleAttendance(future, {}, false, now)).toEqual({
      kind: 'write',
      hadStatus: false,
      write: { kind: 'set', concertId: 'future', status: 'going' }
    });
    expect(decideCycleAttendance(past, {}, false, now)).toEqual({
      kind: 'write',
      hadStatus: false,
      write: { kind: 'set', concertId: 'past', status: 'attended' }
    });
    expect(decideCycleAttendance(concert('open', '2026-12-11', null), {}, false, now)).toEqual({
      kind: 'write',
      hadStatus: false,
      write: { kind: 'set', concertId: 'open', status: 'attended' }
    });
  });
});

describe('applyCycleAttendance', () => {
  it('removes a cleared status and stores the status the write returned', () => {
    expect(applyCycleAttendance({ a: 'going', b: 'missed' }, 'a', true, 'attended')).toEqual({
      b: 'missed'
    });
    expect(applyCycleAttendance({ b: 'missed' }, 'a', false, 'going')).toEqual({
      b: 'missed',
      a: 'going'
    });
    const unchanged: AttendanceBoard = { b: 'missed' };
    expect(applyCycleAttendance(unchanged, 'a', false, null)).toBe(unchanged);
  });
});

describe('decideToggleSeen', () => {
  it('ignores a future concert and a busy chip', () => {
    expect(decideToggleSeen(future, {}, false, now)).toEqual({ kind: 'skip' });
    expect(decideToggleSeen(past, { past: 'attended' }, true, now)).toEqual({ kind: 'skip' });
  });

  it('marks a seen past concert missed, and clears missed so it reads attended', () => {
    expect(decideToggleSeen(past, {}, false, now)).toEqual({
      kind: 'write',
      wasSeen: true,
      write: { kind: 'set', concertId: 'past', status: 'missed' }
    });
    expect(decideToggleSeen(past, { past: 'going' }, false, now)).toEqual({
      kind: 'write',
      wasSeen: true,
      write: { kind: 'set', concertId: 'past', status: 'missed' }
    });
    expect(decideToggleSeen(past, { past: 'missed' }, false, now)).toEqual({
      kind: 'write',
      wasSeen: false,
      write: { kind: 'clear', concertId: 'past' }
    });
  });
});

describe('applyToggleSeen', () => {
  it('stores missed or attended without dropping the rest of the board', () => {
    expect(applyToggleSeen({ past: 'attended', other: 'going' }, 'past', true)).toEqual({
      past: 'missed',
      other: 'going'
    });
    expect(applyToggleSeen({ past: 'missed' }, 'past', false)).toEqual({ past: 'attended' });
  });
});

describe('decideCycleEventGoing', () => {
  const pressed = { past: 'attended' as const, future: 'going' as const };

  it('skips a festival, an empty bill, and a busy night', () => {
    expect(decideCycleEventGoing({
      eventKind: 'festival',
      concerts: [past],
      board: { past: 'going' },
      busy: false,
      now
    })).toEqual({ kind: 'skip' });
    expect(decideCycleEventGoing({
      eventKind: null,
      concerts: [past],
      board: {},
      busy: false,
      now
    })).toEqual({ kind: 'skip' });
    expect(decideCycleEventGoing({
      eventKind: 'single_night',
      concerts: [],
      board: {},
      busy: false,
      now
    })).toEqual({ kind: 'skip' });
    expect(decideCycleEventGoing({
      eventKind: 'single_night',
      concerts: [past, future],
      board: pressed,
      busy: true,
      now
    })).toEqual({ kind: 'skip' });
  });

  it('attends when the night chip is off, and clears when it is already pressed', () => {
    expect(decideCycleEventGoing({
      eventKind: 'single_night',
      concerts: [past, future],
      board: { past: 'attended' },
      busy: false,
      now
    })).toEqual({ kind: 'attend' });
    expect(decideCycleEventGoing({
      eventKind: 'single_night',
      concerts: [past, future],
      board: pressed,
      busy: false,
      now
    })).toEqual({ kind: 'clear' });
    expect(decideCycleEventGoing({
      eventKind: 'single_night',
      concerts: [past],
      board: { past: 'attended' },
      busy: false,
      now
    })).toEqual({ kind: 'clear' });
  });
});
