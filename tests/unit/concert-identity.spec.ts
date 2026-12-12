import { describe, expect, it } from 'vitest';
import {
  concludeUniqueRace,
  concertIdentityUnchanged,
  decideConcertIdentity,
  normalizeConcertClock,
  sameIdentityArtist,
  type ConcertIdentityCandidate
} from '../../shared/domain/concert-identity';

const candidate = (
  overrides: Partial<ConcertIdentityCandidate> = {}
): ConcertIdentityCandidate => ({
  id: 'concert-1',
  artist: 'Justice',
  place: 'Paris',
  time: '21:00',
  stage_name: 'Olympia',
  ...overrides
});

describe('normalizeConcertClock', () => {
  it('keeps the first five characters of a clock and treats blank as no time', () => {
    expect(normalizeConcertClock('21:00:00')).toBe('21:00');
    expect(normalizeConcertClock(' 21:30 ')).toBe('21:30');
    expect(normalizeConcertClock('')).toBeNull();
    expect(normalizeConcertClock('   ')).toBeNull();
    expect(normalizeConcertClock(null)).toBeNull();
  });
});

describe('sameIdentityArtist', () => {
  it('matches artists ignoring case and surrounding space', () => {
    expect(sameIdentityArtist(' Justice ', 'justice')).toBe(true);
    expect(sameIdentityArtist('Justice', 'Air')).toBe(false);
  });
});

describe('decideConcertIdentity', () => {
  it('attaches a timed match at the same Place', () => {
    const existing = candidate();
    expect(decideConcertIdentity({
      candidates: [existing],
      draftTime: '21:00:00',
      targetPlace: 'Paris',
      draftStageName: 'Olympia'
    })).toEqual({ kind: 'attached', concert: existing });
  });

  it('refuses a timed match at a different Place', () => {
    expect(decideConcertIdentity({
      candidates: [candidate({ place: 'Lyon' })],
      draftTime: '21:00',
      targetPlace: 'Paris',
      draftStageName: 'olympia'
    })).toEqual({ kind: 'impossible_place' });
  });

  it('does not treat a different Stage as the same timed Concert', () => {
    expect(decideConcertIdentity({
      candidates: [candidate({ stage_name: 'Zenith' })],
      draftTime: '21:00',
      targetPlace: 'Paris',
      draftStageName: 'Olympia'
    })).toEqual({ kind: 'proceed' });
  });

  it('asks for a choice when an untimed Concert overlaps, and attaches only after confirm', () => {
    const existing = candidate({ id: 'open', time: null });
    const input = {
      candidates: [existing, candidate({ id: 'other-night', time: '22:00', stage_name: 'Other' })],
      draftTime: '21:00',
      targetPlace: 'Paris',
      draftStageName: 'Olympia'
    };

    expect(decideConcertIdentity(input)).toEqual({ kind: 'needs_choice', concert: existing });
    expect(decideConcertIdentity({ ...input, confirm: 'attach' })).toEqual({
      kind: 'attach',
      concert: existing
    });
    expect(decideConcertIdentity({ ...input, confirm: 'create' })).toEqual({ kind: 'proceed' });
  });

  it('asks for a choice when the draft has no time and a timed Concert shares the Stage', () => {
    const existing = candidate({ time: '21:00' });
    expect(decideConcertIdentity({
      candidates: [existing],
      draftTime: null,
      targetPlace: 'Paris',
      draftStageName: 'Olympia'
    })).toEqual({ kind: 'needs_choice', concert: existing });
  });

  it('uses the first untimed Concert when several rows overlap a timed draft', () => {
    const firstOpen = candidate({ id: 'also-open', time: null, place: 'Lyon' });
    const laterOpen = candidate({ id: 'open', time: null });
    expect(decideConcertIdentity({
      candidates: [firstOpen, laterOpen],
      draftTime: '21:00',
      targetPlace: 'Paris',
      draftStageName: 'Olympia'
    })).toEqual({ kind: 'needs_choice', concert: firstOpen });
  });

  it('proceeds when nothing overlaps', () => {
    expect(decideConcertIdentity({
      candidates: [],
      draftTime: '21:00',
      targetPlace: 'Paris',
      draftStageName: 'Olympia'
    })).toEqual({ kind: 'proceed' });
  });
});

describe('concludeUniqueRace', () => {
  it('attaches the raced row at the same Place and refuses every other race', () => {
    const existing = candidate();
    expect(concludeUniqueRace({
      candidates: [existing],
      draftTime: '21:00',
      draftStageName: 'Olympia',
      targetPlace: 'Paris'
    })).toEqual({ kind: 'attached', concert: existing });

    expect(concludeUniqueRace({
      candidates: [candidate({ place: 'Lyon' })],
      draftTime: '21:00',
      draftStageName: 'Olympia',
      targetPlace: 'Paris'
    })).toEqual({ kind: 'impossible_place' });

    expect(concludeUniqueRace({
      candidates: [candidate({ stage_name: 'Zenith' })],
      draftTime: '21:00',
      draftStageName: 'Olympia',
      targetPlace: 'Paris'
    })).toEqual({ kind: 'impossible_place' });
  });
});

describe('concertIdentityUnchanged', () => {
  it('treats clock precision and artist case as the same Concert identity', () => {
    expect(concertIdentityUnchanged(
      { artist: 'Justice', date: '2026-06-12', time: '21:00:00', stage_name: 'Olympia' },
      { artist: ' justice ', date: '2026-06-12', time: '21:00', stageName: 'olympia' }
    )).toBe(true);

    expect(concertIdentityUnchanged(
      { artist: 'Justice', date: '2026-06-12', time: '21:00', stage_name: 'Olympia' },
      { artist: 'Justice', date: '2026-06-13', time: '21:00', stageName: 'Olympia' }
    )).toBe(false);
  });
});
