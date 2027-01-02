import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// SN5 (docs/15_SURFACE_NOISE.md): the turntable spin-down on pause and
// spin-up on play, tested on the real src/player/transport.js with the
// same harness transport-interruption.test.js uses. From there:
// PL4 (docs/19_PLAYER.md, "interruptions and coming back"): the first test
// to load the real src/player/transport.js directly, rather than mocking
// it the way every other test file in this suite does (clock.test.js,
// queue.test.js, background-offer.test.js, controls.test.js...) --
// handleContextInterruption()/play()'s own resume path are transport.js's
// own logic, so this file mocks transport.js's direct imports instead,
// the mirror image of the "stop the chain at the door" approach those
// other files already use.
const elCache = new Map();
function fakeEl(){
  return {
    textContent: '', style: {}, src: '',
    classList: { add(){}, remove(){}, contains(){ return false; } },
    setAttribute(){}, removeAttribute(){}, getAttribute(){ return null; },
  };
}
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: { $(sel){ if(!elCache.has(sel)) elCache.set(sel, fakeEl()); return elCache.get(sel); } },
});
mock.module(new URL('../../src/record-art/tiers.js', import.meta.url).href, {
  namedExports: { albumKey(){ return 'album'; }, trackTier(){ return 'standard'; } },
});
mock.module(new URL('../../src/library/model.js', import.meta.url).href, {
  namedExports: { albumTracks(){ return []; } },
});
mock.module(new URL('../../src/shell/ceremony-timing.js', import.meta.url).href, {
  // TP2: reached through pressing/test-pressing.js as well
  namedExports: { splitSides(){ return null; }, splitSingleDiscGroups(idx){ return [idx]; },
    // MZF-1: the extras and versions records (pressing/test-pressing.js, transport.js)
    albumRecordParts(idx){ return { main: idx || [], extras: [], versions: [] }; }, companionSides(){ return null; }, companionFormatFor(){ return { size:'7"', speed: 45 }; },
    albumFormatFor(){ return { size:'12"', speed: 33.333 }; } },
});
mock.module(new URL('../../src/audio/engine.js', import.meta.url).href, {
  namedExports: { routeSource(){}, applyLoudnessNorm(){}, applyWobbleRate(){}, applyCharacter(){} },
});
mock.module(new URL('../../src/record-art/format.js', import.meta.url).href, {
  namedExports: { rotationHz(){ return 0.556; }, RPM_33: 33.333, RPM_45: 45, sideFullness(){ return 1; }, formatChipText(){ return ''; }, platterSizeAttr(){ return '12'; }, platterSpeedAttr(){ return '33'; } },
});
mock.module(new URL('../../src/ui/haptic.js', import.meta.url).href, {
  namedExports: { hapticTick(){} },
});
mock.module(new URL('../../src/util/motion.js', import.meta.url).href, {
  namedExports: { REDUCED: false },
});
mock.module(new URL('../../src/player/sleep-timer.js', import.meta.url).href, {
  namedExports: { updateSleepUI(){} },
});
mock.module(new URL('../../src/player/clock.js', import.meta.url).href, {
  namedExports: { drawTime(){}, settleTrackEnd(){}, updateFocusStatusLine(){} },
});
mock.module(new URL('../../src/ui/path-note.js', import.meta.url).href, {
  namedExports: { setPathNote(){} },
});
mock.module(new URL('../../src/player/queue.js', import.meta.url).href, {
  namedExports: { advance(){}, preloadNextTrack(){}, peekNextIndex(){ return null; }, updateFocusUI(){} },
});
const ensureBufferMock = mock.fn(async () => true);
mock.module(new URL('../../src/player/buffers.js', import.meta.url).href, {
  namedExports: { ensureBuffer: ensureBufferMock },
});
mock.module(new URL('../../src/history/sessions.js', import.meta.url).href, {
  namedExports: { sessionOnLoad(){}, touchActiveSession(){}, markSessionSeek(){} },
});
mock.module(new URL('../../src/library/credits.js', import.meta.url).href, {
  namedExports: { updateCreditsButtonForCurrent(){} },
});
mock.module(new URL('../../src/library/favorites.js', import.meta.url).href, {
  namedExports: { updateFavoriteButtons(){} },
});
mock.module(new URL('../../src/record-art/looks.js', import.meta.url).href, {
  namedExports: { applyDiscVariant(){} },
});
mock.module(new URL('../../src/library/sealed.js', import.meta.url).href, {
  namedExports: { breakSeal(){} },
});
const bgPrimeMock = mock.fn();
mock.module(new URL('../../src/player/background.js', import.meta.url).href, {
  namedExports: { bgPrime: bgPrimeMock, bgRouteActive(){ return false; }, bgIdleNow(){}, bgPosition(){} },
});
mock.module(new URL('../../src/shell/mini-player.js', import.meta.url).href, {
  namedExports: { updateShellAlbum(){ return { type: 'none' }; }, renderMiniPlayer(){} },
});
mock.module(new URL('../../src/shell/routes.js', import.meta.url).href, {
  namedExports: { showRoute(){} },
});
mock.module(new URL('../../src/shell/put-away.js', import.meta.url).href, {
  namedExports: { clearSpinDown(){} },
});
mock.module(new URL('../../src/library/view.js', import.meta.url).href, {
  namedExports: { renderTracks(){}, updateTrackRow(){ return false; } },
});
mock.module(new URL('../../src/gatefold/view.js', import.meta.url).href, {
  namedExports: { updateGatefoldNowPlaying(){} },
});
mock.module(new URL('../../src/shell/player-side-panel.js', import.meta.url).href, {
  namedExports: { renderPlayerSidePanel(){} },
});
mock.module(new URL('../../src/sundown/solar.js', import.meta.url).href, {
  namedExports: { realDayPosition(){ return { phase: 'midday' }; } },
});
mock.module(new URL('../../src/record-art/etchings.js', import.meta.url).href, {
  namedExports: { applyDeadWaxEtching(){} },
});
mock.module(new URL('../../src/record-art/company-ring.js', import.meta.url).href, {
  namedExports: { paintCompanyRing(){}, companyOfRecord(){ return {}; } },
});
mock.module(new URL('../../src/shell/runout.js', import.meta.url).href, {
  namedExports: { performPendingFlip(){ return false; }, sideFlipTurnAt(){ return null; } },
});
mock.module(new URL('../../src/player/resume.js', import.meta.url).href, {
  namedExports: { saveResumeNow(){} },
});
// transport.js calls MizikiSocial.* directly as a global (the classic,
// not-a-module social client script -- src/miziki-social.js's own header
// comment) rather than importing it.
globalThis.MizikiSocial = { nowSpinning(){}, nowSpinningPaused(){}, stopSpinning(){} };

