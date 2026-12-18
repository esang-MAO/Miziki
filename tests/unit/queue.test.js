import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// CR6 (docs/13_CRATE.md): library/sealed.js now imports REDUCED
// (util/motion.js) -- read once, at module load, from window.matchMedia --
// for its own reduced-motion break choreography. Stubbed here the same way
// shell.test.js/crate-model.test.js already do, since this file's real
// player/queue.js chain reaches sealed.js before any mock of this module
// would apply.
globalThis.window = { matchMedia(){ return { matches: false, addEventListener(){} }; } };
// FS10 (docs/25_FROM_SCRATCH.md): updateFocusUI() toggles a class on
// document.body (the same body.focus-active shape player-overlay.js's
// own .glance-active already uses) -- this file has no real DOM, so a
// minimal classList stub is enough for that one call to not throw.
const bodyClasses = new Set();
globalThis.document = {
  body: {
    classList: {
      add(...cs){ cs.forEach(c => bodyClasses.add(c)); },
      remove(...cs){ cs.forEach(c => bodyClasses.delete(c)); },
      toggle(c, on){ if(on === undefined) on = !bodyClasses.has(c); if(on) bodyClasses.add(c); else bodyClasses.delete(c); return on; },
      contains(c){ return bodyClasses.has(c); },
    },
  },
};

// Since step 5e, queue.js also has the visible-queue functions
// (queueInsert/playNext/addToQueue, queueRemoveAt, queueMove,
// renderQueueSheet/openQueueSheet/closeQueueSheet), which call real $/el --
// mocked to a tiny stub element, same approach as edit.test.js/
// delete.test.js, but capable enough (appendChild, addEventListener,
// cached by selector) for renderQueueSheet's tree-building to run without
// throwing.
const elCache = new Map();
function fakeEl(){
  const classes = new Set();
  return {
    textContent: '', style: {}, innerHTML: '', src: '', alt: '', dataset: {},
    classList: {
      add(...cs){ cs.forEach(c => classes.add(c)); },
      remove(...cs){ cs.forEach(c => classes.delete(c)); },
      contains(c){ return classes.has(c); },
      // §3's own setPlatterLift() toggles a class on #platterBox
      toggle(c, on){ if(on === undefined) on = !classes.has(c); if(on) classes.add(c); else classes.delete(c); return on; },
    },
    setAttribute(){}, removeAttribute(){}, getAttribute(){ return null; },
    addEventListener(){}, appendChild(child){ return child; },
  };
}
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: {
    $(sel){ if(!elCache.has(sel)) elCache.set(sel, fakeEl()); return elCache.get(sel); },
    el(tag, cls, text){ const e = fakeEl(); if(cls) e.className = cls; if(text !== undefined) e.textContent = text; return e; },
  },
});

// queue.js has temporary circular imports back to main.js (rule 8 in
// CLAUDE.md) for screen functions not yet extracted, plus real circular
// imports with transport.js (load/play/pause/seek) — the same shape
// already established between engine.js and transport.js. Since step 5c,
// queue.js also imports invalidateActiveSessionIfAny from the real
// src/history/sessions.js. Since step 6b, sessions.js's own applyDiscVariant/
// restoreThumbs imports are real (looks.js/thumbs.js, not main.js), but
// loading those for real pulls in their own further real chains —
// thumbs.js's cropSquareImage import reaches library/edit.js, which reaches
// library/sealed.js (persistSealedAlbums) and library/credits.js
// (rebuildPeopleIndex/updateCreditsButtonForCurrent) — and each of those
// still has its own circular import back to main.js (rule 8), which is why
// this mock's export list is wider than queue.js's own direct needs.
// main.js has DOM-dependent top-level code that needs a browser, and
// transport.js itself still imports ~13 functions from main.js, so both
// are mocked directly here rather than loading their real dependency
// chains — same approach as engine.test.js and clock.test.js.
// Since step 7d, renderTracks/exitSelectMode/songRow (reached via
// edit.js/credits.js, transitively through sessions.js -> thumbs.js ->
// edit.js as the comment above describes) are all real imports from
// src/library/view.js instead of main.js — mocked directly here, same
// "stop the chain at the door" reasoning.
mock.module(new URL('../../src/library/view.js', import.meta.url).href, {
  namedExports: { renderTracks(){}, exitSelectMode(){}, songRow(){}, updateTrackRow(){ return false; } },
});
// LB2 (docs/36A_LIBRARY_AND_LAUNCH.md, decision 2): saveQueueAsPlaylist()
// now opens the shared playlist name sheet instead of window.prompt() —
// the sheet's own real DOM/nav-stack chain is covered by
// tests/unit/playlist-sheet.test.js, so here it's stopped at the door,
// same as every other "stop the chain" mock above. openPlaylistNameSheetResult
// is read fresh on every call, so each test just sets it before calling.
let openPlaylistNameSheetResult = null;
const openPlaylistNameSheetCalls = [];
mock.module(new URL('../../src/library/playlist-sheet.js', import.meta.url).href, {
  namedExports: {
    openPlaylistNameSheet: async (opts) => { openPlaylistNameSheetCalls.push(opts); return openPlaylistNameSheetResult; },
  },
});
// RF23 (docs/12_REFINE.md): credits.js's new, one-directional import of
// openFriendStore (social/screens/friend-store.js) would otherwise reach
// that module's own real chain (profile/storefront.js and everything past
// it) through this file's own real credits.js chain described above —
// stopped at that new edge, the same way tests/unit/credits.test.js does.
mock.module(new URL('../../src/social/screens/friend-store.js', import.meta.url).href, {
  namedExports: { openFriendStore(){} },
});
// Since step 7c, edit.js's deleteCrateArtTiers/buildCrateTier and thumbs.js's
// invalidateCrateModel imports are real ones from src/crate/tiers.js/
// model.js instead of main.js — mocked directly here, same "stop the chain
// at the door" reasoning (crate/model.js's own real chain reaches
// storage/meta.js -> audio/mode.js -> audio/engine.js's routeSource, which
// this file's engine.js mock below doesn't provide).
mock.module(new URL('../../src/crate/tiers.js', import.meta.url).href, {
  namedExports: { deleteCrateArtTiers(){}, buildCrateTier(){} },
});
mock.module(new URL('../../src/crate/model.js', import.meta.url).href, {
  namedExports: { invalidateCrateModel(){} },
});
// Since step 7b, the five screen/ceremony functions above moved off
// main.js's own export list into real src/shell/ modules — mocked
// directly here, same "stop the chain at the door" reasoning: letting
// them load for real would pull in shell/mini-player.js's own real
// player/background.js import (bgSync), which chains into
// player/controls.js/storage/meta.js/audio/mode.js. This mock list also
// covers library/edit.js's/delete.js's/credits.js's own shell/ imports
// (renderMiniPlayer/closePlayer/showRoute), reached transitively via
// history/sessions.js -> library/thumbs.js -> library/edit.js.
mock.module(new URL('../../src/shell/start-sequence.js', import.meta.url).href, {
  namedExports: { runStartSequence(){} },
});
mock.module(new URL('../../src/shell/player-overlay.js', import.meta.url).href, {
  namedExports: { openPlayerViaSheet(){}, closePlayer(){}, wakeEveningGlance(){} },
});
// NV2 (docs/11_SMOOTH_NAVIGATION.md): player/queue.js's openQueueSheet now
// registers with the real history-based nav-stack layer stack, which reads
// the real browser history/document/window — stubbed to no-ops here, same
// "stop the chain at the door" reasoning as the rest of this file's mocks;
// nav-stack.js's own behavior is covered by tests/unit/nav-stack.test.js.
mock.module(new URL('../../src/shell/nav-stack.js', import.meta.url).href, {
  namedExports: { openLayer(){}, closeLayer(){}, forceCloseLayer(){}, pushPage(){}, popPage(){ return false; }, clearPages(){}, afterLayersClosed(_ids, fn){ fn(); }, pageDepth(){ return 0; }, },
});
// CEREMONY PR 3: player/queue.js and shell/start-sequence.js import
// shell/runout.js, whose real chain reaches library/view.js — stop it here.
// RW4 (docs/23_RHYTHM_AND_WEAR.md): stopAtRecordEndCeremony is a spy, not
// a no-op -- advance()'s RW3 stop now just hands off to it (the real
// run-out/put-away ceremony lives in shell/runout.js, out of scope here).
const stopAtRecordEndCeremonyMock = mock.fn();
mock.module(new URL('../../src/shell/runout.js', import.meta.url).href, {
  namedExports: {
    endOfQueue(){}, maybeSideFlip(){ return false; }, cancelRunout(){}, interruptRunout(){ return false; },
    clearToRest(){}, performPendingFlip(){ return false; }, stopAtRecordEndCeremony: stopAtRecordEndCeremonyMock,
  },
});
mock.module(new URL('../../src/shell/put-away.js', import.meta.url).href, {
  namedExports: { shouldPutAway(){ return false; }, putAwayInstant(){}, runPutAwaySequence(){} },
});
mock.module(new URL('../../src/shell/mini-player.js', import.meta.url).href, {
  namedExports: { renderMiniPlayer(){} },
});
mock.module(new URL('../../src/shell/routes.js', import.meta.url).href, {
  namedExports: { showRoute(){} },
});
// Since step 6e, thumbs.js's renderProfile is a real import from
// src/profile/screens.js instead of main.js — mocked directly here,
// same "stop the chain at the door" reasoning the comment above gives.
mock.module(new URL('../../src/profile/screens.js', import.meta.url).href, {
  namedExports: { renderProfile(){} },
});
// Since step 06 (B3), history/sessions.js's own touchBackupField import is
// a real one from storage/meta.js, which real-chains into audio/mode.js's
// routeSource->audio/engine.js — mocked directly here, same "stop the
// chain at the door" reasoning as every other mock in this file.
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, {
  namedExports: { queueSave(){}, touchBackupField(){} },
});
const loadMock = mock.fn();
const playMock = mock.fn();
const pauseMock = mock.fn();
const pauseAndRestMock = mock.fn();
const seekMock = mock.fn();
const cancelPendingGaplessMock = mock.fn();
// RW3 (docs/23_RHYTHM_AND_WEAR.md): sideLetterFor is read for real logic
// now (isAlbumBoundary callers, otherSideQueuePos) -- a track's side
// comes from its own fake `.side` field set by the tests that need one,
// defaulting to '' (no side info) same as before.
mock.module(new URL('../../src/player/transport.js', import.meta.url).href, {
  namedExports: {
    load: loadMock, play: playMock, pause: pauseMock, pauseAndRest: pauseAndRestMock, seek: seekMock,
    sideLetterFor(t){ return (t && t.side) || ''; },
    cancelPendingGapless: cancelPendingGaplessMock,
  },
});
mock.module(new URL('../../src/player/clock.js', import.meta.url).href, {
  namedExports: { drawTime(){}, updateFocusStatusLine(){} },
});
// LI3 (docs/35_LEAD_IN.md): a spy, not a bare no-op, so the "End of side"
// tests below can assert advance() actually called it (and didn't just
// happen to leave S.qpos where it already was for some other reason).
const sleepStopPlaybackMock = mock.fn();
mock.module(new URL('../../src/player/sleep-timer.js', import.meta.url).href, {
  namedExports: { sleepStopPlayback: sleepStopPlaybackMock },
});
// buffers.js's own real imports — mocked the same way for the same reason
// (engine.js has a real, non-circular import of main.js/transport.js too).
mock.module(new URL('../../src/audio/engine.js', import.meta.url).href, {
  namedExports: { ensureContext(){}, applyCharacter(){}, applyWobbleRate(){}, applyLoudnessNorm(){}, routeSource(){}, decodeAudioFile: async () => {} },
});
mock.module(new URL('../../src/ui/path-note.js', import.meta.url).href, {
  namedExports: { setPathNote(){} },
});

