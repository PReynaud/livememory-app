import {
  CIVIL_DATE,
  DATE_OUTSIDE_EVENT,
  dateOutsideEventMessage,
  formatCivilDate,
  formatEventDateRange
} from './dates';
import {
  isConcertPast,
  listMyAttendance,
  setAttendance,
  type AttendanceClient
} from './attendance';
import {
  createEvent,
  EVENT_RULE,
  EVENT_RULE_MESSAGE,
  mapPlaceError,
  type CreateEventInput,
  type EventMemberRecord,
  type EventRecord,
  type EventStageRecord,
  type EventsClient
} from './events';
import { fail, ok, type DomainError, type DomainResult } from './result';
import {
  concludeUniqueRace,
  concertIdentityUnchanged,
  decideConcertIdentity,
  normalizeConcertClock,
  type ConcertIdentityConfirm,
  type ConcertIdentityDecision
} from './concert-identity';
import {
  concertArtistIdentityKey,
  concertArtistsOrFallback,
  joinArtistDisplayLabel,
  normalizeConcertArtists,
  CONCERT_ARTISTS_RULE_MESSAGE
} from './concert-artists';
import {
  inheritStageId,
  resolveConcertPlacement,
  stageNameCarriedOnMove
} from './concert-placement';

export { dateOutsideEventMessage, formatEventDateRange };
export {
  joinArtistDisplayLabel,
  normalizeConcertArtists,
  concertArtistIdentityKey,
  concertArtistsOrFallback,
  sameIdentityArtists,
  CONCERT_ARTISTS_RULE,
  CONCERT_ARTISTS_RULE_MESSAGE
} from './concert-artists';

export const CONCERT_RULE = {
  requiredArtist: 'required_artist',
  duplicateArtists: 'duplicate_artists',
  requiredDate: 'required_date',
  requiredEvent: 'required_event',
  requiredPlace: 'required_place',
  requiredStage: 'required_stage',
  requiredVenue: 'required_venue',
  stageNotOnEvent: 'stage_not_on_event',
  dateOutsideEvent: 'date_outside_event',
  placeConflict: 'place_conflict',
  impossiblePlace: 'impossible_place',
  needsChoice: 'needs_choice',
  ownership: 'ownership'
} as const;

export const CONCERT_RULE_MESSAGE = {
  requiredArtist: 'Artist is required.',
  duplicateArtists: CONCERT_ARTISTS_RULE_MESSAGE.duplicateArtists,
  requiredDate: 'Date is required.',
  requiredEvent: 'Event is required.',
  requiredPlace: 'City is required.',
  requiredStage: 'Stage or Scene is required.',
  requiredVenue: 'Venue is required.',
  stageNotOnEvent: 'Stage or Scene must be on this Event.',
  dateOutsideEvent: DATE_OUTSIDE_EVENT,
  placeConflict: 'This Place conflicts with the Event Place.',
  impossiblePlace: 'This concert already exists at a different Place.',
  needsChoice: 'This artist and date already exist. Attach to the existing concert or create another.',
  otherEvent: 'This concert already exists on another Event.',
  ownership: 'You do not own this concert.'
} as const;

export const CONCERT_IDENTITY = {
  created: 'created',
  attached: 'attached',
  needsChoice: 'needs_choice',
  impossiblePlace: 'impossible_place'
} as const;

export type ConcertCreateOutcome = (typeof CONCERT_IDENTITY)[keyof typeof CONCERT_IDENTITY];

export type { ConcertIdentityConfirm };

export type ConcertRecord = {
  id: string;
  event_id: string;
  owner_id: string;
  artist: string;
  artists?: string[];
  artist_identity_key?: string;
  date: string;
  time: string | null;
  place: string;
  notes?: string | null;
  stage_id?: string | null;
  stage_name?: string | null;
  venue_id?: string | null;
  created_at?: string | null;
};

export type ConcertArtistRecord = {
  concert_id: string;
  position: number;
  name: string;
};

/** Columns `authenticated` may SELECT on `concerts` after notes moved to `concert_notes`. */
export const CONCERT_VISIBLE_COLUMNS
  = 'id,event_id,owner_id,artist,artist_identity_key,date,time,place,stage_id,stage_name,venue_id,created_at' as const;

export type CreateConcertResult = DomainResult<ConcertRecord> & {
  outcome: ConcertCreateOutcome | null;
};

export type CreateConcertInput = {
  artist?: string;
  artists?: string[];
  date: string;
  time?: string | null;
  place?: string;
  stageId?: string | null;
  stageName?: string | null;
  eventId?: string;
  newEvent?: CreateEventInput;
  confirm?: ConcertIdentityConfirm;
};

export type UpdateConcertInput = {
  concertId: string;
  artist?: string;
  artists?: string[];
  date: string;
  time?: string | null;
  notes?: string | null;
  confirm?: ConcertIdentityConfirm;
  place?: string;
  stageId?: string | null;
  stageName?: string | null;
  eventId?: string;
};

export type MoveConcertInput = {
  concertId: string;
  targetEventId: string;
  place?: string;
  stageId?: string | null;
  stageName?: string | null;
};

type QueryError = {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
};

type QueryResult<T> = {
  data: T | null;
  error: QueryError | null;
};

type EqFilter<T> = {
  maybeSingle: () => Promise<QueryResult<T | null>>;
  order: (
    column: string,
    options?: { ascending?: boolean }
  ) => Promise<QueryResult<T[]>>;
  eq: (column: string, value: string) => EqFilter<T>;
};

type OrderedSelect<T> = PromiseLike<QueryResult<T[]>> & {
  order: (
    column: string,
    options?: { ascending?: boolean }
  ) => OrderedSelect<T>;
  range: (from: number, to: number) => Promise<QueryResult<T[]>>;
};

type TableApi<T> = {
  insert: (values: Record<string, unknown> | Record<string, unknown>[]) => {
    select: (columns?: string) => {
      single: () => Promise<QueryResult<T>>;
    };
  };
  select: (columns?: string) => {
    order: (
      column: string,
      options?: { ascending?: boolean }
    ) => OrderedSelect<T>;
    eq: (column: string, value: string) => EqFilter<T>;
    in: (
      column: string,
      values: readonly string[]
    ) => {
      order: (
        orderColumn: string,
        options?: { ascending?: boolean }
      ) => Promise<QueryResult<T[]>>;
    };
  };
  update: (values: Record<string, unknown>) => {
    eq: (column: string, value: string) => {
      select: (columns?: string) => {
        single: () => Promise<QueryResult<T>>;
      };
    };
  };
  delete: () => {
    eq: (column: string, value: string) => Promise<QueryResult<null>>;
  };
};

