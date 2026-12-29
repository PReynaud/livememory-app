import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ATTENDANCE_STATUS,
  type AttendanceRecord
} from '../../shared/domain/attendance';
import {
  createEvent,
  EVENT_RULE,
  EVENT_RULE_MESSAGE,
  type EventRecord,
  type EventStageRecord,
  type EventMemberRecord,
  type EventsClient
} from '../../shared/domain/events';
import {
  CONCERT_IDENTITY,
  CONCERT_RULE,
  CONCERT_RULE_MESSAGE,
  concertArtistIdentityKey,
  createConcert,
  dateOutsideEventMessage,
  deleteConcert,
  EVENTS_LIST_WINDOW,
  nextEventsListWindowEnd,
  joinArtistDisplayLabel,
  listArtistJournalConcerts,
  listConcertsForEvent,
  listConcertEventIds,
  listConcertsForEventIds,
  listOwnedConcerts,
  listSouvenirConcerts,
  moveConcert,
  transparentSingleNightName,
  updateConcert,
  type ConcertArtistRecord,
  type ConcertRecord,
  type ConcertsClient
} from '../../shared/domain/concerts';
import { groupConcertsByDate, isCompactBill, eventNameDiffersFromArtist, formatConcertMetaLine, shouldShowDayHeaders } from '../../app/utils/concert-groups';
import { sameIdentityArtists } from '../../shared/domain/concert-artists';

const migrationsDir = resolve(process.cwd(), 'supabase/migrations');

const readMigrations = () => {
  const files = readdirSync(migrationsDir)
    .filter(name => name.endsWith('.sql'))
    .sort();

  return files.map(name => ({
    name,
    sql: readFileSync(resolve(migrationsDir, name), 'utf8')
  }));
};

const nightRow: EventRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  owner_id: 'owner-1',
  kind: 'single_night',
  name: 'Club Night',
  start_date: '2026-08-18',
  end_date: '2026-08-18',
  place: 'Berlin'
};

const festivalRow: EventRecord = {
  id: '22222222-2222-4222-8222-222222222222',
  owner_id: 'owner-1',
  kind: 'festival',
  name: 'Rock Week',
  start_date: '2026-08-20',
  end_date: '2026-08-22',
  place: 'Paris'
};

type QueryError = {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
};

const otherNightRow: EventRecord = {
  id: '55555555-5555-4555-8555-555555555555',
  owner_id: 'owner-1',
  kind: 'single_night',
  name: 'Other Night',
  start_date: '2026-08-18',
  end_date: '2026-08-18',
  place: 'Berlin'
};

const parisNightRow: EventRecord = {
  id: '66666666-6666-4666-8666-666666666666',
  owner_id: 'owner-1',
  kind: 'single_night',
  name: 'Paris Night',
  start_date: '2026-08-18',
  end_date: '2026-08-18',
  place: 'Paris'
};

const timedJustice: ConcertRecord = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  event_id: nightRow.id,
  owner_id: nightRow.owner_id,
  artist: 'Justice',
  date: '2026-08-18',
  time: '20:15',
  place: 'Berlin'
};

const NIGHT_VENUE = 'Club';
const nightVenueId = (eventId: string) => `venue-${eventId}`;

const createMockConcertsClient = (options?: {
  events?: EventRecord[];
  concerts?: ConcertRecord[];
  stages?: EventStageRecord[];
  concertInsertError?: QueryError;
  concertUpdateError?: QueryError;
  concertArtistInsertError?: QueryError;
  concertArtistInsertFailCount?: number;
  missFirstIdentityLookup?: boolean;
  attendanceInsertError?: QueryError;
  attendance?: AttendanceRecord[];
  members?: EventMemberRecord[];
  maxRows?: number;
  notesVisible?: boolean;
}) => {
  const events = [...(options?.events ?? [])];
  const stages = [...(options?.stages ?? [])];
  // Mirrors the cities/venues migration: every night has its venue, and its concerts sit there.
  for (const event of events) {
    if (event.kind === 'single_night' && !stages.some(stage => stage.event_id === event.id)) {
      stages.push({ id: nightVenueId(event.id), event_id: event.id, name: NIGHT_VENUE });
    }
  }
  const nightVenueFor = (eventId: string) => {
    const event = events.find(row => row.id === eventId);
    return event?.kind === 'single_night'
      ? stages.find(stage => stage.event_id === eventId) ?? null
      : null;
  };
  const concerts = (options?.concerts ?? []).map((concert) => {
    const venue = concert.stage_id ? null : nightVenueFor(concert.event_id);
    const withVenue = venue ? { ...concert, stage_id: venue.id, stage_name: venue.name } : concert;
    const artists = withVenue.artists?.length ? withVenue.artists : [withVenue.artist];
    return {
      ...withVenue,
      artists,
      artist_identity_key: withVenue.artist_identity_key ?? concertArtistIdentityKey(artists)
    };
  });
  const concertArtists: ConcertArtistRecord[] = concerts.flatMap(concert => (
    (concert.artists ?? [concert.artist]).map((name, index) => ({
      concert_id: concert.id,
      position: index + 1,
      name
    }))
  ));
  const members = [...(options?.members ?? [])];
  const concertInserts: Record<string, unknown>[] = [];
  const concertUpdates: Record<string, unknown>[] = [];
  const concertDeletes: { column: string; value: string }[] = [];
  const eventInserts: Record<string, unknown>[] = [];
  const eventDeletes: { column: string; value: string }[] = [];
  const stageInserts: Record<string, unknown>[] = [];
  const attendanceRows: AttendanceRecord[] = [...(options?.attendance ?? [])];
  const attendanceInserts: Record<string, unknown>[] = [];
  let identityLookups = 0;
  let artistInsertFailsLeft = options?.concertArtistInsertFailCount ?? 0;
  const inCalls: Array<{ table: string; column: string; values: readonly string[] }> = [];
  const maxRows = options?.maxRows;
  const notesVisible = options?.notesVisible ?? true;

  const compareUnknown = (left: unknown, right: unknown) => {
    if (typeof left === 'number' && typeof right === 'number') {
      return left - right;
    }

    return String(left ?? '').localeCompare(String(right ?? ''));
  };

  const pageableQuery = <T extends Record<string, unknown>>(
    rows: T[],
    capUnranged = false
  ) => {
    const visible = capUnranged && maxRows !== undefined ? rows.slice(0, maxRows) : rows;
    const promise = Promise.resolve({ data: visible, error: null });
    return Object.assign(promise, {
      order: (column: string, orderOptions?: { ascending?: boolean }) => {
        const ascending = orderOptions?.ascending !== false;
        const sorted = [...rows].sort((left, right) => {
          const compared = compareUnknown(left[column], right[column]);
          return ascending ? compared : -compared;
        });
        return pageableQuery(sorted, capUnranged);
      },
      range: async (from: number, to: number) => {
        const sliced = rows.slice(from, to + 1);
        const data = capUnranged && maxRows !== undefined ? sliced.slice(0, maxRows) : sliced;
        return { data, error: null };
      }
    });
  };

  const client = {
    from: (table: 'events' | 'concerts' | 'concert_artists' | 'attendance' | 'attendance_effective' | 'event_stages' | 'concert_notes' | 'event_members') => {
      if (table === 'concert_artists') {
        return {
          insert: (row: Record<string, unknown> | Record<string, unknown>[]) => {
            const rows = Array.isArray(row) ? row : [row];
            return {
              select: () => ({
                single: async () => {
                  if (artistInsertFailsLeft > 0 && options?.concertArtistInsertError) {
                    artistInsertFailsLeft -= 1;
                    return { data: null, error: options.concertArtistInsertError };
                  }

                  for (const entry of rows) {
                    concertArtists.push({
                      concert_id: String(entry.concert_id),
                      position: Number(entry.position),
                      name: String(entry.name)
                    });
                  }
                  return {
                    data: {
                      concert_id: String(rows[0]?.concert_id ?? ''),
                      position: Number(rows[0]?.position ?? 1),
                      name: String(rows[0]?.name ?? '')
                    },
                    error: null
                  };
                }
              })
            };
          },
          select: () => ({
            order: (column: string, orderOptions?: { ascending?: boolean }) => (
              pageableQuery(concertArtists as unknown as Record<string, unknown>[], true).order(column, orderOptions)
            ),
            eq: (column: string, value: string) => ({
              maybeSingle: async () => ({
                data: concertArtists.find(row => String(row[column as keyof ConcertArtistRecord]) === value) ?? null,
                error: null
              }),
              order: async () => ({
                data: concertArtists
                  .filter(row => String(row[column as keyof ConcertArtistRecord]) === value)
                  .sort((left, right) => left.position - right.position),
                error: null
              }),
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
                order: async () => ({ data: [], error: null })
              })
            }),
            in: (column: string, values: readonly string[]) => {
              inCalls.push({ table: 'concert_artists', column, values });
              return {
                order: async () => ({
                  data: concertArtists
                    .filter(row => values.includes(String(row[column as keyof ConcertArtistRecord])))
                    .sort((left, right) => left.position - right.position),
                  error: null
                })
              };
            }
          }),
          update: () => ({
            eq: () => ({
              select: () => ({
                single: async () => ({ data: null, error: { message: 'not implemented' } })
              })
            })
          }),
          delete: () => ({
            eq: async (column: string, value: string) => {
              for (let index = concertArtists.length - 1; index >= 0; index -= 1) {
                if (String(concertArtists[index]![column as keyof ConcertArtistRecord]) === value) {
                  concertArtists.splice(index, 1);
                }
              }
              return { data: null, error: null };
            }
          })
        };
      }
      if (table === 'event_members') {
        return {
          select: () => ({
            eq: (_column: string, value: string) => ({
              maybeSingle: async () => ({
                data: members.find(member => member.event_id === value) ?? null,
                error: null
              })
            })
          })
        };
      }

      if (table === 'concert_notes') {
        const noteRows = () => (
          notesVisible
            ? concerts.map(concert => ({
                concert_id: concert.id,
                notes: concert.notes ?? null
              }))
            : []
        );

        return {
          select: () => ({
            order: (column: string, orderOptions?: { ascending?: boolean }) => (
              pageableQuery(noteRows() as unknown as Record<string, unknown>[], true).order(column, orderOptions)
            ),
            in: (_column: string, values: string[]) => {
              inCalls.push({ table: 'concert_notes', column: _column, values });
              return {
                order: async () => ({
                  data: noteRows().filter(row => values.includes(row.concert_id)),
                  error: null
                })
              };
            }
          })
        };
      }

      if (table === 'event_stages') {
        return {
          insert: (row: Record<string, unknown>) => {
            stageInserts.push(row);
            const created: EventStageRecord = {
              id: String(row.id ?? `stage-${stages.length + 1}`),
              event_id: String(row.event_id),
              name: String(row.name)
            };
            stages.push(created);
            return {
              select: () => ({
                single: async () => ({ data: created, error: null })
              })
            };
          },
          select: () => ({
            order: async () => ({ data: stages, error: null }),
            eq: (_column: string, value: string) => ({
              maybeSingle: async () => ({
                data: stages.find(stage => stage.event_id === value || stage.id === value) ?? null,
                error: null
              }),
              order: async () => ({
                data: stages.filter(stage => stage.event_id === value || stage.id === value),
                error: null
              }),
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
                order: async () => ({ data: [], error: null })
              })
            })
          }),
          update: (row: Record<string, unknown>) => ({
            eq: (column: string, value: string) => ({
              select: () => ({
                single: async () => {
                  const index = stages.findIndex(stage => stage[column as keyof EventStageRecord] === value);
                  if (index < 0) {
                    return { data: null, error: { message: 'stage not found' } };
                  }

                  const updated = {
                    ...stages[index]!,
                    name: row.name === undefined ? stages[index]!.name : String(row.name)
                  };
                  stages[index] = updated;
                  return { data: updated, error: null };
                }
              })
            })
          }),
          delete: () => ({
            eq: async (column: string, value: string) => {
              const index = stages.findIndex(stage => stage[column as keyof EventStageRecord] === value);
              if (index >= 0) {
                stages.splice(index, 1);
              }
              return { data: null, error: null };
            }
          })
        };
      }
      if (table === 'attendance' || table === 'attendance_effective') {
        if (table === 'attendance_effective') {
          return {
            select: () => ({
              order: async () => ({ data: attendanceRows, error: null }),
              eq: (_column: string, value: string) => ({
                maybeSingle: async () => ({
                  data: attendanceRows.find(row => row.concert_id === value) ?? null,
                  error: null
                })
              })
            })
          };
        }

        return {
          insert: (row: Record<string, unknown>) => {
            attendanceInserts.push(row);
            return {
              select: () => ({
                single: async () => {
                  if (options?.attendanceInsertError) {
                    return { data: null, error: options.attendanceInsertError };
                  }

                  const created: AttendanceRecord = {
                    id: `dddddddd-dddd-4ddd-8ddd-${String(attendanceRows.length).padStart(12, '0')}`,
                    user_id: String(row.user_id ?? 'user-1'),
                    concert_id: String(row.concert_id),
                    status: row.status === ATTENDANCE_STATUS.attended
                      ? ATTENDANCE_STATUS.attended
                      : ATTENDANCE_STATUS.going
                  };
                  attendanceRows.push(created);
                  return { data: created, error: null };
                }
              })
            };
          },
          select: () => ({
            eq: (_column: string, value: string) => ({
              maybeSingle: async () => ({
                data: attendanceRows.find(row => row.concert_id === value) ?? null,
                error: null
              })
            })
          }),
          update: (row: Record<string, unknown>) => ({
            eq: (_column: string, value: string) => ({
              select: () => ({
                single: async () => {
                  const index = attendanceRows.findIndex(entry => entry.concert_id === value);
                  if (index < 0) {
                    return { data: null, error: { message: 'attendance not found' } };
                  }

                  const updated: AttendanceRecord = {
                    ...attendanceRows[index]!,
                    status: row.status === ATTENDANCE_STATUS.attended
                      ? ATTENDANCE_STATUS.attended
                      : ATTENDANCE_STATUS.going
                  };
                  attendanceRows[index] = updated;
                  return { data: updated, error: null };
                }
              })
            })
          }),
          delete: () => ({
            eq: async () => ({ data: null, error: null })
          })
        };
      }

      if (table === 'events') {
        return {
          insert: (row: Record<string, unknown>) => {
            eventInserts.push(row);
            return {
              select: () => ({
                single: async () => {
                  const created: EventRecord = {
                    id: '33333333-3333-4333-8333-333333333333',
                    owner_id: 'owner-1',
                    kind: row.kind as EventRecord['kind'],
                    name: String(row.name),
                    start_date: String(row.start_date),
                    end_date: String(row.end_date),
                    place: String(row.place),
                    allow_place_override: row.allow_place_override === true
                  };
                  events.push(created);
                  return { data: created, error: null };
                }
              })
            };
          },
          select: () => ({
            order: async () => ({ data: events, error: null }),
            eq: (_column: string, value: string) => ({
              maybeSingle: async () => ({
                data: events.find(event => event.id === value) ?? null,
                error: null
              }),
              order: async () => ({
                data: events.filter(event => event.id === value),
                error: null
              })
            })
          }),
          delete: () => ({
            eq: async (column: string, value: string) => {
              eventDeletes.push({ column, value });
              const index = events.findIndex(event => event[column as keyof EventRecord] === value);
              if (index >= 0) {
                events.splice(index, 1);
              }

              return { data: null, error: null };
            }
          })
        };
      }

      return {
        insert: (row: Record<string, unknown>) => {
          concertInserts.push(row);
          return {
            select: () => ({
              single: async () => {
                if (options?.concertInsertError) {
                  return { data: null, error: options.concertInsertError };
                }

                const nightVenue = row.stage_id ? null : nightVenueFor(String(row.event_id));
                if (nightVenue) {
                  row = { ...row, stage_id: nightVenue.id, stage_name: nightVenue.name };
                }
                const artist = String(row.artist);
                const identityKey = row.artist_identity_key == null || row.artist_identity_key === ''
                  ? concertArtistIdentityKey([artist])
                  : String(row.artist_identity_key);
                const created: ConcertRecord = {
                  id: `44444444-4444-4444-8444-${String(concerts.length).padStart(12, '0')}`,
                  event_id: String(row.event_id),
                  owner_id: String(
                    row.owner_id
                    ?? events.find(event => event.id === row.event_id)?.owner_id
                    ?? 'owner-1'
                  ),
                  artist,
                  artists: [artist],
                  artist_identity_key: identityKey,
                  date: String(row.date),
                  time: row.time == null || row.time === '' ? null : String(row.time),
                  place: String(row.place),
                  notes: row.notes == null || row.notes === '' ? null : String(row.notes),
                  stage_id: row.stage_id == null || row.stage_id === '' ? null : String(row.stage_id),
                  stage_name: row.stage_name == null || row.stage_name === '' ? null : String(row.stage_name)
                };
                concerts.push(created);
                return { data: created, error: null };
              }
            })
          };
        },
        select: () => {
          const concertEq = (filters: { column: string; value: string }[]) => {
            const matches = (concert: ConcertRecord) => {
              return filters.every(
                filter => concert[filter.column as keyof ConcertRecord] === filter.value
              );
            };

            return {
              eq: (column: string, value: string) => concertEq([...filters, { column, value }]),
              maybeSingle: async () => ({
                data: concerts.find(matches) ?? null,
                error: null
              }),
              order: async () => {
                if (filters.some(filter => filter.column === 'date')) {
                  identityLookups += 1;
                  if (options?.missFirstIdentityLookup && identityLookups === 1) {
                    return { data: [], error: null };
                  }
                }

                return {
                  data: concerts.filter(matches),
                  error: null
                };
              }
            };
          };

          const concertsPage = () => {
            const query = pageableQuery(
              concerts as unknown as Record<string, unknown>[],
              true
            );
            return Object.assign(query, {
              order: () => concertsPage()
            });
          };

          return {
            order: () => concertsPage(),
            eq: (column: string, value: string) => concertEq([{ column, value }]),
            in: (column: string, values: readonly string[]) => {
              inCalls.push({ table: 'concerts', column, values });
              return {
                order: async () => ({
                  data: concerts.filter(concert => values.includes(String(concert[column as keyof ConcertRecord]))),
                  error: null
                })
              };
            }
          };
        },
        update: (row: Record<string, unknown>) => {
          concertUpdates.push(row);
          return {
            eq: (column: string, value: string) => ({
              select: () => ({
                single: async () => {
                  if (options?.concertUpdateError) {
                    return { data: null, error: options.concertUpdateError };
                  }

                  const index = concerts.findIndex(
                    concert => concert[column as keyof ConcertRecord] === value
                  );
                  if (index < 0) {
                    return { data: null, error: { message: 'concert not found' } };
                  }

                  const current = concerts[index]!;
                  const nextArtist = row.artist === undefined ? current.artist : String(row.artist);
                  const nextIdentity = row.artist_identity_key === undefined
                    ? (current.artist_identity_key ?? concertArtistIdentityKey([nextArtist]))
                    : String(row.artist_identity_key);
                  const updated: ConcertRecord = {
                    ...current,
                    event_id: row.event_id === undefined ? current.event_id : String(row.event_id),
                    artist: nextArtist,
                    artist_identity_key: nextIdentity,
                    date: row.date === undefined ? current.date : String(row.date),
                    time: row.time === undefined
                      ? current.time
                      : (row.time == null || row.time === '' ? null : String(row.time)),
                    place: row.place === undefined ? current.place : String(row.place),
                    notes: row.notes === undefined
                      ? current.notes
                      : (row.notes == null || row.notes === '' ? null : String(row.notes)),
                    stage_id: row.stage_id === undefined
                      ? current.stage_id
                      : (row.stage_id == null || row.stage_id === '' ? null : String(row.stage_id)),
                    stage_name: row.stage_name === undefined
                      ? current.stage_name
                      : (row.stage_name == null || row.stage_name === '' ? null : String(row.stage_name))
                  };
                  concerts[index] = updated;
                  return { data: updated, error: null };
                }
              })
            })
          };
        },
        delete: () => ({
          eq: async (column: string, value: string) => {
            concertDeletes.push({ column, value });
            const index = concerts.findIndex(
              concert => concert[column as keyof ConcertRecord] === value
            );
            if (index >= 0) {
              const removed = concerts[index]!;
              concerts.splice(index, 1);
              for (let artistIndex = concertArtists.length - 1; artistIndex >= 0; artistIndex -= 1) {
                if (concertArtists[artistIndex]?.concert_id === removed.id) {
                  concertArtists.splice(artistIndex, 1);
                }
              }
              for (let attendanceIndex = attendanceRows.length - 1; attendanceIndex >= 0; attendanceIndex -= 1) {
                if (attendanceRows[attendanceIndex]?.concert_id === removed.id) {
                  attendanceRows.splice(attendanceIndex, 1);
                }
              }
            }

            return { data: null, error: null };
          }
        })
      };
    }
  };

  return {
    client: client as unknown as ConcertsClient & EventsClient,
    events,
    concerts,
    concertArtists,
    concertInserts,
    concertUpdates,
    concertDeletes,
    eventInserts,
    eventDeletes,
    stageInserts,
    stages,
    attendanceInserts,
    attendanceRows,
    inCalls
  };
};

