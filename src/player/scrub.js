import { S, current } from '../state.js';
import { $ } from '../util/dom.js';
import { clamp } from '../util/math.js';
import { drawTime } from './clock.js';
import { pause, play, seek, load } from './transport.js';
import { setQpos } from './queue.js';
import { queueSave } from '../storage/meta.js';
import { setDeadWaxMagnified } from '../record-art/etchings.js';
import { isShrinkWrapTarget, runStartSequence } from '../shell/start-sequence.js';
import { isRimRadiusPct, radiusPctFromPoint, dropNeedleTarget, rimThresholdPct } from '../record-art/grooves.js';
import { hapticTick } from '../ui/haptic.js';
import { markTurntableScratchDay } from '../history/sessions.js';
import { ensureBuffer } from './buffers.js';

// F2: real scratch audio in spin-to-scrub, Vinyl only. Lives in S.char
// alongside the sliders (not its own top-level S field) since it's saved
// the same way, as part of the same prefs.char object. Lives in this
// module since it already owns Scratch (the gesture-handling code above
// reads S.char.scratch directly).
export function toggleScratch(){
  S.char.scratch = !S.char.scratch;
  const b = $('#scratchBtn');
  b.setAttribute('aria-checked', String(S.char.scratch));
  queueSave();
}

/* ================= spin-to-scrub =================
   Full player only. Rotating the disc clockwise fast-forwards, counter-clockwise
   rewinds. Two ratios, chosen by whether Scratch is on (Character menu) and
   whether Vinyl mode is active:
   - Scratch on, in Vinyl: the real turntable ratio, so spinning the disc
     doubles as true scratching (F2) — see the worklet section below.
   - Scratch off, or Pure mode: an invented fast ratio, since the real
     ~1.8s/rotation would need ~130 rotations to cross a four-minute track.
   Radius sensitivity is not simulated in either case — measuring angle from
   the spindle via atan2 already gives fine control near the rim and coarse
   control near the center for free, because a given finger travel covers
   fewer degrees the farther out it is. */
export const SCRUB_SEC_PER_ROTATION = 30;
// 33⅓ rpm -> one rotation every 60/33.333 ≈ 1.8s, the actual speed audio
// moves under the needle on a real record.
export const SCRATCH_SEC_PER_ROTATION = 1.8;
const SCRUB_CLAIM_THRESHOLD_DEG = 8;
let scrubGesture = null;

/* ================= GS4: drop the needle =================
   A touch starting on the outer rim (isRimRadiusPct(), record-art/
   grooves.js) holds the record instead of claiming the normal rotation-
   based scrub above -- the two gestures are mutually exclusive from the
   very first pointerdown (whichever region the touch starts in), unlike
   spin-to-scrub's own claimed/unclaimed distinction, which only tells
   rotation apart from an ordinary tap/drag. Lives in its own gesture
   object (needleGesture) rather than reusing scrubGesture's shape, since
   it tracks a radius + snapped track index, not an angle. */
let needleGesture = null;

// GS4 point 2: "a Caveat tag ... follows the needle" -- side-relative
// numbering, the same "Nth on this side, not Nth on the album" shape
// player/clock.js's own renderSideMap() already uses for the side map's
// current-track label, so the two readouts never disagree.
function needleDropTagText(bandIdx){
  const idx = S.sideTrackIdx && S.sideTrackIdx[bandIdx];
  const t = idx != null ? S.tracks[idx] : null;
  if(!t) return '';
  return (bandIdx + 1) + ' · ' + (t.tags ? t.tags.title : t.name);
}

function endNeedleDrop(){
  const disc = $('#disc'); if(disc) disc.classList.remove('disc-drop-active');
  const tag = $('#needleDropTag'); if(tag) tag.classList.remove('on');
  const ring = $('#needleRing'); if(ring) ring.classList.remove('on');
  S.needleDrop = false;
}

// SURFACE_NOISE §5: long-press the disc to bring up a loupe over the
// dead-wax etching. A plain timer, not part of scrubGesture's own state --
// cleared the moment a touch is claimed as a real scrub/scratch (so holding
// still then rotating never also magnifies) and on release either way.
const DEAD_WAX_LONG_PRESS_MS = 500;
let longPressTimer = null;
function clearLongPressTimer(){
  if(longPressTimer){ clearTimeout(longPressTimer); longPressTimer = null; }
}