export type ConcertNoteRecord = {
  concert_id: string;
  notes: string | null;
};

export type ConcertsClient = {
  from: {
    (relation: 'events'): TableApi<EventRecord>;
    (relation: 'concerts'): TableApi<ConcertRecord>;
    (relation: 'concert_artists'): TableApi<ConcertArtistRecord>;
    (relation: 'event_stages'): TableApi<EventStageRecord>;
    (relation: 'concert_notes'): TableApi<ConcertNoteRecord>;
    (relation: 'event_members'): TableApi<EventMemberRecord>;
  };
};

const trim = (value: string | undefined | null) => (value ?? '').trim();

export const transparentSingleNightName = (
  date: string,
  place: string,
  stage?: string | null
): string => {
  const venue = trim(stage);
  if (venue) {
    return `Concerts on ${formatCivilDate(date)} at ${venue}, ${place}`;
  }

  return `Concerts on ${formatCivilDate(date)} at ${place}`;
};

const compareConcerts = (left: ConcertRecord, right: ConcertRecord) => {
  const byDate = left.date.localeCompare(right.date);
  if (byDate !== 0) {
    return byDate;
  }

  const byTime = (left.time ?? '99:99').localeCompare(right.time ?? '99:99');
  if (byTime !== 0) {
    return byTime;
  }

  return left.artist.localeCompare(right.artist);
};

const sortConcerts = (concerts: ConcertRecord[]) => {
  return [...concerts].sort(compareConcerts);
};

const persistFailed = (error: QueryError): DomainError => ({
  ruleId: 'persist_failed',
  message: error.message
});

/** Stay under local PostgREST max_rows (1000). Hosted max_rows is unverified. */
const HYDRATE_PAGE_SIZE = 200;

const selectAllVisibleRows = async <T>(
  query: OrderedSelect<T>
): Promise<DomainResult<T[]>> => {
  const rows: T[] = [];

  for (let from = 0; ; from += HYDRATE_PAGE_SIZE) {
    const { data, error } = await query.range(from, from + HYDRATE_PAGE_SIZE - 1);
    if (error) {
      return {
        data: null,
        error: persistFailed(error)
      };
    }

    const page = data ?? [];
    rows.push(...page);
    if (page.length < HYDRATE_PAGE_SIZE) {
      return ok(rows);
    }
  }
};

const refuseJoinerBillWrite = async (
  client: ConcertsClient,
  eventId: string
): Promise<DomainError | null> => {
  const id = trim(eventId);
  if (!id) {
    return { ruleId: EVENT_RULE.ownership, message: EVENT_RULE_MESSAGE.ownership };
  }

  const { data, error } = await client
    .from('event_members')
    .select('*')
    .eq('event_id', id)
    .maybeSingle();

  if (error) {
    return persistFailed(error);
  }

  if (data) {
    return { ruleId: EVENT_RULE.ownership, message: EVENT_RULE_MESSAGE.ownership };
  }

  return null;
};

const attachOwnerNotes = async (
  client: ConcertsClient,
  concerts: ConcertRecord[]
): Promise<DomainResult<ConcertRecord[]>> => {
  if (concerts.length === 0) {
    return ok([]);
  }

  const listed = await selectAllVisibleRows(
    client
      .from('concert_notes')
      .select('concert_id, notes')
      .order('concert_id', { ascending: true })
  );

  if (listed.error || !listed.data) {
    return {
      data: null,
      error: listed.error
    };
  }

  const data = listed.data;

  const notesById = new Map(
    (data ?? []).map(row => [row.concert_id, row.notes ?? null] as const)
  );

  return ok(
    concerts.map(concert => ({
      ...concert,
      notes: notesById.get(concert.id) ?? null
    }))
  );
};

const attachConcertArtists = async (
  client: ConcertsClient,
  concerts: ConcertRecord[]
): Promise<DomainResult<ConcertRecord[]>> => {
  if (concerts.length === 0) {
    return ok([]);
  }

  const listed = await selectAllVisibleRows(
    client
      .from('concert_artists')
      .select('concert_id, position, name')
      .order('concert_id', { ascending: true })
      .order('position', { ascending: true })
  );

  if (listed.error || !listed.data) {
    return {
      data: null,
      error: listed.error
    };
  }

  const data = listed.data;

  const sorted = [...(data ?? [])].sort((left, right) => {
    const byConcert = left.concert_id.localeCompare(right.concert_id);
    if (byConcert !== 0) {
      return byConcert;
    }

    return left.position - right.position;
  });

  const namesByConcert = new Map<string, string[]>();
  for (const row of sorted) {
    const list = namesByConcert.get(row.concert_id) ?? [];
    list.push(row.name);
    namesByConcert.set(row.concert_id, list);
  }

  return ok(
    concerts.map((concert) => {
      const artists = namesByConcert.get(concert.id);
      if (artists && artists.length > 0) {
        return { ...concert, artists };
      }

      const fallback = trim(concert.artist);
      return {
        ...concert,
        artists: fallback ? [fallback] : []
      };
    })
  );
};

const hydrateConcerts = async (
  client: ConcertsClient,
  concerts: ConcertRecord[],
  options?: { notes?: boolean }
): Promise<DomainResult<ConcertRecord[]>> => {
  const withArtists = await attachConcertArtists(client, concerts);
  if (withArtists.error || !withArtists.data) {
    return withArtists;
  }

  if (options?.notes === false) {
    return withArtists;
  }

  return attachOwnerNotes(client, withArtists.data);
};

const loadConcertArtistRows = async (
  client: ConcertsClient,
  concertId: string
): Promise<DomainResult<ConcertArtistRecord[]>> => {
  const { data, error } = await client
    .from('concert_artists')
    .select('concert_id, position, name')
    .eq('concert_id', concertId)
    .order('position', { ascending: true });

  if (error) {
    return { data: null, error: persistFailed(error) };
  }

  return ok(data ?? []);
};

const insertConcertArtistRows = async (
  client: ConcertsClient,
  concertId: string,
  artists: readonly string[]
): Promise<DomainResult<null>> => {
  for (const [index, name] of artists.entries()) {
    const { error } = await client
      .from('concert_artists')
      .insert({
        concert_id: concertId,
        position: index + 1,
        name
      })
      .select('concert_id, position, name')
      .single();

    if (error) {
      return { data: null, error: persistFailed(error) };
    }
  }

  return ok(null);
};

