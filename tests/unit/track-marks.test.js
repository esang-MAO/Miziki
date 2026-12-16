// BM1 (docs/46_BOOKMARKS.md): the marks store in src/player/marks.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { S } = await import('../../src/state.js');
const {
  isLongTrack, marksFor, marksAtLimit, addMark, removeMark, dropMarksForDeleted,
  LONG_TRACK_SEC, MAX_MARKS,
} = await import('../../src/player/marks.js');

function track(id, duration, title = 'Harbour Night'){
  return { id, duration, tags: { title, artist: 'Ama Sefa', album: 'Low Tide Sessions' } };
}
function reset(){ S.trackMarks = {}; }

test('a track is long from 10:00 up (decision 6)', () => {
  assert.equal(LONG_TRACK_SEC, 600);
  assert.equal(isLongTrack(track('a', 599)), false);
  assert.equal(isLongTrack(track('a', 600)), true);
  assert.equal(isLongTrack(track('a', 4360)), true);
  assert.equal(isLongTrack(null), false);
  assert.equal(isLongTrack(track('a', NaN)), false);
});

test('marks come back in time order, numbered from 1 (decision 7)', () => {
  reset();
  const t = track('a', 4360);
  addMark(t, 1421); addMark(t, 725); addMark(t, 3070.4);
  assert.deepEqual(marksFor(t), [{ n:1, at:725 }, { n:2, at:1421 }, { n:3, at:3070 }]);
});

test('addMark reports the new mark with its number and stamps the entry', () => {
  reset();
  const t = track('a', 4360);
  addMark(t, 1421);
  const r = addMark(t, 725.6);
  assert.deepEqual(r, { added:true, mark:{ n:1, at:726 } });
  assert.equal(typeof S.trackMarks['ama sefa|low tide sessions|harbour night'].updatedAt, 'number');
});

test('a mark within 2 seconds of another is not added, and the existing one comes back (decision 9)', () => {
  reset();
  const t = track('a', 4360);
  addMark(t, 1421);
  const before = S.trackMarks['ama sefa|low tide sessions|harbour night'];
  const r = addMark(t, 1423);
  assert.deepEqual(r, { added:false, mark:{ n:1, at:1421 } });
  assert.equal(marksFor(t).length, 1);
  assert.equal(S.trackMarks['ama sefa|low tide sessions|harbour night'], before);
  assert.equal(addMark(t, 1424).added, true);
});

test('a track holds at most 20 marks (decision 9)', () => {
  reset();
  const t = track('a', 4360);
  for(let i = 0; i < MAX_MARKS; i++) assert.equal(addMark(t, i * 100).added, true);
  assert.equal(marksAtLimit(t), true);
  assert.deepEqual(addMark(t, 3500), { added:false, mark:null });
  assert.equal(marksFor(t).length, 20);
});

test('short tracks take no marks (decision 6)', () => {
  reset();
  const t = track('a', 240);
  assert.deepEqual(addMark(t, 60), { added:false, mark:null });
  assert.deepEqual(marksFor(t), []);
  assert.deepEqual(S.trackMarks, {});
});

test('a mark is clamped inside the track', () => {
  reset();
  const t = track('a', 700.9);
  assert.equal(addMark(t, -5).mark.at, 0);
  assert.equal(addMark(t, 9999).mark.at, 700);
});

test('removeMark renumbers the rest', () => {
  reset();
  const t = track('a', 4360);
  [725, 1421, 3070].forEach(s => addMark(t, s));
  assert.equal(removeMark(t, 2), true);
  assert.deepEqual(marksFor(t), [{ n:1, at:725 }, { n:2, at:3070 }]);
  assert.equal(removeMark(t, 3), false);
  assert.equal(removeMark(t, 0), false);
});

test('removing the last mark leaves a null entry for the backup to read (decision 16)', () => {
  reset();
  const t = track('a', 4360);
  addMark(t, 725);
  removeMark(t, 1);
  const entry = S.trackMarks['ama sefa|low tide sessions|harbour night'];
  assert.equal(entry.at, null);
  assert.equal(typeof entry.updatedAt, 'number');
  assert.deepEqual(marksFor(t), []);
  assert.equal(addMark(t, 900).added, true);
});

test('the same song from another file finds its marks (decision 15)', () => {
  reset();
  addMark(track('file-1', 4360), 1421);
  assert.deepEqual(marksFor(track('file-2', 4361)), [{ n:1, at:1421 }]);
  assert.deepEqual(marksFor(track('file-3', 4360, 'Another Mix')), []);
});

test('dropMarksForDeleted drops a deleted song and keeps one another file still has', () => {
  reset();
  const a = track('a', 4360), b = track('b', 4000, 'Second Set'), aCopy = track('a2', 4360);
  addMark(a, 700); addMark(b, 800);
  assert.equal(dropMarksForDeleted([a], [aCopy]), false);
  assert.deepEqual(marksFor(a), [{ n:1, at:700 }]);
  assert.equal(dropMarksForDeleted([a, b], []), true);
  assert.deepEqual(marksFor(a), []);
  assert.deepEqual(marksFor(b), []);
});

test('a mark is stored as seconds in the track, never a time of day (decision 8)', () => {
  reset();
  const t = track('a', 4360);
  addMark(t, 1421);
  const entry = S.trackMarks['ama sefa|low tide sessions|harbour night'];
  assert.deepEqual(Object.keys(entry).sort(), ['at', 'updatedAt']);
  assert.ok(entry.at.every(Number.isInteger));
});