// BM2: the bookmark rows and tags in the full player draw on the real
// DOM -- stopped at the door here, the same as the modules above.
mock.module(new URL('../../src/player/marks-ui.js', import.meta.url).href, {
  namedExports: { renderMarks(){}, renderMarkRows(){} },
});
const { play, pause, pauseWithSpinDown } = await import('../../src/player/transport.js');
const { S } = await import('../../src/state.js');
const { coastAdvanceSec, spinUpDeficitSec, coastCurve, spinEnabled, SPIN_DOWN_MS, SPIN_UP_MS, SPIN_UP_FROM } = await import('../../src/player/spin.js');

function param(value = 1){
  const p = { value, calls: [] };
  for(const m of ['setValueAtTime', 'linearRampToValueAtTime', 'cancelScheduledValues', 'setValueCurveAtTime', 'setTargetAtTime']){
    p[m] = (...args) => { p.calls.push([m, ...args]); };
  }
  return p;
}
function fakeNode(){
  const n = { connects: [], disconnects: [], gain: param(1), connect(d){ n.connects.push(d); return d; }, disconnect(d){ n.disconnects.push(d); } };
  return n;
}
function fakeCtx(currentTime){
  const created = [];
  return {
    currentTime, state: 'running', sampleRate: 48000,
    createBufferSource(){
      const src = { buffer: null, playbackRate: param(1), onended: null, stops: [], connects: [], disconnects: [],
        connect(d){ src.connects.push(d); return d; }, disconnect(d){ src.disconnects.push(d); }, start(){ created.push(src); }, stop(w){ src.stops.push(w); } };
      return src;
    },
    createGain(){ return fakeNode(); },
    resume: async () => {},
    _created: created,
  };
}
function fakeTrack(duration){
  return { tags: { title: 't', artist: 'a', album: 'al' }, meta: {}, buffer: {}, duration };
}
function playingAt(pos, { scratch = true, mode = 'vinyl', rate = 1 } = {}){
  elCache.clear();
  S.ctx = fakeCtx(100);
  S.nodes = { trackGain: fakeNode(), pad: fakeNode(), master: fakeNode(), wobble: fakeNode() };
  Object.assign(S, {
    tracks: [fakeTrack(60)], index: 0, queue: [0], qpos: 0, repeat: 'off', shuffle: false,
    playing: true, pos, anchor: { ctxTime: 100, offset: pos, rate }, gen: 0, rate, platterRate: rate, mode,
    recordFormat: { size:'12"', speed: 33.333 }, pendingSideStart: false, surfaceNoise: 'off',
    privateSpin: false, resumePending: false, pausedBySystem: false, char: { scratch }, platterEmpty: false,
    spunDown: false, spinDown: null, resumeSpin: null,
  });
  const src = S.ctx.createBufferSource();
  S.source = src;
  return src;
}

test('SN5: the curve runs from full speed down to nearly nothing, slowing fastest first', () => {
  const c = coastCurve(0.8);
  assert.ok(Math.abs(c[0] - 0.8) < 1e-6);
  assert.ok(c[c.length - 1] <= 0.011 && c[c.length - 1] > 0, 'ends just above zero, which every browser takes');
  for(let i = 1; i < c.length; i++) assert.ok(c[i] <= c[i - 1]);
  assert.ok(c[1] - c[0] < c[c.length - 1] - c[c.length - 2], 'the biggest drop is at the start');
});

