import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

/* library/reread.js: songs added before a tag reader was fixed are read
   again, once, and only what was wrong changes. The files here are WAVs with
   their names after the sound, the way the old reader missed them. */
globalThis.window = { devicePixelRatio: 1, addEventListener(){} };
globalThis.requestIdleCallback = fn => setImmediate(fn);
const rows = new Map(), edits = new Map();
const src = p => new URL('../../src/' + p, import.meta.url).href;
mock.module(src('storage/repo.js'), { namedExports: {
  storage: { available: () => true },
  tracks: {
    audio: async id => (rows.get(id) || {}).blob || null,
    update: async (id, change) => { const r = rows.get(id); if(!r) return false; change(r); return true; },
  },
  overlays: { get: async id => edits.get(id) || null },
  meta: { put: async () => {} },
} });
mock.module(src('library/thumbs.js'), { namedExports: {
  async runIdlePass(items, one){ for(const t of items) await one(t); }, async persistTrackDisplay(){} } });
const redrawn = [];
mock.module(src('history/sessions.js'), { namedExports: {
  async migrateChartVersion(){ redrawn.push(Object.values(S.collection).filter(r => r.chartVersion === 0).map(r => r.albumId)); },
  async persistTrackPlayCounts(){}, async persistTrackMetalEligiblePlays(){}, async persistAlbumKeptFor(){}, async persistSeasonSummaries(){} } });
const { S } = await import('../../src/state.js');
const { rereadFiles } = await import('../../src/library/reread.js');
const { trackIdentityKey, albumKey, trackTier } = await import('../../src/record-art/tiers.js');

const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const chunk = (id, data) => Buffer.concat([Buffer.from(id), u32(data.length), data, Buffer.alloc(data.length & 1)]);
function wav(names, rate = 44100){
  const fmt = Buffer.alloc(16); fmt.writeUInt16LE(1, 0); fmt.writeUInt16LE(2, 2); fmt.writeUInt32LE(rate, 4); fmt.writeUInt32LE(rate * 4, 8); fmt.writeUInt16LE(4, 12); fmt.writeUInt16LE(16, 14);
  return new Blob([Buffer.concat([Buffer.from('RIFF'), u32(0), Buffer.from('WAVE'), chunk('fmt ', fmt), chunk('data', Buffer.alloc(90000)),
    chunk('LIST', Buffer.concat([Buffer.from('INFO'), ...Object.entries(names).map(([k, v]) => chunk(k, Buffer.from(v)))]))])]);
}
const nameless = title => ({ title, artist: 'Unknown Artist', album: 'Unknown Album', albumArtist: 'Unknown Artist', track: 0, disc: 0 });
function have(file, blob, { codec = 'WAV', tags = nameless(file.replace(/\.\w+$/, '')), ...more } = {}){
  const t = { id: file + '|9|1', stored: true, name: tags.title, tags: { ...tags }, embeddedTags: tags, details: { loudness: { measured: true }, hookStart: null },
    duration: 1, meta: { codec, rate: 44100, bits: 16, ch: 2, lossless: true }, art: null, ...more };
  rows.set(t.id, { id: t.id, blob, tags, meta: t.meta, details: t.details });
  S.tracks.push(t);
  return t;
}
const SALT = { INAM: 'Salt', IART: 'Nala', IPRD: 'Tide' };
beforeEach(() => {
  rows.clear(); edits.clear(); redrawn.length = 0;
  Object.assign(S, { tracks: [], collection: {}, trackPlayCounts: {}, trackMetalEligiblePlays: {}, trackLastPlayed: {}, trackDisplay: {}, trackMarks: {}, mergedStats: null });
});

test('a song that came in with no names gets them, keeping its id, its measurements and its plays', async () => {
  const t = have('01 file.wav', wav(SALT)), old = trackIdentityKey(t);
  S.trackPlayCounts[old] = 7;
  assert.equal(await rereadFiles(), true);
  assert.deepEqual([t.id, t.name, t.tags.title, t.tags.artist, t.tags.album], ['01 file.wav|9|1', 'Salt', 'Salt', 'Nala', 'Tide']);
  assert.deepEqual([t.details.loudness, t.details.hookStart], [{ measured: true }, null]);
  assert.deepEqual(S.trackPlayCounts, { [trackIdentityKey(t)]: 7 });
  const saved = rows.get(t.id);
  assert.deepEqual([saved.tags.album, saved.details.hookStart, saved.read], ['Tide', null, 2]);
  assert.ok(saved.blob);
  saved.blob = null;   // read once: a second pass never opens the file
  assert.equal(await rereadFiles(), false);
});

test('names typed in Miziki stay, over whatever the file says', async () => {
  const t = have('a.wav', wav(SALT));
  t.tags.title = 'My name'; t.tags.album = 'My album';
  edits.set(t.id, { id: t.id, fields: { title: 'My name', album: 'My album', year: 1999 } });
  await rereadFiles();
  assert.deepEqual([t.tags.title, t.tags.album, t.tags.artist, t.details.year], ['My name', 'My album', 'Nala', 1999]);
  assert.equal(rows.get(t.id).tags.title, 'Salt', 'the file\'s own names are saved under the edits');
  assert.equal(rows.get(t.id).details.year === 1999, false);
});

test('a wrong format is put right and its pressing drawn again', async () => {
  const names = { title: 'Salt', artist: 'Nala', album: 'Tide', albumArtist: 'Nala', track: 1, disc: 0 };
  const t = have('a.wav', wav(SALT), { codec: 'MP2', tags: names, meta: { codec: 'MP2', rate: 16000, bits: null, ch: 1, lossless: false } });
  const id = albumKey(t);
  S.collection[id] = { albumId: id, tier: trackTier(t), chartVersion: 9 };
  await rereadFiles();
  assert.deepEqual(t.meta, { codec: 'WAV', rate: 44100, bits: 16, lossless: true, ch: 2 });
  assert.deepEqual(rows.get(t.id).meta, t.meta);
  assert.deepEqual(redrawn, [[id]]);
  assert.equal(t.tags, S.tracks[0].tags);
  assert.equal(t.tags.title, 'Salt');
});

test('two nameless songs under one old key: nobody can say whose plays they were, so they stay put', async () => {
  const a = have('x.wav', wav(SALT)), b = have('x.wave', wav({ ...SALT, INAM: 'Lamp' }));
  S.trackPlayCounts[trackIdentityKey(a)] = 4;
  const old = trackIdentityKey(b);
  assert.equal(old, trackIdentityKey(a));
  await rereadFiles();
  assert.deepEqual(S.trackPlayCounts, { [old]: 4 });
});

test('songs read right the first time are never opened, and a file with no names in it changes nothing', async () => {
  const fine = have('b.wav', null, { tags: { title: 'Salt', artist: 'Nala', album: 'Tide', albumArtist: 'Nala', track: 1, disc: 0 } });
  const plain = have('c.wav', wav({}));
  assert.equal(await rereadFiles(), false);
  assert.equal(fine.read, undefined);
  assert.deepEqual([plain.tags.title, plain.tags.album, plain.read], ['c', 'Unknown Album', 2]);
});

test('a song deleted while its file was being read is not brought back', async () => {
  const t = have('a.wav', wav(SALT)), blob = rows.get(t.id).blob;
  rows.get(t.id).blob = { arrayBuffer: async () => { rows.delete(t.id); S.tracks = []; return blob.arrayBuffer(); } };
  assert.equal(await rereadFiles(), false);
  assert.equal(rows.size, 0);
});
