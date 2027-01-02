// RW4 (docs/23_RHYTHM_AND_WEAR.md): "Tests for the final-state selection
// (queue end vs. RW3 stop vs. nothing played)." This file covers the
// synchronous "early exit" path of endOfQueue()/stopAtRecordEndCeremony()
// -- Pure, the setting off, the player closed, or the page hidden skip
// the run-out/put-away animation entirely and land on the final state
// immediately, so it needs no sleep()/timer handling to test. The
// animated path (the groove, the ceremony's own timers) is integration
// territory, same as the rest of shell/runout.js's state machine (no
// existing unit coverage before this PR either) -- verified instead by
// build + Playwright per the PR description.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { matchMedia(){ return { matches: false, addEventListener(){} }; } };
globalThis.document = { hidden: false };

const elCache = new Map();
function fakeEl(){
  const classes = new Set();
  return {
    textContent: '', style: {}, src: '', alt: '',
    classList: {
      add(...cs){ cs.forEach(c => classes.add(c)); },
      remove(...cs){ cs.forEach(c => classes.delete(c)); },
      contains(c){ return classes.has(c); },
      toggle(c, on){ if(on === undefined) on = !classes.has(c); if(on) classes.add(c); else classes.delete(c); return on; },
    },
    setAttribute(){}, removeAttribute(){}, getAttribute(){ return null; },
    addEventListener(){}, appendChild(child){ return child; }, offsetWidth: 0,
  };
}
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: {
    $(sel){ if(!elCache.has(sel)) elCache.set(sel, fakeEl()); return elCache.get(sel); },
    el(){ return fakeEl(); },
  },
});

const loadMock = mock.fn();
const playMock = mock.fn();
const pauseMock = mock.fn();
mock.module(new URL('../../src/player/transport.js', import.meta.url).href, {
  namedExports: { load: loadMock, play: playMock, pause: pauseMock },
});
mock.module(new URL('../../src/player/clock.js', import.meta.url).href, {
  namedExports: { drawTime(){}, updateFocusStatusLine(){} },
});
mock.module(new URL('../../src/player/sleep-timer.js', import.meta.url).href, {
  namedExports: { stopSleepState(){} },
});
mock.module(new URL('../../src/audio/runout.js', import.meta.url).href, {
  namedExports: { startRunout(){ return { stop(){} }; } },
});
mock.module(new URL('../../src/audio/surface-noise.js', import.meta.url).href, {
  namedExports: {
    releaseSeed(){ return 0; }, noiseFloorScale(){ return 0; }, surfaceNoiseActive(){ return false; },
    startRunoutNoise(){ return { stop(){} }; }, playNeedleLift(){},
  },
});
mock.module(new URL('../../src/record-art/looks.js', import.meta.url).href, {
  namedExports: { applyDiscVariant(){} },
});
mock.module(new URL('../../src/record-art/etchings.js', import.meta.url).href, {
  namedExports: { applyDeadWaxEtching(){} },
});
mock.module(new URL('../../src/record-art/company-ring.js', import.meta.url).href, {
  namedExports: { paintCompanyRing(){}, companyOfRecord(){ return {}; } },
});
mock.module(new URL('../../src/library/view.js', import.meta.url).href, {
  namedExports: { renderTracks(){} },
});
mock.module(new URL('../../src/gatefold/view.js', import.meta.url).href, {
  namedExports: { updateGatefoldNowPlaying(){} },
});
mock.module(new URL('../../src/shell/mini-player.js', import.meta.url).href, {
  namedExports: { renderMiniPlayer(){} },
});
mock.module(new URL('../../src/shell/player-side-panel.js', import.meta.url).href, {
  namedExports: { renderPlayerSidePanel(){} },
});
const forceCloseLayerMock = mock.fn();
mock.module(new URL('../../src/shell/nav-stack.js', import.meta.url).href, {
  namedExports: { forceCloseLayer: forceCloseLayerMock },
});
const putAwayInstantMock = mock.fn();
let shouldPutAwayReturn = false;
mock.module(new URL('../../src/shell/put-away.js', import.meta.url).href, {
  namedExports: {
    shouldPutAway(){ return shouldPutAwayReturn; },
    putAwayInstant: putAwayInstantMock,
    runPutAwaySequence(){ return Promise.resolve(); },
    startSpinDown(){}, clearSpinDown(){}, startSpinUp(){}, clearSpinUp(){},
  },
});
mock.module(new URL('../../src/shell/start-sequence.js', import.meta.url).href, {
  namedExports: { sleeveArtFor(){}, applySleeveWear(){} },
});
// LI6 (docs/35_LEAD_IN.md): clearToRest() now calls the real setQueueList()/
// setQpos() (the only two places allowed to write S.queue/S.qpos) —
// imported first here so the mocks below can write the real S object
// directly, the same way the real ones do.
// BM2: the bookmark rows and tags in the full player draw on the real
// DOM -- stopped at the door here, the same as the modules above.
mock.module(new URL('../../src/player/marks-ui.js', import.meta.url).href, {
  namedExports: { renderMarks(){}, renderMarkRows(){} },
});
const { S: QueueS } = await import('../../src/state.js');
const paintRestingCardMock = mock.fn();
mock.module(new URL('../../src/player/queue.js', import.meta.url).href, {
  namedExports: {
    paintRestingCard: paintRestingCardMock,
    setQueueList(list){ QueueS.queue = list; },
    setQpos(pos){ QueueS.qpos = pos; },
  },
});