test('SN5: the music each ramp covers, so the clock can count it', () => {
  assert.ok(Math.abs(coastAdvanceSec(1) - (SPIN_DOWN_MS / 1000) / 2.6) < 1e-9);
  assert.ok(Math.abs(coastAdvanceSec(0.8) - 0.8 * coastAdvanceSec(1)) < 1e-9, 'a Sundown-slowed record covers less');
  assert.ok(Math.abs(spinUpDeficitSec(1) - (SPIN_UP_MS / 1000) * (1 - SPIN_UP_FROM) / 2) < 1e-9);
});

test('SN5: it follows the Scratch switch, and never runs in Pure', () => {
  playingAt(10);
  assert.equal(spinEnabled(), true);
  S.char.scratch = false;
  assert.equal(spinEnabled(), false);
  S.char.scratch = true; S.mode = 'pure';
  assert.equal(spinEnabled(), false);
});

test('SN5: Pause in Vinyl with Scratch on coasts the record to a stop and counts the music it plays', () => {
  const src = playingAt(10);
  const trackGain = S.nodes.trackGain;
  pauseWithSpinDown();
  assert.equal(S.playing, false);
  assert.equal(S.source, null);
  assert.equal(S.spunDown, true);
  assert.ok(Math.abs(S.pos - (10 + coastAdvanceSec(1))) < 1e-9, 'resume picks up where the coast left the music');
  // the source moved off trackGain onto its own gain, joined where trackGain feeds
  assert.equal(src.connects.length, 1, 'joined its own coast gain');
  assert.ok(src.connects[0].connects.includes(S.nodes.pad), 'which feeds the chain where trackGain does');
  assert.ok(src.disconnects.includes(trackGain), 'and left trackGain');
  const curve = src.playbackRate.calls.find(c => c[0] === 'setValueCurveAtTime');
  assert.ok(curve, 'the speed eases down on the audio clock');
  assert.equal(curve[2], 100);
  assert.equal(curve[3], SPIN_DOWN_MS / 1000);
  assert.deepEqual(src.stops, [100 + SPIN_DOWN_MS / 1000 + 0.02]);
  assert.ok(trackGain.gain.calls.some(c => c[0] === 'linearRampToValueAtTime' && c[1] === 0), 'trackGain drops to 0 for the next start to fade in from');
  assert.ok(S.spinDown && S.spinDown.ms === SPIN_DOWN_MS, 'the platter drawing coasts down too');
});

test('SN5: with Scratch off (or in Pure), Pause stops at once, exactly as before', () => {
  for(const opts of [{ scratch: false }, { mode: 'pure' }]){
    const src = playingAt(10, opts);
    pauseWithSpinDown();
    assert.equal(S.playing, false);
    assert.equal(S.spunDown, false);
    assert.equal(S.pos, 10);
    assert.equal(src.playbackRate.calls.length, 0, 'no speed change');
    assert.equal(src.stops.length, 1);
    assert.ok(src.stops[0] <= 100 + 0.02, 'the ordinary 15 ms stop');
  }
});

test('SN5: a plain pause (a scratch grabbing the record, the system) never leaves a spin-up behind', () => {
  playingAt(10);
  S.spunDown = true;
  pause();
  assert.equal(S.spunDown, false);
});

test('SN5: Play after a spun-down pause ramps the speed up, and sets the clock back by the music the ramp skips', async () => {
  playingAt(10);
  pauseWithSpinDown();
  const resumeAt = S.pos;
  S.ctx.currentTime = 105;
  await play();
  const fresh = S.ctx._created[S.ctx._created.length - 1];
  assert.equal(S.playing, true);
  assert.equal(S.spunDown, false, 'used once');
  const calls = fresh.playbackRate.calls;
  assert.deepEqual(calls.find(c => c[0] === 'setValueAtTime'), ['setValueAtTime', SPIN_UP_FROM, 105]);
  assert.deepEqual(calls.find(c => c[0] === 'linearRampToValueAtTime'), ['linearRampToValueAtTime', 1, 105 + SPIN_UP_MS / 1000]);
  assert.ok(Math.abs(S.anchor.offset - (resumeAt - spinUpDeficitSec(1))) < 1e-9);
  assert.ok(S.resumeSpin && S.resumeSpin.ms === SPIN_UP_MS, 'the platter drawing comes up with it');
});

test('SN5: Play after a plain pause starts at full speed, as before', async () => {
  playingAt(10);
  pause();
  S.ctx.currentTime = 105;
  await play();
  const fresh = S.ctx._created[S.ctx._created.length - 1];
  assert.equal(fresh.playbackRate.calls.filter(c => c[0] === 'linearRampToValueAtTime').length, 0);
  assert.equal(S.anchor.offset, 10);
});

test('SN5: Play during the coast fades the coasting record out under the new start', async () => {
  const src = playingAt(10);
  pauseWithSpinDown();
  S.ctx.currentTime = 100.3;
  await play();
  assert.ok(src.stops.some(w => Math.abs(w - (100.3 + 0.015 + 0.005)) < 1e-9), 'the coast is cut with a 15 ms fade');
});
