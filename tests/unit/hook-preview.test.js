import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// LI2 (docs/35_LEAD_IN.md): hook-preview.js imports audio/engine.js (for
// ensureContext) and player/buffers.js (for ensureBuffer), and engine.js's
// own real import chain pulls in things node:test can't load directly
// (e.g. a .svg asset) -- mocked the same way tests/unit/queue.test.js
// mocks them, since this test only needs the pure window-math export.
mock.module(new URL('../../src/audio/engine.js', import.meta.url).href, {
  namedExports: { ensureContext: async () => {} },
});
mock.module(new URL('../../src/ui/path-note.js', import.meta.url).href, {
  namedExports: { setPathNote(){} },
});

const calls = [];
mock.module(new URL('../../src/player/background.js', import.meta.url).href, {
  namedExports: { bgPreview(on){ calls.push(on ? 'element on' : 'element off'); } },
});
mock.module(new URL('../../src/player/transport.js', import.meta.url).href, {
  namedExports: {
    play(){ calls.push('song on'); S.playing = true; },
    pause(){ calls.push('song paused'); S.playing = false; },
  },
});
let decode = async () => true;
mock.module(new URL('../../src/player/buffers.js', import.meta.url).href, {
  namedExports: { ensureBuffer: i => decode(i) },
});

const { S } = await import('../../src/state.js');
const { computeHookPreviewWindow, playHookPreview, stopHookPreview, hookPreviewInfo } = await import('../../src/audio/hook-preview.js');

let started = [];
function reset({ playing = false } = {}){
  const param = () => ({ value: 0, setValueAtTime(){}, linearRampToValueAtTime(){}, cancelScheduledValues(){} });
  const node = extra => ({ connect(){}, disconnect(){}, ...extra });
  S.ctx = {
    currentTime: 0,
    createBufferSource(){ const n = node({ start(){ started.push(n); }, stop(){} }); return n; },
    createGain: () => node({ gain: param() }), createAnalyser: () => node({}),
  };
  S.nodes = { master: node({}) };
  S.tracks = [{ details: {}, buffer: { duration: 60 } }, { details: {}, buffer: { duration: 60 } }];
  S.index = 0; S.playing = playing;
  decode = async () => true;
  calls.length = 0; started = [];
}

test('computeHookPreviewWindow: hook near the start clamps the lead-in to 0', () => {
  // hookStart at 2s, lead-in is 5s -- can't go negative.
  const { playStart, hookEnd, span } = computeHookPreviewWindow(2, null, 180);
  assert.equal(playStart, 0);
  assert.equal(hookEnd, 22); // default 20s span from hookStart
  assert.equal(span, 22);
});

test('computeHookPreviewWindow: ordinary hook starts 5s before it', () => {
  const { playStart, hookEnd, span } = computeHookPreviewWindow(60, 75, 180);
  assert.equal(playStart, 55);
  assert.equal(hookEnd, 75);
  assert.equal(span, 20); // grows by the 5s lead-in, not eaten from the hook
});

test('computeHookPreviewWindow: hook near the end clamps hookEnd to the duration', () => {
  const { playStart, hookEnd, span } = computeHookPreviewWindow(178, null, 180);
  assert.equal(playStart, 173);
  assert.equal(hookEnd, 180);
  assert.equal(span, 7);
});

test('computeHookPreviewWindow: no stored hook falls back to the track start', () => {
  const { playStart, hookEnd, span } = computeHookPreviewWindow(null, null, 180);
  assert.equal(playStart, 0);
  assert.equal(hookEnd, 20);
  assert.equal(span, 20);
});

test('with no song on, the hidden element runs for the preview, from inside the tap', async () => {
  reset();
  const asked = playHookPreview(1, () => calls.push('button back'));
  assert.deepEqual(calls, ['element on'], 'before the first await: iOS lets sound start only in the tap');
  assert.ok(await asked);
  assert.equal(started.length, 1);
  started[0].onended();
  assert.deepEqual(calls, ['element on', 'element off', 'button back']);
  assert.equal(hookPreviewInfo(), null);
});

test('a playing song is paused for the preview and carries on after it', async () => {
  reset({ playing: true });
  await playHookPreview(1);
  assert.deepEqual(calls, ['element on', 'song paused']);
  stopHookPreview();
  assert.deepEqual(calls, ['element on', 'song paused', 'element off', 'song on']);
  stopHookPreview();
  assert.equal(calls.length, 4, 'a second stop does nothing');
});

test('a song put on during the preview is left alone when it ends', async () => {
  reset({ playing: true });
  await playHookPreview(1);
  S.index = 1;
  stopHookPreview();
  assert.ok(!calls.includes('song on'));
});

test('closing the menu while the song is still decoding means no preview later', async () => {
  reset({ playing: true });
  let ready; decode = () => new Promise(r => { ready = r; });
  const asked = playHookPreview(1);
  await new Promise(r => setTimeout(r));
  stopHookPreview();
  ready(true);
  assert.equal(await asked, false);
  assert.equal(started.length, 0);
  assert.deepEqual(calls, ['element on', 'element off'], 'the song was never paused');
});

test('a song that cannot be read gives the sound back', async () => {
  reset();
  decode = async () => false;
  assert.equal(await playHookPreview(1), null);
  assert.deepEqual(calls, ['element on', 'element off']);
});

test('the hold menu stays open when the finger that opened it lifts', () => {
  const view = readFileSync(new URL('../../src/crate/view.js', import.meta.url), 'utf8');
  const card = view.slice(view.indexOf('function openCrateHoldCard'), view.indexOf("openLayer('crate-hold'"));
  assert.match(card, /let lifting = true;/);
  assert.match(card, /if\(lifting && e\.detail\)\{ e\.stopImmediatePropagation\(\); e\.preventDefault\(\); \}\n\s*\}, true\);/);
});

test('Sleeve note opens the record once the menu has closed, at the note itself', () => {
  const view = readFileSync(new URL('../../src/crate/view.js', import.meta.url), 'utf8');
  const action = view.split('\n').find(l => l.includes("action('Sleeve note'"));
  assert.match(action, /panel: 'left'/, 'the note is on the Inside panel');
  assert.match(action, /, closeLayerThen\);$/, 'opened in the same moment, the record was shut by the menu stepping back');
});
