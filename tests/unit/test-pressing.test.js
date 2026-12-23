// TP1 (docs/44_TEST_PRESSINGS.md): the record behind the song. A playlist
// started from its own page plays as one record (a test pressing); every
// other start, and a single-song playlist, keeps today's one-album record.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../../src/state.js';
import {
  testPressingFor, isTestPressing, recordTracks, recordSides, sameRecord, MIN_TEST_PRESSING_TRACKS,
} from '../../src/pressing/test-pressing.js';

const MIN = 60;
function track(id, album, duration, disc){
  return { id, duration, tags: { album, title: id, artist: 'A', ...(disc ? { disc } : {}) } };
}

beforeEach(() => {
  S.testPressing = null;
  S.albumSort = {};
  S.albumOrder = {};
  // 0-2: album "Blue" (two discs), 3-5: album "Red", 6: album "Green"
  S.tracks = [
    track('b1', 'Blue', 4 * MIN, 1), track('b2', 'Blue', 5 * MIN, 1), track('b3', 'Blue', 6 * MIN, 2),
    track('r1', 'Red', 3 * MIN), track('r2', 'Red', 7 * MIN), track('r3', 'Red', 4 * MIN),
    track('g1', 'Green', 5 * MIN),
  ];
});

test('a playlist of two or more songs makes a test pressing in the order it was started', () => {
  const pl = { name: 'Late drive', items: [] };
  assert.deepEqual(testPressingFor(pl, [4, 0, 6]), { name: 'Late drive', idx: [4, 0, 6] });
  // Shuffle on the playlist page passes the shuffled order, so that's what's pressed
  assert.deepEqual(testPressingFor(pl, [6, 4, 0]).idx, [6, 4, 0]);
});

test('the order is copied, so a later change to the caller\'s array leaves the pressing alone', () => {
  const order = [1, 3];
  const tp = testPressingFor({ name: 'x' }, order);
  order.push(5);
  assert.deepEqual(tp.idx, [1, 3]);
});

test('fewer than two songs is not a test pressing (decision 15)', () => {
  assert.equal(MIN_TEST_PRESSING_TRACKS, 2);
  assert.equal(testPressingFor({ name: 'one' }, [3]), null);
  assert.equal(testPressingFor({ name: 'none' }, []), null);
  assert.equal(testPressingFor(null, [1, 2]), null);
});

test('with no test pressing, the record is the song\'s album as today', () => {
  assert.equal(isTestPressing(3), false);
  assert.deepEqual(recordTracks(S.tracks[3], 3), [3, 4, 5]);
  assert.deepEqual(recordSides(S.tracks[3], 3, true).flatMap(s => s.idx), [3, 4, 5]);
  assert.equal(recordTracks({ tags: {} }, 9), null);
});

test('a song in the playing test pressing plays on the playlist\'s record', () => {
  S.testPressing = testPressingFor({ name: 'Mix' }, [4, 0, 6, 2]);
  assert.equal(isTestPressing(0), true);
  assert.deepEqual(recordTracks(S.tracks[0], 0), [4, 0, 6, 2]);
});

test('a Play next song from outside the playlist plays on its own album (decision 9)', () => {
  S.testPressing = testPressingFor({ name: 'Mix' }, [4, 0, 6]);
  assert.equal(isTestPressing(5), false);
  assert.deepEqual(recordTracks(S.tracks[5], 5), [3, 4, 5]);
});

test('sides split by time in playlist order, across albums and disc numbers', () => {
  // 7 + 4 + 5 + 6 = 22 min: one cut, playlist order kept, disc tags ignored
  S.testPressing = testPressingFor({ name: 'Mix' }, [4, 0, 6, 2]);
  const sides = recordSides(S.tracks[0], 0, true);
  assert.deepEqual(sides.map(s => s.label), ['SIDE A', 'SIDE B']);
  assert.deepEqual(sides.flatMap(s => s.idx), [4, 0, 6, 2]);
  const total = k => sides[k].idx.reduce((n, i) => n + S.tracks[i].duration, 0);
  assert.ok(Math.abs(total(0) - total(1)) <= 7 * MIN);
});

