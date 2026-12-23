/* ================= 45 RPM records: sides by time, format, rotation =======
   AU9 (docs/16_AUDIO.md §5): pure, zero-import leaf -- same "directly
   unit-testable in Node" shape as audio/loudness.js/level-match.js and
   sundown/rhythm.js. No DOM, no S, no AudioContext.

   Three independent pieces live here:
   - bestSideCut()/sideLengthsFromDurations(): the duration-based side
     split — keep track order and pick the cut point that best balances
     the two sides.
   - formatForLongestSide()/recordFormat()/albumRecordFormat(): the
     "format from the longest side" table (7" @45 / 10" EP @45 / 12" EP
     @45 / 12" LP @33⅓), plus the personal Auto/33⅓/45 override.
   - rotationHz(): the platter turns at rpm × 6°/s × S.rate; rotationHz()
     = (rpm / 60) × S.rate is the one source of truth shared by
     audio/engine.js's wow oscillator and every surface-noise call site
     in player/transport.js, player/queue.js and shell/runout.js. */

export const RPM_33 = 33.333;
export const RPM_45 = 45;

// FL1 (docs/69_SHORTER_45_LIMITS.md, Ken Dec 23, "Middle figures"): the
// 45 bands now follow what pressing plants say a 45 side holds. Where Disc
// Makers, URP and Diggers Factory disagree, the middle figure: 7″ up to
// 5:00 (they give 4:30, 6 and about 5), 10″ up to 9:00 (8 and about 10),
// 12″ at 45 up to 13:00 (12, 13 and about 14). Anything longer is an LP.
// The note below is the original reasoning for the band's order.
//
// §5's table boundaries, in seconds. TEN_INCH_MAX_SEC is a judgment call,
// not from a published spec (no size/speed scheme for a 10" was given) --
// a 10" EP sits between a 7" single and a 12" single/EP, so it gets the
// band directly above the 7" boundary: 7:00-12:00 is 10" @45, 12:00-15:00
// stays 12" @45 (the old single/EP band, just narrowed), over 15:00 is
// still the 12" LP @33⅓. Pick: real 10"/45 EPs typically run shorter per
// side than a 12"/45 single, so this band is deliberately narrower than
// the 12" one it sits next to.
export const SEVEN_INCH_MAX_SEC = 5 * 60;
export const TEN_INCH_MAX_SEC = 9 * 60;
export const TWELVE_SINGLE_MAX_SEC = 13 * 60;

// The cut point (an index into durations, 1..n-1) that best balances the
// two sides by total time, keeping track order -- "the cut point that
// best balances the two sides." Fewer than 2 durations has no meaningful
// cut (a single track is a single side, no flip) and returns
// durations.length so a caller can tell "no split" apart from "split at
// 0" by comparing against the array's own length. A tie (two cut points
// giving the same difference) keeps the earlier one, deterministically.
// MZF-1 rule 5 (docs/70_MIZIKI_FORMAT.md): `badCut(k)`, when given, is
// true for a cut before index k that splits two songs running into each
// other. Such a cut is taken only when every other one puts more time
// over DOUBLE_LP_SIDE_CAP_SEC; with no badCut the pick is exactly as before.
const BAD_CUT_COST = 1e8, CAP_PENALTY_SCALE = 1e10;
const overCap = sec => Math.max(0, sec - DOUBLE_LP_SIDE_CAP_SEC);
export function bestSideCut(durations, badCut){
  const n = durations.length;
  if(n < 2) return n;
  const total = durations.reduce((a, b) => a + (b || 0), 0);
  let bestK = 1, bestCost = Infinity, running = 0;
  for(let k = 1; k < n; k++){
    running += durations[k - 1] || 0;
    let cost = Math.abs(running - (total - running));
    if(badCut) cost += CAP_PENALTY_SCALE * (overCap(running) + overCap(total - running)) + (badCut(k) ? BAD_CUT_COST : 0);
    if(cost < bestCost){ bestCost = cost; bestK = k; }
  }
  return bestK;
}

// CC5 (docs/34_CARE_AND_CONTROL.md): a side over this length (seconds)
// triggers the "becomes a double LP" rule -- the same 22-min figure
// sideCapacitySec() already uses as the 12" LP @33⅓ band's own capacity,
// named here as its own constant since bestSideCuts()/the double-LP
// decision need it before a format has even been picked.
export const DOUBLE_LP_SIDE_CAP_SEC = 22 * 60;

