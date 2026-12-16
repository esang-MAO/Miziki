import { S, current } from '../state.js';
import { $ } from '../util/dom.js';
import { sleep } from '../util/async.js';
import { REDUCED } from '../util/motion.js';
import { isDesktopShell } from '../util/viewport.js';
import { trackTier } from '../record-art/tiers.js';
import { applyDiscVariant } from '../record-art/looks.js';
import { applyDeadWaxEtching } from '../record-art/etchings.js';
import { recordSides, recordKey, sameRecord } from '../pressing/test-pressing.js';
import { renderTracks } from '../library/view.js';
import { load, play, pause } from '../player/transport.js';
import { drawTime } from '../player/clock.js';
import { renderMarks } from '../player/marks-ui.js';
import { stopSleepState } from '../player/sleep-timer.js';
import { startRunout } from '../audio/runout.js';
import { releaseSeed, noiseFloorScale, surfaceNoiseActive, startRunoutNoise, playNeedleLift } from '../audio/surface-noise.js';
import { rotationHz, RPM_33, RPM_45 } from '../record-art/format.js';
import { updateGatefoldNowPlaying } from '../gatefold/view.js';
import { GROOVE, FLIP, sideTurn, isLastSideEnd } from './ceremony-timing.js';
import { renderMiniPlayer } from './mini-player.js';
import { renderPlayerSidePanel } from './player-side-panel.js';
import { forceCloseLayer } from './nav-stack.js';
import { shouldPutAway, putAwayInstant, runPutAwaySequence, startSpinDown, clearSpinDown } from './put-away.js';
import { sleeveArtFor, applySleeveWear } from './start-sequence.js';
// RW4 (docs/23_RHYTHM_AND_WEAR.md): real circular import, same shape as
// start-sequence.js/transport.js already have with this file -- queue.js
// imports endOfQueue/stopAtRecordEndCeremony from here, and this file
// calls back into queue.js's paintRestingCard() once a ceremony lands on
// the held sleeve.
import { paintRestingCard, setQueueList, setQpos } from '../player/queue.js';

/* ================= run-out groove, rest, side flip (docs/CEREMONY.md §2, §3) =================
   §2: the last record of the queue ends, the needle rides the run-out groove
   for a moment, the record goes back in its sleeve, and the player clears to
   an empty slipmat. §3: the last track of side A ends with side B still to
   come, so the record is lifted and turned over before side B plays, unless
   Auto-flip is off (docs/15_SURFACE_NOISE.md §4), in which case it waits in
   the run-out for a flip instead -- see runSideWait()/performPendingFlip()
   further down.
   S.runout is the in-flight state ({kind:'end'|'flip'|'wait', turning, n, to}),
   runtime only, never saved. Every await is followed by the same S.sleeveSeq
   token check the pull and put-away use, so a tap or a new pull cancels it. */

let groove = null;
// docs/15_SURFACE_NOISE.md §1: the Surface Noise hiss/tick layer that rides
// alongside the CEREMONY groove's own thump, started and stopped in
// lockstep with it — see startNoiseLayer()/stopNoiseLayer() below.
let noiseLayer = null;

function stopGroove(fadeMs){ if(groove){ groove.stop(fadeMs); groove = null; } }
function stopNoiseLayer(fadeMs){ if(noiseLayer){ noiseLayer.stop(fadeMs); noiseLayer = null; } }

// The side letter the current track is on, for seeding the run-out noise
// the same way player/transport.js seeds the lead-in — '' when sides are
// off (one seed per album rather than per side). TP2 (docs/44_TEST_PRESSINGS.md):
// the sides of the record it's on -- a test pressing's own, when it's on one.
function currentSideLetter(t){
  if(!S.albumSides || !t) return '';
  const splits = recordSides(t, S.index, S.albumSides);
  const found = splits && splits.find(s => s.idx.includes(S.index));
  return found ? found.label.replace('SIDE ', '') : '';
}