describe('concerts migration kernel', () => {
  it('adds concerts with event FK, owner RLS, and insert date/place checks', () => {
    const concertsMigration = readMigrations().find(file =>
      file.name.includes('concerts') && !file.name.includes('identity')
    );

    expect(concertsMigration).toBeTruthy();
    const sql = concertsMigration?.sql ?? '';

    expect(sql).toMatch(/create table public\.concerts/);
    expect(sql).toMatch(/event_id\s+uuid\s+not null/i);
    expect(sql).toMatch(/references public\.events/);
    expect(sql).toMatch(/artist/);
    expect(sql).toMatch(/\bdate\b/);
    expect(sql).toMatch(/"time"|time\s+time/i);
    expect(sql).toMatch(/place/);
    expect(sql).toMatch(/enable row level security/);
    expect(sql).toMatch(/\(select auth\.uid\(\)\)/);
    expect(sql).toMatch(/grant select,\s*insert/i);
    expect(sql).toMatch(/concerts\.date\s*>=\s*events\.start_date/);
    expect(sql).toMatch(/concerts\.date\s*<=\s*events\.end_date/);
    expect(sql).toMatch(/concerts\.place\s*=\s*events\.place/);
    expect(sql).not.toMatch(/for delete/i);
    expect(sql).not.toMatch(/service_role/);
  });

  it('copies owner_id, unique-guards timed identity, and allows owner time UPDATE', () => {
    const identityMigration = readMigrations().find(file => file.name.includes('concert_identity'));

    expect(identityMigration).toBeTruthy();
    const sql = identityMigration?.sql ?? '';

    expect(sql).toMatch(/owner_id/);
    expect(sql).toMatch(/row_number\(\) over/i);
    expect(sql).toMatch(/create unique index/i);
    expect(sql).toMatch(/lower\(\s*artist\s*\)/i);
    expect(sql).toMatch(/where[\s\S]*time[\s\S]*is not null/i);
    expect(sql).toMatch(/grant update/i);
    expect(sql).toMatch(/for update/i);
    expect(sql).toMatch(/concerts\.date\s*>=\s*events\.start_date/);
    expect(sql).toMatch(/concerts\.place\s*=\s*events\.place/);
    expect(sql).toMatch(/\(select auth\.uid\(\)\)/);
    expect(sql).not.toMatch(/for delete/i);
    expect(sql).not.toMatch(/service_role/);
    expect(sql).not.toMatch(/where time is null/i);
  });

  it('adds owner notes, owner delete, and keeps event_id NOT NULL', () => {
    const notesMigration = readMigrations().find(file => file.name.includes('concert_notes_edit_delete'));

    expect(notesMigration).toBeTruthy();
    const sql = notesMigration?.sql ?? '';

    expect(sql).toMatch(/add column notes text/i);
    expect(sql).toMatch(/grant delete/i);
    expect(sql).toMatch(/for delete/i);
    expect(sql).toMatch(/for update/i);
    expect(sql).toMatch(/\(select auth\.uid\(\)\)\s*=\s*owner_id/);
    expect(sql).toMatch(/concerts_protect_identity/);
    expect(sql).toMatch(/event_id is distinct from old\.event_id/);
    expect(sql).toMatch(/drop[\s\S]*concerts_attach_time_only/);
    expect(sql).toMatch(/btrim\(\s*concerts\.artist\s*\)\s*<>\s*''/);
    expect(sql).not.toMatch(/service_role/);
    expect(sql).not.toMatch(/joiner/i);

    const allSql = readMigrations().map(file => file.sql).join('\n');
    expect(allSql).toMatch(/event_id\s+uuid\s+not null/i);
    expect(allSql).toMatch(/concert_id uuid not null references public\.concerts \(id\) on delete cascade/);
  });

  it('lets an owner change event_id while id and owner_id stay immutable', () => {
    const moveMigration = readMigrations().find(file => file.name.includes('concert_move_between_owned_events'));

    expect(moveMigration).toBeTruthy();
    const sql = moveMigration?.sql ?? '';

    expect(sql).toMatch(/concerts_protect_identity/);
    expect(sql).toMatch(/new\.id is distinct from old\.id/);
    expect(sql).toMatch(/new\.owner_id is distinct from old\.owner_id/);
    expect(sql).toMatch(/new\.event_id is distinct from old\.event_id/);
    expect(sql).toMatch(/events\.owner_id = new\.owner_id/);
    expect(sql).toMatch(/Concert identity cannot be changed/);
    expect(sql).not.toMatch(/service_role/);
    expect(sql).not.toMatch(/joiner/i);
  });

  it('adds a shared name catalog and unique-guards timed identity with stage_name', () => {
    const migration = readMigrations().find(file => file.name.includes('add_sheet_catalog_stage_identity'));
    expect(migration).toBeTruthy();
    const sql = migration?.sql ?? '';

    expect(sql).toMatch(/create table public\.name_catalog/);
    expect(sql).toMatch(/kind in \('artist', 'place', 'stage'\)/);
    expect(sql).toMatch(/concerts_owner_artist_date_time_stage_idx/);
    expect(sql).toMatch(/add column stage_name text/);
    expect(sql).toMatch(/grant select \(\s*stage_name\s*\) on table public\.concerts to authenticated/);
    const indexAt = sql.search(/create unique index concerts_owner_artist_date_time_stage_idx/);
    const backfillAt = sql.search(/update public\.concerts as concert\s+set stage_name/i);
    expect(indexAt).toBeGreaterThan(-1);
    expect(backfillAt).toBeGreaterThan(indexAt);
    expect(sql).toMatch(/concerts\.stage_id is null/);
    expect(sql).toMatch(/drop policy if exists "Authenticated users can insert own concerts"/);
    expect(sql).toMatch(/if tg_op = 'DELETE' then/);
    expect(sql).toMatch(/Authenticated users can select name catalog/);
    expect(sql).not.toMatch(/Stage or Scene is required/);
    expect(sql).not.toMatch(/service_role/);
  });

  it('adds ordered concert_artists with identity key and singleton backfill', () => {
    const migration = readMigrations().find(file => file.name.includes('20261219193000_concert_artists'));
    expect(migration).toBeTruthy();
    const sql = migration?.sql ?? '';

    expect(sql).toMatch(/create table public\.concert_artists/);
    expect(sql).toMatch(/concert_artists_concert_name_ci_idx/);
    expect(sql).toMatch(/artist_identity_key/);
    expect(sql).toMatch(/concerts_owner_artist_identity_date_time_stage_idx/);
    expect(sql).toMatch(/insert into public\.concert_artists/);
    expect(sql).toMatch(/position, name\)\s*select id, 1, btrim\(artist\)/i);
    expect(sql).not.toMatch(/split_part|regexp_split|string_to_array/);
    expect(sql).toMatch(/concert_artists_catalog_remember_names/);
    expect(sql).toMatch(/position\(E'\\x1f'/);
    expect(sql.indexOf('drop trigger if exists concerts_catalog_remember_names'))
      .toBeLessThan(sql.indexOf('alter column artist_identity_key set not null'));
    expect(sql).toMatch(/set constraints all immediate/);
  });

  it('skips ensure-singleton catalog path for multi-name identity keys', () => {
    const migration = readMigrations().find(file =>
      file.name.includes('concert_artists_skip_joined_catalog'));
    expect(migration).toBeTruthy();
    expect(migration?.sql ?? '').toMatch(/position\(E'\\x1f'/);
    expect(migration?.sql ?? '').toMatch(/concerts_ensure_singleton_artist_row/);
  });
});

describe('multi-artist helpers', () => {
  it('joins dense labels and rejects duplicate artists without splitting band names', () => {
    expect(joinArtistDisplayLabel(['Cult of Luna', 'Julie Christmas'])).toBe(
      'Cult of Luna and Julie Christmas'
    );
    expect(joinArtistDisplayLabel(['A', 'B', 'C'])).toBe('A, B, and C');
    expect(concertArtistIdentityKey(['Cult of Luna', 'Julie Christmas'])).toBe(
      concertArtistIdentityKey(['cult of luna', ' julie christmas '])
    );
    expect(sameIdentityArtists(['Cult of Luna'], ['Cult of Luna', 'Julie Christmas'])).toBe(false);
    expect(joinArtistDisplayLabel(['Zeal & Ardor'])).toBe('Zeal & Ardor');
  });
});

describe('createConcert', () => {
  it('creates an owned concert and copies Place from the Event', async () => {
    const { client, concertInserts, attendanceInserts } = createMockConcertsClient({
      events: [nightRow]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: '  Justice  ',
      date: '2026-08-18',
      time: ''
    });

    expect(result.error).toBeNull();
    expect(result.data?.artist).toBe('Justice');
    expect(result.data?.event_id).toBe(nightRow.id);
    expect(result.data?.date).toBe('2026-08-18');
    expect(result.data?.time).toBeNull();
    expect(result.data?.place).toBe('Berlin');
    expect(result.data?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    expect(concertInserts[0]).toMatchObject({
      event_id: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: null,
      place: 'Berlin'
    });
    expect(attendanceInserts).toHaveLength(0);
  });

  it('inherits night Going when a sibling concert is already going', async () => {
    const { client, attendanceInserts } = createMockConcertsClient({
      events: [{
        ...nightRow,
        start_date: '2099-12-01',
        end_date: '2099-12-01'
      }],
      concerts: [{
        ...timedJustice,
        date: '2099-12-01',
        time: null
      }],
      attendance: [{
        id: 'dddddddd-dddd-4ddd-8ddd-000000000000',
        user_id: 'user-1',
        concert_id: timedJustice.id,
        status: 'going'
      }]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Fontaines D.C.',
      date: '2099-12-01'
    });

    expect(result.error).toBeNull();
    expect(attendanceInserts).toHaveLength(1);
    expect(attendanceInserts[0]).toMatchObject({
      concert_id: result.data?.id,
      status: ATTENDANCE_STATUS.going
    });
  });

  it('inherits night Attended when a sibling concert is already attended', async () => {
    const { client, attendanceInserts } = createMockConcertsClient({
      events: [{
        ...nightRow,
        start_date: '2026-08-10',
        end_date: '2026-08-10'
      }],
      concerts: [{
        ...timedJustice,
        date: '2026-08-10',
        time: null
      }],
      attendance: [{
        id: 'dddddddd-dddd-4ddd-8ddd-000000000000',
        user_id: 'user-1',
        concert_id: timedJustice.id,
        status: 'attended'
      }]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Fontaines D.C.',
      date: '2026-08-10'
    });

    expect(result.error).toBeNull();
    expect(attendanceInserts).toHaveLength(1);
    expect(attendanceInserts[0]).toMatchObject({
      concert_id: result.data?.id,
      status: ATTENDANCE_STATUS.attended
    });
  });

  it('does not inherit Going onto a festival bill', async () => {
    const { client, attendanceInserts } = createMockConcertsClient({
      events: [festivalRow],
      concerts: [{
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        event_id: festivalRow.id,
        owner_id: festivalRow.owner_id,
        artist: 'Justice',
        date: '2026-08-20',
        time: null,
        place: 'Paris'
      }],
      attendance: [{
        id: 'dddddddd-dddd-4ddd-8ddd-000000000000',
        user_id: 'user-1',
        concert_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        status: 'going'
      }]
    });

    const result = await createConcert(client, {
      eventId: festivalRow.id,
      artist: 'Fontaines D.C.',
      date: '2026-08-20'
    });

    expect(result.error).toBeNull();
    expect(attendanceInserts).toHaveLength(0);
  });

  it('allows a future date and a blank time', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [{
        ...nightRow,
        start_date: '2099-12-01',
        end_date: '2099-12-01'
      }]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Fontaines D.C.',
      date: '2099-12-01'
    });

    expect(result.error).toBeNull();
    expect(result.data?.date).toBe('2099-12-01');
    expect(result.data?.time).toBeNull();
    expect(concertInserts[0]).toMatchObject({
      date: '2099-12-01',
      time: null
    });
  });

  it('rejects a missing artist with a named required-field error and does not insert', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [nightRow]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: '  ',
      date: '2026-08-18'
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe(CONCERT_RULE.requiredArtist);
    expect(result.error?.message).toBe(CONCERT_RULE_MESSAGE.requiredArtist);
    expect(concertInserts).toHaveLength(0);
  });

  it('rejects a missing date or Event with a named required-field error and does not insert', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [nightRow]
    });

    const missingDate = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: ''
    });

    expect(missingDate.data).toBeNull();
    expect(missingDate.error?.ruleId).toBe(CONCERT_RULE.requiredDate);
    expect(missingDate.error?.message).toBe(CONCERT_RULE_MESSAGE.requiredDate);

    const missingPlace = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-18'
    });

    expect(missingPlace.data).toBeNull();
    expect(missingPlace.error?.ruleId).toBe(CONCERT_RULE.requiredPlace);
    expect(missingPlace.error?.message).toBe(CONCERT_RULE_MESSAGE.requiredPlace);
    expect(concertInserts).toHaveLength(0);
  });

  it('rejects a festival day outside the Event range and names the range', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [festivalRow]
    });

    const before = await createConcert(client, {
      eventId: festivalRow.id,
      artist: 'Justice',
      date: '2026-08-19'
    });

    expect(before.data).toBeNull();
    expect(before.error?.ruleId).toBe(CONCERT_RULE.dateOutsideEvent);
    expect(before.error?.message).toBe(dateOutsideEventMessage(festivalRow));
    expect(before.error?.message).toContain(CONCERT_RULE_MESSAGE.dateOutsideEvent);
    expect(before.error?.message).toContain('20/08/2026');
    expect(before.error?.message).toContain('22/08/2026');

    const after = await createConcert(client, {
      eventId: festivalRow.id,
      artist: 'Justice',
      date: '2026-08-23'
    });

    expect(after.data).toBeNull();
    expect(after.error?.ruleId).toBe(CONCERT_RULE.dateOutsideEvent);
    expect(concertInserts).toHaveLength(0);
  });

  it('allows a festival day on the inclusive start and end', async () => {
    const { client } = createMockConcertsClient({
      events: [festivalRow]
    });

    const start = await createConcert(client, {
      eventId: festivalRow.id,
      artist: 'The Last Dinner Party',
      date: '2026-08-20'
    });
    const end = await createConcert(client, {
      eventId: festivalRow.id,
      artist: 'Justice',
      date: '2026-08-22',
      time: '23:45'
    });

    expect(start.error).toBeNull();
    expect(end.error).toBeNull();
    expect(end.data?.time).toBe('23:45');
    expect(end.data?.place).toBe('Paris');
    expect(start.outcome).toBe(CONCERT_IDENTITY.created);
  });

  it('attaches a timed same-Event match without inserting', async () => {
    const { client, concertInserts, concerts } = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'JUSTICE',
      date: '2026-08-18',
      time: '20:15'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(result.data?.id).toBe(timedJustice.id);
    expect(result.data?.event_id).toBe(nightRow.id);
    expect(concertInserts).toHaveLength(0);
    expect(concerts).toHaveLength(1);
  });

  it('attaches a timed match on another Event without reparenting', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [nightRow, otherNightRow],
      concerts: [timedJustice]
    });

    const result = await createConcert(client, {
      eventId: otherNightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(result.data?.id).toBe(timedJustice.id);
    expect(result.data?.event_id).toBe(nightRow.id);
    expect(concertInserts).toHaveLength(0);
  });

  it('creates a second Concert when the timed match is at a different Stage or Scene', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [festivalRow],
      concerts: [{ ...timedJustice, event_id: festivalRow.id, date: '2026-08-20', place: 'Paris', stage_name: 'Olympia' }]
    });

    const result = await createConcert(client, {
      eventId: festivalRow.id,
      artist: 'Justice',
      date: '2026-08-20',
      time: '20:15',
      stageName: 'Bataclan'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.created);
    expect(concertInserts).toHaveLength(1);
    expect(concertInserts[0]).toMatchObject({
      artist: 'Justice',
      stage_name: 'Bataclan'
    });
  });

  it('refuses a timed match at a different Place', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [nightRow, parisNightRow],
      concerts: [timedJustice]
    });

    const result = await createConcert(client, {
      eventId: parisNightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15'
    });

    expect(result.data).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.impossiblePlace);
    expect(result.error?.ruleId).toBe(CONCERT_RULE.impossiblePlace);
    expect(result.error?.message).toBe(CONCERT_RULE_MESSAGE.impossiblePlace);
    expect(concertInserts).toHaveLength(0);
  });

  it('asks for a choice when time is missing on one or both sides', async () => {
    const untimed: ConcertRecord = { ...timedJustice, time: null };
    const { client, concertInserts } = createMockConcertsClient({
      events: [nightRow],
      concerts: [untimed]
    });

    const bothNull = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18'
    });
    const draftTimed = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '21:00'
    });

    const timedExisting = await createConcert(
      createMockConcertsClient({
        events: [nightRow],
        concerts: [timedJustice]
      }).client,
      {
        eventId: nightRow.id,
        artist: 'Justice',
        date: '2026-08-18'
      }
    );

    expect(bothNull.outcome).toBe(CONCERT_IDENTITY.needsChoice);
    expect(draftTimed.outcome).toBe(CONCERT_IDENTITY.needsChoice);
    expect(timedExisting.outcome).toBe(CONCERT_IDENTITY.needsChoice);
    expect(bothNull.data?.id).toBe(untimed.id);
    expect(concertInserts).toHaveLength(0);
  });

  it('writes draft time on confirmed attach when existing time is null', async () => {
    const untimed: ConcertRecord = { ...timedJustice, time: null };
    const { client, concertInserts, concertUpdates } = createMockConcertsClient({
      events: [nightRow],
      concerts: [untimed]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '21:00',
      confirm: 'attach'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(result.data?.id).toBe(untimed.id);
    expect(result.data?.time).toBe('21:00');
    expect(concertInserts).toHaveLength(0);
    expect(concertUpdates).toEqual([{ time: '21:00' }]);
  });

  it('attaches a timed match when the stored artist has surrounding whitespace', async () => {
    const padded: ConcertRecord = { ...timedJustice, artist: '  Justice  ' };
    const { client, concertInserts } = createMockConcertsClient({
      events: [nightRow],
      concerts: [padded]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(result.data?.id).toBe(padded.id);
    expect(concertInserts).toHaveLength(0);
  });

  it('maps a unique-guard violation on attach time write to attached, not persist_failed', async () => {
    const untimed: ConcertRecord = {
      ...timedJustice,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      time: null
    };
    const timed = { ...timedJustice, time: '21:00' };
    const { client, concertInserts } = createMockConcertsClient({
      events: [nightRow],
      concerts: [untimed, timed],
      concertUpdateError: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "concerts_owner_artist_date_time_idx"'
      }
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '21:00',
      confirm: 'attach'
    });

    expect(result.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(result.error).toBeNull();
    expect(result.data?.id).toBe(timed.id);
    expect(result.error?.ruleId).not.toBe('persist_failed');
    expect(concertInserts).toHaveLength(0);
  });

  it('inserts a second row when the user confirms create after needs_choice', async () => {
    const untimed: ConcertRecord = { ...timedJustice, time: null };
    const { client, concertInserts, concerts } = createMockConcertsClient({
      events: [nightRow],
      concerts: [untimed]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      confirm: 'create'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.created);
    expect(result.data?.id).not.toBe(untimed.id);
    expect(concertInserts).toHaveLength(1);
    expect(concerts).toHaveLength(2);
  });

  it('creates when the same artist and date have different clock times', async () => {
    const { client, concertInserts, concerts } = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '21:00'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.created);
    expect(result.data?.id).not.toBe(timedJustice.id);
    expect(concertInserts).toHaveLength(1);
    expect(concerts).toHaveLength(2);
  });

  it('maps a unique-guard violation to attached or impossible_place, not persist_failed', async () => {
    const attached = await createConcert(
      createMockConcertsClient({
        events: [nightRow],
        concerts: [timedJustice],
        concertInsertError: {
          code: '23505',
          message: 'duplicate key value violates unique constraint "concerts_owner_artist_date_time_idx"'
        },
        missFirstIdentityLookup: true
      }).client,
      {
        eventId: nightRow.id,
        artist: 'Justice',
        date: '2026-08-18',
        time: '20:15'
      }
    );

    expect(attached.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(attached.error).toBeNull();
    expect(attached.data?.id).toBe(timedJustice.id);
    expect(attached.error?.ruleId).not.toBe('persist_failed');

    const refused = await createConcert(
      createMockConcertsClient({
        events: [nightRow, parisNightRow],
        concerts: [timedJustice],
        concertInsertError: {
          code: '23505',
          message: 'duplicate key value violates unique constraint "concerts_owner_artist_date_time_idx"'
        },
        missFirstIdentityLookup: true
      }).client,
      {
        eventId: parisNightRow.id,
        artist: 'Justice',
        date: '2026-08-18',
        time: '20:15'
      }
    );

    expect(refused.outcome).toBe(CONCERT_IDENTITY.impossiblePlace);
    expect(refused.error?.ruleId).toBe(CONCERT_RULE.impossiblePlace);
    expect(refused.error?.ruleId).not.toBe('persist_failed');
  });

  it('does not leave a new Event when identity attaches or is refused', async () => {
    const { client, eventInserts, eventDeletes, concertInserts } = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice]
    });

    const attached = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      newEvent: {
        kind: 'single_night',
        venue: 'Club',
        name: 'Leftover Night',
        startDate: '2026-08-18',
        place: 'Berlin'
      }
    });

    expect(attached.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(eventInserts).toHaveLength(0);
    expect(eventDeletes).toHaveLength(0);
    expect(concertInserts).toHaveLength(0);

    const racedMock = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice],
      concertInsertError: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "concerts_owner_artist_date_time_idx"'
      },
      missFirstIdentityLookup: true
    });
    const raced = await createConcert(racedMock.client, {
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      newEvent: {
        kind: 'single_night',
        venue: 'Club',
        name: 'Race Night',
        startDate: '2026-08-18',
        place: 'Berlin'
      }
    });

    expect(raced.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(raced.data?.event_id).toBe(nightRow.id);
    expect(racedMock.eventInserts).toHaveLength(1);
    expect(racedMock.eventDeletes).toEqual([
      { column: 'id', value: '33333333-3333-4333-8333-333333333333' }
    ]);
  });

  it('creates a named night Event and Concert in one save', async () => {
    const { client, eventInserts, concertInserts, attendanceInserts } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-10',
      newEvent: {
        kind: 'single_night',
        venue: 'Club',
        name: 'Club Night',
        startDate: '2026-08-10',
        place: 'Berlin'
      }
    });

    expect(result.error).toBeNull();
    expect(result.data?.event_id).toBe('33333333-3333-4333-8333-333333333333');
    expect(result.data?.place).toBe('Berlin');
    expect(eventInserts[0]).toMatchObject({
      kind: 'single_night',
      name: 'Club Night',
      start_date: '2026-08-10',
      end_date: '2026-08-10',
      place: 'Berlin'
    });
    expect(concertInserts[0]).toMatchObject({
      artist: 'Justice',
      date: '2026-08-10',
      place: 'Berlin'
    });
    expect(attendanceInserts).toHaveLength(1);
  });

  it('rejects a newEvent Concert date outside the Event range without persisting the Event', async () => {
    const { client, events, eventInserts, concertInserts, eventDeletes } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-19',
      newEvent: {
        kind: 'festival',
        name: 'Rock Week',
        startDate: '2026-08-20',
        endDate: '2026-08-22',
        place: 'Paris'
      }
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe(CONCERT_RULE.dateOutsideEvent);
    expect(result.error?.message).toContain(CONCERT_RULE_MESSAGE.dateOutsideEvent);
    expect(result.error?.message).toContain('20/08/2026');
    expect(result.error?.message).toContain('22/08/2026');
    expect(eventInserts).toHaveLength(0);
    expect(concertInserts).toHaveLength(0);
    expect(eventDeletes).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it('rejects inverted newEvent festival dates before a missing Concert date', async () => {
    const { client, eventInserts, concertInserts } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '',
      newEvent: {
        kind: 'festival',
        name: 'Bad Range',
        startDate: '2026-08-22',
        endDate: '2026-08-20',
        place: 'Paris'
      }
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe(EVENT_RULE.dateOrder);
    expect(result.error?.message).toBe(EVENT_RULE_MESSAGE.dateOrder);
    expect(eventInserts).toHaveLength(0);
    expect(concertInserts).toHaveLength(0);
  });

  it('rejects a newEvent single_night Concert date that does not match the Event date without persisting', async () => {
    const { client, events, eventInserts, concertInserts, eventDeletes } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-23',
      newEvent: {
        kind: 'single_night',
        venue: 'Club',
        name: 'Club Night',
        startDate: '2026-08-10',
        place: 'Berlin'
      }
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe(CONCERT_RULE.dateOutsideEvent);
    expect(concertInserts).toHaveLength(0);
    expect(eventInserts).toHaveLength(0);
    expect(eventDeletes).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it('auto-names a New night when the Event name is blank', async () => {
    const { client, concertInserts, eventInserts } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-10',
      newEvent: {
        kind: 'single_night',
        venue: 'Club',
        name: '  ',
        startDate: '2026-08-10',
        place: 'Berlin'
      }
    });

    expect(result.error).toBeNull();
    expect(result.data?.place).toBe('Berlin');
    expect(eventInserts[0]).toMatchObject({
      name: 'Concerts on 10/08/2026 at Club, Berlin'
    });
    expect(concertInserts).toHaveLength(1);
  });

  it('auto-names a New night with venue then city when Stage is filled', async () => {
    const { client, eventInserts } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-21',
      stageName: 'Olympia',
      newEvent: {
        kind: 'single_night',
        name: '',
        startDate: '2026-08-21',
        place: 'Paris'
      }
    });

    expect(result.error).toBeNull();
    expect(eventInserts[0]).toMatchObject({
      name: 'Concerts on 21/08/2026 at Olympia, Paris'
    });
  });

  it('returns persist_failed when concert insert fails and keeps an existing Event', async () => {
    const { client, events, eventDeletes } = createMockConcertsClient({
      events: [nightRow],
      concertInsertError: { message: 'insert denied' }
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18'
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe('persist_failed');
    expect(result.error?.message).toBe('insert denied');
    expect(eventDeletes).toHaveLength(0);
    expect(events.map(event => event.id)).toEqual([nightRow.id]);
  });

  it('rolls back a newly created Event when concert insert fails', async () => {
    const { client, events, eventInserts, eventDeletes } = createMockConcertsClient({
      concertInsertError: { message: 'insert denied' }
    });

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-10',
      newEvent: {
        kind: 'single_night',
        venue: 'Club',
        name: 'Club Night',
        startDate: '2026-08-10',
        place: 'Berlin'
      }
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe('persist_failed');
    expect(result.error?.message).toBe('insert denied');
    expect(eventInserts).toHaveLength(1);
    expect(eventDeletes).toEqual([
      { column: 'id', value: '33333333-3333-4333-8333-333333333333' }
    ]);
    expect(events).toHaveLength(0);
  });

  it('names a transparent single_night from the Concert date, optional venue, and city', () => {
    expect(transparentSingleNightName('2026-08-18', 'Berlin')).toBe(
      'Concerts on 18/08/2026 at Berlin'
    );
    expect(transparentSingleNightName('2026-08-18', 'Paris', 'Olympia')).toBe(
      'Concerts on 18/08/2026 at Olympia, Paris'
    );
  });

  it('creates a transparent single_night Event and Concert with past Attendance attended', async () => {
    const { client, eventInserts, concertInserts, attendanceInserts } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-10',
      place: 'Berlin',
      stageName: 'Club'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.created);
    expect(result.data?.artist).toBe('Justice');
    expect(result.data?.date).toBe('2026-08-10');
    expect(result.data?.place).toBe('Berlin');
    expect(result.data?.stage_name).toBe('Club');
    expect(eventInserts[0]).toMatchObject({
      kind: 'single_night',
      name: 'Concerts on 10/08/2026 at Club, Berlin',
      start_date: '2026-08-10',
      end_date: '2026-08-10',
      place: 'Berlin'
    });
    expect(concertInserts[0]).toMatchObject({
      artist: 'Justice',
      date: '2026-08-10',
      place: 'Berlin'
    });
    expect(attendanceInserts[0]).toMatchObject({
      concert_id: result.data?.id,
      status: ATTENDANCE_STATUS.attended
    });
  });

  it('defaults owner Attendance to going when the transparent Concert is still future', async () => {
    const { client, attendanceInserts } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2099-12-01',
      place: 'Lyon',
      stageName: 'Club',
      time: '21:00'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.created);
    expect(attendanceInserts[0]).toMatchObject({
      concert_id: result.data?.id,
      status: ATTENDANCE_STATUS.going
    });
  });

  it('rolls back the new Concert and Event when transparent Attendance insert fails', async () => {
    const {
      client,
      events,
      concerts,
      eventInserts,
      concertInserts,
      concertDeletes,
      eventDeletes,
      attendanceInserts
    } = createMockConcertsClient({
      attendanceInsertError: { message: 'attendance insert denied' }
    });

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-10',
      place: 'Berlin',
      stageName: 'Club'
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe('persist_failed');
    expect(result.error?.message).toBe('attendance insert denied');
    expect(eventInserts).toHaveLength(1);
    expect(concertInserts).toHaveLength(1);
    expect(attendanceInserts).toHaveLength(1);
    expect(concertDeletes).toEqual([
      { column: 'id', value: '44444444-4444-4444-8444-000000000000' }
    ]);
    expect(eventDeletes).toEqual([
      { column: 'id', value: '33333333-3333-4333-8333-333333333333' }
    ]);
    expect(concerts).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it('does not apply owner Attendance default when identity attaches on the transparent path', async () => {
    const { client, eventInserts, concertInserts, attendanceInserts } = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice]
    });

    const attached = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      place: 'Berlin',
      stageName: NIGHT_VENUE
    });

    expect(attached.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(attached.data?.event_id).toBe(nightRow.id);
    expect(eventInserts).toHaveLength(0);
    expect(concertInserts).toHaveLength(0);
    expect(attendanceInserts).toHaveLength(0);
  });
});

