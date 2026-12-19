import { S } from '../state.js';
import { hapticTick } from '../ui/haptic.js';

/* ================= surface noise & vinyl ritual (docs/15_SURFACE_NOISE.md §1) =================
   The needle drop, lead-in, run-out and "under the music" generators
   (SN2: the under-the-music bed is crackle and pops, no hiss) —
   all synthesised into a short buffer at call time (same approach as the
   CEREMONY run-out groove, src/audio/runout.js: no file to ship, seeded so
   the result is deterministic and testable), joined at S.nodes.wobble, the
   same Vinyl join point scratch audio and the groove already use, so it
   rides through the same character chain the record did. Vinyl only —
   every caller is expected to check S.mode/S.surfaceNoise first (see
   surfaceNoiseActive() below); the runtime starters below also no-op
   quietly with no audio graph, same as runout.js's startRunout.

   Wear from plays (§1, "not built yet"): the visual wear-from-plays design
   was never implemented, so every generator below takes wearLevel as a
   parameter defaulting to WEAR_LEVEL (currently always 0) rather than
   reading S directly — the hook the doc asks for, left for that future
   system to actually drive. */

// A tiny seeded PRNG, same shape as runout.js's — deterministic per seed.
function rng(seed){
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 2 - 1; };
}

export const WEAR_LEVEL = 0;

export const LEAD_IN_SEC = 3.0;
// AU9 (docs/16_AUDIO.md §5): "shorten the lead-in on a 7″ to about 2 s."
export const SEVEN_INCH_LEAD_IN_SEC = 2.0;
export function leadInSecFor(size){ return size === '7"' ? SEVEN_INCH_LEAD_IN_SEC : LEAD_IN_SEC; }

function db(x){ return Math.pow(10, x / 20); }