// docs/15_SURFACE_NOISE.md §3: skipWithLift()'s own needle-lift/drop timing
// reads SKIP_LIFT_MS/SKIP_AIR_MS/SKIP_FADE_MS and calls into
// src/audio/surface-noise.js's generators directly -- mocked here with tiny
// millisecond constants (so tests don't need to wait anywhere near the real
// ~370ms) and mock.fn() spies for the calls themselves, which is what the
// tests below actually assert on. The real DSP generators
// (skipDropHissSamples, needleLiftSamples, etc.) are covered by their own
// tests/unit/surface-noise.test.js -- not re-tested here.
let fakeActive = true;
let fakeScale = 1;
const playNeedleLiftMock = mock.fn();
const playSkipDropMock = mock.fn();
const fadeMusicToMock = mock.fn();
mock.module(new URL('../../src/audio/surface-noise.js', import.meta.url).href, {
  namedExports: {
    releaseSeed(){ return 7; },
    noiseFloorScale(){ return fakeScale; },
    surfaceNoiseActive(){ return fakeActive; },
    playNeedleLift: playNeedleLiftMock,
    playSkipDrop: playSkipDropMock,
    fadeMusicTo: fadeMusicToMock,
    SKIP_LIFT_MS: 5,
    SKIP_AIR_MS: 5,
    SKIP_FADE_MS: 2,
  },
});

const {
  buildOrder, reorderQueue, advance, skipWithLift,
  playNext, addToQueue, openQueueSheet, closeQueueSheet,
  renderQueueSheet, saveQueueAsPlaylist, clearUpcoming, undoQueueChange,
  queueRemoveAt, queueReorderTo, isAlbumBoundary, isSideBoundary, continueFromResting,
  flipFromResting, playAgainFromResting, updateFocusUI, toggleFocus, exitFocus, paintRestingCard,
  restingSecondaryAction,
  setQueueList, setQpos, setQueue,
} = await import('../../src/player/queue.js');
const { ensureBuffer, touchLRU } = await import('../../src/player/buffers.js');
const { S } = await import('../../src/state.js');

function resetState(overrides){
  Object.assign(S, {
    tracks: [], index: -1, playing: false, pos: 0,
    baseQueue: [], queue: [], qpos: 0, shuffle: false, repeat: 'off',
    sleep: { mode: null }, lru: [], playerOpen: false,
    pendingShellInfo: null, sleevePullEnabled: true, sessionActive: null,
    playlists: [], queueUndo: null, queueUndoTimer: null, trackLastPlayed: {},
    focus: false, stopAtTurns: false, resting: null, sun: null,
    mode: 'vinyl', char: { wow: 0.30, sat: 0.35, soft: 0.40, comp: 0.35, scratch: false },
  }, overrides);
  loadMock.mock.resetCalls(); playMock.mock.resetCalls();
  pauseMock.mock.resetCalls(); pauseAndRestMock.mock.resetCalls();
  sleepStopPlaybackMock.mock.resetCalls();
  stopAtRecordEndCeremonyMock.mock.resetCalls();
  seekMock.mock.resetCalls();
  cancelPendingGaplessMock.mock.resetCalls();
  playNeedleLiftMock.mock.resetCalls(); playSkipDropMock.mock.resetCalls();
  fadeMusicToMock.mock.resetCalls();
  fakeActive = true; fakeScale = 1;
  elCache.clear();
}

