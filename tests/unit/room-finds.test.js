// docs/51_FREE.md, FR1: room colours found by listening.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomFindsFor, roomsHad, foundLine, weatherFindFor, liveSkyReady, liveSkyOn, ROOMS_FROM_THE_START } from '../../src/profile/room-finds.js';

const MIN = 60 * 1000, HOUR = 60 * MIN;
// A day in Columbia, MD in December, roughly: sunrise 7:20, noon 12:10,
// sunset 16:50 (local times only matter relative to each other here).
const day = Date.UTC(2026, 11, 18);
const sun = {
  ok: true,
  rise: new Date(day + 7 * HOUR + 20 * MIN),
  noon: new Date(day + 12 * HOUR + 10 * MIN),
  set: new Date(day + 16 * HOUR + 50 * MIN),
};
const ids = finds => finds.map(f => f.id).sort();

test('Sundown and Midnight are everyone\'s from the start', () => {
  assert.deepEqual(ROOMS_FROM_THE_START, ['walnut', 'oak']);
  assert.deepEqual([...roomsHad({})].sort(), ['oak', 'walnut']);
  assert.deepEqual([...roomsHad(null)].sort(), ['oak', 'walnut']);
  assert.ok(roomsHad({ teak: { foundAt: 1, how: 'sunset' } }).has('teak'));
});

test('Ember: a whole record finishing within an hour of sunset', () => {
  const end = sun.set.getTime() + 40 * MIN;
  assert.deepEqual(roomFindsFor({ startedAt: end - 45 * MIN, endedAt: end, sun, focusWhole: false }), [{ id: 'teak', how: 'sunset' }]);
  assert.deepEqual(roomFindsFor({ startedAt: sun.set.getTime() - 2 * HOUR, endedAt: sun.set.getTime() - 61 * MIN, sun, focusWhole: false }), []);
});

test('Sea glass: a whole record finishing within an hour of sunrise', () => {
  const end = sun.rise.getTime() - 20 * MIN;
  assert.deepEqual(ids(roomFindsFor({ startedAt: end - 40 * MIN, endedAt: end, sun, focusWhole: false })), ['ash']);
  assert.deepEqual(roomFindsFor({ startedAt: day + 9 * HOUR, endedAt: day + 10 * HOUR, sun, focusWhole: false }), []);
});

test('Night sky: a whole record still playing at solar midnight', () => {
  const midnight = sun.noon.getTime() + 12 * HOUR;
  assert.deepEqual(roomFindsFor({ startedAt: midnight - 20 * MIN, endedAt: midnight + 25 * MIN, sun, focusWhole: false }), [{ id: 'sky', how: 'midnight' }]);
  // the midnight before this sun's noon counts too (a record after 00:00 on the same date)
  const before = sun.noon.getTime() - 12 * HOUR;
  assert.deepEqual(ids(roomFindsFor({ startedAt: before - 5 * MIN, endedAt: before + 30 * MIN, sun, focusWhole: false })), ['sky']);
  // finished just before, or started just after: no
  assert.deepEqual(roomFindsFor({ startedAt: midnight - HOUR, endedAt: midnight - MIN, sun, focusWhole: false }), []);
  assert.deepEqual(roomFindsFor({ startedAt: midnight + MIN, endedAt: midnight + HOUR, sun, focusWhole: false }), []);
});

test('Ink: a whole record played in Focus, with or without a sky', () => {
  const mid = day + 14 * HOUR;
  assert.deepEqual(roomFindsFor({ startedAt: mid - HOUR, endedAt: mid, sun, focusWhole: true }), [{ id: 'black', how: 'focus' }]);
  assert.deepEqual(roomFindsFor({ startedAt: mid - HOUR, endedAt: mid, sun: { ok: false }, focusWhole: true }), [{ id: 'black', how: 'focus' }]);
  assert.deepEqual(roomFindsFor({ startedAt: mid - HOUR, endedAt: mid, sun, focusWhole: false }), []);
});

test('with no location yet, only Ink can be found', () => {
  const end = sun.set.getTime();
  assert.deepEqual(roomFindsFor({ startedAt: end - HOUR, endedAt: end, sun: { ok: false }, focusWhole: false }), []);
  assert.deepEqual(roomFindsFor({ startedAt: end - HOUR, endedAt: end, sun: null, focusWhole: false }), []);
});

