/* ================= Day Arc v2: spin-to-preview gesture (PR 5) =================
   DAY_ARC_BRIEF.md §4.4/§4.4a: dragging the dial changes the previewed
   time; the sun-record marker follows the finger; the 24h circle wraps
   continuously with no end stops, multiple turns are fine, 1-minute
   resolution; a light haptic at sunrise/sunset; a tap on the label returns
   to live time (SD1, docs/74_SUNDOWN.md). §4.4's own "leaving Sundown always resets to live" no longer
   holds now that Sundown is a sheet rather than a tab — see this file's
   own 2026-10-21 note on setPreviewMinutes()'s entry below.
   Keyboard/VoiceOver: arrows +/-15 min, PageUp/PageDown +/-1h.

   setPreviewMinutes() is the one place S.previewMin is ever written from
   this view, and the dial is now the only control for it (the old
   #preview range slider and its "Back to live" button were removed), so
   everything writes through here instead of setting S.previewMin directly.

   Ken, 2026-10-21: closing the Sundown sheet (src/shell/sundown-sheet.js)
   no longer calls resetPreview() — a preview now survives the sheet being
   dismissed, by design, superseding the "leaving Sundown always resets
   to live" rule DAY_ARC_BRIEF.md §4.4 stated for the old tab-based
   Sundown. The dial's label is the explicit way back to live time.

   Mirrors player/scrub.js's own wireSpinToScrub() shape (pointerAngle +
   an angleDelta-style helper, pointerdown/pointermove/pointerup on
   window) — same gesture family, just degrees of rotation mapped to
   minutes-of-day instead of seconds of audio. prefers-reduced-motion is
   handled where each animation actually lives: the marker's own glow is
   a plain CSS @media query (25-day-arc-v2.css, no JS needed), and
   glidePreview() below jumps straight there. */
import { S } from '../state.js';
import { $ } from '../util/dom.js';
import { nowClock } from './solar.js';
import { angleDeltaMinutes, hearOffset } from './dial.js';
import { renderDialView } from './dial-view.js';
import { REDUCED } from '../util/motion.js';

const KEY_STEP_MIN = 15;
const KEY_PAGE_MIN = 60;
const DAY_MIN = 1440;
const DRAG_START_PX = 6;
const GLIDE_MS = 600;

function pointerAngleDeg(clientX, clientY, rect) {
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  const dx = clientX - cx, dy = clientY - cy;
  // the inverse of dial-view.js's own polarOffset() — 0deg at top (noon),
  // 90deg at right (18:00), clockwise — so a sample straight off this
  // function feeds angleDeltaMinutes() with no sign flip needed.
  const deg = Math.atan2(dx, -dy) * 180 / Math.PI;
  return ((deg % 360) + 360) % 360;
}

// Whether the previewed moment crossed sun.rise or sun.set between two
// samples, in either direction — a single light haptic right at the
// crossing, per §4.4, not a buzz for the whole drag. Checks every
// calendar day's occurrence of each transit's own time of day, not just
// today's, since a long drag can span many days — the same reasoning
// dial.js's own nextOccurrence() loop uses for "more than one day away."
function crossedSunEvent(fromMs, toMs, sun) {
  if (!sun) return false;
  const lo = Math.min(fromMs, toMs), hi = Math.max(fromMs, toMs);
  for (const transit of [sun.rise, sun.set]) {
    if (!transit) continue;
    let probe = transit.getTime() - 2 * 24 * 3600000;
    while (probe <= hi + 24 * 3600000) {
      if (probe > lo && probe <= hi) return true;
      probe += 24 * 3600000;
    }
  }
  return false;
}

export function setPreviewMinutes(v) {
  S.previewMin = Math.round(v);
  renderDialView();
}

// SD1 (docs/74_SUNDOWN.md): turn the dial to a preview offset instead of
// jumping there. Anything else that moves the preview stops it: a new
// glide, a drag, a key. Whole days of turning are dropped first, so the way
// back is never more than half a turn. The timer is only for a page hidden
// mid-turn, where no frames come. `then` runs once it lands, never if it
// was stopped.
let glide = null, hearing = false, holdTimer = 0;
export function stopGlide() {
  hearing = false;
  clearTimeout(holdTimer);
  if (!glide) return;
  cancelAnimationFrame(glide.frame); clearTimeout(glide.timer);
  glide = null;
}
export function glidePreview(to, ms = GLIDE_MS, then = null) {
  stopGlide();
  const land = () => { stopGlide(); setPreviewMinutes(to); if (then) then(); };
  if (REDUCED) { land(); return; }
  const from = to === 0 ? shortWay(S.previewMin) : S.previewMin, start = performance.now();
  const g = glide = { frame: 0, timer: 0 };
  const step = t => {
    if (glide !== g) return;
    const p = Math.min(1, (t - start) / ms);
    if (p >= 1) { land(); return; }
    setPreviewMinutes(from + (to - from) * p * p * (3 - 2 * p));
    g.frame = requestAnimationFrame(step);
  };
  g.frame = requestAnimationFrame(step);
  g.timer = setTimeout(land, ms + 250);
}