const restoreConcertArtistRows = async (
  client: ConcertsClient,
  previous: readonly ConcertArtistRecord[]
): Promise<void> => {
  for (const row of previous) {
    await client
      .from('concert_artists')
      .insert({
        concert_id: row.concert_id,
        position: row.position,
        name: row.name
      })
      .select('concert_id, position, name')
      .single();
  }
};

/** Replace junction rows; restore previous rows if the write fails after delete. */
const replaceConcertArtists = async (
  client: ConcertsClient,
  concertId: string,
  artists: readonly string[]
): Promise<DomainResult<null>> => {
  const previous = await loadConcertArtistRows(client, concertId);
  if (previous.error || !previous.data) {
    return previous.error
      ? { data: null, error: previous.error }
      : { data: null, error: persistFailed({ message: 'Failed to load concert artists' }) };
  }

  const deleted = await client.from('concert_artists').delete().eq('concert_id', concertId);
  if (deleted.error) {
    return { data: null, error: persistFailed(deleted.error) };
  }

  const inserted = await insertConcertArtistRows(client, concertId, artists);
  if (inserted.error) {
    await restoreConcertArtistRows(client, previous.data);
    return inserted;
  }

  return ok(null);
};

const restoreConcertArtistCache = async (
  client: ConcertsClient,
  concertId: string,
  previous: Pick<ConcertRecord, 'artist' | 'artist_identity_key'>
): Promise<DomainResult<null>> => {
  const { error } = await client
    .from('concerts')
    .update({
      artist: previous.artist,
      artist_identity_key: previous.artist_identity_key
    })
    .eq('id', concertId)
    .select(CONCERT_VISIBLE_COLUMNS)
    .single();

  if (error) {
    return { data: null, error: persistFailed(error) };
  }

  return ok(null);
};

const sameArtistSpellings = (left: readonly string[], right: readonly string[]) => {
  return left.length === right.length && left.every((name, index) => name === right[index]);
};

const withArtistsOnRecord = (
  concert: ConcertRecord,
  artists: readonly string[]
): ConcertRecord => ({
  ...concert,
  artists: [...artists],
  artist: joinArtistDisplayLabel(artists),
  artist_identity_key: concertArtistIdentityKey(artists)
});

const eventRangeFromCreateInput = (
  input: CreateEventInput
): Pick<EventRecord, 'start_date' | 'end_date'> | null => {
  const startDate = trim(input.startDate);
  if (!startDate || !CIVIL_DATE.test(startDate)) {
    return null;
  }

  if (input.kind === 'single_night') {
    return { start_date: startDate, end_date: startDate };
  }

  if (input.kind !== 'festival') {
    return null;
  }

  const endDate = trim(input.endDate);
  if (!endDate || !CIVIL_DATE.test(endDate)) {
    return null;
  }

  return { start_date: startDate, end_date: endDate };
};

const isDateInsideEvent = (
  date: string,
  event: Pick<EventRecord, 'start_date' | 'end_date'>
) => {
  return date >= event.start_date && date <= event.end_date;
};

const listStagesForEvent = async (
  client: ConcertsClient,
  eventId: string
): Promise<DomainResult<EventStageRecord[]>> => {
  const { data, error } = await client
    .from('event_stages')
    .select('*')
    .eq('event_id', eventId)
    .order('name', { ascending: true });

  if (error) {
    return {
      data: null,
      error: persistFailed(error)
    };
  }

  return ok(data ?? []);
};

const resolvePlaceAndStage = (
  event: EventRecord,
  stages: EventStageRecord[],
  input: { place?: string; stageId?: string | null; stageName?: string | null }
): DomainResult<{ place: string; stageId: string | null; stageName: string | null }> => {
  const decision = resolveConcertPlacement(event, stages, input);
  if (decision.kind === 'placed') {
    return ok({
      place: decision.place,
      stageId: decision.stageId,
      stageName: decision.stageName
    });
  }

  switch (decision.kind) {
    case 'place_conflict':
      return fail(CONCERT_RULE.placeConflict, CONCERT_RULE_MESSAGE.placeConflict);
    case 'required_venue':
      return fail(CONCERT_RULE.requiredVenue, CONCERT_RULE_MESSAGE.requiredVenue);
    case 'stage_not_on_event':
      return fail(CONCERT_RULE.stageNotOnEvent, CONCERT_RULE_MESSAGE.stageNotOnEvent);
  }
};

const ensureEventStage = async (
  client: ConcertsClient,
  eventId: string,
  stages: EventStageRecord[],
  stageId: string | null,
  stageName: string | null
): Promise<DomainResult<{ stageId: string | null; stageName: string | null }>> => {
  if (stageId) {
    const named = stages.find(stage => stage.id === stageId);
    if (!named) {
      return fail(CONCERT_RULE.stageNotOnEvent, CONCERT_RULE_MESSAGE.stageNotOnEvent);
    }

    return ok({ stageId, stageName: named.name });
  }

  const name = trim(stageName);
  if (!name) {
    return ok({ stageId: null, stageName: null });
  }

  const existing = stages.find(
    stage => trim(stage.name).toLowerCase() === name.toLowerCase()
  );
  if (existing) {
    return ok({ stageId: existing.id, stageName: existing.name });
  }

  const { data, error } = await client
    .from('event_stages')
    .insert({ event_id: eventId, name })
    .select('*')
    .single();

  if (error || !data) {
    const failure = error ?? { message: 'Failed to save Stage or Scene' };
    return {
      data: null,
      error: mapPlaceError(failure) ?? persistFailed(failure)
    };
  }

  return ok({ stageId: data.id, stageName: data.name });
};

const mapConcertKernelError = (error: QueryError): DomainError => {
  const text = constraintText(error);
  if (/this date is outside the event/i.test(text)) {
    return { ruleId: CONCERT_RULE.dateOutsideEvent, message: text };
  }
  if (/this place conflicts with the event place/i.test(text)) {
    return { ruleId: CONCERT_RULE.placeConflict, message: CONCERT_RULE_MESSAGE.placeConflict };
  }
  if (/stage or scene is required/i.test(text)) {
    return { ruleId: CONCERT_RULE.requiredStage, message: CONCERT_RULE_MESSAGE.requiredStage };
  }
  if (/stage or scene must be on this event/i.test(text)) {
    return { ruleId: CONCERT_RULE.stageNotOnEvent, message: CONCERT_RULE_MESSAGE.stageNotOnEvent };
  }
  if (/you do not own this event/i.test(text)) {
    return { ruleId: EVENT_RULE.ownership, message: EVENT_RULE_MESSAGE.ownership };
  }

  return mapPlaceError(error) ?? persistFailed(error);
};

