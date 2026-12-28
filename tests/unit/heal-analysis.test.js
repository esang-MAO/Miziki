import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { DB } from '../../src/storage/idb.js';

// healAnalysis() (src/library/thumbs.js) replaces what used to be two
// separate heal passes, healLoudness() and healHooks() -- each
// independently decoding the same track's full audio when it needed both
// measurements, and run concurrently (unawaited) from main.js/import.js.
// That meant two full PCM decodes of the same long track alive in memory
// at once, which crashed real libraries with several 10-15 minute tracks
// (2026-11-16, Ken). analyzeTrack() already returns both measurements
// from one decode, so this file's main job is proving the merged pass
// decodes each qualifying track exactly once.
//
// thumbs.js's own wide real dependency chain (edit.js, credits.js,
// profile/screens.js, crate/model.js, audio/engine.js) is stopped at the
// door the same way tests/unit/lockscreen-artwork.test.js already does for
// the same module.
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, {
  namedExports: { queueSave(){} },
});
mock.module(new URL('../../src/main.js', import.meta.url).href, {
  namedExports: { queueSave(){} },
});
mock.module(new URL('../../src/library/edit.js', import.meta.url).href, {
  namedExports: { cropSquareImage: async () => null },
});
mock.module(new URL('../../src/library/credits.js', import.meta.url).href, {
  namedExports: { rebuildPeopleIndex(){}, updateCreditsButtonForCurrent(){} },
});
mock.module(new URL('../../src/profile/screens.js', import.meta.url).href, {
  namedExports: { renderProfile(){} },
});
mock.module(new URL('../../src/crate/model.js', import.meta.url).href, {
  namedExports: { invalidateCrateModel(){} },
});

const decodeCalls = [];
let onDecode = null;   // something that happens while a song is being measured
mock.module(new URL('../../src/audio/engine.js', import.meta.url).href, {
  namedExports: {
    decodeAudioFile: async (raw) => { decodeCalls.push(raw); if(onDecode) await onDecode(); return { numberOfChannels: 1, sampleRate: 44100, getChannelData(){ return new Float32Array(4); } }; },
    ensureContext: async () => {},
  },
});

const analyzeCalls = [];
let analyzeResult = { loudness: { measured: true, truePeakVersion: 2 }, hook: { hookStart: 10, hookEnd: 20 } };
mock.module(new URL('../../src/audio/analysis-client.js', import.meta.url).href, {
  namedExports: {
    analyzeTrack: async (channels, sampleRate) => { analyzeCalls.push({ channels, sampleRate }); return analyzeResult; },
  },
});

// PS2 (docs/59_PRESSINGS_250.md): healReleaseDates() reads a file's tags
// once; the reader is stubbed to whatever date the test sets
let fileReleaseDate = '';
mock.module(new URL('../../src/library/tags/index.js', import.meta.url).href, {
  namedExports: {
    readDetails: () => ({ releaseDate: fileReleaseDate }),
    emptyDetails: () => ({ releaseDate: '' }),
  },
});

const { healAnalysis, healReleaseDates, releaseDateForYear } = await import('../../src/library/thumbs.js');
const { S } = await import('../../src/state.js');
const { tracks } = await import('../../src/storage/repo.js');

function fakeTrack(overrides){
  return Object.assign({
    id: 't1', stored: true, duration: 60, meta: { ch: 2 },
    tags: { title: 'T', artist: 'A', album: 'Al', albumArtist: 'A', track: 1 },
    details: {},
  }, overrides);
}

function freshIndexedDB(){
  const factory = new IDBFactory();
  globalThis.indexedDB = factory;
  return factory;
}
function resetDB(){ DB.db = null; DB.ok = false; }
async function openFresh(){
  freshIndexedDB();
  resetDB();
  const { storage } = await import('../../src/storage/repo.js');
  await storage.open();
}

function resetState(overrides){
  Object.assign(S, { tracks: [] }, overrides);
  decodeCalls.length = 0; onDecode = null;
  analyzeCalls.length = 0;
  analyzeResult = { loudness: { measured: true, truePeakVersion: 2 }, hook: { hookStart: 10, hookEnd: 20 } };
}

test('healAnalysis: a track missing both loudness and hookStart is decoded exactly once, not twice', async () => {
  await openFresh();
  const t = fakeTrack({ id: 't1', details: {} });
  resetState({ tracks: [t] });
  await tracks.put({ id: 't1', blob: new Blob(['x']) });

  await healAnalysis();

  assert.equal(decodeCalls.length, 1);
  assert.equal(analyzeCalls.length, 1);
  assert.deepEqual(t.details.loudness, { measured: true, truePeakVersion: 2 });
  assert.equal(t.details.hookStart, 10);
  assert.equal(t.details.hookEnd, 20);
  DB.db.close();
});

test('healAnalysis: a track that only needs hookStart still gets a single decode and both fields written', async () => {
  await openFresh();
  const t = fakeTrack({ id: 't1', details: { loudness: { measured: true, truePeakVersion: 2 } } });
  resetState({ tracks: [t] });
  await tracks.put({ id: 't1', blob: new Blob(['x']) });

  await healAnalysis();

  assert.equal(decodeCalls.length, 1);
  assert.equal(t.details.hookStart, 10);
  DB.db.close();
});

