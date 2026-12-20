import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { souvenirStats } from '../../shared/domain/home';
import { resolvePlace } from '../../shared/domain/place-regions';
import { buildSouvenirPage, type SouvenirConcertInput } from '../../shared/domain/souvenirs';
import {
  souvenirBubbleDiameter,
  souvenirBubblesToGeoJSON
} from '../../shared/domain/souvenir-map-bubbles';

const read = (relative: string) => readFileSync(resolve(process.cwd(), relative), 'utf8');

const TODAY = '2026-12-12';

const concert = (
  id: string,
  artist: string,
  date: string,
  place: string,
  status: SouvenirConcertInput['status'] = 'attended'
): SouvenirConcertInput => ({ id, artist, date, place, status });

describe('souvenir map bubbles', () => {
  it('projects region counts to GeoJSON points with sized radii', () => {
    const geojson = souvenirBubblesToGeoJSON([
      { label: 'Île-de-France', count: 4, latitude: 48.85, longitude: 2.35 },
      { label: 'United Kingdom', count: 1, latitude: 52.64, longitude: -1.57 }
    ]);

    expect(geojson.type).toBe('FeatureCollection');
    expect(geojson.features).toHaveLength(2);
    expect(geojson.features[0]?.geometry).toEqual({
      type: 'Point',
      coordinates: [2.35, 48.85]
    });
    expect(geojson.features[0]?.properties).toMatchObject({
      label: 'Île-de-France',
      count: 4,
      countLabel: '4',
      radius: souvenirBubbleDiameter(4, 4) / 2
    });
    expect(geojson.features[1]?.properties?.radius).toBe(souvenirBubbleDiameter(1, 4) / 2);
    expect(souvenirBubbleDiameter(4, 4)).toBeGreaterThan(souvenirBubbleDiameter(1, 4));
    expect(souvenirBubblesToGeoJSON([])).toEqual({ type: 'FeatureCollection', features: [] });
  });
});

describe('place gazetteer', () => {
  it('maps a unique French commune to its région and a foreign city to its country', () => {
    expect(resolvePlace('Lyon')?.label).toBe('Auvergne-Rhône-Alpes');
    expect(resolvePlace('Paris')?.label).toBe('Île-de-France');
    expect(resolvePlace('London')?.label).toBe('United Kingdom');
    expect(resolvePlace('Londres')?.label).toBe('United Kingdom');
    expect(resolvePlace('Not A Real City XYZ')).toBeNull();
    expect(resolvePlace('Montréal')).toBeNull();
    expect(resolvePlace('Compton Martin')?.label).toBe('United Kingdom');
    expect(resolvePlace('Compton Martin')?.latitude).toBe(resolvePlace('London')?.latitude);
    expect(resolvePlace('   ')).toBeNull();
  });
});

