import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { DB } from '../../src/storage/idb.js';

// CR6 (docs/13_CRATE.md): library/sealed.js now imports REDUCED
// (util/motion.js) -- read once, at module load, from window.matchMedia --
// for its own reduced-motion break choreography. Stubbed here the same way
// shell.test.js/crate-model.test.js already do, since this file's real
// history/clear.js chain reaches sealed.js (via edit.js) before any mock
// of this module would apply.
globalThis.window = { matchMedia(){ return { matches: false, addEventListener(){} }; } };
// sessionTrackComplete() calls MizikiSocial.listeningChanged() on a real
// album-session completion -- a genuine global in production (set by the
// classic script src/miziki-social.js), stubbed here the same way
// forget-library.test.js already does for the same reason.
globalThis.MizikiSocial = { listeningChanged(){} };

// played.js imports from the real src/history/sessions.js (sessionTrackComplete,
// persistTrackPlayCounts, persistTrackMetalEligiblePlays); played.js and
// sessions.js's own applyDiscVariant/restoreThumbs/snapshotAlbumDisplay/etc.
// imports are real too (looks.js/thumbs.js/achievements.js, step 6b), and
// loading those for real reaches a further real chain: thumbs.js's
// cropSquareImage import reaches library/edit.js, which reaches
// library/sealed.js and library/credits.js — and credits.js's own real
// setQueue import reaches player/queue.js, which would in turn reach
// player/buffers.js's ensureContext (audio/engine.js) and, through that,
// sundown/location.js's circular queueSave import — same reasoning
// tags.test.js/credits.test.js/search.test.js give for mocking
// audio/engine.js, transport.js and sleep-timer.js directly rather than
// loading that whole chain. Each of edit.js/sealed.js/credits.js/queue.js
// still circularly imports a few names from main.js (rule 8). Since step
// 6e, played.js's and clear.js's persistTrackLastPlayed/renderProfile are
// real imports from src/profile/screens.js instead — mocked directly
// below, same "stop the chain at the door" reasoning, since the real
// screens.js would pull in profile/storefront.js, profile/settings.js and
// the social/ screens too.
// main.js has DOM-dependent top-level code that needs a browser, so it's
// mocked directly here with the union of everything the real chain asks
// of it.
// clear.js also calls $('#route-profile') (util/dom.js), which needs a real
// `document` global -- mocked to a no-op stub rather than pulling in a DOM.
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: { $(){ return null; }, el(){ return null; } },
});