// The cut points (sides-1 of them, increasing indexes into durations)
// that split the list, keeping track order, into `sides` contiguous
// groups -- a generalization of bestSideCut() to more than two sides.
// Minimizing Σ(side_sum)² is the same thing as minimizing Σ(side − mean)²
// once the total is fixed (expand the square: the cross term is
// -2·mean·total, constant across every split), so the DP below optimizes
// the simpler sum-of-squares form: dp[s][i] = the best cost of splitting
// the first i tracks into s sides, tried over every earlier cut j.
// O(sides·n²), trivial for the track counts an album actually has.
// A side over DOUBLE_LP_SIDE_CAP_SEC adds a penalty proportional to how
// far over it runs, scaled (CAP_PENALTY_SCALE) far above any possible
// sum-of-squares difference -- so the *total amount* a split runs over
// the cap always dominates raw balance, and a split with less total
// overage always wins, however much better-balanced a worse-overage
// split might otherwise look. That matters: a flat per-violation penalty
// would instead minimize the *count* of over-cap sides, which on an
// unavoidably-long album could pick a wildly lopsided split (one huge
// side, one tiny side: one violation) over the properly balanced one
// (two sides, each only a little over: nominally "two violations") --
// exactly backwards from "no side over 22 min where avoidable," which
// still means *as balanced as possible* once a violation can't be
// avoided at all. `sides` is clamped down to durations.length when
// there aren't enough tracks for that many sides (can't split further
// than one side per track); fewer than 2 sides or an empty list returns
// no cuts at all.
export function bestSideCuts(durations, sides, badCut){
  const n = durations.length;
  if(!(sides > 1) || n === 0) return [];
  const k = Math.min(sides, n);
  const prefix = [0];
  for(let i = 0; i < n; i++) prefix.push(prefix[i] + (durations[i] || 0));
  const segCost = (j, i) => {
    const sum = prefix[i] - prefix[j];
    const excess = Math.max(0, sum - DOUBLE_LP_SIDE_CAP_SEC);
    return sum * sum + CAP_PENALTY_SCALE * excess;
  };
  const dp = Array.from({length: k + 1}, () => new Array(n + 1).fill(Infinity));
  const choice = Array.from({length: k + 1}, () => new Array(n + 1).fill(-1));
  dp[0][0] = 0;
  for(let s = 1; s <= k; s++){
    for(let i = s; i <= n; i++){
      for(let j = s - 1; j < i; j++){
        if(dp[s - 1][j] === Infinity) continue;
        const cost = dp[s - 1][j] + segCost(j, i) + (badCut && j > 0 && badCut(j) ? BAD_CUT_COST : 0);
        if(cost < dp[s][i]){ dp[s][i] = cost; choice[s][i] = j; }
      }
    }
  }
  const cuts = [];
  let i = n, s = k;
  while(s > 1){
    const j = choice[s][i];
    cuts.unshift(j);
    i = j; s--;
  }
  return cuts;
}

// The side lengths (seconds) a plain, single-disc track list splits into:
// one side for a single track (no flip) or an empty list, otherwise the
// two time-balanced sides bestSideCut() picks (always exactly two sides --
// "two tracks: A and B. Three or more: balanced by time").
export function sideLengthsFromDurations(durations){
  if(!durations || !durations.length) return [0];
  if(durations.length < 2) return [durations[0] || 0];
  const cut = bestSideCut(durations);
  const a = durations.slice(0, cut).reduce((s, d) => s + (d || 0), 0);
  const b = durations.slice(cut).reduce((s, d) => s + (d || 0), 0);
  return [a, b];
}

// The table itself (FL1's figures): up to 5:00: 7″ single, 45. 5:00 to
// 9:00: 10″ EP, 45. 9:00 to 13:00: 12″ single/EP, 45. Over 13:00: 12″ LP,
// 33⅓. (It was 7:00 / 12:00 / 15:00 before FL1.) The
// same for every copy of the record, since it's computed from the
// record's own track lengths, never chosen by the listener.
export function formatForLongestSide(longestSec){
  const sec = longestSec || 0;
  if(sec <= SEVEN_INCH_MAX_SEC) return { size: '7"', speed: RPM_45 };
  if(sec <= TEN_INCH_MAX_SEC) return { size: '10"', speed: RPM_45 };
  if(sec <= TWELVE_SINGLE_MAX_SEC) return { size: '12"', speed: RPM_45 };
  return { size: '12"', speed: RPM_33 };
}

// override: 'auto' (default/falsy) | '33' | '45' -- a personal choice that
// skips the table's own speed decision: 33⅓ is always a 12", and 45 still
// sizes itself from the table (7″/10″ if the longest side fits, else 12″).
export function recordFormat(longestSec, override){
  if(override === '33') return { size: '12"', speed: RPM_33 };
  if(override === '45'){
    const sec = longestSec || 0;
    const size = sec <= SEVEN_INCH_MAX_SEC ? '7"' : sec <= TEN_INCH_MAX_SEC ? '10"' : '12"';
    return { size, speed: RPM_45 };
  }
  return formatForLongestSide(longestSec);
}