describe('night venue', () => {
  it('refuses a transparent night without a Venue before any write', async () => {
    const { client, eventInserts, concertInserts } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-10',
      place: 'Berlin'
    });

    expect(result.error).toEqual({
      ruleId: CONCERT_RULE.requiredVenue,
      message: CONCERT_RULE_MESSAGE.requiredVenue
    });
    expect(eventInserts).toHaveLength(0);
    expect(concertInserts).toHaveLength(0);
  });

  it('refuses a New night without a Venue before any write', async () => {
    const { client, eventInserts } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-10',
      newEvent: { kind: 'single_night', name: 'Club Night', startDate: '2026-08-10', place: 'Berlin' }
    });

    expect(result.error?.ruleId).toBe(CONCERT_RULE.requiredVenue);
    expect(eventInserts).toHaveLength(0);
  });

  it('creates the New night Venue as its only stage and puts the Concert there', async () => {
    const { client, stageInserts, concertInserts } = createMockConcertsClient();

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-10',
      newEvent: { kind: 'single_night', name: '', venue: 'Transbordeur', startDate: '2026-08-10', place: 'Villeurbanne' }
    });

    expect(result.error).toBeNull();
    expect(stageInserts).toEqual([
      { event_id: '33333333-3333-4333-8333-333333333333', name: 'Transbordeur' }
    ]);
    expect(concertInserts[0]).toMatchObject({ stage_name: 'Transbordeur', place: 'Villeurbanne' });
  });

  it('keeps the night Venue on an existing night even when another stage name is typed', async () => {
    const { client, stageInserts, concertInserts } = createMockConcertsClient({
      events: [nightRow]
    });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      stageName: 'Somewhere else'
    });

    expect(result.error).toBeNull();
    expect(stageInserts).toHaveLength(0);
    expect(concertInserts[0]).toMatchObject({ stage_id: nightVenueId(nightRow.id), stage_name: NIGHT_VENUE });
  });

  it('compares the inherited City without case or extra spaces', async () => {
    const { client } = createMockConcertsClient({ events: [nightRow] });

    const result = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Justice',
      date: '2026-08-18',
      place: '  berlin '
    });

    expect(result.error).toBeNull();
    expect(result.data?.place).toBe('Berlin');
  });

  it('maps the venue-in-City refusal from the database', async () => {
    const { client } = createMockConcertsClient({
      concertInsertError: {
        code: 'P0001',
        message: 'Bataclan is a Venue in Paris. Choose Paris as the City and Bataclan as the Venue.'
      }
    });

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-10',
      newEvent: { kind: 'single_night', name: 'x', venue: 'Bataclan', startDate: '2026-08-10', place: 'Paris' }
    });

    expect(result.error?.ruleId).toBe(EVENT_RULE.requiredPlace);
    expect(result.error?.message).toMatch(/Bataclan is a Venue in Paris/);
  });
});

