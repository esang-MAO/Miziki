// docs/75_ZIP_IMPORT.md: a zip as a record, through the real addFiles().
// Its decode, storage and screen neighbours are stand-ins, as in
// import-duplicates.test.js; the zips, tags and comparisons are real.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakePage } from './fake-dom.js';
import { buildZip, zipFile } from './zip-fixture.js';

const page = fakePage();
globalThis.MizikiSocial = { libraryChanged(){} };
const at = p => new URL('../../src/' + p, import.meta.url).href;
const stub = (p, namedExports) => mock.module(at(p), { namedExports });
const nothing = () => {};
const said = { notes: [], records: [] };
const st = { usage: null, decodeFails: () => false, decodeHangs: () => false, putHangs: () => false, put: new Map() };
stub('util/dom.js', { $: page.$, el: page.el });
stub('ui/path-note.js', { setPathNote: (msg, warn) => said.notes.push({ msg, warn }), setRecordNote: n => said.records.push(n) });
// iOS leaves this pending while the sound is asleep and no tap is under way
stub('audio/engine.js', { ensureContext: () => new Promise(() => {}),
  decodeAudioFile: async raw => { if(st.decodeHangs(raw)) await new Promise(() => {}); if(st.decodeFails(raw)) throw new Error('no'); return { duration: 180, numberOfChannels: 2, sampleRate: 44100 }; } });
stub('library/thumbs.js', { updateAlbumSplits: async () => {}, healAnalysis: async () => {} });
stub('library/edit.js', { loadOverlayFor: async () => {} });
stub('library/delete.js', { deleteTracks: async () => {}, formatBytes: n => n + ' B' });
stub('library/duplicates-ui.js', { openDuplicatesSheet: () => assert.fail('a zip never opens the duplicates sheet') });
const editionsAsked = [];
stub('library/editions-ui.js', { askNewEditions: (plans, _choose, done) => { editionsAsked.push(plans); done(); } });
stub('storage/usage.js', { readUsage: async () => st.usage });
stub('library/credits.js', { rebuildPeopleIndex: nothing });
stub('library/sealed.js', { persistSealedAlbums: nothing });
stub('storage/meta.js', { queueSave: nothing });
stub('crate/model.js', { invalidateCrateModel: nothing });
stub('crate/tiers.js', { healCrateArt: async () => {} });
stub('library/view.js', { renderTracks: nothing });
stub('library/folder-cover.js', { folderCoverPicker: () => async (_dir, art) => art });
stub('gatefold/back-cover.js', { albumBackCoverIsUnset: async () => false, setAlbumBackCoverImage: async () => {} });
stub('sync/backup.js', { reconcileImportedTrack: nothing });
stub('storage/repo.js', { storage: { available: () => true }, meta: { put: async () => {} }, lyrics: { put: async () => {} },
  tracks: { put: async rec => { if(st.putHangs(rec)) await new Promise(() => {}); st.put.set(rec.id, rec); return true; }, get: async id => st.put.get(id) || null,
    update: async (id, change) => { const rec = st.put.get(id); if(!rec || st.full) return false; change(rec); return true; } } });
stub('player/buffers.js', { touchLRU: nothing, decodedBytesFor: () => 0, DECODE_MAX_BYTES: 1e9 });
stub('player/queue.js', { setQueue: nothing });
let sheet = null;   // the better-copy sheet's close, as the nav stack holds it
stub('shell/nav-stack.js', { openLayer: (_id, close) => { sheet = close; }, closeLayer: () => { const c = sheet; sheet = null; c(); } });
const closeBtn = page.el('button');
stub('ui/parts.js', { sheetHeader: t => Object.assign(page.el('div', '', t), { closeBtn }) });

const { addFiles, onZipLanded } = await import('../../src/library/import.js');
const { isSameSong, copyQuality, zipSentence, zipSummary } = await import('../../src/library/zip-import.js');
const { S } = await import('../../src/state.js');
S.ctx = { sampleRate: 48000 };
let landed = null;
onZipLanded(sum => { landed = sum; });

