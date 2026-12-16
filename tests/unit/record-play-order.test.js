import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// A record started from the crate plays from track 1, in order, and the
// gatefold opens on track 1. Same stubs as crate-model.test.js.
globalThis.window = { devicePixelRatio: 1 };
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, {
  namedExports: { queueSave(){} },
});

const { ensureCrateModel, recordPlayIdx } = await import('../../src/crate/model.js');
const { albumPlayOrder } = await import('../../src/library/model.js');
const { S } = await import('../../src/state.js');

function t(id, track, disc, title){
  return { id, addedAt: 0, index: 0,
    tags: { title: title || id, artist: 'Artist', album: 'Album', albumArtist: 'Artist', track, disc },
    details: { genre: '', year: 0 } };
}

// imported out of order: disc 2 track 1, disc 1 track 3, disc 1 track 1, disc 1 track 2
function reset(extra){
  Object.assign(S, {
    tracks: [t('d2t1', 1, 2, 'Alpha'), t('d1t3', 3, 1, 'Bravo'), t('d1t1', 1, 1, 'Delta'), t('d1t2', 2, 1, 'Charlie')],
    index: -1, albumSort: {}, albumOrder: {},
    crate: {pos: null, model: null, modelGroup: null, modelDirty: true, coldStartDone: false,
      pendingJumpKey: null, pendingJumpVariant: null, pendingJumpAlbum: null, sectionPos: {}},
    crateGroup: 'az', crateAnchor: null,
  }, extra);
}
const ids = list => list.map(i => S.tracks[i].id);
const record = () => ensureCrateModel().items.find(it => it.type === 'rec');

test('a crate record lists its tracks by disc and track number, not import order', () => {
  reset();
  assert.deepEqual(ids(record().idx), ['d1t1', 'd1t2', 'd1t3', 'd2t1']);
});

test('recordPlayIdx: an album plays from track 1 in order', () => {
  reset();
  assert.deepEqual(ids(recordPlayIdx(record())), ['d1t1', 'd1t2', 'd1t3', 'd2t1']);
});

test('recordPlayIdx follows the order the gatefold lists: by title, or a saved Track order', () => {
  reset({ albumSort: { Album: 'title' } });
  assert.deepEqual(ids(recordPlayIdx(record())), ['d2t1', 'd1t3', 'd1t2', 'd1t1']);
  reset({ albumSort: { Album: 'manual' }, albumOrder: { Album: ['d1t3', 'd1t1'] } });
  // saved ids first in their saved order, then anything not in it by track number
  assert.deepEqual(ids(recordPlayIdx(record())), ['d1t3', 'd1t1', 'd1t2', 'd2t1']);
});

test('albumPlayOrder never writes the saved Track order', () => {
  reset({ albumSort: { Album: 'manual' } });
  albumPlayOrder('Album', [0, 1]);
  assert.deepEqual(S.albumOrder, {});
});

test('recordPlayIdx: nothing for an empty record, and a loose-tracks record as it stands', () => {
  reset();
  assert.deepEqual(recordPlayIdx(null), []);
  assert.deepEqual(recordPlayIdx({ kind: 'loose', idx: [2, 0] }), [2, 0]);
});

test('every crate Play, Play next and Add to queue for a record goes through recordPlayIdx', () => {
  const src = readFileSync(new URL('../../src/crate/view.js', import.meta.url), 'utf8');
  assert.equal((src.match(/recordPlayIdx\(item\)/g) || []).length, 5);
  // the one left is a divider's Play all, whose list is its records' own (now sorted) lists
  assert.equal((src.match(/setQueue\(item\.idx, 0, true\)/g) || []).length, 1);
  assert.ok(!/sealedQuietPlay\(item\.idx/.test(src));
});

test('the gatefold scrolls its lists to the top once the overlay is shown', () => {
  const src = readFileSync(new URL('../../src/gatefold/view.js', import.meta.url), 'utf8');
  const open = src.slice(src.indexOf('export function openGatefold('), src.indexOf('export async function closeGatefold('));
  const shown = open.indexOf("overlay.classList.add('open')");
  const reset = open.indexOf('gatefoldScrollListsToTop()');
  assert.ok(shown > 0 && reset > shown, 'reset after the overlay is shown');
  assert.match(src, /function gatefoldScrollListsToTop\(\)\{\s*\['#gfTracklist', '#gfFlatBody', '#gfLeft'\]/);
});