// Seeds every generator from the release id plus the side, so every copy
// of an album has the same lead-in/run-out character, the same way a real
// pressing is identical for everyone (§1, "Seed per release").
export function releaseSeed(releaseId, side){
  const str = String(releaseId || '') + '|' + String(side || '');
  let h = 0;
  for(let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h || 1;
}

// §1, "Pressings and quality tiers": a 0..1 scale on top of whichever base
// level a generator otherwise uses. Off is silent regardless of tier;
// Well-loved is the louder of the two "on" settings; a cleaner pressing
// (a higher trackTier(), record-art/tiers.js) gets a quieter floor, never
// a louder one. wearLevel scales it back up a little once the wear system
// exists to drive it (currently always 0, so this term is inert). AU9
// (docs/16_AUDIO.md §5): rpm45 scales the floor ×0.8 for a real 45 —
// "more room on the disc," so less surface noise either way.
export function noiseFloorScale(setting, tier, wearLevel = WEAR_LEVEL, rpm45 = false){
  if(setting !== 'subtle' && setting !== 'well-loved') return 0;
  const base = setting === 'well-loved' ? 1 : 0.55;
  const tierScale = tier >= 3 ? 0.55 : tier === 2 ? 0.75 : 1;
  return base * tierScale * (1 + wearLevel * 0.6) * (rpm45 ? 0.8 : 1);
}

export function surfaceNoiseActive(){
  return S.mode !== 'pure' && S.surfaceNoise !== 'off';
}

// Pink-ish hiss: white noise through a one-pole highpass (removes rumble)
// then a one-pole lowpass (rolls the top off), levelDb the target peak.
export function hissSamples(sampleRate, durSec, seed, levelDb = -48){
  const n = Math.max(0, Math.floor(sampleRate * durSec));
  const out = new Float32Array(n);
  const rand = rng(seed);
  const level = db(levelDb);
  let hp = 0, lp = 0, prev = 0;
  for(let i = 0; i < n; i++){
    const r = rand();
    hp = r - prev + 0.995 * hp;
    prev = r;
    lp += 0.35 * (hp - lp);
    out[i] = lp * level;
  }
  return out;
}

// Sparse, Poisson-timed impulses through a short, randomized-amplitude
// burst — crackle (lead-in groove wear) and, at a much lower rate, the
// run-out's own occasional ticks share this same shape.
export function crackleSamples(sampleRate, durSec, seed, levelDb = -34, perSecond = 18){
  const n = Math.max(0, Math.floor(sampleRate * durSec));
  const out = new Float32Array(n);
  const rand = rng(seed + 1);
  const level = db(levelDb);
  let t = 0;
  while(t < n){
    const u = Math.min(0.999999, Math.max(1e-6, (rand() + 1) / 2));
    t += Math.max(1, Math.round(-Math.log(u) * sampleRate / perSecond));
    if(t >= n) break;
    const amp = (0.4 + 0.6 * (rand() + 1) / 2) * level * (rand() < 0 ? -1 : 1);
    const len = Math.min(n - t, Math.floor(sampleRate * 0.003));
    for(let k = 0; k < len; k++) out[t + k] += amp * Math.exp(-k / (sampleRate * 0.0008));
  }
  return out;
}

// Rarer, larger transients with a small low-frequency body — pops.
export function popSamples(sampleRate, durSec, seed, levelDb = -34, perSecond = 1.2){
  const n = Math.max(0, Math.floor(sampleRate * durSec));
  const out = new Float32Array(n);
  const rand = rng(seed + 2);
  const level = db(levelDb);
  let t = 0;
  while(t < n){
    const u = Math.min(0.999999, Math.max(1e-6, (rand() + 1) / 2));
    t += Math.max(1, Math.round(-Math.log(u) * sampleRate / perSecond));
    if(t >= n) break;
    const amp = (0.6 + 0.4 * (rand() + 1) / 2) * level;
    const len = Math.min(n - t, Math.floor(sampleRate * 0.03));
    for(let k = 0; k < len; k++){
      const env = Math.exp(-k / (sampleRate * 0.006));
      out[t + k] += amp * env * (0.6 * Math.sin(2 * Math.PI * 90 * k / sampleRate) + 0.4 * rand());
    }
  }
  return out;
}

// A slight amplitude wobble at platter rate — 0.55 Hz at 33⅓, scaled by
// whatever live rate the caller passes in (Sundown's own slowdown), so the
// noise's own pulse slows with the record — the same tie-in scratch
// audio's pitch has.
export function rotationWobble(sampleRate, n, rateHz = 0.55){
  const out = new Float32Array(n);
  const w = 2 * Math.PI * rateHz / sampleRate;
  for(let i = 0; i < n; i++) out[i] = 1 + 0.12 * Math.sin(w * i);
  return out;
}

function applyWobble(samples, sampleRate, rateHz){
  const w = rotationWobble(sampleRate, samples.length, rateHz);
  for(let i = 0; i < samples.length; i++) samples[i] *= w[i];
  return samples;
}

function fadeInPlace(out, fadeInSec, fadeOutSec, sampleRate){
  const n = out.length;
  const fin = Math.min(n, Math.floor(sampleRate * fadeInSec));
  for(let i = 0; i < fin; i++) out[i] *= i / fin;
  const fout = Math.min(n - fin, Math.floor(sampleRate * fadeOutSec));
  for(let i = 0; i < fout; i++) out[n - 1 - i] *= i / fout;
  return out;
}

// SN4 (Dec 19, 2026): the groove's own low body under the lead-in and the
// gaps between songs -- noise through a two-pole lowpass near 150 Hz, so
// it's felt more than heard, and never reads as hiss. Peak at levelDb.
export function grooveRumbleSamples(sampleRate, durSec, seed, levelDb = -58){
  const n = Math.max(0, Math.floor(sampleRate * durSec)) || 0;
  const out = new Float32Array(n);
  if(!n) return out;
  const rand = rng(seed + 23);
  const k = 1 - Math.exp(-2 * Math.PI * 150 / sampleRate);
  let a = 0, b = 0, peak = 0;
  for(let i = 0; i < n; i++){ a += k * (rand() - a); b += k * (a - b); out[i] = b; peak = Math.max(peak, Math.abs(b)); }
  const g = peak > 0 ? db(levelDb) / peak : 0;
  for(let i = 0; i < n; i++) out[i] *= g;
  return out;
}

// §1 lead-in, SN4: the lead-in groove's wear -- the same crackle the bed
// uses (vinylCrackleSamples()), about three times as busy and 5 dB up,
// over the groove rumble, with no hiss. Fades up from silence over 150ms
// (so it never clicks starting) and back down over its own last 400ms —
// the crossfade the caller schedules to land exactly as track 1 begins
// (§1, "crossfade it out over the first ~400 ms of the music"). scale is
// noiseFloorScale()'s own 0..1 output — 0 is a safe, silent no-op.
export function leadInCrackle(scale){
  const bed = underMusicCrackle(scale);
  return { perSecond: 3 * bed.perSecond, levelDb: bed.levelDb + 5, popsPerMin: 3 * bed.popsPerMin };
}
export function leadInSamples(sampleRate, durSec, seed, scale, rateHz = 0.55){
  const n = Math.max(0, Math.floor(sampleRate * durSec));
  const out = new Float32Array(n);
  if(scale > 0){
    const c = leadInCrackle(scale);
    const crackle = vinylCrackleSamples(sampleRate, durSec, seed, { ...c, rateHz });
    const body = grooveRumbleSamples(sampleRate, durSec, seed, -58 + 20 * Math.log10(Math.min(1, scale) / 0.55));
    for(let i = 0; i < n; i++) out[i] = crackle[i] + body[i];
  }
  return fadeInPlace(out, 0.15, 0.4, sampleRate);
}

// SN4: between songs -- how much silence a track already has at its start
// or end (its trimmed audio only: gaplessDelaySec on, duration long),
// counted in 10 ms blocks from that edge until one peaks above
// thresholdDb, up to maxSec. A track that runs right to its edge has none,
// and gets no gap noise: the noise only ever fills silence that's there.
export const GAP_SILENCE_DB = -50;
export function edgeSilenceSec(track, edge, maxSec = 6, thresholdDb = GAP_SILENCE_DB){
  const buf = track && track.buffer;
  if(!buf || !buf.sampleRate) return 0;
  const sr = buf.sampleRate;
  const first = Math.floor((track.gaplessDelaySec || 0) * sr);
  const last = Math.min(buf.length, first + Math.floor((track.duration || buf.duration) * sr));
  const block = Math.max(1, Math.floor(sr * 0.01));
  const limit = Math.min(last - first, Math.floor(maxSec * sr));
  const thresh = db(thresholdDb);
  const chans = [];
  for(let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  let silent = 0;
  while(silent + block <= limit){
    const from = edge === 'end' ? last - silent - block : first + silent;
    let loud = false;
    for(const ch of chans){
      for(let i = from; i < from + block; i++){ if(ch[i] > thresh || ch[i] < -thresh){ loud = true; break; } }
      if(loud) break;
    }
    if(loud) break;
    silent += block;
  }
  return silent / sr;
}

// SN4: the groove sound for one gap: quieter and sparser than the bed,
// with the rumble under it, fading in and out over the gap's own edges.
export const GAP_MIN_SEC = 0.25;
export function gapNoiseSamples(sampleRate, gapSec, seed, scale, rateHz = 0.55, fadeInSec = 0.4, fadeOutSec = 0.4){
  const n = Math.max(0, Math.floor(sampleRate * gapSec));
  const out = new Float32Array(n);
  if(scale <= 0 || !n) return out;
  const bed = underMusicCrackle(scale);
  const crackle = vinylCrackleSamples(sampleRate, gapSec, seed + 29, {
    perSecond: 0.75 * bed.perSecond, levelDb: bed.levelDb - 1, popsPerMin: 0.7 * bed.popsPerMin, rateHz,
  });
  const body = grooveRumbleSamples(sampleRate, gapSec, seed + 29, -62 + 20 * Math.log10(Math.min(1, scale) / 0.55));
  for(let i = 0; i < n; i++) out[i] = crackle[i] + body[i];
  return fadeInPlace(out, Math.min(fadeInSec, gapSec / 2), Math.min(fadeOutSec, gapSec / 2), sampleRate);
}

// §1 run-out: hiss and an occasional tick, pulsing gently with the
// rotation — sparser than the lead-in's crackle, since a worn groove's
// surface noise is steadier than its lead-in wear band.
export function runoutNoiseSamples(sampleRate, durSec, seed, scale, rateHz = 0.55){
  const n = Math.max(0, Math.floor(sampleRate * durSec));
  const out = new Float32Array(n);
  if(scale > 0){
    const hiss = hissSamples(sampleRate, durSec, seed + 3, -50);
    const ticks = crackleSamples(sampleRate, durSec, seed + 3, -36, 2.2);
    for(let i = 0; i < n; i++) out[i] = (hiss[i] + ticks[i]) * scale;
    applyWobble(out, sampleRate, rateHz);
  }
  return fadeInPlace(out, 0.15, 0.15, sampleRate);
}

// SN2 (Dec 19, 2026, Ken: "it shouldn't be a hiss, but more so reflective
// of light crackling/pop that is common when listening to vinyl"): the
// texture of a played record, with no hiss at all. Three parts:
//   - ticks: sparse, Poisson-timed, sizes drawn heavy-tailed (lots of tiny
//     ones, a few bigger), each a one-to-two-sample spike with a tiny
//     high ring, random polarity; the density drifts slowly, the way one
//     stretch of groove is dustier than the next;
//   - a scuff: one tick per revolution (1/rateHz s, so Sundown's slowdown
//     stretches it) for a handful of turns, then gone for a while;
//   - pops: rarer, bigger, a click with a small 140-260 Hz body.
// Then a cartridge-like band (one-pole highpass ~300 Hz, lowpass ~9 kHz) so
// nothing reads as a digital click. Each part can be left out, so the bed
// can loop ticks and pops/scuffs on buffers of different lengths.
export function vinylCrackleSamples(sampleRate, durSec, seed, opts = {}){
  const { perSecond = 4, levelDb = -52, popsPerMin = 6, rateHz = 0.55, scuffs = true } = opts;
  // `|| 0`: a missing sample rate (a bare test context) gives NaN, and the
  // open-ended loops below would never meet a NaN end
  const n = Math.max(0, Math.floor(sampleRate * durSec)) || 0;
  if(!n) return new Float32Array(0);
  const raw = new Float32Array(n);
  const rand = rng(seed + 17);
  const u = () => Math.min(0.999999, Math.max(1e-6, (rand() + 1) / 2));
  const gauss = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  const level = db(levelDb);
  const tick = (at, amp) => {
    const pol = rand() < 0 ? -1 : 1, f = 2500 + 3500 * u(), dec = sampleRate * (0.00012 + 0.00025 * u());
    const len = Math.min(n - at, Math.floor(dec * 6));
    for(let k = 0; k < len; k++) raw[at + k] += pol * amp * Math.exp(-k / dec) * Math.cos(2 * Math.PI * f * k / sampleRate);
  };
  if(perSecond > 0){
    let t = 0, drift = 0;
    for(;;){
      drift = 0.97 * drift + 0.25 * rand();
      t += Math.max(1, Math.round(-Math.log(u()) * sampleRate / (perSecond * Math.max(0.25, 1 + drift))));
      if(t >= n) break;
      tick(t, level * Math.min(5, Math.exp(0.9 * gauss() - 0.4)));
    }
  }
  if(scuffs && rateHz > 0){
    const rev = sampleRate / rateHz;
    let at = Math.floor(u() * sampleRate * 3);
    while(at < n){
      const turns = 3 + Math.floor(u() * 6), amp = level * (1.6 + 1.4 * u());
      for(let k = 0; k < turns && at < n; k++){ tick(at, amp * (0.85 + 0.3 * u())); at += Math.round(rev * (1 + 0.004 * rand())); }
      at += Math.floor(sampleRate * (6 + 10 * u()));
    }
  }
  if(popsPerMin > 0){
    let p = 0;
    for(;;){
      p += Math.max(1, Math.round(-Math.log(u()) * sampleRate * 60 / popsPerMin));
      if(p >= n) break;
      const amp = level * (3 + 2.5 * u()), body = 140 + 120 * u(), dec = sampleRate * (0.004 + 0.004 * u());
      tick(p, amp * 1.2);
      const len = Math.min(n - p, Math.floor(dec * 6));
      for(let k = 0; k < len; k++) raw[p + k] += amp * 0.7 * Math.exp(-k / dec) * Math.sin(2 * Math.PI * body * k / sampleRate);
    }
  }
  const out = new Float32Array(n);
  const ahp = Math.exp(-2 * Math.PI * 300 / sampleRate), alp = 1 - Math.exp(-2 * Math.PI * 9000 / sampleRate);
  let hp = 0, prev = 0, lp = 0;
  for(let i = 0; i < n; i++){
    hp = ahp * (hp + raw[i] - prev); prev = raw[i]; lp += alp * (hp - lp);
    // between ticks both filters decay toward zero; flush them before they
    // reach denormal numbers, which are many times slower to compute
    if(hp < 1e-12 && hp > -1e-12) hp = 0;
    if(lp < 1e-12 && lp > -1e-12) lp = 0;
    out[i] = lp;
  }
  return out;
}

// SN2: how dusty the bed is, from noiseFloorScale()'s 0..1 (Subtle is
// 0.55 on a standard pressing, Well-loved 1, a cleaner pressing lower):
// Subtle ~4 ticks a second at -52 dB and ~6 pops a minute, Well-loved 9,
// -48 dB and 14 -- the two settings Ken heard in the Dec 19 samples.
export function underMusicCrackle(scale){
  const s = Math.max(0, Math.min(1, scale));
  if(s <= 0) return { perSecond: 0, levelDb: -Infinity, popsPerMin: 0 };
  const busy = Math.pow(s, 1.4);
  return { perSecond: 9 * busy, levelDb: -48 + 0.77 * 20 * Math.log10(s), popsPerMin: 14 * busy };
}

// §1 "Under the music", SN2: the crackle bed. Two loops of different
// lengths (UNDER_TICKS_SEC of ticks, UNDER_POPS_SEC of pops and scuffs),
// so together they only line up again every few minutes and the ear
// never catches the loop. 'ticks' or 'pops' picks one layer.
export const UNDER_TICKS_SEC = 23;
export const UNDER_POPS_SEC = 17;
export function underMusicSamples(sampleRate, durSec, seed, rateHz = 0.55, scale = 0.55, layer = 'both'){
  const c = underMusicCrackle(scale);
  return vinylCrackleSamples(sampleRate, durSec, seed + 5, {
    perSecond: layer === 'pops' ? 0 : c.perSecond,
    levelDb: c.levelDb,
    popsPerMin: layer === 'ticks' ? 0 : c.popsPerMin,
    scuffs: layer !== 'ticks',
    rateHz,
  });
}

// The needle drop, SN4 (Dec 19, 2026): a soft thud as the stylus lands
// (noise through a two-pole lowpass near 110 Hz, not a pure tone), a tiny
// contact tick 4 ms in, then the groove settling -- a short burst of
// crackle dying away over ~120 ms. Peaks at the same level the old
// 70/180 Hz tone did, so it sits where the old one sat.
export const NEEDLE_DROP_SEC = 0.35;
export function needleDropSamples(sampleRate, seed = 99){
  const n = Math.max(0, Math.floor(sampleRate * NEEDLE_DROP_SEC)) || 0;
  const out = new Float32Array(n);
  const rand = rng(seed);
  const k = 1 - Math.exp(-2 * Math.PI * 110 / sampleRate);
  const thudN = Math.min(n, Math.floor(sampleRate * 0.12));
  let a = 0, b = 0;
  for(let i = 0; i < thudN; i++){
    a += k * (rand() - a); b += k * (a - b);
    out[i] += b * Math.exp(-i / (sampleRate * 0.025)) * Math.min(1, i / (sampleRate * 0.002));
  }
  // normalize the thud alone, so the tick and settle sit relative to it
  let thudPeak = 0;
  for(let i = 0; i < thudN; i++) thudPeak = Math.max(thudPeak, Math.abs(out[i]));
  if(thudPeak > 0) for(let i = 0; i < thudN; i++) out[i] *= 0.8 / thudPeak;
  const settle = vinylCrackleSamples(sampleRate, NEEDLE_DROP_SEC, seed, { perSecond: 30, levelDb: -22, popsPerMin: 0, scuffs: false });
  for(let i = 0; i < n; i++) out[i] += settle[i] * Math.exp(-i / (sampleRate * 0.12));
  const tick = Math.floor(sampleRate * 0.004);
  if(tick + 1 < n){ out[tick] += 0.06; out[tick + 1] -= 0.05; }
  let peak = 0;
  for(let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  if(peak > 1) for(let i = 0; i < n; i++) out[i] /= peak;
  return out;
}

// The needle lift: a short scuff, nothing tonal.
export function needleLiftSamples(sampleRate, seed = 11){
  const n = Math.floor(sampleRate * 0.08);
  const out = new Float32Array(n);
  const rand = rng(seed);
  let prev = 0;
  for(let i = 0; i < n; i++){
    const r = rand();
    const hp = r - prev; prev = r;
    out[i] = hp * Math.exp(-i / (sampleRate * 0.02)) * 0.5;
  }
  return out;
}

// The skip's own record-scratch burst: filtered noise rising over ~320ms
// then cut off abruptly over the last ~30ms, modeled on a reference scratch
// recording (Ken, 2026-11-01) — a rising, mid-bright noise texture (two-pole
// lowpass after a highpass removes rumble, centroid ~3kHz) that stops hard
// rather than decaying, like the record being dragged to a stop by hand.
// Gated by the Scratch toggle (S.char.scratch), the same switch
// hand-scratching itself uses (src/player/scrub.js) — off falls back to the
// plain needle-drop pop in playSkipDrop() below instead of going silent.
export const SKIP_SCRATCH_RISE_SEC = 0.32;
export const SKIP_SCRATCH_CUT_SEC = 0.03;
export function skipScratchSamples(sampleRate, seed, rateHz = 0.55){
  const riseN = Math.max(0, Math.floor(sampleRate * SKIP_SCRATCH_RISE_SEC));
  const n = riseN + Math.max(0, Math.floor(sampleRate * SKIP_SCRATCH_CUT_SEC));
  const out = new Float32Array(n);
  const rand = rng(seed + 13);
  const level = db(-18);
  let hp = 0, prev = 0, l1 = 0, l2 = 0;
  for(let i = 0; i < n; i++){
    const r = rand();
    hp = r - prev + 0.9 * hp;
    prev = r;
    l1 += 0.12 * (hp - l1);
    l2 += 0.12 * (l1 - l2);
    const env = i < riseN
      ? Math.pow(i / riseN, 1.5)
      : Math.max(0, 1 - (i - riseN) / (n - riseN));
    out[i] = l2 * env * level;
  }
  return applyWobble(out, sampleRate, rateHz);
}

// §3 (needle-lift skipping), the drop's own "~400 ms of band hiss" —
// hiss only, no crackle (that belongs to the lead-in's own groove wear,
// not a mid-side re-drop), scaled and seeded the same way every other
// noise layer is so it matches the lead-in/run-out this same side already
// used. Deliberately a separate function from underMusicSamples even
// though both are plain hiss: that one loops forever at a fixed floor,
// this one is a single short, faded-in-and-out burst timed to the drop.
export const SKIP_DROP_HISS_SEC = 0.4;
export function skipDropHissSamples(sampleRate, seed, scale, rateHz = 0.55){
  const n = Math.max(0, Math.floor(sampleRate * SKIP_DROP_HISS_SEC));
  const out = new Float32Array(n);
  if(scale > 0){
    const hiss = hissSamples(sampleRate, SKIP_DROP_HISS_SEC, seed + 7, -46);
    for(let i = 0; i < n; i++) out[i] = hiss[i] * scale;
    applyWobble(out, sampleRate, rateHz);
  }
  return fadeInPlace(out, 0.02, 0.15, sampleRate);
}

/* ================= runtime: play the above through the audio graph ================= */

// Generic stoppable buffer source, same shape as runout.js's startRunout:
// a gain node in between so an early stop (the setting toggled off
// mid-noise, a skip away, an interruption) always has a clean 150ms-ish
// fade available, never an abrupt click. `build(sampleRate)` — not a
// precomputed array — so a bad/incomplete context (no real sampleRate,
// e.g. the {} this module's own tests exercise) throws *inside* the try
// below rather than while building the samples array before it, the same
// one-big-try shape runout.js's startRunout already uses.
function startBuffer(build, { loop = false, playbackRate = 1, when = 0 } = {}){
  const ctx = S.ctx, dest = S.nodes && S.nodes.wobble;
  if(!ctx || !dest) return { stop(){} };
  let src = null, gain = null;
  try{
    const samples = build(ctx.sampleRate);
    if(!samples || !samples.length) return { stop(){} };
    const buf = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buf.getChannelData(0).set(samples);
    src = ctx.createBufferSource(); src.buffer = buf; src.loop = loop;
    src.playbackRate.value = playbackRate;
    gain = ctx.createGain(); gain.gain.value = 1;
    src.connect(gain).connect(dest);
    src.start(when);
  }catch(_e){ return { stop(){} }; }
  let stopped = false;
  return {
    stop(fadeMs = 0){
      if(stopped) return; stopped = true;
      const now = ctx.currentTime, end = now + Math.max(0, fadeMs) / 1000;
      try{
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, end);
        src.stop(end + 0.02);
      }catch(_e){} // node already stopped/context closed -- expected, not logged
      src.onended = () => { try{ gain.disconnect(); }catch(_e){} }; // already disconnected -- expected, not logged
    }
  };
}

// Starts the lead-in for durSec; returns {stop(fadeMs)} so a caller can cut
// it short (the setting toggled off mid-noise, §1's own "fades out over
// 150ms" rule, or the track itself was interrupted before it started).
export function startLeadIn(durSec, seed, scale, rateHz = 0.55){
  if(scale <= 0) return { stop(){} };
  return startBuffer(sr => leadInSamples(sr, durSec, seed, scale, rateHz));
}

// Starts the run-out noise layer, alongside (not instead of) the CEREMONY
// groove's own thump (src/audio/runout.js) — shell/runout.js starts and
// stops both together.
export function startRunoutNoise(durSec, seed, scale, rateHz = 0.55){
  if(scale <= 0) return { stop(){} };
  return startBuffer(sr => runoutNoiseSamples(sr, durSec, seed, scale, rateHz));
}

// Starts the "under the music" crackle bed, looping for as long as the
// caller keeps it (stop() whenever playback pauses/stops). A no-op unless
// the setting itself is on, on top of the ordinary Surface Noise gate.
// SN2: two looping sources (ticks, and pops with scuffs), stopped together.
// The samples for the last seed/scale/rate are kept, since the bed restarts
// on every play, resume and track change on the same side.
let bedCache = null;
function bedLayer(sr, seed, scale, rateHz, layer){
  const key = [sr, seed, scale.toFixed(3), rateHz.toFixed(3)].join('|');
  if(!bedCache || bedCache.key !== key) bedCache = { key };
  if(!bedCache[layer]) bedCache[layer] = underMusicSamples(sr, layer === 'ticks' ? UNDER_TICKS_SEC : UNDER_POPS_SEC, seed, rateHz, scale, layer);
  return bedCache[layer];
}
// Built on the next turn of the event loop, not inside play()'s own call:
// the first build of a side's bed takes a few tens of milliseconds on a
// phone, and the tap that started the music shouldn't wait for it.
export function startUnderMusicBed(seed, scale, rateHz = 0.55){
  if(scale <= 0 || !S.surfaceNoiseUnderMusic) return { stop(){} };
  let layers = null, cancelled = false;
  const timer = setTimeout(() => {
    if(cancelled) return;
    layers = [
      startBuffer(sr => bedLayer(sr, seed, scale, rateHz, 'ticks'), { loop: true }),
      startBuffer(sr => bedLayer(sr, seed, scale, rateHz, 'pops'), { loop: true }),
    ];
  }, 0);
  return {
    stop(fadeMs = 0){
      cancelled = true;
      clearTimeout(timer);
      if(layers) layers.forEach(l => l.stop(fadeMs));
    }
  };
}

// SN4: the groove sound between two songs on the same side. `cur` ends
// and `next` begins at context time `when` (the gapless hand-off,
// player/transport.js's armGaplessNext()); `rate` is the live audio rate,
// so the tracks' own silent seconds are converted to real seconds. Only
// fills silence the two tracks already have (edgeSilenceSec()); nothing
// for a gap under GAP_MIN_SEC, or with Under the music on (its bed is
// already there). Returns {stop(fadeMs)}.
export function startGapNoise(cur, next, when, rate, seed, scale, rateHz = 0.55){
  if(scale <= 0 || !surfaceNoiseActive() || S.surfaceNoiseUnderMusic) return { stop(){} };
  const r = rate > 0 ? rate : 1;
  const tail = edgeSilenceSec(cur, 'end') / r, head = edgeSilenceSec(next, 'start') / r;
  const gap = tail + head;
  if(gap < GAP_MIN_SEC) return { stop(){} };
  return startBuffer(sr => gapNoiseSamples(sr, gap, seed, scale, rateHz, Math.min(0.4, tail || 0.05), Math.min(0.4, head || 0.05)),
    { when: Math.max(0, when - tail) });
}

// One-shot needle drop, with a haptic tick alongside it (§1, "Haptic tick
// on the needle drop if haptics are enabled"). Quiet no-op in Pure or with
// Surface Noise off, or with no audio graph yet.
export function playNeedleDrop(){
  if(!surfaceNoiseActive()) return;
  startBuffer(sr => needleDropSamples(sr));
  hapticTick();
}

// One-shot needle lift (end of run-out, §1; and the needle-lift skip, §3).
export function playNeedleLift(){
  if(!surfaceNoiseActive()) return;
  startBuffer(sr => needleLiftSamples(sr));
}

// One-shot skip drop: the record-scratch burst (with its own haptic tick)
// plus the ~400ms band hiss tail §3 calls for — separate sources started
// together rather than one mixed buffer, since the scratch is a seeded,
// fixed-level sound and the hiss is this side's own seeded, scale-gated
// noise, same as every other layer here. Gated on the Scratch toggle
// (S.char.scratch, the same switch hand-scratching itself uses) — off
// means skip makes no sound at all, not a fallback pop.
export function playSkipDrop(seed, scale, rateHz = 0.55){
  if(!surfaceNoiseActive() || !S.char.scratch) return;
  startBuffer(sr => skipScratchSamples(sr, seed, rateHz));
  hapticTick();
  if(scale > 0) startBuffer(sr => skipDropHissSamples(sr, seed, scale, rateHz));
}

/* ================= §2: shrink-wrap peel's own crinkle =================
   A short, high-passed noise burst with no tonal body at all -- reuses
   crackleSamples() (already exactly that shape: raw random impulses, no
   lowpass stage) rather than a new generator. Not gated by the Surface
   Noise setting -- the shrink-wrap crinkle is its own, separate ceremony
   moment (§2), not "surface noise" itself -- only by Pure mode, per the
   doc's own shared principle for all five features ("Pure mode turns all
   of it off. Pure means untouched."). `intensity` (0..1, driven by the
   caller's own drag velocity) scales how busy and how loud a given burst
   sounds, so a fast tear crinkles more than a slow one. */
export function crinkleBurstSamples(sampleRate, seed, intensity = 0.5){
  const clamped = Math.max(0, Math.min(1, intensity));
  const durSec = 0.08 + 0.05 * clamped;
  const perSecond = 55 + 150 * clamped;
  const levelDb = -32 + 9 * clamped;
  return crackleSamples(sampleRate, durSec, seed, levelDb, perSecond);
}

export function playCrinkleBurst(seed, intensity = 0.5){
  if(S.mode === 'pure') return;
  startBuffer(sr => crinkleBurstSamples(sr, seed, intensity));
}

/* ================= §3: needle-lift skipping's own music-only fade =================
   Every Surface Noise sound above joins at S.nodes.wobble; the track's own
   source passes through S.nodes.trackGain first (audio/engine.js's
   routeSource()) so a skip can duck *just the music* over SKIP_FADE_MS
   without also ducking the scuff/pop/hiss playing alongside it. */

export const SKIP_LIFT_MS = 120;
export const SKIP_AIR_MS = 250;
export const SKIP_FADE_MS = 80;

export function fadeMusicTo(value, ms){
  const g = S.nodes && S.nodes.trackGain, ctx = S.ctx;
  if(!g || !ctx) return;
  const now = ctx.currentTime, end = now + Math.max(0, ms) / 1000;
  try{
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(value, end);
  }catch(_e){} // context closed/node disconnected -- expected, not logged
}

// PL1 (docs/19_PLAYER.md): fadeMusicTo()'s own counterpart for a start that
// doesn't happen "now" -- a needle-drop/lead-in (startSource()'s own
// leadInSec) schedules the actual music start at a future context time,
// and the lead-in noise's envelope on this same bus (startBuffer(), above)
// never touches trackGain at all. Without this, trackGain would stay
// wherever the previous track's stop left it (usually 0) -- a new album
// picked while one is already playing, or paused, with surface noise on,
// would play silence once the lead-in finished. cancelScheduledValues/setValueAtTime
// are both anchored at `when`, not "now", so a fade-out already ramping
// toward 0 earlier in the same tick is left alone right up to the moment
// the new source actually starts.
export function fadeMusicInAt(when, ms){
  const g = S.nodes && S.nodes.trackGain, ctx = S.ctx;
  if(!g || !ctx) return;
  try{
    g.gain.cancelScheduledValues(when);
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(1, when + Math.max(0, ms) / 1000);
  }catch(_e){} // context closed/node disconnected -- expected, not logged
}
