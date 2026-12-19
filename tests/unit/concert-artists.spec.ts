import { describe, expect, it } from 'vitest';
import {
  concertArtistIdentityKey,
  joinArtistDisplayLabel,
  normalizeConcertArtists,
  resolveArtistInput,
  sameIdentityArtists
} from '../../shared/domain/concert-artists';

describe('concert-artists', () => {
  it('prefers artists[] over singleton artist and drops empty slots', () => {
    const result = normalizeConcertArtists({
      artist: 'Ignored',
      artists: ['Cult of Luna', '  ', 'Julie Christmas']
    });

    expect(result.error).toBeNull();
    expect(result.data).toEqual(['Cult of Luna', 'Julie Christmas']);
  });

  it('falls through empty artists[] to singleton artist', () => {
    expect(resolveArtistInput({ artists: [], artist: 'Zeal & Ardor' })).toEqual(['Zeal & Ardor']);
    expect(resolveArtistInput({ artists: ['  ', ''], artist: 'Justice' })).toEqual(['Justice']);
    expect(normalizeConcertArtists({ artists: [], artist: 'Zeal & Ardor' }).data).toEqual(['Zeal & Ardor']);
  });

  it('maps singleton artist for compatibility', () => {
    const result = normalizeConcertArtists({ artist: 'Zeal & Ardor' });
    expect(result.data).toEqual(['Zeal & Ardor']);
    expect(joinArtistDisplayLabel(result.data ?? [])).toBe('Zeal & Ardor');
    expect(concertArtistIdentityKey(['Zeal & Ardor'])).toBe('zeal & ardor');
  });

  it('does not treat band names with and or & as multiple artists', () => {
    expect(sameIdentityArtists(['Zeal & Ardor'], ['Zeal', 'Ardor'])).toBe(false);
    expect(sameIdentityArtists(['Pil & Bue'], ['Pil', 'Bue'])).toBe(false);
  });
});