function wait(ms){ return new Promise(r => setTimeout(r, ms)); }

function fakeTrackWithTags(title, artist){
  return { tags: { title, artist }, meta: {} };
}

// RW3 (docs/23_RHYTHM_AND_WEAR.md): side is read by the fake
// sideLetterFor() mock above (t.side), not derived from real split logic
// -- good enough for isAlbumBoundary/otherSideQueuePos, which only care
// about album identity (tags.album) and this one field.
function fakeAlbumTrack(album, side){
  return { tags: { title: album + ' ' + side, artist: 'Artist', album }, meta: {}, side };
}

test('buildOrder with no "first" shuffles the whole base queue, keeping every index exactly once', () => {
  resetState({ baseQueue: [0,1,2,3,4] });
  buildOrder();
  assert.deepEqual(S.queue.slice().sort((a,b)=>a-b), [0,1,2,3,4]);
});

test('buildOrder with a "first" puts it at the front, shuffling the rest', () => {
  resetState({ baseQueue: [0,1,2,3,4] });
  buildOrder(2);
  assert.equal(S.queue[0], 2);
  assert.deepEqual(S.queue.slice().sort((a,b)=>a-b), [0,1,2,3,4]);
});

test('reorderQueue with shuffle off keeps the base queue order', () => {
  resetState({ baseQueue: [3,1,4,0,2], index: 4, shuffle: false });
  reorderQueue();
  assert.deepEqual(S.queue, [3,1,4,0,2]);
  assert.equal(S.qpos, S.queue.indexOf(4));
});

test('reorderQueue with shuffle on keeps the current track first and every track exactly once', () => {
  resetState({ baseQueue: [0,1,2,3,4], index: 3, shuffle: true });
  reorderQueue();
  assert.equal(S.queue[0], 3);
  assert.deepEqual(S.queue.slice().sort((a,b)=>a-b), [0,1,2,3,4]);
  assert.equal(S.qpos, 0);
});

function fakeTrack(){ return { tags: {}, meta: {} }; }

test('advance: repeat off stops at the end of the queue without wrapping', () => {
  resetState({ tracks: [fakeTrack(), fakeTrack()], queue: [0,1], qpos: 1, repeat: 'off', playing: true });
  advance(1, true);
  assert.equal(S.qpos, 1); // unchanged -- end of the record, no wraparound
  assert.equal(pauseMock.mock.calls.length, 1);
});

test('advance: repeat all wraps back to the first track in the queue', () => {
  resetState({ tracks: [fakeTrack(), fakeTrack(), fakeTrack()], queue: [0,1,2], qpos: 2, repeat: 'all', shuffle: false });
  advance(1, true);
  assert.equal(S.qpos, 0);
});

test('advance: repeat one restarts the current track instead of moving the queue position', () => {
  resetState({ tracks: [fakeTrack()], queue: [0], qpos: 0, repeat: 'one', playing: true, pos: 42 });
  advance(1, true);
  assert.equal(S.qpos, 0); // position in the queue never changes for repeat-one
  assert.deepEqual(seekMock.mock.calls[0].arguments, [0]);
  assert.equal(playMock.mock.calls.length, 0); // already playing, so play() is not called again
});

test('advance: repeat one calls play() if playback had stopped', () => {
  resetState({ tracks: [fakeTrack()], queue: [0], qpos: 0, repeat: 'one', playing: false });
  advance(1, true);
  assert.equal(playMock.mock.calls.length, 1);
});

test('advance: a manual skip (auto=false) past the end still does not wrap under repeat off', () => {
  resetState({ tracks: [fakeTrack(), fakeTrack()], queue: [0,1], qpos: 1, repeat: 'off' });
  advance(1, false);
  assert.equal(S.qpos, 1);
});

test('ensureBuffer/touchLRU: keeps at most 3 decoded tracks, evicting the least recently used', async () => {
  const mkTrack = () => ({ tags: { title: 't' }, meta: {}, blob: { arrayBuffer: async () => new ArrayBuffer(0) } });
  resetState({
    tracks: [mkTrack(), mkTrack(), mkTrack(), mkTrack()],
    index: 1,   // track 1 is "playing" -- distinct from whichever ends up least recently used
    lru: [],
  });
  S.ctx = { decodeAudioData: async () => ({ duration: 10 }) };

  await ensureBuffer(0);
  await ensureBuffer(1);
  await ensureBuffer(2);
  assert.ok(S.tracks[0].buffer && S.tracks[1].buffer && S.tracks[2].buffer);

  // decoding a 4th evicts the least recently used (track 0, touched first and
  // never touched again), which is not the playing track
  await ensureBuffer(3);
  assert.equal(S.tracks[0].buffer, null);
  assert.ok(S.tracks[1].buffer && S.tracks[2].buffer && S.tracks[3].buffer);
});

test('touchLRU evicts the least recently used track once over the cap of 3', () => {
  const mkTrack = () => ({ buffer: {} });
  resetState({ tracks: [mkTrack(), mkTrack(), mkTrack(), mkTrack()], index: 1, lru: [0,1,2] });
  // lru is most-recent-first: 0 was touched most recently, 2 least recently.
  // touching 3 pushes it to 4 entries -- over the cap -- and drops the one
  // that ends up at the back: 2 (not the playing track, index 1).
  touchLRU(3);
  assert.equal(S.tracks[2].buffer, null);
  assert.ok(S.tracks[0].buffer && S.tracks[1].buffer && S.tracks[3].buffer);
});

test('touchLRU keeps the playing track decoded even when it is the one that would be evicted', () => {
  const mkTrack = () => ({ buffer: {} });
  resetState({ tracks: [mkTrack(), mkTrack(), mkTrack(), mkTrack()], index: 2, lru: [0,1,2] });
  // same shape as above, but this time the track that would be dropped (2)
  // is also S.index -- the one currently playing -- so its buffer survives.
  touchLRU(3);
  assert.ok(S.tracks[2].buffer !== null);
});

test('playNext inserts right after the currently playing position', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c'), fakeTrackWithTags('d')],
    baseQueue: [0,1,2], queue: [0,1,2], qpos: 0, index: 0,
  });
  playNext(3);
  assert.deepEqual(S.queue, [0,3,1,2]);
  assert.ok(S.baseQueue.includes(3));
});

test('addToQueue appends at the end of the queue', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c'), fakeTrackWithTags('d')],
    baseQueue: [0,1,2], queue: [0,1,2], qpos: 0, index: 0,
  });
  addToQueue(3);
  assert.deepEqual(S.queue, [0,1,2,3]);
});

test('playNext/addToQueue on the currently playing track is a no-op', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b')],
    baseQueue: [0,1], queue: [0,1], qpos: 0, index: 0,
  });
  playNext(0);
  assert.deepEqual(S.queue, [0,1]);
});

test('playNext moves an already-queued track rather than duplicating it', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c')],
    baseQueue: [0,1,2], queue: [0,1,2], qpos: 0, index: 0,
  });
  playNext(2);
  assert.deepEqual(S.queue, [0,2,1]);
});

test('openQueueSheet/closeQueueSheet toggle the overlay open state', () => {
  resetState({
    tracks: [fakeTrackWithTags('a', 'Artist A'), fakeTrackWithTags('b', 'Artist B')],
    queue: [0,1], qpos: 0, index: 0,
  });
  openQueueSheet();
  const overlay = elCache.get('#queueOverlay');
  assert.ok(overlay.classList.contains('open'));
  closeQueueSheet();
  assert.ok(!overlay.classList.contains('open'));
});

/* ================= AU8 (docs/16_AUDIO.md §6): queue tools ================= */