function startNoiseLayer(t, durSec){
  if(!surfaceNoiseActive()) return;
  const rpm45 = !!(S.recordFormat && S.recordFormat.speed === RPM_45);
  const scale = noiseFloorScale(S.surfaceNoise, trackTier(t), undefined, rpm45);
  if(scale <= 0) return;
  noiseLayer = startRunoutNoise(durSec, releaseSeed(recordKey(t, S.index), currentSideLetter(t)), scale,
    rotationHz((S.recordFormat && S.recordFormat.speed) || RPM_33, S.rate));
}

// Drops whatever run-out/flip is in flight without landing it anywhere.
// Safe to call any time, any number of times.
export function cancelRunout(){
  stopGroove(0);
  stopNoiseLayer(0);
  const wasWaiting = S.runout && S.runout.kind === 'wait';
  S.runout = null;
  const stage = $('#platterStage');
  if(stage) stage.classList.remove('runout', 'flipping');
  const letter = $('#sideLetter');
  if(letter) letter.textContent = '';
  // docs/15_SURFACE_NOISE.md §4: whatever ended the wait (a flip, a new
  // pull cancelling it from start-sequence.js) also clears its own status
  // line and buttons -- S.runout is already null above, so both read the
  // "nothing waiting" state.
  if(wasWaiting){ setFlipWaitStatus(false); updateWaitUI(); }
}

// The rest state: nothing loaded, the platter empty. Same clear-out order
// forgetLibrary()'s empty-library branch already uses (library/delete.js).
// Desktop keeps the player open on the empty slipmat; a phone slides it shut.
export function clearToRest(){
  setQueueList([]); S.baseQueue = []; setQpos(0); S.testPressing = null;
  S.index = -1; S.pendingShellInfo = null; S.shellAlbumId = null;
  S.outgoingArt = null; S.outgoingHasArt = false;
  S.outgoingArtist = null; S.outgoingAlbumTitle = null; S.outgoingJacket = null;
  if(typeof MizikiSocial !== 'undefined') MizikiSocial.stopSpinning();
  // RF21 (docs/12_REFINE.md, "a quieter broadcast"): "Don't share this
  // session" is session-only and turns itself off once the queue genuinely
  // ends (not a manual skip past the last track -- endOfQueue() only calls
  // clearToRest() for a real finish), so a listener never has to remember
  // it was on for a prior, unrelated session.
  S.privateSpin = false;
  $('#trackName').textContent = 'Nothing on the platter';
  $('#trackBy').textContent = ''; $('#trackSpec').textContent = 'Load a file to see its signal path';
  $('#nowSideKicker').textContent = '';
  $('#label').classList.remove('has-art'); $('#labelArt').removeAttribute('src');
  $('#labelTitle').textContent = '';
  applyDeadWaxEtching(null, '');
  applyDiscVariant(null);
  if(S.playerOpen && !isDesktopShell()) forceCloseLayer('player');
  $('#platterBox').classList.add('disc-hidden');
  $('#sleeve').style.display = 'none';
  S.platterEmpty = true;
  ['#playerShareIconBtn', '#queueBtn', '#playerQueueBtn', '#sleepTimerBtn', '#trackInfoBtn', '#playerFavBtn']
    .forEach(sel => { const b = $(sel); if(b) b.style.display = 'none'; });
  renderMarks(null);   // BM2: the bookmark rows and tags hide with the rows above
  stopSleepState();
  renderMiniPlayer();
  renderPlayerSidePanel();
  drawTime();
  renderTracks();
  updateGatefoldNowPlaying();
}

