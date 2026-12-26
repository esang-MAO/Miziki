/* ================= Day Arc v2: the dial (DAY_ARC_BRIEF.md §4) =================
   Pure functions, no DOM, no S import — same "testable without a browser"
   shape as arc.js/solar.js/day.js themselves. dialStateAt(now, sun,
   settings) gathers everything the Day view's dial + reading cards +
   event row need into one plain object, from arc.js's and day.js's exports — the
   DOM-painting module (dial-view.js) only ever reads this object, it
   never recomputes any of the day-model math itself. */
import { clamp } from '../util/math.js';
import { dayPosition } from './day.js';
import { PHASE_NAME } from './spin-wording.js';
import { rateAt, rateInfoAt, trendAt, warmthAt, toneWordAt, skyPaletteNameAt, skyStopsAt, skyRingStops, driftOffsetsAt, DRIFT_SCALE } from './arc.js';

const MIN = 60000;
const DAY_MIN = 1440;

// §3.1's own formula: 0deg at 12:00 (top), 90deg at 18:00 (right), 180deg
// at 24:00 (bottom) — clockwise, matching CSS `transform:rotate()`'s own
// positive-is-clockwise convention directly, so dial-view.js can use this
// angle as-is with no further sign flip.
function minutesOfDay(date) {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}
export function angleDegAt(date) {
  const deg = (minutesOfDay(date) / DAY_MIN) * 360 - 180;
  return ((deg % 360) + 360) % 360;
}

// angleDeltaMinutes(a, b) -> the signed minutes-of-day change from angle
// `b` to angle `a`, taking the shorter way around the ring (never more
// than half a turn) — the same shape and argument order as
// player/scrub.js's own angleDelta(a, b) (`d = a - b`, wrapped to
// +/-180), just scaled from degrees to minutes via angleDegAt's own
// inverse (1 degree = 1440/360 = 4 minutes). PR 5's drag gesture
// (dial-gesture.js) samples the pointer's angle on every pointermove and
// feeds consecutive samples through this to accumulate into
// S.previewMin — the same "many small deltas, not one absolute lookup"
// shape scrub.js's own spin-to-scrub already uses, which is also what
// makes multiple full turns (brief §4.4: "wraps... multiple turns are
// fine") work for free: a delta never has to resolve which lap it's on.
export function angleDeltaMinutes(a, b) {
  let d = a - b;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d * (DAY_MIN / 360);
}

// formatRate(0.8) -> '0.80×', formatRate(0.8286) -> '0.829×' — three
// decimals, trimmed to two when the third is a trailing zero (the "round
// floor" case), matching the design frames' own "0.80×"/"0.805×" copy.
export function formatRate(rate) {
  let s = rate.toFixed(3);
  if (s.endsWith('0')) s = s.slice(0, -1);
  return s + '×';
}

const fmtClock = date => {
  const h24 = date.getHours(), m = date.getMinutes();
  const h12 = h24 % 12 || 12;
  return { big: h12 + ':' + String(m).padStart(2, '0'), ampm: h24 < 12 ? 'AM' : 'PM' };
};
const fmtShortClock = date => {
  const h24 = date.getHours(), m = date.getMinutes();
  const h12 = h24 % 12 || 12;
  return h12 + ':' + String(m).padStart(2, '0') + (h24 < 12 ? ' AM' : ' PM');
};

// The next time this transit comes round. sun.rise/sun.set are each the
// *nearest calendar day's* transit to `now` (day.js's own property), which
// can already be in the past -- by more than a day while a preview is
// running -- so this adds days until it's ahead, not just one.
function nextOccurrence(now, transit) {
  const t = now.getTime();
  let tr = transit.getTime();
  while (tr <= t) tr += 24 * 3600000;
  return tr;
}
// nextSunEvent(now, sun) -> 'sunrise' | 'sunset' | null: which of the two
// times under the dial is the one coming up, so it can be the bold one.
export function nextSunEvent(now, sun) {
  if (!sun || !sun.rise || !sun.set) return null;
  return nextOccurrence(now, sun.rise) < nextOccurrence(now, sun.set) ? 'sunrise' : 'sunset';
}