describe('updateConcert and deleteConcert', () => {
  const olympia: EventStageRecord = {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    event_id: nightRow.id,
    name: 'Olympia'
  };
  const valley: EventStageRecord = {
    id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    event_id: nightRow.id,
    name: 'Valley'
  };
  const stagedJustice: ConcertRecord = {
    ...timedJustice,
    stage_id: olympia.id,
    stage_name: 'Olympia'
  };

  it('saves owner notes and never writes event_id', async () => {
    const existing: ConcertRecord = {
      ...timedJustice,
      notes: null
    };
    const { client, concertUpdates, events } = createMockConcertsClient({
      events: [nightRow],
      concerts: [existing]
    });

    const result = await updateConcert(client, {
      concertId: existing.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      notes: '  Back of the room.  '
    });

    expect(result.error).toBeNull();
    expect(result.data?.notes).toBe('Back of the room.');
    expect(result.data?.event_id).toBe(nightRow.id);
    expect(concertUpdates[0]).toMatchObject({
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      place: 'Berlin',
      notes: 'Back of the room.'
    });
    expect(concertUpdates[0]).not.toHaveProperty('event_id');
    expect(events).toHaveLength(1);
  });

  it('keeps Stage or Scene when the edit omits both stage fields', async () => {
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow],
      concerts: [stagedJustice],
      stages: [olympia]
    });

    const result = await updateConcert(client, {
      concertId: stagedJustice.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      notes: 'Back of the room.'
    });

    expect(result.error).toBeNull();
    expect(result.data?.stage_id).toBe(olympia.id);
    expect(result.data?.stage_name).toBe('Olympia');
    expect(concertUpdates[0]).toMatchObject({
      stage_id: olympia.id,
      stage_name: 'Olympia'
    });
  });

  it('keeps the same stage_id when the sheet resubmits the current Stage or Scene name', async () => {
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow],
      concerts: [stagedJustice],
      stages: [olympia]
    });

    const result = await updateConcert(client, {
      concertId: stagedJustice.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      notes: 'Back of the room.',
      stageName: 'Olympia'
    });

    expect(result.error).toBeNull();
    expect(result.data?.stage_id).toBe(olympia.id);
    expect(result.data?.stage_name).toBe('Olympia');
    expect(concertUpdates[0]).toMatchObject({
      stage_id: olympia.id,
      stage_name: 'Olympia'
    });
  });

  const festivalOlympia: EventStageRecord = { ...olympia, event_id: festivalRow.id };
  const festivalValley: EventStageRecord = { ...valley, event_id: festivalRow.id };
  const festivalJustice: ConcertRecord = {
    ...stagedJustice,
    event_id: festivalRow.id,
    date: '2026-08-20',
    place: 'Paris'
  };

  it('renames Stage or Scene from a typed name even when the Concert already has stage_id', async () => {
    const { client, concertUpdates } = createMockConcertsClient({
      events: [festivalRow],
      concerts: [festivalJustice],
      stages: [festivalOlympia]
    });

    const result = await updateConcert(client, {
      concertId: festivalJustice.id,
      artist: 'Justice',
      date: '2026-08-20',
      time: '20:15',
      stageName: 'Bataclan'
    });

    expect(result.error).toBeNull();
    expect(result.data?.stage_name).toBe('Bataclan');
    expect(result.data?.stage_id).toBeTruthy();
    expect(result.data?.stage_id).not.toBe(festivalOlympia.id);
    expect(concertUpdates[0]).toMatchObject({ stage_name: 'Bataclan' });
    expect(concertUpdates[0]?.stage_id).not.toBe(festivalOlympia.id);
  });

  it('clears Stage or Scene when the sheet submits an empty name', async () => {
    const clearedSetup = createMockConcertsClient({
      events: [festivalRow],
      concerts: [festivalJustice],
      stages: [festivalOlympia]
    });

    const cleared = await updateConcert(clearedSetup.client, {
      concertId: festivalJustice.id,
      artist: 'Justice',
      date: '2026-08-20',
      time: '20:15',
      stageName: null
    });

    expect(cleared.error).toBeNull();
    expect(cleared.data?.stage_id).toBeNull();
    expect(cleared.data?.stage_name).toBeNull();
    expect(clearedSetup.concertUpdates[0]).toMatchObject({
      stage_id: null,
      stage_name: null
    });

    const blankedSetup = createMockConcertsClient({
      events: [festivalRow],
      concerts: [festivalJustice],
      stages: [festivalOlympia]
    });
    const blanked = await updateConcert(blankedSetup.client, {
      concertId: festivalJustice.id,
      artist: 'Justice',
      date: '2026-08-20',
      time: '20:15',
      stageName: '  '
    });

    expect(blanked.error).toBeNull();
    expect(blanked.data?.stage_id).toBeNull();
    expect(blanked.data?.stage_name).toBeNull();
  });

  it('clears or changes Stage or Scene from an explicit stageId without a typed name', async () => {
    const { client, concertUpdates } = createMockConcertsClient({
      events: [festivalRow],
      concerts: [festivalJustice],
      stages: [festivalOlympia, festivalValley]
    });

    const moved = await updateConcert(client, {
      concertId: festivalJustice.id,
      artist: 'Justice',
      date: '2026-08-20',
      time: '20:15',
      stageId: festivalValley.id
    });

    expect(moved.error).toBeNull();
    expect(moved.data?.stage_id).toBe(festivalValley.id);
    expect(moved.data?.stage_name).toBe('Valley');

    const cleared = await updateConcert(client, {
      concertId: festivalJustice.id,
      artist: 'Justice',
      date: '2026-08-20',
      time: '20:15',
      stageId: null
    });

    expect(cleared.error).toBeNull();
    expect(cleared.data?.stage_id).toBeNull();
    expect(cleared.data?.stage_name).toBeNull();
    expect(concertUpdates[1]).toMatchObject({
      stage_id: null,
      stage_name: null
    });
  });

  it('keeps the night Venue when the sheet submits an empty stage', async () => {
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice]
    });

    const result = await updateConcert(client, {
      concertId: timedJustice.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      stageName: null
    });

    expect(result.error).toBeNull();
    expect(concertUpdates[0]).toMatchObject({ stage_id: nightVenueId(nightRow.id), stage_name: NIGHT_VENUE });
  });

  it('uses the submitted Stage or Scene for identity, not the inherited stage_id', async () => {
    const other: ConcertRecord = {
      ...timedJustice,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      artist: 'Local Band',
      stage_id: valley.id,
      stage_name: 'Valley'
    };
    const { client, concertUpdates, concerts } = createMockConcertsClient({
      events: [nightRow],
      concerts: [stagedJustice, other],
      stages: [olympia, valley]
    });

    const result = await updateConcert(client, {
      concertId: other.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      stageName: 'Olympia'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(result.data?.id).toBe(stagedJustice.id);
    expect(result.data?.stage_id).toBe(olympia.id);
    expect(result.data?.stage_name).toBe('Olympia');
    expect(concertUpdates).toHaveLength(0);
    expect(concerts.find(concert => concert.id === other.id)).toMatchObject({
      artist: 'Local Band',
      stage_id: valley.id,
      stage_name: 'Valley'
    });
  });

  it('saves notes on a duplicate untimed Concert without treating self as a collision', async () => {
    const first: ConcertRecord = { ...timedJustice, time: null, notes: null };
    const second: ConcertRecord = {
      ...timedJustice,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      time: null,
      notes: null
    };
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow],
      concerts: [first, second]
    });

    const result = await updateConcert(client, {
      concertId: first.id,
      artist: 'Justice',
      date: '2026-08-18',
      notes: 'Back of the room.'
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBeNull();
    expect(result.data?.id).toBe(first.id);
    expect(result.data?.notes).toBe('Back of the room.');
    expect(concertUpdates).toHaveLength(1);
  });

  it('returns attached for a timed edit collision at the same Place and does not mutate', async () => {
    const other: ConcertRecord = {
      ...timedJustice,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      artist: 'Local Band',
      time: '18:00'
    };
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice, other]
    });

    const result = await updateConcert(client, {
      concertId: other.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15'
    });

    expect(result.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(result.error).toBeNull();
    expect(result.data?.id).toBe(timedJustice.id);
    expect(concertUpdates).toHaveLength(0);
  });

  it('returns impossible_place for a timed edit collision at a different Place', async () => {
    const other: ConcertRecord = {
      ...timedJustice,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      event_id: parisNightRow.id,
      artist: 'Local Band',
      time: '18:00',
      place: 'Paris'
    };
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow, parisNightRow],
      concerts: [timedJustice, other]
    });

    const result = await updateConcert(client, {
      concertId: other.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15'
    });

    expect(result.outcome).toBe(CONCERT_IDENTITY.impossiblePlace);
    expect(result.error?.ruleId).toBe(CONCERT_RULE.impossiblePlace);
    expect(concertUpdates).toHaveLength(0);
  });

  it('returns needs_choice for an untimed edit collision and mutates only after confirm create', async () => {
    const existing: ConcertRecord = { ...timedJustice, time: null };
    const other: ConcertRecord = {
      ...timedJustice,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      artist: 'Local Band',
      time: null
    };
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow],
      concerts: [existing, other]
    });

    const blocked = await updateConcert(client, {
      concertId: other.id,
      artist: 'Justice',
      date: '2026-08-18'
    });

    expect(blocked.outcome).toBe(CONCERT_IDENTITY.needsChoice);
    expect(blocked.error).toBeNull();
    expect(blocked.data?.id).toBe(existing.id);
    expect(concertUpdates).toHaveLength(0);

    const created = await updateConcert(client, {
      concertId: other.id,
      artist: 'Justice',
      date: '2026-08-18',
      confirm: 'create'
    });

    expect(created.error).toBeNull();
    expect(created.outcome).toBeNull();
    expect(created.data?.id).toBe(other.id);
    expect(created.data?.artist).toBe('Justice');
    expect(concertUpdates).toHaveLength(1);
  });

  it('attaches an untimed edit collision to the existing Concert', async () => {
    const existing: ConcertRecord = { ...timedJustice, time: null };
    const other: ConcertRecord = {
      ...timedJustice,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      artist: 'Local Band',
      time: null
    };
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow],
      concerts: [existing, other]
    });

    const result = await updateConcert(client, {
      concertId: other.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '21:00',
      confirm: 'attach'
    });

    expect(result.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(result.error).toBeNull();
    expect(result.data?.id).toBe(existing.id);
    expect(result.data?.time).toBe('21:00');
    expect(concertUpdates).toEqual([{ time: '21:00' }]);
  });

  it('maps a unique-guard violation on edit to attached, not persist_failed', async () => {
    const other: ConcertRecord = {
      ...timedJustice,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      artist: 'Local Band',
      time: '18:00'
    };
    const { client } = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice, other],
      concertUpdateError: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "concerts_owner_artist_date_time_idx"'
      },
      missFirstIdentityLookup: true
    });

    const result = await updateConcert(client, {
      concertId: other.id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15'
    });

    expect(result.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(result.error).toBeNull();
    expect(result.data?.id).toBe(timedJustice.id);
    expect(result.error?.ruleId).not.toBe('persist_failed');
  });

  it('moves and updates the final date in one write for a different-night Event', async () => {
    const laterNight: EventRecord = {
      ...otherNightRow,
      start_date: '2026-08-19',
      end_date: '2026-08-19'
    };
    const existing: ConcertRecord = {
      ...timedJustice,
      notes: 'Back of the room.'
    };
    const { client, concertUpdates, concertInserts } = createMockConcertsClient({
      events: [nightRow, laterNight],
      concerts: [existing]
    });

    const result = await updateConcert(client, {
      concertId: existing.id,
      artist: 'Justice',
      date: '2026-08-19',
      time: '20:15',
      notes: 'Back of the room.',
      eventId: laterNight.id
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBeNull();
    expect(result.data?.id).toBe(existing.id);
    expect(result.data?.event_id).toBe(laterNight.id);
    expect(result.data?.date).toBe('2026-08-19');
    expect(result.data?.notes).toBe('Back of the room.');
    expect(concertInserts).toHaveLength(0);
    expect(concertUpdates).toHaveLength(1);
    expect(concertUpdates[0]).toMatchObject({
      event_id: laterNight.id,
      date: '2026-08-19',
      artist: 'Justice',
      notes: 'Back of the room.'
    });
  });

  it('does not reparent when identity needs a choice on the final Event', async () => {
    const laterNight: EventRecord = {
      ...otherNightRow,
      start_date: '2026-08-19',
      end_date: '2026-08-19'
    };
    const existing: ConcertRecord = {
      ...timedJustice,
      artist: 'Local Band',
      notes: 'Keep me here.'
    };
    const collision: ConcertRecord = {
      ...timedJustice,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      event_id: laterNight.id,
      artist: 'Justice',
      date: '2026-08-19',
      time: null,
      place: 'Berlin'
    };
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow, laterNight],
      concerts: [existing, collision]
    });

    const blocked = await updateConcert(client, {
      concertId: existing.id,
      artist: 'Justice',
      date: '2026-08-19',
      notes: 'Would have moved.',
      eventId: laterNight.id
    });

    expect(blocked.outcome).toBe(CONCERT_IDENTITY.needsChoice);
    expect(blocked.error).toBeNull();
    expect(blocked.data?.id).toBe(collision.id);
    expect(concertUpdates).toHaveLength(0);
    expect(existing.event_id).toBe(nightRow.id);
  });

  it('rejects a target Event the owner cannot see when eventId is set', async () => {
    const strangerNight: EventRecord = {
      id: '77777777-7777-4777-8777-777777777777',
      owner_id: 'owner-2',
      kind: 'single_night',
      name: 'Stolen Night',
      start_date: '2026-08-18',
      end_date: '2026-08-18',
      place: 'Berlin'
    };
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice]
    });

    const missing = await updateConcert(client, {
      concertId: timedJustice.id,
      artist: 'Justice',
      date: '2026-08-18',
      eventId: strangerNight.id
    });

    expect(missing.data).toBeNull();
    expect(missing.error?.ruleId).toBe(CONCERT_RULE.requiredEvent);
    expect(concertUpdates).toHaveLength(0);

    const { client: visibleStranger, concertUpdates: strangerUpdates } = createMockConcertsClient({
      events: [nightRow, strangerNight],
      concerts: [timedJustice]
    });

    const unowned = await updateConcert(visibleStranger, {
      concertId: timedJustice.id,
      artist: 'Justice',
      date: '2026-08-18',
      eventId: strangerNight.id
    });

    expect(unowned.data).toBeNull();
    expect(unowned.error?.ruleId).toBe('ownership');
    expect(strangerUpdates).toHaveLength(0);
  });

  it('deletes a concert and its attendance while leaving the Event', async () => {
    const existing: ConcertRecord = { ...timedJustice, notes: 'Private memory' };
    const { client, concerts, events, attendanceRows, concertDeletes, eventDeletes } = createMockConcertsClient({
      events: [nightRow],
      concerts: [existing]
    });

    attendanceRows.push({
      id: 'dddddddd-dddd-4ddd-8ddd-000000000001',
      user_id: 'owner-1',
      concert_id: existing.id,
      status: ATTENDANCE_STATUS.attended
    });

    const listedBefore = await listConcertsForEvent(client, nightRow.id);
    expect(listedBefore.data).toHaveLength(1);

    const result = await deleteConcert(client, existing.id);

    expect(result.error).toBeNull();
    expect(result.data?.id).toBe(existing.id);
    expect(result.data?.event_id).toBe(nightRow.id);
    expect(concerts).toHaveLength(0);
    expect(attendanceRows).toHaveLength(0);
    expect(events).toHaveLength(1);
    expect(events[0]?.id).toBe(nightRow.id);
    expect(concertDeletes).toEqual([{ column: 'id', value: existing.id }]);
    expect(eventDeletes).toHaveLength(0);

    const listedAfter = await listConcertsForEvent(client, nightRow.id);
    expect(listedAfter.data).toHaveLength(0);
  });

  it('blocks add, edit, move, and delete when the acting User is a member', async () => {
    const membership: EventMemberRecord = {
      id: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
      event_id: nightRow.id,
      user_id: 'joiner-1'
    };
    const { client, concertInserts, concertUpdates, concertDeletes } = createMockConcertsClient({
      events: [nightRow, otherNightRow],
      concerts: [timedJustice],
      members: [membership]
    });

    const created = await createConcert(client, {
      eventId: nightRow.id,
      artist: 'Fontaines D.C.',
      date: '2026-08-18'
    });
    expect(created.data).toBeNull();
    expect(created.error?.ruleId).toBe(EVENT_RULE.ownership);
    expect(concertInserts).toHaveLength(0);

    const updated = await updateConcert(client, {
      concertId: timedJustice.id,
      artist: 'Justice',
      date: '2026-08-18',
      notes: 'Stolen note'
    });
    expect(updated.data).toBeNull();
    expect(updated.error?.ruleId).toBe(EVENT_RULE.ownership);
    expect(concertUpdates).toHaveLength(0);

    const moved = await moveConcert(client, {
      concertId: timedJustice.id,
      targetEventId: otherNightRow.id
    });
    expect(moved.data).toBeNull();
    expect(moved.error?.ruleId).toBe(EVENT_RULE.ownership);
    expect(concertUpdates).toHaveLength(0);

    const deleted = await deleteConcert(client, timedJustice.id);
    expect(deleted.data).toBeNull();
    expect(deleted.error?.ruleId).toBe(EVENT_RULE.ownership);
    expect(concertDeletes).toHaveLength(0);
  });
});

