import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

/* ================= BM4: marks in the account backup =================
   docs/46_BOOKMARKS.md, decision 16: a track's marks back up the same
   per-key last-write-wins way albumKeptFor does, keyed by the track's
   identity key, with a removal winning by its stamp like any other write.

   backup.js's storage and image helpers are stubbed exactly as
   backup-sync.test.js does (see that file's header for why); everything
   else loads for real. */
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
async function fakeSha256Hex(bytes){
  const str = (bytes instanceof Uint8Array) ? Array.from(bytes).join(',') : String(bytes);
  let h = 0;
  for(let i = 0; i < str.length; i++){ h = ((h << 5) - h + str.charCodeAt(i)) | 0; }
  return Math.abs(h).toString(16).padStart(64, '0').slice(0, 64);
}
mock.module(new URL('../../src/sync/images.js', import.meta.url).href, {
  namedExports: {
    sha256Hex: fakeSha256Hex,
    prepareCoverUpload: async blob => ({ blob, hash: 'stub' }),
    prepareAvatarUpload: async blob => ({ blob, hash: 'stub' }),
  },
});

const { S } = await import('../../src/state.js');
const { albumKey } = await import('../../src/library/album-key.js');
const { toDoc, validateDoc, canonicalStringify } = await import('../../src/sync/backup-doc.js');
const { mergeRows } = await import('../../src/sync/merge.js');
const { trackIdentityKey } = await import('../../src/record-art/tiers.js');
const { addMark, removeMark, marksFor, dropMarksForDeleted } = await import('../../src/player/marks.js');
const { pullBackupOnForeground, collectLocalDownloadData } = await import('../../src/sync/backup.js');

const MIX = { id: 'm1', duration: 3600, tags: { title: 'Harbour Night', artist: 'Ama Sefa', album: 'Low Tide Sessions', albumArtist: 'Ama Sefa' } };
const SET = { id: 's1', duration: 2400, tags: { title: 'Live at Kumasi', artist: 'Kofi Ansah', album: 'Nights', albumArtist: 'Kofi Ansah' } };
const MIX_KEY = trackIdentityKey(MIX);
const SET_KEY = trackIdentityKey(SET);

function local(deviceId, overrides){
  return Object.assign({
    deviceId, historyClearedAt: 0, tracks: [],
    playlists: [], albumOrder: {}, albumSort: {},
    albumDisplay: {}, trackDisplay: {}, albumEdge: {}, albumLookPref: {},
    prefs: {}, profileName: '', picture: null,
    trackPlayCounts: {}, sessionCounts: {}, metalEligibleSessions: {}, trackMetalEligiblePlays: {},
    trackLastPlayed: {}, albumLastPlayed: {}, albumFirstPlayed: {}, rareUnlocked: {}, achievements: {}, collection: {},
    sealedIds: [], brokenSealIds: [], overlaysRaw: [], updatedAt: {}, playlistMembershipAt: {},
    trackMarks: {},
  }, overrides);
}

function freshState(){
  S.tracks = []; S.playlists = []; S.albumOrder = {}; S.albumSort = {};
  S.albumDisplay = {}; S.trackDisplay = {}; S.albumEdge = {}; S.albumLookPref = {};
  S.profile = { name: '', username: '', art: null, artBlob: null, pictureHash: null };
  S.trackPlayCounts = {}; S.sessionCounts = {}; S.metalEligibleSessions = {};
  S.trackMetalEligiblePlays = {}; S.trackLastPlayed = {}; S.albumLastPlayed = {};
  S.rareUnlocked = {}; S.achievements = {}; S.collection = {};
  S.sealed = new Set(); S.sealedBroken = new Set();
  S.backupUpdatedAt = { albumOrder:{}, albumSort:{}, prefs:{}, trackMarks:{}, profileName:0, picture:0 };
  S.backupSeq = 0;
  S.historyClearedAt = 0; S.deviceId = null; S.deviceLabel = null; S.backupRestoredFor = null;
  S.phasePlayCounts = {}; S.phasePlayCountsByDay = {}; S.albumPhaseCounts = {}; S.rhythmPushedAt = 0;
  S.trackMarks = {};
  metaStore.clear();
}