describe('buildSouvenirPage', () => {
  const concerts: SouvenirConcertInput[] = [
    concert('1', 'Phoenix', '2026-06-12', 'Lyon'),
    concert('2', 'phoenix', '2026-06-13', 'lyon'),
    concert('3', 'Air', '2026-07-11', 'Clisson'),
    concert('4', 'Justice', '2026-07-11', 'Clisson'),
    concert('5', 'Charlotte Gainsbourg', '2026-07-12', 'Clisson'),
    concert('6', 'Mitski', '2026-09-04', 'London'),
    concert('7', 'Mitski', '2025-08-02', 'London'),
    concert('8', 'Missed Act', '2026-05-01', 'Paris', 'missed'),
    concert('9', 'Future Act', '2026-12-20', 'Paris', 'going'),
    concert('10', 'Unknown', '2026-04-02', 'Not A Real City XYZ'),
    concert('11', 'Blank', '2026-03-02', '   ')
  ];

  it('counts attended shows, folded artists, and stored cities in the selected range', () => {
    const year = buildSouvenirPage(concerts, { range: 'year', today: TODAY });
    expect(year.shows).toBe(8);
    expect(year.artists).toBe(7);
    expect(year.cities).toBe(4);

    const all = buildSouvenirPage(concerts, { range: 'all', today: TODAY });
    expect(all.shows).toBe(9);
    expect(all.artists).toBe(7);
    expect(all.cities).toBe(4);
  });

  it('folds each named collaborator from artists[] on one attended Concert', () => {
    const page = buildSouvenirPage([
      {
        id: 'collab-1',
        artist: 'Cult of Luna and Julie Christmas',
        artists: ['Cult of Luna', 'Julie Christmas'],
        date: '2026-08-20',
        place: 'Paris',
        status: 'attended'
      },
      {
        id: 'collab-2',
        artist: 'Cult of Luna and Julie Christmas',
        artists: ['Cult of Luna', 'Julie Christmas'],
        date: '2026-09-01',
        place: 'Lyon',
        status: 'attended'
      }
    ], { range: 'year', today: TODAY });

    expect(page.shows).toBe(2);
    expect(page.artists).toBe(2);
    expect(page.returning.map(row => row.name).sort()).toEqual(['Cult of Luna', 'Julie Christmas']);
    expect(page.returning.every(row => row.count === 2)).toBe(true);
  });

  it('sizes a region by attended acts, so a festival bill enlarges one bubble', () => {
    const page = buildSouvenirPage(concerts, { range: 'year', today: TODAY });
    const loire = page.bubbles.find(bubble => bubble.label === 'Pays de la Loire');
    const lyon = page.bubbles.find(bubble => bubble.label === 'Auvergne-Rhône-Alpes');
    const britain = page.bubbles.find(bubble => bubble.label === 'United Kingdom');
    expect(loire?.count).toBe(3);
    expect(lyon?.count).toBe(2);
    expect(britain?.count).toBe(1);
    const withFestival = buildSouvenirPage([
      ...concerts,
      concert('12', 'ArcTanGent Act', '2026-08-20', 'Compton Martin')
    ], { range: 'year', today: TODAY });
    expect(withFestival.bubbles.find(bubble => bubble.label === 'United Kingdom')?.count).toBe(2);
    expect(withFestival.unresolved).toEqual(['Not A Real City XYZ']);
    expect(page.unresolved).toEqual(['Not A Real City XYZ']);
    expect(page.bubbles.some(bubble => bubble.label === 'Not A Real City XYZ')).toBe(false);
  });

  it('hides the detail under five shows and shows it at five', () => {
    const sparse = [1, 2, 3, 4].map(index => concert(String(index), `Act ${index}`, `2026-0${index}-02`, 'Lyon'));
    expect(buildSouvenirPage(sparse, { range: 'year', today: TODAY }).detailed).toBe(false);
    sparse.push(concert('5', 'Act 5', '2026-05-02', 'Lyon'));
    expect(buildSouvenirPage(sparse, { range: 'year', today: TODAY }).detailed).toBe(true);
  });

  it('counts every month in the year, and every month from first to last across all time', () => {
    const page = buildSouvenirPage([
      concert('a', 'One', '2026-05-01', 'Lyon'),
      concert('b', 'Two', '2026-05-20', 'Lyon'),
      concert('c', 'Three', '2026-06-01', 'Paris'),
      concert('d', 'Four', '2026-06-02', 'Paris'),
      concert('e', 'Five', '2026-09-04', 'Nantes')
    ], { range: 'year', today: TODAY });

    expect(page.bars).toHaveLength(12);
    expect(page.bars.find(bar => bar.key === '2026-05')).toMatchObject({ label: 'May', count: 2 });
    expect(page.bars.find(bar => bar.key === '2026-06')?.count).toBe(2);
    expect(page.bars.find(bar => bar.key === '2026-09')?.count).toBe(1);
    expect(page.bars.find(bar => bar.key === '2026-01')?.count).toBe(0);
    expect(page).not.toHaveProperty('quietStretch');
    expect(page).not.toHaveProperty('busiestMonth');

    const all = buildSouvenirPage([
      concert('old', 'Old', '2025-11-02', 'Lyon'),
      concert('new', 'New', '2026-02-02', 'Paris'),
      concert('new-2', 'New', '2026-02-03', 'Paris'),
      concert('new-3', 'New', '2026-02-04', 'Paris'),
      concert('new-4', 'New', '2026-02-05', 'Paris')
    ], { range: 'all', today: TODAY });
    expect(all.bars).toEqual([
      { key: '2025', label: '2025', count: 1 },
      { key: '2026', label: '2026', count: 4 }
    ]);
  });

  it('lists artists seen at least twice, capped, with the most frequent spelling', () => {
    const repeats = [
      concert('1', 'Phoenix', '2026-01-02', 'Lyon'),
      concert('2', 'PHOENIX', '2026-02-02', 'Lyon'),
      concert('3', 'Phoenix', '2026-03-02', 'Lyon'),
      ...['A', 'B', 'C', 'D', 'E'].flatMap((name, index) => [
        concert(`${name}-1`, name, `2026-04-0${index + 1}`, 'Paris'),
        concert(`${name}-2`, name, `2026-05-0${index + 1}`, 'Paris')
      ])
    ];
    const page = buildSouvenirPage(repeats, { range: 'year', today: TODAY });
    expect(page.returning[0]).toMatchObject({ key: 'phoenix', name: 'Phoenix', count: 3 });
    expect(page.returning[0]?.sightings).toEqual([
      { date: '2026-01-02', place: 'Lyon' },
      { date: '2026-02-02', place: 'Lyon' },
      { date: '2026-03-02', place: 'Lyon' }
    ]);
    expect(page.returning).toHaveLength(6);
    expect(page.returning.map(artist => artist.name).slice(0, 5)).not.toContain('E');
    expect(page.returning.map(artist => artist.name)).toContain('E');
  });

  it('leaves the home souvenir counts on attended concerts and upcoming events', () => {
    const stats = souvenirStats({
      events: [
        { id: 'night', start_date: '2026-12-20' },
        { id: 'past', start_date: '2026-06-01' }
      ],
      concerts: [
        { id: '1', event_id: 'past' },
        { id: '2', event_id: 'past' },
        { id: '3', event_id: 'night' }
      ],
      statuses: { 1: 'attended', 2: 'missed', 3: 'going' },
      now: new Date('2026-12-12T12:00:00+01:00')
    });

    expect(stats).toEqual({ attended: 1, events: 1, going: 1 });
  });
});

