// docs/60_CITY_ROOMS.md, CR1: the twenty-four city rooms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITY_ROOMS, CITY_ROOM_IDS, nearestCityRoom } from '../../src/profile/city-rooms.js';
import { SHELF_FINISHES, shelfFinishInfo, displayShelfFinish } from '../../src/profile/shelf-finish.js';
import { roomFindsFor, foundLine } from '../../src/profile/room-finds.js';

const read = rel => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');
const MIN = 60 * 1000, HOUR = 60 * MIN;

test('twenty-four cities, fourteen of them in the United States, each with a unique id after the first seven rooms', () => {
  assert.equal(CITY_ROOMS.length, 24);
  const us = ['new-york', 'los-angeles', 'washington', 'philadelphia', 'chicago', 'detroit', 'atlanta', 'miami',
    'new-orleans', 'houston', 'denver', 'phoenix', 'san-francisco', 'seattle'];
  us.forEach(id => assert.ok(CITY_ROOM_IDS.includes(id), id));
  assert.equal(new Set(CITY_ROOM_IDS).size, 24);
  assert.deepEqual(SHELF_FINISHES.slice(0, 7).map(f => f.id), ['walnut', 'oak', 'teak', 'ash', 'black', 'sky', 'weather']);
  assert.deepEqual(SHELF_FINISHES.slice(7).map(f => f.id), CITY_ROOM_IDS);
  CITY_ROOMS.forEach(c => {
    assert.match(c.id, /^[a-z]+(-[a-z]+)*$/, c.id);
    assert.ok(Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180, c.id);
    assert.equal(shelfFinishInfo(c.id).label, c.label);
    assert.match(c.note, /^[A-Z][^.]+\. [A-Z].+\.$/, c.id + ' note: the light, then what it looks like');
  });
});

test('nearestCityRoom: the closest city wins, anywhere on Earth; no location, no city', () => {
  assert.equal(nearestCityRoom(39.2037, -76.8610), 'washington', 'Columbia, MD');
  assert.equal(nearestCityRoom(39.2904, -76.6122), 'washington', 'Baltimore');
  assert.equal(nearestCityRoom(40.6782, -73.9442), 'new-york', 'Brooklyn');
  assert.equal(nearestCityRoom(-4.3, 15.3), 'kinshasa', 'Brazzaville side of the river');
  assert.equal(nearestCityRoom(6.45, 3.4), 'lagos');
  assert.equal(nearestCityRoom(51.75, -1.26), 'london', 'Oxford');
  assert.equal(nearestCityRoom(-37.81, 144.96), 'sydney', 'Melbourne');
  assert.equal(nearestCityRoom(21.3, -157.86), 'san-francisco', 'Honolulu');
  assert.equal(nearestCityRoom(35.68, 139.69), 'tokyo');
  assert.equal(nearestCityRoom(-90, 0) !== null, true, 'the South Pole still has a nearest city');
  assert.equal(nearestCityRoom(null, null), null);
  assert.equal(nearestCityRoom(undefined, 3), null);
  assert.equal(nearestCityRoom(NaN, 3), null);
});

test('roomFindsFor: a whole record with a real location finds the nearest city\'s room, with or without the sun times', () => {
  const end = Date.UTC(2026, 11, 20, 15);
  assert.deepEqual(roomFindsFor({startedAt: end - HOUR, endedAt: end, sun: {ok: false, lat: 6.5, lon: 3.4}, focusWhole: false}),
    [{id: 'lagos', how: 'city'}]);
  assert.deepEqual(roomFindsFor({startedAt: end - HOUR, endedAt: end, sun: {ok: false}, focusWhole: false}), [], 'location off');
  assert.deepEqual(roomFindsFor({startedAt: end - HOUR, endedAt: end, sun: null, focusWhole: true}), [{id: 'black', how: 'focus'}]);
});

test('a city room shows only once found; the found line and the note name the city', async () => {
  assert.equal(displayShelfFinish('tokyo', {}), 'walnut');
  assert.equal(displayShelfFinish('tokyo', {tokyo: {foundAt: 1, how: 'city'}}), 'tokyo');
  const at = new Date(2026, 11, 20, 15).getTime();
  assert.equal(foundLine({foundAt: at, how: 'city'}, at, 'Tokyo'), 'Found Dec 20, near Tokyo.');
  assert.equal(foundLine({foundAt: at, how: 'city'}, at), 'Found Dec 20, nearby.');
  globalThis.localStorage = globalThis.localStorage || {getItem(){ return null; }, setItem(){}};
  const { findNoteText } = await import('../../src/profile/find-note.js');
  assert.deepEqual(findNoteText({kind: 'room', id: 'kinshasa', entry: {how: 'city', album: 'Kinshasa 1978'}}), {
    title: 'A new room colour: Kinshasa', body: 'It turned up as Kinshasa 1978 finished near Kinshasa.'});
});

test('36-city-rooms.css lays each touch over that room\'s own sky, on the profile and in the library only', () => {
  const css = read('src/styles/36-city-rooms.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
  const withDetail = CITY_ROOMS.filter(c => c.detail);
  assert.equal(rules.length, withDetail.length);
  withDetail.forEach(c => {
    const r = rules.find(([sel]) => sel === `.profile-sides[data-finish="${c.id}"],.lib-room[data-finish="${c.id}"]`);
    assert.ok(r, c.id);
    assert.ok(r[1].replace(/\s+/g, '').endsWith(c.sky.replace(/\s+/g, '')), c.id + ' ends on its own sky');
  });
  assert.ok(!/animation|@keyframes/.test(css), 'nothing moves');
  assert.match(read('miziki.html'), /<link rel="stylesheet" href="\/src\/styles\/36-city-rooms.css">/);
});

test('migration 034 allows every room colour id, and its undo goes back to the seven', () => {
  const up = read('supabase/migrations/034_city_rooms.sql');
  const list = /check \(shelf_finish in \(([\s\S]*?)\)\);/.exec(up)[1];
  const ids = [...list.matchAll(/'([a-z-]+)'/g)].map(m => m[1]);
  assert.deepEqual(ids, SHELF_FINISHES.map(f => f.id));
  assert.match(up, /values \(34\)/);
  const down = read('supabase/migrations/undo/034_city_rooms.undo.sql');
  assert.match(down, /check \(shelf_finish in \('walnut', 'oak', 'teak', 'ash', 'black', 'sky', 'weather'\)\);/);
  assert.match(down, /delete from private.schema_migrations where version = 34;/);
});
