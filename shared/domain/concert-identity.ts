/**
 * Concert identity: whether a draft is the same Concert as an existing row.
 *
 * Candidates are already the same ordered artist set and date for one owner.
 * This module does not exclude the row being edited; callers drop that row first.
 * A timed match is artist set + date + clock + Stage. An untimed overlap is the
 * same Stage when either side has no clock. Place is checked only after a
 * timed match: the same Place attaches, a different Place is impossible.
 */

import { sameIdentityArtists } from './concert-artists';

export type ConcertIdentityConfirm = 'attach' | 'create';

export type ConcertIdentityCandidate = {
  id: string;
  artist: string;
  artists?: string[];
  place: string;
  time: string | null;
  stage_name?: string | null;
};

export type ConcertIdentityDecision<T extends ConcertIdentityCandidate>
  = { kind: 'attached'; concert: T }
    | { kind: 'impossible_place' }
    | { kind: 'needs_choice'; concert: T | null }
    | { kind: 'attach'; concert: T }
    | { kind: 'proceed' };

export type ConcertIdentityInput<T extends ConcertIdentityCandidate> = {
  candidates: readonly T[];
  draftTime: string | null;
  targetPlace: string;
  draftStageName: string | null;
  confirm?: ConcertIdentityConfirm;
};

const trim = (value: string | undefined | null) => (value ?? '').trim();

export const normalizeConcertClock = (value: string | null | undefined): string | null => {
  const time = trim(value);
  return time ? time.slice(0, 5) : null;
};

export const sameIdentityArtist = (left: string, right: string) => {
  return trim(left).toLowerCase() === trim(right).toLowerCase();
};

const samePlace = (left: string, right: string) => trim(left) === trim(right);

const sameStageName = (left: string | null | undefined, right: string | null | undefined) => {
  return trim(left).toLowerCase() === trim(right).toLowerCase();
};

const timedMatch = <T extends ConcertIdentityCandidate>(
  candidates: readonly T[],
  draftTime: string | null,
  draftStageName: string | null
): T | null => {
  const clock = normalizeConcertClock(draftTime);
  if (!clock) {
    return null;
  }

  return candidates.find((concert) => {
    const existingTime = normalizeConcertClock(concert.time);
    return existingTime !== null
      && existingTime === clock
      && sameStageName(concert.stage_name, draftStageName);
  }) ?? null;
};

const untimedOverlap = <T extends ConcertIdentityCandidate>(
  candidates: readonly T[],
  draftTime: string | null,
  draftStageName: string | null
): T[] => {
  const clock = normalizeConcertClock(draftTime);
  return candidates.filter((concert) => {
    const existingTime = normalizeConcertClock(concert.time);
    const timeOverlaps = clock === null || existingTime === null;
    return timeOverlaps && sameStageName(concert.stage_name, draftStageName);
  });
};

const pickAttachTarget = <T extends ConcertIdentityCandidate>(
  overlap: readonly T[],
  draftTime: string | null
): T | null => {
  if (overlap.length === 0) {
    return null;
  }

  if (normalizeConcertClock(draftTime)) {
    return overlap.find(concert => normalizeConcertClock(concert.time) === null) ?? overlap[0] ?? null;
  }

  return overlap[0] ?? null;
};

const concludeTimedMatch = <T extends ConcertIdentityCandidate>(
  existing: T,
  targetPlace: string
): ConcertIdentityDecision<T> => {
  if (samePlace(existing.place, targetPlace)) {
    return { kind: 'attached', concert: existing };
  }

  return { kind: 'impossible_place' };
};

export const decideConcertIdentity = <T extends ConcertIdentityCandidate>(
  input: ConcertIdentityInput<T>
): ConcertIdentityDecision<T> => {
  const exactTimed = timedMatch(input.candidates, input.draftTime, input.draftStageName);
  if (exactTimed) {
    return concludeTimedMatch(exactTimed, input.targetPlace);
  }

  const overlap = untimedOverlap(input.candidates, input.draftTime, input.draftStageName);
  if (overlap.length > 0 && input.confirm !== 'create') {
    const existing = pickAttachTarget(overlap, input.draftTime);
    if (existing && input.confirm === 'attach') {
      return { kind: 'attach', concert: existing };
    }

    return { kind: 'needs_choice', concert: existing };
  }

  return { kind: 'proceed' };
};

/** A unique-constraint race: attach the timed row at the same Place, otherwise the Place is impossible. */
export const concludeUniqueRace = <T extends ConcertIdentityCandidate>(
  input: Omit<ConcertIdentityInput<T>, 'confirm'>
): Extract<ConcertIdentityDecision<T>, { kind: 'attached' | 'impossible_place' }> => {
  const raced = timedMatch(input.candidates, input.draftTime, input.draftStageName);
  if (raced) {
    const concluded = concludeTimedMatch(raced, input.targetPlace);
    if (concluded.kind === 'attached') {
      return concluded;
    }
  }

  return { kind: 'impossible_place' };
};

export const concertIdentityUnchanged = (
  current: {
    artist: string;
    artists?: string[];
    date: string;
    time: string | null | undefined;
    stage_name?: string | null;
  },
  next: {
    artist?: string;
    artists?: string[];
    date: string;
    time?: string | null;
    stageName?: string | null;
  }
): boolean => {
  const currentArtists = current.artists?.length
    ? current.artists
    : [current.artist];
  const nextArtists = next.artists?.length
    ? next.artists
    : next.artist != null
      ? [next.artist]
      : [];

  return sameIdentityArtists(currentArtists, nextArtists)
    && trim(current.date) === trim(next.date)
    && normalizeConcertClock(current.time) === normalizeConcertClock(next.time)
    && sameStageName(current.stage_name, next.stageName);
};