// A FLAC header with real tags and a length; the sound itself is a stand-in.
function flac({ title, artist = 'Nala', album = 'Tide', track, rate = 44100, bits = 16, sec = 180 }){
  const si = Buffer.alloc(34), total = rate * sec;
  si.writeUInt32BE(((rate << 12) | (1 << 9) | ((bits - 1) << 4)) >>> 0, 10); si.writeUInt32BE(total, 14);
  const tags = Object.entries({ TITLE: title, ARTIST: artist, ALBUM: album, TRACKNUMBER: track }).map(([k, v]) => Buffer.from(k + '=' + v));
  const vc = Buffer.concat([Buffer.alloc(4), Buffer.from([tags.length, 0, 0, 0]), ...tags.flatMap(t => { const n = Buffer.alloc(4); n.writeUInt32LE(t.length); return [n, t]; })]);
  return Buffer.concat([Buffer.from('fLaC'), Buffer.from([0, 0, 0, 34]), si, Buffer.from([0x84, 0, vc.length >> 8, vc.length & 255]), vc, Buffer.from(title + '#'.repeat(40))]);
}
const TITLES = ['Salt', 'Lamp', 'Rope'];
const songs = (o = {}, titles = TITLES) => titles.map((title, i) => [`Nala - ${o.album || 'Tide'} - 0${i + 1} ${title}.flac`, flac({ title, track: i + 1, ...o })]);
const have = (title, track, o = {}) => ({ id: 'mine-' + title, addedAt: 1, name: title, duration: 180, buffer: null, details: {},
  tags: { title, artist: 'Nala', albumArtist: 'Nala', album: 'Tide', track, disc: 0 }, meta: { codec: 'FLAC', bits: 16, rate: 44100, lossless: true, ch: 2 }, ...o });
const MP3 = { meta: { codec: 'MP3', bits: null, rate: 44100, lossless: false, ch: 2 } };
const titlesIn = () => S.tracks.map(t => t.tags.title);
const answer = async label => { for(let i = 0; i < 200 && !sheet; i++) await new Promise(r => setTimeout(r, 1)); await page.$('#editionBody').button(label).click(); };

beforeEach(() => {
  S.tracks = []; S.sealed = new Set(); S.index = -1; S.albumEditions = {}; landed = null; sheet = null;
  said.notes.length = said.records.length = editionsAsked.length = 0;
  Object.assign(st, { usage: null, decodeFails: () => false, decodeHangs: () => false, putHangs: () => false }); st.put.clear();
});

test('an album arrives as one record: in order, sealed, and named as it comes', async () => {
  S.tracks = [have('Other', 1, { tags: { title: 'Other', artist: 'B', album: 'Else', track: 1 } })];
  await addFiles([zipFile('Nala - Tide.zip', [...songs().reverse(), ['cover.jpg', 'x']])]);
  assert.deepEqual(titlesIn(), ['Other', ...TITLES]);
  assert.deepEqual([...S.sealed], ['tide']);
  assert.deepEqual(said.records.map(r => r.sub), ['Opening the zip', 'Adding 1 of 3', 'Adding 2 of 3', 'Adding 3 of 3']);
  assert.ok(said.records.every(r => r.title === 'Tide'));
  assert.deepEqual([landed.good.length, landed.good[0].albumId, landed.good[0].extras, landed.problems], [1, 'tide', 0, []]);
});

test('several zips into an empty crate: each its own record, none sealed, a booklet noticed', async () => {
  await addFiles([zipFile('Nala - Tide.zip', songs()), zipFile('Nala - Moon.zip', [...songs({ album: 'Moon' }), ['Booklet.pdf', 'p']])]);
  assert.equal(S.tracks.length, 6);
  assert.equal(S.sealed.size, 0);
  assert.equal(said.records.at(-1).sub, 'Record 2 of 2 · Adding 3 of 3');
  assert.deepEqual(landed.good.map(z => [z.album, z.extras]), [['Tide', 0], ['Moon', 1]]);
});

test('zips and loose songs picked together all go in', async () => {
  const loose = new File([flac({ title: 'Loose', album: 'Single', track: 1 })], 'loose.flac');
  await addFiles([loose, zipFile('Nala - Tide.zip', songs())]);
  assert.deepEqual(titlesIn(), [...TITLES, 'Loose']);
});

test('a record you have already adds nothing, and half of one adds the rest', async () => {
  S.tracks = TITLES.map((t, i) => have(t, i + 1));
  await addFiles([zipFile('Nala - Tide.zip', songs())]);
  assert.equal(S.tracks.length, 3);
  assert.deepEqual(landed.problems, ['You already have “Tide”, so nothing was added.']);
  S.tracks = [have('Salt', 1)];
  await addFiles([zipFile('Nala - Tide.zip', songs())]);
  assert.deepEqual(titlesIn(), TITLES);
});

