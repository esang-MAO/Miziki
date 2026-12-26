import { S } from '../state.js';
import { clamp } from '../util/math.js';
import { dayEvents, dayPosition } from './day.js';
import { rateAt } from './arc.js';

/* ================= solar ================= */
// BD19 (docs/38_BEFORE_THE_DOMAIN.md): solarEvent()/solarNoon()/
// solarAltitudeAtNoon() moved to sun-math.js, a pure leaf with no
// imports -- day.js now reads them from there instead of from this file,
// breaking the real circular import this file and day.js otherwise had
// (dayEvents()/dayPosition() here import from day.js; day.js imported
// those three back from here).

// (DA4) Device-only, no-coordinates cache theme-boot.js reads to resolve
// the first-paint theme when the saved appearance choice is Nychthemeron.
// Location is never stored (CLAUDE.md, the privacy policy), so
// theme-boot.js — which runs before any module here, before S.sun exists
// at all — can't compute the sun itself; this is the one small fact about
// today it's allowed to remember instead. Written here (and from
// location.js's fallbackSun()) rather than in ui/theme.js, since this is
// where "today's" rise/set are actually computed, real or fallback alike.
// `date` is only the cache's own freshness check (today's toDateString(),
// compared against theme-boot.js's own reader) — never a coordinate: no
// lat/lon is ever written here. The key literal is duplicated in
// theme-boot.js rather than imported, since that file has to stay
// import-free to run as a plain classic script.
export const SUN_TIMES_STORAGE_KEY = 'miziki-sun-times';

export function persistSunTimesCache(rise, set){
  if(!rise || !set) return;
  try {
    localStorage.setItem(SUN_TIMES_STORAGE_KEY, JSON.stringify({
      date: new Date().toDateString(), rise: rise.toISOString(), set: set.toISOString(),
    }));
  } catch(_e) {} // private browsing/quota -- expected, not logged
}

// (DA1) computeSun() fills the full day model, not just tonight's
// sunset/dusk — dayEvents() is day.js's own pure function (this file
// imports it; day.js no longer imports anything back from here, since
// BD19 moved solarEvent/solarNoon/solarAltitudeAtNoon to sun-math.js).
// Recomputed at launch, when location arrives
// (src/sundown/location.js), at local midnight, and on returning to the
// foreground (src/main.js's boot sequence) — that's what keeps "today's"
// dawn/rise/noon/set/dusk from ever going stale, not anything in
// dayEvents()/dayPosition()'s own math.
export function computeSun(){
  const {lat, lon} = S.sun;
  if(lat === null){ S.sun.ok = false; return; }
  const now = new Date();
  const ev = dayEvents(now, lat, lon);
  if(!ev.set || !ev.dusk){ S.sun.ok = false; return; }
  // Guards against an implausibly short set-to-dusk window; dawn/rise get
  // no equivalent guard — a genuinely degenerate dawn/rise gap is covered
  // by dayPosition()'s own polar fallback instead, not a hand-tuned
  // minimum like this one.
  if(ev.dusk - ev.set < 60000) ev.dusk = new Date(ev.set.getTime() + 25*60000);
  S.sun.dawn = ev.dawn; S.sun.rise = ev.rise; S.sun.noon = ev.noon;
  S.sun.set = ev.set; S.sun.dusk = ev.dusk; S.sun.altitudeAtNoon = ev.altitudeAtNoon;
  S.sun.ok = true;
  persistSunTimesCache(ev.rise, ev.set);
}

// The time everything in Sundown is showing: now, or the time of day the dial
// has been turned to. A turn is kept within the day S.sun's events are for,
// solar midnight to solar midnight: one that went on past them all read as
// night at any hour (SD6, docs/74_SUNDOWN.md).
const DAY_MS = 86400000;
export function nowClock(){
  let t = Date.now() + S.previewMin*60000;
  if(S.previewMin && S.sun.noon) t -= Math.round((t - S.sun.noon.getTime()) / DAY_MS) * DAY_MS;
  return new Date(t);
}

// Shared by currentDayPosition()/realDayPosition() below — dayPosition()'s
// own "no data yet" default (see day.js's own comment on this exact shape).
const FALLBACK_DAY_POSITION = { phase: 'midday', phaseProgress: 0, nightness: 0, rateProgress: 0, duskRampProgress: 0 };

// Exported for drawSun()'s own Dawn/Morning readout text
// (src/player/clock.js) — the one place outside this file that needs
// `phase`/`phaseProgress` directly, rather than the rateProgress-only
// view sunProgress()/easedProgress() give everyone else.
export function currentDayPosition(){
  if(!S.sun.ok) return FALLBACK_DAY_POSITION;
  return dayPosition(nowClock(), S.sun);
}

