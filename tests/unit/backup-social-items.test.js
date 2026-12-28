import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

/* ================= SO2: ratings, sleeve notes and pins in the backup ======
   docs/52_SOCIAL_OFF.md, SO2: your own rating, sleeve note and note anchor
   back up per album (last write wins per albumKey, like albumKeptFor), and
   the records in rotation back up as one last-write-wins list. The values
   stay in MizikiSocial's own state; the backup stamps them when that module
   reports a local edit, and hands the merged result back to it.

   backup.js's storage and image helpers are stubbed exactly as
   backup-track-marks.test.js does; everything else loads for real,
   including src/miziki-social.js (never init()'d, so it stays local-only). */
const metaStore = new Map();
mock.module(new URL('../../src/storage/repo.js', import.meta.url).href, {
  namedExports: {
    meta: {
      async get(k){ return metaStore.has(k) ? metaStore.get(k) : null; },
      async put(k, v){ metaStore.set(k, v); },
    },
    overlays: { async all(){ return []; }, async get(){ return null; }, async put(){}, async del(){} },
    artwork: { async get(){ return null; }, async put(){}, async del(){} },
    profile: { async get(){ return null; }, async put(){} },
    achievements: { async put(){} },
    collection: { async put(){} },
  },
});
mock.module(new URL('../../src/sync/images.js', import.meta.url).href, {
  namedExports: {
    sha256Hex: async () => '0'.repeat(64),
    prepareCoverUpload: async blob => ({ blob, hash: 'stub' }),
    prepareAvatarUpload: async blob => ({ blob, hash: 'stub' }),
  },
});

await import('../../src/miziki-social.js');
const M = globalThis.MizikiSocial;
const { S } = await import('../../src/state.js');
const { toDoc, validateDoc } = await import('../../src/sync/backup-doc.js');
const { mergeRows } = await import('../../src/sync/merge.js');
const { initBackupSync, collectLocalDownloadData } = await import('../../src/sync/backup.js');
initBackupSync();

const BLUE = 'kind of blue', LOVE = 'a love supreme', GIANT = 'giant steps';

function local(deviceId, overrides){
  return Object.assign({
    deviceId, historyClearedAt: 0, tracks: [],
    playlists: [], albumOrder: {}, albumSort: {},
    albumDisplay: {}, trackDisplay: {}, albumEdge: {}, albumLookPref: {},
    prefs: {}, profileName: '', picture: null,
    trackPlayCounts: {}, sessionCounts: {}, metalEligibleSessions: {}, trackMetalEligiblePlays: {},
    trackLastPlayed: {}, albumLastPlayed: {}, albumFirstPlayed: {}, rareUnlocked: {}, achievements: {}, collection: {},
    sealedIds: [], brokenSealIds: [], overlaysRaw: [], updatedAt: {}, playlistMembershipAt: {},
    trackMarks: {}, albumRating: {}, albumSleeveNote: {}, albumNoteAnchor: {}, pins: [],
  }, overrides);
}
const stamp = (seq, at) => ({ seq, at: at || seq * 1000 });

function resetSocial(){
  const X = M._internals.X;
  X.state.items = {};
  X.state.pins = [];
}
function resetBackup(){
  S.backupUpdatedAt = { albumOrder:{}, albumSort:{}, prefs:{}, trackMarks:{},
    albumRating:{}, albumSleeveNote:{}, albumNoteAnchor:{}, profileName:0, picture:0, pins:0 };
  S.backupSeq = 0;
  metaStore.clear();
}

/* ---------------- the doc ---------------- */