test('a new mark is stamped for the backup and uploads under its track', () => {
  freshState();
  addMark(MIX, 725);
  const stamp = S.backupUpdatedAt.trackMarks[MIX_KEY];
  assert.ok(stamp && stamp.seq > 0 && stamp.at > 0);
  const doc = toDoc(local('a', { trackMarks: S.trackMarks, updatedAt: S.backupUpdatedAt }));
  const entry = doc.itemWrites.trackMarks.find(e => e.key === MIX_KEY);
  assert.deepEqual(entry.value.at, [725]);
  assert.equal(entry.seq, stamp.seq);
  assert.equal(validateDoc(doc), true);
});

test('removing a mark and deleting the song each restamp the track', () => {
  freshState();
  addMark(MIX, 725);
  const first = S.backupUpdatedAt.trackMarks[MIX_KEY].seq;
  removeMark(MIX, 1);
  const second = S.backupUpdatedAt.trackMarks[MIX_KEY].seq;
  assert.ok(second > first);
  addMark(MIX, 900);
  dropMarksForDeleted([MIX], []);
  assert.ok(S.backupUpdatedAt.trackMarks[MIX_KEY].seq > second);
  assert.equal(S.trackMarks[MIX_KEY], undefined);
});

test('marks on different tracks from two devices both survive', () => {
  const a = toDoc(local('a', {
    trackMarks: { [MIX_KEY]: { at: [725], updatedAt: 100 } },
    updatedAt: { trackMarks: { [MIX_KEY]: { seq: 1, at: 100 } } },
  }));
  const b = toDoc(local('b', {
    trackMarks: { [SET_KEY]: { at: [60, 1200], updatedAt: 900 } },
    updatedAt: { trackMarks: { [SET_KEY]: { seq: 1, at: 900 } } },
  }));
  const merged = mergeRows([a, b]).itemWrites.trackMarks;
  assert.deepEqual(merged[MIX_KEY].at, [725]);
  assert.deepEqual(merged[SET_KEY].at, [60, 1200]);
});

test('the later edit to the same track wins', () => {
  const a = toDoc(local('a', {
    trackMarks: { [MIX_KEY]: { at: [725], updatedAt: 100 } },
    updatedAt: { trackMarks: { [MIX_KEY]: { seq: 1, at: 100 } } },
  }));
  const b = toDoc(local('b', {
    trackMarks: { [MIX_KEY]: { at: [725, 1421], updatedAt: 500 } },
    updatedAt: { trackMarks: { [MIX_KEY]: { seq: 2, at: 500 } } },
  }));
  assert.deepEqual(mergeRows([a, b]).itemWrites.trackMarks[MIX_KEY].at, [725, 1421]);
  assert.deepEqual(mergeRows([b, a]).itemWrites.trackMarks[MIX_KEY].at, [725, 1421]);
});

test('a later removal beats an older add, whether the last mark went or the song did', () => {
  const add = toDoc(local('a', {
    trackMarks: { [MIX_KEY]: { at: [725], updatedAt: 100 }, [SET_KEY]: { at: [60], updatedAt: 100 } },
    updatedAt: { trackMarks: { [MIX_KEY]: { seq: 1, at: 100 }, [SET_KEY]: { seq: 1, at: 100 } } },
  }));
  const removed = toDoc(local('b', {
    // MIX: its last mark was removed (at: null); SET: the song was deleted (stamp, no value)
    trackMarks: { [MIX_KEY]: { at: null, updatedAt: 500 } },
    updatedAt: { trackMarks: { [MIX_KEY]: { seq: 2, at: 500 }, [SET_KEY]: { seq: 2, at: 500 } } },
  }));
  const merged = mergeRows([add, removed]).itemWrites.trackMarks;
  assert.equal(merged[MIX_KEY].at, null);
  assert.equal(SET_KEY in merged, false);
});

test('marks saved before the backup knew about them are settled by their own time, not by device', () => {
  // no stamps at all on either side; device "b" would win a pure tie
  const a = toDoc(local('a', { trackMarks: { [MIX_KEY]: { at: [725, 1421], updatedAt: 900 } } }));
  const b = toDoc(local('b', { trackMarks: { [MIX_KEY]: { at: [725], updatedAt: 100 } } }));
  assert.deepEqual(mergeRows([a, b]).itemWrites.trackMarks[MIX_KEY].at, [725, 1421]);
});