const checkAlbumAchievementAndCollectionMock = mock.fn();
// checkAlbumAchievementAndCollection moved to history/achievements.js
// (step 6b) — mocked there now instead of on main.js, same spy so the
// "counts once, never twice" assertions below still work unchanged.
mock.module(new URL('../../src/history/achievements.js', import.meta.url).href, {
  namedExports: { checkAlbumAchievementAndCollection: checkAlbumAchievementAndCollectionMock },
});
// Since step 7d, renderTracks/exitSelectMode/songRow (reached via
// edit.js/credits.js, transitively through the chain the comment above
// describes) are all real imports from src/library/view.js instead of
// main.js — mocked directly here, same "stop the chain at the door"
// reasoning.
mock.module(new URL('../../src/library/view.js', import.meta.url).href, {
  namedExports: { renderTracks(){}, exitSelectMode(){}, songRow(){}, updateTrackRow(){ return false; } },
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
// at the door" reasoning as the rest of this file (crate/model.js's own
// real chain reaches storage/meta.js -> audio/mode.js -> audio/engine.js's
// routeSource, which this file doesn't otherwise mock).
mock.module(new URL('../../src/crate/tiers.js', import.meta.url).href, {
  namedExports: { deleteCrateArtTiers(){}, buildCrateTier(){} },
});
mock.module(new URL('../../src/crate/model.js', import.meta.url).href, {
  namedExports: { invalidateCrateModel(){} },
});
// Since step 7b, the five screen/ceremony functions above moved off
// main.js into real src/shell/ modules — mocked there directly instead,
// same "stop the chain at the door" reasoning as every other mock in this
// file (shell/mini-player.js's own real player/background.js import would
// otherwise reach player/controls.js/storage/meta.js/audio/mode.js).
mock.module(new URL('../../src/shell/mini-player.js', import.meta.url).href, {
  namedExports: { renderMiniPlayer(){} },
});
mock.module(new URL('../../src/shell/player-overlay.js', import.meta.url).href, {
  namedExports: { closePlayer(){}, openPlayerViaSheet(){}, wakeEveningGlance(){} },
});
mock.module(new URL('../../src/shell/routes.js', import.meta.url).href, {
  namedExports: { showRoute(){} },
});
mock.module(new URL('../../src/shell/start-sequence.js', import.meta.url).href, {
  namedExports: { runStartSequence(){} },
});
// CEREMONY PR 3: player/queue.js and shell/start-sequence.js import
// shell/runout.js, whose real chain reaches library/view.js — stop it here.
mock.module(new URL('../../src/shell/runout.js', import.meta.url).href, {
  namedExports: { endOfQueue(){}, maybeSideFlip(){ return false; }, cancelRunout(){}, interruptRunout(){ return false; }, clearToRest(){}, performPendingFlip(){ return false; }, stopAtRecordEndCeremony(){} },
});
mock.module(new URL('../../src/shell/put-away.js', import.meta.url).href, {
  namedExports: { shouldPutAway(){ return false; }, putAwayInstant(){}, runPutAwaySequence(){} },
});
mock.module(new URL('../../src/profile/screens.js', import.meta.url).href, {
  namedExports: { persistTrackLastPlayed: async () => {}, renderProfile(){} },
});
mock.module(new URL('../../src/audio/engine.js', import.meta.url).href, {
  namedExports: { ensureContext(){}, applyCharacter(){}, applyWobbleRate(){}, applyLoudnessNorm(){}, decodeAudioFile: async () => {} },
});
mock.module(new URL('../../src/player/transport.js', import.meta.url).href, {
  namedExports: { load(){}, pause(){}, pauseAndRest(){}, play(){}, seek(){}, sideLetterFor(){ return ''; }, cancelPendingGapless(){} },
});
mock.module(new URL('../../src/player/sleep-timer.js', import.meta.url).href, {
  namedExports: { sleepStopPlayback(){} },
});
mock.module(new URL('../../src/player/clock.js', import.meta.url).href, {
  namedExports: { drawTime(){}, updateFocusStatusLine(){} },
});
// Since step 06 (B3), sessions.js's touchBackupField and played.js's/
// clear.js's scheduleBackupSync imports are real (storage/meta.js and
// sync/backup.js respectively) — mocked directly here, same "stop the
// chain at the door" reasoning as the rest of this file, since the real
// sync/backup.js would pull in library/view.js's whole wide chain and
// the real storage/meta.js would pull in audio/mode.js's routeSource.
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, {
  namedExports: { queueSave(){}, touchBackupField(){} },
});
mock.module(new URL('../../src/sync/backup.js', import.meta.url).href, {
  // queueCoverUpload: step 07 (B4)'s own addition to library/edit.js's
  // real import of this module, reached the same way scheduleBackupSync
  // already was (via the real cropSquareImage -> library/edit.js chain).
  namedExports: { scheduleBackupSync(){}, reconcileImportedTrack(){}, queueCoverUpload(){} },
});
// DA5 (docs/DAY_ARC.md): played.js's own incrementTrackPlay() calls
// realDayPosition() (sundown/solar.js) to tally S.phasePlayCounts/
// S.albumPhaseCounts -- mocked here to a settable `fakePhase`, not
// loaded for real, so these tests can pin down exactly which phase a
// play counts into rather than depending on whatever the real clock
// (or S.previewMin, which realDayPosition() itself never reads) happens
// to say when the suite runs.
let fakePhase = 'midday';
mock.module(new URL('../../src/sundown/solar.js', import.meta.url).href, {
  // PRESSINGS_110 PR3: record-art/tiers.js's Nychthemeron pattern now
  // imports nowClock from this same module too, reached transitively
  // through this file's own import chain -- stubbed here even though
  // nothing in this test ever exercises Nychthemeron rendering.
  namedExports: { realDayPosition(){ return { phase: fakePhase }; }, nowClock(){ return new Date(); } },
});

const { addPlayedRange, playedCoverage, checkTrackCompletion, incrementTrackPlay } = await import('../../src/history/played.js');
const { clearListeningHistory } = await import('../../src/history/clear.js');
const { S } = await import('../../src/state.js');
// RF22 (docs/12_REFINE.md): played.js's own real sundown/rhythm.js import
// (a pure, zero-import leaf -- no mocking needed) is where dayKeyFor lives.
const { dayKeyFor, seasonKeyFor } = await import('../../src/sundown/rhythm.js');
const { trackIdentityKey } = await import('../../src/record-art/tiers.js');
const {
  ZOETROPE_DAYS_TO_EARN, RARE_SESSIONS_TO_EARN, catchUpUnlocks,
  checkTurntableSeasonProgress, markTurntableScratchDay,
  CLEAR_HIRES_ALBUMS_TO_EARN, BROADCAST_NIGHT_ALBUMS_TO_EARN,
  CONSOLE_MONTHS_TO_EARN, RADIOGRAM_PHASES_TO_EARN, DECK_SCRATCH_DAYS_TO_EARN,
} = await import('../../src/history/sessions.js');

const { albumExpectedOrder } = await import('../../src/history/sessions.js');
const { albumKey } = await import('../../src/library/album-key.js');

function resetState(overrides){
  Object.assign(S, {
    tracks: [], index: -1, curPlayed: [], curTrackDone: false, sessionActive: null,
    sessions: {}, sessionCounts: {}, metalEligibleSessions: {}, rareUnlocked: {},
    // PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8)
    zoetropeUnlocked: {}, zoetropeDayProgress: {},
    albumLastPlayed: {}, albumFirstPlayed: {}, albumDisplay: {}, albumLookPref: {},
    achievements: {}, collection: {}, showWear: true,
    trackPlayCounts: {}, trackMetalEligiblePlays: {}, trackLastPlayed: {}, trackDisplay: {},
    // DA5 (docs/DAY_ARC.md); phasePlayCountsByDay added RF22 (docs/12_REFINE.md)
    phasePlayCounts: {}, phasePlayCountsByDay: {}, albumPhaseCounts: {}, previewMin: 0,
    // GS2 (docs/30_GROOVES_AND_SHELF.md)
    playedThrough: {}, albumSides: false, albumSort: {}, albumOrder: {},
    // ST4 (docs/32_SHELF_AND_TURNTABLES.md)
    turntablesFound: {}, turntableProgress: {}, firstEverPlayedAt: null,
  }, overrides);
  checkAlbumAchievementAndCollectionMock.mock.resetCalls();
  fakePhase = 'midday';
}

function fakeTrack(overrides){
  return Object.assign({
    id: 't1', duration: 100,
    tags: { title: 'T', artist: 'A', album: 'Al', albumArtist: 'A', track: 1, disc: 0 },
    details: {},
  }, overrides);
}

// -- addPlayedRange / playedCoverage ----------------------------------------

test('addPlayedRange: contiguous playback merges into one interval', () => {
  resetState();
  addPlayedRange(0, 10);
  addPlayedRange(10, 20);
  addPlayedRange(20, 30);
  assert.equal(S.curPlayed.length, 1);
  assert.equal(playedCoverage(), 30);
});

test('addPlayedRange: a scrub-skip leaves a real gap, not counted', () => {
  resetState();
  addPlayedRange(0, 10);
  addPlayedRange(50, 60); // scrubbed far ahead -- a real gap
  assert.equal(S.curPlayed.length, 2);
  assert.equal(playedCoverage(), 20); // 10 + 10, the gap itself isn't counted
});

test('addPlayedRange: overlapping replays are not double-counted', () => {
  resetState();
  addPlayedRange(0, 10);
  addPlayedRange(5, 15);  // overlaps the first by 5s
  addPlayedRange(3, 8);   // fully inside the merged range already
  assert.equal(playedCoverage(), 15); // union is [0,15], not 10+10+5
});

test('addPlayedRange: ranges within the 0.05s joining tolerance merge; just outside it do not', () => {
  resetState();
  addPlayedRange(0, 10);
  addPlayedRange(10.05, 15); // exactly at the tolerance -- joins
  assert.equal(S.curPlayed.length, 1);
  assert.equal(playedCoverage(), 15);

  resetState();
  addPlayedRange(0, 10);
  addPlayedRange(10.06, 15); // just past the tolerance -- a real gap
  assert.equal(S.curPlayed.length, 2);
  assert.ok(playedCoverage() < 15);
});

test('addPlayedRange: a backwards or empty range is a no-op', () => {
  resetState();
  addPlayedRange(10, 10);
  addPlayedRange(10, 5);
  assert.equal(S.curPlayed.length, 0);
});

// -- checkTrackCompletion ----------------------------------------------------

test('checkTrackCompletion: counts once at >=95% coverage', () => {
  resetState();
  const t = fakeTrack({ duration: 100 });
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.equal(S.curTrackDone, true);
  assert.equal(S.trackPlayCounts['a|al|t'] !== undefined, true);
  assert.equal(checkAlbumAchievementAndCollectionMock.mock.calls.length, 1);
});

test('checkTrackCompletion: never counts twice for the same play-through', () => {
  resetState();
  const t = fakeTrack({ duration: 100 });
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  const countAfterFirst = S.trackPlayCounts['a|al|t'];
  addPlayedRange(95, 100); // keeps playing past the 95% mark
  checkTrackCompletion(t); // S.curTrackDone is already true -- no-op
  assert.equal(S.trackPlayCounts['a|al|t'], countAfterFirst);
  assert.equal(checkAlbumAchievementAndCollectionMock.mock.calls.length, 1);
});

test('checkTrackCompletion: never counts below 95% coverage, even if playback reached the end', () => {
  resetState();
  const t = fakeTrack({ duration: 100 });
  addPlayedRange(80, 100); // reached the end, but only 20% actually played (scrubbed past the rest)
  checkTrackCompletion(t);
  assert.equal(S.curTrackDone, false);
  assert.equal(S.trackPlayCounts['a|al|t'], undefined);
  assert.equal(checkAlbumAchievementAndCollectionMock.mock.calls.length, 0);
});

test('checkTrackCompletion: a track with no duration never completes', () => {
  resetState();
  const t = fakeTrack({ duration: 0 });
  addPlayedRange(0, 50);
  checkTrackCompletion(t);
  assert.equal(S.curTrackDone, false);
});

// -- PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8): zoetrope day-progress -----
// sessionTrackComplete() only runs the zoetrope/rare checks once
// S.sessionActive === albumKey(t) and a matching S.sessions[albumId] record
// says this is the record's last expected track -- hand-built here rather
// than driven through sessionOnLoad()/albumExpectedOrder(), the same
// one-track-album shortcut rareUnlocked's own (untested-directly) sibling
// would need too, since this file doesn't otherwise touch S.tracks at all.
function completeAlbumSession(t, albumId){
  S.sessionActive = albumId;
  S.sessions[albumId] = { albumId, tracksCompleted: [], expectedOrder: [t.id], startedAt: Date.now(), lastActivityAt: Date.now() };
}

// -- RW7 (docs/23_RHYTHM_AND_WEAR.md): albumFirstPlayed, written once -----

test('sessionTrackComplete: a qualifying session sets albumFirstPlayed once', () => {
  resetState();
  const t = fakeTrack();
  mock.timers.enable({ apis: ['Date'] });
  try {
    completeAlbumSession(t, 'al');
    addPlayedRange(0, 95);
    checkTrackCompletion(t);
    const firstTime = S.albumFirstPlayed.al;
    assert.equal(typeof firstTime, 'number');

    mock.timers.tick(24 * 3600 * 1000);
    S.curTrackDone = false; S.curPlayed = [];
    completeAlbumSession(t, 'al');
    addPlayedRange(0, 95);
    checkTrackCompletion(t);
    assert.equal(S.albumFirstPlayed.al, firstTime);
  } finally {
    mock.timers.reset();
  }
});

test('zoetrope day-progress: a full in-order session records today once, not once per play', () => {
  resetState();
  const t = fakeTrack();
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.deepEqual(S.zoetropeDayProgress.al, [dayKeyFor(Date.now())]);
  assert.equal(S.zoetropeUnlocked.al, undefined);

  // a second full session the same day must not add a second entry for
  // the same calendar day
  S.curTrackDone = false; S.curPlayed = [];
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.deepEqual(S.zoetropeDayProgress.al, [dayKeyFor(Date.now())]);
  assert.equal(S.zoetropeUnlocked.al, undefined);
});

test('zoetrope unlock: ZOETROPE_DAYS_TO_EARN distinct calendar days, not that many sessions', () => {
  resetState();
  const t = fakeTrack();
  mock.timers.enable({ apis: ['Date'] });
  try {
    for(let day = 1; day <= ZOETROPE_DAYS_TO_EARN; day++){
      if(day > 1) mock.timers.tick(24 * 3600 * 1000);
      S.curTrackDone = false; S.curPlayed = [];
      completeAlbumSession(t, 'al');
      addPlayedRange(0, 95);
      checkTrackCompletion(t);
      assert.equal(S.zoetropeDayProgress.al.length, day);
      // only the final day should flip the unlock
      assert.equal(S.zoetropeUnlocked.al, day === ZOETROPE_DAYS_TO_EARN ? true : undefined);
    }
  } finally {
    mock.timers.reset();
  }
});

test('zoetrope unlock: an album that already earned it is left alone by a later session (no further day-progress writes)', () => {
  resetState({ zoetropeUnlocked: { al: true }, zoetropeDayProgress: { al: ['2020-01-01', '2020-01-02', '2020-01-03'] } });
  const t = fakeTrack();
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.deepEqual(S.zoetropeDayProgress.al, ['2020-01-01', '2020-01-02', '2020-01-03']);
  assert.equal(S.zoetropeUnlocked.al, true);
});

test('zoetrope unlock: a different album\'s day-progress is tracked independently', () => {
  resetState();
  const t1 = fakeTrack({ id: 't1', tags: { title: 'T1', artist: 'A', album: 'Al', albumArtist: 'A', track: 1, disc: 0 } });
  const t2 = fakeTrack({ id: 't2', tags: { title: 'T2', artist: 'B', album: 'Other', albumArtist: 'B', track: 1, disc: 0 } });
  completeAlbumSession(t1, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t1);
  assert.deepEqual(Object.keys(S.zoetropeDayProgress), ['al']);

  S.curTrackDone = false; S.curPlayed = [];
  completeAlbumSession(t2, 'other');
  addPlayedRange(0, 95);
  checkTrackCompletion(t2);
  assert.deepEqual(Object.keys(S.zoetropeDayProgress).sort(), ['al', 'other']);
  assert.equal(S.zoetropeDayProgress.al.length, 1);
  assert.equal(S.zoetropeDayProgress.other.length, 1);
});

// -- PX1 (docs/48_PRESSINGS_REDESIGN.md): unlocks a third easier ----------

test('PX1: the rare and zoetrope numbers are 35 play-throughs and 7 days', () => {
  assert.equal(RARE_SESSIONS_TO_EARN, 35);
  assert.equal(ZOETROPE_DAYS_TO_EARN, 7);
});

test('PX1 rare unlock: the 34th play-through earns nothing, the 35th earns the rare', () => {
  resetState({ sessionCounts: { al: RARE_SESSIONS_TO_EARN - 2 } });
  const t = fakeTrack();
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.equal(S.sessionCounts.al, RARE_SESSIONS_TO_EARN - 1);
  assert.equal(S.rareUnlocked.al, undefined);

  S.curTrackDone = false; S.curPlayed = [];
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.equal(S.sessionCounts.al, RARE_SESSIONS_TO_EARN);
  assert.equal(S.rareUnlocked.al, true);
});

test('PX1 catch-up: an album already past each new bar unlocks at launch, one below it does not', () => {
  resetState({
    sessionCounts: { past: 40, at: RARE_SESSIONS_TO_EARN, below: RARE_SESSIONS_TO_EARN - 1 },
    zoetropeDayProgress: {
      zPast: ['2020-01-01', '2020-01-02', '2020-01-03', '2020-01-04', '2020-01-05', '2020-01-06', '2020-01-07', '2020-01-08'],
      zAt: ['2020-01-01', '2020-01-02', '2020-01-03', '2020-01-04', '2020-01-05', '2020-01-06', '2020-01-07'],
      zBelow: ['2020-01-01', '2020-01-02', '2020-01-03', '2020-01-04', '2020-01-05', '2020-01-06'],
    },
  });
  const out = catchUpUnlocks();
  assert.deepEqual(out.rare.sort(), ['at', 'past']);
  assert.deepEqual(out.zoetrope.sort(), ['zAt', 'zPast']);
  assert.deepEqual(S.rareUnlocked, { past: true, at: true });
  assert.deepEqual(S.zoetropeUnlocked, { zPast: true, zAt: true });
  assert.equal(S.zoetropeDayProgress.zBelow.length, 6, 'progress itself is never touched');
});

test('PX1 catch-up: already-earned albums are left as they are, and a second run changes nothing', () => {
  resetState({
    sessionCounts: { al: 50 }, rareUnlocked: { al: true },
    zoetropeUnlocked: { al: true }, zoetropeDayProgress: { al: ['2020-01-01', '2020-01-02', '2020-01-03', '2020-01-04', '2020-01-05', '2020-01-06', '2020-01-07'] },
  });
  assert.deepEqual(catchUpUnlocks(), { rare: [], zoetrope: [] });
  assert.deepEqual(catchUpUnlocks(), { rare: [], zoetrope: [] });
  assert.deepEqual(S.rareUnlocked, { al: true });
  assert.deepEqual(S.zoetropeUnlocked, { al: true });
});

test('PX1 catch-up: no zoetrope while the Settings switch is off, but the rare still catches up', () => {
  resetState({
    sessionCounts: { al: RARE_SESSIONS_TO_EARN },
    zoetropeDayProgress: { al: ['2020-01-01', '2020-01-02', '2020-01-03', '2020-01-04', '2020-01-05', '2020-01-06', '2020-01-07'] },
    zoetropesEnabled: false,
  });
  try {
    const out = catchUpUnlocks();
    assert.deepEqual(out, { rare: ['al'], zoetrope: [] });
    assert.equal(S.zoetropeUnlocked.al, undefined);
    // the next launch with the switch back on catches up instead
    S.zoetropesEnabled = true;
    assert.deepEqual(catchUpUnlocks().zoetrope, ['al']);
    assert.equal(S.zoetropeUnlocked.al, true);
  } finally {
    S.zoetropesEnabled = true;
  }
});

// -- ST4 (docs/32_SHELF_AND_TURNTABLES.md): turntable found-by-listening ----
// rules reached through a real whole-record session (Clear/Broadcast/
// Lathe) or through checkTurntableSeasonProgress()/markTurntableScratchDay()
// directly (Console/Radiogram/Slate/Deck), the same split those functions'
// own call sites use in production (played.js for the season-progress
// trio, player/scrub.js for Deck).

test('Clear: unlocks once CLEAR_HIRES_ALBUMS_TO_EARN distinct hi-res albums are played through whole', () => {
  resetState();
  for(let i = 1; i <= CLEAR_HIRES_ALBUMS_TO_EARN; i++){
    const albumId = 'al' + i;
    const t = fakeTrack({ id: 't' + i, meta: { lossless: true, bits: 24, rate: 48000 },
      tags: { title: 'T', artist: 'A', album: albumId, albumArtist: 'A', track: 1, disc: 0 } });
    S.curTrackDone = false; S.curPlayed = [];
    completeAlbumSession(t, albumId);
    addPlayedRange(0, 95);
    checkTrackCompletion(t);
    assert.equal(S.turntableProgress.clear.length, i);
    if(i < CLEAR_HIRES_ALBUMS_TO_EARN) assert.equal(S.turntablesFound.clear, undefined);
  }
  assert.ok(S.turntablesFound.clear);
});

test('Clear: a CD-quality track never counts toward the hi-res progress', () => {
  resetState();
  const t = fakeTrack({ meta: { lossless: true, bits: 16, rate: 44100 } });
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.equal(S.turntableProgress.clear, undefined);
});

test('Broadcast: unlocks once BROADCAST_NIGHT_ALBUMS_TO_EARN distinct albums are played through whole in the night phase', () => {
  resetState();
  fakePhase = 'night';
  for(let i = 1; i <= BROADCAST_NIGHT_ALBUMS_TO_EARN; i++){
    const albumId = 'al' + i;
    const t = fakeTrack({ id: 't' + i, tags: { title: 'T', artist: 'A', album: albumId, albumArtist: 'A', track: 1, disc: 0 } });
    S.curTrackDone = false; S.curPlayed = [];
    completeAlbumSession(t, albumId);
    addPlayedRange(0, 95);
    checkTrackCompletion(t);
  }
  assert.ok(S.turntablesFound.broadcast);
});

test('Broadcast: a whole record finished outside the night phase never counts', () => {
  resetState();
  fakePhase = 'midday';
  const t = fakeTrack();
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.equal(S.turntableProgress.broadcast, undefined);
});

test('Lathe: unlocks the moment a whole record completes with any rare pressing already unlocked', () => {
  resetState({ rareUnlocked: { somealbum: true } });
  const t = fakeTrack();
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.ok(S.turntablesFound.lathe);
});

test('Lathe: never unlocks from a whole record alone, with no rare pressing', () => {
  resetState();
  const t = fakeTrack();
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.equal(S.turntablesFound.lathe, undefined);
});

test('Console: unlocks once plays land in CONSOLE_MONTHS_TO_EARN distinct months of one season', () => {
  resetState();
  // Pinned to a fixed start well inside spring (months 2-4) so three
  // ~32-day ticks land in three distinct months without crossing into
  // the next season -- using the real "now" would make this test's
  // outcome depend on which day of the year it happens to run.
  mock.timers.enable({ apis: ['Date'], now: new Date(2030, 2, 1).getTime() });
  try {
    for(let m = 1; m <= CONSOLE_MONTHS_TO_EARN; m++){
      if(m > 1) mock.timers.tick(32 * 24 * 3600 * 1000);
      checkTurntableSeasonProgress('midday');
    }
    assert.ok(S.turntablesFound.console);
  } finally {
    mock.timers.reset();
  }
});

test('Radiogram: unlocks once every one of RADIOGRAM_PHASES_TO_EARN phases is hit within one season', () => {
  resetState();
  const phases = ['night', 'dawn', 'morning', 'midday', 'afternoon', 'golden', 'twilight'];
  assert.equal(phases.length, RADIOGRAM_PHASES_TO_EARN);
  phases.forEach(phase => checkTurntableSeasonProgress(phase));
  assert.ok(S.turntablesFound.radiogram);
});

test('Radiogram: repeating the same phase never advances progress', () => {
  resetState();
  checkTurntableSeasonProgress('night');
  checkTurntableSeasonProgress('night');
  checkTurntableSeasonProgress('night');
  assert.equal(S.turntableProgress['radiogram:' + Object.keys(S.turntableProgress).find(k => k.startsWith('radiogram:')).slice(10)].length, 1);
});

test('Slate: needs all four season names AND 365 days since firstEverPlayedAt', () => {
  // Pinned to a fixed start (mid-winter) for the same reason Console's
  // test is pinned above -- each tick below is sized to land in the
  // next meteorological season without depending on the real "now".
  const start = new Date(2030, 0, 15).getTime();
  resetState({ firstEverPlayedAt: start });
  mock.timers.enable({ apis: ['Date'], now: start });
  try {
    checkTurntableSeasonProgress('midday'); // winter -- 1st name
    mock.timers.tick(95 * 24 * 3600 * 1000);
    checkTurntableSeasonProgress('midday'); // spring -- 2nd
    mock.timers.tick(95 * 24 * 3600 * 1000);
    checkTurntableSeasonProgress('midday'); // summer -- 3rd
    mock.timers.tick(95 * 24 * 3600 * 1000);
    checkTurntableSeasonProgress('midday'); // autumn -- 4th name, but only ~285 days elapsed
    assert.equal(S.turntablesFound.slate, undefined);
    mock.timers.tick(100 * 24 * 3600 * 1000); // now ~385 days since firstEverPlayedAt
    checkTurntableSeasonProgress('midday'); // all 4 names already in, elapsed now clears 365
    assert.ok(S.turntablesFound.slate);
  } finally {
    mock.timers.reset();
  }
});

test('Deck: unlocks once scratching happens on DECK_SCRATCH_DAYS_TO_EARN distinct calendar days', () => {
  resetState();
  mock.timers.enable({ apis: ['Date'] });
  try {
    for(let day = 1; day <= DECK_SCRATCH_DAYS_TO_EARN; day++){
      if(day > 1) mock.timers.tick(24 * 3600 * 1000);
      markTurntableScratchDay();
      markTurntableScratchDay(); // a second scratch the same day must not double-count
      assert.equal(S.turntableProgress.scratch.length, day);
    }
    assert.ok(S.turntablesFound.deck);
  } finally {
    mock.timers.reset();
  }
});

// -- GS2 (docs/30_GROOVES_AND_SHELF.md): the played-through log --------------

test('sessionTrackComplete: one playedThrough entry per completed side, whole only at the end', () => {
  resetState({ albumSides: true });
  const t1 = fakeTrack({ id:'t1', duration:100, tags:{title:'T1', artist:'A', album:'Al', albumArtist:'A', track:1, disc:0} });
  const t2 = fakeTrack({ id:'t2', duration:100, tags:{title:'T2', artist:'A', album:'Al', albumArtist:'A', track:2, disc:0} });
  S.tracks = [t1, t2];
  S.sessionActive = 'al';
  S.sessions.al = { albumId:'al', tracksCompleted: [], expectedOrder: ['t1','t2'], startedAt: Date.now(), lastActivityAt: Date.now() };
  fakePhase = 'golden';

  addPlayedRange(0, 95);
  checkTrackCompletion(t1);
  let ids = Object.keys(S.playedThrough);
  assert.equal(ids.length, 1);
  assert.equal(S.playedThrough[ids[0]].side, 'A');
  assert.equal(S.playedThrough[ids[0]].whole, false);
  assert.equal(S.playedThrough[ids[0]].albumId, 'al');
  assert.equal(S.playedThrough[ids[0]].phase, 'golden');

  S.curTrackDone = false; S.curPlayed = [];
  addPlayedRange(0, 95);
  checkTrackCompletion(t2);
  ids = Object.keys(S.playedThrough);
  assert.equal(ids.length, 2);
  const secondId = ids.find(id => S.playedThrough[id].side === 'B');
  assert.ok(secondId);
  assert.equal(S.playedThrough[secondId].whole, true);
});

test('a deluxe album counts once its own songs are played: the extras are another record', () => {
  resetState();
  const song = (n, title, album) => fakeTrack({ id: 'd' + n, duration: 100, tags: { title, artist: 'A', album, albumArtist: 'A', track: n, disc: 0 } });
  const album = 'Al (Deluxe Edition)';
  S.tracks = [song(1, 'One', album), song(2, 'Two', album), song(3, 'Three', album), song(4, 'Four', album),
    song(5, 'One (Live)', album), song(6, 'Two (Demo)', album)];
  const albumId = albumKey(S.tracks[0]);
  assert.deepEqual(albumExpectedOrder(albumId), ['d1', 'd2', 'd3', 'd4']);
});

test('sessionTrackComplete: a one-sided release (splitSides null) logs only once, at whole completion', () => {
  resetState();
  const t = fakeTrack({ id:'t1', duration:100 });
  S.tracks = [t];
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  const ids = Object.keys(S.playedThrough);
  assert.equal(ids.length, 1);
  assert.equal(S.playedThrough[ids[0]].side, '');
  assert.equal(S.playedThrough[ids[0]].whole, true);
});

test('sessionTrackComplete: Sides off means no per-side entries, only the one at whole completion', () => {
  resetState({ albumSides: false });
  const t1 = fakeTrack({ id:'t1', duration:100, tags:{title:'T1', artist:'A', album:'Al', albumArtist:'A', track:1, disc:0} });
  const t2 = fakeTrack({ id:'t2', duration:100, tags:{title:'T2', artist:'A', album:'Al', albumArtist:'A', track:2, disc:0} });
  S.tracks = [t1, t2];
  S.sessionActive = 'al';
  S.sessions.al = { albumId:'al', tracksCompleted: [], expectedOrder: ['t1','t2'], startedAt: Date.now(), lastActivityAt: Date.now() };

  addPlayedRange(0, 95);
  checkTrackCompletion(t1);
  assert.equal(Object.keys(S.playedThrough).length, 0);

  S.curTrackDone = false; S.curPlayed = [];
  addPlayedRange(0, 95);
  checkTrackCompletion(t2);
  const ids = Object.keys(S.playedThrough);
  assert.equal(ids.length, 1);
  assert.equal(S.playedThrough[ids[0]].whole, true);
});

test('checkTrackCompletion: a pressing discovered on this very play patches the playedThrough entry\'s `found`', () => {
  resetState();
  const t = fakeTrack({ id:'t1', duration:100 });
  S.tracks = [t];
  completeAlbumSession(t, 'al');
  checkAlbumAchievementAndCollectionMock.mock.mockImplementationOnce(() => {
    S.collection.al = { albumId:'al', variant:'red-swirl' };
  });
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  const ids = Object.keys(S.playedThrough);
  assert.equal(ids.length, 1);
  assert.equal(S.playedThrough[ids[0]].found, 'red-swirl');
});

test('checkTrackCompletion: an already-owned pressing leaves `found` unset on the new entry', () => {
  resetState({ collection: { al: { albumId:'al', variant:'red-swirl' } } });
  const t = fakeTrack({ id:'t1', duration:100 });
  S.tracks = [t];
  completeAlbumSession(t, 'al');
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  const ids = Object.keys(S.playedThrough);
  assert.equal(ids.length, 1);
  assert.equal(S.playedThrough[ids[0]].found, undefined);
});

test('clearListeningHistory: full scope wipes playedThrough', async () => {
  await openFresh();
  resetState({
    tracks: [fakeTrack({ id:'t1' })],
    playedThrough: { x: { id:'x', albumId:'al', side:'A', whole:false, phase:'night', at:Date.now() } },
  });
  await clearListeningHistory(false);
  assert.deepEqual(S.playedThrough, {});
  DB.db.close();
});

test('clearListeningHistory: orphaned-only scope prunes playedThrough by its own albumId field', async () => {
  await openFresh();
  resetState({
    tracks: [fakeTrack({ id:'t1', tags:{title:'T', artist:'A', album:'Al', albumArtist:'A', track:1, disc:0} })],
    playedThrough: {
      keep: { id:'keep', albumId:'al', side:'A', whole:false, phase:'night', at:Date.now() },
      drop: { id:'drop', albumId:'goneAlbum', side:'B', whole:true, phase:'dawn', at:Date.now() },
    },
  });
  await clearListeningHistory(true);
  assert.ok('keep' in S.playedThrough);
  assert.ok(!('drop' in S.playedThrough));
  DB.db.close();
});

// -- DA5 (docs/DAY_ARC.md): phase-of-play counting ----------------------------

test('incrementTrackPlay: tallies the current real-clock phase into both phasePlayCounts and albumPhaseCounts', () => {
  resetState();
  fakePhase = 'golden';
  const t = fakeTrack();
  incrementTrackPlay(t);
  assert.deepEqual(S.phasePlayCounts, { golden: 1 });
  assert.deepEqual(S.albumPhaseCounts, { al: { golden: 1 } });   // albumKey(t) === normKey('Al') === 'al'
  incrementTrackPlay(t);
  assert.deepEqual(S.phasePlayCounts, { golden: 2 });
  assert.deepEqual(S.albumPhaseCounts, { al: { golden: 2 } });
});

test('incrementTrackPlay: SV1, a play also counts for the song in its season', () => {
  resetState({ seasonSummaries: {} });
  const t = fakeTrack();
  incrementTrackPlay(t);
  incrementTrackPlay(t);
  assert.deepEqual(S.seasonSummaries[seasonKeyFor(Date.now())].tracks, { [trackIdentityKey(t)]: 2 });
});

test('clearListeningHistory: SV1, orphaned-only drops the songs that left the library from every season, a full clear drops all', async () => {
  await openFresh();
  const t = fakeTrack({ id:'t1' }), key = trackIdentityKey(t);
  const seasons = () => ({ '2026-winter': { phases: {}, albums: {}, tracks: { [key]: 2, 'gone|gone|gone': 5 } }, '2026-autumn': { phases: { night: 1 }, albums: {} } });
  resetState({ tracks: [t], seasonSummaries: seasons() });
  await clearListeningHistory(true);
  assert.deepEqual(S.seasonSummaries, { '2026-winter': { phases: {}, albums: {}, tracks: { [key]: 2 } }, '2026-autumn': { phases: { night: 1 }, albums: {} } });
  await clearListeningHistory(false);
  assert.deepEqual(S.seasonSummaries, {});
  DB.db.close();
});

test('incrementTrackPlay: a second play in a different phase adds its own bucket rather than replacing the first', () => {
  resetState();
  fakePhase = 'night';
  const t = fakeTrack();
  incrementTrackPlay(t);
  fakePhase = 'morning';
  incrementTrackPlay(t);
  assert.deepEqual(S.phasePlayCounts, { night: 1, morning: 1 });
  assert.deepEqual(S.albumPhaseCounts, { al: { night: 1, morning: 1 } });
});

test('checkTrackCompletion: the counted phase comes from realDayPosition(), never S.previewMin -- dragging Preview the day can never create or change this stat', () => {
  resetState();
  fakePhase = 'twilight';   // what the mocked realDayPosition() itself reports
  S.previewMin = 600;       // "Preview the day" dragged ten hours ahead -- irrelevant here, since
                            // realDayPosition() (unlike currentDayPosition()) never reads this at all
  const t = fakeTrack({ duration: 100 });
  addPlayedRange(0, 95);
  checkTrackCompletion(t);
  assert.deepEqual(S.phasePlayCounts, { twilight: 1 });
});

test('incrementTrackPlay: RF22 — also tallies the same phase into phasePlayCountsByDay, bucketed by today\'s local calendar day', () => {
  resetState();
  fakePhase = 'golden';
  const t = fakeTrack();
  incrementTrackPlay(t);
  const today = dayKeyFor(Date.now());
  assert.deepEqual(Object.keys(S.phasePlayCountsByDay), [today]);
  assert.deepEqual(S.phasePlayCountsByDay[today], { golden: 1 });
  incrementTrackPlay(t);
  assert.deepEqual(S.phasePlayCountsByDay[today], { golden: 2 });
  // same lifetime counters as before, untouched by the new day-bucketed one
  assert.deepEqual(S.phasePlayCounts, { golden: 2 });
});

test('a second track in a different album gets its own albumPhaseCounts entry, phasePlayCounts stays one shared tally', () => {
  resetState();
  fakePhase = 'dawn';
  incrementTrackPlay(fakeTrack({ id:'t1', tags:{title:'T1', artist:'A', album:'Al1', albumArtist:'A', track:1, disc:0} }));
  incrementTrackPlay(fakeTrack({ id:'t2', tags:{title:'T2', artist:'A', album:'Al2', albumArtist:'A', track:1, disc:0} }));
  assert.deepEqual(S.phasePlayCounts, { dawn: 2 });
  assert.deepEqual(S.albumPhaseCounts, { al1: { dawn: 1 }, al2: { dawn: 1 } });
});

test('clearListeningHistory: full scope resets phasePlayCounts/albumPhaseCounts/phasePlayCountsByDay too', async () => {
  await openFresh();
  const today = dayKeyFor(Date.now());
  resetState({
    tracks: [fakeTrack({ id:'t1' })],
    phasePlayCounts: { night: 7 }, albumPhaseCounts: { al: { night: 7 } },
    phasePlayCountsByDay: { [today]: { night: 7 } },
  });
  await clearListeningHistory(false);
  assert.deepEqual(S.phasePlayCounts, {});
  assert.deepEqual(S.albumPhaseCounts, {});
  assert.deepEqual(S.phasePlayCountsByDay, {});
  DB.db.close();
});

test('clearListeningHistory: orphaned-only scope prunes albumPhaseCounts by identity, but leaves phasePlayCounts/phasePlayCountsByDay alone (neither has a per-identity shape to prune by)', async () => {
  await openFresh();
  const today = dayKeyFor(Date.now());
  resetState({
    tracks: [fakeTrack({ id:'t1', tags:{title:'T', artist:'A', album:'Al', albumArtist:'A', track:1, disc:0} })],
    // albumKey() is normKey(album) alone -- "al" for the still-present track, "goneAlbum" for one that's gone
    phasePlayCounts: { night: 5, golden: 2 },   // never touched by the orphaned-only scope -- see the doc comment in state.js
    phasePlayCountsByDay: { [today]: { night: 5, golden: 2 } },   // same reasoning, RF22's own addition
    albumPhaseCounts: { al: { night: 5 }, goneAlbum: { golden: 2 } },
  });
  await clearListeningHistory(true);
  assert.deepEqual(S.phasePlayCounts, { night: 5, golden: 2 });
  assert.deepEqual(S.phasePlayCountsByDay, { [today]: { night: 5, golden: 2 } });
  assert.ok('al' in S.albumPhaseCounts);
  assert.ok(!('goneAlbum' in S.albumPhaseCounts));
  DB.db.close();
});

// Forget library (F3) never touches history/* at all -- src/library/delete.js's
// forgetLibrary() only clears the tracks store, crate-art tiers and
// thumbnails, confirmed by that module's own test (tests/unit/forget-
// library.test.js) asserting every history counter -- phasePlayCounts/
// albumPhaseCounts included, since forgetLibrary() never imports anything
// from src/history/ at all -- persists its *current* value unchanged
// across a Forget. Nothing to add here that that file doesn't already
// cover by construction.

// -- clearListeningHistory ----------------------------------------------------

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

test('clearListeningHistory: full scope wipes session/play counters and leaves the library, edits and playlists alone', async () => {
  await openFresh();
  resetState({
    tracks: [fakeTrack({ id:'t1' })],
    sessionCounts: { al1: 3 }, metalEligibleSessions: { al1: 2 }, rareUnlocked: { al1: true },
    zoetropeUnlocked: { al1: true }, zoetropeDayProgress: { al1: ['2020-01-01', '2020-01-02', '2020-01-03'] },
    albumLastPlayed: { al1: Date.now() }, albumFirstPlayed: { al1: Date.now() },
    albumDisplay: { al1: {name:'x'} }, albumLookPref: { al1: 'rare' },
    achievements: { al1: { albumId:'al1', tier:2 } }, collection: { al1: { albumId:'al1' } },
    sessions: { al1: { albumId:'al1' } },
    trackPlayCounts: { tk1: 5 }, trackMetalEligiblePlays: { tk1: 3 }, trackLastPlayed: { tk1: Date.now() },
    trackDisplay: { tk1: {name:'y'} },
  });
  // library/edits/playlists/settings are not S.* fields this function touches at all --
  // confirm it leaves the library (S.tracks) and an arbitrary "setting" untouched
  S.libraryLayout = 'crate'; S.favorites = ['t1'];

  await clearListeningHistory(false);

  assert.deepEqual(S.sessionCounts, {});
  assert.deepEqual(S.metalEligibleSessions, {});
  assert.deepEqual(S.rareUnlocked, {});
  assert.deepEqual(S.zoetropeUnlocked, {});
  assert.deepEqual(S.zoetropeDayProgress, {});
  assert.deepEqual(S.albumLastPlayed, {});
  assert.deepEqual(S.albumFirstPlayed, {});
  assert.deepEqual(S.albumDisplay, {});
  assert.deepEqual(S.albumLookPref, {});
  assert.deepEqual(S.achievements, {});
  assert.deepEqual(S.collection, {});
  assert.deepEqual(S.sessions, {});
  assert.equal(S.sessionActive, null);
  assert.deepEqual(S.trackPlayCounts, {});
  assert.deepEqual(S.trackMetalEligiblePlays, {});
  assert.deepEqual(S.trackLastPlayed, {});
  assert.deepEqual(S.trackDisplay, {});

  // untouched by this function
  assert.equal(S.tracks.length, 1);
  assert.equal(S.libraryLayout, 'crate');
  assert.deepEqual(S.favorites, ['t1']);

  DB.db.close();
});

test('clearListeningHistory: orphaned-only scope drops only identities no longer in the library', async () => {
  await openFresh();
  resetState({
    tracks: [fakeTrack({ id:'t1', tags:{title:'T', artist:'A', album:'Al', albumArtist:'A', track:1, disc:0} })],
    // albumKey() is normKey(album) alone ("al" for this track); trackIdentityKey()
    // is normKey(artist)|albumKey|normKey(title) ("a|al|t" for this track)
    sessionCounts: { al: 3, goneAlbum: 7 },
    albumLastPlayed: { al: 1, goneAlbum: 1 },
    albumFirstPlayed: { al: 1, goneAlbum: 1 },
    achievements: {}, collection: {}, sessions: {},
    trackPlayCounts: { 'a|al|t': 2, 'gone|key|x': 9 },
    // PRESSINGS_110 PR7: zoetropeUnlocked/zoetropeDayProgress are keyed by
    // album id, the same identity shape as sessionCounts/albumLastPlayed
    // right above -- pruned the same way.
    zoetropeUnlocked: { al: true, goneAlbum: true },
    zoetropeDayProgress: { al: ['2020-01-01'], goneAlbum: ['2020-01-01'] },
  });

  await clearListeningHistory(true);

  // the still-in-library album/track identity survives
  assert.ok('al' in S.sessionCounts);
  assert.ok('al' in S.albumFirstPlayed);
  assert.ok('a|al|t' in S.trackPlayCounts);
  assert.ok('al' in S.zoetropeUnlocked);
  assert.ok('al' in S.zoetropeDayProgress);
  // the orphaned ones (no longer in S.tracks) are dropped
  assert.ok(!('goneAlbum' in S.sessionCounts));
  assert.ok(!('goneAlbum' in S.albumFirstPlayed));
  assert.ok(!('gone|key|x' in S.trackPlayCounts));
  assert.ok(!('goneAlbum' in S.zoetropeUnlocked));
  assert.ok(!('goneAlbum' in S.zoetropeDayProgress));

  DB.db.close();
});
