import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { useSupabaseClient, useToast } from '#imports';
import { eventIdsMissingBills } from '@/utils/concert-list-filters';
import { getErrorMessage } from '@/utils/error-message';
import { notifyOfflineWrite } from '@/utils/online-write';
import type { Database } from '@/types/database.types';
import {
  createEvent,
  deleteEvent,
  getOwnedEvent,
  listEventStages,
  listOwnedEvents,
  listOwnedStages,
  selectFeaturedEvents,
  splitEventsForConcerts,
  updateEvent,
  type CreateEventInput,
  type EventKind,
  type EventRecord,
  type EventStageRecord,
  type EventsClient,
  type UpdateEventInput
} from '#shared/domain/events';
import {
  concertMoveWouldLoseJoiners as lookupConcertMoveWouldLoseJoiners,
  eventHasJoiners as lookupEventHasJoiners,
  joinEvent,
  leaveEvent
} from '#shared/domain/membership';
import {
  concertRefsForLastNight,
  concertRefsForSouvenirs,
  selectLastNightEvent,
  souvenirStats,
  type ConcertDateTimeRef
} from '#shared/domain/home';
import {
  createConcert,
  deleteConcert,
  EVENTS_LIST_WINDOW,
  nextEventsListWindowEnd,
  listConcertsForEvent,
  listConcertsForEventIds,
  listConcertEventIds,
  listOwnedConcerts,
  listSouvenirConcerts,
  type SouvenirConcertRow,
  moveConcert,
  updateConcert,
  type ConcertCreateOutcome,
  type ConcertRecord,
  type ConcertsClient,
  type CreateConcertInput,
  type MoveConcertInput,
  type UpdateConcertInput
} from '#shared/domain/concerts';
import {
  attendThisNight as markNightAttendance,
  clearAttendance,
  isConcertPast,
  isConcertSeen,
  listMyAttendance,
  setAttendance,
  type AttendanceClient,
  type AttendanceStatus
} from '#shared/domain/attendance';
import {
  applyCycleAttendance,
  applyToggleSeen,
  decideCycleAttendance,
  decideCycleEventGoing,
  decideToggleSeen,
  eventGoingStatusForConcerts,
  mergeAttendanceBoard,
  omitAttendance,
  replaceAttendanceBoard
} from '#shared/domain/attendance-board';
import {
  currentConcertsForEvent,
  omitAttendanceForConcert,
  omitConcert,
  upsertConcert
} from '@/utils/concert-mutation-state';

export type { ConcertCreateOutcome, ConcertRecord, CreateConcertInput, CreateEventInput, EventKind, EventRecord, EventStageRecord, MoveConcertInput, UpdateConcertInput, UpdateEventInput };
export type { AttendanceStatus };

type ConcertMutationResult = {
  data: ConcertRecord | null;
  error: string | null;
  outcome: ConcertCreateOutcome | null;
  ruleId: string | null;
};

const mutationResult = (
  data: ConcertRecord | null,
  error: string | null,
  outcome: ConcertCreateOutcome | null = null,
  ruleId: string | null = null
): ConcertMutationResult => ({
  data,
  error,
  outcome,
  ruleId
});