test('ratings, notes and anchors upload per album, with their stamps', () => {
  const doc = toDoc(local('dev-a', {
    albumRating: { [BLUE]: 5 },
    albumSleeveNote: { [BLUE]: 'Sunday mornings' },
    albumNoteAnchor: { [BLUE]: { side: 'A', track: 2 } },
    updatedAt: { albumRating: { [BLUE]: stamp(3) }, albumSleeveNote: { [LOVE]: stamp(4) } },
  }));
  assert.deepEqual(doc.itemWrites.albumRating, [{ key: BLUE, seq: 3, at: 3000, deviceId: 'dev-a', value: 5 }]);
  // LOVE has a stamp and no value: a cleared note, sent as a tombstone
  const notes = Object.fromEntries(doc.itemWrites.albumSleeveNote.map(e => [e.key, e.value]));
  assert.deepEqual(notes, { [BLUE]: 'Sunday mornings', [LOVE]: null });
  assert.deepEqual(doc.itemWrites.albumNoteAnchor[0].value, { side: 'A', track: 2 });
  assert.equal(validateDoc(doc), true);
});

test('pins upload as one list; an unstamped empty list is left out', () => {
  assert.equal(toDoc(local('dev-a')).lastWrite.pins, undefined);
  const legacy = toDoc(local('dev-a', { pins: [BLUE, LOVE] })).lastWrite.pins;
  assert.deepEqual(legacy, { seq: 0, at: 0, deviceId: 'dev-a', value: [BLUE, LOVE] });
  // a stamped empty list is a real "unpinned everything" and goes out
  const cleared = toDoc(local('dev-a', { pins: [], updatedAt: { pins: stamp(7) } })).lastWrite.pins;
  assert.deepEqual(cleared.value, []);
});

test('a doc with a malformed pins list is refused', () => {
  const doc = toDoc(local('dev-a', { pins: [BLUE] }));
  assert.equal(validateDoc(doc), true);
  doc.lastWrite.pins.value = [BLUE, 42];
  assert.equal(validateDoc(doc), false);
});

/* ---------------- the merge ---------------- */