const resolveEvent = async (
  client: ConcertsClient,
  input: CreateConcertInput
): Promise<DomainResult<EventRecord>> => {
  const eventId = trim(input.eventId);
  if (!eventId) {
    return fail(CONCERT_RULE.requiredEvent, CONCERT_RULE_MESSAGE.requiredEvent);
  }

  const { data, error } = await client.from('events').select('*').eq('id', eventId).maybeSingle();

  if (error) {
    return {
      data: null,
      error: persistFailed(error)
    };
  }

  if (!data) {
    return fail(CONCERT_RULE.requiredEvent, CONCERT_RULE_MESSAGE.requiredEvent);
  }

  return ok(data);
};

const failCreate = (
  ruleId: string,
  message: string,
  outcome: ConcertCreateOutcome | null = null
): CreateConcertResult => ({
  data: null,
  error: { ruleId, message },
  outcome
});

const okCreate = (
  data: ConcertRecord,
  outcome: ConcertCreateOutcome
): CreateConcertResult => ({
  data,
  error: null,
  outcome
});

const constraintText = (error: QueryError): string => {
  return [error.code, error.message, error.details, error.hint].filter(Boolean).join(' ');
};

const isUniqueViolation = (error: QueryError): boolean => {
  return error.code === '23505' || /duplicate key|unique constraint/i.test(constraintText(error));
};

const draftStageLabel = (
  input: { stageId?: string | null; stageName?: string | null },
  stages: EventStageRecord[]
): string | null => {
  const named = trim(input.stageName);
  if (named) {
    return named;
  }

  const stageId = trim(input.stageId);
  if (!stageId) {
    return null;
  }

  return stages.find(stage => stage.id === stageId)?.name ?? null;
};

const createResultFromIdentity = (
  decision: ConcertIdentityDecision<ConcertRecord>
): CreateConcertResult | null => {
  if (decision.kind === 'attached') {
    return okCreate(decision.concert, CONCERT_IDENTITY.attached);
  }

  if (decision.kind === 'impossible_place') {
    return failCreate(
      CONCERT_RULE.impossiblePlace,
      CONCERT_RULE_MESSAGE.impossiblePlace,
      CONCERT_IDENTITY.impossiblePlace
    );
  }

  if (decision.kind === 'needs_choice') {
    return {
      data: decision.concert,
      error: null,
      outcome: CONCERT_IDENTITY.needsChoice
    };
  }

  return null;
};

const listIdentityCandidates = async (
  client: ConcertsClient,
  artists: readonly string[],
  date: string,
  ownerId?: string | null
): Promise<DomainResult<ConcertRecord[]>> => {
  const identityKey = concertArtistIdentityKey(artists);
  const byDate = client.from('concerts').select(CONCERT_VISIBLE_COLUMNS).eq('date', date);
  const scoped = ownerId ? byDate.eq('owner_id', ownerId) : byDate;
  const { data, error } = await scoped.order('date', { ascending: true });

  if (error) {
    return {
      data: null,
      error: persistFailed(error)
    };
  }

  const matched = (data ?? []).filter((concert) => {
    if (concert.artist_identity_key) {
      return concert.artist_identity_key === identityKey;
    }

    return concertArtistIdentityKey(concertArtistsOrFallback(concert)) === identityKey;
  });

  return hydrateConcerts(client, matched, { notes: false });
};

const writeAttachTime = async (
  client: ConcertsClient,
  existing: ConcertRecord,
  draftTime: string | null,
  targetPlace: string
): Promise<CreateConcertResult> => {
  if (!draftTime || normalizeConcertClock(existing.time) !== null) {
    return okCreate(existing, CONCERT_IDENTITY.attached);
  }

  const { data, error } = await client
    .from('concerts')
    .update({ time: draftTime })
    .eq('id', existing.id)
    .select(CONCERT_VISIBLE_COLUMNS)
    .single();

  if (error && isUniqueViolation(error)) {
    const retry = await listIdentityCandidates(
      client,
      concertArtistsOrFallback(existing),
      existing.date,
      existing.owner_id
    );
    if (retry.error) {
      return {
        data: null,
        error: retry.error,
        outcome: null
      };
    }

    return createResultFromIdentity(concludeUniqueRace({
      candidates: retry.data ?? [],
      draftTime,
      draftStageName: existing.stage_name ?? null,
      targetPlace
    })) ?? failCreate(
      CONCERT_RULE.impossiblePlace,
      CONCERT_RULE_MESSAGE.impossiblePlace,
      CONCERT_IDENTITY.impossiblePlace
    );
  }

  if (error || !data) {
    return failCreate('persist_failed', error?.message ?? 'Failed to update concert time');
  }

  return okCreate(data, CONCERT_IDENTITY.attached);
};

const rollbackNewEvent = async (client: ConcertsClient, eventId: string | null) => {
  if (!eventId) {
    return;
  }

  await client.from('events').delete().eq('id', eventId);
};

const rollbackNewConcert = async (client: ConcertsClient, concertId: string | null) => {
  if (!concertId) {
    return;
  }

  await client.from('concerts').delete().eq('id', concertId);
};

const resolveTarget = async (
  client: ConcertsClient,
  input: CreateConcertInput
): Promise<DomainResult<{ event: EventRecord | null; place: string }>> => {
  if (input.newEvent) {
    return ok({
      event: null,
      place: trim(input.newEvent.place)
    });
  }

  const eventResult = await resolveEvent(client, input);
  if (eventResult.error || !eventResult.data) {
    return {
      data: null,
      error: eventResult.error
    };
  }

  return ok({
    event: eventResult.data,
    place: eventResult.data.place
  });
};

const applyOwnerAttendanceDefault = async (
  client: ConcertsClient,
  concert: ConcertRecord
): Promise<CreateConcertResult | null> => {
  const result = await setAttendance(client as unknown as AttendanceClient, {
    concertId: concert.id,
    status: isConcertPast(concert) ? 'attended' : 'going'
  });

  if (result.error) {
    return failCreate(result.error.ruleId, result.error.message);
  }

  return null;
};