test('a better copy is one question: using it keeps your song and its history', async () => {
  S.tracks = TITLES.map((t, i) => have(t, i + 1, MP3));
  S.tracks.forEach(t => st.put.set(t.id, { id: t.id, tags: t.tags }));
  S.index = 0; const playing = {}; S.tracks[0].buffer = playing; S.tracks[1].buffer = {};
  const done = addFiles([zipFile('Nala - Tide.zip', songs({ bits: 24, rate: 96000 }))]);
  await answer('Use the FLAC copy');
  await done;
  assert.deepEqual(S.tracks.map(t => t.id), TITLES.map(t => 'mine-' + t));
  assert.ok(S.tracks.every(t => t.meta.codec === 'FLAC' && t.meta.bits === 24));
  assert.ok(st.put.get('mine-Rope').blob.size > 40);
  assert.equal(S.tracks[0].buffer, playing, 'the song that is on keeps the sound it is playing');
  assert.equal(S.tracks[1].buffer, null);
  assert.deepEqual([landed.good[0].replaced, landed.good[0].spec], [3, 'FLAC 24/96']);
});

test('a better copy with no room for it leaves your song as it was', async () => {
  S.tracks = TITLES.map((t, i) => have(t, i + 1, MP3));
  S.tracks.forEach(t => st.put.set(t.id, { id: t.id, tags: t.tags }));
  st.full = true;
  try{
    const done = addFiles([zipFile('Nala - Tide.zip', songs({ bits: 24, rate: 96000 }))]);
    await answer('Use the FLAC copy');
    await done;
  }finally{ st.full = false; }
  assert.ok(S.tracks.every(t => t.meta.codec === 'MP3'));
  assert.equal(st.put.get('mine-Rope').blob, undefined);
});

test('keeping yours changes nothing and says nothing', async () => {
  S.tracks = TITLES.map((t, i) => have(t, i + 1, MP3));
  const done = addFiles([zipFile('Nala - Tide.zip', songs())]);
  await answer('Keep mine');
  await done;
  assert.ok(S.tracks.every(t => t.meta.codec === 'MP3'));
  assert.deepEqual([landed.good, landed.problems], [[], []]);
});

test('a damaged song is named and the rest still go in; the next zip too', async () => {
  const bad = zipFile('Nala - Tide.zip', songs(), { breakFile: 'Nala - Tide - 02 Lamp.flac' });
  await addFiles([bad, new File([buildZip(songs()).subarray(0, 300)], 'Cut.zip'), zipFile('Nala - Moon.zip', songs({ album: 'Moon' }))]);
  assert.deepEqual(titlesIn(), ['Salt', 'Rope', ...TITLES]);
  assert.deepEqual(landed.problems, [
    'Added 2 of 3 songs from “Tide”. “Lamp” is damaged in the zip, so download it again to get it.',
    'Cut.zip is damaged or didn’t finish downloading. Download it again, then add it here.']);
  assert.deepEqual(landed.good.map(z => z.album), ['Moon']);
});

// Runs `work` with the clock moving on a second at a time.
async function waitingOut(t, work, max = 600){
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  let over = false;
  const done = work().finally(() => { over = true; });
  for(let s = 0; s < max && !over; s++){ for(let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); t.mock.timers.tick(1000); }
  assert.ok(over, 'the import never finished');
  await done;
}
const titled = title => raw => Buffer.from(raw).includes('TITLE=' + title);

test('a song that never finishes is let go, and the rest still go in; adding the zip again gets it', async t => {
  st.decodeHangs = titled('Lamp');
  await waitingOut(t, () => addFiles([zipFile('Nala - Tide.zip', songs()), zipFile('Nala - Moon.zip', songs({ album: 'Moon' }, ['Reed']))]));
  assert.deepEqual(titlesIn(), ['Salt', 'Rope', 'Reed']);
  assert.deepEqual(landed.problems, ['Added 2 of 3 songs from “Tide”. 1 song didn’t finish, so add the zip again to get it.']);
  st.decodeHangs = () => false;
  await addFiles([zipFile('Nala - Tide.zip', songs())]);
  assert.deepEqual([titlesIn(), landed.problems], [['Salt', 'Rope', 'Reed', 'Lamp'], []]);
});