// RW4 (docs/23_RHYTHM_AND_WEAR.md): the record resting half out of its
// sleeve -- the exact midpoint of the existing put-away animation (the
// sleeve has arrived, the disc hasn't slid into it yet), held rather
// than completed. S.index/S.queue are left exactly as they are (unlike
// clearToRest()), so the just-finished track's own title/artist/art
// keep showing and current() keeps returning it -- that's also what
// keeps .rest-hint's Open Crate/Open Library suggestions from showing,
// with no extra guard needed, since that only ever triggers on !current().
//
// The flip/play-again/back-to-queue resting card itself is now a Focus-
// mode ceremony: 'focus'/'sunset'/'midnight' (Focus, RW3's Stop between
// records) still show it, with the player left open so the choice is
// right there. A genuine queue end ('queueEnd' -- never reached while
// Focus is on, since advance() takes the 'focus' branch first) has no
// choice to make: the record lands on its cover and the player closes
// behind it, same as a phone already does for the fully-empty platter.
function holdSleeve(t, reason, pendingIndex){
  const stage = $('#platterStage');
  stage.classList.remove('runout','flipping','putaway-slide','putaway-out','sleeve-arriving','sleeve-exiting','disc-emerging','returning','changing');
  clearSpinDown();
  sleeveArtFor(t);
  applySleeveWear($('#sleeve'), recordKey(t, S.index));
  $('#sleeve').style.display = 'flex';
  stage.classList.add('putaway-in');
  $('#platterBox').classList.remove('disc-hidden');
  S.platterEmpty = false;
  if(reason === 'queueEnd'){
    S.resting = null;
    paintRestingCard();
    renderMiniPlayer();
    renderPlayerSidePanel();
    if(S.playerOpen && !isDesktopShell()) forceCloseLayer('player');
    return;
  }
  S.resting = { reason, pendingIndex, side: currentSideLetter(t), endedAt: Date.now() };
  paintRestingCard();
  renderMiniPlayer();
  renderPlayerSidePanel();
}

// Shared by a real end-of-queue finish and RW3's This record only/Stop
// between records -- same run-out groove and put-away ceremony either
// way (one in, one out: no second ceremony for RW3's own stop), ending
// on the held sleeve (holdSleeve()) instead of completing the put-away
// into the empty slipmat. Pure, the setting off, the player closed, or
// the page hidden skip the animation but land on the exact same final
// state, same as today's early-exit already does.
// Shared tail of "lift the needle, spin down, slide into the sleeve, rest
// there" -- used both by a real run-out groove (runToHeldSleeve, which
// plays the groove itself first) and by GS5's run-out wait (the groove's
// already been playing for however long the wait lasted, so there's
// nothing left to replay before lifting).
async function landOnHeldSleeve(t, reason, pendingIndex, token, cancelled){
  stopGroove(GROOVE.spinDownMs);
  stopNoiseLayer(GROOVE.spinDownMs);
  playNeedleLift();
  startSpinDown(GROOVE.spinDownMs);
  const stage = $('#platterStage');
  if(stage) stage.classList.remove('runout');
  await sleep(GROOVE.spinDownMs);
  if(cancelled()) return;
  // holdAfterArrive: stop right where the sleeve has arrived and the disc
  // is still fully visible beside it -- never run the rest of the put-away
  // (the disc sliding in and disappearing, the sleeve itself then hiding).
  await runPutAwaySequence(t, {skipSpin:true, token, holdAfterArrive:true});
  if(cancelled()) return;
  S.runout = null;
  holdSleeve(t, reason, pendingIndex);
}

async function runToHeldSleeve(t, reason, pendingIndex){
  if(S.mode === 'pure' || !shouldPutAway(true) || !S.playerOpen || document.hidden){
    holdSleeve(t, reason, pendingIndex);
    return;
  }
  const stage = $('#platterStage');
  const token = ++S.sleeveSeq;
  const cancelled = () => {
    if(token === S.sleeveSeq && !S.playing) return false;
    if(S.runout && S.runout.kind === 'end') cancelRunout();
    return true;
  };
  S.runout = {kind:'end', turning:true, reason, pendingIndex};
  stage.classList.add('runout');
  groove = startRunout((GROOVE.ms + GROOVE.spinDownMs) / 1000);
  startNoiseLayer(t, (GROOVE.ms + GROOVE.spinDownMs) / 1000);
  await sleep(GROOVE.ms);
  if(cancelled()) return;
  S.runout.turning = false;
  await landOnHeldSleeve(t, reason, pendingIndex, token, cancelled);
}