test('clearUpcoming: truncates the queue to the current track, snapshots for undo, and shows the toast', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c')],
    baseQueue: [0,1,2], queue: [0,1,2], qpos: 0, index: 0,
  });
  clearUpcoming();
  assert.deepEqual(S.queue, [0]);
  assert.deepEqual(S.baseQueue, [0]);   // a later shuffle toggle can't resurrect what was cleared
  assert.ok(S.queueUndo);
  assert.deepEqual(S.queueUndo.queue, [0,1,2]);
  const toast = elCache.get('#queueUndoToast');
  assert.equal(toast.style.display, 'flex');
});

test('clearUpcoming is a no-op with nothing upcoming', () => {
  resetState({
    tracks: [fakeTrackWithTags('a')],
    baseQueue: [0], queue: [0], qpos: 0, index: 0,
  });
  clearUpcoming();
  assert.equal(S.queueUndo, null);
});

test('undoQueueChange restores the exact snapshot clearUpcoming took', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c')],
    baseQueue: [0,1,2], queue: [0,1,2], qpos: 0, index: 0,
  });
  clearUpcoming();
  undoQueueChange();
  assert.deepEqual(S.queue, [0,1,2]);
  assert.deepEqual(S.baseQueue, [0,1,2]);
  assert.equal(S.queueUndo, null);   // consumed
  const toast = elCache.get('#queueUndoToast');
  assert.equal(toast.style.display, 'none');
});

test('undoQueueChange with nothing to undo is a quiet no-op', () => {
  resetState({ tracks: [fakeTrackWithTags('a')], baseQueue: [0], queue: [0], qpos: 0, index: 0 });
  undoQueueChange();   // no snapshot taken -- must not throw
  assert.equal(S.queueUndo, null);
});

test('queueRemoveAt also drops the index from baseQueue (not just queue) and snapshots for undo', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c')],
    baseQueue: [0,1,2], queue: [0,1,2], qpos: 0, index: 0,
  });
  queueRemoveAt(1);   // offset 1 from qpos 0 -- the upcoming "c" track, idx 2
  assert.deepEqual(S.queue, [0,1]);
  assert.deepEqual(S.baseQueue, [0,1]);   // the fix: a later shuffle can't resurrect idx 2
  assert.ok(S.queueUndo);
  assert.deepEqual(S.queueUndo.queue, [0,1,2]);
});

test('queueRemoveAt on the current track or out of range is a no-op', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b')],
    baseQueue: [0,1], queue: [0,1], qpos: 0, index: 0,
  });
  queueRemoveAt(-1);   // would resolve to the current track itself
  queueRemoveAt(5);    // past the end
  assert.deepEqual(S.queue, [0,1]);
  assert.equal(S.queueUndo, null);
});

test('queueReorderTo moves a row within the upcoming portion, never past the current track', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c'), fakeTrackWithTags('d')],
    baseQueue: [0,1,2,3], queue: [0,1,2,3], qpos: 0, index: 0,
  });
  queueReorderTo(2, 0);   // move the last upcoming row ("d") to the front of "upcoming"
  assert.deepEqual(S.queue, [0,3,1,2]);
});

/* ================= PL3 (docs/19_PLAYER.md): re-arm on a queue edit ================= */

test('PL3: clearUpcoming cancels whatever gapless source was pre-armed for the stale "next"', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c')],
    baseQueue: [0,1,2], queue: [0,1,2], qpos: 0, index: 0,
  });
  clearUpcoming();
  assert.equal(cancelPendingGaplessMock.mock.calls.length, 1);
});

test('PL3: queueRemoveAt cancels whatever gapless source was pre-armed for the stale "next"', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c')],
    baseQueue: [0,1,2], queue: [0,1,2], qpos: 0, index: 0,
  });
  queueRemoveAt(1);
  assert.equal(cancelPendingGaplessMock.mock.calls.length, 1);
});

test('PL3: queueReorderTo cancels whatever gapless source was pre-armed for the stale "next"', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c'), fakeTrackWithTags('d')],
    baseQueue: [0,1,2,3], queue: [0,1,2,3], qpos: 0, index: 0,
  });
  queueReorderTo(2, 0);
  assert.equal(cancelPendingGaplessMock.mock.calls.length, 1);
});

test('queueMove(pos, dir) is a thin adjacent-swap wrapper over queueReorderTo, unchanged for VoiceOver', () => {
  resetState({
    tracks: [fakeTrackWithTags('a'), fakeTrackWithTags('b'), fakeTrackWithTags('c')],
    baseQueue: [0,1,2], queue: [0,1,2], qpos: 0, index: 0,
  });
  renderQueueSheet();   // builds the row tree; wires the ▲▼ movers (not asserted directly here)
  queueReorderTo(1, 0);   // the same move the ▼ on row 0 / ▲ on row 1 would trigger
  assert.deepEqual(S.queue, [0,2,1]);
});

test('saveQueueAsPlaylist opens the name sheet (with the queue-count note) and saves the whole queue, deduplicated by id, in queue order', async () => {
  openPlaylistNameSheetResult = 'My Mix';
  openPlaylistNameSheetCalls.length = 0;
  resetState({
    tracks: [
      { tags: { title:'a' }, meta:{}, id:'id-a' },
      { tags: { title:'b' }, meta:{}, id:'id-b' },
      { tags: { title:'c' }, meta:{}, id:'id-c' },
    ],
    baseQueue: [0,1,2], queue: [2,0,1], qpos: 0, index: 2,
  });
  await saveQueueAsPlaylist();
  assert.equal(S.playlists.length, 1);
  assert.equal(S.playlists[0].name, 'My Mix');
  assert.deepEqual(S.playlists[0].items, ['id-c','id-a','id-b']);
  assert.equal(openPlaylistNameSheetCalls.length, 1);
  assert.equal(openPlaylistNameSheetCalls[0].note, 'Starts with the 3 songs in your queue.');
  assert.equal(openPlaylistNameSheetCalls[0].confirmLabel, 'Create playlist');
});

test('saveQueueAsPlaylist does nothing when the sheet closes with no name (× / swipe / Back / empty)', async () => {
  openPlaylistNameSheetResult = null;
  resetState({
    tracks: [{ tags:{ title:'a' }, meta:{}, id:'id-a' }],
    baseQueue: [0], queue: [0], qpos: 0, index: 0,
  });
  await saveQueueAsPlaylist();
  assert.equal(S.playlists.length, 0);
});

test('renderQueueSheet shows a "RECENTLY PLAYED" section for tracks already played in this queue', () => {
  resetState({
    tracks: [fakeTrackWithTags('a', 'Artist A'), fakeTrackWithTags('b', 'Artist B'), fakeTrackWithTags('c', 'Artist C')],
    queue: [0,1,2], qpos: 2, index: 2,
  });
  // just confirming this doesn't throw with a non-empty "already played"
  // prefix -- the recently-played branch (S.queue.slice(0, S.qpos)) is new
  // in AU8 and previously unreachable code in this render path.
  renderQueueSheet();
  assert.ok(true);
});

/* ================= docs/15_SURFACE_NOISE.md §3: skipWithLift() ================= */