// dialStateAt(now, sun, settings) -> everything dial-view.js's
// renderDialView() needs to paint, in one call. `settings` is the same
// {mode, auto, target, paceMode} shape rateInfoAt/driftOffsetsAt already
// take.
export function dialStateAt(now, sun, settings = {}) {
  // SD6 (docs/74_SUNDOWN.md): day.js's seven phases, so the sheet and the
  // player that opens it always name the same one.
  const phase = dayPosition(now, sun).phase, phaseWord = PHASE_NAME[phase];
  const info = rateInfoAt(now, sun, settings);
  const rate = info.rate;
  // SD2 (docs/74_SUNDOWN.md): Pure never slows, so at night "Full speed"
  // beside a chosen depth read as Sundown not working.
  const trend = settings.mode === 'pure' ? 'Pure' : trendAt(now, sun, settings);
  const tone = toneWordAt(now, sun);
  const paletteName = skyPaletteNameAt(now, sun, settings);
  const { big, ampm } = fmtClock(now);
  // RW1: while rising, a thin amber arc on the ring from solar midnight
  // (info.recoveryStart) to the current marker angle — null the rest of
  // the time, same "nothing to paint" shape as sunriseAngleDeg/etc.
  const risingArc = info.trend === 'rising' && info.recoveryStart != null
    ? { fromDeg: angleDegAt(new Date(info.recoveryStart)), toDeg: angleDegAt(now) }
    : null;
  return {
    phase,
    phaseWord,
    timeBig: big, timeAmPm: ampm,
    platterPct: clamp(Math.round(rate * 100), 0, 100),
    // FS12 (docs/25_FROM_SCRATCH.md point 2): the Day view's own kicker
    // row shows trend/rate at the right ("Slowing" over "0.93×") at every
    // phase.
    trend, rateText: formatRate(rate), tone, paletteName,
    skyStops: skyStopsAt(now, sun, settings), ringStops: skyRingStops(sun),
    sunriseLabel: sun && sun.rise ? fmtShortClock(sun.rise) : '—',
    sunsetLabel: sun && sun.set ? fmtShortClock(sun.set) : '—',
    nextEvent: nextSunEvent(now, sun),
    markerAngleDeg: angleDegAt(now),
    sunriseAngleDeg: sun && sun.rise ? angleDegAt(sun.rise) : null,
    sunsetAngleDeg: sun && sun.set ? angleDegAt(sun.set) : null,
    warmth: warmthAt(now, sun),
    risingArc,
    // §4.4's own accessibility example verbatim ("5:58 PM, dusk") — a
    // slider's aria-valuenow is conventionally a plain number, so this
    // uses minutes-of-day (0..1439, wrapping every real day) rather than
    // the dial-gesture's own unbounded S.previewMin, which can run
    // negative or past 1440 across multiple drag turns.
    ariaValueNow: Math.round(minutesOfDay(now)) % DAY_MIN,
    ariaValueText: big + ' ' + ampm + ', ' + phaseWord.toLowerCase(),
  };
}

// SD4 (docs/74_SUNDOWN.md): hearOffset(now, sun, settings) -> how many
// minutes ahead tonight's chosen depth can be heard: 9:30 PM, or later where
// dusk is later still. Null when there is nothing to hear: Off, Pure, no
// sunset, or a record that is slowed already, when the change is simply live.
const HEAR_FROM_MIN = 21.5 * 60, HEAR_STEP_MIN = 10;
export function hearOffset(now, sun, settings = {}) {
  if (rateAt(now, sun, settings) < 0.995) return null;
  const first = new Date(now);
  first.setHours(0, HEAR_FROM_MIN, 0, 0);
  while (first <= now) first.setDate(first.getDate() + 1);
  for (let t = first.getTime(), end = t + 6 * 3600000; t < end; t += HEAR_STEP_MIN * MIN) {
    if (rateInfoAt(new Date(t), sun, settings).trend === 'floor') return Math.round((t - now.getTime()) / MIN);
  }
  return null;
}

/* ================= §4.3 Sound view: character cards + tone curve ================= */

// §3.4's own word table ("Per-card words (SLIGHT / LOOSER, WARMER / CLEAN,
// OPEN / SOFTENING / SOFT, STEADY) follow w the same way") — each list runs
// low-drift to high-drift, picked by index so a 2-word param is a plain
// on/off-ish split and a 3-word one gets a middle word too. Bus compression
// never drifts (§3.4's own table: "unchanged, 0"), so its one-word list
// always resolves to the same word regardless of frac.
const CARD_DEFS = [
  { key: 'wow', label: 'Wow & flutter', words: ['SLIGHT', 'LOOSER'] },
  { key: 'sat', label: 'Saturation', words: ['CLEAN', 'WARMER'] },
  { key: 'soft', label: 'Top end', words: ['OPEN', 'SOFTENING', 'SOFT'] },
  { key: 'comp', label: 'Bus compression', words: ['STEADY'] },
];

function wordForFrac(words, frac) {
  if (words.length <= 1) return words[0];
  const idx = Math.min(words.length - 1, Math.floor(clamp(frac, 0, 0.999) * words.length));
  return words[idx];
}

// soundCardsAt(userChar, now, sun, intensity) -> one entry per §4.3 card,
// in display order. `frac` (how far into today's drift each card's word
// has moved) is warmth(t) * the intensity's own scale — the same shared
// timeline every parameter drifts along, independent of each parameter's
// own drift *size* (driftOffsetsAt already bakes that into userPct/nowPct
// below, via the real per-track offset) — so the word and the percentage
// always agree on direction even though they're computed two different
// ways. Bus compression's word never moves (frac forced to 0): §3.4's
// table gives it no direction to drift in at all.
export function soundCardsAt(userChar, now, sun, intensity) {
  const offsets = driftOffsetsAt(now, sun, intensity);
  const frac = warmthAt(now, sun) * (DRIFT_SCALE[intensity] || 0);
  const char = userChar || {};
  return CARD_DEFS.map(def => {
    const o = offsets[def.key] || 0;
    const userVal = clamp(char[def.key] || 0, 0, 1);
    const nowVal = clamp(userVal + o, 0, 1);
    return {
      key: def.key,
      label: def.label,
      word: wordForFrac(def.words, def.key === 'comp' ? 0 : frac),
      userPct: Math.round(userVal * 100),
      nowPct: Math.round(nowVal * 100),
    };
  });
}