// shortWay(min) -> the same time of day as an offset within half a day of now
export function shortWay(min) {
  const m = ((min % DAY_MIN) + DAY_MIN) % DAY_MIN;
  return m > DAY_MIN / 2 ? m - DAY_MIN : m;
}

export function resetPreview() {
  if (S.previewMin !== 0) glidePreview(0);
}

// SD4 (docs/74_SUNDOWN.md): a depth picked by day passes the evening by, so
// it can be heard: on to tonight, a few seconds there, and back. It never
// moves a preview someone set themselves, and a touch on the dial or a key
// takes over from it wherever it is (stopGlide()). Another depth picked
// meanwhile is heard in the same evening; Off goes straight back.
const HEAR_THERE_MS = 1500, HEAR_HOLD_MS = 3000, HEAR_BACK_MS = 1300;
function glideHearing(to, ms, then) {
  glidePreview(to, ms, then);
  if (glide) hearing = true;
}
export function hearDepth() {
  if (S.previewMin !== 0 && !hearing) return;
  const settings = { mode: S.mode, auto: S.auto, target: S.target, paceMode: S.pace };
  const to = hearOffset(new Date(), S.sun, settings);
  if (to === null) { if (hearing) glidePreview(0, HEAR_BACK_MS); return; }
  glideHearing(to, hearing ? GLIDE_MS : HEAR_THERE_MS, () => {
    hearing = true;
    holdTimer = setTimeout(() => glideHearing(0, HEAR_BACK_MS), HEAR_HOLD_MS);
  });
}

export function wireDialGesture() {
  const dial = $('#dayDial'), wrap = $('#dayDialWrap'), label = $('#dayDialNow');
  if (!dial || !wrap) return;

  let gesture = null; // {pointerId, lastAngle, x, y, moved}

  // On the wrap, not the dial, so a drag that starts on the label turns the
  // record too. The pointer is captured only once it has moved: until then
  // it can still be a plain tap on the label.
  wrap.addEventListener('pointerdown', e => {
    if (!dial.contains(e.target) && !(label && label.contains(e.target))) return;
    stopGlide();
    gesture = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false,
      lastAngle: pointerAngleDeg(e.clientX, e.clientY, dial.getBoundingClientRect()) };
  });

  dial.addEventListener('keydown', e => {
    let delta = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = KEY_STEP_MIN;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -KEY_STEP_MIN;
    else if (e.key === 'PageUp') delta = KEY_PAGE_MIN;
    else if (e.key === 'PageDown') delta = -KEY_PAGE_MIN;
    else return;
    e.preventDefault();
    stopGlide();
    setPreviewMinutes(S.previewMin + delta);
  });

  window.addEventListener('pointermove', e => {
    if (!gesture || e.pointerId !== gesture.pointerId) return;
    e.preventDefault();
    const ang = pointerAngleDeg(e.clientX, e.clientY, dial.getBoundingClientRect());
    if (!gesture.moved) {
      if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < DRAG_START_PX) return;
      gesture.moved = true;
      // from here, so the first few pixels off the label's middle, where the
      // angle swings wildly, turn nothing
      gesture.lastAngle = ang;
      try { wrap.setPointerCapture(e.pointerId); } catch (_err) { /* unsupported */ }
      dial.classList.add('dragging');
      return;
    }
    const deltaMin = angleDeltaMinutes(ang, gesture.lastAngle);
    gesture.lastAngle = ang;
    const fromMs = nowClock().getTime();
    setPreviewMinutes(S.previewMin + deltaMin);
    if (navigator.vibrate && crossedSunEvent(fromMs, nowClock().getTime(), S.sun)) navigator.vibrate(10);
  }, { passive: false });

  const release = e => {
    if (!gesture || e.pointerId !== gesture.pointerId) return;
    dial.classList.remove('dragging');
    gesture = null;
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  if (label) label.addEventListener('click', resetPreview);
}