test('healAnalysis: a fully-measured track (current loudness version, a hookStart and both edge silences) is skipped entirely', async () => {
  await openFresh();
  const t = fakeTrack({ id: 't1', details: { loudness: { measured: true, truePeakVersion: 2 }, hookStart: 5, hookEnd: 15, headSilenceSec: 0.4, tailSilenceSec: 1.2 } });
  resetState({ tracks: [t] });
  await tracks.put({ id: 't1', blob: new Blob(['x']) });

  await healAnalysis();

  assert.equal(decodeCalls.length, 0);
  assert.equal(t.details.hookStart, 5);
  DB.db.close();
});

test('MZF-1 rule 5: a track measured before edge silence existed is decoded once for it, with no second loudness or hook run', async () => {
  await openFresh();
  const t = fakeTrack({ id: 't1', details: { loudness: { measured: true, truePeakVersion: 2 }, hookStart: 5, hookEnd: 15 } });
  resetState({ tracks: [t] });
  await tracks.put({ id: 't1', blob: new Blob(['x']) });

  await healAnalysis();

  assert.equal(decodeCalls.length, 1);
  assert.equal(analyzeCalls.length, 0);
  assert.equal(t.details.headSilenceSec, 0);
  assert.equal(t.details.tailSilenceSec, 0);
  assert.equal(t.details.hookStart, 5, 'the hook already found stays');
  DB.db.close();
});

test('healAnalysis: a song with no hook to find is measured once, not at every launch', async () => {
  await openFresh();
  const t = fakeTrack({ id: 't1' });
  resetState({ tracks: [t] });
  analyzeResult = { loudness: { measured: true, truePeakVersion: 2 }, hook: null };
  await tracks.put({ id: 't1', blob: new Blob(['x']) });
  await healAnalysis();
  const saved = (await tracks.get('t1')).details;
  assert.equal(saved.hookStart, null);
  t.details = JSON.parse(JSON.stringify(saved));   // the next launch
  await healAnalysis();
  assert.equal(decodeCalls.length, 1);
  DB.db.close();
});

test('healAnalysis: a song deleted while it was being measured stays deleted', async () => {
  await openFresh();
  resetState({ tracks: [fakeTrack({ id: 't1' })] });
  await tracks.put({ id: 't1', blob: new Blob(['x']) });
  onDecode = () => tracks.del('t1');
  await healAnalysis();
  assert.equal(decodeCalls.length, 1);
  assert.deepEqual(await tracks.all(), []);
  DB.db.close();
});

test('healAnalysis: a better copy put in meanwhile is not given the old one\'s measurements', async () => {
  await openFresh();
  const t = fakeTrack({ id: 't1' }), fresh = { year: 1977 };
  resetState({ tracks: [t] });
  await tracks.put({ id: 't1', blob: new Blob(['old']) });
  onDecode = async () => { await tracks.update('t1', rec => { rec.blob = new Blob(['new copy']); rec.details = fresh; }); t.details = fresh; };
  await healAnalysis();
  assert.deepEqual(t.details, { year: 1977 });
  const rec = await tracks.get('t1');
  assert.deepEqual(rec.details, { year: 1977 });
  assert.equal(rec.blob.size, 8);
  DB.db.close();
});

test('healAnalysis: a track with no details object yet is left for healDetails() first', async () => {
  await openFresh();
  const t = fakeTrack({ id: 't1', details: null });
  resetState({ tracks: [t] });
  await tracks.put({ id: 't1', blob: new Blob(['x']) });

  await healAnalysis();

  assert.equal(decodeCalls.length, 0);
  DB.db.close();
});

test('healAnalysis: an estimated-too-long track is never decoded, even if unmeasured', async () => {
  await openFresh();
  // ~70 minutes stereo at the heal pass's 48kHz estimate rate -- well past
  // DECODE_MAX_BYTES (~52 minutes) -- so tooLongToHeal() excludes it.
  const t = fakeTrack({ id: 't1', duration: 70 * 60, details: {} });
  resetState({ tracks: [t] });
  await tracks.put({ id: 't1', blob: new Blob(['x']) });

  await healAnalysis();

  assert.equal(decodeCalls.length, 0);
  DB.db.close();
});

test('PS2 healReleaseDates: an older track gets the full date from its file, once, the rest of its details kept', async () => {
  await openFresh();
  fileReleaseDate = '1977-10-28';
  const t = fakeTrack({ id: 't1', details: { year: 1977, genre: 'Rock' } });
  resetState({ tracks: [t] });
  await tracks.put({ id: 't1', blob: new Blob(['x']), details: { year: 1977, genre: 'Rock' } });
  await healReleaseDates();
  assert.equal(t.details.releaseDate, '1977-10-28');
  assert.equal(t.details.genre, 'Rock');
  const rec = await tracks.get('t1');
  assert.equal(rec.details.releaseDate, '1977-10-28');
  assert.equal(rec.details.genre, 'Rock');
  fileReleaseDate = '1999-01-01';
  await healReleaseDates();
  assert.equal(t.details.releaseDate, '1977-10-28', 'a track that has a date is not read again');
  DB.db.close();
});

test('PS2 healReleaseDates: a date that disagrees with a hand-edited year is left out', async () => {
  await openFresh();
  fileReleaseDate = '1977-10-28';
  const t = fakeTrack({ id: 't1', details: { year: 1978 } });
  resetState({ tracks: [t] });
  await tracks.put({ id: 't1', blob: new Blob(['x']), details: { year: 1978 } });
  await healReleaseDates();
  assert.equal(t.details.releaseDate, '');
  assert.equal(releaseDateForYear('1977-10-28', 1977), '1977-10-28');
  assert.equal(releaseDateForYear('1977-10-28', 0), '1977-10-28');
  assert.equal(releaseDateForYear('', 1977), '');
  DB.db.close();
});
