/**
 * Attendance board: the signed-in person's Concert statuses, and which
 * write a chip chooses next.
 *
 * The events store persists the write and keeps the busy flags.
 * This module does not read or write the database.
 */

import {
  ATTENDANCE_STATUS,
  isConcertPast,
  isConcertSeen,
  isNightGoingPressed,
  type AttendanceStatus
} from './attendance';

export type AttendanceBoard = Record<string, AttendanceStatus>;

export type AttendanceConcertRef = {
  id: string;
  date: string;
  time: string | null;
};

type AttendanceRow = {
  concert_id: string;
  status: AttendanceStatus;
};

export type AttendanceChipWrite
  = { kind: 'clear'; concertId: string }
    | { kind: 'set'; concertId: string; status: AttendanceStatus };

export type CycleAttendanceDecision
  = { kind: 'skip' }
    | { kind: 'write'; hadStatus: boolean; write: AttendanceChipWrite };

export type ToggleSeenDecision
  = { kind: 'skip' }
    | { kind: 'write'; wasSeen: boolean; write: AttendanceChipWrite };

export type CycleEventGoingDecision
  = { kind: 'skip' }
    | { kind: 'attend' }
    | { kind: 'clear' };

export const replaceAttendanceBoard = (rows: readonly AttendanceRow[]): AttendanceBoard => {
  const next: AttendanceBoard = {};
  for (const row of rows) {
    next[row.concert_id] = row.status;
  }
  return next;
};

export const mergeAttendanceBoard = (
  board: AttendanceBoard,
  rows: readonly AttendanceRow[]
): AttendanceBoard => {
  const next = { ...board };
  for (const row of rows) {
    next[row.concert_id] = row.status;
  }
  return next;
};

export const omitAttendance = (
  board: AttendanceBoard,
  concertId: string
): AttendanceBoard => {
  return Object.fromEntries(
    Object.entries(board).filter(([id]) => id !== concertId)
  );
};

export const eventGoingStatusForConcerts = (
  concerts: readonly AttendanceConcertRef[],
  board: AttendanceBoard,
  now = new Date()
): AttendanceStatus | null => {
  const statuses = concerts.map(concert => board[concert.id] ?? null);
  if (!isNightGoingPressed(statuses)) {
    return null;
  }

  return concerts.every(concert => isConcertPast(concert, now))
    ? ATTENDANCE_STATUS.attended
    : ATTENDANCE_STATUS.going;
};

export const decideCycleAttendance = (
  concert: AttendanceConcertRef,
  board: AttendanceBoard,
  busy: boolean,
  now = new Date()
): CycleAttendanceDecision => {
  if (busy) {
    return { kind: 'skip' };
  }

  if (board[concert.id]) {
    return {
      kind: 'write',
      hadStatus: true,
      write: { kind: 'clear', concertId: concert.id }
    };
  }

  return {
    kind: 'write',
    hadStatus: false,
    write: {
      kind: 'set',
      concertId: concert.id,
      status: isConcertPast(concert, now) ? ATTENDANCE_STATUS.attended : ATTENDANCE_STATUS.going
    }
  };
};

export const applyCycleAttendance = (
  board: AttendanceBoard,
  concertId: string,
  hadStatus: boolean,
  writtenStatus: AttendanceStatus | null
): AttendanceBoard => {
  if (hadStatus) {
    return omitAttendance(board, concertId);
  }

  if (!writtenStatus) {
    return board;
  }

  return {
    ...board,
    [concertId]: writtenStatus
  };
};

export const decideToggleSeen = (
  concert: AttendanceConcertRef,
  board: AttendanceBoard,
  busy: boolean,
  now = new Date()
): ToggleSeenDecision => {
  const past = isConcertPast(concert, now);
  if (!past || busy) {
    return { kind: 'skip' };
  }

  const wasSeen = isConcertSeen(past, board[concert.id] ?? null);
  if (wasSeen) {
    return {
      kind: 'write',
      wasSeen,
      write: { kind: 'set', concertId: concert.id, status: ATTENDANCE_STATUS.missed }
    };
  }

  return {
    kind: 'write',
    wasSeen,
    write: { kind: 'clear', concertId: concert.id }
  };
};

export const applyToggleSeen = (
  board: AttendanceBoard,
  concertId: string,
  wasSeen: boolean
): AttendanceBoard => ({
  ...board,
  [concertId]: wasSeen ? 'missed' : 'attended'
});

export const decideCycleEventGoing = (input: {
  eventKind: string | null | undefined;
  concerts: readonly AttendanceConcertRef[];
  board: AttendanceBoard;
  busy: boolean;
  now?: Date;
}): CycleEventGoingDecision => {
  if (input.eventKind !== 'single_night') {
    return { kind: 'skip' };
  }

  if (!input.concerts.length || input.busy) {
    return { kind: 'skip' };
  }

  const going = eventGoingStatusForConcerts(input.concerts, input.board, input.now ?? new Date());
  if (going === null) {
    return { kind: 'attend' };
  }

  return { kind: 'clear' };
};