const inheritNightGoingIfSiblingAttending = async (
  client: ConcertsClient,
  event: EventRecord,
  concert: ConcertRecord
): Promise<CreateConcertResult | null> => {
  if (event.kind !== 'single_night') {
    return null;
  }

  const siblingsResult = await client
    .from('concerts')
    .select(CONCERT_VISIBLE_COLUMNS)
    .eq('event_id', event.id)
    .order('date', { ascending: true });

  if (siblingsResult.error) {
    return failCreate('list_failed', siblingsResult.error.message);
  }

  const siblingIds = (siblingsResult.data ?? [])
    .map(row => row.id)
    .filter(id => id !== concert.id);
  if (!siblingIds.length) {
    return null;
  }

  const listed = await listMyAttendance(client as unknown as AttendanceClient);
  if (listed.error) {
    return failCreate(listed.error.ruleId, listed.error.message);
  }

  const siblingHasAttendance = (listed.data ?? []).some((row) => {
    return siblingIds.includes(row.concert_id)
      && (row.status === 'going' || row.status === 'attended');
  });
  if (!siblingHasAttendance) {
    return null;
  }

  return applyOwnerAttendanceDefault(client, concert);
};

export const createConcert = async (
  client: ConcertsClient,
  input: CreateConcertInput
): Promise<CreateConcertResult> => {
  const artistsResult = normalizeConcertArtists(input);
  if (artistsResult.error || !artistsResult.data) {
    return failCreate(
      artistsResult.error?.ruleId ?? CONCERT_RULE.requiredArtist,
      artistsResult.error?.message ?? CONCERT_RULE_MESSAGE.requiredArtist
    );
  }

  const artists = artistsResult.data;
  const artist = joinArtistDisplayLabel(artists);
  const artistIdentityKey = concertArtistIdentityKey(artists);

  const festival = input.newEvent;
  if (festival?.kind === 'festival') {
    const startDate = trim(festival.startDate);
    const endDate = trim(festival.endDate);
    if (
      startDate
      && CIVIL_DATE.test(startDate)
      && endDate
      && CIVIL_DATE.test(endDate)
      && endDate < startDate
    ) {
      return failCreate(EVENT_RULE.dateOrder, EVENT_RULE_MESSAGE.dateOrder);
    }
  }

  const date = trim(input.date);
  if (!date || !CIVIL_DATE.test(date)) {
    return failCreate(CONCERT_RULE.requiredDate, CONCERT_RULE_MESSAGE.requiredDate);
  }

  const isTransparent = !trim(input.eventId) && !input.newEvent;
  let request = input;

  if (isTransparent) {
    const place = trim(input.place);
    if (!place) {
      return failCreate(CONCERT_RULE.requiredPlace, CONCERT_RULE_MESSAGE.requiredPlace);
    }

    request = {
      ...input,
      newEvent: {
        kind: 'single_night',
        name: transparentSingleNightName(date, place, input.stageName),
        startDate: date,
        place
      }
    };
  }

  if (request.newEvent?.kind === 'single_night') {
    const venue = trim(request.newEvent.venue) || trim(request.stageName);
    if (!venue) {
      return failCreate(CONCERT_RULE.requiredVenue, CONCERT_RULE_MESSAGE.requiredVenue);
    }

    request = {
      ...request,
      stageName: venue,
      newEvent: { ...request.newEvent, venue }
    };
  }

  if (request.newEvent) {
    const plannedRange = eventRangeFromCreateInput(request.newEvent);
    if (plannedRange && !isDateInsideEvent(date, plannedRange)) {
      return failCreate(
        CONCERT_RULE.dateOutsideEvent,
        dateOutsideEventMessage(plannedRange)
      );
    }
  }

  if (
    request.newEvent?.kind === 'single_night'
    && !trim(request.newEvent.name)
  ) {
    request = {
      ...request,
      newEvent: {
        ...request.newEvent,
        name: transparentSingleNightName(
          request.newEvent.startDate,
          request.newEvent.place,
          request.stageName
        )
      }
    };
  }

  const draftTime = normalizeConcertClock(request.time);
  const target = await resolveTarget(client, request);
  if (target.error || !target.data) {
    return {
      data: null,
      error: target.error,
      outcome: null
    };
  }

  if (target.data.event) {
    const joinerRefuse = await refuseJoinerBillWrite(client, target.data.event.id);
    if (joinerRefuse) {
      return {
        data: null,
        error: joinerRefuse,
        outcome: null
      };
    }
  }

  const earlyStages = target.data.event
    ? await listStagesForEvent(client, target.data.event.id)
    : ok([] as EventStageRecord[]);
  if (earlyStages.error) {
    return {
      data: null,
      error: earlyStages.error,
      outcome: null
    };
  }

  const nightVenue = target.data.event?.kind === 'single_night'
    ? (earlyStages.data ?? [])[0]?.name ?? null
    : null;
  const draftStageName = request.newEvent?.kind === 'festival'
    ? null
    : nightVenue ?? draftStageLabel(request, earlyStages.data ?? []);

  const candidatesResult = await listIdentityCandidates(
    client,
    artists,
    date,
    target.data.event?.owner_id
  );
  if (candidatesResult.error) {
    return {
      data: null,
      error: candidatesResult.error,
      outcome: null
    };
  }

  const candidates = candidatesResult.data ?? [];
  const decision = decideConcertIdentity({
    candidates,
    draftTime,
    targetPlace: target.data.place,
    draftStageName,
    confirm: request.confirm
  });
  if (decision.kind === 'attach') {
    return writeAttachTime(client, decision.concert, draftTime, target.data.place);
  }

  const decided = createResultFromIdentity(decision);
  if (decided) {
    return decided;
  }

  let event = target.data.event;
  let createdEventId: string | null = null;

  if (request.newEvent) {
    const created = await createEvent(client as unknown as EventsClient, request.newEvent);
    if (created.error || !created.data) {
      return {
        data: null,
        error: created.error,
        outcome: null
      };
    }

    event = created.data;
    createdEventId = created.data.id;
  }

  if (!event) {
    return failCreate(CONCERT_RULE.requiredEvent, CONCERT_RULE_MESSAGE.requiredEvent);
  }

  if (!isDateInsideEvent(date, event)) {
    await rollbackNewEvent(client, createdEventId);
    return failCreate(CONCERT_RULE.dateOutsideEvent, dateOutsideEventMessage(event));
  }

  const stagesResult = await listStagesForEvent(client, event.id);
  if (stagesResult.error) {
    await rollbackNewEvent(client, createdEventId);
    return {
      data: null,
      error: stagesResult.error,
      outcome: null
    };
  }

  const placement = resolvePlaceAndStage(event, stagesResult.data ?? [], {
    place: request.place,
    stageId: request.stageId,
    stageName: request.stageName
  });
  if (placement.error || !placement.data) {
    await rollbackNewEvent(client, createdEventId);
    return failCreate(
      placement.error?.ruleId ?? CONCERT_RULE.requiredStage,
      placement.error?.message ?? CONCERT_RULE_MESSAGE.requiredStage
    );
  }

  const stageRow = request.newEvent?.kind === 'festival'
    ? ok({ stageId: null, stageName: null })
    : await ensureEventStage(
        client,
        event.id,
        stagesResult.data ?? [],
        placement.data.stageId,
        placement.data.stageName
      );
  if (stageRow.error || !stageRow.data) {
    await rollbackNewEvent(client, createdEventId);
    return failCreate(
      stageRow.error?.ruleId ?? 'persist_failed',
      stageRow.error?.message ?? 'Failed to save Stage or Scene'
    );
  }

  const payload = {
    event_id: event.id,
    artist,
    artist_identity_key: artistIdentityKey,
    date,
    time: draftTime,
    place: placement.data.place,
    stage_id: stageRow.data.stageId,
    stage_name: stageRow.data.stageName
  };

  const { data, error } = await client.from('concerts').insert(payload).select(CONCERT_VISIBLE_COLUMNS).single();

  if (error || !data) {
    await rollbackNewEvent(client, createdEventId);

    if (error && isUniqueViolation(error)) {
      const retry = await listIdentityCandidates(client, artists, date, event.owner_id);
      if (retry.error) {
        return {
          data: null,
          error: retry.error,
          outcome: null
        };
      }

      return createResultFromIdentity(concludeUniqueRace({
        candidates: retry.data ?? [],
        draftTime,
        draftStageName,
        targetPlace: event.place
      })) ?? failCreate(
        CONCERT_RULE.impossiblePlace,
        CONCERT_RULE_MESSAGE.impossiblePlace,
        CONCERT_IDENTITY.impossiblePlace
      );
    }

    if (error) {
      return {
        data: null,
        error: mapConcertKernelError(error),
        outcome: null
      };
    }

    return failCreate('persist_failed', 'Failed to create concert');
  }

  const junction = await replaceConcertArtists(client, data.id, artists);
  if (junction.error) {
    await rollbackNewConcert(client, data.id);
    await rollbackNewEvent(client, createdEventId);
    return failCreate(junction.error.ruleId, junction.error.message);
  }

  const created = withArtistsOnRecord(data, artists);

  if (createdEventId && request.newEvent?.kind === 'single_night') {
    const attendanceError = await applyOwnerAttendanceDefault(client, created);
    if (attendanceError) {
      await rollbackNewConcert(client, created.id);
      await rollbackNewEvent(client, createdEventId);
      return attendanceError;
    }
  } else {
    const inherited = await inheritNightGoingIfSiblingAttending(client, event, created);
    if (inherited) {
      await rollbackNewConcert(client, created.id);
      return inherited;
    }
  }

  return okCreate(created, CONCERT_IDENTITY.created);
};