describe('moveConcert', () => {
  const strangerNight: EventRecord = {
    id: '77777777-7777-4777-8777-777777777777',
    owner_id: 'owner-2',
    kind: 'single_night',
    name: 'Stolen Night',
    start_date: '2026-08-18',
    end_date: '2026-08-18',
    place: 'Berlin'
  };

  it('updates event_id on the same row and keeps notes and Attendance', async () => {
    const existing: ConcertRecord = {
      ...timedJustice,
      notes: 'Back of the room.'
    };
    const sibling: ConcertRecord = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      event_id: nightRow.id,
      owner_id: nightRow.owner_id,
      artist: 'Fontaines D.C.',
      date: '2026-08-18',
      time: '22:00',
      place: 'Berlin'
    };
    const { client, concerts, events, concertInserts, concertUpdates, attendanceRows }
      = createMockConcertsClient({
        events: [nightRow, otherNightRow],
        concerts: [existing, sibling]
      });

    attendanceRows.push({
      id: 'dddddddd-dddd-4ddd-8ddd-000000000001',
      user_id: 'owner-1',
      concert_id: existing.id,
      status: ATTENDANCE_STATUS.attended
    });

    const result = await moveConcert(client, {
      concertId: existing.id,
      targetEventId: otherNightRow.id
    });

    expect(result.error).toBeNull();
    expect(result.data?.id).toBe(existing.id);
    expect(result.data?.event_id).toBe(otherNightRow.id);
    expect(result.data?.notes).toBe('Back of the room.');
    expect(concerts).toHaveLength(2);
    expect(concerts.filter(concert => concert.id === existing.id)).toHaveLength(1);
    expect(concertInserts).toHaveLength(0);
    expect(concertUpdates).toHaveLength(1);
    expect(concertUpdates[0]).toMatchObject({
      event_id: otherNightRow.id
    });
    expect(concertUpdates[0]).not.toHaveProperty('artist');
    expect(concertUpdates[0]).not.toHaveProperty('notes');
    expect(attendanceRows).toEqual([
      expect.objectContaining({ concert_id: existing.id, status: ATTENDANCE_STATUS.attended })
    ]);
    expect(events.map(event => event.id)).toEqual([nightRow.id, otherNightRow.id]);

    const sourceBill = await listConcertsForEvent(client, nightRow.id);
    expect(sourceBill.data?.map(concert => concert.artist)).toEqual(['Fontaines D.C.']);
    const targetBill = await listConcertsForEvent(client, otherNightRow.id);
    expect(targetBill.data?.map(concert => concert.artist)).toEqual(['Justice']);
  });

  it('leaves the source Event with zero Concerts when the last one moves', async () => {
    const existing: ConcertRecord = { ...timedJustice, notes: 'Private memory' };
    const { client, concerts, events } = createMockConcertsClient({
      events: [nightRow, otherNightRow],
      concerts: [existing]
    });

    const result = await moveConcert(client, {
      concertId: existing.id,
      targetEventId: otherNightRow.id
    });

    expect(result.error).toBeNull();
    expect(concerts).toHaveLength(1);
    expect(concerts[0]?.event_id).toBe(otherNightRow.id);
    expect(events).toHaveLength(2);
    expect(events.find(event => event.id === nightRow.id)).toEqual(nightRow);

    const sourceBill = await listConcertsForEvent(client, nightRow.id);
    expect(sourceBill.data).toHaveLength(0);
  });

  it('allows two Concerts on the same date and Place on one Event', async () => {
    const first: ConcertRecord = { ...timedJustice };
    const second: ConcertRecord = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      event_id: otherNightRow.id,
      owner_id: otherNightRow.owner_id,
      artist: 'Fontaines D.C.',
      date: '2026-08-18',
      time: null,
      place: 'Berlin'
    };
    const { client, concerts } = createMockConcertsClient({
      events: [nightRow, otherNightRow],
      concerts: [first, second]
    });

    const result = await moveConcert(client, {
      concertId: second.id,
      targetEventId: nightRow.id
    });

    expect(result.error).toBeNull();
    const bill = await listConcertsForEvent(client, nightRow.id);
    expect(bill.data).toHaveLength(2);
    expect(bill.data?.every(concert => concert.date === '2026-08-18' && concert.place === 'Berlin')).toBe(true);
    expect(concerts.filter(concert => concert.event_id === nightRow.id)).toHaveLength(2);
  });

  it('is a no-op when the target is already the source Event', async () => {
    const { client, concertUpdates, concertInserts } = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice]
    });

    const result = await moveConcert(client, {
      concertId: timedJustice.id,
      targetEventId: nightRow.id
    });

    expect(result.error).toBeNull();
    expect(result.data?.event_id).toBe(nightRow.id);
    expect(concertUpdates).toHaveLength(0);
    expect(concertInserts).toHaveLength(0);
  });

  it('blocks a date outside the target Event and names the range', async () => {
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow, festivalRow],
      concerts: [timedJustice]
    });

    const result = await moveConcert(client, {
      concertId: timedJustice.id,
      targetEventId: festivalRow.id
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe(CONCERT_RULE.dateOutsideEvent);
    expect(result.error?.message).toBe(dateOutsideEventMessage(festivalRow));
    expect(concertUpdates).toHaveLength(0);
  });

  it('blocks a Place conflict when the target does not allow override', async () => {
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow, parisNightRow],
      concerts: [timedJustice]
    });

    const result = await moveConcert(client, {
      concertId: timedJustice.id,
      targetEventId: parisNightRow.id
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe(CONCERT_RULE.placeConflict);
    expect(result.error?.message).toBe(CONCERT_RULE_MESSAGE.placeConflict);
    expect(concertUpdates).toHaveLength(0);
  });

  it('allows a move onto a festival without a Stage and still rejects a foreign Stage id', async () => {
    const mainStage = {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      event_id: festivalRow.id,
      name: 'Main'
    };
    const inRange: ConcertRecord = {
      ...timedJustice,
      date: '2026-08-20',
      place: 'Paris'
    };
    const { client, concertUpdates } = createMockConcertsClient({
      events: [{ ...festivalRow, place: 'Paris' }, { ...otherNightRow, start_date: '2026-08-20', end_date: '2026-08-20', place: 'Paris' }],
      concerts: [{ ...inRange, event_id: otherNightRow.id }],
      stages: [mainStage]
    });

    const missing = await moveConcert(client, {
      concertId: inRange.id,
      targetEventId: festivalRow.id
    });

    expect(missing.error).toBeNull();
    expect(missing.data?.event_id).toBe(festivalRow.id);
    expect(missing.data?.stage_id).toBeNull();
    expect(concertUpdates).toHaveLength(1);

    const { client: foreignClient, concertUpdates: foreignUpdates } = createMockConcertsClient({
      events: [{ ...festivalRow, place: 'Paris' }, { ...otherNightRow, start_date: '2026-08-20', end_date: '2026-08-20', place: 'Paris' }],
      concerts: [{ ...inRange, event_id: otherNightRow.id }],
      stages: [mainStage]
    });

    const foreign = await moveConcert(foreignClient, {
      concertId: inRange.id,
      targetEventId: festivalRow.id,
      stageId: 'not-on-target'
    });

    expect(foreign.data).toBeNull();
    expect(foreign.error?.ruleId).toBe(CONCERT_RULE.stageNotOnEvent);
    expect(foreign.error?.message).toBe(CONCERT_RULE_MESSAGE.stageNotOnEvent);
    expect(foreignUpdates).toHaveLength(0);

    const { client: okClient } = createMockConcertsClient({
      events: [{ ...festivalRow, place: 'Paris' }, { ...otherNightRow, start_date: '2026-08-20', end_date: '2026-08-20', place: 'Paris' }],
      concerts: [{ ...inRange, event_id: otherNightRow.id }],
      stages: [mainStage]
    });

    const okMove = await moveConcert(okClient, {
      concertId: inRange.id,
      targetEventId: festivalRow.id,
      stageId: mainStage.id
    });

    expect(okMove.error).toBeNull();
    expect(okMove.data?.event_id).toBe(festivalRow.id);
    expect(okMove.data?.stage_id).toBe(mainStage.id);
  });

  it('writes a submitted stageName onto a Concert moved to a festival', async () => {
    const existing: ConcertRecord = { ...timedJustice, date: '2026-08-20', place: 'Paris' };
    const { client, concertUpdates } = createMockConcertsClient({
      events: [{ ...nightRow, start_date: '2026-08-20', end_date: '2026-08-20', place: 'Paris' }, festivalRow],
      concerts: [existing]
    });

    const result = await moveConcert(client, {
      concertId: existing.id,
      targetEventId: festivalRow.id,
      stageName: 'Marché Gare'
    });

    expect(result.error).toBeNull();
    expect(result.data?.stage_name).toBe('Marché Gare');
    expect(concertUpdates[0]).toMatchObject({
      event_id: festivalRow.id,
      stage_name: 'Marché Gare'
    });
  });

  it('puts a Concert moved onto another night at that night Venue', async () => {
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow, otherNightRow],
      concerts: [timedJustice],
      stages: [
        { id: 'venue-a', event_id: nightRow.id, name: 'Transbordeur' },
        { id: 'venue-b', event_id: otherNightRow.id, name: 'La Rayonne' }
      ]
    });

    const result = await moveConcert(client, {
      concertId: timedJustice.id,
      targetEventId: otherNightRow.id
    });

    expect(result.error).toBeNull();
    expect(concertUpdates[0]).toMatchObject({ event_id: otherNightRow.id, stage_id: 'venue-b', stage_name: 'La Rayonne' });
  });

  it('rejects a target Event the owner cannot see', async () => {
    const { client, concertUpdates } = createMockConcertsClient({
      events: [nightRow],
      concerts: [timedJustice]
    });

    const missing = await moveConcert(client, {
      concertId: timedJustice.id,
      targetEventId: strangerNight.id
    });

    expect(missing.data).toBeNull();
    expect(missing.error?.ruleId).toBe(CONCERT_RULE.requiredEvent);
    expect(concertUpdates).toHaveLength(0);

    const { client: visibleStranger, concertUpdates: strangerUpdates } = createMockConcertsClient({
      events: [nightRow, strangerNight],
      concerts: [timedJustice]
    });

    const unowned = await moveConcert(visibleStranger, {
      concertId: timedJustice.id,
      targetEventId: strangerNight.id
    });

    expect(unowned.data).toBeNull();
    expect(unowned.error?.ruleId).toBe(CONCERT_RULE.ownership);
    expect(strangerUpdates).toHaveLength(0);
  });
});

