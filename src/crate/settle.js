/* ================= crate: how a flick comes to rest (MO1, docs/85_MOTION.md) =========
   Pure and DOM-free; crate/view.js draws what these say. A flick is one
   move: its record is chosen at release, then the crate eases into it from
   the finger's own speed and never passes it. */
import { clamp } from '../util/math.js';

// how far a flick carries, in records per (record/ms) of release speed
const FLICK_REACH_MS = 380;
// the ease's stiffness: a far move runs slower, a near one quicker
const STIFF_MIN = 0.0055, STIFF_MAX = 0.06;
const REST_RECORDS = 0.006, REST_SPEED = 0.0004, LONGEST_MS = 2500;
// past either end of a section the crate gives this much, and no more
const END_GIVE_RECORDS = 0.42, END_GIVE_RATE = 0.55;

// the record a flick released at `from` with `velocity` (records/ms) rests
// on: the nearest to where it would run to, always at least one on in the
// finger's own direction, and a record rather than a divider where there is one
export function flickTarget(from, velocity, section, isDivider){
  const dir = velocity < 0 ? -1 : 1, last = section.end - 1;
  const within = i => clamp(i, section.start, last);
  let target = within(Math.round(from + velocity * FLICK_REACH_MS));
  if((target - from) * dir < 0) target = within(target + dir);
  for(let i = target; i >= section.start && i <= last; i += dir) if(!isDivider(i)) return i;
  return target;
}

// the move itself: call with the ms since release, get where the crate is,
// how fast it's going, and whether it has come to rest
export function settleMove(from, target, velocity){
  const off0 = from - target;
  const w = off0 === 0 ? STIFF_MAX : clamp(1.7 * Math.abs(velocity / off0), STIFF_MIN, STIFF_MAX);
  const b = velocity + w * off0;
  return t => {
    const e = Math.exp(-w * t), off = (off0 + b * t) * e, speed = (b - w * (off0 + b * t)) * e;
    const resting = Math.abs(off) < REST_RECORDS && Math.abs(speed) < REST_SPEED;
    const done = resting || off * off0 <= 0 || t > LONGEST_MS;
    return done ? { pos: target, speed: 0, done } : { pos: target + off, speed: Math.abs(speed), done };
  };
}

// where the crate sits for a finger that has asked for `raw`: exactly there
// inside the section, and a little past either end, less the further it goes
export function withEndGive(raw, section){
  const last = section.end - 1, give = over => END_GIVE_RECORDS * (1 - Math.exp(-over * END_GIVE_RATE));
  if(raw < section.start) return section.start - give(section.start - raw);
  if(raw > last) return last + give(raw - last);
  return raw;
}