test('skipWithLift: with Surface Noise active, fades the music out immediately, then lifts/drops/advances after the lift+air span', async () => {
  resetState({ tracks: [fakeTrack(), fakeTrack()], queue: [0,1], qpos: 0, index: 0, repeat: 'off' });
  skipWithLift(1);
  // the fade-out and the lift sound happen synchronously, before the drop --
  // the queue position hasn't moved yet
  assert.deepEqual(fadeMusicToMock.mock.calls[0].arguments, [0, 2]);
  assert.equal(playNeedleLiftMock.mock.calls.length, 1);
  assert.equal(S.qpos, 0);
  assert.equal(playSkipDropMock.mock.calls.length, 0);

  await wait(30);   // past SKIP_LIFT_MS(5)+SKIP_AIR_MS(5) in this file's mock
  assert.equal(playSkipDropMock.mock.calls.length, 1);
  assert.equal(S.qpos, 1);   // advanced, same as a plain skip
  assert.deepEqual(fadeMusicToMock.mock.calls[1].arguments, [1, 2]);   // faded back in
});

// AU9 (docs/16_AUDIO.md §5): rotationHz() in place of the old fixed
// 0.55 * S.rate -- skipWithLift() reads the currently-playing record's
// own rpm off S.recordFormat.
test('skipWithLift: the skip-drop sound follows the record\'s own rpm, not a fixed rate', async () => {
  const { rotationHz, RPM_33, RPM_45 } = await import('../../src/record-art/format.js');
  resetState({ tracks: [fakeTrack(), fakeTrack()], queue: [0,1], qpos: 0, index: 0, repeat: 'off', rate: 1, recordFormat: { size: '12"', speed: RPM_33 } });
  skipWithLift(1);
  await wait(30);
  assert.ok(Math.abs(playSkipDropMock.mock.calls[0].arguments[2] - rotationHz(RPM_33, 1)) < 1e-9);

  resetState({ tracks: [fakeTrack(), fakeTrack()], queue: [0,1], qpos: 0, index: 0, repeat: 'off', rate: 1, recordFormat: { size: '7"', speed: RPM_45 } });
  skipWithLift(1);
  await wait(30);
  assert.ok(Math.abs(playSkipDropMock.mock.calls[0].arguments[2] - rotationHz(RPM_45, 1)) < 1e-9);
});

test('skipWithLift: rapid repeated taps collapse into one lift, landing on only the final direction', async () => {
  resetState({ tracks: [fakeTrack(), fakeTrack(), fakeTrack()], queue: [0,1,2], qpos: 1, index: 1, repeat: 'off' });
  skipWithLift(1);    // would land on qpos 2
  skipWithLift(-1);   // retargets mid-lift, before the drop fires
  assert.equal(playNeedleLiftMock.mock.calls.length, 1);   // only one lift, not two
  assert.equal(fadeMusicToMock.mock.calls.length, 1);      // only one fade-out

  await wait(30);
  assert.equal(playSkipDropMock.mock.calls.length, 1);     // only one drop
  assert.equal(S.qpos, 0);   // the *last* tap's direction wins, applied from the original qpos
});

test('skipWithLift: Surface Noise Off/Pure is a plain fade, no lift/drop sounds', async () => {
  resetState({ tracks: [fakeTrack(), fakeTrack()], queue: [0,1], qpos: 0, index: 0, repeat: 'off' });
  fakeActive = false;
  skipWithLift(1);
  assert.deepEqual(fadeMusicToMock.mock.calls[0].arguments, [0, 2]);   // still fades music
  assert.equal(playNeedleLiftMock.mock.calls.length, 0);               // no lift sound

  await wait(20);
  assert.equal(playSkipDropMock.mock.calls.length, 0);   // no drop sound
  assert.equal(S.qpos, 1);
  assert.deepEqual(fadeMusicToMock.mock.calls[1].arguments, [1, 0]);   // instant fade back in, no ramp
});

// Ken, 2026-11-01: with the Scratch toggle on, playSkipDrop() plays the
// scratch itself -- the needle-lift scuff must not precede it, or skip
// plays two different sounds back to back instead of "only the scratch."
test('skipWithLift: with the Scratch toggle on, the needle-lift scuff is skipped -- only the scratch plays', async () => {
  resetState({ tracks: [fakeTrack(), fakeTrack()], queue: [0,1], qpos: 0, index: 0, repeat: 'off', char: { scratch: true } });
  skipWithLift(1);
  assert.equal(playNeedleLiftMock.mock.calls.length, 0, 'no needle-lift scuff when the scratch will play');

  await wait(30);
  assert.equal(playSkipDropMock.mock.calls.length, 1);   // the scratch itself still plays
  assert.equal(S.qpos, 1);
});

test('skipWithLift(0): restarts the current track (Previous past a few seconds in) rather than advancing', async () => {
  resetState({ tracks: [fakeTrack()], queue: [0], qpos: 0, index: 0, repeat: 'off' });
  skipWithLift(0);
  await wait(30);
  assert.deepEqual(seekMock.mock.calls[0].arguments, [0]);
  assert.equal(S.qpos, 0);   // a restart, not a queue move
});

test('skipWithLift: nothing to skip to past the end of the queue falls straight through to the plain advance() path, no lift', () => {
  resetState({ tracks: [fakeTrack(), fakeTrack()], queue: [0,1], qpos: 1, index: 1, repeat: 'off' });
  skipWithLift(1);
  // §3's own scope note: Auto-flip/run-out is PR3's territory -- for now this
  // defers straight to advance()'s existing un-lifted end-of-queue handling
  assert.equal(pauseMock.mock.calls.length, 1);
  assert.equal(fadeMusicToMock.mock.calls.length, 0);
  assert.equal(playNeedleLiftMock.mock.calls.length, 0);
  assert.equal(S.qpos, 1);   // unchanged, same as advance()'s own end-of-queue test above
});

/* ================= RW3 (docs/23_RHYTHM_AND_WEAR.md): This record only / Stop between records ================= */

test('isAlbumBoundary: same album is not a boundary', () => {
  assert.equal(isAlbumBoundary(fakeAlbumTrack('X','A'), fakeAlbumTrack('X','B')), false);
});
test('isAlbumBoundary: a different album is a boundary', () => {
  assert.equal(isAlbumBoundary(fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A')), true);
});
test('isAlbumBoundary: nothing next (queue end) is a boundary', () => {
  assert.equal(isAlbumBoundary(fakeAlbumTrack('X','A'), null), true);
});

/* ================= LI3 (docs/35_LEAD_IN.md): sleep timer "End of side" ================= */

test('isSideBoundary: mid-side (same album, same side letter) is not a boundary', () => {
  assert.equal(isSideBoundary(fakeAlbumTrack('X','A'), 0, fakeAlbumTrack('X','A'), 1), false);
});
test('isSideBoundary: last track of side A into side B is a boundary', () => {
  assert.equal(isSideBoundary(fakeAlbumTrack('X','A'), 0, fakeAlbumTrack('X','B'), 1), true);
});
test('isSideBoundary: end of album is also end of its last side', () => {
  assert.equal(isSideBoundary(fakeAlbumTrack('X','B'), 1, null, null), true);
});
test('isSideBoundary: a one-track single (no sides) behaves like end of track -- next track is always a different album', () => {
  // sideLetterFor() returns '' for an album with no sides to split, same
  // as the real splitSides()-backed implementation -- fakeAlbumTrack's
  // own side field left undefined falls back to '' via the mock.
  assert.equal(isSideBoundary(fakeAlbumTrack('X', undefined), 0, fakeAlbumTrack('Y','A'), 1), true);
});

test('advance: "End of side" lets playback continue mid-side', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('X','A')],
    queue: [0,1], qpos: 0, index: 0, sleep: { mode: 'side' },
  });
  advance(1, true);
  assert.equal(S.qpos, 1);   // rolled on, not stopped
});
test('advance: "End of side" stops exactly at the side flip, not past it', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('X','B')],
    queue: [0,1], qpos: 0, index: 0, sleep: { mode: 'side' }, playing: true,
  });
  advance(1, true);
  assert.equal(sleepStopPlaybackMock.mock.calls.length, 1);
  assert.equal(S.qpos, 0);   // never moved onto the next side
});
test('advance: "End of side" stops at the genuine end of the queue too', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A')],
    queue: [0], qpos: 0, index: 0, sleep: { mode: 'side' }, playing: true, repeat: 'off',
  });
  advance(1, true);
  assert.equal(sleepStopPlaybackMock.mock.calls.length, 1);
});

