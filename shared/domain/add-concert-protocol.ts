/**
 * Add-Concert protocol: the sheet step after a Concert write.
 *
 * Concert identity has already returned created, attached, needs_choice, or
 * impossible_place. This module chooses the next step: ask, show the error,
 * open the attached Event, keep the next artist on a new Event, or finish an edit.
 * Callers navigate and toast.
 */
import { CONCERT_IDENTITY, CONCERT_RULE_MESSAGE, type ConcertCreateOutcome } from './concerts';

export type AddConcertWriteView = {
  outcome: ConcertCreateOutcome | null;
  error: string | null;
  concert: { eventId: string } | null;
};

type AddConcertOutcomeBase = {
  result: AddConcertWriteView;
  /** Event the draft was aimed at. Empty when the picker has no selection. */
  intendedEventId: string;
  /** True when the picker is a new night or festival, so an attach is another Event. */
  draftingNewEvent: boolean;
};

export type DecideAddConcertEdit = AddConcertOutcomeBase & {
  mode: 'edit';
  /** Set when the edit moved the Concert onto another owned Event. */
  movedToEventId: string | null;
};

export type DecideAddConcertCreate = AddConcertOutcomeBase & {
  mode: 'create';
  /** Event id already created by an earlier artist in this save. */
  createdEventId: string | null;
};

export type AddConcertOutcomeStep
  = { kind: 'needs_choice' }
    | { kind: 'impossible_place'; message: string }
    | { kind: 'attached'; eventId: string; notice: string | null }
    | { kind: 'error'; message: string }
    | { kind: 'saved'; notice: string; navigateToEventId: string | null }
    | { kind: 'continue'; createdEventId: string | null };

const attachedToIntendedEvent = (input: AddConcertOutcomeBase, eventId: string) => {
  return !input.draftingNewEvent && input.intendedEventId === eventId;
};

const sharedStep = (input: AddConcertOutcomeBase): AddConcertOutcomeStep | null => {
  const { result } = input;

  if (result.outcome === CONCERT_IDENTITY.needsChoice) {
    return { kind: 'needs_choice' };
  }

  if (result.outcome === CONCERT_IDENTITY.impossiblePlace) {
    return {
      kind: 'impossible_place',
      message: result.error ?? CONCERT_RULE_MESSAGE.impossiblePlace
    };
  }

  if (result.outcome === CONCERT_IDENTITY.attached && result.concert) {
    return {
      kind: 'attached',
      eventId: result.concert.eventId,
      notice: attachedToIntendedEvent(input, result.concert.eventId)
        ? null
        : CONCERT_RULE_MESSAGE.otherEvent
    };
  }

  return null;
};

export function decideAddConcertOutcome(
  input: DecideAddConcertEdit
): Exclude<AddConcertOutcomeStep, { kind: 'continue' }>;
export function decideAddConcertOutcome(input: DecideAddConcertCreate): AddConcertOutcomeStep;
export function decideAddConcertOutcome(
  input: DecideAddConcertEdit | DecideAddConcertCreate
): AddConcertOutcomeStep {
  const shared = sharedStep(input);
  if (shared) {
    return shared;
  }

  if (input.mode === 'edit') {
    if (input.result.error) {
      return { kind: 'error', message: input.result.error };
    }

    return {
      kind: 'saved',
      notice: 'Concert saved.',
      navigateToEventId: input.movedToEventId
    };
  }

  if (input.result.error && !input.result.concert) {
    return { kind: 'error', message: input.result.error };
  }

  return {
    kind: 'continue',
    createdEventId: input.createdEventId
      ?? (input.draftingNewEvent && input.result.concert ? input.result.concert.eventId : null)
  };
}
