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

const { checkRoomFinds } = await import('../../src/history/sessions.js');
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
