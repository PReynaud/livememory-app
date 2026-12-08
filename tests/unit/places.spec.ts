import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  containsPattern,
  hasPlaceName,
  placeNameKey,
  searchCities,
  searchVenuesInCity,
  type CityRecord,
  type PlacesClient,
  type VenueRecord
} from '../../shared/domain/places';

const city = (id: string, name: string): CityRecord => ({ id, name, name_key: placeNameKey(name) });
const venue = (id: string, cityId: string, name: string): VenueRecord => ({
  id,
  city_id: cityId,
  name,
  name_key: placeNameKey(name)
});

const cities = [city('c-lyon', 'Lyon'), city('c-vlb', 'Villeurbanne'), city('c-paris', 'Paris')];
const venues = [
  venue('v-transbo', 'c-vlb', 'Transbordeur'),
  venue('v-club', 'c-vlb', 'Transbordeur Club'),
  venue('v-rayonne', 'c-vlb', 'La Rayonne'),
  venue('v-ldlc', 'c-lyon', 'LDLC Arena')
];

type Row = CityRecord | VenueRecord;

const likeMatches = (value: string, pattern: string) => {
  const needle = pattern.replace(/^%|%$/g, '').replace(/\\([\\%_])/g, '$1');
  return value.includes(needle);
};

const createPlacesClient = (calls: string[] = []) => {
  const query = (rows: Row[]) => {
    let current = rows;
    const builder = {
      eq: (column: string, value: string) => {
        calls.push(`eq:${column}:${value}`);
        current = current.filter(row => (row as Record<string, string>)[column] === value);
        return builder;
      },
      like: (column: string, pattern: string) => {
        calls.push(`like:${column}:${pattern}`);
        current = current.filter(row => likeMatches((row as Record<string, string>)[column] ?? '', pattern));
        return builder;
      },
      order: () => builder,
      limit: async (count: number) => ({ data: current.slice(0, count), error: null }),
      maybeSingle: async () => ({ data: current[0] ?? null, error: null })
    };
    return builder;
  };

  return {
    from: (relation: 'cities' | 'venues') => ({
      select: () => query(relation === 'cities' ? cities : venues)
    })
  } as unknown as PlacesClient;
};

describe('places domain', () => {
  it('matches the database name key: trimmed, single spaces, lower case', () => {
    expect(placeNameKey('  Saint-Denis  ')).toBe('saint-denis');
    expect(placeNameKey('Transbordeur   Club')).toBe('transbordeur club');
    expect(placeNameKey(null)).toBe('');
  });

  it('escapes LIKE wildcards in a contains pattern', () => {
    expect(containsPattern(' Rock_N%  ')).toBe('%rock\\_n\\%%');
  });

  it('treats spelling variants as different names but ignores case and spaces', () => {
    expect(hasPlaceName(['Transbordeur'], ' transbordeur ')).toBe(true);
    expect(hasPlaceName(['Transbordeur'], 'Transbordeur Club')).toBe(false);
    expect(hasPlaceName(['Transbordeur'], '  ')).toBe(false);
  });

  it('searches shared cities by any part of the name', async () => {
    const result = await searchCities(createPlacesClient(), 'eur');
    expect(result).toEqual({ data: [cities[1]], error: null });
    expect(await searchCities(createPlacesClient(), '  ')).toEqual({ data: [], error: null });
  });

  it('lists only the venues of the chosen city', async () => {
    const calls: string[] = [];
    const all = await searchVenuesInCity(createPlacesClient(calls), ' villeurbanne ', '');
    expect(all.data.map(row => row.name)).toEqual(['Transbordeur', 'Transbordeur Club', 'La Rayonne']);
    expect(calls).toContain('eq:name_key:villeurbanne');
    expect(calls).toContain('eq:city_id:c-vlb');

    const filtered = await searchVenuesInCity(createPlacesClient(), 'Villeurbanne', 'club');
    expect(filtered.data.map(row => row.name)).toEqual(['Transbordeur Club']);

    const lyon = await searchVenuesInCity(createPlacesClient(), 'Lyon', 'transbordeur');
    expect(lyon.data).toEqual([]);
  });

  it('returns no venues for a city that does not exist yet', async () => {
    expect(await searchVenuesInCity(createPlacesClient(), 'Compton Martin', '')).toEqual({ data: [], error: null });
    expect(await searchVenuesInCity(createPlacesClient(), '', '')).toEqual({ data: [], error: null });
  });

  it('keeps fetching in a Pinia store that returns { data, error } and resets loading', () => {
    const store = readFileSync(resolve(process.cwd(), 'app/stores/places.ts'), 'utf8');
    expect(store).toMatch(/defineStore\('places'/);
    expect(store).toMatch(/from '#imports'/);
    expect(store.match(/finally \{\s*loading\.value = false;/g)).toHaveLength(2);
    expect(store).toMatch(/return \{ data: result\.data\.map\(city => city\.name\), error: null \}/);
    expect(store).toMatch(/return \{ data: result\.data\.map\(venue => venue\.name\), error: null \}/);
  });
});

describe('cities and venues migration', () => {
  const migrationsDir = resolve(process.cwd(), 'supabase/migrations');
  const name = readdirSync(migrationsDir).find(file => file.endsWith('_cities_venues.sql'));
  const sql = name ? readFileSync(resolve(migrationsDir, name), 'utf8') : '';

  it('creates shared cities and venues unique on a normalized name', () => {
    expect(name).toBeTruthy();
    expect(sql).toMatch(/create table public\.cities/i);
    expect(sql).toMatch(/create table public\.venues/i);
    expect(sql).toMatch(/city_id uuid not null references public\.cities/i);
    expect(sql).toMatch(/unique \(city_id, name_key\)/i);
    expect(sql).toMatch(/create or replace function public\.place_name_key/i);
  });

  it('lets signed-in users read and create, but not edit or delete, places', () => {
    expect(sql).toMatch(/revoke all on table public\.cities from public, anon, authenticated/i);
    expect(sql).toMatch(/grant select, insert on table public\.cities to authenticated/i);
    expect(sql).toMatch(/grant select, insert on table public\.venues to authenticated/i);
    expect(sql).not.toMatch(/grant [^;]*(update|delete)[^;]* on (table )?public\.(cities|venues)/i);
    expect(sql).toMatch(/created_by = \(select auth\.uid\(\)\)|created_by = auth\.uid\(\)/i);
  });

  it('refuses a venue name typed as a city and keeps the night one-venue rule', () => {
    expect(sql).toMatch(/is a Venue in %/);
    expect(sql).toMatch(/A night has one Venue\./);
    expect(sql).toMatch(/Venue is required\./);
    expect(sql).toMatch(/Venue must be in the Event City\./);
  });

  it('adds concerts.created_at without backfilling existing rows', () => {
    expect(sql).toMatch(/add column created_at timestamptz;/i);
    expect(sql).toMatch(/alter column created_at set default now\(\)/i);
  });

  it('moves the known misfiled venues out of City before requiring venues', () => {
    for (const misfiled of ['Bataclan', 'Marché Gare', 'Rock N\'\' Eat', 'Ô Totem Live', 'Zénith Paris - La Villette']) {
      expect(sql).toContain(misfiled);
    }
    expect(sql).toMatch(/set constraints all immediate/i);
    expect(sql).toMatch(/alter column venue_id set not null/i);
    expect(sql).toMatch(/events_place_override_retired/);
    expect(sql).toMatch(/kind = 'artist'/);
  });

  it('keeps personal data out of the public migration', () => {
    expect(sql).not.toMatch(/@outlook\.com|70964739|a676f1b0/i);
  });
});