// advance()'s end-of-queue branch, after it has already paused. A manual
// skip past the last track keeps the old behavior (nothing clears).
export async function endOfQueue(auto){
  if(!auto) return;
  const t = current();
  if(!t){ putAwayInstant(); clearToRest(); return; }   // nothing to hold -- genuinely nothing loaded
  await runToHeldSleeve(t, 'queueEnd', null);
}

// RW3: This record only / Stop between records at sunset and midnight --
// called by player/queue.js's advance() right after it pauses, same
// "already paused, just land somewhere" shape endOfQueue() has always had.
export async function stopAtRecordEndCeremony(reason, pendingIndex){
  const t = current();
  if(!t) return;
  await runToHeldSleeve(t, reason, pendingIndex);
}

// Pure: would moving from the current track to queue index n trigger the
// side-flip ceremony right now -- every one of maybeSideFlip()'s own
// conditions, with no side effect. AU4 (docs/16_AUDIO.md §2.4) calls this
// before pre-scheduling a gapless next source, so a side flip "still runs
// exactly as now" instead of being raced by a seamless hand-off.
export function sideFlipTurnAt(n){
  if(S.mode === 'pure' || !S.albumSides || !S.playerOpen || document.hidden || REDUCED) return null;
  if(!S.sleevePullEnabled || S.shuffle) return null;
  const cur = current(), next = S.tracks[S.queue[n]];
  // TP2: the same record -- one album, or one test pressing, whose own
  // side break is where it turns over (decision 8)
  if(!cur || !next || !sameRecord(cur, S.index, next, S.queue[n])) return null;
  return sideTurn(recordSides(cur, S.index, S.albumSides), S.index, S.queue[n]);
}

// GS5 (docs/30_GROOVES_AND_SHELF.md): with auto-flip off, true when
// advancing to queue index n would leave the current album's own last
// side -- the record itself is done, whatever n turns out to be (the
// next side of a different album, or just the next queued track). Mirrors
// sideFlipTurnAt()'s own guards, but (deliberately) never checks what's
// at n: unlike a mid-album flip, there's no "same album" requirement for
// the record itself to be finished.
function lastSideEndsAt(){
  if(S.mode === 'pure' || S.autoFlip || !S.albumSides || !S.playerOpen || document.hidden || REDUCED) return false;
  if(!S.sleevePullEnabled || S.shuffle) return false;
  const cur = current();
  if(!cur) return false;
  const splits = recordSides(cur, S.index, S.albumSides);
  return isLastSideEnd(splits, S.index);
}

// §3: true (and the flip/wait started) when an automatic advance moves
// from the last track of one side straight onto the first of the next, in
// Vinyl, with the player open and visible, or (GS5) off the very last
// side of the record. advance() then does nothing more.
export function maybeSideFlip(n){
  const turn = sideFlipTurnAt(n);
  if(turn){
    // docs/15_SURFACE_NOISE.md §4: On (the default) keeps the record
    // flipping itself, same as always; Off leaves it waiting in the
    // run-out instead.
    if(S.autoFlip) runSideFlip(n, turn); else runSideWait(n, turn);
    return true;
  }
  if(lastSideEndsAt()){ runSideWait(n, null); return true; }
  return false;
}