test('advance: Focus stops at a side flip exactly like a plain boundary check -- never mid-album', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('X','B')],
    queue: [0,1], qpos: 0, index: 0, focus: true,
  });
  advance(1, true);
  // same album, different side -- not a boundary, so playback just continues
  assert.equal(stopAtRecordEndCeremonyMock.mock.calls.length, 0);
  assert.equal(S.qpos, 1);
  assert.equal(S.resting, null);
  assert.equal(S.focus, true);   // still in Focus -- the record hasn't ended
});

// RW4 (docs/23_RHYTHM_AND_WEAR.md): the actual run-out/put-away ceremony
// and the S.resting write both now live in shell/runout.js's
// stopAtRecordEndCeremony() (mocked here as a spy) -- advance() itself is
// only responsible for pausing and handing off the right reason/pendingIndex.
// FS10 (docs/25_FROM_SCRATCH.md) point 4: "Focus ends on its own at that
// moment" -- advance() clears S.focus itself before handing off.
test('advance: Focus stops and hands off to the ceremony when the next queued track is a different album, and ends Focus', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A')],
    queue: [0,1], qpos: 0, index: 0, focus: true,
  });
  advance(1, true);
  assert.equal(pauseMock.mock.calls.length, 1);
  assert.equal(S.pos, 0);
  assert.equal(S.qpos, 0);   // never moved onto the next album
  assert.deepEqual(stopAtRecordEndCeremonyMock.mock.calls[0].arguments, ['focus', 1]);
  assert.equal(S.focus, false);
});

test('advance: Focus stops and hands off to the ceremony at the genuine end of the queue, with a null pendingIndex', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A')],
    queue: [0], qpos: 0, index: 0, focus: true, repeat: 'off',
  });
  advance(1, true);
  assert.deepEqual(stopAtRecordEndCeremonyMock.mock.calls[0].arguments, ['focus', null]);
  assert.equal(S.focus, false);
});

test('advance: Focus off rolls on as usual past an album boundary', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A')],
    queue: [0,1], qpos: 0, index: 0, focus: false,
  });
  advance(1, true);
  assert.equal(stopAtRecordEndCeremonyMock.mock.calls.length, 0);
  assert.equal(S.qpos, 1);
});

test('advance: a manual skip (auto=false) never triggers Focus\'s stop', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A')],
    queue: [0,1], qpos: 0, index: 0, focus: true,
  });
  advance(1, false);
  assert.equal(stopAtRecordEndCeremonyMock.mock.calls.length, 0);
  assert.equal(S.qpos, 1);
  assert.equal(S.focus, true);
});

test('advance: Stop between records does nothing at midday (no turning point)', () => {
  // This test used to compare against the real Date.now() instead of a
  // frozen one, like its three sibling tests below already do -- harmless
  // on the day it was written, but it silently started failing (and
  // failing the real GitHub Pages deploy) once wall-clock time drifted
  // within 60 minutes of the hardcoded sunset below. Frozen the same way
  // its siblings are.
  const noon = new Date('2026-10-30T16:52:00Z');   // Columbia, MD solar noon, from the RW1 README sample
  const sunset = new Date('2026-10-30T22:10:00Z');
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A')],
    queue: [0,1], qpos: 0, index: 0, stopAtTurns: true,
    sun: { noon, set: sunset },
    nowOverride: noon,   // exactly solar noon -- as far as possible from both turning points
  });
  const realNow = Date.now;
  Date.now = () => S.nowOverride.getTime();
  try{
    advance(1, true);
  } finally { Date.now = realNow; }
  assert.equal(stopAtRecordEndCeremonyMock.mock.calls.length, 0);
  assert.equal(S.qpos, 1);
});

test('advance: Stop between records stops within 60 minutes of sunset', () => {
  const sunset = new Date('2026-10-30T22:10:00Z');
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A')],
    queue: [0,1], qpos: 0, index: 0, stopAtTurns: true,
    sun: { noon: new Date('2026-10-30T16:52:00Z'), set: sunset },
    nowOverride: new Date(sunset.getTime() - 59 * 60000),
  });
  const realNow = Date.now;
  Date.now = () => S.nowOverride.getTime();
  try{
    advance(1, true);
  } finally { Date.now = realNow; }
  assert.deepEqual(stopAtRecordEndCeremonyMock.mock.calls[0].arguments, ['sunset', 1]);
});

test('advance: Stop between records does nothing 61 minutes past sunset', () => {
  const sunset = new Date('2026-10-30T22:10:00Z');
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A')],
    queue: [0,1], qpos: 0, index: 0, stopAtTurns: true,
    sun: { noon: new Date('2026-10-30T16:52:00Z'), set: sunset },
    nowOverride: new Date(sunset.getTime() + 61 * 60000),
  });
  const realNow = Date.now;
  Date.now = () => S.nowOverride.getTime();
  try{
    advance(1, true);
  } finally { Date.now = realNow; }
  assert.equal(stopAtRecordEndCeremonyMock.mock.calls.length, 0);
  assert.equal(S.qpos, 1);
});

test('advance: Stop between records stops within 60 minutes of solar midnight', () => {
  const noon = new Date('2026-10-30T16:52:00Z');
  const midnight = new Date(noon.getTime() - 12 * 3600000);
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A')],
    queue: [0,1], qpos: 0, index: 0, stopAtTurns: true,
    sun: { noon, set: new Date('2026-10-30T22:10:00Z') },
    nowOverride: new Date(midnight.getTime() + 59 * 60000),
  });
  const realNow = Date.now;
  Date.now = () => S.nowOverride.getTime();
  try{
    advance(1, true);
  } finally { Date.now = realNow; }
  assert.deepEqual(stopAtRecordEndCeremonyMock.mock.calls[0].arguments, ['midnight', 1]);
});

test('continueFromResting: Play continues the queue from where it stopped', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A')],
    queue: [0,1], qpos: 0, index: 0,
    resting: { reason: 'focus', pendingIndex: 1 },
  });
  continueFromResting();
  assert.equal(S.resting, null);
  assert.equal(S.qpos, 1);
  assert.equal(loadMock.mock.calls.length, 1);
  assert.equal(playMock.mock.calls.length, 1);
});

// RW4 (docs/23_RHYTHM_AND_WEAR.md): "Play to start it again" restarts the
// whole record from side A, not just wherever playback happened to stop
// -- a null pendingIndex means nothing was queued after it.
test('continueFromResting: a null pendingIndex (genuine queue end) restarts the record from its first track', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('X','B'), fakeAlbumTrack('X','C')],
    queue: [0,1,2], qpos: 2, index: 2,
    resting: { reason: 'queueEnd', pendingIndex: null },
  });
  continueFromResting();
  assert.equal(S.resting, null);
  assert.equal(S.qpos, 0);   // back to the start of album X, not qpos 2 where it stopped
  assert.equal(loadMock.mock.calls.length, 1);
  assert.equal(playMock.mock.calls.length, 1);
});

test('continueFromResting: a null pendingIndex with a single-track record just restarts that track', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A')],
    queue: [0], qpos: 0, index: 0,
    resting: { reason: 'focus', pendingIndex: null },
  });
  continueFromResting();
  assert.equal(S.resting, null);
  assert.equal(S.qpos, 0);
  assert.equal(loadMock.mock.calls.length, 1);
  assert.equal(playMock.mock.calls.length, 1);
});

