import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// docs/51_FREE.md: checkRoomFinds() (src/history/sessions.js) records a
// new find with its moment and, for FR2's note, the album's title.
mock.module(new URL('../../src/record-art/looks.js', import.meta.url).href, {
  namedExports: { applyDiscVariant(){} },
});
mock.module(new URL('../../src/library/thumbs.js', import.meta.url).href, {
  namedExports: { restoreThumbs: async () => {}, thumbURL: {}, persistable(rec){ return rec; } },
});

const { checkRoomFinds, checkWeatherFind } = await import('../../src/history/sessions.js');
const { S } = await import('../../src/state.js');

const HOUR = 3600 * 1000;
const day = Date.UTC(2026, 11, 18);
const sun = { ok: true, rise: new Date(day + 7 * HOUR), noon: new Date(day + 12 * HOUR), set: new Date(day + 17 * HOUR) };

test('a new find keeps the album; a colour already found keeps its first find', () => {
  S.sun = sun;
  S.roomsFound = {};
  const end = sun.set.getTime() + 10 * 60 * 1000;
  assert.equal(checkRoomFinds({ startedAt: end - HOUR, unfocused: true }, end, 'Kind of Blue'), true);
  assert.deepEqual(S.roomsFound.teak, { foundAt: end, how: 'sunset', album: 'Kind of Blue' });
  assert.equal(checkRoomFinds({ startedAt: end - HOUR + 1, unfocused: true }, end + 1, 'Other'), false);
  assert.equal(S.roomsFound.teak.album, 'Kind of Blue');
});

test('no album title: the find is kept without one', () => {
  S.sun = sun;
  S.roomsFound = {};
  const end = day + 14 * HOUR;
  checkRoomFinds({ startedAt: end - HOUR }, end);
  assert.deepEqual(S.roomsFound.black, { foundAt: end, how: 'focus' });
});

// WX1 (docs/53_WEATHER.md): checkWeatherFind() records the Weather room
// when a whole record finishes in rain or snow, keeping the moment the
// record ended and the album.
test('WX1: rain where you are finds the Weather room, with the album', async () => {
  S.roomsFound = {};
  const asked = [];
  const ask = async opts => { asked.push(opts); return { status: 'ok', kind: 'storm', isDay: false, at: 5 }; };
  assert.equal(await checkWeatherFind(1000, 'Kind of Blue', ask), true);
  assert.deepEqual(S.roomsFound.weather, { foundAt: 1000, how: 'rain', album: 'Kind of Blue' });
  assert.deepEqual(asked, [{ maxAgeMs: 15 * 60 * 1000 }], 'an answer up to 15 minutes old will do');
  // once found, it isn't asked again
  assert.equal(await checkWeatherFind(2000, 'Other', ask), false);
  assert.equal(asked.length, 1);
  assert.equal(S.roomsFound.weather.album, 'Kind of Blue');
});

test('WX1: snow finds it as snow; clear sky, no location or no answer find nothing', async () => {
  S.roomsFound = {};
  assert.equal(await checkWeatherFind(1, '', async () => ({ status: 'ok', kind: 'snow', isDay: true })), true);
  assert.deepEqual(S.roomsFound.weather, { foundAt: 1, how: 'snow' });
  for(const answer of [{ status: 'ok', kind: 'clear' }, { status: 'ok', kind: 'fog' }, { status: 'nolocation' },
    { status: 'offline' }, { status: 'error' }]){
    S.roomsFound = {};
    assert.equal(await checkWeatherFind(1, 'X', async () => answer), false, JSON.stringify(answer));
    assert.equal('weather' in S.roomsFound, false);
  }
});
