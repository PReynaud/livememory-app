import { placeNameKey } from './events';

export { placeNameKey };

export const PLACE_SEARCH_LIMIT = 20;

export type CityRecord = {
  id: string;
  name: string;
  name_key: string;
};

export type VenueRecord = {
  id: string;
  city_id: string;
  name: string;
  name_key: string;
};

type QueryResult<T> = {
  data: T | null;
  error: { message: string } | null;
};

type Ordered<T> = {
  order: (column: string, options?: { ascending?: boolean }) => {
    limit: (count: number) => Promise<QueryResult<T[]>>;
  };
};

type Filtered<T> = Ordered<T> & {
  eq: (column: string, value: string) => Filtered<T> & {
    maybeSingle: () => Promise<QueryResult<T | null>>;
  };
  like: (column: string, pattern: string) => Ordered<T>;
};

export type PlacesClient = {
  from: {
    (relation: 'cities'): { select: (columns: string) => Filtered<CityRecord> };
    (relation: 'venues'): { select: (columns: string) => Filtered<VenueRecord> };
  };
};

export const containsPattern = (query: string) => {
  const needle = placeNameKey(query).replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
  return `%${needle}%`;
};

export const searchCities = async (
  client: PlacesClient,
  query: string
): Promise<{ data: CityRecord[]; error: string | null }> => {
  if (!placeNameKey(query)) {
    return { data: [], error: null };
  }

  const { data, error } = await client
    .from('cities')
    .select('id,name,name_key')
    .like('name_key', containsPattern(query))
    .order('name', { ascending: true })
    .limit(PLACE_SEARCH_LIMIT);

  if (error) {
    return { data: [], error: error.message };
  }

  return { data: data ?? [], error: null };
};

/** Venues of the city with this name. An unknown city has no venues yet. */
export const searchVenuesInCity = async (
  client: PlacesClient,
  cityName: string,
  query: string
): Promise<{ data: VenueRecord[]; error: string | null }> => {
  const cityKey = placeNameKey(cityName);
  if (!cityKey) {
    return { data: [], error: null };
  }

  const city = await client
    .from('cities')
    .select('id,name,name_key')
    .eq('name_key', cityKey)
    .maybeSingle();

  if (city.error) {
    return { data: [], error: city.error.message };
  }

  if (!city.data) {
    return { data: [], error: null };
  }

  const inCity = client.from('venues').select('id,city_id,name,name_key').eq('city_id', city.data.id);
  const filtered = placeNameKey(query) ? inCity.like('name_key', containsPattern(query)) : inCity;
  const { data, error } = await filtered.order('name', { ascending: true }).limit(PLACE_SEARCH_LIMIT);

  if (error) {
    return { data: [], error: error.message };
  }

  return { data: data ?? [], error: null };
};

export const hasPlaceName = (names: readonly string[], name: string) => {
  const key = placeNameKey(name);
  return Boolean(key) && names.some(candidate => placeNameKey(candidate) === key);
};
