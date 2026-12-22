import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// BD3 (docs/38_BEFORE_THE_DOMAIN.md): stop the chain at the door the same
// way transport-interruption.test.js does for transport.js — buffers.js's
// own direct imports (storage/repo.js, ui/path-note.js, audio/engine.js)
// all reach into IndexedDB/DOM/Web Audio, none of which exist under node:test.
mock.module(new URL('../../src/storage/repo.js', import.meta.url).href, {
  namedExports: { tracks: { async get(){ return null; } } },
});
const pathNoteCalls = [];
mock.module(new URL('../../src/ui/path-note.js', import.meta.url).href, {
  namedExports: { setPathNote(msg, warn){ pathNoteCalls.push([msg, warn]); } },
});
const ensureContextMock = mock.fn(async () => {});
mock.module(new URL('../../src/audio/engine.js', import.meta.url).href, {
  namedExports: { ensureContext: ensureContextMock },
});

const { S } = await import('../../src/state.js');
const { decodedBytesFor, touchLRU, releaseBesideSolo, ensureBuffer, DECODE_SOLO_BYTES, DECODE_MAX_BYTES } =
  await import('../../src/player/buffers.js');

test('decodedBytesFor: duration * channels * rate * 4 bytes/sample', () => {
  assert.equal(decodedBytesFor(10, 2, 48000), 10 * 2 * 48000 * 4);
});

test('decodedBytesFor: missing/invalid inputs clamp to 0, never negative or NaN', () => {
  assert.equal(decodedBytesFor(null, null, null), 0);
  assert.equal(decodedBytesFor(-5, 2, 48000), 0);
  // LM2: no channel count from the header counts as stereo
  assert.equal(decodedBytesFor(10, 0, 48000), 10 * 2 * 48000 * 4);
  assert.equal(decodedBytesFor(10, null, 48000), 10 * 2 * 48000 * 4);
  assert.equal(decodedBytesFor(10, 1, 48000), 10 * 1 * 48000 * 4);
});

test('touchLRU: moves the touched index to the front and evicts past maxKeep, never the current track', () => {
  S.lru = [];
  S.index = 0;
  S.tracks = [{buffer: 'a'}, {buffer: 'b'}, {buffer: 'c'}, {buffer: 'd'}];
  touchLRU(1, 3);
  touchLRU(2, 3);
  touchLRU(3, 3);
  assert.deepEqual(S.lru, [3, 2, 1]);
  touchLRU(0, 3);
  // S.index === 0, so dropping 1 (the oldest beyond maxKeep=3) must not
  // touch S.tracks[0]'s buffer even though it's now the least-recent entry.
  assert.deepEqual(S.lru, [0, 3, 2]);
  assert.equal(S.tracks[1].buffer, null);
  assert.equal(S.tracks[0].buffer, 'a');
});

test('touchLRU: a lower maxKeep (the solo case) evicts down to one', () => {
  S.lru = [0, 1, 2];
  S.index = 99;
  S.tracks = [{buffer: 'a'}, {buffer: 'b'}, {buffer: 'c'}];
  touchLRU(2, 1);
  assert.deepEqual(S.lru, [2]);
  assert.equal(S.tracks[0].buffer, null);
  assert.equal(S.tracks[1].buffer, null);
  assert.equal(S.tracks[2].buffer, 'c');
});

test('ensureBuffer: a track with no blob and nothing stored reports the file unavailable', async () => {
  S.tracks = [{ id: 't1', stored: false, blob: null }];
  S.lru = [];
  S.index = 0;
  const ok = await ensureBuffer(0);
  assert.equal(ok, false);
  assert.ok(pathNoteCalls.some(([msg]) => /no longer available/.test(msg)));
});

test('ensureBuffer: an already-missing index returns false without throwing', async () => {
  S.tracks = [];
  assert.equal(await ensureBuffer(0), false);
});

test('ensureBuffer: a track whose estimated decode exceeds DECODE_MAX_BYTES is refused without decoding', async () => {
  S.ctx = { sampleRate: 48000, decodeAudioData: mock.fn(async () => { throw new Error('should not be called'); }) };
  const hugeDurationSec = DECODE_MAX_BYTES / (2 * 48000 * 4) + 60; // just over the ceiling, stereo/48kHz
  S.tracks = [{ id: 't1', stored: false, blob: { arrayBuffer: async () => new ArrayBuffer(0) },
    duration: hugeDurationSec, meta: { ch: 2 }, tags: { title: 'Long Track' } }];
  S.lru = [];
  S.index = 0;
  const ok = await ensureBuffer(0);
  assert.equal(ok, false);
  assert.equal(S.ctx.decodeAudioData.mock.calls.length, 0);
  assert.ok(pathNoteCalls.some(([msg]) => /too long to play/.test(msg)));
});