const optionalNotes = (value: string | null | undefined): string | null => {
  const notes = trim(value);
  return notes || null;
};

const loadConcert = async (
  client: ConcertsClient,
  concertId: string
): Promise<DomainResult<ConcertRecord>> => {
  const id = trim(concertId);
  if (!id) {
    return fail(CONCERT_RULE.ownership, CONCERT_RULE_MESSAGE.ownership);
  }

  const { data, error } = await client.from('concerts').select(CONCERT_VISIBLE_COLUMNS).eq('id', id).maybeSingle();
  if (error) {
    return {
      data: null,
      error: persistFailed(error)
    };
  }

  if (!data) {
    return fail(CONCERT_RULE.ownership, CONCERT_RULE_MESSAGE.ownership);
  }

  const hydrated = await hydrateConcerts(client, [data]);
  if (hydrated.error || !hydrated.data?.[0]) {
    return {
      data: null,
      error: hydrated.error
    };
  }

  return ok(hydrated.data[0]);
};

export const updateConcert = async (
  client: ConcertsClient,
  input: UpdateConcertInput
): Promise<CreateConcertResult> => {
  const artistsResult = normalizeConcertArtists(input);
  if (artistsResult.error || !artistsResult.data) {
    return failCreate(
      artistsResult.error?.ruleId ?? CONCERT_RULE.requiredArtist,
      artistsResult.error?.message ?? CONCERT_RULE_MESSAGE.requiredArtist
    );
  }

  const artists = artistsResult.data;
  const artist = joinArtistDisplayLabel(artists);
  const artistIdentityKey = concertArtistIdentityKey(artists);

  const date = trim(input.date);
  if (!date || !CIVIL_DATE.test(date)) {
    return failCreate(CONCERT_RULE.requiredDate, CONCERT_RULE_MESSAGE.requiredDate);
  }

  const existing = await loadConcert(client, input.concertId);
  if (existing.error || !existing.data) {
    return {
      data: null,
      error: existing.error,
      outcome: null
    };
  }

  const current = existing.data;
  const joinerRefuse = await refuseJoinerBillWrite(client, current.event_id);
  if (joinerRefuse) {
    return {
      data: null,
      error: joinerRefuse,
      outcome: null
    };
  }

  const requestedEventId = trim(input.eventId);
  const targetEventId = requestedEventId || current.event_id;

  const eventResult = await resolveEvent(client, {
    artists,
    date,
    eventId: targetEventId
  });
  if (eventResult.error || !eventResult.data) {
    return {
      data: null,
      error: eventResult.error,
      outcome: null
    };
  }

  if (eventResult.data.id !== current.event_id && eventResult.data.owner_id !== current.owner_id) {
    return failCreate(EVENT_RULE.ownership, EVENT_RULE_MESSAGE.ownership);
  }

  if (!isDateInsideEvent(date, eventResult.data)) {
    return failCreate(CONCERT_RULE.dateOutsideEvent, dateOutsideEventMessage(eventResult.data));
  }

  const stagesResult = await listStagesForEvent(client, eventResult.data.id);
  if (stagesResult.error) {
    return { data: null, error: stagesResult.error, outcome: null };
  }

  const draftTime = normalizeConcertClock(input.time);
  const placement = resolvePlaceAndStage(eventResult.data, stagesResult.data ?? [], {
    place: input.place,
    stageId: inheritStageId(input, current.stage_id),
    stageName: input.stageName
  });
  if (placement.error || !placement.data) {
    return { data: null, error: placement.error, outcome: null };
  }

  const nextStageName = placement.data.stageName;
  const identityUnchanged = concertIdentityUnchanged(current, {
    artists,
    date,
    time: draftTime,
    stageName: nextStageName
  });

  if (!identityUnchanged) {
    const candidatesResult = await listIdentityCandidates(
      client,
      artists,
      date,
      current.owner_id
    );
    if (candidatesResult.error) {
      return {
        data: null,
        error: candidatesResult.error,
        outcome: null
      };
    }

    const candidates = (candidatesResult.data ?? []).filter(
      concert => concert.id !== current.id
    );
    const decision = decideConcertIdentity({
      candidates,
      draftTime,
      targetPlace: eventResult.data.place,
      draftStageName: nextStageName,
      confirm: input.confirm
    });
    if (decision.kind === 'attach') {
      return writeAttachTime(client, decision.concert, draftTime, eventResult.data.place);
    }

    const decided = createResultFromIdentity(decision);
    if (decided) {
      return decided;
    }
  }

  const stageRow = await ensureEventStage(
    client,
    eventResult.data.id,
    stagesResult.data ?? [],
    placement.data.stageId,
    placement.data.stageName
  );
  if (stageRow.error || !stageRow.data) {
    return { data: null, error: stageRow.error, outcome: null };
  }

  const previousArtists = concertArtistsOrFallback(current);
  const previousCache = {
    artist: current.artist,
    artist_identity_key: current.artist_identity_key ?? concertArtistIdentityKey(previousArtists)
  };

  // Write junction before concerts cache so a failed replace leaves identity unchanged.
  if (!sameArtistSpellings(previousArtists, artists)) {
    const junction = await replaceConcertArtists(client, current.id, artists);
    if (junction.error) {
      return failCreate(junction.error.ruleId, junction.error.message);
    }
  }

  const payload = {
    artist,
    artist_identity_key: artistIdentityKey,
    date,
    time: draftTime,
    place: placement.data.place,
    stage_id: stageRow.data.stageId,
    stage_name: stageRow.data.stageName,
    notes: optionalNotes(input.notes),
    ...(eventResult.data.id !== current.event_id ? { event_id: eventResult.data.id } : {})
  };

  const { data, error } = await client
    .from('concerts')
    .update(payload)
    .eq('id', current.id)
    .select(CONCERT_VISIBLE_COLUMNS)
    .single();

  if (error || !data) {
    if (!sameArtistSpellings(previousArtists, artists)) {
      await replaceConcertArtists(client, current.id, previousArtists);
      await restoreConcertArtistCache(client, current.id, previousCache);
    }

    if (error && isUniqueViolation(error)) {
      const retry = await listIdentityCandidates(
        client,
        artists,
        date,
        current.owner_id
      );
      if (retry.error) {
        return {
          data: null,
          error: retry.error,
          outcome: null
        };
      }

      return createResultFromIdentity(concludeUniqueRace({
        candidates: (retry.data ?? []).filter(concert => concert.id !== current.id),
        draftTime,
        draftStageName: nextStageName,
        targetPlace: eventResult.data.place
      })) ?? failCreate(
        CONCERT_RULE.impossiblePlace,
        CONCERT_RULE_MESSAGE.impossiblePlace,
        CONCERT_IDENTITY.impossiblePlace
      );
    }

    return {
      data: null,
      error: error ? mapConcertKernelError(error) : persistFailed({ message: 'Failed to update concert' }),
      outcome: null
    };
  }

  return {
    data: {
      ...withArtistsOnRecord(data, artists),
      notes: optionalNotes(input.notes)
    },
    error: null,
    outcome: null
  };
};