describe('Your souvenirs surfaces', () => {
  it('keeps the glass nav and gates lists and the map on five shows', () => {
    const page = read('app/pages/souvenirs/index.vue');
    const nav = read('app/components/AppGlassNav.vue');
    const store = read('app/stores/events.ts');
    const shell = read('app/app.vue');

    expect(page).toMatch(/This year/);
    expect(page).toMatch(/All time/);
    expect(page).toMatch(/Shows/);
    expect(page).toMatch(/Artists/);
    expect(page).toMatch(/Cities/);
    expect(page).toMatch(/You went back/);
    expect(page).toMatch(/See more/);
    expect(page).toMatch(/\/souvenirs\/returning/);
    expect(page).toMatch(/@\/utils\/artist-page/);
    expect(page).toMatch(/artistPagePath\(artist\.name\)/);
    expect(page).toMatch(/souvenir-returning-artist-link/);
    expect(page).toMatch(/Where you went/);
    expect(page).toMatch(/Concerts by month/);
    expect(page).toMatch(/Concerts by year/);
    expect(page).toMatch(/v-if="souvenir\.detailed"/);
    expect(page).toMatch(/AppSouvenirMap/);
    expect(page).toMatch(/AppSouvenirChart/);
    expect(page).toMatch(/No region for/);
    expect(page).toMatch(/souvenir-busiest/);
    expect(page).toMatch(/slice\(0, SOUVENIR_RETURNING_LIMIT\)/);
    expect(page).toMatch(/loadSouvenirConcerts/);
    expect(page).not.toMatch(/and \{\{ souvenir\.returningMore \}\}|souvenir-month|map-land/);
    expect(page).not.toMatch(/Longest quiet stretch|souvenir-quiet|Busiest month/);
    expect(page).not.toMatch(/New to you|Cities you returned/i);

    const map = read('app/components/AppSouvenirMap.vue');
    const mapTemplate = map.slice(map.indexOf('<template>'));
    expect(map).toMatch(/maplibre-gl/);
    expect(map).toMatch(/dark-matter-gl-style/);
    expect(map).toMatch(/NavigationControl/);
    expect(map).toMatch(/scrollZoom: false/);
    expect(map).toMatch(/type: 'geojson'/);
    expect(map).toMatch(/type: 'circle'/);
    expect(map).toMatch(/type: 'symbol'/);
    expect(map).toMatch(/ResizeObserver/);
    expect(map).not.toMatch(/new maplibre\.Marker/);
    expect(mapTemplate).not.toMatch(/\{\{\s*bubble\.label/);
    expect(mapTemplate).not.toMatch(/bubble\.count/);

    const chart = read('app/components/AppSouvenirChart.vue');
    expect(chart).toMatch(/chart\.js/);
    expect(chart).toMatch(/type: 'bar'/);

    const returning = read('app/pages/souvenirs/returning.vue');
    expect(returning).toMatch(/souvenir-returning-all/);
    expect(returning).toMatch(/artist\.key/);
    expect(returning).toMatch(/artist\.count/);
    expect(returning).toMatch(/artistPagePath\(artist\.name\)/);
    expect(returning).not.toMatch(/\/souvenirs\/artists/);

    expect(nav).toMatch(/Home/);
    expect(nav).toMatch(/to: '\/souvenirs', label: 'Souvenirs'/);
    expect(nav).toMatch(/Concerts/);
    expect(nav).toMatch(/Profile/);
    expect(shell).toMatch(/home\|concerts\|profile\|souvenirs\|artists\|e/);

    expect(store).toMatch(/listSouvenirConcerts/);
    expect(store).toMatch(/souvenirStats/);
    expect(store).not.toMatch(/loadSouvenirConcerts\(\)/);
  });
});