describe('concert date grouping', () => {
  it('groups consecutive same-day rows and shows day headers for festivals or 2+ concerts', () => {
    const friday: ConcertRecord = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: 'The Last Dinner Party',
      date: '2026-08-20',
      time: '20:15',
      place: 'Paris'
    };
    const fridayTwo: ConcertRecord = {
      ...friday,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      artist: 'Fontaines D.C.',
      time: '22:00'
    };
    const saturday: ConcertRecord = {
      ...friday,
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      artist: 'Justice',
      date: '2026-08-22',
      time: null
    };

    const groups = groupConcertsByDate([friday, fridayTwo, saturday]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.date).toBe('2026-08-20');
    expect(groups[0]?.concerts).toHaveLength(2);
    expect(groups[1]?.date).toBe('2026-08-22');
    expect(shouldShowDayHeaders(festivalRow, [friday])).toBe(true);
    expect(shouldShowDayHeaders(nightRow, [friday])).toBe(false);
    expect(shouldShowDayHeaders(nightRow, [friday, fridayTwo])).toBe(true);
    expect(isCompactBill([friday])).toBe(true);
    expect(isCompactBill([friday, fridayTwo])).toBe(false);
    expect(isCompactBill([])).toBe(false);
    expect(formatConcertMetaLine(friday)).toBe('20/08/2026 · Paris · 20:15');
    expect(formatConcertMetaLine(friday, 'Olympia')).toBe('20/08/2026 · Olympia, Paris · 20:15');
    expect(formatConcertMetaLine(saturday)).toBe('22/08/2026 · Paris');
    expect(eventNameDiffersFromArtist('Concerts on 20/08/2026 at Paris', 'The Last Dinner Party')).toBe(true);
    expect(eventNameDiffersFromArtist('Justice', 'justice')).toBe(false);
  });
});

