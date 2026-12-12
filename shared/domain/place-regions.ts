import { placeNameKey } from './events';
import gazetteer from './data/place-gazetteer.json';

// France-first reference data for city names.
// Communes: geo.api.gouv.fr. A name that exists in more than one région stays unresolved.
// Cities: GeoNames cities15000 (name and ASCII name), highest population, skipping French commune keys.
// A short list of French exonyms (Londres, Bruxelles, …) is included for names a France-first log stores.
// Region points are representative coordinates. Country points are the mean of that country's listed cities.

type Gazetteer = {
  regions: Record<string, [number, number]>;
  countries: Record<string, [number, number]>;
  communes: Record<string, string>;
  cities: Record<string, string>;
  ambiguous: string[];
};

const places = gazetteer as unknown as Gazetteer;
const ambiguousCommunes = new Set(places.ambiguous);

// ArcTanGent is at Fernhill Farm, Compton Martin, Somerset, United Kingdom.
// The village is not in the city gazetteer, so it joins the country bubble.
const knownCountries: Record<string, string> = {
  'compton martin': 'United Kingdom'
};

export type PlaceFix = {
  label: string;
  latitude: number;
  longitude: number;
};

const pointFor = (label: string, table: Record<string, [number, number]>): PlaceFix | null => {
  const point = table[label];
  if (!point) {
    return null;
  }

  return {
    label,
    latitude: point[0],
    longitude: point[1]
  };
};

export const resolvePlace = (place: string): PlaceFix | null => {
  const key = placeNameKey(place);
  if (!key) {
    return null;
  }

  if (ambiguousCommunes.has(key)) {
    return null;
  }

  const knownCountry = knownCountries[key];
  if (knownCountry) {
    return pointFor(knownCountry, places.countries);
  }

  const region = places.communes[key];
  if (region) {
    return pointFor(region, places.regions);
  }

  const country = places.cities[key];
  if (!country) {
    return null;
  }

  return pointFor(country, places.countries);
};
