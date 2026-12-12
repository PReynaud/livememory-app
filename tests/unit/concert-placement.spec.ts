import { describe, expect, it } from 'vitest';
import {
  inheritStageId,
  resolveConcertPlacement,
  stageNameCarriedOnMove,
  type PlacementEvent,
  type PlacementStage
} from '../../shared/domain/concert-placement';

const night = (overrides: Partial<PlacementEvent> = {}): PlacementEvent => ({
  kind: 'single_night',
  place: 'Berlin',
  ...overrides
});

const festival = (overrides: Partial<PlacementEvent> = {}): PlacementEvent => ({
  kind: 'festival',
  place: 'Paris',
  ...overrides
});

const stage = (id: string, name: string): PlacementStage => ({ id, name });

describe('resolveConcertPlacement', () => {
  it('keeps a night Venue and ignores a typed Stage', () => {
    expect(resolveConcertPlacement(
      night(),
      [stage('venue-1', 'Transbordeur'), stage('venue-2', 'Other')],
      { place: 'Berlin', stageId: 'venue-2', stageName: 'Somewhere else' }
    )).toEqual({
      kind: 'placed',
      place: 'Berlin',
      stageId: 'venue-1',
      stageName: 'Transbordeur'
    });
  });

  it('refuses a night that has no Venue and no submitted Venue name', () => {
    expect(resolveConcertPlacement(night(), [], { stageId: 'ignored' })).toEqual({
      kind: 'required_venue'
    });
    expect(resolveConcertPlacement(night(), [], { stageName: '   ' })).toEqual({
      kind: 'required_venue'
    });
  });

  it('accepts a submitted Venue name when the night has no Venue yet', () => {
    expect(resolveConcertPlacement(night(), [], { stageName: '  Club  ' })).toEqual({
      kind: 'placed',
      place: 'Berlin',
      stageId: null,
      stageName: 'Club'
    });
  });

  it('uses the Event City when the submitted City matches ignoring case and spaces', () => {
    expect(resolveConcertPlacement(
      night({ place: '  Berlin ' }),
      [stage('venue-1', 'Club')],
      { place: '  berlin ' }
    )).toEqual({
      kind: 'placed',
      place: 'Berlin',
      stageId: 'venue-1',
      stageName: 'Club'
    });
  });

  it('refuses a City that conflicts with the Event before choosing a Stage', () => {
    expect(resolveConcertPlacement(
      night(),
      [stage('venue-1', 'Club')],
      { place: 'Paris', stageName: 'Club' }
    )).toEqual({ kind: 'place_conflict' });
  });

  it('keeps a submitted City when the Event allows an override', () => {
    expect(resolveConcertPlacement(
      night({ allow_place_override: true }),
      [stage('venue-1', 'Club')],
      { place: '  Lyon  ' }
    )).toEqual({
      kind: 'placed',
      place: 'Lyon',
      stageId: 'venue-1',
      stageName: 'Club'
    });
  });

  it('inherits the Event City when no City is submitted', () => {
    expect(resolveConcertPlacement(
      festival({ allow_place_override: true, place: 'Paris' }),
      [],
      { place: '   ' }
    )).toEqual({
      kind: 'placed',
      place: 'Paris',
      stageId: null,
      stageName: null
    });
  });

  it('requires a festival Stage id to already be on the Event and uses that Stage name', () => {
    const main = stage('main', 'Main');
    expect(resolveConcertPlacement(festival(), [main], { stageId: 'main', stageName: 'Ignored' })).toEqual({
      kind: 'placed',
      place: 'Paris',
      stageId: 'main',
      stageName: 'Main'
    });
    expect(resolveConcertPlacement(festival(), [main], { stageId: 'not-on-event', stageName: 'Main' })).toEqual({
      kind: 'stage_not_on_event'
    });
  });

  it('matches a typed festival Stage by trimmed case-insensitive name', () => {
    expect(resolveConcertPlacement(
      festival(),
      [stage('olympia', ' Olympia ')],
      { stageName: 'olympia' }
    )).toEqual({
      kind: 'placed',
      place: 'Paris',
      stageId: 'olympia',
      stageName: ' Olympia '
    });
  });

  it('keeps an unknown typed Stage without an id and allows no Stage', () => {
    expect(resolveConcertPlacement(festival(), [stage('main', 'Main')], { stageName: 'Marché Gare' })).toEqual({
      kind: 'placed',
      place: 'Paris',
      stageId: null,
      stageName: 'Marché Gare'
    });
    expect(resolveConcertPlacement(festival(), [stage('main', 'Main')], { stageId: '  ', stageName: '  ' })).toEqual({
      kind: 'placed',
      place: 'Paris',
      stageId: null,
      stageName: null
    });
  });

  it('does not collapse inner spaces when matching a Stage name', () => {
    expect(resolveConcertPlacement(
      festival(),
      [stage('main', 'Main Stage')],
      { stageName: 'main  stage' }
    )).toEqual({
      kind: 'placed',
      place: 'Paris',
      stageId: null,
      stageName: 'main  stage'
    });
  });
});

describe('inheritStageId', () => {
  it('keeps the current Stage only when both stage fields are omitted', () => {
    expect(inheritStageId({}, 'current')).toBe('current');
    expect(inheritStageId({ stageId: 'next' }, 'current')).toBe('next');
    expect(inheritStageId({ stageId: null }, 'current')).toBeNull();
    expect(inheritStageId({ stageName: 'Olympia' }, 'current')).toBeNull();
    expect(inheritStageId({ stageName: null }, 'current')).toBeNull();
    expect(inheritStageId({ stageId: '', stageName: 'Olympia' }, 'current')).toBe('');
  });
});

describe('stageNameCarriedOnMove', () => {
  it('carries a festival Stage name and drops a night Venue', () => {
    expect(stageNameCarriedOnMove('festival', 'Olympia')).toBe('Olympia');
    expect(stageNameCarriedOnMove('festival', null)).toBeNull();
    expect(stageNameCarriedOnMove('single_night', 'Transbordeur')).toBeNull();
    expect(stageNameCarriedOnMove(undefined, 'Olympia')).toBeNull();
  });
});