test('a long playlist becomes a double LP with four sides', () => {
  // 8 x 9 min = 72 min: two sides of 36 would be over the 22-minute side cap
  const ids = [];
  for(let k = 0; k < 8; k++){ S.tracks.push(track('l' + k, 'Long ' + (k % 3), 9 * MIN)); ids.push(S.tracks.length - 1); }
  S.testPressing = testPressingFor({ name: 'Long one' }, ids);
  const sides = recordSides(S.tracks[ids[0]], ids[0], true);
  assert.equal(sides.length, 4);
  assert.deepEqual(sides.map(s => s.label), ['SIDE A', 'SIDE B', 'SIDE C', 'SIDE D']);
  assert.deepEqual(sides.flatMap(s => s.idx), ids);
});

test('with Sides turned off, a test pressing has no sides (decision 8)', () => {
  S.testPressing = testPressingFor({ name: 'Mix' }, [4, 0, 6]);
  assert.equal(recordSides(S.tracks[0], 0, false), null);
});

test('sameRecord: two songs of one test pressing share a record even across albums', () => {
  S.testPressing = testPressingFor({ name: 'Mix' }, [4, 0, 6]);
  assert.equal(sameRecord(S.tracks[4], 4, S.tracks[0], 0), true);
  // a song outside the pressing is a record change, even on the same album
  assert.equal(sameRecord(S.tracks[4], 4, S.tracks[5], 5), false);
  assert.equal(sameRecord(S.tracks[5], 5, S.tracks[4], 4), false);
});

test('sameRecord with no test pressing compares albums as today', () => {
  assert.equal(sameRecord(S.tracks[3], 3, S.tracks[5], 5), true);
  assert.equal(sameRecord(S.tracks[3], 3, S.tracks[6], 6), false);
  assert.equal(sameRecord(null, 0, S.tracks[6], 6), false);
});

test('MZF-1 rule 1: an album\'s extras are a record of their own, which plays on its own', async () => {
  const { recordKey } = await import('../../src/pressing/test-pressing.js');
  const t = (id, title, dur) => ({ id, duration: dur, tags: { album: 'Gold', title, artist: 'A', track: 0 } });
  S.tracks = [t('g1', 'Intro', 70), t('g2', 'Ocean Floor', 240), t('g3', 'Paper Moons', 230), t('g4', 'Lagos Rain', 260),
    t('g5', 'Night Bus', 250), t('g6', 'Stay (Bonus Track)', 200), t('g7', 'Voice Memo 3', 70)];
  S.tracks.forEach((x, k) => { x.tags.track = k + 1; });
  assert.deepEqual(recordTracks(S.tracks[1], 1), [0, 1, 2, 3, 4], 'the main LP');
  assert.deepEqual(recordTracks(S.tracks[5], 5), [5, 6], 'the extras record');
  assert.equal(sameRecord(S.tracks[4], 4, S.tracks[5], 5), false, 'the last side ends the album; the extras never run on after it');
  assert.equal(sameRecord(S.tracks[5], 5, S.tracks[6], 6), true);
  assert.equal(recordKey(S.tracks[5], 5), recordKey(S.tracks[0], 0) + ':extras');
  assert.deepEqual(recordSides(S.tracks[5], 5, true).map(s => s.idx), [[5], [6]]);
  assert.deepEqual(recordSides(S.tracks[0], 0, true).flatMap(s => s.idx), [0, 1, 2, 3, 4]);
});

test('MZF-1 rule 2: the versions record is a record of its own too', async () => {
  const { recordKey, companionOf } = await import('../../src/pressing/test-pressing.js');
  const t = (id, title, dur) => ({ id, duration: dur, tags: { album: 'Gold', title, artist: 'A', track: 0 } });
  S.tracks = [t('g1', 'Golden Hour', 235), t('g2', 'Ocean Floor', 245), t('g3', 'Lagos Rain', 260), t('g4', 'Night Bus', 250),
    t('g5', 'Lagos Rain (Club Mix)', 370), t('g6', 'Night Bus (Extended)', 425)];
  S.tracks.forEach((x, k) => { x.tags.track = k + 1; });
  assert.deepEqual(recordTracks(S.tracks[4], 4), [4, 5]);
  assert.equal(companionOf(S.tracks[4], 4), 'versions');
  assert.equal(companionOf(S.tracks[0], 0), null);
  assert.equal(sameRecord(S.tracks[3], 3, S.tracks[4], 4), false);
  assert.equal(recordKey(S.tracks[5], 5), recordKey(S.tracks[0], 0) + ':versions');
});
