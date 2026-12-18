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

const { checkRoomFinds, checkWeatherFind, checkRoomDays } = await import('../../src/history/sessions.js');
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

// WX2 (docs/53_WEATHER.md): checkRoomDays() counts the days a whole record
// finished with Weather or Night sky as the room, and finds Live sky once
// both rooms have three.
test('WX2: three days with each room find Live sky; nothing counts after', () => {
  S.roomsFound = { weather: { foundAt: 1, how: 'rain' }, sky: { foundAt: 2, how: 'midnight' } };
  S.roomDays = {};
  const at = d => new Date(2026, 11, d, 21).getTime();
  S.shelfFinish = 'weather';
  assert.equal(checkRoomDays(at(1)), false);
  assert.equal(checkRoomDays(at(1) + 60000), false);
  assert.deepEqual(S.roomDays.weather, ['2026-12-01'], 'the same day counts once');
  checkRoomDays(at(2)); checkRoomDays(at(3));
  S.shelfFinish = 'teak'; // not found here, so the room shows Sundown: not counted
  checkRoomDays(at(4));
  S.shelfFinish = 'walnut';
  checkRoomDays(at(5));
  assert.deepEqual(S.roomDays, { weather: ['2026-12-01', '2026-12-02', '2026-12-03'] });
  S.shelfFinish = 'sky';
  assert.equal(checkRoomDays(at(6)), false);
  assert.equal(checkRoomDays(at(7)), false);
  assert.equal(S.roomsFound.livesky, undefined);
  assert.equal(checkRoomDays(at(8)), true);
  assert.deepEqual(S.roomsFound.livesky, { foundAt: at(8), how: 'days' });
  assert.deepEqual(S.roomDays.sky, ['2026-12-06', '2026-12-07', '2026-12-08']);
  assert.equal(checkRoomDays(at(9)), false);
  assert.equal(S.roomDays.sky.length, 3, 'nothing is counted once it is found');
});

test('WX2: days before Weather is found still count once it is', () => {
  S.roomsFound = { sky: { foundAt: 2, how: 'midnight' } };
  S.roomDays = { sky: ['2026-12-01', '2026-12-02', '2026-12-03'] };
  S.shelfFinish = 'weather'; // saved but not found: shows Sundown, not counted
  checkRoomDays(new Date(2026, 11, 4, 12).getTime());
  assert.equal(S.roomDays.weather, undefined);
  S.roomsFound.weather = { foundAt: 3, how: 'snow' };
  S.roomDays.weather = ['2026-12-05', '2026-12-06'];
  assert.equal(checkRoomDays(new Date(2026, 11, 7, 12).getTime()), true);
});