/* ---- F2: the scratch worklet ----
   A decoded track is tens of MB, and GitHub Pages can't send the headers
   SharedArrayBuffer needs, so only a window of audio around the current
   position is ever copied to the worklet — see loadScratchWindow(). Safari
   can't reliably play an AudioBufferSourceNode backward (negative
   playbackRate), which is why this is a worklet rather than another source
   node: see src/audio/scratch-processor.js for the actual playback math. */
const SCRATCH_WINDOW_SEC = 10;          // +/- this many seconds around the position
const SCRATCH_REFETCH_MARGIN_SEC = 2;   // reload the window once this close to its edge
const SCRATCH_RAMP_SEC = 0.008;         // gain ramp at gesture start/end, avoids clicks
const SCRATCH_WORKLET_URL = new URL('../audio/scratch-processor.js', import.meta.url);

let scratchSupported = true;      // false forever once a load/create attempt fails
let moduleLoadedCtx = null;       // the AudioContext the worklet module is registered in
let scratchNode = null, scratchGain = null, scratchGraphCtx = null;
let scratchWindowStart = 0, scratchWindowEnd = 0;
// SN3 (Dec 19, 2026): the pending free after a release, so a grab that comes
// back within it keeps the node instead of having it torn down mid-scratch
let scratchFreeTimer = null;

// PL6 item 3: a single reusable set of per-channel scratch arrays, sized
// once to the window's own max possible length, instead of a fresh
// `.slice()` allocation (tens of MB/s of garbage on a long scratch
// session, right at the moment the user starts touching the disc) on
// every gesture start and every refetch. Only one scratch can ever be
// active at a time (every other piece of this module's own state above
// is singular too), so one cached slot -- replaced wholesale the moment
// a different track, or a differently-shaped buffer for the same track
// (an LRU eviction and re-decode, buffers.js), is scratched -- is enough;
// nothing here can grow unbounded across a session.
let scratchCacheTrack = null, scratchCacheBuffer = null, scratchCacheChannels = null, scratchCacheCapacity = 0;

function scratchWindowScratchChannels(t, numberOfChannels, capacitySamples){
  if(scratchCacheTrack !== t || scratchCacheBuffer !== t.buffer
    || !scratchCacheChannels || scratchCacheChannels.length !== numberOfChannels
    || scratchCacheCapacity !== capacitySamples){
    scratchCacheTrack = t;
    scratchCacheBuffer = t.buffer;
    scratchCacheCapacity = capacitySamples;
    scratchCacheChannels = [];
    for(let c = 0; c < numberOfChannels; c++) scratchCacheChannels.push(new Float32Array(capacitySamples));
  }
  return scratchCacheChannels;
}

async function ensureScratchModule(ctx){
  if(!scratchSupported) return false;
  if(moduleLoadedCtx === ctx) return true;
  if(!ctx.audioWorklet){ scratchSupported = false; return false; }
  try{
    await ctx.audioWorklet.addModule(SCRATCH_WORKLET_URL);
    moduleLoadedCtx = ctx;
    return true;
  }catch(err){
    console.warn('Scratch unavailable (worklet failed to load); falling back to silent scrub.', err);
    scratchSupported = false;
    return false;
  }
}

function freeScratchNode(){
  if(scratchNode){ try{ scratchNode.port.postMessage({type:'stop'}); scratchNode.disconnect(); }catch(_err){} } // already disconnected/context closed -- expected, not logged
  if(scratchGain){ try{ scratchGain.disconnect(); }catch(_err){} } // already disconnected -- expected, not logged
  scratchNode = null; scratchGain = null; scratchGraphCtx = null;
}