test('one record can find more than one colour', () => {
  const end = sun.set.getTime();
  assert.deepEqual(ids(roomFindsFor({ startedAt: end - HOUR, endedAt: end, sun, focusWhole: true })), ['black', 'teak']);
});

test('foundLine: the date and the moment, and nothing for kept or starting colours', () => {
  const now = Date.UTC(2026, 11, 20, 12);
  const at = new Date(2026, 11, 18, 17, 30).getTime();
  assert.equal(foundLine({ foundAt: at, how: 'sunset' }, now), 'Found Dec 18, at sundown.');
  assert.equal(foundLine({ foundAt: at, how: 'sunrise' }, now), 'Found Dec 18, at sunrise.');
  assert.equal(foundLine({ foundAt: at, how: 'midnight' }, now), 'Found Dec 18, past solar midnight.');
  assert.equal(foundLine({ foundAt: at, how: 'focus' }, now), 'Found Dec 18, in Focus.');
  assert.equal(foundLine({ foundAt: at, how: 'kept' }, now), '');
  assert.equal(foundLine(undefined, now), '');
  const lastYear = new Date(2025, 2, 4, 6).getTime();
  assert.equal(foundLine({ foundAt: lastYear, how: 'sunrise' }, now), 'Found Mar 4, 2025, at sunrise.');
});

// WX1 (docs/53_WEATHER.md): the Weather room.

test('WX1: Weather is found in rain, a thunderstorm or snow, and nothing else', () => {
  assert.deepEqual(weatherFindFor('rain'), [{ id: 'weather', how: 'rain' }]);
  assert.deepEqual(weatherFindFor('storm'), [{ id: 'weather', how: 'rain' }]);
  assert.deepEqual(weatherFindFor('snow'), [{ id: 'weather', how: 'snow' }]);
  ['clear', 'cloudy', 'fog', undefined, 'hail'].forEach(k => assert.deepEqual(weatherFindFor(k), [], String(k)));
});

test('WX1: the found line says it was in the rain or the snow', () => {
  const at = new Date(2026, 11, 18, 21, 0).getTime();
  assert.equal(foundLine({ foundAt: at, how: 'rain' }, at), 'Found Dec 18, in the rain.');
  assert.equal(foundLine({ foundAt: at, how: 'snow' }, at), 'Found Dec 18, in the snow.');
});

// WX2 (docs/53_WEATHER.md): Live sky turns up once both Weather and Night
// sky are found and each has three different days as the room.
test('WX2: liveSkyReady needs both rooms found and three different days each', () => {
  const three = ['2026-12-18', '2026-12-19', '2026-12-20'];
  const both = { weather: { foundAt: 1, how: 'rain' }, sky: { foundAt: 2, how: 'midnight' } };
  assert.equal(liveSkyReady(both, { weather: three, sky: three }), true);
  assert.equal(liveSkyReady(both, { weather: three, sky: three.slice(0, 2) }), false);
  assert.equal(liveSkyReady(both, { weather: ['2026-12-18', '2026-12-18', '2026-12-19'], sky: three }), false, 'the same day twice counts once');
  assert.equal(liveSkyReady({ sky: both.sky }, { weather: three, sky: three }), false, 'Weather not found');
  assert.equal(liveSkyReady({ weather: both.weather }, { weather: three, sky: three }), false, 'Night sky not found');
  assert.equal(liveSkyReady(Object.assign({ livesky: { foundAt: 3, how: 'days' } }, both), { weather: three, sky: three }), false, 'already found');
  assert.equal(liveSkyReady(undefined, undefined), false);
  assert.equal(foundLine({ foundAt: 3, how: 'days' }), '', 'no found line: it is not a colour');
});

test('WX2: liveSkyOn needs Live sky found and its switch on', () => {
  assert.equal(liveSkyOn({ livesky: { foundAt: 1, how: 'days' } }, true), true);
  assert.equal(liveSkyOn({ livesky: { foundAt: 1, how: 'days' } }, false), false);
  assert.equal(liveSkyOn({}, true), false, 'a synced switch without the find shows nothing');
});