test('a rating on one phone and a note on another both survive the merge', () => {
  const a = toDoc(local('dev-a', { albumRating: { [BLUE]: 4 }, updatedAt: { albumRating: { [BLUE]: stamp(5) } } }));
  const b = toDoc(local('dev-b', { albumSleeveNote: { [BLUE]: 'Late nights' }, updatedAt: { albumSleeveNote: { [BLUE]: stamp(6) } } }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.itemWrites.albumRating, { [BLUE]: 4 });
  assert.deepEqual(merged.itemWrites.albumSleeveNote, { [BLUE]: 'Late nights' });
});

test('a later clear wins over an older rating, and an old unstamped rating loses to any edit', () => {
  const a = toDoc(local('dev-a', { albumRating: { [BLUE]: 3, [LOVE]: 2 }, updatedAt: { albumRating: { [BLUE]: stamp(5) } } }));
  const b = toDoc(local('dev-b', { albumRating: { [LOVE]: 5 }, updatedAt: { albumRating: { [BLUE]: stamp(8), [LOVE]: stamp(1) } } }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.itemWrites.albumRating, { [LOVE]: 5 });
});

test('the newest pin list wins, and a phone that never pinned anything clears nothing', () => {
  const a = toDoc(local('dev-a', { pins: [BLUE, LOVE], updatedAt: { pins: stamp(4) } }));
  const b = toDoc(local('dev-b', { pins: [GIANT], updatedAt: { pins: stamp(9) } }));
  assert.deepEqual(mergeRows([a, b]).lastWrite.pins, [GIANT]);
  const fresh = toDoc(local('dev-z'));
  assert.deepEqual(mergeRows([a, fresh]).lastWrite.pins, [BLUE, LOVE]);
  assert.equal(mergeRows([fresh]).lastWrite.pins, undefined);
});

/* ---------------- MizikiSocial's side ---------------- */

test('each local edit is reported, and stamped for the backup', () => {
  resetSocial(); resetBackup();
  const seen = [];
  const off = M.on('localEdit', e => seen.push(e));
  M.setRating(BLUE, 4);
  M.setNote(BLUE, 'Sunday mornings');
  M.setNoteAnchor(BLUE, { side: 'B', track: 1 });
  M.pin(LOVE); M.pin(BLUE); M.movePin(BLUE, 0); M.unpin(LOVE);
  M.setVisibility(BLUE, 'friends');   // social-only: not reported
  off();
  assert.deepEqual(seen.map(e => e.field), ['rating', 'note', 'anchor', 'pins', 'pins', 'pins', 'pins']);
  assert.equal(S.backupUpdatedAt.albumRating[BLUE].seq > 0, true);
  assert.equal(S.backupUpdatedAt.albumSleeveNote[BLUE].seq > S.backupUpdatedAt.albumRating[BLUE].seq, true);
  assert.equal(S.backupUpdatedAt.albumNoteAnchor[BLUE].seq > 0, true);
  assert.equal(S.backupUpdatedAt.pins.seq, S.backupSeq);
  assert.deepEqual(M.backupItems(), {
    ratings: { [BLUE]: 4 }, notes: { [BLUE]: 'Sunday mornings' },
    anchors: { [BLUE]: { side: 'B', track: 1 } }, pins: [BLUE],
  });
});

test('adopting the merged backup takes values in, clears what is gone, and reports no edit', () => {
  resetSocial(); resetBackup();
  M.setRating(GIANT, 2);
  M.setNote(GIANT, 'Too fast');
  const seen = [];
  const off = M.on('localEdit', e => seen.push(e));
  const changed = M.adoptFromBackup({
    ratings: { [BLUE]: 5, [LOVE]: 9 },          // 9 is out of range: no value
    notes: { [BLUE]: '  Sunday\nmornings  ' },
    anchors: { [BLUE]: { side: 'A', track: 3 }, [LOVE]: { side: '', track: 1 } },
    pins: [BLUE, BLUE, LOVE, 'a', 'b', 'c', 'd', 7],
  });
  off();
  assert.equal(changed, true);
  assert.deepEqual(seen, []);
  const blue = M.getAlbumSocial(BLUE);
  assert.equal(blue.rating, 5);
  assert.equal(blue.note, 'Sunday mornings');
  assert.deepEqual(blue.noteAnchor, { side: 'A', track: 3 });
  assert.equal(M.getAlbumSocial(LOVE).rating, null);
  assert.equal(M.getAlbumSocial(LOVE).noteAnchor, null);
  // GIANT had a rating and note here that no device has any more
  assert.equal(M.getAlbumSocial(GIANT).rating, null);
  assert.equal(M.getAlbumSocial(GIANT).note, null);
  const g = M._internals.X.state.items[GIANT];
  assert.equal(g.pendingClear.rating && g.pendingClear.note, true);
  // deduped, strings only, capped at five
  assert.deepEqual(M.getPins(), [BLUE, LOVE, 'a', 'b', 'c']);
  // the same merge again changes nothing
  assert.equal(M.adoptFromBackup({ ratings: { [BLUE]: 5 }, notes: { [BLUE]: 'Sunday mornings' },
    anchors: { [BLUE]: { side: 'A', track: 3 } }, pins: [BLUE, LOVE, 'a', 'b', 'c'] }), false);
});

test('no merged pin list leaves this phone\u2019s pins alone', () => {
  resetSocial();
  M.pin(BLUE);
  M.adoptFromBackup({ ratings: {}, notes: {}, anchors: {}, pins: undefined });
  assert.deepEqual(M.getPins(), [BLUE]);
});

/* ---------------- Download my data ---------------- */

test('Download my data includes ratings, notes, anchors and pins', () => {
  resetSocial(); resetBackup();
  S.tracks = []; S.playlists = []; S.sealed = new Set(); S.sealedBroken = new Set();
  M.setRating(BLUE, 3);
  M.setNote(LOVE, 'Every January');
  M.pin(BLUE);
  const out = collectLocalDownloadData().local;
  assert.deepEqual(out.albumRating, { [BLUE]: 3 });
  assert.deepEqual(out.albumSleeveNote, { [LOVE]: 'Every January' });
  assert.deepEqual(out.albumNoteAnchor, {});
  assert.deepEqual(out.pins, [BLUE]);
});