describe('listConcertsForEvent and listOwnedConcerts', () => {
  it('lists concerts for an owned Event and the full owned log', async () => {
    const first: ConcertRecord = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: 'The Last Dinner Party',
      date: '2026-08-20',
      time: '20:15',
      place: 'Paris'
    };
    const second: ConcertRecord = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: 'Justice',
      date: '2026-08-22',
      time: null,
      place: 'Paris'
    };
    const other: ConcertRecord = {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      event_id: nightRow.id,
      owner_id: nightRow.owner_id,
      artist: 'Local Band',
      date: '2026-08-18',
      time: null,
      place: 'Berlin'
    };

    const { client } = createMockConcertsClient({
      events: [festivalRow, nightRow],
      concerts: [second, other, first]
    });

    const forEvent = await listConcertsForEvent(client, festivalRow.id);
    expect(forEvent.error).toBeNull();
    expect(forEvent.data?.map(concert => concert.artist)).toEqual([
      'The Last Dinner Party',
      'Justice'
    ]);

    const owned = await listOwnedConcerts(client);
    expect(owned.error).toBeNull();
    expect(owned.data).toHaveLength(3);
  });

  it('keeps at least one Concerts page visible when the Event list grows', () => {
    expect(nextEventsListWindowEnd(2, 1)).toBe(2);
    expect(nextEventsListWindowEnd(10, 0)).toBe(10);
    expect(nextEventsListWindowEnd(25, 0)).toBe(EVENTS_LIST_WINDOW);
    expect(nextEventsListWindowEnd(45, 40)).toBe(40);
    expect(nextEventsListWindowEnd(5, 20)).toBe(5);
  });

  it('lists concerts for a window of Event ids without loading the rest', async () => {
    expect(EVENTS_LIST_WINDOW).toBe(20);

    const first: ConcertRecord = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: 'The Last Dinner Party',
      date: '2026-08-20',
      time: '20:15',
      place: 'Paris'
    };
    const other: ConcertRecord = {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      event_id: nightRow.id,
      owner_id: nightRow.owner_id,
      artist: 'Local Band',
      date: '2026-08-18',
      time: null,
      place: 'Berlin'
    };

    const { client } = createMockConcertsClient({
      events: [festivalRow, nightRow],
      concerts: [first, other]
    });

    const empty = await listConcertsForEventIds(client, []);
    expect(empty.error).toBeNull();
    expect(empty.data).toEqual([]);

    const windowed = await listConcertsForEventIds(client, [festivalRow.id, '  ']);
    expect(windowed.error).toBeNull();
    expect(windowed.data?.map(concert => concert.artist)).toEqual(['The Last Dinner Party']);
  });

  it('lists concert ids and event ids for souvenir stats without requiring a window', async () => {
    const first: ConcertRecord = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: 'The Last Dinner Party',
      date: '2026-08-20',
      time: '20:15',
      place: 'Paris'
    };
    const other: ConcertRecord = {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      event_id: nightRow.id,
      owner_id: nightRow.owner_id,
      artist: 'Local Band',
      date: '2026-08-18',
      time: null,
      place: 'Berlin'
    };

    const { client } = createMockConcertsClient({
      events: [festivalRow, nightRow],
      concerts: [first, other]
    });

    const indexed = await listConcertEventIds(client);
    expect(indexed.error).toBeNull();
    expect(indexed.data).toEqual([
      { id: first.id, event_id: first.event_id, date: first.date, time: first.time },
      { id: other.id, event_id: other.event_id, date: other.date, time: other.time }
    ]);
  });

  it('normalizes blank concert time to null on the event-id index', async () => {
    const blankTime: ConcertRecord = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      event_id: nightRow.id,
      owner_id: nightRow.owner_id,
      artist: 'Untimed Band',
      date: '2026-08-19',
      time: '',
      place: 'Lyon'
    };

    const { client } = createMockConcertsClient({
      events: [nightRow],
      concerts: [blankTime]
    });

    const indexed = await listConcertEventIds(client);
    expect(indexed.error).toBeNull();
    expect(indexed.data).toEqual([
      { id: blankTime.id, event_id: blankTime.event_id, date: blankTime.date, time: null }
    ]);
  });
});

describe('concerts store and pages use domain helpers only', () => {
  it('keeps Concert queries in shared/domain and out of pages and the store', () => {
    const store = readFileSync(resolve(process.cwd(), 'app/stores/events.ts'), 'utf8');
    expect(store).toMatch(/updateConcert/);
    expect(store).toMatch(/deleteConcert/);
    expect(store).toMatch(/moveConcert/);
    expect(store).toMatch(/updateOwnedConcert/);
    expect(store).toMatch(/deleteOwnedConcert/);
    expect(store).toMatch(/moveOwnedConcert/);
    expect(store).toMatch(/createConcert|listOwnedConcerts|listConcertsForEvent/);
    expect(store).not.toMatch(/from\('concerts'\)/);
    expect(store).toMatch(/\{ data, error \}|return \{[\s\S]*data:[\s\S]*error:/);
    expect(store).toMatch(/finally/);
    expect(store).toMatch(/listedConcerts\.error|listed\.error/);
    expect(store).toMatch(/silent/);
    expect(store).toMatch(/outcome/);
    expect(store).toMatch(/ruleId/);

    const pageFiles = [
      'app/pages/concerts.vue',
      'app/pages/e/[id].vue',
      'app/pages/home.vue',
      'app/components/AppAddConcertSheet.vue',
      'app/components/AppGlassNav.vue',
      'app/components/AppEventCard.vue',
      'app/components/AppEventListControls.vue',
      'app/components/AppFilterConcertSheet.vue'
    ];

    for (const file of pageFiles) {
      const source = readFileSync(resolve(process.cwd(), file), 'utf8');
      expect(source).not.toMatch(/from\('concerts'\)/);
      expect(source).not.toMatch(/from\('events'\)/);
      if (!file.includes('AppAddConcertSheet')) {
        expect(source).not.toMatch(/shared\/domain/);
      }
    }

    const eventPage = readFileSync(resolve(process.cwd(), 'app/pages/e/[id].vue'), 'utf8');
    expect(eventPage).toMatch(/Add to this night/);
    expect(eventPage).toMatch(/Add to this festival/);
    expect(eventPage).toMatch(/cycleEventGoing/);
    expect(eventPage).toMatch(/Bill/);
    expect(eventPage).toMatch(/billLoadFailed/);
    expect(eventPage).toMatch(/concertId/);
    expect(eventPage).toMatch(/Edit /);
    expect(eventPage).not.toMatch(/label="Add concert"|label='Add concert'/);

    const concertsPage = readFileSync(resolve(process.cwd(), 'app/pages/concerts.vue'), 'utf8');
    expect(concertsPage).not.toMatch(/New night/);
    expect(concertsPage).not.toMatch(/New festival/);
    expect(concertsPage).toMatch(/openSheet|openAddSheet/);
    expect(concertsPage).toMatch(/AppEventCard/);
    expect(concertsPage).toMatch(/AppEventListControls/);
    expect(concertsPage).toMatch(/tab === 'past'/);
    expect(concertsPage).toMatch(/loadMoreEvents/);

    const eventCard = readFileSync(resolve(process.cwd(), 'app/components/AppEventCard.vue'), 'utf8');
    expect(eventCard).toMatch(/data-event-card/);
    expect(eventCard).toMatch(/isCompactBill/);
    expect(eventCard).toMatch(/formatConcertMetaLine/);
    expect(eventCard).toMatch(/cycleAttendance/);
    expect(eventCard).toMatch(/cycleEventGoing/);
    expect(eventCard).not.toMatch(/openSheet|concertId/);

    const sheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    expect(sheet).toMatch(/USlideover/);
    expect(sheet).toMatch(/side="bottom"/);
    expect(sheet).toMatch(/Add concert/);
    expect(sheet).toMatch(/Edit concert/);
    expect(sheet).toMatch(/Private\. Never on your public profile\./);
    expect(sheet).toMatch(/Add collaborator/);
    expect(sheet).toMatch(/Add another artist/);
    expect(sheet).toMatch(/isEdit/);
    expect(sheet).toMatch(/deleteOwnedConcert|confirmDelete/);
    expect(sheet).toMatch(/navigateTo\('\/e\/' \+/);
    expect(sheet).toMatch(/CONCERT_RULE_MESSAGE/);
    expect(sheet).toMatch(/needs_choice|pendingChoice/);
    expect(sheet).toMatch(/:disabled="pendingChoice"/);
    expect(sheet).toMatch(/label="Cancel"|label='Cancel'/);
    expect(sheet).toMatch(/requiredEvent/);
    expect(sheet).toMatch(/place: place\.value/);

    const app = readFileSync(resolve(process.cwd(), 'app/app.vue'), 'utf8');
    expect(app).toMatch(/AppAddConcertSheet/);
    expect(app).toMatch(/shouldOpenAddSheetOnKeydown/);

    const home = readFileSync(resolve(process.cwd(), 'app/pages/home.vue'), 'utf8');
    expect(home).toMatch(/openSheet|openAddSheet/);

    const nav = readFileSync(resolve(process.cwd(), 'app/components/AppGlassNav.vue'), 'utf8');
    expect(nav).toMatch(/openSheet|openAddSheet/);
  });

  it('keeps update, move, and delete success when the subsequent refresh fails', () => {
    const store = readFileSync(resolve(process.cwd(), 'app/stores/events.ts'), 'utf8');
    const updateFn = store.slice(
      store.indexOf('const updateOwnedConcert ='),
      store.indexOf('const moveOwnedConcert =')
    );
    expect(updateFn).toMatch(/applyOwnedConcert|upsertConcert/);
    expect(updateFn.search(/applyOwnedConcert|upsertConcert/)).toBeLessThan(
      updateFn.search(/reloadOwnedConcertState|listOwnedEvents/)
    );
    expect(updateFn).toMatch(/return mutationResult\(result\.data, null/);
    expect(updateFn).not.toMatch(/return await refreshConcertLists/);

    const moveFn = store.slice(
      store.indexOf('const moveOwnedConcert ='),
      store.indexOf('const deleteOwnedConcert =')
    );
    expect(moveFn).toMatch(/applyOwnedConcert|upsertConcert/);
    expect(moveFn.search(/applyOwnedConcert|upsertConcert/)).toBeLessThan(
      moveFn.search(/reloadOwnedConcertState|listOwnedEvents/)
    );
    expect(moveFn).toMatch(/return mutationResult\(result\.data, null/);
    expect(moveFn).not.toMatch(/return await refreshConcertLists/);

    const deleteFn = store.slice(
      store.indexOf('const deleteOwnedConcert ='),
      store.indexOf('const deleteOwnedEvent =')
    );
    expect(deleteFn).toMatch(/dropOwnedConcert|omitConcert/);
    expect(deleteFn.search(/dropOwnedConcert|omitConcert/)).toBeLessThan(
      deleteFn.search(/reloadOwnedConcertState|listOwnedEvents/)
    );
    expect(deleteFn).toMatch(/error: null/);
    expect(deleteFn).not.toMatch(/return \{ data: null, error: listed/);

    const deleteEventFn = store.slice(
      store.indexOf('const deleteOwnedEvent ='),
      store.indexOf('const cycleAttendance =')
    );
    expect(deleteEventFn).toMatch(/deleteEvent/);
    expect(deleteEventFn).toMatch(/error: null/);
    expect(deleteEventFn).toMatch(/reloadOwnedConcertState/);

    const sheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    const persist = sheet.slice(sheet.indexOf('const persist ='), sheet.indexOf('const dismissChoice ='));
    expect(persist).toMatch(/originalEventId/);
    expect(persist).toMatch(/editLoaded/);
    expect(persist).not.toMatch(/moveOwnedConcert/);
    const editBlock = persist.slice(
      persist.indexOf('isEdit.value && sheet.concertId'),
      persist.indexOf('createOwnedConcert')
    );
    expect(editBlock).toMatch(/updateOwnedConcert/);
    expect(editBlock).toMatch(/eventId: targetEventId/);
    expect(editBlock).toMatch(/decideAddConcertOutcome/);
    expect(editBlock.indexOf('updateOwnedConcert')).toBeLessThan(editBlock.indexOf('decideAddConcertOutcome'));
    expect(editBlock).toMatch(/settleAddConcertStep/);
    expect(editBlock).toMatch(/confirm/);
  });

  it('exports createEvent for New night/New festival Event rules', () => {
    expect(typeof createEvent).toBe('function');
  });
});

describe('concert Event rules', () => {
  const mainStage = {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    event_id: festivalRow.id,
    name: 'Main'
  };

  it('lets a Concert omit Stage or Scene even when the Event already has rows, and creates a typed name', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [festivalRow],
      stages: [mainStage]
    });

    const missing = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-20',
      eventId: festivalRow.id
    });

    expect(missing.error).toBeNull();
    expect(missing.data?.stage_id).toBeNull();
    expect(concertInserts).toHaveLength(1);

    const created = await createConcert(client, {
      artist: 'Phoenix',
      date: '2026-08-21',
      eventId: festivalRow.id,
      stageName: 'Valley'
    });

    expect(created.error).toBeNull();
    expect(created.data?.stage_id).toBeTruthy();
    expect(created.data?.stage_name).toBe('Valley');
  });

  it('does not invent a Stage when creating a festival with a typed stageName', async () => {
    const { client, concertInserts, eventInserts, stageInserts } = createMockConcertsClient();

    const created = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-20',
      stageName: 'test',
      newEvent: {
        kind: 'festival',
        name: 'Rock Week',
        startDate: '2026-08-20',
        endDate: '2026-08-22',
        place: 'Paris'
      }
    });

    expect(created.error).toBeNull();
    expect(created.data?.stage_id).toBeNull();
    expect(created.data?.stage_name).toBeNull();
    expect(eventInserts).toHaveLength(1);
    expect(concertInserts).toHaveLength(1);
    expect(concertInserts[0]).toMatchObject({ stage_id: null, stage_name: null });
    expect(stageInserts).toHaveLength(0);
  });

  it('does not require a Stage when the Event list is empty', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [festivalRow],
      stages: []
    });

    const created = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-20',
      eventId: festivalRow.id
    });

    expect(created.error).toBeNull();
    expect(created.data?.stage_id).toBeNull();
    expect(concertInserts[0]).toMatchObject({ stage_id: null });
  });

  it('rejects a Concert Place that conflicts with the Event when override is off', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [{ ...festivalRow, allow_place_override: false }]
    });

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-20',
      eventId: festivalRow.id,
      place: 'Lyon'
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe(CONCERT_RULE.placeConflict);
    expect(result.error?.message).toBe(CONCERT_RULE_MESSAGE.placeConflict);
    expect(concertInserts).toHaveLength(0);
  });

  it('allows a different Concert Place when Place-override is on', async () => {
    const { client, concertInserts } = createMockConcertsClient({
      events: [{ ...festivalRow, allow_place_override: true }]
    });

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-20',
      eventId: festivalRow.id,
      place: 'Lyon'
    });

    expect(result.error).toBeNull();
    expect(result.data?.place).toBe('Lyon');
    expect(concertInserts[0]).toMatchObject({ place: 'Lyon' });
  });

  it('blocks a Concert date outside the Event with the named copy plus the range', async () => {
    const { client } = createMockConcertsClient({
      events: [festivalRow]
    });

    const result = await createConcert(client, {
      artist: 'Justice',
      date: '2026-08-09',
      eventId: festivalRow.id
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe(CONCERT_RULE.dateOutsideEvent);
    expect(result.error?.message).toBe(dateOutsideEventMessage(festivalRow));
    expect(result.error?.message).toContain(CONCERT_RULE_MESSAGE.dateOutsideEvent);
    expect(result.error?.message).toContain('20/08/2026');
    expect(result.error?.message).toContain('22/08/2026');
  });
});

