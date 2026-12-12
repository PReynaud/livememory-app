import { describe, expect, it } from 'vitest';
import {
  decideAddConcertOutcome,
  type AddConcertWriteView
} from '../../shared/domain/add-concert-protocol';
import { CONCERT_RULE_MESSAGE } from '../../shared/domain/concerts';

const write = (
  overrides: Partial<AddConcertWriteView> = {}
): AddConcertWriteView => ({
  outcome: 'created',
  error: null,
  concert: { eventId: 'event-1' },
  ...overrides
});

describe('decideAddConcertOutcome', () => {
  it('asks before any other step when the write needs a choice', () => {
    const result = write({
      outcome: 'needs_choice',
      error: 'This artist and date already exist. Attach to the existing concert or create another.',
      concert: { eventId: 'event-9' }
    });

    expect(decideAddConcertOutcome({
      result,
      mode: 'edit',
      intendedEventId: 'event-1',
      draftingNewEvent: false,
      movedToEventId: null
    })).toEqual({ kind: 'needs_choice' });

    expect(decideAddConcertOutcome({
      result,
      mode: 'create',
      intendedEventId: 'event-1',
      draftingNewEvent: false,
      createdEventId: null
    })).toEqual({ kind: 'needs_choice' });
  });

  it('uses the write error for an impossible Place, and the rule message when the write has none', () => {
    const base = {
      intendedEventId: 'event-1',
      draftingNewEvent: false,
      movedToEventId: null
    };

    expect(decideAddConcertOutcome({
      ...base,
      mode: 'edit',
      result: write({ outcome: 'impossible_place', error: 'Already in Lyon.', concert: null })
    })).toEqual({ kind: 'impossible_place', message: 'Already in Lyon.' });

    expect(decideAddConcertOutcome({
      ...base,
      mode: 'edit',
      result: write({ outcome: 'impossible_place', error: null, concert: null })
    })).toEqual({
      kind: 'impossible_place',
      message: CONCERT_RULE_MESSAGE.impossiblePlace
    });
  });

  it('opens an attach on the intended Event without an other-Event notice', () => {
    expect(decideAddConcertOutcome({
      result: write({ outcome: 'attached', concert: { eventId: 'event-1' } }),
      mode: 'edit',
      intendedEventId: 'event-1',
      draftingNewEvent: false,
      movedToEventId: 'event-2'
    })).toEqual({ kind: 'attached', eventId: 'event-1', notice: null });
  });

  it('opens an attach on another Event, including when the draft was a new Event', () => {
    expect(decideAddConcertOutcome({
      result: write({ outcome: 'attached', concert: { eventId: 'event-9' } }),
      mode: 'create',
      intendedEventId: 'event-1',
      draftingNewEvent: false,
      createdEventId: null
    })).toEqual({
      kind: 'attached',
      eventId: 'event-9',
      notice: CONCERT_RULE_MESSAGE.otherEvent
    });

    expect(decideAddConcertOutcome({
      result: write({ outcome: 'attached', concert: { eventId: 'event-9' } }),
      mode: 'create',
      intendedEventId: 'new:single_night',
      draftingNewEvent: true,
      createdEventId: null
    })).toEqual({
      kind: 'attached',
      eventId: 'event-9',
      notice: CONCERT_RULE_MESSAGE.otherEvent
    });
  });

  it('shows an edit error even when a Concert came back, and does not finish the save', () => {
    expect(decideAddConcertOutcome({
      result: write({ outcome: 'created', error: 'Could not refresh.', concert: { eventId: 'event-1' } }),
      mode: 'edit',
      intendedEventId: 'event-1',
      draftingNewEvent: false,
      movedToEventId: 'event-2'
    })).toEqual({ kind: 'error', message: 'Could not refresh.' });
  });

  it('finishes an edit on the moved Event, and stays put when the Concert did not move', () => {
    expect(decideAddConcertOutcome({
      result: write({ outcome: 'created' }),
      mode: 'edit',
      intendedEventId: 'event-2',
      draftingNewEvent: false,
      movedToEventId: 'event-2'
    })).toEqual({
      kind: 'saved',
      notice: 'Concert saved.',
      navigateToEventId: 'event-2'
    });

    expect(decideAddConcertOutcome({
      result: write({ outcome: null, concert: null }),
      mode: 'edit',
      intendedEventId: 'event-1',
      draftingNewEvent: false,
      movedToEventId: null
    })).toEqual({
      kind: 'saved',
      notice: 'Concert saved.',
      navigateToEventId: null
    });
  });

  it('stops a create when the error has no Concert', () => {
    expect(decideAddConcertOutcome({
      result: write({ outcome: null, error: 'Artist is required.', concert: null }),
      mode: 'create',
      intendedEventId: 'event-1',
      draftingNewEvent: false,
      createdEventId: null
    })).toEqual({ kind: 'error', message: 'Artist is required.' });
  });

  it('keeps going when a create error still returned a Concert, and records a new Event once', () => {
    const first = decideAddConcertOutcome({
      result: write({
        outcome: 'created',
        error: 'Could not refresh.',
        concert: { eventId: 'event-new' }
      }),
      mode: 'create',
      intendedEventId: 'new:festival',
      draftingNewEvent: true,
      createdEventId: null
    });

    expect(first).toEqual({ kind: 'continue', createdEventId: 'event-new' });

    expect(decideAddConcertOutcome({
      result: write({ outcome: 'created', concert: { eventId: 'event-other' } }),
      mode: 'create',
      intendedEventId: 'new:festival',
      draftingNewEvent: true,
      createdEventId: 'event-new'
    })).toEqual({ kind: 'continue', createdEventId: 'event-new' });
  });

  it('does not record an Event id when the draft targeted an existing Event', () => {
    expect(decideAddConcertOutcome({
      result: write({ outcome: 'created', concert: { eventId: 'event-1' } }),
      mode: 'create',
      intendedEventId: 'event-1',
      draftingNewEvent: false,
      createdEventId: null
    })).toEqual({ kind: 'continue', createdEventId: null });
  });

  it('treats an attach with no Concert as a normal create result', () => {
    expect(decideAddConcertOutcome({
      result: write({ outcome: 'attached', error: 'Missing row.', concert: null }),
      mode: 'create',
      intendedEventId: 'event-1',
      draftingNewEvent: false,
      createdEventId: null
    })).toEqual({ kind: 'error', message: 'Missing row.' });

    expect(decideAddConcertOutcome({
      result: write({ outcome: 'attached', concert: null }),
      mode: 'create',
      intendedEventId: 'event-1',
      draftingNewEvent: true,
      createdEventId: 'event-kept'
    })).toEqual({ kind: 'continue', createdEventId: 'event-kept' });
  });
});