test('a doc from before BM4, with no trackMarks at all, merges as no marks', () => {
  const a = toDoc(local('a'));
  delete a.itemWrites.trackMarks;
  assert.deepEqual(mergeRows([a]).itemWrites.trackMarks, {});
  assert.equal(validateDoc(a), true);
});

function pullClient(remoteDoc, checksum, updatedAt = 't1'){
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'user-1', email: 'a@b.test' } } }) },
    rpc(){ return Promise.resolve({ error: null }); },
    from(){
      return {
        select(cols){
          if(cols.indexOf('checksum') >= 0){
            return { in(){ return Promise.resolve({ data: [{ device_id: 'device-b', doc: remoteDoc, updated_at: updatedAt, checksum }], error: null }); } };
          }
          return Promise.resolve({ data: [{ device_id: 'device-b', updated_at: updatedAt }], error: null });
        },
      };
    },
  };
}
async function settle(){ for(let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); }

test('a pull brings another device\'s marks onto this one and saves them', async () => {
  freshState();
  S.tracks = [MIX];
  addMark(MIX, 725);   // this device's own mark on MIX
  const mine = S.trackMarks[MIX_KEY];
  const remoteDoc = toDoc(local('device-b', {
    trackMarks: {
      [SET_KEY]: { at: [1200, 60], updatedAt: 900 },
      'bad|key|shape': 'not a mark',
    },
    updatedAt: { trackMarks: { [SET_KEY]: { seq: 1, at: 900 }, 'bad|key|shape': { seq: 1, at: 900 } } },
  }));
  const checksum = await fakeSha256Hex(new TextEncoder().encode(canonicalStringify(remoteDoc)));
  globalThis.MizikiSocial = { getClient(){ return pullClient(remoteDoc, checksum); }, on(){}, status(){ return { auth: 'signedOut' }; } };
  pullBackupOnForeground();
  await settle();
  // the other device's track arrives sorted; this device's own track keeps the same marks,
  // so its tags and dots have nothing to rebuild
  assert.deepEqual(S.trackMarks[SET_KEY].at, [60, 1200]);
  assert.deepEqual(S.trackMarks[MIX_KEY].at, mine.at);
  assert.deepEqual(marksFor(MIX), [{ n: 1, at: 725 }]);
  assert.equal('bad|key|shape' in S.trackMarks, false);
  assert.deepEqual(metaStore.get('trackMarks'), S.trackMarks);
});

test('a pull brings which record keeps a shared title, and both devices then agree', async () => {
  freshState();
  const live = artist => ({ id: artist, name: 'x', tags: { title: 'One', artist, albumArtist: artist, album: 'Live', track: 1, disc: 1 } });
  S.tracks = [live('First'), live('Second')];
  const remoteDoc = toDoc(local('device-b', {
    albumSplits: { live: { first: 'first', second: '' }, broken: 'no' },
    updatedAt: { albumSplits: { live: { seq: 1, at: 900 }, broken: { seq: 1, at: 900 } } },
  }));
  assert.equal(validateDoc(remoteDoc), true);
  const checksum = await fakeSha256Hex(new TextEncoder().encode(canonicalStringify(remoteDoc)));
  globalThis.MizikiSocial = { getClient(){ return pullClient(remoteDoc, checksum, 't2'); }, on(){}, status(){ return { auth: 'signedOut' }; } };
  pullBackupOnForeground();
  await settle();
  assert.deepEqual(S.albumSplits, { live: { first: 'first', second: '' } });
  assert.deepEqual(S.tracks.map(albumKey), ['live|first', 'live']);
  assert.deepEqual(metaStore.get('albumSplits'), S.albumSplits);
  S.albumSplits = {};
});

test('Download my data includes marks', () => {
  freshState();
  globalThis.MizikiSocial = undefined;
  addMark(MIX, 725);
  const out = collectLocalDownloadData();
  assert.deepEqual(out.local.trackMarks[MIX_KEY].at, [725]);
  assert.deepEqual(JSON.parse(JSON.stringify(out)).local.trackMarks[MIX_KEY].at, [725]);
});
