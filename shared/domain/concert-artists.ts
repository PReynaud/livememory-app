/**
 * Ordered multi-artist helpers for Concerts (AD-MA-1 / AD-MA-2).
 * Never auto-split on &, and, or +.
 */

import { fail, ok, type DomainResult } from './result';

export const ARTIST_IDENTITY_DELIMITER = '\u001f';

export const CONCERT_ARTISTS_RULE = {
  requiredArtist: 'required_artist',
  duplicateArtists: 'duplicate_artists'
} as const;

export const CONCERT_ARTISTS_RULE_MESSAGE = {
  requiredArtist: 'Artist is required.',
  duplicateArtists: 'Artists must be different.'
} as const;

const trim = (value: string | undefined | null) => (value ?? '').trim();

/** Prefer `artists` when both appear; singleton `artist` maps to `[artist]`. */
export const resolveArtistInput = (input: {
  artists?: readonly string[] | null;
  artist?: string | null;
}): string[] => {
  if (input.artists != null) {
    const names = input.artists.map(trim);
    if (names.some(Boolean)) {
      return names;
    }
  }

  if (input.artist != null) {
    return [trim(input.artist)];
  }

  return [];
};

/** Drop empty slots; reject empty list and case-insensitive duplicates. */
export const normalizeConcertArtists = (input: {
  artists?: readonly string[] | null;
  artist?: string | null;
}): DomainResult<string[]> => {
  const names = resolveArtistInput(input).filter(Boolean);
  if (names.length === 0) {
    return fail(
      CONCERT_ARTISTS_RULE.requiredArtist,
      CONCERT_ARTISTS_RULE_MESSAGE.requiredArtist
    );
  }

  const seen = new Set<string>();
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key)) {
      return fail(
        CONCERT_ARTISTS_RULE.duplicateArtists,
        CONCERT_ARTISTS_RULE_MESSAGE.duplicateArtists
      );
    }
    seen.add(key);
  }

  return ok(names);
};

/** Dense bill label (UX joiner rules). */
export const joinArtistDisplayLabel = (names: readonly string[]): string => {
  const cleaned = names.map(trim).filter(Boolean);
  if (cleaned.length === 0) {
    return '';
  }
  if (cleaned.length === 1) {
    return cleaned[0]!;
  }
  if (cleaned.length === 2) {
    return `${cleaned[0]} and ${cleaned[1]}`;
  }

  const head = cleaned.slice(0, -1).join(', ');
  return `${head}, and ${cleaned[cleaned.length - 1]}`;
};

/** Stable normalized identity key from ordered lowercased trimmed names. */
export const concertArtistIdentityKey = (names: readonly string[]): string => {
  return names
    .map(name => trim(name).toLowerCase())
    .filter(Boolean)
    .join(ARTIST_IDENTITY_DELIMITER);
};

export const sameIdentityArtists = (
  left: readonly string[],
  right: readonly string[]
): boolean => {
  if (left.length !== right.length) {
    return false;
  }

  return left.every((name, index) => {
    return trim(name).toLowerCase() === trim(right[index]).toLowerCase();
  });
};

export const concertArtistsOrFallback = (
  concert: { artists?: readonly string[] | null; artist: string }
): string[] => {
  if (concert.artists && concert.artists.length > 0) {
    return [...concert.artists];
  }

  const fallback = trim(concert.artist);
  return fallback ? [fallback] : [];
};