async function runSideFlip(n, turn){
  const stage = $('#platterStage'), letter = $('#sideLetter');
  pause();
  const token = ++S.sleeveSeq;
  const cancelled = () => {
    if(token === S.sleeveSeq) return false;
    if(S.runout && S.runout.kind === 'flip') cancelRunout();
    return true;
  };
  S.runout = {kind:'flip', turning:true, n, to:turn.to};
  stage.classList.add('runout');
  groove = startRunout(FLIP.grooveMs / 1000);
  startNoiseLayer(current(), FLIP.grooveMs / 1000);
  await sleep(FLIP.grooveMs);
  if(cancelled()) return;
  stopGroove(150);
  stopNoiseLayer(150);
  playNeedleLift();
  S.runout.turning = false;
  startSpinDown(FLIP.liftMs);
  stage.classList.remove('runout');
  if(letter) letter.textContent = turn.from;
  void stage.offsetWidth;
  stage.classList.add('flipping');
  await sleep(FLIP.liftMs);
  if(cancelled()) return;
  if(letter) letter.textContent = turn.to;   // edge-on: the other face comes round
  await sleep(FLIP.turnMs);
  if(cancelled()) return;
  stage.classList.remove('flipping');
  if(letter) letter.textContent = '';
  S.runout = null;
  setQpos(n);
  load(S.queue[n]);
  play();
}

// docs/15_SURFACE_NOISE.md §4 / GS5 (docs/30_GROOVES_AND_SHELF.md): the
// record stays on the platter, spinning in the run-out, until the user
// turns it over or puts it away, or a different record is pulled
// (start-sequence.js's own cancelRunout() call). S.runout.kind === 'wait'.
// No timeout -- GS5 dropped the old short/normal auto-lift settings, so
// this is the one shape the wait ever takes now. One bounded chunk of
// groove/noise at a time (WAIT_LOOP_SEC) rather than one unbounded buffer,
// since audio/runout.js's startRunout() allocates a single fixed-duration
// buffer and an indefinite wait has no duration at all -- the loop just
// re-arms itself forever.
const WAIT_LOOP_SEC = 20;

// Saved so the "Side A finished - Flip to continue" status can be put back
// once the wait ends, the same save-once/restore-once shape as any other
// transient status overlay in this codebase.
let savedTrackSpec = null;
function setFlipWaitStatus(on, fromLetter){
  const el = $('#trackSpec');
  if(!el) return;
  if(on){
    if(savedTrackSpec === null) savedTrackSpec = el.textContent;
    el.textContent = 'Side ' + fromLetter + ' finished · Flip to continue.';
  } else if(savedTrackSpec !== null){
    el.textContent = savedTrackSpec;
    savedTrackSpec = null;
  }
}

// Shows/hides the player's own "Turn to side B"/"Put away" buttons
// (miziki.html's #flipPrompt/#runoutPutAwayBtn, inside #nowActions).
// GS5: Turn to side B only makes sense when there's a next side to turn
// to (r.to set) -- the last side's own wait (r.to null) shows Put away
// alone, same as the spec's "on the last side, only Put away."
function updateWaitUI(){
  const r = S.runout;
  const waiting = !!(r && r.kind === 'wait');
  const flipBtn = $('#flipPrompt'), putAwayBtn = $('#runoutPutAwayBtn');
  if(flipBtn) flipBtn.style.display = (waiting && r.to) ? '' : 'none';
  if(putAwayBtn) putAwayBtn.style.display = waiting ? '' : 'none';
}

async function runSideWait(n, turn){
  const stage = $('#platterStage');
  pause();
  const t = current();
  const token = ++S.sleeveSeq;
  const cancelled = () => {
    if(token === S.sleeveSeq) return false;
    if(S.runout && S.runout.kind === 'wait') cancelRunout();
    return true;
  };
  const from = turn ? turn.from : currentSideLetter(t);
  S.runout = {kind:'wait', turning:true, n, from, to: turn ? turn.to : null};
  stage.classList.add('runout');
  // #sideLetter is a brief, giant overlay meant only for the ~700 ms flip
  // animation itself (runSideFlip, above) -- a wait can run indefinitely,
  // so it stays empty/hidden here (its own CSS, :empty{display:none}) and
  // the status line below is the one on-screen "waiting" indicator.
  setFlipWaitStatus(true, from);
  updateWaitUI();

  // GS5: no timeout -- the record waits in the run-out until Turn to side
  // B, Put away, or a new pull cancels it, re-arming this bounded chunk
  // of groove/noise forever in the meantime.
  for(;;){
    stopGroove(0);
    stopNoiseLayer(0);
    groove = startRunout(WAIT_LOOP_SEC);
    startNoiseLayer(t, WAIT_LOOP_SEC);
    await sleep(WAIT_LOOP_SEC * 1000);
    if(cancelled()) return;
  }
}