const { endOfQueue, stopAtRecordEndCeremony, clearToRest, sideFlipTurnAt } = await import('../../src/shell/runout.js');
const { S } = await import('../../src/state.js');

function fakeTrack(album, side){
  return { tags: { title: 't', artist: 'a', album }, meta: {}, side, art: null };
}

function resetState(overrides){
  Object.assign(S, {
    tracks: [], index: -1, playing: false, pos: 0, queue: [], qpos: 0,
    playerOpen: true, resting: null, platterEmpty: false, sleeveSeq: 0, runout: null,
    sleevePullEnabled: true, mode: 'vinyl',
  }, overrides);
  globalThis.document.hidden = false;
  shouldPutAwayReturn = false;   // early-exit by default -- these tests target that path
  loadMock.mock.resetCalls(); playMock.mock.resetCalls(); pauseMock.mock.resetCalls();
  putAwayInstantMock.mock.resetCalls(); paintRestingCardMock.mock.resetCalls();
  forceCloseLayerMock.mock.resetCalls();
  elCache.clear();
}

// The resting-card prompt (Flip to Side B / Play it again / Back to your
// queue) is now Focus-only. A real end of queue is never reached while
// Focus is on (advance() takes the 'focus' branch first), so landing here
// means there's no choice to make -- the record lands on its cover (the
// disc still visible beside its sleeve, same as before) and the player
// closes behind it, same as the genuinely-empty platter already does.
test('endOfQueue: a real finish lands the record on its cover and closes the player, with no resting-card prompt', async () => {
  resetState({ tracks: [fakeTrack('X','A')], queue: [0], qpos: 0, index: 0 });
  await endOfQueue(true);
  assert.equal(putAwayInstantMock.mock.calls.length, 0);   // never clears to empty
  assert.equal(S.resting, null);   // no Focus-only prompt outside Focus
  assert.equal(S.platterEmpty, false);
  assert.equal(paintRestingCardMock.mock.calls.length, 1);   // hides any stale card
  assert.equal(forceCloseLayerMock.mock.calls.length, 1);
  assert.equal(forceCloseLayerMock.mock.calls[0].arguments[0], 'player');
});

test('endOfQueue: a manual skip (auto=false) does nothing', async () => {
  resetState({ tracks: [fakeTrack('X','A')], queue: [0], qpos: 0, index: 0 });
  await endOfQueue(false);
  assert.equal(S.resting, null);
  assert.equal(paintRestingCardMock.mock.calls.length, 0);
});

test('endOfQueue: nothing currently loaded falls back to the genuinely-empty clearToRest() path', async () => {
  resetState({ tracks: [], queue: [], qpos: 0, index: -1 });
  await endOfQueue(true);
  assert.equal(putAwayInstantMock.mock.calls.length, 1);
  assert.equal(S.resting, null);
  assert.equal(S.index, -1);   // clearToRest()'s own doing, not a side effect of holdSleeve
});