// sideLengths: the record's own side lengths (seconds) -- from
// sideLengthsFromDurations() for a single disc, or one entry per disc for
// a multi-disc album (shell/ceremony-timing.js's sideLengthsFor() builds
// that either shape). The format always comes from whichever side runs
// longest.
export function albumRecordFormat(sideLengths, override){
  const longest = Math.max(0, ...(sideLengths && sideLengths.length ? sideLengths : [0]));
  return recordFormat(longest, override);
}

// rpm/60 × rate -- how many full revolutions per second a record spins at,
// which both the wow/flutter oscillator and the groove's own thump timing
// are driven from.
export function rotationHz(rpm, rate){
  return ((rpm || RPM_33) / 60) * (rate || 1);
}

/* ================= AU10 (docs/16_AUDIO.md §5, "how it looks"/"how it
   sounds"): text and the dead-wax radius, both derived from the same
   format table above -- kept in this leaf so the player chip, the liner
   notes, the crate stickers, the catalog card and the edit sheet's own
   result line all read the one same mapping, never a second copy of it. */

// "7″ single" / "10″ EP" / "12″ single / EP" / "12″ LP" from the table,
// shortened to one name per cell the way the liner-notes example already
// shows it ("12″ EP · 45 RPM").
export function formatRecordName(format){
  if(!format) return '';
  if(format.size === '7"') return '7″ SINGLE';
  if(format.size === '10"') return '10″ EP';
  if(format.speed === RPM_45) return '12″ EP';
  return '12″ LP';
}

// The small "7″ · 45"-style chip text used before the spec line, on crate
// stickers and on the catalog card.
export function formatChipText(format){
  if(!format) return '';
  return format.size + ' · ' + formatSpeedText(format.speed);
}

export function formatSpeedText(speed){
  return speed === RPM_45 ? '45' : '33⅓';
}

/* ================= SZ1 (docs/26_SIZES_AND_ZOETROPES.md): one size
   attribute, not a class per size -- #platterStage's own [data-size],
   set by player/transport.js's load(), drives every per-size platter/
   label/adapter rule in src/styles/02-stage-platter.css and (SZ2) the
   zoetrope ring's own band. Plain bare digits ('7'/'10'/'12'), not the
   format table's own '7"'/'10"'/'12"' strings. */
export function platterSizeAttr(format){
  if(!format || !format.size) return '12';
  return format.size.replace(/"/g, '');
}

// SZ2 (docs/26_SIZES_AND_ZOETROPES.md): #platterStage's own [data-speed],
// the zoetrope ring's other key -- '45' or '33', never the raw RPM number
// (keeps both platter attributes the same plain-digit shape).
export function platterSpeedAttr(format){
  return (format && format.speed === RPM_45) ? '45' : '33';
}

// Side capacity in seconds: the same band tops as the table above (FL1: 5,
// 9 and 13 min at 45) and 22 min for an LP. Used only to
// scale the dead-wax band's own radius -- never the format decision
// itself, which stays recordFormat()'s job alone.
export function sideCapacitySec(format){
  if(!format) return TWELVE_SINGLE_MAX_SEC;
  if(format.size === '7"') return SEVEN_INCH_MAX_SEC;
  if(format.size === '10"') return TEN_INCH_MAX_SEC;
  if(format.speed === RPM_45) return TWELVE_SINGLE_MAX_SEC;
  return 22 * 60;
}

// How full a side is, 0..1 -- a short side (little of the groove actually
// used) reads near 0, a side that fills its format's whole capacity reads
// 1. Clamped so an over-long side (already a different format, by the
// table above) never reads past full.
export function sideFullness(sideLengthSec, format){
  const cap = sideCapacitySec(format);
  if(!(cap > 0)) return 1;
  return Math.max(0, Math.min(1, (sideLengthSec || 0) / cap));
}

/* ================= AU11 (docs/16_AUDIO.md §5, "friends see the format"):
   the short text code a record's own *automatic* format is published as
   (never the personal override, which stays local/backed-up only --
   state.js's S.albumFormat) -- one code per table cell, decoded back
   into the same {size, speed} shape everything else in this file reads.
   The server (supabase/migrations/021_friends_see_format.sql) only ever
   stores and compares this string -- it never interprets it. */

export function formatWireCode(format){
  if(!format) return null;
  if(format.size === '7"') return '7-45';
  if(format.size === '10"') return '10-45';
  if(format.speed === RPM_45) return '12-45';
  return '12-33';
}

export function formatFromWireCode(code){
  if(code === '7-45') return { size: '7"', speed: RPM_45 };
  if(code === '10-45') return { size: '10"', speed: RPM_45 };
  if(code === '12-45') return { size: '12"', speed: RPM_45 };
  if(code === '12-33') return { size: '12"', speed: RPM_33 };
  return null;
}