// DA5 (docs/DAY_ARC.md): the real day position, bypassing S.previewMin —
// nowClock() folds the preview offset in on purpose (every Sundown readout,
// including the Day drift blend, is supposed to follow Preview the day),
// but a *counted* play must never be attributed to a previewed time, or
// dragging the slider could fabricate or skew the listening-rhythm stat.
// history/played.js's incrementTrackPlay() is the one real caller.
export function realDayPosition(){
  if(!S.sun.ok) return FALLBACK_DAY_POSITION;
  return dayPosition(new Date(), S.sun);
}

// Used by drawSun()'s day-arc dot position, the sky animation, and
// easedProgress() below — just dayPosition()'s own rateProgress,
// continuous across the whole day.
export function sunProgress(){
  return currentDayPosition().rateProgress;
}

const smooth = p => p*p*(3 - 2*p);
// Window spreads a transition evenly across its own window; Moment holds
// back, then a felt move near the very end — for the dusk (twilight)
// side. The dawn side mirrors it: "risen" (0 at dawn, 1 at sunrise) is
// the dawn-local equivalent of the dusk side's own raw progress, so the
// identical pace() shape applies to it too, then maps back to "how much
// night-rate remains" (1 - paced risen) — a felt *rise* near sunrise
// under Moment, held back through most of dawn, mirroring "held back,
// then a felt drop near the end" the other way.
function pace(local){
  return S.pace === 'moment' ? smooth(clamp((local - 0.62)/0.38, 0, 1)) : smooth(local);
}

export function easedProgress(){
  const pos = currentDayPosition();
  if(pos.phase === 'dawn'){
    const risen = 1 - pos.rateProgress;
    return 1 - pace(risen);
  }
  if(pos.phase === 'twilight') return pace(pos.rateProgress);
  // every other phase has rateProgress already exactly 0 (day) or 1
  // (night) — pace()/smooth() are no-ops at either end regardless of
  // S.pace, so there's nothing to reshape.
  return pos.rateProgress;
}

// Pure means untouched: no character chain, and no rate change either —
// this is the one place the rate-always-1-in-Pure rule lives. Sundown
// (auto or manual) only ever applies in Vinyl. Manual (auto off) is a
// separate override that wins over the day-arc curve entirely — this
// function's job is only the auto path.
//
// (Day Arc v2, DAY_ARC_BRIEF.md) The auto path goes through arc.js's
// rateAt(): a down-leg/floor/hold shape (continuity confirmed by
// tests/unit/arc.test.js's join tests) plus a fixed-window recovery leg
// before sunrise (§3.3). nowClock() (not a bare `new Date()`) is what
// makes Preview the day audible here.
//
// GS6 (docs/30_GROOVES_AND_SHELF.md): this curve value is the platter's
// own rate -- computePlatterRate() always returns it, Pure included.
// computeRate() (the real audio rate) is the same value, except in
// Keep-pitch night-pitch mode (S.nightPitch === 'true'), where the audio
// stays at exactly 1 while the platter keeps following the curve. One
// place for the rule either way: both are thin wrappers over this.
function sundownCurveRate(){
  if(S.mode === 'pure') return 1;
  if(!S.auto) return S.manualRate;
  return rateAt(nowClock(), S.sun, { target: S.target, paceMode: S.pace });
}

export function computePlatterRate(){
  return sundownCurveRate();
}

export function computeRate(){
  if(S.mode === 'pure') return 1;
  if(S.nightPitch === 'true') return 1;
  return sundownCurveRate();
}

/* (RF9, docs/12_REFINE.md) "How deep the night goes" (Off/Gentle/Medium/
   Deep/Deepest, DEEP1 docs/27_DEEPEST.md) collapses Auto/Manual, the
   full-night-rate setting and the Window/Moment pacing row onto one
   choice. These two pure helpers are the mapping both directions need —
   src/wiring/sundown.js's click handler (S.auto/S.target -> the pressed
   button) and src/storage/meta.js's restore-time sync (so
   a reload reflects a saved choice). computeRate() above is a separate
   concern — UI only here. */
export const DEPTH_TARGETS = { gentle: 0.85, medium: 0.80, deep: 0.75, deepest: 0.70 };

// Off is S.auto === false; among the auto targets, a value within half a
// hundredth of one of DEPTH_TARGETS's entries is unambiguously that depth
// (every write this UI makes sets one of them exactly) and anything else
// (a value between two depths, or a saved value that doesn't match any)
// reads as Medium — the safest fallback for a value this control was
// never built to represent. Looping over DEPTH_TARGETS (rather than a
// hand-written check per depth) means a future depth added there is
// recognized here automatically.
export function depthKeyFor(auto, target){
  if(!auto) return 'off';
  for(const key in DEPTH_TARGETS){
    if(Math.abs(target - DEPTH_TARGETS[key]) < 0.005) return key;
  }
  return 'medium';
}