export const moveConcert = async (
  client: ConcertsClient,
  input: MoveConcertInput
): Promise<DomainResult<ConcertRecord>> => {
  const existing = await loadConcert(client, input.concertId);
  if (existing.error || !existing.data) {
    return existing;
  }

  const joinerRefuse = await refuseJoinerBillWrite(client, existing.data.event_id);
  if (joinerRefuse) {
    return { data: null, error: joinerRefuse };
  }

  const targetEventId = trim(input.targetEventId);
  if (!targetEventId) {
    return fail(CONCERT_RULE.requiredEvent, CONCERT_RULE_MESSAGE.requiredEvent);
  }

  if (targetEventId === existing.data.event_id) {
    return ok(existing.data);
  }

  const eventResult = await resolveEvent(client, {
    artist: existing.data.artist,
    date: existing.data.date,
    eventId: targetEventId
  });
  if (eventResult.error || !eventResult.data) {
    return {
      data: null,
      error: eventResult.error
    };
  }

  if (eventResult.data.owner_id !== existing.data.owner_id) {
    return fail(EVENT_RULE.ownership, EVENT_RULE_MESSAGE.ownership);
  }

  if (!isDateInsideEvent(existing.data.date, eventResult.data)) {
    return fail(CONCERT_RULE.dateOutsideEvent, dateOutsideEventMessage(eventResult.data));
  }

  const stagesResult = await listStagesForEvent(client, eventResult.data.id);
  if (stagesResult.error) {
    return { data: null, error: stagesResult.error };
  }

  const sourceEvent = await resolveEvent(client, {
    artist: existing.data.artist,
    date: existing.data.date,
    eventId: existing.data.event_id
  });
  if (sourceEvent.error) {
    return { data: null, error: sourceEvent.error };
  }

  const carriedStageName = stageNameCarriedOnMove(sourceEvent.data?.kind, existing.data.stage_name);
  const placement = resolvePlaceAndStage(eventResult.data, stagesResult.data ?? [], {
    place: input.place === undefined ? existing.data.place : input.place,
    stageId: input.stageId === undefined ? null : input.stageId,
    stageName: input.stageName === undefined ? carriedStageName : input.stageName
  });
  if (placement.error || !placement.data) {
    return { data: null, error: placement.error };
  }

  const stageRow = await ensureEventStage(
    client,
    eventResult.data.id,
    stagesResult.data ?? [],
    placement.data.stageId,
    placement.data.stageName
  );
  if (stageRow.error || !stageRow.data) {
    return { data: null, error: stageRow.error };
  }

  const payload = {
    event_id: eventResult.data.id,
    place: placement.data.place,
    stage_id: stageRow.data.stageId,
    stage_name: stageRow.data.stageName
  };

  const { data, error } = await client
    .from('concerts')
    .update(payload)
    .eq('id', existing.data.id)
    .select(CONCERT_VISIBLE_COLUMNS)
    .single();

  if (error || !data) {
    return {
      data: null,
      error: error ? mapConcertKernelError(error) : persistFailed({ message: 'Failed to move concert' })
    };
  }

  return hydrateConcerts(client, [data]).then((hydrated) => {
    if (hydrated.error || !hydrated.data?.[0]) {
      return {
        data: null,
        error: hydrated.error
      };
    }

    return ok(hydrated.data[0]);
  });
};

