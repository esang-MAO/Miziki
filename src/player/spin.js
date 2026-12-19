/* ================= SN5: the turntable's spin-down and spin-up (docs/15_SURFACE_NOISE.md, SN5) =================
   Pressing Pause in Vinyl lets the record coast to a stop, its pitch
   falling with it, and Play brings it back up to speed, like a turntable's
   motor switched off and on. Shares the Scratch switch (S.char.scratch,
   Ken, Dec 19, 2026: "sharing on/off with the record scratch feature"), so
   one switch covers every sound the record makes when a hand or the motor
   moves it. Pure means untouched, so never there.

   The pure half: the speed curves and how much music each one covers, so
   the clock can count it exactly. player/transport.js does the audio. */
import { S } from '../state.js';

export const SPIN_DOWN_MS = 800;
export const SPIN_UP_MS = 450;
export const SPIN_UP_FROM = 0.05;      // the share of full speed the spin-up starts from
export const SPIN_DOWN_POWER = 1.6;    // speed = (1 - x)^power through the coast
const COAST_POINTS = 64;
const COAST_FLOOR = 0.01;              // a little above zero: not every browser takes a rate of 0

export function spinEnabled(){
  return S.mode === 'vinyl' && !!(S.char && S.char.scratch) && !!S.ctx;
}

// playbackRate values for setValueCurveAtTime(): full speed down to nearly
// nothing, easing off fastest at first, the way a platter loses speed.
export function coastCurve(rate){
  const out = new Float32Array(COAST_POINTS);
  for(let i = 0; i < COAST_POINTS; i++){
    const x = i / (COAST_POINTS - 1);
    out[i] = Math.max(COAST_FLOOR, rate * Math.pow(1 - x, SPIN_DOWN_POWER));
  }
  return out;
}

// Seconds of music the coast plays: rate × duration × ∫(1-x)^p dx.
export function coastAdvanceSec(rate){
  return rate * (SPIN_DOWN_MS / 1000) / (SPIN_DOWN_POWER + 1);
}

// Seconds of music a linear ramp from SPIN_UP_FROM to full speed leaves
// unplayed, compared with starting at full speed: rate × T × (1 - from) / 2.
export function spinUpDeficitSec(rate){
  return rate * (SPIN_UP_MS / 1000) * (1 - SPIN_UP_FROM) / 2;
}

// The platter's drawing coasts down with the music: the same S.spinDown
// shape put-away's startSpinDown() sets (player/clock.js eases it out),
// set here so the pause path doesn't need the put-away module.
export function startPauseSpinDown(){
  S.spinDown = { start: performance.now(), ms: SPIN_DOWN_MS, from: S.platterRate };
}

