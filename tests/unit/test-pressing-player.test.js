// TP2 (docs/44_TEST_PRESSINGS.md): load() on a song of a playlist playing
// as a test pressing puts one record on the platter -- a 12-inch at 33 1/3
// whatever the songs' albums are (decision 4), the white label with the
// playlist's name and side and never a cover (decision 5), the kicker's
// "Test pressing · Side A · 2 of 7", and one dead-wax/seed key for every
// song on it (decision 14). A song outside the pressing (Play next) plays
// on its own album's record, and the pressing comes back after it.
// Same heavy-mock shape as platter-size.test.js, but with the real
// pressing/test-pressing.js and shell/ceremony-timing.js, since those
// answers are what's under test.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const elCache = new Map();
function fakeEl(){
  const classes = new Set();
  return {
    textContent: '', style: { setProperty(){} }, src: '',
    classList: {
      add(...cs){ cs.forEach(c => classes.add(c)); },
      remove(...cs){ cs.forEach(c => classes.delete(c)); },
      contains(c){ return classes.has(c); },
      toggle(c, on){ if(on === undefined) on = !classes.has(c); if(on) classes.add(c); else classes.delete(c); return on; },
    },
    setAttribute(){}, removeAttribute(attr){ if(attr === 'src') this.src = ''; }, getAttribute(){ return null; },
    querySelectorAll(){ return []; },
  };
}
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: { $(sel){ if(!elCache.has(sel)) elCache.set(sel, fakeEl()); return elCache.get(sel); } },
});
// the albums are read off the fake tracks below (an album's tracks are the
// indices sharing its tag, in index order)
let libTracks = [];
mock.module(new URL('../../src/record-art/tiers.js', import.meta.url).href, {
  namedExports: { albumKey(t){ return 'album:' + t.tags.album; }, trackTier(){ return 'standard'; } },
});
mock.module(new URL('../../src/library/model.js', import.meta.url).href, {
  namedExports: { albumTracks(album){ return libTracks.map((t, k) => t.tags.album === album ? k : -1).filter(k => k >= 0); } },
});
mock.module(new URL('../../src/audio/engine.js', import.meta.url).href, {
  namedExports: { routeSource(){}, applyLoudnessNorm(){}, applyWobbleRate(){}, applyCharacter(){} },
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
mock.module(new URL('../../src/player/buffers.js', import.meta.url).href, {
  namedExports: { ensureBuffer: async () => true },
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
const applyDiscVariantMock = mock.fn();
mock.module(new URL('../../src/record-art/looks.js', import.meta.url).href, {
  namedExports: { applyDiscVariant: applyDiscVariantMock },
});
mock.module(new URL('../../src/library/sealed.js', import.meta.url).href, {
  namedExports: { breakSeal(){} },
});
mock.module(new URL('../../src/player/background.js', import.meta.url).href, {
  namedExports: { bgPrime(){}, bgRouteActive(){ return false; }, bgIdleNow(){}, bgPosition(){} },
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
const etchingMock = mock.fn();
mock.module(new URL('../../src/record-art/etchings.js', import.meta.url).href, {
  namedExports: { applyDeadWaxEtching: etchingMock },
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
// transport.js reaches the social client as a global, not an import.
globalThis.MizikiSocial = { nowSpinning(){}, nowSpinningPaused(){}, stopSpinning(){} };

// BM2: the bookmark rows and tags in the full player draw on the real
// DOM -- stopped at the door here, the same as the modules above.
mock.module(new URL('../../src/player/marks-ui.js', import.meta.url).href, {
  namedExports: { renderMarks(){}, renderMarkRows(){} },
});
const { load, sideKickerText } = await import('../../src/player/transport.js');
const { S } = await import('../../src/state.js');

// Two albums of 45s-length songs (a 7-inch on their own), interleaved on
// the playlist: pressed order [0,2,1,3,4], five 4-minute songs, which the
// time split cuts as Side A 0, 2 and Side B 1, 3, 4. Index 5 is on no
// pressing (Play next).
function fakeTrack(id, album, art){
  return { id, tags: { title: 'song ' + id, artist: 'a', album }, meta: {}, buffer: {}, duration: 240, art: art || null };
}

function resetState(){
  elCache.clear();
  applyDiscVariantMock.mock.resetCalls(); etchingMock.mock.resetCalls();
  libTracks = [fakeTrack('t0','Night','cover.jpg'), fakeTrack('t1','Night','cover.jpg'),
    fakeTrack('t2','Day','cover2.jpg'), fakeTrack('t3','Day'), fakeTrack('t4','Night'), fakeTrack('t5','Solo')];
  Object.assign(S, {
    tracks: libTracks, index: 0, queue: [0,2,5,1,3,4], qpos: 0, repeat: 'off', shuffle: false,
    playing: false, pos: 0, source: null, anchor: null, gen: 0, rate: 1,
    mode: 'pure', recordFormat: { size:'7"', speed: 45 }, pendingSideStart: false,
    surfaceNoise: 'off', privateSpin: false, resumePending: false, pausedBySystem: false,
    char: {}, platterEmpty: false, albumSides: true, surfaceNoiseUnderMusic: false,
    albumFormat: {}, testPressing: { name: 'Late Drive', idx: [0,2,1,3,4] },
  });
}

test('TP2: load() on a test pressing plays a 12-inch at 33 1/3 with the white label', () => {
  resetState();
  load(2);
  assert.equal(S.recordFormat.size, '12"');
  assert.ok(Math.abs(S.recordFormat.speed - 33.333) < 0.01);
  assert.equal(elCache.get('#labelTitle').textContent, 'Late Drive');
  assert.equal(elCache.get('#labelSide').textContent, 'Side A');
  // the song's own cover never goes on the white label
  assert.equal(elCache.get('#labelArt').src, '');
  assert.equal(elCache.get('#label').classList.contains('has-art'), false);
  assert.equal(elCache.get('#nowSideKicker').textContent, 'Test pressing · Side A · 2 of 2');
  assert.match(elCache.get('#trackSpec').textContent, /test pressing/);
  assert.deepEqual(S.sideTrackIdx, [0, 2]);
});

test('TP2: every song on the test pressing shares one dead-wax key, across albums', () => {
  resetState();
  load(0);
  load(3);
  const keys = etchingMock.mock.calls.map(c => c.arguments[3]);
  assert.deepEqual(keys, ['test:Late Drive', 'test:Late Drive']);
  assert.equal(elCache.get('#labelSide').textContent, 'Side B');
  assert.equal(elCache.get('#nowSideKicker').textContent, 'Test pressing · Side B · 2 of 3');
});

test('TP2: a Play next song plays on its own album, and the test pressing comes back after it', () => {
  resetState();
  load(5);
  assert.equal(elCache.get('#labelTitle').textContent, 'Solo');
  assert.equal(elCache.get('#labelSide').textContent, '');
  assert.doesNotMatch(elCache.get('#nowSideKicker').textContent, /Test pressing/);
  assert.equal(etchingMock.mock.calls[0].arguments[3], 'album:Solo');
  load(1);
  assert.equal(elCache.get('#labelTitle').textContent, 'Late Drive');
  assert.equal(S.recordFormat.size, '12"');
  assert.equal(etchingMock.mock.calls[1].arguments[3], 'test:Late Drive');
});

test('TP2: with no test pressing, load() plays the song on its own album as before', () => {
  resetState();
  S.testPressing = null;
  load(0);
  assert.equal(elCache.get('#labelTitle').textContent, 'Night');
  assert.equal(elCache.get('#labelArt').src, 'cover.jpg');
  assert.equal(elCache.get('#labelSide').textContent, '');
  assert.doesNotMatch(elCache.get('#trackSpec').textContent, /test pressing/);
  assert.equal(etchingMock.mock.calls[0].arguments[3], 'album:Night');
});

test('TP2: sideKickerText names a test pressing and counts its side; an album keeps "Side A"', () => {
  assert.equal(sideKickerText(false, 'SIDE A · ', 1, 3), 'Side A');
  assert.equal(sideKickerText(false, '', -1, 0), '');
  assert.equal(sideKickerText(true, 'SIDE B · ', 0, 4), 'Test pressing · Side B · 1 of 4');
  // Sides off: the count runs over the whole record
  assert.equal(sideKickerText(true, '', 4, 7), 'Test pressing · 5 of 7');
});