function loadScratchWindow(t, centerSec){
  const buffer = t.buffer;
  const sr = buffer.sampleRate, dur = buffer.duration;
  const startSec = clamp(centerSec - SCRATCH_WINDOW_SEC, 0, dur);
  const endSec = clamp(centerSec + SCRATCH_WINDOW_SEC, 0, dur);
  const startSample = Math.floor(startSec * sr);
  const endSample = Math.min(buffer.length, Math.ceil(endSec * sr));
  const windowLen = endSample - startSample;
  // the largest a window can ever be, at this track's own sample rate --
  // the fixed capacity the cached arrays below are sized to once, up front.
  const capacitySamples = Math.ceil(2 * SCRATCH_WINDOW_SEC * sr) + 1;
  const cached = scratchWindowScratchChannels(t, buffer.numberOfChannels, capacitySamples);
  const chans = [];
  for(let c = 0; c < buffer.numberOfChannels; c++){
    const dst = cached[c];
    dst.set(buffer.getChannelData(c).subarray(startSample, endSample), 0);
    chans.push(dst.subarray(0, windowLen));
  }
  scratchWindowStart = startSample / sr;
  scratchWindowEnd = endSample / sr;
  // Not transferred: the arrays above are the reusable cache itself, so
  // handing ownership away would defeat the whole point of caching them.
  // scratch-processor.js's own `new Float32Array(buf)` already copies
  // whichever of the two (a raw ArrayBuffer or, as here, a typed-array
  // view) it's handed, so no worklet-side change is needed for this.
  scratchNode.port.postMessage({
    type:'window', channels: chans, sampleRate: sr,
    windowStart: scratchWindowStart, trackDuration: dur,
  });
}

// Called once a gesture is claimed and confirmed to be a scratch (Vinyl +
// Scratch on). Builds the worklet graph lazily, the first time it's needed,
// and reuses it afterward as long as the AudioContext hasn't been rebuilt.
// SN3 (Dec 19, 2026): `gesture` is the scrubGesture it was started for. A
// record resumed paused at launch has no decoded audio yet, so that's
// fetched first; and the first scratch of a session waits on the worklet
// module. If the finger has already lifted (or a new gesture began) by
// then, nothing starts -- before, a node could start with no gesture left
// to stop it.
async function startScratch(t, gesture){
  const ctx = S.ctx;
  if(!ctx || !t) return false;
  if(!t.buffer){
    const i = S.tracks.indexOf(t);
    if(i < 0 || !await ensureBuffer(i) || !t.buffer) return false;
  }
  const ok = await ensureScratchModule(ctx);
  if(!ok) return false;
  if(gesture && scrubGesture !== gesture) return false;
  if(scratchFreeTimer){ clearTimeout(scratchFreeTimer); scratchFreeTimer = null; }
  if(scratchGraphCtx !== ctx) freeScratchNode();
  if(!scratchNode){
    try{
      scratchNode = new AudioWorkletNode(ctx, 'scratch-processor', {numberOfInputs:0, numberOfOutputs:1, outputChannelCount:[2]});
    }catch(err){
      console.warn('Scratch unavailable (worklet node failed to create); falling back to silent scrub.', err);
      scratchSupported = false;
      return false;
    }
    scratchGain = ctx.createGain(); scratchGain.gain.value = 0;
    // the scratch signal joins the Vinyl chain at the same point the normal
    // source does, so wow & flutter, saturation etc. color it the same way
    scratchNode.connect(scratchGain).connect(S.nodes.wobble);
    scratchGraphCtx = ctx;
  }
  loadScratchWindow(t, S.pos);
  scratchNode.port.postMessage({type:'start', position: S.pos});
  const now = ctx.currentTime;
  scratchGain.gain.cancelScheduledValues(now);
  scratchGain.gain.setValueAtTime(scratchGain.gain.value, now);
  scratchGain.gain.linearRampToValueAtTime(1, now + SCRATCH_RAMP_SEC);
  // ST4 (docs/32_SHELF_AND_TURNTABLES.md): the Deck turntable's own
  // milestone -- a real scratch gesture, confirmed and about to play.
  markTurntableScratchDay();
  return true;
}

function updateScratchTarget(t){
  if(!scratchNode) return;
  scratchNode.port.postMessage({type:'target', target: S.pos});
  if(S.pos < scratchWindowStart + SCRATCH_REFETCH_MARGIN_SEC || S.pos > scratchWindowEnd - SCRATCH_REFETCH_MARGIN_SEC){
    loadScratchWindow(t, S.pos);
  }
}

function stopScratch(){
  if(!scratchNode || !scratchGain) return;
  const ctx = scratchGraphCtx;
  const now = ctx.currentTime;
  scratchGain.gain.cancelScheduledValues(now);
  scratchGain.gain.setValueAtTime(scratchGain.gain.value, now);
  scratchGain.gain.linearRampToValueAtTime(0, now + SCRATCH_RAMP_SEC);
  if(scratchFreeTimer) clearTimeout(scratchFreeTimer);
  scratchFreeTimer = setTimeout(() => { scratchFreeTimer = null; freeScratchNode(); }, SCRATCH_RAMP_SEC * 1000 + 20);
}

