import { placeNameKey } from './events';

export type ArtistPageAttendance = 'going' | 'attended' | 'missed' | null;

export type ArtistPageConcertInput = {
  id: string;
  event_id: string;
  artist: string;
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

export type ArtistPage = {
  key: string;
  preferredName: string;
  attendedCount: number;
  enrichment: ArtistEnrichment;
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

export const normalizeArtistPageKey = (value: string | null | undefined) => {
  return placeNameKey(value);
};

export const artistPagePath = (artistName: string) => {
  const key = placeNameKey(artistName);
  return key ? `/artists/${encodeURIComponent(key)}` : '';
};

export const buildArtistPage = (
  concerts: ArtistPageConcertInput[],
  attendanceByConcertId: Record<string, ArtistPageAttendance | undefined>,
  rawKey: string
): ArtistPage => {
  const key = normalizeArtistPageKey(rawKey);
  const attendedSpellings = new Map<string, Map<string, number>>();
  const anySpellings = new Map<string, Map<string, number>>();

  for (const concert of concerts) {
    const artistKey = placeNameKey(concert.artist);
    recordSpelling(anySpellings, artistKey, concert.artist);
    if (attendanceByConcertId[concert.id] === 'attended') {
      recordSpelling(attendedSpellings, artistKey, concert.artist);
    }
  }

  const sightings = concerts
    .filter((concert) => {
      return placeNameKey(concert.artist) === key
        && attendanceByConcertId[concert.id] === 'attended';
    })
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id))
    .map((concert) => {
      const coArtistRows = concerts.filter((candidate) => {
        if (candidate.id === concert.id) {
          return false;
        }

        if (candidate.event_id !== concert.event_id || candidate.date !== concert.date) {
          return false;
        }

        const candidateKey = placeNameKey(candidate.artist);
        if (!candidateKey || candidateKey === key) {
          return false;
        }

        return attendanceByConcertId[candidate.id] === 'attended';
      });

      const coArtistSpellings = new Map<string, Map<string, number>>();
      for (const row of coArtistRows) {
        recordSpelling(coArtistSpellings, placeNameKey(row.artist), row.artist);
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

  const preferredName = preferredSpelling(attendedSpellings.get(key) ?? new Map())
    || preferredSpelling(anySpellings.get(key) ?? new Map())
    || (key || normalizeSpelling(rawKey));

  return {
    key,
    preferredName,
    attendedCount: sightings.length,
    enrichment: emptyEnrichment(),
    sightings
  };
};
