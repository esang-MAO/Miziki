/* ================= hook preview playback (AU12, docs/16_AUDIO.md §7) =================
   "It fades in and out, goes through the output stage, and stops when the
   card closes. It never counts as a play or a session." — a deliberately
   isolated, parallel playback path: a dedicated AudioBufferSourceNode that
   connects straight into the engine's existing n.master (the same node
   Pure routing already feeds — see audio/engine.js's routeSource()),
   skipping the mode-specific Vinyl coloration chain entirely so the
   preview is always a clean hook regardless of which mode the real
   transport is in, while still passing through the shared output stage
   downstream of it (norm/EQ/mono-balance/limiter/deviceVolume, §1).

   A song that's playing is paused while the preview sounds and carries on
   from the same place afterwards, through the transport's own pause() and
   play(). Nothing else here touches S.source, S.gen or the rule-9 transport
   code — it's a second, independent source node the same way AU6/RF28's
   audition-hold functions (auditionStageAlone, etc., engine.js) are a
   second, independent gain setting, not a second playback path through the
   real transport. The crate hold card (crate/view.js's
   openCrateHoldCard()) is the one caller. */
import { S } from '../state.js';
import { ensureContext } from './engine.js';
import { ensureBuffer } from '../player/buffers.js';
import { bgPreview } from '../player/background.js';
import { play, pause } from '../player/transport.js';

const FADE_SEC = 0.35;        // the stop fade, and the preview's own fade-out
const FADE_IN_SEC = 1.0;      // LI2 (docs/35_LEAD_IN.md): longer than the fade-out
const DEFAULT_SPAN_SEC = 20;
// LI2 (docs/35_LEAD_IN.md): a brain-imaging anticipation response builds in
// the few seconds before a musical peak, separate from the reward response
// at the peak itself (Oxford Handbook of Music Psychology ch. 18) -- so the
// preview now starts this many seconds before the detector's own hookStart,
// rather than exactly on it. This only moves where playback starts; the
// stored hookStart/hookEnd (src/audio/hook.js's detection) are untouched.
const LEAD_IN_SEC = 5;

let active = null;   // {source, gain, analyser, ctx, trackIdx, hookStart, hookEnd, span, startedAt}
let asked = 0;       // counts asks and stops, so an ask that's still decoding can tell it's been called off
let holding = false; // from the tap until the preview is over
let pausedAt = null; // the song a preview paused, by index

// The preview is over, however it ended: the song it paused carries on,
// unless something else has started or another song is on the platter.
function release(){
  if(!holding) return;
  const back = pausedAt;
  holding = false; pausedAt = null;
  bgPreview(false);
  if(back !== null && back === S.index && !S.playing) play();
}

// LI2 (docs/35_LEAD_IN.md): pure so the lead-in math is unit-testable
// without an AudioContext. rawStart/rawEnd are the detector's own stored
// hookStart/hookEnd (null if never measured); dur is the decoded buffer's
// duration in seconds. Returns the actual playback window -- playStart is
// what the "FROM [TRACK] · …" readout shows, not the stored hookStart.
export function computeHookPreviewWindow(rawStart, rawEnd, dur){
  const hookStart = rawStart != null ? Math.max(0, Math.min(rawStart, Math.max(0, dur - 1))) : 0;
  const hookEnd = rawEnd != null && rawEnd > hookStart
    ? Math.min(rawEnd, dur)
    : Math.min(hookStart + DEFAULT_SPAN_SEC, dur);
  const playStart = Math.max(0, hookStart - LEAD_IN_SEC);
  const span = Math.max(1, hookEnd - playStart);
  return {playStart, hookEnd, span};
}

export function hookPreviewInfo(){
  if(!active) return null;
  const {trackIdx, hookStart, hookEnd, span} = active;
  return {trackIdx, hookStart, hookEnd, span};
}

export function hookPreviewElapsedSec(){
  if(!active) return 0;
  return Math.max(0, active.ctx.currentTime - active.startedAt);
}

export function hookPreviewAnalyser(){
  return active ? active.analyser : null;
}

export function stopHookPreview(){
  asked++;
  const was = active;
  active = null;
  if(was) fadeOut(was);
  release();
}

function fadeOut({source, gain, ctx}){
  try{
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + FADE_SEC);
  }catch(_e){ /* context already gone — nothing left to fade */ }
  setTimeout(() => {
    try{ source.stop(); }catch(_e){} // source already stopped/context closed -- expected, not logged
    try{ source.disconnect(); gain.disconnect(); }catch(_e){} // already disconnected -- expected, not logged
  }, FADE_SEC * 1000 + 60);
}

// trackIdx into S.tracks (not a track object) — the same shape
// player/buffers.js's ensureBuffer() already takes, so this reuses the
// exact same decoded-audio LRU cache every other preload already shares.
// Call it from the tap itself: iOS lets sound start only then. Resolves to
// the window it plays, null if it can't play, or false if it was stopped
// while the song was still decoding.
export async function playHookPreview(trackIdx, onEnded){
  stopHookPreview();
  const mine = asked;
  holding = true;
  bgPreview(true);   // before any await, while this is still inside the tap
  await ensureContext();
  const ok = S.ctx && S.nodes && await ensureBuffer(trackIdx);
  if(mine !== asked) return false;
  const t = S.tracks[trackIdx];
  if(!ok || !t || !t.buffer){ release(); return null; }
  if(S.playing){ pausedAt = S.index; pause(); }
  const buf = t.buffer;
  const dur = buf.duration;
  const d = t.details || {};
  const rawStart = typeof d.hookStart === 'number' ? d.hookStart : null;
  const rawEnd = typeof d.hookEnd === 'number' ? d.hookEnd : null;
  const {playStart, hookEnd, span} = computeHookPreviewWindow(rawStart, rawEnd, dur);

  const ctx = S.ctx;
  const source = ctx.createBufferSource();
  source.buffer = buf;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  source.connect(gain);
  gain.connect(analyser);
  gain.connect(S.nodes.master);

  const now = ctx.currentTime;
  const fadeIn = Math.min(FADE_IN_SEC, span / 2);
  const fadeOutAt = Math.max(fadeIn, span - FADE_SEC);
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(1, now + fadeIn);
  gain.gain.setValueAtTime(1, now + fadeOutAt);
  gain.gain.linearRampToValueAtTime(0, now + span);

  source.start(now, playStart, span);
  // LI2: hookStart here is the real playback start (post-lead-in), the
  // same value the "FROM [TRACK] · …" readout (crate/view.js) shows -- not
  // the detector's own stored hookStart, which playStart is derived from.
  active = {source, gain, analyser, ctx, trackIdx, hookStart: playStart, hookEnd, span, startedAt: now};
  source.onended = () => {
    if(active && active.source === source){
      active = null;
      release();
      if(onEnded) onEnded();
    }
  };
  return {hookStart: playStart, hookEnd, span};
}