function pointerAngle(clientX, clientY, rect){
  const cx = rect.left + rect.width/2, cy = rect.top + rect.height/2;
  return Math.atan2(clientY - cy, clientX - cx) * 180/Math.PI;
}
export function angleDelta(a, b){
  let d = a - b;
  while(d > 180) d -= 360;
  while(d < -180) d += 360;
  return d;
}

export function wireSpinToScrub(){
  const disc = $('#disc');
  // Bound to #platterStage, not #disc -- #platterStage is the shared
  // ancestor that also covers #sleeve's own shrink-wrap tab (see the
  // exclusion just below) and the full lower-right corner of the platter
  // (RF26 once put the now-removed sun knob there, DEEP2
  // docs/28_PLATTER_KNOB.md; a bare tap there claims nothing and does
  // nothing, the same as any other plain tap on the platter). All angle
  // math below still measures against #disc's own rect, since
  // #disc/#platterBox/#platterStage share the same box (inset:0 all the
  // way down).
  const stage = $('#platterStage');
  stage.addEventListener('pointerdown', e => {
    // docs/15_SURFACE_NOISE.md §2: #sleeve (and the shrink-wrap tab
    // appended inside it) shares #platterStage with #disc, so a pointerdown
    // starting the shrink-wrap's own drag-to-tear gesture bubbles here too
    // -- without this exclusion, crossing SCRUB_CLAIM_THRESHOLD_DEG below
    // would call disc.setPointerCapture() and steal the pointer away from
    // the tab's own capture mid-drag (the same class of bug the
    // #playerOverlay capture-phase listener, src/wiring/transport.js,
    // already excludes isShrinkWrapTarget for).
    if(isShrinkWrapTarget(e.target)) return;
    if(!current()) return;
    // resume while still inside the tap, before any await — iOS only allows
    // this from a real user gesture, the same reason play()'s bgPrime() runs
    // first and before any await
    if(S.ctx) S.ctx.resume();
    const rect = disc.getBoundingClientRect();
    // GS4 point 1: a touch starting on the outer rim holds the record
    // instead of claiming the normal rotation scrub below -- decided
    // right here, at pointerdown, from where the touch itself started
    // (never reassigned mid-gesture the way scrub/scratch's own claim
    // is), so sliding back onto the grooves while holding still drops
    // the needle rather than switching to a scratch.
    if(isRimRadiusPct(radiusPctFromPoint(e.clientX, e.clientY, rect), rimThresholdPct(rect.width / 2)) && S.sideBands && S.sideBands.length){
      clearLongPressTimer();
      if(S.playing) pause();   // "holds the record ... playback pauses"
      S.needleDrop = true;
      disc.classList.add('disc-drop-active');
      needleGesture = {pointerId:e.pointerId, lastIndex:null, lastSnapped:false};
      try{ disc.setPointerCapture(e.pointerId); }catch(_err){} // pointer may already be released/captured -- expected, not logged
      return;
    }
    const ang = pointerAngle(e.clientX, e.clientY, rect);
    scrubGesture = {pointerId:e.pointerId, startAngle:ang, lastAngle:ang, claimed:false,
      wasPlaying:S.playing, hapticAccum:0, scratching:false};
    clearLongPressTimer();
    longPressTimer = setTimeout(() => { longPressTimer = null; setDeadWaxMagnified(true); }, DEAD_WAX_LONG_PRESS_MS);
  });
  window.addEventListener('pointermove', e => {
    if(needleGesture && e.pointerId === needleGesture.pointerId){
      const rect = disc.getBoundingClientRect();
      const radiusPct = radiusPctFromPoint(e.clientX, e.clientY, rect);
      const target = dropNeedleTarget(S.sideBands, radiusPct);
      if(target){
        needleGesture.lastIndex = target.index;
        needleGesture.lastSnapped = target.snapped;
        // point 4: a haptic tick on each snap -- only on the transition
        // into a new snapped track, never once per move sample (a finger
        // held still inside the threshold would otherwise buzz forever).
        if(target.snapped && target.index !== needleGesture.hapticIndex){
          needleGesture.hapticIndex = target.index;
          hapticTick();
        } else if(!target.snapped){
          needleGesture.hapticIndex = null;
        }
        const ring = $('#needleRing');
        if(ring){ ring.style.inset = ((100 - target.radiusPct) / 2) + '%'; ring.classList.add('on'); }
        const tag = $('#needleDropTag');
        if(tag){
          tag.style.left = (e.clientX - rect.left) + 'px';
          tag.style.top = (e.clientY - rect.top) + 'px';
          tag.textContent = needleDropTagText(target.index);
          tag.classList.add('on');
        }
      }
      e.preventDefault();
      return;
    }
    if(!scrubGesture || e.pointerId !== scrubGesture.pointerId) return;
    const t = current(); if(!t){ scrubGesture = null; return; }
    const rect = disc.getBoundingClientRect();
    const ang = pointerAngle(e.clientX, e.clientY, rect);

    if(!scrubGesture.claimed){
      // small angular threshold before rotation claims the gesture, so an
      // ordinary drag/scroll can still win if this wasn't really a spin
      if(Math.abs(angleDelta(ang, scrubGesture.startAngle)) < SCRUB_CLAIM_THRESHOLD_DEG) return;
      scrubGesture.claimed = true;
      clearLongPressTimer();
      try{ disc.setPointerCapture(e.pointerId); }catch(_err){} // pointer may already be released/captured -- expected, not logged
      if(S.playing) pause();               // silence the normal transport during a scrub...
      // ...replaced by real scratch audio if Vinyl + Scratch are both on.
      // Scratch works even while paused, same as a real record moved by hand
      // with the motor off, so this doesn't depend on wasPlaying.
      scrubGesture.scratching = S.mode === 'vinyl' && S.char.scratch;
      // SN3: if scratch audio can't start (no worklet on this browser, or
      // the audio couldn't be read), fall back to the ordinary fast scrub
      // ratio instead of a silent disc that barely moves the music
      if(scrubGesture.scratching){
        const g = scrubGesture;
        startScratch(t, g).then(ok => { if(!ok && scrubGesture === g) g.scratching = false; });
      }
    }

    e.preventDefault();
    const d = angleDelta(ang, scrubGesture.lastAngle);
    scrubGesture.lastAngle = ang;
    S.angle = (S.angle + d + 360) % 360;    // the disc visually turns 1:1 with the finger
    // Sundown can already slow the normal, un-scratched turntable at night
    // (S.rate, computeRate() in sundown/solar.js) -- scaling the scratch
    // ratio by the same live multiplier makes a hand-scratch track that same
    // slowdown, so a record scratched at 2am sounds pitched down exactly the
    // way the same record played straight through would. S.rate is always
    // exactly 1 in Pure (F1), and real scratch audio only ever starts in
    // Vinyl + Scratch-on to begin with, so this never touches Pure at all.
    const secPerRotation = scrubGesture.scratching ? SCRATCH_SEC_PER_ROTATION * S.rate : SCRUB_SEC_PER_ROTATION;
    S.pos = clamp(S.pos + d * (secPerRotation/360), 0, t.duration || 0);
    drawTime();
    if(scrubGesture.scratching) updateScratchTarget(t);

    scrubGesture.hapticAccum += Math.abs(d) * (secPerRotation/360);
    if(scrubGesture.hapticAccum >= 2){
      scrubGesture.hapticAccum = 0;
      if(navigator.vibrate) navigator.vibrate(8);
    }
  }, {passive:false});
  const release = e => {
    if(needleGesture && e.pointerId === needleGesture.pointerId){
      const { lastIndex } = needleGesture;
      needleGesture = null;
      endNeedleDrop();
      // point 2: "releasing drops the needle there and plays" -- always
      // from that track's own beginning, the same way a real needle drop
      // lands at the start of whichever groove it's over, never mid-song.
      const trackIdx = lastIndex != null && S.sideTrackIdx ? S.sideTrackIdx[lastIndex] : null;
      if(trackIdx != null){
        const qpos = S.queue.indexOf(trackIdx);
        if(qpos >= 0) setQpos(qpos);
        load(trackIdx);
        if(S.playerOpen) runStartSequence(current(), S.pendingShellInfo, play);
        else play();
      }
      return;
    }
    if(!scrubGesture || e.pointerId !== scrubGesture.pointerId) return;
    const {claimed, wasPlaying, scratching} = scrubGesture;
    scrubGesture = null;
    clearLongPressTimer();
    setDeadWaxMagnified(false);
    if(scratching) stopScratch();
    if(claimed){ seek(S.pos); if(wasPlaying) play(); }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
}
