import { placeNameKey } from './events';
import { concertArtistsOrFallback } from './concert-artists';
import { civilDateInTimeZone, PARIS_TIME_ZONE } from './dates';

export type ArtistPageAttendance = 'going' | 'attended' | 'missed' | null;

export type ArtistPageConcertInput = {
  id: string;
  event_id: string;
  artist: string;
  artists?: string[];
  date: string;
  place: string;
};

export type ArtistEnrichment = {
  imageUrl: string | null;
  description: string | null;
  genre: string | null;
};

export type ArtistCoArtist = {
  key: string;
  name: string;
};

export type ArtistSightingRow = {
  concertId: string;
  eventId: string;
  date: string;
  place: string;
  coArtists: ArtistCoArtist[];
  notesSnippet?: string | null;
  stageName?: string | null;
};

export type ArtistUpcomingRow = {
  concertId: string;
  eventId: string;
  date: string;
  place: string;
  status: 'going' | null;
};

export type ArtistPage = {
  key: string;
  preferredName: string;
  attendedCount: number;
  enrichment: ArtistEnrichment;
  upcoming: ArtistUpcomingRow[];
  sightings: ArtistSightingRow[];
};

const emptyEnrichment = (): ArtistEnrichment => ({
  imageUrl: null,
  description: null,
  genre: null
});

const normalizeSpelling = (value: string) => value.trim().replace(/\s+/g, ' ');

const preferredSpelling = (spellings: Map<string, number>) => {
  let best = '';
  let bestCount = -1;
  for (const [spelling, count] of spellings) {
    if (count > bestCount || (count === bestCount && spelling.localeCompare(best) < 0)) {
      best = spelling;
      bestCount = count;
    }
  }

  return best;
};

const recordSpelling = (bucket: Map<string, Map<string, number>>, key: string, artist: string) => {
  const spelling = normalizeSpelling(artist);
  if (!key || !spelling) {
    return;
  }

  const spellings = bucket.get(key) ?? new Map<string, number>();
  spellings.set(spelling, (spellings.get(spelling) ?? 0) + 1);
  bucket.set(key, spellings);
};

const namedArtists = (concert: ArtistPageConcertInput) => concertArtistsOrFallback(concert);

export const normalizeArtistPageKey = (value: string | null | undefined) => {
  return placeNameKey(value);
};

export const artistPagePath = (artistName: string) => {
  const key = placeNameKey(artistName);
  return key ? `/artists/${encodeURIComponent(key)}` : '';
};

const isUpcomingAttendance = (status: ArtistPageAttendance | undefined) => {
  return status !== 'attended' && status !== 'missed';
};

export const buildArtistPage = (
  concerts: ArtistPageConcertInput[],
  attendanceByConcertId: Record<string, ArtistPageAttendance | undefined>,
  rawKey: string,
  today: string = civilDateInTimeZone(new Date(), PARIS_TIME_ZONE)
): ArtistPage => {
  const key = normalizeArtistPageKey(rawKey);
  const attendedSpellings = new Map<string, Map<string, number>>();
  const anySpellings = new Map<string, Map<string, number>>();

  for (const concert of concerts) {
    for (const name of namedArtists(concert)) {
      const artistKey = placeNameKey(name);
      recordSpelling(anySpellings, artistKey, name);
      if (attendanceByConcertId[concert.id] === 'attended') {
        recordSpelling(attendedSpellings, artistKey, name);
      }
    }
  }

  const sightings = concerts
    .filter((concert) => {
      if (attendanceByConcertId[concert.id] !== 'attended') {
        return false;
      }

      return namedArtists(concert).some(name => placeNameKey(name) === key);
    })
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id))
    .map((concert) => {
      const coArtistSpellings = new Map<string, Map<string, number>>();

      // Same-Concert collaborators (AD-MA-5).
      for (const name of namedArtists(concert)) {
        const collaboratorKey = placeNameKey(name);
        if (!collaboratorKey || collaboratorKey === key) {
          continue;
        }

        recordSpelling(coArtistSpellings, collaboratorKey, name);
      }

      // Same Event + same calendar day + also attended (existing bill mates).
      const coArtistRows = concerts.filter((candidate) => {
        if (candidate.id === concert.id) {
          return false;
        }

        if (candidate.event_id !== concert.event_id || candidate.date !== concert.date) {
          return false;
        }

        return attendanceByConcertId[candidate.id] === 'attended';
      });

      for (const row of coArtistRows) {
        for (const name of namedArtists(row)) {
          const candidateKey = placeNameKey(name);
          if (!candidateKey || candidateKey === key) {
            continue;
          }

          recordSpelling(coArtistSpellings, candidateKey, name);
        }
      }

      const coArtists = [...coArtistSpellings.keys()]
        .sort((left, right) => {
          const leftName = preferredSpelling(coArtistSpellings.get(left) ?? new Map());
          const rightName = preferredSpelling(coArtistSpellings.get(right) ?? new Map());
          return leftName.localeCompare(rightName) || left.localeCompare(right);
        })
        .map(coKey => ({
          key: coKey,
          name: preferredSpelling(coArtistSpellings.get(coKey) ?? new Map())
        }));

      return {
        concertId: concert.id,
        eventId: concert.event_id,
        date: concert.date,
        place: normalizeSpelling(concert.place),
        coArtists,
        notesSnippet: null,
        stageName: null
      };
    });

  const upcoming = concerts
    .filter((concert) => {
      if (concert.date < today) {
        return false;
      }

      if (!isUpcomingAttendance(attendanceByConcertId[concert.id])) {
        return false;
      }

      return namedArtists(concert).some(name => placeNameKey(name) === key);
    })
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id))
    .map((concert) => {
      const status = attendanceByConcertId[concert.id];
      return {
        concertId: concert.id,
        eventId: concert.event_id,
        date: concert.date,
        place: normalizeSpelling(concert.place),
        status: status === 'going' ? 'going' as const : null
      };
    });

  const preferredName = preferredSpelling(attendedSpellings.get(key) ?? new Map())
    || preferredSpelling(anySpellings.get(key) ?? new Map())
    || (key || normalizeSpelling(rawKey));

  return {
    key,
    preferredName,
    attendedCount: sightings.length,
    enrichment: emptyEnrichment(),
    upcoming,
    sightings
  };
};