export const useEventsStore = defineStore('events', () => {
  const supabase = useSupabaseClient<Database>();
  const toast = useToast();
  const eventsClient = () => supabase as unknown as EventsClient;
  const concertsClient = () => supabase as unknown as ConcertsClient;
  const attendanceClient = () => supabase as unknown as AttendanceClient;

  const events = ref<EventRecord[]>([]);
  const concerts = ref<ConcertRecord[]>([]);
  const currentEvent = ref<EventRecord | null>(null);
  const sessionUserId = ref<string | null>(null);
  const isOwner = ref(false);
  const currentConcerts = ref<ConcertRecord[]>([]);
  const currentStages = ref<EventStageRecord[]>([]);
  const stagesByEventId = ref<Record<string, EventStageRecord[]>>({});
  const attendanceByConcertId = ref<Record<string, AttendanceStatus>>({});
  const attendanceBusyByConcertId = ref<Record<string, true>>({});
  const attendThisNightBusy = ref(false);
  const attendanceError = ref<string | null>(null);
  const loading = ref(false);
  const loadingMore = ref(false);
  const error = ref<string | null>(null);
  const souvenirConcerts = ref<SouvenirConcertRow[]>([]);
  const souvenirLoading = ref(false);
  const souvenirError = ref<string | null>(null);
  const eventWindowEnd = ref(0);
  const allConcertsLoaded = ref(false);
  const concertEventIndex = ref<ConcertDateTimeRef[]>([]);
  const resolvedBillEventIds = ref<Record<string, true>>({});
  const billsInFlight = new Set<string>();

  const syncSessionUser = async () => {
    const { data } = await supabase.auth.getUser();
    sessionUserId.value = data.user?.id ?? null;
    return sessionUserId.value;
  };

  const syncOwner = async (event: EventRecord | null) => {
    const userId = await syncSessionUser();
    isOwner.value = Boolean(event && userId && userId === event.owner_id);
  };

  const mergeConcertsForEvents = (eventIds: string[], incoming: ConcertRecord[]) => {
    const fetched = new Set(eventIds);
    concerts.value = [
      ...concerts.value.filter(concert => !fetched.has(concert.event_id)),
      ...incoming
    ];
  };

  const loadConcertsForEventSlice = async (start: number, end: number) => {
    const slice = events.value.slice(start, end);
    const eventIds = slice.map(event => event.id);
    const listedConcerts = await listConcertsForEventIds(concertsClient(), eventIds);
    if (listedConcerts.error) {
      return listedConcerts.error.message;
    }

    mergeConcertsForEvents(eventIds, listedConcerts.data ?? []);
    return null;
  };

  const mergeAttendance = (rows: { concert_id: string; status: AttendanceStatus }[]) => {
    attendanceByConcertId.value = replaceAttendanceBoard(rows);
  };

  const loadAttendance = async () => {
    const listed = await listMyAttendance(attendanceClient());
    if (listed.error) {
      return listed.error.message;
    }

    mergeAttendance(listed.data ?? []);
    return null;
  };

  const attendanceStatus = (concertId: string): AttendanceStatus | null => {
    return attendanceByConcertId.value[concertId] ?? null;
  };

  const isAttendanceBusy = (concertId: string) => {
    return Boolean(attendanceBusyByConcertId.value[concertId]);
  };

  const isAttendThisNightBusy = () => attendThisNightBusy.value;

  const concertIsPast = (concert: Pick<ConcertRecord, 'date' | 'time'>, now?: Date) => {
    return isConcertPast(concert, now);
  };

  const eventGoingStatus = (eventId: string): AttendanceStatus | null => {
    return eventGoingStatusForConcerts(concertsForEvent(eventId), attendanceByConcertId.value);
  };

  const isEventGoingBusy = (eventId: string) => {
    if (attendThisNightBusy.value) {
      return true;
    }

    return concertsForEvent(eventId).some(row => isAttendanceBusy(row.id));
  };

  const concertsForEvent = (eventId: string) => {
    const listed = concerts.value.filter(concert => concert.event_id === eventId);
    if (listed.length || currentEvent.value?.id !== eventId) {
      return listed;
    }

    return currentConcerts.value;
  };

  const concertIdsForEvent = (eventId: string) => {
    return concertEventIndex.value
      .filter(row => row.event_id === eventId)
      .map(row => row.id);
  };

  const eventBillReady = (eventId: string) => {
    if (resolvedBillEventIds.value[eventId]) {
      return true;
    }

    const loadedIds = new Set(concerts.value.map(concert => concert.id));
    return eventIdsMissingBills([eventId], concertEventIndex.value, loadedIds).length === 0;
  };

  const stagesForEvent = (eventId: string) => {
    return stagesByEventId.value[eventId] ?? [];
  };

  const groupStages = (rows: EventStageRecord[]) => {
    const next: Record<string, EventStageRecord[]> = {};
    for (const stage of rows) {
      next[stage.event_id] = [...(next[stage.event_id] ?? []), stage];
    }
    stagesByEventId.value = next;
  };

  const featuredEvents = computed(() => selectFeaturedEvents(events.value));
  const visibleEvents = computed(() => events.value.slice(0, eventWindowEnd.value));
  const hasMoreEvents = computed(() => eventWindowEnd.value < events.value.length);

  const homeStats = computed(() => souvenirStats({
    events: events.value,
    concerts: concertRefsForSouvenirs(concertEventIndex.value, concerts.value),
    statuses: attendanceByConcertId.value
  }));

  const souvenirInputs = computed(() => souvenirConcerts.value.map(row => ({
    id: row.id,
    artist: row.artist,
    artists: row.artists,
    date: row.date,
    place: row.place,
    status: attendanceByConcertId.value[row.id] ?? null
  })));

  const lastNightEvent = computed(() => selectLastNightEvent(
    events.value,
    concertRefsForLastNight(concertEventIndex.value, concerts.value),
    attendanceByConcertId.value
  ));

  const ensureLastNightBillLoaded = async () => {
    const lastNight = lastNightEvent.value;
    if (!lastNight) {
      return null;
    }

    const union = concertRefsForLastNight(concertEventIndex.value, concerts.value);
    const unionForEvent = union.filter(concert => concert.event_id === lastNight.id);
    const loadedIds = new Set(
      concerts.value.filter(concert => concert.event_id === lastNight.id).map(concert => concert.id)
    );
    const billIncomplete = unionForEvent.some(concert => !loadedIds.has(concert.id));
    if (!billIncomplete) {
      return null;
    }

    const listedBill = await listConcertsForEventIds(concertsClient(), [lastNight.id]);
    if (listedBill.error) {
      return listedBill.error.message;
    }

    const incoming = listedBill.data ?? [];
    if (incoming.length === 0 && unionForEvent.length > 0) {
      return null;
    }

    mergeConcertsForEvents([lastNight.id], incoming);
    return null;
  };

  const fetchEvents = async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      loading.value = true;
    }
    error.value = null;

    try {
      await syncSessionUser();
      const result = await listOwnedEvents(eventsClient());

      if (result.error) {
        error.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      events.value = result.data ?? [];
      resolvedBillEventIds.value = {};

      const indexedConcerts = await listConcertEventIds(concertsClient());
      concertEventIndex.value = indexedConcerts.error ? [] : (indexedConcerts.data ?? []);

      const { upcoming } = splitEventsForConcerts(events.value);
      const nextWindowEnd = Math.min(
        events.value.length,
        Math.max(
          nextEventsListWindowEnd(events.value.length, eventWindowEnd.value),
          upcoming.length + EVENTS_LIST_WINDOW
        )
      );
      allConcertsLoaded.value = false;
      const listedConcertsError = await loadConcertsForEventSlice(0, nextWindowEnd);
      if (listedConcertsError) {
        error.value = listedConcertsError;
        return { data: events.value, error: listedConcertsError };
      }

      eventWindowEnd.value = nextWindowEnd;

      const listedStages = await listOwnedStages(eventsClient());
      if (listedStages.error) {
        error.value = listedStages.error.message;
        return { data: events.value, error: listedStages.error.message };
      }

      groupStages(listedStages.data ?? []);

      const listedAttendanceError = await loadAttendance();
      attendanceError.value = listedAttendanceError;
      if (listedAttendanceError) {
        error.value = listedAttendanceError;
        return { data: events.value, error: listedAttendanceError };
      }

      const lastNightBillError = await ensureLastNightBillLoaded();
      if (lastNightBillError) {
        error.value = lastNightBillError;
        return { data: events.value, error: lastNightBillError };
      }

      return { data: events.value, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to load events');
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      if (!options?.silent) {
        loading.value = false;
      }
    }
  };

  const loadSouvenirConcerts = async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      souvenirLoading.value = true;
    }
    souvenirError.value = null;

    try {
      const listed = await listSouvenirConcerts(concertsClient());
      if (listed.error) {
        souvenirError.value = listed.error.message;
        return { data: null, error: listed.error.message };
      }

      souvenirConcerts.value = listed.data ?? [];
      return { data: souvenirConcerts.value, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to load souvenirs');
      souvenirError.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      souvenirLoading.value = false;
    }
  };

  const loadMoreEvents = async () => {
    if (loadingMore.value || eventWindowEnd.value >= events.value.length) {
      return { data: events.value, error: null };
    }

    loadingMore.value = true;
    error.value = null;

    try {
      const nextEnd = Math.min(eventWindowEnd.value + EVENTS_LIST_WINDOW, events.value.length);
      if (!allConcertsLoaded.value) {
        const listedConcertsError = await loadConcertsForEventSlice(eventWindowEnd.value, nextEnd);
        if (listedConcertsError) {
          error.value = listedConcertsError;
          return { data: events.value, error: listedConcertsError };
        }
      }

      eventWindowEnd.value = nextEnd;
      return { data: events.value, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to load events');
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      loadingMore.value = false;
    }
  };

  const ensureConcertBillsLoaded = async (eventIds: string[]) => {
    const loadedIds = new Set(concerts.value.map(concert => concert.id));
    const missing = eventIdsMissingBills(eventIds, concertEventIndex.value, loadedIds)
      .filter(eventId => !resolvedBillEventIds.value[eventId] && !billsInFlight.has(eventId));
    if (missing.length === 0) {
      return { data: concerts.value, error: null };
    }

    for (const eventId of missing) {
      billsInFlight.add(eventId);
    }

    try {
      const listedConcerts = await listConcertsForEventIds(concertsClient(), missing);
      if (listedConcerts.error) {
        error.value = listedConcerts.error.message;
        return { data: null, error: listedConcerts.error.message };
      }

      mergeConcertsForEvents(missing, listedConcerts.data ?? []);
      resolvedBillEventIds.value = {
        ...resolvedBillEventIds.value,
        ...Object.fromEntries(missing.map(eventId => [eventId, true]))
      };
      return { data: concerts.value, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to load events');
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      for (const eventId of missing) {
        billsInFlight.delete(eventId);
      }
    }
  };

  const fetchEvent = async (id: string) => {
    loading.value = true;
    error.value = null;
    currentEvent.value = null;
    isOwner.value = false;
    currentConcerts.value = [];
    currentStages.value = [];

    try {
      let result = await getOwnedEvent(eventsClient(), id);

      if (result.error) {
        error.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      if (!result.data) {
        const joined = await joinEvent(eventsClient(), id);
        if (joined.error) {
          error.value = joined.error.message;
          return { data: null, error: joined.error.message };
        }

        if (joined.data) {
          result = await getOwnedEvent(eventsClient(), id);
          if (result.error) {
            error.value = result.error.message;
            return { data: null, error: result.error.message };
          }
        }
      }

      currentEvent.value = result.data;
      await syncOwner(result.data);

      if (result.data) {
        const listed = await listConcertsForEvent(concertsClient(), id);
        if (listed.error) {
          error.value = listed.error.message;
          return { data: result.data, error: listed.error.message };
        }

        currentConcerts.value = listed.data ?? [];

        const stages = await listEventStages(eventsClient(), id);
        if (stages.error) {
          error.value = stages.error.message;
          return { data: result.data, error: stages.error.message };
        }

        currentStages.value = stages.data ?? [];
        stagesByEventId.value = {
          ...stagesByEventId.value,
          [id]: currentStages.value
        };
      }

      const listedAttendanceError = await loadAttendance();
      attendanceError.value = listedAttendanceError;

      return { data: result.data, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to load event');
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      loading.value = false;
    }
  };

  const createOwnedEvent = async (input: CreateEventInput) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return { data: null, error: offline };
    }

    loading.value = true;
    error.value = null;

    try {
      const result = await createEvent(eventsClient(), input);

      if (result.error) {
        error.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      if (result.data) {
        const listed = await listOwnedEvents(eventsClient());
        if (!listed.error && listed.data) {
          events.value = listed.data;
          eventWindowEnd.value = nextEventsListWindowEnd(
            events.value.length,
            eventWindowEnd.value
          );
        }
      }

      return { data: result.data, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to create event');
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      loading.value = false;
    }
  };

  const updateOwnedEvent = async (input: UpdateEventInput) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return { data: null, error: offline, conflicts: null };
    }

    loading.value = true;
    error.value = null;

    try {
      const result = await updateEvent(eventsClient(), input);

      if (result.error) {
        error.value = result.error.message;
        return { data: null, error: result.error.message, conflicts: result.error.conflicts ?? null };
      }

      if (result.data) {
        const listed = await listOwnedEvents(eventsClient());
        if (!listed.error && listed.data) {
          events.value = listed.data;
        }

        currentEvent.value = result.data;
        await syncOwner(result.data);
        const stages = await listEventStages(eventsClient(), result.data.id);
        if (!stages.error) {
          currentStages.value = stages.data ?? [];
          stagesByEventId.value = {
            ...stagesByEventId.value,
            [result.data.id]: currentStages.value
          };
        }

        const listedConcerts = await listConcertsForEvent(concertsClient(), result.data.id);
        if (!listedConcerts.error) {
          currentConcerts.value = listedConcerts.data ?? [];
        }
      }

      return { data: result.data, error: null, conflicts: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to update event');
      error.value = errorMessage;
      return { data: null, error: errorMessage, conflicts: null };
    } finally {
      loading.value = false;
    }
  };

  const reloadOwnedConcertState = async () => {
    const listedEvents = await listOwnedEvents(eventsClient());
    if (listedEvents.error) {
      error.value = listedEvents.error.message;
      return listedEvents.error.message;
    }

    events.value = listedEvents.data ?? [];

    const listedConcerts = await listOwnedConcerts(concertsClient());
    if (listedConcerts.error) {
      error.value = listedConcerts.error.message;
      return listedConcerts.error.message;
    }

    concerts.value = listedConcerts.data ?? [];
    resolvedBillEventIds.value = {};
    concertEventIndex.value = concerts.value.map(row => ({
      id: row.id,
      event_id: row.event_id,
      date: row.date,
      time: (row.time ?? '').trim() || null
    }));
    allConcertsLoaded.value = true;
    eventWindowEnd.value = nextEventsListWindowEnd(
      events.value.length,
      eventWindowEnd.value
    );
    const listedCurrent = currentConcertsForEvent(concerts.value, currentEvent.value?.id);
    if (listedCurrent) {
      currentConcerts.value = listedCurrent;
    }

    const listedStages = await listOwnedStages(eventsClient());
    if (!listedStages.error) {
      groupStages(listedStages.data ?? []);
      if (currentEvent.value) {
        currentStages.value = stagesByEventId.value[currentEvent.value.id] ?? [];
      }
    }

    const listedAttendanceError = await loadAttendance();
    attendanceError.value = listedAttendanceError;
    if (listedAttendanceError) {
      error.value = listedAttendanceError;
      return listedAttendanceError;
    }

    return null;
  };

  const refreshConcertLists = async (resultData: ConcertRecord | null, outcome: ConcertCreateOutcome | null) => {
    const refreshError = await reloadOwnedConcertState();
    if (refreshError) {
      return mutationResult(resultData, refreshError, outcome, null);
    }

    return mutationResult(resultData, null, outcome, null);
  };

  const applyOwnedConcert = (concert: ConcertRecord) => {
    concerts.value = upsertConcert(concerts.value, concert);
    const listedCurrent = currentConcertsForEvent(concerts.value, currentEvent.value?.id);
    if (listedCurrent) {
      currentConcerts.value = listedCurrent;
    }
  };

  const dropOwnedConcert = (concertId: string) => {
    concerts.value = omitConcert(concerts.value, concertId);
    attendanceByConcertId.value = omitAttendanceForConcert(attendanceByConcertId.value, concertId);
    const listedCurrent = currentConcertsForEvent(concerts.value, currentEvent.value?.id);
    if (listedCurrent) {
      currentConcerts.value = listedCurrent;
    }
  };

  const createOwnedConcert = async (input: CreateConcertInput) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return mutationResult(null, offline);
    }

    loading.value = true;
    error.value = null;

    try {
      const result = await createConcert(concertsClient(), input);

      if (result.outcome === 'needs_choice' || result.outcome === 'impossible_place') {
        return mutationResult(
          result.data,
          result.error?.message ?? null,
          result.outcome,
          result.error?.ruleId ?? result.outcome
        );
      }

      if (result.error) {
        error.value = result.error.message;
        return mutationResult(null, result.error.message, result.outcome, result.error.ruleId);
      }

      return await refreshConcertLists(result.data, result.outcome);
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to create concert');
      error.value = errorMessage;
      return mutationResult(null, errorMessage);
    } finally {
      loading.value = false;
    }
  };

  const updateOwnedConcert = async (input: UpdateConcertInput) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return mutationResult(null, offline);
    }

    loading.value = true;
    error.value = null;

    try {
      const result = await updateConcert(concertsClient(), input);

      if (result.outcome === 'needs_choice' || result.outcome === 'impossible_place') {
        return mutationResult(
          result.data,
          result.error?.message ?? null,
          result.outcome,
          result.error?.ruleId ?? result.outcome
        );
      }

      if (result.error) {
        error.value = result.error.message;
        return mutationResult(null, result.error.message, result.outcome, result.error.ruleId);
      }

      if (result.data) {
        applyOwnedConcert(result.data);
      }

      await reloadOwnedConcertState();
      return mutationResult(result.data, null, result.outcome, null);
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to update concert');
      error.value = errorMessage;
      return mutationResult(null, errorMessage);
    } finally {
      loading.value = false;
    }
  };

  const moveOwnedConcert = async (input: MoveConcertInput) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return mutationResult(null, offline);
    }

    loading.value = true;
    error.value = null;

    try {
      const result = await moveConcert(concertsClient(), input);

      if (result.error) {
        error.value = result.error.message;
        return mutationResult(null, result.error.message, null, result.error.ruleId);
      }

      if (result.data) {
        applyOwnedConcert(result.data);
      }

      await reloadOwnedConcertState();
      return mutationResult(result.data, null, null, null);
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to move concert');
      error.value = errorMessage;
      return mutationResult(null, errorMessage);
    } finally {
      loading.value = false;
    }
  };

  const deleteOwnedConcert = async (concertId: string) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return { data: null, error: offline };
    }

    loading.value = true;
    error.value = null;

    try {
      const result = await deleteConcert(concertsClient(), concertId);

      if (result.error) {
        error.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      dropOwnedConcert(concertId);
      await reloadOwnedConcertState();
      return { data: result.data, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to delete concert');
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      loading.value = false;
    }
  };

  const deleteOwnedEvent = async (eventId: string) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return { data: null, error: offline };
    }

    loading.value = true;
    error.value = null;

    try {
      const result = await deleteEvent(eventsClient(), eventId);

      if (result.error) {
        error.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      if (currentEvent.value?.id === eventId) {
        currentEvent.value = null;
        isOwner.value = false;
        currentConcerts.value = [];
        currentStages.value = [];
      }

      await reloadOwnedConcertState();
      return { data: result.data, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to delete event');
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      loading.value = false;
    }
  };

  const leaveJoinedEvent = async (eventId: string) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return { data: null, error: offline };
    }

    loading.value = true;
    error.value = null;

    try {
      const result = await leaveEvent(eventsClient(), eventId);

      if (result.error) {
        error.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      if (currentEvent.value?.id === eventId) {
        currentEvent.value = null;
        isOwner.value = false;
        currentConcerts.value = [];
        currentStages.value = [];
      }

      await reloadOwnedConcertState();
      return { data: result.data, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to leave event');
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      loading.value = false;
    }
  };

  const eventHasJoiners = async (eventId: string) => {
    error.value = null;

    try {
      const result = await lookupEventHasJoiners(eventsClient(), eventId);
      if (result.error) {
        error.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      return { data: result.data, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to check this Event.');
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    }
  };

  const concertMoveWouldLoseJoiners = async (sourceEventId: string, targetEventId: string) => {
    error.value = null;

    try {
      const result = await lookupConcertMoveWouldLoseJoiners(
        eventsClient(),
        sourceEventId,
        targetEventId
      );
      if (result.error) {
        error.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      return { data: result.data, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to check this move.');
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    }
  };

  const cycleAttendance = async (concert: ConcertRecord) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return { data: null, error: offline };
    }

    const decision = decideCycleAttendance(
      concert,
      attendanceByConcertId.value,
      isAttendanceBusy(concert.id)
    );
    if (decision.kind === 'skip') {
      return { data: null, error: null };
    }

    attendanceBusyByConcertId.value = {
      ...attendanceBusyByConcertId.value,
      [concert.id]: true
    };
    attendanceError.value = null;

    try {
      const result = decision.write.kind === 'clear'
        ? await clearAttendance(attendanceClient(), concert.id)
        : await setAttendance(attendanceClient(), {
            concertId: concert.id,
            status: decision.write.status
          });

      if (result.error) {
        attendanceError.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      const writtenStatus = result.data && 'status' in result.data ? result.data.status : null;
      attendanceByConcertId.value = applyCycleAttendance(
        attendanceByConcertId.value,
        concert.id,
        decision.hadStatus,
        writtenStatus
      );

      const lastNightBillError = await ensureLastNightBillLoaded();
      if (lastNightBillError) {
        attendanceError.value = lastNightBillError;
        return { data: result.data, error: lastNightBillError };
      }

      return { data: result.data, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to update attendance');
      attendanceError.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      attendanceBusyByConcertId.value = Object.fromEntries(
        Object.entries(attendanceBusyByConcertId.value).filter(([concertId]) => concertId !== concert.id)
      ) as Record<string, true>;
    }
  };

  const concertSeen = (concert: Pick<ConcertRecord, 'id' | 'date' | 'time'>) => {
    return isConcertSeen(concertIsPast(concert), attendanceStatus(concert.id));
  };

  const toggleSeen = async (concert: ConcertRecord) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return { data: null, error: offline };
    }

    const decision = decideToggleSeen(
      concert,
      attendanceByConcertId.value,
      isAttendanceBusy(concert.id)
    );
    if (decision.kind === 'skip') {
      return { data: null, error: null };
    }

    const wasSeen = decision.wasSeen;
    attendanceBusyByConcertId.value = {
      ...attendanceBusyByConcertId.value,
      [concert.id]: true
    };
    attendanceError.value = null;

    try {
      const result = decision.write.kind === 'set'
        ? await setAttendance(attendanceClient(), {
            concertId: concert.id,
            status: 'missed'
          })
        : await clearAttendance(attendanceClient(), concert.id);

      if (result.error) {
        attendanceError.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      attendanceByConcertId.value = applyToggleSeen(
        attendanceByConcertId.value,
        concert.id,
        wasSeen
      );

      const lastNightBillError = await ensureLastNightBillLoaded();
      if (lastNightBillError) {
        attendanceError.value = lastNightBillError;
        return { data: null, error: lastNightBillError };
      }

      return { data: { seen: !wasSeen }, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to update attendance');
      attendanceError.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      attendanceBusyByConcertId.value = Object.fromEntries(
        Object.entries(attendanceBusyByConcertId.value).filter(([concertId]) => concertId !== concert.id)
      ) as Record<string, true>;
    }
  };

  const attendThisNight = async (eventId: string) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return { data: null, error: offline };
    }

    if (attendThisNightBusy.value) {
      return { data: null, error: null };
    }

    attendThisNightBusy.value = true;
    attendanceError.value = null;

    try {
      const result = await markNightAttendance(attendanceClient(), eventId);

      if (result.error) {
        attendanceError.value = result.error.message;
        return { data: null, error: result.error.message };
      }

      attendanceByConcertId.value = mergeAttendanceBoard(
        attendanceByConcertId.value,
        result.data ?? []
      );

      const lastNightBillError = await ensureLastNightBillLoaded();
      if (lastNightBillError) {
        attendanceError.value = lastNightBillError;
        return { data: result.data, error: lastNightBillError };
      }

      return { data: result.data, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to update attendance');
      attendanceError.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      attendThisNightBusy.value = false;
    }
  };

  const cycleEventGoing = async (eventId: string) => {
    const offline = notifyOfflineWrite(toast);
    if (offline) {
      return { data: null, error: offline };
    }

    const event = events.value.find(row => row.id === eventId) ?? currentEvent.value;
    const rows = concertsForEvent(eventId);
    const decision = decideCycleEventGoing({
      eventKind: event?.kind,
      concerts: rows,
      board: attendanceByConcertId.value,
      busy: isEventGoingBusy(eventId)
    });
    if (decision.kind === 'skip') {
      return { data: null, error: null };
    }

    if (decision.kind === 'attend') {
      return attendThisNight(eventId);
    }

    attendThisNightBusy.value = true;
    attendanceError.value = null;
    const busyIds = rows.map(row => row.id);
    attendanceBusyByConcertId.value = {
      ...attendanceBusyByConcertId.value,
      ...Object.fromEntries(busyIds.map(id => [id, true as const]))
    };

    try {
      let remaining = { ...attendanceByConcertId.value };
      for (const concert of rows) {
        if (!remaining[concert.id]) {
          continue;
        }

        const result = await clearAttendance(attendanceClient(), concert.id);
        if (result.error) {
          attendanceError.value = result.error.message;
          await loadAttendance();
          return { data: null, error: result.error.message };
        }

        remaining = omitAttendance(remaining, concert.id);
      }

      attendanceByConcertId.value = remaining;
      const lastNightBillError = await ensureLastNightBillLoaded();
      if (lastNightBillError) {
        attendanceError.value = lastNightBillError;
        return { data: null, error: lastNightBillError };
      }

      return { data: null, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to update attendance');
      attendanceError.value = errorMessage;
      await loadAttendance();
      return { data: null, error: errorMessage };
    } finally {
      attendThisNightBusy.value = false;
      attendanceBusyByConcertId.value = Object.fromEntries(
        Object.entries(attendanceBusyByConcertId.value).filter(([concertId]) => !busyIds.includes(concertId))
      ) as Record<string, true>;
    }
  };

  return {
    events,
    concerts,
    currentEvent,
    sessionUserId,
    isOwner,
    currentConcerts,
    currentStages,
    stagesByEventId,
    attendanceByConcertId,
    attendanceError,
    loading,
    error,
    souvenirInputs,
    souvenirLoading,
    souvenirError,
    concertsForEvent,
    concertIdsForEvent,
    eventBillReady,
    stagesForEvent,
    featuredEvents,
    visibleEvents,
    hasMoreEvents,
    homeStats,
    lastNightEvent,
    attendanceStatus,
    isAttendanceBusy,
    isAttendThisNightBusy,
    eventGoingStatus,
    isEventGoingBusy,
    concertIsPast,
    concertSeen,
    loadingMore,
    fetchEvents,
    loadSouvenirConcerts,
    loadMoreEvents,
    ensureConcertBillsLoaded,
    fetchEvent,
    createOwnedEvent,
    updateOwnedEvent,
    deleteOwnedEvent,
    leaveJoinedEvent,
    eventHasJoiners,
    concertMoveWouldLoseJoiners,
    createOwnedConcert,
    updateOwnedConcert,
    moveOwnedConcert,
    deleteOwnedConcert,
    cycleAttendance,
    toggleSeen,
    cycleEventGoing,
    attendThisNight
  };
});