test('stopAtRecordEndCeremony: Focus lands on the held sleeve with the queue intact, player left open', async () => {
  resetState({ tracks: [fakeTrack('X','A'), fakeTrack('Y','A')], queue: [0,1], qpos: 0, index: 0 });
  await stopAtRecordEndCeremony('focus', 1);
  assert.equal(S.resting.reason, 'focus');
  assert.equal(S.resting.pendingIndex, 1);
  assert.deepEqual(S.queue, [0,1]);   // untouched -- holding, not clearing
  assert.equal(S.qpos, 0);
  assert.equal(forceCloseLayerMock.mock.calls.length, 0);   // the prompt is on screen -- nothing closes
});

test('stopAtRecordEndCeremony: Stop between records (sunset) lands on the held sleeve with its own reason, player left open', async () => {
  resetState({ tracks: [fakeTrack('X','A'), fakeTrack('Y','A')], queue: [0,1], qpos: 0, index: 0 });
  await stopAtRecordEndCeremony('sunset', 1);
  assert.equal(S.resting.reason, 'sunset');
  assert.equal(S.resting.pendingIndex, 1);
  assert.equal(forceCloseLayerMock.mock.calls.length, 0);
});

// clearToRest() itself is otherwise untouched by this PR -- a quick smoke
// test that it still reaches the genuinely-empty final state (CEREMONY §2,
// RW4 item 2's "the empty slipmat stays for the genuinely empty case").
test('clearToRest: still reaches the plain empty-slipmat final state', () => {
  resetState({ tracks: [fakeTrack('X','A')], queue: [0], qpos: 0, index: 0 });
  clearToRest();
  assert.equal(S.index, -1);
  assert.equal(S.queue.length, 0);
  assert.equal(S.platterEmpty, true);
});

// TP2 (docs/44_TEST_PRESSINGS.md): a test pressing turns over at its own
// side break (decision 8), split by time over the order it was started
// in, never at the change from one song's album to the next.
function pressingState(){
  const tracks = ['X','Y','X','Y'].map(a => Object.assign(fakeTrack(a), { duration: 300 }));
  // pressed order [3,1,0,2]: Side A is 3 then 1, Side B is 0 then 2
  resetState({ tracks, queue: [3,1,0,2], qpos: 0, index: 3, albumSides: true, shuffle: false,
    testPressing: { name: 'Mix', idx: [3,1,0,2] } });
}

test('TP2: sideFlipTurnAt flips at the test pressing\'s side break, not at an album change', () => {
  pressingState();
  assert.equal(sideFlipTurnAt(1), null);            // 3 (album Y) -> 1 (album Y): same side
  S.index = 1;
  assert.deepEqual(sideFlipTurnAt(2), { from: 'A', to: 'B' });   // 1 -> 0: the side break
  S.index = 0;
  assert.equal(sideFlipTurnAt(3), null);            // 0 (album X) -> 2 (album Y): same side B
  S.testPressing = null;
});

test('TP2: with no test pressing, the same songs flip by their own albums as before', () => {
  pressingState();
  S.testPressing = null;
  S.index = 1;
  // 1 (album Y) -> 0 (album X) is a different record: no flip
  assert.equal(sideFlipTurnAt(2), null);
});

// lastSideEndsAt() (private) asks isLastSideEnd() of the same recordSides()
// answer -- on a test pressing, the record ends after the last song of its
// own last side, not after the last song of either album on it.
test('TP2: a test pressing\'s last side ends the record at its own last song', async () => {
  const { recordSides } = await import('../../src/pressing/test-pressing.js');
  const { isLastSideEnd } = await import('../../src/shell/ceremony-timing.js');
  pressingState();
  const splits = recordSides(S.tracks[0], 0, true);
  assert.equal(isLastSideEnd(splits, 2), true);    // the pressing's last song
  assert.equal(isLastSideEnd(splits, 3), false);   // album Y's last song, but first on the pressing
  S.testPressing = null;
});