// GS5: "Put away" from the run-out wait -- the record's already been
// turning in the run-out for however long the wait lasted, so this skips
// straight to lift/spin-down/held-sleeve (landOnHeldSleeve) rather than
// replaying a fresh run-out groove the way a real end-of-queue/Stop-
// between-records finish does (runToHeldSleeve).
export async function putAwayFromWait(){
  const r = S.runout;
  if(!r || r.kind !== 'wait') return false;
  const t = current();
  const pendingIndex = r.n;
  const token = ++S.sleeveSeq;
  const cancelled = () => token !== S.sleeveSeq;
  S.runout = null;
  setFlipWaitStatus(false);
  updateWaitUI();
  if(!t){ putAwayInstant(); clearToRest(); return true; }
  await landOnHeldSleeve(t, 'sideEnd', pendingIndex, token, cancelled);
  return true;
}

// The flip itself, whether it comes from the player's own "Flip to Side B"
// button or a lock-screen/headphone/car Next or Play (player/controls.js's
// nextTrack(), player/transport.js's play()) -- all three routes end up
// here. No lift/turn animation of its own: the same snap-straight-to-side-B
// shape interruptRunout() used for the old always-on flip, since this is a
// discrete action, not a continuous ceremony, and two of its three callers
// (the lock screen, headphones) have no screen to animate on.
//
// Deliberately NOT reached from a generic tap anywhere on the open player
// (interruptRunout(), below) the way the old always-on flip animation was --
// see that function's own comment for why a "wait" has to stay off that path.
export function performPendingFlip(){
  const r = S.runout;
  if(!r || r.kind !== 'wait') return false;
  const n = r.n;
  cancelRunout();
  S.sleeveSeq++;
  $('#platterBox').classList.remove('disc-hidden');
  setQpos(n);
  load(S.queue[n]);
  play();
  return true;
}

// A tap on the player while the groove or a flip is running snaps to where
// it was heading: the empty slipmat, or side B playing. True if it did.
//
// docs/15_SURFACE_NOISE.md §4: a 'wait' is deliberately excluded. Unlike
// 'end'/'flip' -- a brief, ~2.5s/~700ms animation genuinely in flight, where
// "any tap on the player skips to where it was heading" is a reasonable
// shortcut -- a wait can last indefinitely, and this is reached from the
// player overlay's own generic pointerdown handler (wiring/transport.js),
// which fires on every tap anywhere in the overlay, including the player's
// own "Turn to side B"/"Put away" buttons themselves: pointerdown always
// precedes a button's own click, so without this guard, tapping either
// button (or the scrub bar, or anything else on the open player) would
// perform the flip right here, out from under the button's own handler,
// before that handler ever runs. A wait only ever ends through
// performPendingFlip() (the Turn to side B button, or a lock-screen/
// headphone Next or Play), putAwayFromWait() (the Put away button), or a
// new pull (runStartSequence()'s own unconditional cancelRunout() call)
// -- never a stray tap.
export function interruptRunout(){
  const r = S.runout;
  if(!r || r.kind === 'wait') return false;
  cancelRunout();
  S.sleeveSeq++;
  if(r.kind === 'end'){
    // RW4: an 'end' ceremony interrupted mid-flight was heading for the
    // held sleeve (r.reason/r.pendingIndex, stashed by runToHeldSleeve()),
    // same final state a tap landing after it finished would reach --
    // land there directly instead of the old empty-slipmat shortcut.
    const t = current();
    if(t && r.reason) holdSleeve(t, r.reason, r.pendingIndex);
    else { putAwayInstant(); clearToRest(); }
  } else {
    $('#platterBox').classList.remove('disc-hidden');
    setQpos(r.n);
    load(S.queue[r.n]);
    play();
  }
  return true;
}