export const deleteConcert = async (
  client: ConcertsClient,
  concertId: string
): Promise<DomainResult<{ id: string; event_id: string }>> => {
  const existing = await loadConcert(client, concertId);
  if (existing.error || !existing.data) {
    return {
      data: null,
      error: existing.error
    };
  }

  const joinerRefuse = await refuseJoinerBillWrite(client, existing.data.event_id);
  if (joinerRefuse) {
    return { data: null, error: joinerRefuse };
  }

  const { error } = await client.from('concerts').delete().eq('id', existing.data.id);
  if (error) {
    return {
      data: null,
      error: persistFailed(error)
    };
  }

  return ok({
    id: existing.data.id,
    event_id: existing.data.event_id
  });
};

export const listConcertsForEvent = async (
  client: ConcertsClient,
  eventId: string
): Promise<DomainResult<ConcertRecord[]>> => {
  const id = trim(eventId);
  if (!id) {
    return ok([]);
  }

  const { data, error } = await client.from('concerts').select(CONCERT_VISIBLE_COLUMNS).eq('event_id', id).order('date', { ascending: true });

  if (error) {
    return {
      data: null,
      error: {
        ruleId: 'list_failed',
        message: error.message
      }
    };
  }

  const hydrated = await hydrateConcerts(client, data ?? []);
  if (hydrated.error || !hydrated.data) {
    return {
      data: null,
      error: hydrated.error
    };
  }

  return ok(sortConcerts(hydrated.data));
};

export const EVENTS_LIST_WINDOW = 20;

export const nextEventsListWindowEnd = (
  listLength: number,
  currentEnd: number,
  pageSize = EVENTS_LIST_WINDOW
) => {
  const onePage = Math.min(pageSize, listLength);
  return Math.max(onePage, Math.min(Math.max(currentEnd, 0), listLength));
};

export const listConcertsForEventIds = async (
  client: ConcertsClient,
  eventIds: string[]
): Promise<DomainResult<ConcertRecord[]>> => {
  const ids = [...new Set(eventIds.map(id => trim(id)).filter(Boolean))];
  if (ids.length === 0) {
    return ok([]);
  }

  const listed = await selectAllVisibleRows(
    client
      .from('concerts')
      .select(CONCERT_VISIBLE_COLUMNS)
      .order('date', { ascending: true })
      .order('id', { ascending: true })
  );

  if (listed.error || !listed.data) {
    return {
      data: null,
      error: {
        ruleId: 'list_failed',
        message: listed.error?.message ?? 'Failed to list concerts'
      }
    };
  }

  const wanted = new Set(ids);
  const windowed = listed.data.filter(concert => wanted.has(concert.event_id));
  const hydrated = await hydrateConcerts(client, windowed);
  if (hydrated.error || !hydrated.data) {
    return {
      data: null,
      error: hydrated.error
    };
  }

  return ok(sortConcerts(hydrated.data));
};

export const listOwnedConcerts = async (
  client: ConcertsClient
): Promise<DomainResult<ConcertRecord[]>> => {
  const { data, error } = await client.from('concerts').select(CONCERT_VISIBLE_COLUMNS).order('date', { ascending: true });

  if (error) {
    return {
      data: null,
      error: {
        ruleId: 'list_failed',
        message: error.message
      }
    };
  }

  const hydrated = await hydrateConcerts(client, data ?? []);
  if (hydrated.error || !hydrated.data) {
    return {
      data: null,
      error: hydrated.error
    };
  }

  return ok(sortConcerts(hydrated.data));
};

export const listConcertEventIds = async (
  client: ConcertsClient
): Promise<DomainResult<Array<{ id: string; event_id: string; date: string; time: string | null }>>> => {
  const { data, error } = await client
    .from('concerts')
    .select('id, event_id, date, time')
    .order('date', { ascending: true });

  if (error) {
    return {
      data: null,
      error: {
        ruleId: 'list_failed',
        message: error.message
      }
    };
  }

  return ok((data ?? []).map(row => ({
    id: row.id,
    event_id: row.event_id,
    date: row.date,
    time: (row.time ?? '').trim() || null
  })));
};

export type SouvenirConcertRow = {
  id: string;
  artist: string;
  artists: string[];
  date: string;
  place: string;
};

export type ArtistJournalConcertRow = {
  id: string;
  event_id: string;
  artist: string;
  artists: string[];
  date: string;
  place: string;
};

export const listSouvenirConcerts = async (
  client: ConcertsClient
): Promise<DomainResult<SouvenirConcertRow[]>> => {
  const { data, error } = await client
    .from('concerts')
    .select('id, artist, date, place')
    .order('date', { ascending: true });

  if (error) {
    return {
      data: null,
      error: {
        ruleId: 'list_failed',
        message: error.message
      }
    };
  }

  const hydrated = await attachConcertArtists(client, (data ?? []).map(row => ({
    id: row.id,
    event_id: '',
    owner_id: '',
    artist: row.artist,
    date: row.date,
    time: null,
    place: row.place
  })));
  if (hydrated.error || !hydrated.data) {
    return {
      data: null,
      error: hydrated.error
    };
  }

  return ok(hydrated.data.map(row => ({
    id: row.id,
    artist: row.artist,
    artists: concertArtistsOrFallback(row),
    date: row.date,
    place: row.place
  })));
};

export const listArtistJournalConcerts = async (
  client: ConcertsClient
): Promise<DomainResult<ArtistJournalConcertRow[]>> => {
  const { data, error } = await client
    .from('concerts')
    .select('id, event_id, artist, date, place')
    .order('date', { ascending: true });

  if (error) {
    return {
      data: null,
      error: {
        ruleId: 'list_failed',
        message: error.message
      }
    };
  }

  const hydrated = await attachConcertArtists(client, (data ?? []).map(row => ({
    id: row.id,
    event_id: row.event_id,
    owner_id: '',
    artist: row.artist,
    date: row.date,
    time: null,
    place: row.place
  })));
  if (hydrated.error || !hydrated.data) {
    return {
      data: null,
      error: hydrated.error
    };
  }

  return ok(hydrated.data.map(row => ({
    id: row.id,
    event_id: row.event_id,
    artist: row.artist,
    artists: concertArtistsOrFallback(row),
    date: row.date,
    place: row.place
  })));
};