test('two in a row that never finish end that zip, and nothing is waited for twice', async t => {
  st.decodeHangs = () => true;
  await waitingOut(t, () => addFiles([zipFile('Nala - Tide.zip', songs())]), 60);
  assert.deepEqual([S.tracks.length, landed.good.length, landed.problems], [0, 0, ['“Tide” didn’t finish, so nothing was added. Add the zip again.']]);
});

test('a song the phone never finishes saving plays now and is named', async t => {
  st.putHangs = rec => rec.tags.title === 'Salt';
  await waitingOut(t, () => addFiles([zipFile('Nala - Tide.zip', songs())]));
  assert.deepEqual(titlesIn(), TITLES);
  assert.match(landed.problems[0], /Not saved .*“Salt”/);
});

test('a zip the phone can no longer read is not called damaged', async () => {
  const gone = zipFile('Nala - Tide.zip', songs()), slice = gone.slice.bind(gone);
  let reads = 0;
  gone.slice = (...a) => { const b = slice(...a); if(++reads > 5) b.arrayBuffer = async () => { throw new DOMException('gone', 'NotReadableError'); }; return b; };
  await addFiles([gone]);
  assert.match(landed.problems.join(), /didn’t finish/);
  assert.doesNotMatch(landed.problems.join(), /damaged/);
});

test('a second pick waits for the first, so the same zip twice adds each song once', async () => {
  await Promise.all([addFiles([zipFile('Nala - Tide.zip', songs())]), addFiles([zipFile('Nala - Tide.zip', songs())])]);
  assert.deepEqual(titlesIn(), TITLES);
  assert.deepEqual(landed.problems, ['You already have “Tide”, so nothing was added.']);
});

test('loose songs: one that never finishes is named, and the rest go in', async t => {
  st.decodeHangs = titled('Salt');
  await waitingOut(t, () => addFiles(songs().map(([name, data]) => new File([data], name))));
  assert.deepEqual(titlesIn(), ['Lamp', 'Rope']);
  assert.match(said.notes.at(-1).msg, /^Imported 2 of 3\. Didn’t finish: .*Salt\.flac\. Add it again\.$/);
});

test('songs this device can\'t play: all of them, or the odd one', async () => {
  st.decodeFails = () => true;
  await addFiles([zipFile('Nala - Tide.zip', songs())]);
  assert.match(landed.problems[0], /^This device can’t play the songs in Nala - Tide\.zip\./);
  assert.equal(S.tracks.length, 0);
  st.decodeFails = raw => Buffer.from(raw).includes('Salt#');
  await addFiles([zipFile('Nala - Tide.zip', songs())]);
  assert.equal(landed.problems[0], 'Added 2 of 3 songs from “Tide”. This device can’t play “Salt”.');
});

test('an album that won\'t fit isn\'t started, and one half here only needs room for the rest', async () => {
  const zip = () => zipFile('Nala - Tide.zip', songs()), size = songs()[0][1].length;
  st.usage = { usage: 0, quota: size * 2 };
  await addFiles([zip()]);
  assert.equal(S.tracks.length, 0);
  assert.match(landed.problems[0], /^“Tide” needs .* free on this device\.$/);
  S.tracks = [have('Salt', 1), have('Lamp', 2)];
  await addFiles([zip()]);
  assert.equal(S.tracks.length, 3);
});

test('no music: said for a zip you picked, not for one lying in a folder you added', async () => {
  const photos = zipFile('Photos.zip', [['a.png', 'x']]);
  await addFiles([photos]);
  assert.deepEqual(landed.problems, ['There’s no music in Photos.zip.']);
  Object.defineProperty(photos, 'webkitRelativePath', { value: 'Downloads/Photos.zip' });
  await addFiles([photos]);
  assert.deepEqual([landed.good, landed.problems], [[], []]);
});

test('songs with no names inside them take the zip\'s', async () => {
  const wav = Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVE'), Buffer.alloc(40)]);
  await addFiles([zipFile('Nala Sorel - Low Tide.zip', [['Nala Sorel - Low Tide - 02 Salt Hour.wav', wav]])]);
  assert.deepEqual(S.tracks[0].tags, { title: 'Salt Hour', artist: 'Nala Sorel', album: 'Low Tide', albumArtist: 'Nala Sorel', track: 2, disc: 0 });
});