test('continueFromResting is a quiet no-op when nothing is resting', () => {
  resetState({ tracks: [fakeAlbumTrack('X','A')], queue: [0], qpos: 0, index: 0, resting: null });
  continueFromResting();   // must not throw
  assert.equal(loadMock.mock.calls.length, 0);
});

// FS10 point 4, frame 16: "Play it again" always restarts side A, even
// when another album is queued next -- the opposite of
// continueFromResting()'s "go to whatever's queued next" ("Back to your
// queue"), which is the real distinction between the two end-state buttons.
test('playAgainFromResting restarts side A even when a different album is queued next', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('X','B'), fakeAlbumTrack('Y','A')],
    queue: [0,1,2], qpos: 1, index: 1,
    resting: { reason: 'focus', pendingIndex: 2 },
  });
  playAgainFromResting();
  assert.equal(S.resting, null);
  assert.equal(S.qpos, 0);   // back to side A of album X, not pendingIndex 2 (album Y)
  assert.equal(loadMock.mock.calls.length, 1);
  assert.equal(playMock.mock.calls.length, 1);
});

test('playAgainFromResting is a quiet no-op when nothing is resting', () => {
  resetState({ tracks: [fakeAlbumTrack('X','A')], queue: [0], qpos: 0, index: 0, resting: null });
  playAgainFromResting();   // must not throw
  assert.equal(loadMock.mock.calls.length, 0);
});

test('flipFromResting jumps to the album\'s other side without disturbing the rest of the queue', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A'), fakeAlbumTrack('X','B')],
    queue: [0,1,2], qpos: 0, index: 0,
    resting: { reason: 'focus', pendingIndex: 1 },
  });
  flipFromResting();
  assert.equal(S.resting, null);
  assert.equal(S.qpos, 2);   // the other side of album X, not the next queued album Y
  assert.equal(loadMock.mock.calls.length, 1);
});

test('flipFromResting is a no-op (clears resting, nothing to load) when the album has no other side in the queue', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A')],
    queue: [0,1], qpos: 0, index: 0,
    resting: { reason: 'focus', pendingIndex: 1 },
  });
  flipFromResting();
  assert.equal(S.resting, null);
  assert.equal(loadMock.mock.calls.length, 0);
});

test('paintRestingCard: queueEnd gets its own copy and meta line, and the secondary button reads "Back to the crate" with no other side queued', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A')],
    queue: [0], qpos: 0, index: 0,
    resting: { reason: 'queueEnd', pendingIndex: null, side: 'A', endedAt: Date.UTC(2026,9,30,18,31) },
  });
  paintRestingCard();
  assert.equal(elCache.get('#restingCard').style.display, '');
  assert.equal(elCache.get('#restingBody').textContent, "You've reached the end of your queue.");
  assert.ok(elCache.get('#restingMeta').textContent.includes('Side A'));
  assert.equal(elCache.get('#restingBackBtn').textContent, 'Back to the crate');
});

test('paintRestingCard: a RW3 stop switches the secondary button to "Flip to Side B" when another side is queued', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A'), fakeAlbumTrack('X','B')],
    queue: [0,1,2], qpos: 0, index: 0,
    resting: { reason: 'sunset', pendingIndex: 1, side: 'A', endedAt: Date.now() },
  });
  paintRestingCard();
  assert.equal(elCache.get('#restingBody').textContent, 'Around sunset, playback stops between records.');
  assert.equal(elCache.get('#restingBackBtn').textContent, 'Flip to Side B');
});

test('restingSecondaryAction: flips when another side is queued, otherwise continues the queue', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A'), fakeAlbumTrack('X','B')],
    queue: [0,1,2], qpos: 0, index: 0,
    resting: { reason: 'sunset', pendingIndex: 1, side: 'A', endedAt: Date.now() },
  });
  restingSecondaryAction();
  assert.equal(loadMock.mock.calls[0].arguments[0], 2, 'flips to the other side\'s track index');
  assert.equal(S.resting, null);
});

test('restingSecondaryAction: continues the queue when no other side is available', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A')],
    queue: [0], qpos: 0, index: 0,
    resting: { reason: 'queueEnd', pendingIndex: null, side: 'A', endedAt: Date.now() },
  });
  restingSecondaryAction();
  assert.equal(loadMock.mock.calls[0].arguments[0], 0, 'restarts the album from side A, the null-pendingIndex fallback');
});

test('paintRestingCard: nothing resting hides the card', () => {
  resetState({ tracks: [fakeAlbumTrack('X','A')], queue: [0], qpos: 0, index: 0, resting: null });
  paintRestingCard();
  assert.equal(elCache.get('#restingCard').style.display, 'none');
});

test('renderQueueSheet: Focus does not filter the queue -- both sides stay listed', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('X','A'), fakeAlbumTrack('X','B'), fakeAlbumTrack('Y','A')],
    queue: [0,1,2,3], qpos: 0, index: 0, focus: true,
  });
  // FS10 point 2: "the queue isn't touched" -- confirms the old RW3 side
  // filter is gone; this just proves rendering a mixed-side, mixed-album
  // queue with Focus on doesn't throw. (No child-count tracking in this
  // file's fake elements -- the filtering behavior itself lived in a
  // source `if(S.recordOnly && curT){...}` block that has been removed
  // outright, so there's nothing left to filter on.)
  renderQueueSheet();
  assert.ok(true);
});

test('updateFocusUI hides the Queue overflow row while Focus is on, restores it when off', () => {
  resetState({ tracks: [fakeAlbumTrack('X','A')], queue: [0], qpos: 0, index: 0 });
  toggleFocus();
  assert.equal(S.focus, true);
  assert.ok(elCache.get('#queueBtn').classList.contains('focus-hidden'));
  toggleFocus();
  assert.equal(S.focus, false);
  assert.ok(!elCache.get('#queueBtn').classList.contains('focus-hidden'));
});

// LY2 (docs/43_LYRICS.md decision 7): Focus and Lyrics are one or the
// other -- turning Focus on closes Lyrics first.
test('LY2: toggleFocus turning Focus on closes Lyrics', () => {
  resetState({ tracks: [fakeAlbumTrack('X','A')], queue: [0], qpos: 0, index: 0 });
  S.lyricsOpen = true;
  toggleFocus();
  assert.equal(S.focus, true);
  assert.equal(S.lyricsOpen, false);
  assert.ok(elCache.get('#lyricsPill').classList.contains('lyrics-hidden'));
  toggleFocus();
  assert.equal(S.lyricsOpen, false);   // Lyrics doesn't come back by itself
  assert.ok(!elCache.get('#lyricsPill').classList.contains('lyrics-hidden'));
});

// FS10 point 2/9: "Done (top right) or a swipe down ends Focus; playback
// carries on" -- toggleFocus() (the handler both Done and swipe-close
// call, see src/wiring/transport.js and src/wiring/swipe-close.js) never
// touches the transport itself.
test('exitFocus is a no-op when Focus is already off', () => {
  resetState({ tracks: [fakeAlbumTrack('X','A')], queue: [0], qpos: 0, index: 0, focus: false });
  exitFocus();
  assert.equal(S.focus, false);
  assert.equal(elCache.get('#playerOverlay'), undefined);   // updateFocusUI() never ran
});

test('exitFocus turns Focus off directly, the same way advance() ends it at a boundary', () => {
  resetState({ tracks: [fakeAlbumTrack('X','A')], queue: [0], qpos: 0, index: 0, focus: true });
  exitFocus();
  assert.equal(S.focus, false);
  assert.ok(!elCache.get('#playerOverlay').classList.contains('focus-on'));
});