test('ensureBuffer: an already-decoded track under the solo threshold keeps the normal LRU cap', async () => {
  S.ctx = { sampleRate: 48000 };
  const buf = { length: 100, numberOfChannels: 2 };
  S.tracks = [{ id: 't1', stored: true, buffer: buf }];
  S.lru = [];
  S.index = 0;
  const ok = await ensureBuffer(0);
  assert.equal(ok, true);
  assert.equal((buf.length * buf.numberOfChannels * 4) < DECODE_SOLO_BYTES, true);
  assert.deepEqual(S.lru, [0]);
});

// A song this long at 48 kHz stereo decodes to more than DECODE_SOLO_BYTES.
const LONG_SEC = 1000;
const longBuffer = () => ({ length: LONG_SEC * 48000, numberOfChannels: 2, duration: LONG_SEC });
function longTrack(id){
  return { id, stored: false, blob: { arrayBuffer: async () => new ArrayBuffer(0) },
    duration: LONG_SEC, meta: { ch: 2 }, tags: { title: id }, buffer: null };
}

test('ensureBuffer: preparing a very long next song keeps the playing song decoded', async () => {
  const playing = { length: 100, numberOfChannels: 2 };
  S.ctx = { sampleRate: 48000, decodeAudioData: async () => longBuffer() };
  S.tracks = [{ id: 'played', buffer: 'old' }, { id: 'playing', buffer: playing }, longTrack('next')];
  S.lru = [1, 0];
  S.index = 1;
  assert.equal(await ensureBuffer(2), true);
  assert.equal(S.tracks[1].buffer, playing);   // still there for a seek
  assert.equal(S.tracks[0].buffer, null);      // anything else is still cleared to make room
  assert.deepEqual(S.lru, [2, 1]);             // and the playing song stays on the list, so it's released later
});

test('releaseBesideSolo: once the very long song is playing, only it and the next song stay decoded', () => {
  S.tracks = [{ buffer: 'before' }, { buffer: longBuffer() }, { buffer: 'next' }];
  S.lru = [2, 1, 0];
  S.index = 1;
  releaseBesideSolo(2);
  assert.equal(S.tracks[0].buffer, null);
  assert.ok(S.tracks[1].buffer);
  assert.equal(S.tracks[2].buffer, 'next');
  assert.deepEqual(S.lru, [2, 1]);
});

test('releaseBesideSolo: does nothing while an ordinary song is playing', () => {
  S.tracks = [{ buffer: 'a' }, { buffer: { length: 100, numberOfChannels: 2 } }, { buffer: 'c' }];
  S.lru = [2, 1, 0];
  S.index = 1;
  releaseBesideSolo(2);
  assert.deepEqual(S.lru, [2, 1, 0]);
  assert.equal(S.tracks[0].buffer, 'a');
});

// A decode that finishes when the test says so.
function heldDecode(){
  const pending = [];
  const decodeAudioData = mock.fn(() => new Promise((resolve, reject) => pending.push({ resolve, reject })));
  S.ctx = { sampleRate: 48000, decodeAudioData };
  return { decodeAudioData, pending };
}
const shortBuffer = () => ({ length: 100, numberOfChannels: 2, duration: 1 });
const shortTrack = id => ({ ...longTrack(id), duration: 1 });
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

test('ensureBuffer: a song asked for again while it is still decoding is decoded once', async () => {
  const { decodeAudioData, pending } = heldDecode();
  S.tracks = [shortTrack('playing'), shortTrack('next')];
  S.lru = [];
  S.index = 0;
  const preload = ensureBuffer(1);
  await settle();
  S.index = 1;                       // Next is tapped before the preload is done
  const tapped = ensureBuffer(1);
  await settle();
  const buffer = shortBuffer();
  pending.forEach(p => p.resolve(buffer));
  assert.deepEqual(await Promise.all([preload, tapped]), [true, true]);
  assert.equal(decodeAudioData.mock.calls.length, 1);
  assert.equal(S.tracks[1].buffer, buffer);
  assert.deepEqual(S.lru, [1]);
});

test('ensureBuffer: a decode that fails is tried again the next time', async () => {
  const { decodeAudioData, pending } = heldDecode();
  S.tracks = [shortTrack('a')];
  S.lru = [];
  S.index = 0;
  const first = ensureBuffer(0), second = ensureBuffer(0);
  await settle();
  pending.forEach(p => p.reject(new Error('bad file')));
  assert.deepEqual(await Promise.all([first, second]), [false, false]);
  const again = ensureBuffer(0);
  await settle();
  pending.at(-1).resolve(shortBuffer());
  assert.equal(await again, true);
  assert.equal(decodeAudioData.mock.calls.length, 2);
});

test('ensureBuffer: a song that moves in the library while decoding is listed at its new place', async () => {
  const { pending } = heldDecode();
  const moving = shortTrack('moving');
  S.tracks = [shortTrack('deleted'), shortTrack('playing'), moving];
  S.lru = [];
  S.index = 1;
  const asked = ensureBuffer(2);
  await settle();
  S.tracks = S.tracks.slice(1);
  S.index = 0;
  pending.forEach(p => p.resolve(shortBuffer()));
  assert.equal(await asked, true);
  assert.ok(moving.buffer);
  assert.deepEqual(S.lru, [1]);
});