// An AIFF keeps its tags after the sound (library/tags/aiff.js).
function aiff(tags){
  const be = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const chunk = (id, data) => Buffer.concat([Buffer.from(id), be(data.length), data, Buffer.alloc(data.length % 2)]);
  const frames = Buffer.concat(Object.entries(tags).map(([id, v]) => Buffer.concat([Buffer.from(id), be(v.length + 1), Buffer.alloc(3), Buffer.from(v)])));
  const id3 = Buffer.concat([Buffer.from('ID3\x03\0\0'), Buffer.from([0, 0, frames.length >> 7, frames.length & 127]), frames]);
  const body = Buffer.concat([Buffer.from('AIFF'), chunk('COMM', Buffer.alloc(18)), chunk('SSND', Buffer.alloc(3000)), chunk('ID3 ', id3)]);
  return Buffer.concat([Buffer.from('FORM'), be(body.length), body]);
}
test('AIFF songs keep their own names, added loose or in a zip; a file already here is passed over', async () => {
  const songs = ['aif', 'aiff'].map((ext, i) => new File([aiff({ TIT2: TITLES[i], TPE1: 'Nala', TALB: 'Tide', TRCK: String(i + 1) })], (i + 1) + '.' + ext));
  await addFiles(songs);
  assert.deepEqual(S.tracks.map(t => [t.tags.title, t.tags.artist, t.tags.album, t.tags.track]), [['Salt', 'Nala', 'Tide', 1], ['Lamp', 'Nala', 'Tide', 2]]);
  S.tracks[0].tags = { title: '1', artist: 'Unknown Artist', album: 'Unknown Album', albumArtist: 'Unknown Artist', track: 0, disc: 0 };
  await addFiles(songs);
  assert.deepEqual([S.tracks.length, S.tracks[0].tags.album], [2, 'Unknown Album']);
  S.tracks = [];
  await addFiles([zipFile('Someone - Else.zip', [['Someone - Else - 01 Wrong.aiff', aiff({ TIT2: 'Salt', TPE1: 'Nala', TALB: 'Tide', TRCK: '1' })]])]);
  assert.deepEqual([S.tracks[0].tags.title, S.tracks[0].tags.album], ['Salt', 'Tide']);
});

test('a new edition from a zip is asked about once, like any other import', async () => {
  S.tracks = TITLES.map((t, i) => have(t, i + 1));
  await addFiles([zipFile('Nala - Tide (Deluxe).zip', songs({ album: 'Tide (Deluxe)' }, [...TITLES, 'Bell']))]);
  assert.equal(editionsAsked.length, 1);
  assert.equal(editionsAsked[0][0].title, 'Tide (Deluxe)');
});

test('the same song on a record: length first, the track number where there is no length', () => {
  const tags = { title: 'Interlude', artist: 'Nala', track: 2 }, t = have('Interlude', 2);
  assert.ok(isSameSong(tags, 181, t));
  assert.equal(isSameSong(tags, 60, t), false);
  assert.ok(isSameSong(tags, null, t));
  assert.equal(isSameSong({ ...tags, track: 7 }, null, t), false);
  assert.equal(isSameSong({ ...tags, artist: 'Other' }, 180, t), false);
});

test('which copy is better: lossless over lossy, then bits, then rate; lossy copies are equal', () => {
  const q = (lossless, bits, rate) => copyQuality({ lossless, bits, rate });
  assert.ok(q(true, 16, 44100) > q(false, null, 48000));
  assert.ok(q(true, 24, 44100) > q(true, 16, 96000));
  assert.ok(q(true, 24, 96000) > q(true, 24, 48000));
  assert.equal(q(false, null, 44100), q(false, null, 48000));
});

test('every ending has its own plain sentence', () => {
  const base = { file: 'a.zip', artist: 'Nala', album: 'Tide', added: 3, replaced: 0, broken: [], stalled: [], unplayable: [], tooLong: [], notSaved: [] };
  assert.equal(zipSentence(base), '');
  for(const code of ['damaged', 'locked', 'empty', 'failed', 'format', 'have', 'unread']) assert.ok(zipSentence({ ...base, code }), code);
  assert.match(zipSentence({ ...base, tooLong: ['04 Long.flac'] }), /Too long .*“Long”/);
  assert.match(zipSentence({ ...base, notSaved: ['04 Last.flac'] }), /Not saved .*“Last”/);
  assert.equal(zipSummary([{ code: 'failed', file: 'b.zip' }]).good.length, 0);
});
