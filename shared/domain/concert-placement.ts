/**
 * Place and Stage placement: where a Concert sits on an Event.
 *
 * A night keeps its single Venue and ignores a submitted Stage. A night with
 * no Venue refuses the Concert unless a Venue name was submitted. A festival
 * Stage id must already be on the Event. A typed Stage name matches an
 * existing Stage ignoring case, or stays without an id so the caller can
 * create it. Place follows the Event City unless that Event allows a City
 * override. A conflicting City is refused before any Stage is chosen.
 * This module does not write Stages.
 */

import { eventAllowsPlaceOverride, placeNameKey } from './events';

export type PlacementEvent = {
  kind: string;
  place: string;
  allow_place_override?: boolean;
};

export type PlacementStage = {
  id: string;
  name: string;
};

export type PlacementDraft = {
  place?: string;
  stageId?: string | null;
  stageName?: string | null;
};

export type ConcertPlacement
  = { kind: 'placed'; place: string; stageId: string | null; stageName: string | null }
    | { kind: 'place_conflict' }
    | { kind: 'required_venue' }
    | { kind: 'stage_not_on_event' };

const trim = (value: string | undefined | null) => (value ?? '').trim();

const placed = (
  place: string,
  stageId: string | null,
  stageName: string | null
): ConcertPlacement => ({
  kind: 'placed',
  place,
  stageId,
  stageName
});

const resolvePlace = (
  event: PlacementEvent,
  submittedPlace: string
): { kind: 'place_conflict' } | { kind: 'resolved'; place: string } => {
  const inheritedPlace = trim(event.place);
  const allowsOverride = eventAllowsPlaceOverride(event);

  if (!allowsOverride && submittedPlace && placeNameKey(submittedPlace) !== placeNameKey(inheritedPlace)) {
    return { kind: 'place_conflict' };
  }

  return {
    kind: 'resolved',
    place: allowsOverride && submittedPlace ? submittedPlace : inheritedPlace
  };
};

const stageByName = (stages: readonly PlacementStage[], stageName: string) => {
  const key = stageName.toLowerCase();
  return stages.find(stage => trim(stage.name).toLowerCase() === key);
};

const resolveFestivalStage = (
  place: string,
  stages: readonly PlacementStage[],
  stageId: string | null,
  stageName: string
): ConcertPlacement => {
  if (stageId) {
    const named = stages.find(stage => stage.id === stageId);
    if (!named) {
      return { kind: 'stage_not_on_event' };
    }

    return placed(place, stageId, named.name);
  }

  if (stageName) {
    const named = stageByName(stages, stageName);
    if (named) {
      return placed(place, named.id, named.name);
    }

    return placed(place, null, stageName);
  }

  return placed(place, null, null);
};

const resolveNightStage = (
  place: string,
  stages: readonly PlacementStage[],
  stageName: string
): ConcertPlacement => {
  const nightVenue = stages[0];
  if (nightVenue) {
    return placed(place, nightVenue.id, nightVenue.name);
  }

  if (!stageName) {
    return { kind: 'required_venue' };
  }

  return placed(place, null, stageName);
};

export const resolveConcertPlacement = (
  event: PlacementEvent,
  stages: readonly PlacementStage[],
  input: PlacementDraft
): ConcertPlacement => {
  const place = resolvePlace(event, trim(input.place));
  if (place.kind === 'place_conflict') {
    return place;
  }

  const stageId = trim(input.stageId) || null;
  const stageName = trim(input.stageName);

  if (event.kind === 'single_night') {
    return resolveNightStage(place.place, stages, stageName);
  }

  return resolveFestivalStage(place.place, stages, stageId, stageName);
};

/** Keep `stage_id` only when both stage fields are omitted. A submitted `stageName` (including null) wins. */
export const inheritStageId = (
  input: { stageId?: string | null; stageName?: string | null },
  existingStageId: string | null | undefined
): string | null | undefined => {
  if (input.stageId !== undefined) {
    return input.stageId;
  }

  if (input.stageName !== undefined) {
    return null;
  }

  return existingStageId;
};

/** A night Venue does not follow the Concert. A festival Stage name does. */
export const stageNameCarriedOnMove = (
  sourceKind: string | null | undefined,
  stageName: string | null | undefined
): string | null | undefined => {
  return sourceKind === 'festival' ? stageName : null;
};