describe('multi-artist createConcert identity', () => {
  it('creates one Concert with ordered artists and a joined display cache', async () => {
    const { client, concertInserts, concertArtists } = createMockConcertsClient({
      events: [festivalRow]
    });

    const result = await createConcert(client, {
      artists: ['Cult of Luna', 'Julie Christmas'],
      date: '2026-08-20',
      time: '21:00',
      stageName: 'Main',
      eventId: festivalRow.id
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.created);
    expect(result.data?.artist).toBe('Cult of Luna and Julie Christmas');
    expect(result.data?.artists).toEqual(['Cult of Luna', 'Julie Christmas']);
    expect(concertInserts[0]).toMatchObject({
      artist: 'Cult of Luna and Julie Christmas',
      artist_identity_key: concertArtistIdentityKey(['Cult of Luna', 'Julie Christmas'])
    });
    expect(concertArtists.filter(row => row.concert_id === result.data?.id).map(row => row.name))
      .toEqual(['Cult of Luna', 'Julie Christmas']);
  });

  it('creates when artist sets differ at the same timed slot', async () => {
    const existing: ConcertRecord = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: 'Cult of Luna and Julie Christmas',
      artists: ['Cult of Luna', 'Julie Christmas'],
      artist_identity_key: concertArtistIdentityKey(['Cult of Luna', 'Julie Christmas']),
      date: '2026-08-20',
      time: '21:00',
      place: 'Paris',
      stage_name: 'Main'
    };

    const { client, concertInserts } = createMockConcertsClient({
      events: [festivalRow],
      concerts: [existing],
      stages: [{ id: 'main-1', event_id: festivalRow.id, name: 'Main' }]
    });

    const result = await createConcert(client, {
      artist: 'Cult of Luna',
      date: '2026-08-20',
      time: '21:00',
      stageName: 'Main',
      eventId: festivalRow.id
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.created);
    expect(concertInserts).toHaveLength(1);
    expect(result.data?.artists).toEqual(['Cult of Luna']);
  });

  it('attaches when the ordered artist set matches', async () => {
    const existing: ConcertRecord = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: 'Cult of Luna and Julie Christmas',
      artists: ['Cult of Luna', 'Julie Christmas'],
      artist_identity_key: concertArtistIdentityKey(['Cult of Luna', 'Julie Christmas']),
      date: '2026-08-20',
      time: '21:00',
      place: 'Paris',
      stage_name: 'Main'
    };

    const { client, concertInserts } = createMockConcertsClient({
      events: [festivalRow],
      concerts: [existing],
      stages: [{ id: 'main-1', event_id: festivalRow.id, name: 'Main' }]
    });

    const result = await createConcert(client, {
      artists: ['cult of luna', 'julie christmas'],
      date: '2026-08-20',
      time: '21:00',
      stageName: 'Main',
      eventId: festivalRow.id
    });

    expect(result.error).toBeNull();
    expect(result.outcome).toBe(CONCERT_IDENTITY.attached);
    expect(result.data?.id).toBe(existing.id);
    expect(concertInserts).toHaveLength(0);
  });

  it('restores previous junction when artist rewrite fails mid-replace', async () => {
    const existing: ConcertRecord = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: 'Cult of Luna',
      artists: ['Cult of Luna'],
      artist_identity_key: concertArtistIdentityKey(['Cult of Luna']),
      date: '2026-08-20',
      time: '21:00',
      place: 'Paris',
      stage_name: 'Main'
    };

    const { client, concerts, concertArtists, concertUpdates } = createMockConcertsClient({
      events: [festivalRow],
      concerts: [existing],
      stages: [{ id: 'main-1', event_id: festivalRow.id, name: 'Main' }],
      concertArtistInsertError: { message: 'junction insert failed' },
      concertArtistInsertFailCount: 1
    });

    const result = await updateConcert(client, {
      concertId: existing.id,
      artists: ['Cult of Luna', 'Julie Christmas'],
      date: '2026-08-20',
      time: '21:00',
      stageName: 'Main',
      eventId: festivalRow.id
    });

    expect(result.data).toBeNull();
    expect(result.error?.message).toMatch(/junction insert failed/);
    expect(concerts.find(row => row.id === existing.id)?.artist).toBe('Cult of Luna');
    expect(concertArtists.filter(row => row.concert_id === existing.id).map(row => row.name))
      .toEqual(['Cult of Luna']);
    expect(concertUpdates.some(row => row.artist === 'Cult of Luna and Julie Christmas')).toBe(false);
  });

  it('rejects duplicate artist names on one Concert', async () => {
    const { client } = createMockConcertsClient({ events: [festivalRow] });

    const result = await createConcert(client, {
      artists: ['Justice', 'justice'],
      date: '2026-08-20',
      eventId: festivalRow.id
    });

    expect(result.data).toBeNull();
    expect(result.error?.ruleId).toBe(CONCERT_RULE.duplicateArtists);
    expect(result.error?.message).toBe(CONCERT_RULE_MESSAGE.duplicateArtists);
  });
});

const concertIdFor = (index: number) => {
  return `aaaaaaaa-aaaa-4aaa-8aaa-${index.toString().padStart(12, '0')}`;
};

describe('concert hydrate without long id lists', () => {
  it('hydrates 626 Concerts without putting those ids in a query string', async () => {
    const concerts: ConcertRecord[] = Array.from({ length: 626 }, (_, index) => ({
      id: concertIdFor(index + 1),
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: `Artist ${index + 1}`,
      date: '2026-08-20',
      time: null,
      place: 'Paris',
      notes: index === 0 ? 'Owner memory' : null
    }));

    const { client, inCalls } = createMockConcertsClient({
      events: [festivalRow],
      concerts,
      maxRows: 250
    });

    const listed = await listConcertsForEventIds(client, [festivalRow.id]);
    expect(listed.error).toBeNull();
    expect(listed.data).toHaveLength(626);
    expect(listed.data?.find(row => row.id === concertIdFor(1))?.artists).toEqual(['Artist 1']);
    expect(listed.data?.find(row => row.id === concertIdFor(1))?.notes).toBe('Owner memory');
    expect(listed.data?.find(row => row.id === concertIdFor(626))?.artists).toEqual(['Artist 626']);
    expect(inCalls.filter(call => call.values.length >= 626)).toEqual([]);
    expect(inCalls.filter(call => call.table === 'concert_artists' || call.table === 'concert_notes')).toEqual([]);
    expect(inCalls.filter(call => call.table === 'concerts')).toEqual([]);
  });

  it('pages the Event window Concerts select past max_rows', async () => {
    const concerts: ConcertRecord[] = Array.from({ length: 626 }, (_, index) => ({
      id: concertIdFor(index + 1),
      event_id: index < 400 ? festivalRow.id : nightRow.id,
      owner_id: festivalRow.owner_id,
      artist: `Artist ${index + 1}`,
      date: '2026-08-20',
      time: null,
      place: 'Paris'
    }));

    const { client, inCalls } = createMockConcertsClient({
      events: [festivalRow, nightRow],
      concerts,
      maxRows: 250
    });

    const windowed = await listConcertsForEventIds(client, [nightRow.id]);
    expect(windowed.error).toBeNull();
    expect(windowed.data).toHaveLength(226);
    expect(windowed.data?.find(row => row.id === concertIdFor(401))?.artist).toBe('Artist 401');
    expect(windowed.data?.find(row => row.id === concertIdFor(626))?.artist).toBe('Artist 626');
    expect(inCalls.filter(call => call.table === 'concerts')).toEqual([]);
  });

  it('hydrates 626 Concerts when maxRows is below the Range page size', async () => {
    const concerts: ConcertRecord[] = Array.from({ length: 626 }, (_, index) => ({
      id: concertIdFor(index + 1),
      event_id: index < 400 ? festivalRow.id : nightRow.id,
      owner_id: festivalRow.owner_id,
      artist: `Artist ${index + 1}`,
      date: '2026-08-20',
      time: null,
      place: 'Paris',
      notes: index === 0 ? 'Owner memory' : null
    }));

    const { client, inCalls } = createMockConcertsClient({
      events: [festivalRow, nightRow],
      concerts,
      maxRows: 100
    });

    const listed = await listConcertsForEventIds(client, [festivalRow.id, nightRow.id]);
    expect(listed.error).toBeNull();
    expect(listed.data).toHaveLength(626);
    expect(listed.data?.find(row => row.id === concertIdFor(1))?.artists).toEqual(['Artist 1']);
    expect(listed.data?.find(row => row.id === concertIdFor(1))?.notes).toBe('Owner memory');
    expect(listed.data?.find(row => row.id === concertIdFor(626))?.artists).toEqual(['Artist 626']);

    const windowed = await listConcertsForEventIds(client, [nightRow.id]);
    expect(windowed.error).toBeNull();
    expect(windowed.data).toHaveLength(226);
    expect(windowed.data?.find(row => row.id === concertIdFor(401))?.artist).toBe('Artist 401');
    expect(windowed.data?.find(row => row.id === concertIdFor(626))?.artist).toBe('Artist 626');
    expect(inCalls.filter(call => call.table === 'concert_artists' || call.table === 'concert_notes' || call.table === 'concerts')).toEqual([]);
  });

  it('returns an empty Event window when no Concerts are visible', async () => {
    const { client } = createMockConcertsClient({
      events: [nightRow],
      concerts: [],
      maxRows: 100
    });

    const listed = await listConcertsForEventIds(client, [nightRow.id]);
    expect(listed.error).toBeNull();
    expect(listed.data).toEqual([]);
  });

  it('keeps multi-artist grouping ordered by position after paging', async () => {
    const concert: ConcertRecord = {
      id: concertIdFor(1),
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: 'Cult of Luna and Julie Christmas',
      artists: ['Cult of Luna', 'Julie Christmas'],
      date: '2026-08-20',
      time: '21:00',
      place: 'Paris'
    };
    const extras: ConcertRecord[] = Array.from({ length: 260 }, (_, index) => ({
      id: concertIdFor(index + 2),
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: `Support ${index + 1}`,
      artists: [`Support ${index + 1}`, `Guest ${index + 1}`],
      date: '2026-08-21',
      time: null,
      place: 'Paris'
    }));

    const { client, concertArtists } = createMockConcertsClient({
      events: [festivalRow],
      concerts: [concert, ...extras],
      maxRows: 250
    });
    concertArtists.reverse();

    const listed = await listConcertsForEvent(client, festivalRow.id);
    expect(listed.error).toBeNull();
    const headliner = listed.data?.find(row => row.id === concert.id);
    expect(headliner?.artists).toEqual(['Cult of Luna', 'Julie Christmas']);
    expect(listed.data?.find(row => row.id === concertIdFor(261))?.artists)
      .toEqual(['Support 260', 'Guest 260']);
  });

  it('falls back to the denormalized artist when no junction rows exist', async () => {
    const concert: ConcertRecord = {
      id: concertIdFor(1),
      event_id: nightRow.id,
      owner_id: nightRow.owner_id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      place: 'Berlin'
    };

    const { client, concertArtists } = createMockConcertsClient({
      events: [nightRow],
      concerts: [concert]
    });
    concertArtists.splice(0, concertArtists.length);

    const listed = await listConcertsForEvent(client, nightRow.id);
    expect(listed.error).toBeNull();
    expect(listed.data?.[0]?.artists).toEqual(['Justice']);
  });

  it('keeps notes owner-only and gives joiners null notes', async () => {
    const concert: ConcertRecord = {
      id: concertIdFor(1),
      event_id: nightRow.id,
      owner_id: nightRow.owner_id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      place: 'Berlin',
      notes: 'Private memory'
    };

    const owner = createMockConcertsClient({
      events: [nightRow],
      concerts: [concert]
    });
    const ownerListed = await listConcertsForEvent(owner.client, nightRow.id);
    expect(ownerListed.error).toBeNull();
    expect(ownerListed.data?.[0]?.notes).toBe('Private memory');

    const joiner = createMockConcertsClient({
      events: [nightRow],
      concerts: [concert],
      notesVisible: false
    });
    const joinerListed = await listConcertsForEvent(joiner.client, nightRow.id);
    expect(joinerListed.error).toBeNull();
    expect(joinerListed.data?.[0]?.notes).toBeNull();
  });

  it('loads an Event window without an unbounded event id list', async () => {
    const first: ConcertRecord = {
      id: concertIdFor(1),
      event_id: festivalRow.id,
      owner_id: festivalRow.owner_id,
      artist: 'The Last Dinner Party',
      date: '2026-08-20',
      time: '20:15',
      place: 'Paris'
    };
    const other: ConcertRecord = {
      id: concertIdFor(2),
      event_id: nightRow.id,
      owner_id: nightRow.owner_id,
      artist: 'Local Band',
      date: '2026-08-18',
      time: null,
      place: 'Berlin'
    };

    const { client, inCalls } = createMockConcertsClient({
      events: [festivalRow, nightRow],
      concerts: [first, other]
    });

    const windowed = await listConcertsForEventIds(client, [festivalRow.id, '  ']);
    expect(windowed.error).toBeNull();
    expect(windowed.data?.map(concert => concert.artist)).toEqual(['The Last Dinner Party']);
    expect(inCalls.filter(call => call.table === 'concerts')).toEqual([]);
  });

  it('keeps Souvenirs, artist journal, and owned list results in { data, error }', async () => {
    const concert: ConcertRecord = {
      id: concertIdFor(1),
      event_id: nightRow.id,
      owner_id: nightRow.owner_id,
      artist: 'Justice',
      date: '2026-08-18',
      time: '20:15',
      place: 'Berlin'
    };
    const { client } = createMockConcertsClient({
      events: [nightRow],
      concerts: [concert]
    });

    const owned = await listOwnedConcerts(client);
    const souvenirs = await listSouvenirConcerts(client);
    const journal = await listArtistJournalConcerts(client);

    expect(owned).toEqual(expect.objectContaining({ error: null }));
    expect(owned.data?.[0]?.artists).toEqual(['Justice']);
    expect(souvenirs.error).toBeNull();
    expect(souvenirs.data?.[0]?.artists).toEqual(['Justice']);
    expect(journal.error).toBeNull();
    expect(journal.data?.[0]?.artists).toEqual(['Justice']);
  });
});