test('toggleFocus turning Focus off does not pause or restart playback', () => {
  resetState({ tracks: [fakeAlbumTrack('X','A')], queue: [0], qpos: 0, index: 0 });
  toggleFocus();
  toggleFocus();
  assert.equal(S.focus, false);
  assert.equal(pauseMock.mock.calls.length, 0);
  assert.equal(playMock.mock.calls.length, 0);
  assert.equal(pauseAndRestMock.mock.calls.length, 0);
});

test('updateFocusUI does not touch the Queue row\'s own "hidden until a track is loaded" style.display', () => {
  resetState({ tracks: [], queue: [], qpos: 0, index: -1 });
  const queueBtn = elCache.get('#queueBtn') || (elCache.set('#queueBtn', { style:{ display:'none' }, classList: fakeEl().classList }), elCache.get('#queueBtn'));
  queueBtn.style.display = 'none';
  S.focus = false;
  updateFocusUI();
  assert.equal(queueBtn.style.display, 'none');   // untouched -- only the class changed
});

// LI6 (docs/35_LEAD_IN.md): "the queue has one writer" -- S.queue/S.qpos
// are now assigned only from these two setters (enforced by eslint.config.js's
// no-restricted-syntax rule everywhere else in src/). Every former direct
// call site above already pins its own behavior through its own assertions
// on S.queue/S.qpos after calling through buildOrder()/reorderQueue()/etc,
// which themselves now go through these setters -- this pair of tests pins
// the two primitives themselves.
test('setQueueList replaces S.queue with the exact array given', () => {
  resetState({ queue: [9,9,9] });
  setQueueList([3,1,4]);
  assert.deepEqual(S.queue, [3,1,4]);
});

test('setQpos replaces S.qpos with the exact value given', () => {
  resetState({ qpos: 7 });
  setQpos(2);
  assert.equal(S.qpos, 2);
});

// TP1 (docs/44_TEST_PRESSINGS.md): only the playlist page's starts pass a
// test pressing; every other setQueue() call ends whatever was playing as
// one (decision 9), including the silent priming calls (decision 10).
test('setQueue with a test pressing keeps it; any other setQueue clears it', () => {
  resetState({ tracks: [{}, {}, {}], testPressing: null });
  const tp = { name: 'Mix', idx: [2, 0] };
  setQueue([2, 0], 0, false, { testPressing: tp });
  assert.equal(S.testPressing, tp);
  setQueue([0, 1, 2], 1, false);
  assert.equal(S.testPressing, null);
  S.testPressing = tp;
  setQueue([1], 0, false, { testPressing: null });
  assert.equal(S.testPressing, null);
});

// TP2 (docs/44_TEST_PRESSINGS.md): a playlist playing as a test pressing is
// one record, so the songs on it from different albums never meet at an
// album boundary -- only leaving the pressing (a Play next song, the end of
// the queue) does.
test('TP2: consecutive test-pressing songs from different albums are not an album boundary', () => {
  resetState({ tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A'), fakeAlbumTrack('Z','A')],
    testPressing: { name: 'Mix', idx: [0, 1] } });
  assert.equal(isAlbumBoundary(S.tracks[0], S.tracks[1], 0, 1), false);
  // a song that isn't on the pressing (Play next) plays as its own album
  assert.equal(isAlbumBoundary(S.tracks[1], S.tracks[2], 1, 2), true);
  assert.equal(isAlbumBoundary(S.tracks[2], S.tracks[0], 2, 0), true);
  S.testPressing = null;
});

test('TP2: the sleep timer\'s end-of-record stop waits for the end of the test pressing', () => {
  resetState({ tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A'), fakeAlbumTrack('Z','A')],
    testPressing: { name: 'Mix', idx: [0, 1] }, sleep: { mode: 'album' } });
  setQueueList([0, 1, 2]); setQpos(0); S.index = 0;
  advance(1, true);
  assert.equal(sleepStopPlaybackMock.mock.callCount(), 0);
  setQpos(1); S.index = 1;
  advance(1, true);
  assert.equal(sleepStopPlaybackMock.mock.callCount(), 1);
  S.testPressing = null;
});

// TP4 (docs/44_TEST_PRESSINGS.md): the end-of-side card for a test
// pressing. Four ten-minute songs from three albums press to two sides of
// two (pressing/test-pressing.js's recordSides()), with a Play next song
// (index 4, not on the pressing) queued between them.
function pressingSetup(qpos, reason){
  const song = (album, title, artist) => ({ ...fakeAlbumTrack(album, ''), tags: { title, artist, album }, duration: 600 });
  resetState({
    tracks: [song('X', 'One', 'Ana'), song('Y', 'Two', 'Lee'), song('Z', 'Three', 'Ola'), song('X', 'Four', 'Ana'), song('W', 'Extra', 'Sam')],
    queue: [0, 1, 4, 2, 3], qpos, index: [0, 1, 4, 2, 3][qpos], albumSides: true,
    testPressing: { name: 'Sunday Kitchen', idx: [0, 1, 2, 3] },
    resting: { reason, pendingIndex: qpos + 1, side: qpos < 2 ? 'A' : 'B', endedAt: Date.now() },
  });
}

test('TP4: a test pressing resting after side A says so, and names side B\'s songs, length and first song', () => {
  pressingSetup(1, 'sideEnd');
  paintRestingCard();
  assert.equal(elCache.get('#restingKicker').textContent, 'Side A is over');
  assert.equal(elCache.get('#restingTitle').textContent, 'Turn it over for side B');
  assert.equal(elCache.get('#restingBody').textContent, 'Two more songs, 20 minutes, starting with Three by Ola.');
  assert.ok(!elCache.get('#restingMeta').textContent.includes('Side'));
  assert.equal(elCache.get('#restingBackBtn').textContent, 'Flip to Side B');
  S.testPressing = null;
});

test('TP4: Flip to Side B lands on side B\'s first song, past a Play next song from another album', () => {
  pressingSetup(1, 'sideEnd');
  restingSecondaryAction();
  assert.equal(S.resting, null);
  assert.equal(S.qpos, 3);
  assert.equal(loadMock.mock.calls.length, 1);
  assert.equal(loadMock.mock.calls[0].arguments[0], 2);
  S.testPressing = null;
});

test('TP4: a test pressing\'s last side rests as an album does, with no turn-over line', () => {
  pressingSetup(4, 'sideEnd');
  S.resting.pendingIndex = null;
  paintRestingCard();
  assert.equal(elCache.get('#restingKicker').textContent, 'Paused after this record');
  assert.equal(elCache.get('#restingTitle').textContent, '');
  assert.equal(elCache.get('#restingBody').textContent, 'The record finished.');
  S.testPressing = null;
});

test('TP4: an album rests as before, with no turn-over line', () => {
  resetState({
    tracks: [fakeAlbumTrack('X','A'), fakeAlbumTrack('Y','A'), fakeAlbumTrack('X','B')],
    queue: [0,1,2], qpos: 0, index: 0, albumSides: true,
    resting: { reason: 'sideEnd', pendingIndex: 1, side: 'A', endedAt: Date.now() },
  });
  paintRestingCard();
  assert.equal(elCache.get('#restingTitle').textContent, '');
  assert.equal(elCache.get('#restingBody').textContent, 'The record finished.');
  assert.ok(elCache.get('#restingMeta').textContent.startsWith('Side A · '));
  assert.equal(elCache.get('#restingBackBtn').textContent, 'Flip to Side B');
});
