// docs/15_SURFACE_NOISE.md §1: the Surface Noise generators.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  releaseSeed, noiseFloorScale, hissSamples, crackleSamples, popSamples,
  rotationWobble, leadInSamples, runoutNoiseSamples, underMusicSamples,
  needleDropSamples, needleLiftSamples,
  startLeadIn, startRunoutNoise, startUnderMusicBed, playNeedleDrop, playNeedleLift,
  skipDropHissSamples, skipScratchSamples, playSkipDrop, fadeMusicTo, fadeMusicInAt,
  SKIP_DROP_HISS_SEC, SKIP_SCRATCH_RISE_SEC, SKIP_SCRATCH_CUT_SEC, SKIP_LIFT_MS, SKIP_AIR_MS, SKIP_FADE_MS,
  crinkleBurstSamples, playCrinkleBurst,
  LEAD_IN_SEC, SEVEN_INCH_LEAD_IN_SEC, leadInSecFor,
  vinylCrackleSamples, underMusicCrackle, UNDER_TICKS_SEC, UNDER_POPS_SEC,
  grooveRumbleSamples, leadInCrackle, edgeSilenceSec, gapNoiseSamples, startGapNoise, NEEDLE_DROP_SEC, GAP_MIN_SEC,
} from '../../src/audio/surface-noise.js';
import { S } from '../../src/state.js';

const SR = 8000;

test('releaseSeed is the same for the same release+side, different for a different one', () => {
  assert.equal(releaseSeed('abc', 'A'), releaseSeed('abc', 'A'));
  assert.notEqual(releaseSeed('abc', 'A'), releaseSeed('abc', 'B'));
  assert.notEqual(releaseSeed('abc', 'A'), releaseSeed('xyz', 'A'));
  assert.ok(releaseSeed('abc', 'A') > 0);
});

test('noiseFloorScale: Off is always silent; Well-loved is louder than Subtle; a cleaner pressing is quieter', () => {
  assert.equal(noiseFloorScale('off', 1), 0);
  assert.ok(noiseFloorScale('well-loved', 1) > noiseFloorScale('subtle', 1));
  assert.ok(noiseFloorScale('subtle', 3) < noiseFloorScale('subtle', 1));
  assert.ok(noiseFloorScale('well-loved', 3) <= noiseFloorScale('well-loved', 1));
});

// AU9 (docs/16_AUDIO.md §5): "cleaner in Vinyl for 45s" -- the surface-noise
// floor scales ×0.8, and the lead-in is shorter.
test('noiseFloorScale: a 45 is quieter than a 33⅓ by exactly ×0.8, default unchanged', () => {
  const at33 = noiseFloorScale('subtle', 1);
  const at45 = noiseFloorScale('subtle', 1, undefined, true);
  assert.ok(Math.abs(at45 - at33 * 0.8) < 1e-9);
  assert.equal(noiseFloorScale('subtle', 1, undefined, false), at33, 'false is the same as omitting the argument');
  assert.equal(noiseFloorScale('off', 1, undefined, true), 0, 'still silent when Off, regardless of rpm');
});

test('leadInSecFor: a 7" gets the shorter lead-in, a 12" keeps the original', () => {
  assert.equal(leadInSecFor('7"'), SEVEN_INCH_LEAD_IN_SEC);
  assert.equal(leadInSecFor('12"'), LEAD_IN_SEC);
  assert.ok(SEVEN_INCH_LEAD_IN_SEC < LEAD_IN_SEC);
});

test('hiss/crackle/pop samples are as long as asked, and silent for zero duration', () => {
  assert.equal(hissSamples(SR, 1, 1).length, SR);
  assert.equal(hissSamples(SR, 0, 1).length, 0);
  assert.equal(crackleSamples(SR, 1, 1).length, SR);
  assert.equal(popSamples(SR, 1, 1).length, SR);
});

test('the same seed gives the same hiss/crackle, a different seed a different one', () => {
  const a = hissSamples(SR, 0.5, 7), b = hissSamples(SR, 0.5, 7), c = hissSamples(SR, 0.5, 9);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  const ca = crackleSamples(SR, 0.5, 7), cb = crackleSamples(SR, 0.5, 7), cc = crackleSamples(SR, 0.5, 9);
  assert.deepEqual(ca, cb);
  assert.notDeepEqual(ca, cc);
});

test('a louder levelDb produces a louder hiss', () => {
  const quiet = hissSamples(SR, 1, 3, -60);
  const loud = hissSamples(SR, 1, 3, -30);
  const peak = s => Math.max(...Array.from(s, Math.abs));
  assert.ok(peak(loud) > peak(quiet));
});

test('rotationWobble oscillates around 1, scaled slower by a lower rateHz', () => {
  const fast = rotationWobble(SR, SR, 0.55);
  const slow = rotationWobble(SR, SR, 0.2);
  assert.ok(Math.max(...fast) > 1 && Math.min(...fast) < 1);
  // half a second in, the slower rotation has moved less far from 1 than the faster one
  assert.ok(Math.abs(slow[SR/2] - 1) < Math.abs(fast[SR/2] - 1));
});

test('leadInSamples is silent (and still the right length) with scale 0, fades in from silence otherwise', () => {
  const silent = leadInSamples(SR, 2, 7, 0);
  assert.equal(silent.length, Math.floor(SR * 2));
  assert.ok(silent.every(x => x === 0));
  const s = leadInSamples(SR, 2, 7, 1);
  assert.equal(Math.abs(s[0]), 0);
  const early = Math.max(...Array.from(s.slice(0, 50), Math.abs));
  const mid = Math.max(...Array.from(s.slice(SR, SR + 50), Math.abs));
  assert.ok(early < mid);
  // and fades back down over its own tail, for the crossfade into track 1
  const late = Math.max(...Array.from(s.slice(-50), Math.abs));
  assert.ok(late < mid);
});

test('runoutNoiseSamples and underMusicSamples are deterministic and the right length', () => {
  assert.equal(runoutNoiseSamples(SR, 3, 7, 1).length, Math.floor(SR * 3));
  assert.deepEqual(runoutNoiseSamples(SR, 1, 7, 1), runoutNoiseSamples(SR, 1, 7, 1));
  assert.equal(underMusicSamples(SR, 2, 7).length, Math.floor(SR * 2));
});

test('needleDropSamples/needleLiftSamples are short, non-empty and decay toward silence', () => {
  const drop = needleDropSamples(SR), lift = needleLiftSamples(SR);
  assert.ok(drop.length > 0 && lift.length > 0);
  const peak = s => Math.max(...Array.from(s, Math.abs));
  assert.ok(peak(drop) > 0 && peak(lift) > 0);
  const tail = s => Math.max(...Array.from(s.slice(-10), Math.abs));
  assert.ok(tail(drop) < peak(drop));
  assert.ok(tail(lift) < peak(lift));
});

test('every runtime starter is a safe no-op without an audio graph, or in Pure/Off', () => {
  S.ctx = null; S.nodes = null;
  startLeadIn(1, 7, 1).stop();
  startRunoutNoise(1, 7, 1).stop();
  startUnderMusicBed(7, 1).stop();
  playNeedleDrop();
  playNeedleLift();

  S.ctx = {}; S.nodes = { wobble: {} }; S.mode = 'pure'; S.surfaceNoise = 'subtle';
  startLeadIn(1, 7, 1).stop();
  playNeedleDrop();

  S.mode = 'vinyl'; S.surfaceNoise = 'off';
  startRunoutNoise(1, 7, 1).stop();
  playNeedleLift();

  S.ctx = null; S.nodes = null; S.mode = 'vinyl'; S.surfaceNoise = 'subtle';
});

test('startUnderMusicBed is a no-op when the setting itself is off, even with a scale', () => {
  S.surfaceNoiseUnderMusic = false;
  assert.doesNotThrow(() => startUnderMusicBed(7, 1).stop());
});

/* ================= docs/15_SURFACE_NOISE.md §3: needle-lift skipping ================= */

test('skipDropHissSamples is the §3-specified ~400ms, silent at scale 0, deterministic by seed', () => {
  assert.equal(SKIP_DROP_HISS_SEC, 0.4);
  const silent = skipDropHissSamples(SR, 7, 0);
  assert.equal(silent.length, Math.floor(SR * SKIP_DROP_HISS_SEC));
  assert.ok(silent.every(x => x === 0));
  const a = skipDropHissSamples(SR, 7, 1), b = skipDropHissSamples(SR, 7, 1), c = skipDropHissSamples(SR, 9, 1);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  const peak = s => Math.max(...Array.from(s, Math.abs));
  assert.ok(peak(a) > 0);
});

test('§3 timing constants match the spec\'s own "total <= ~900ms" sequence', () => {
  assert.equal(SKIP_LIFT_MS, 120);
  assert.equal(SKIP_AIR_MS, 250);
  assert.equal(SKIP_FADE_MS, 80);
  assert.ok(SKIP_LIFT_MS + SKIP_AIR_MS + SKIP_FADE_MS * 2 <= 900);
});

test('skipScratchSamples rises then cuts off abruptly, deterministic by seed, non-empty', () => {
  const totalSec = SKIP_SCRATCH_RISE_SEC + SKIP_SCRATCH_CUT_SEC;
  const a = skipScratchSamples(SR, 7), b = skipScratchSamples(SR, 7), c = skipScratchSamples(SR, 9);
  assert.equal(a.length, Math.floor(SR * totalSec));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  const peak = s => Math.max(...Array.from(s, Math.abs));
  assert.equal(Math.abs(a[0]), 0, 'starts at silence, not a click');
  assert.ok(peak(a.slice(0, Math.floor(SR * 0.05))) < peak(a), 'quiet at the very start, louder as it rises');
  // cuts off hard over its last SKIP_SCRATCH_CUT_SEC rather than ringing out
  assert.ok(Math.abs(a[a.length - 1]) < peak(a) * 0.1);
});

test('playSkipDrop plays the scratch regardless of scale, but the hiss layer only when scale > 0', () => {
  S.ctx = null; S.nodes = null;
  assert.doesNotThrow(() => playSkipDrop(7, 0));   // no audio graph -- must not throw
  S.ctx = {}; S.nodes = { wobble: {} }; S.mode = 'vinyl'; S.surfaceNoise = 'subtle';
  assert.doesNotThrow(() => playSkipDrop(7, 0));    // scale 0: scratch only, no hiss buffer to start
  assert.doesNotThrow(() => playSkipDrop(7, 1));    // scale > 0: scratch + hiss
  S.ctx = null; S.nodes = null; S.surfaceNoise = 'subtle';
});

test('playSkipDrop plays the scratch when S.char.scratch is on, and is silent (no fallback sound) when off', () => {
  S.ctx = {}; S.nodes = { wobble: {} }; S.mode = 'vinyl'; S.surfaceNoise = 'subtle';
  const startCalls = [];
  S.ctx.sampleRate = SR;
  S.ctx.createBuffer = (_ch, len) => ({ getChannelData: () => new Float32Array(len) });
  S.ctx.createBufferSource = () => { startCalls.push(1); return { playbackRate:{}, connect(){ return this; }, start(){}, stop(){} }; };
  S.ctx.createGain = () => ({ connect(){ return this; }, gain:{ setValueAtTime(){}, linearRampToValueAtTime(){}, cancelScheduledValues(){}, value:1 } });
  S.ctx.currentTime = 0;
  S.char.scratch = true;
  playSkipDrop(7, 1);
  assert.ok(startCalls.length > 0, 'scratch on starts at least one buffer source');
  startCalls.length = 0;
  S.char.scratch = false;
  playSkipDrop(7, 1);
  assert.equal(startCalls.length, 0, 'scratch off starts nothing at all -- no fallback sound');
  S.char.scratch = true;
  S.ctx = null; S.nodes = null; S.surfaceNoise = 'subtle';
});

test('playSkipDrop is a no-op in Off/Pure, same as every other Surface Noise sound', () => {
  S.ctx = {}; S.nodes = { wobble: {} };
  S.mode = 'pure'; S.surfaceNoise = 'subtle';
  assert.doesNotThrow(() => playSkipDrop(7, 1));
  S.mode = 'vinyl'; S.surfaceNoise = 'off';
  assert.doesNotThrow(() => playSkipDrop(7, 1));
  S.ctx = null; S.nodes = null; S.mode = 'vinyl'; S.surfaceNoise = 'subtle';
});

test('fadeMusicTo is a safe no-op without a trackGain node, and ramps it when one exists', () => {
  S.ctx = null; S.nodes = null;
  assert.doesNotThrow(() => fadeMusicTo(0, 80));

  const sets = [];
  S.ctx = { currentTime: 10 };
  S.nodes = {
    trackGain: {
      gain: {
        value: 1,
        cancelScheduledValues(t){ sets.push(['cancel', t]); },
        setValueAtTime(v, t){ sets.push(['set', v, t]); },
        linearRampToValueAtTime(v, t){ sets.push(['ramp', v, t]); },
      },
    },
  };
  fadeMusicTo(0, 80);
  assert.deepEqual(sets, [['cancel', 10], ['set', 1, 10], ['ramp', 0, 10.08]]);
  S.ctx = null; S.nodes = null;
});

// PL1 (docs/19_PLAYER.md, "the silent new album"): fadeMusicInAt() is
// fadeMusicTo()'s own counterpart for a start that doesn't happen "now" --
// it has to schedule from 0, anchored at the given future context time,
// not from whatever trackGain already holds "now", since trackGain is
// silent (0) for the whole lead-in and there's nothing to ramp from until
// the music itself actually starts.
test('fadeMusicInAt is a safe no-op without a trackGain node, and schedules a 0-to-1 ramp anchored at `when`', () => {
  S.ctx = null; S.nodes = null;
  assert.doesNotThrow(() => fadeMusicInAt(12, 10));

  const sets = [];
  S.ctx = { currentTime: 10 };
  S.nodes = {
    trackGain: {
      gain: {
        value: 0,
        cancelScheduledValues(t){ sets.push(['cancel', t]); },
        setValueAtTime(v, t){ sets.push(['set', v, t]); },
        linearRampToValueAtTime(v, t){ sets.push(['ramp', v, t]); },
      },
    },
  };
  // `when` (12) is in the future relative to currentTime (10) -- a 2s
  // lead-in, say -- and every scheduled point is anchored at or after
  // `when`, never at "now".
  fadeMusicInAt(12, 10);
  assert.deepEqual(sets, [['cancel', 12], ['set', 0, 12], ['ramp', 1, 12.01]]);
  S.ctx = null; S.nodes = null;
});

/* ================= docs/15_SURFACE_NOISE.md §2: shrink-wrap peel ================= */

test('crinkleBurstSamples is short, deterministic by seed, and louder/longer/denser at higher intensity', () => {
  const low = crinkleBurstSamples(SR, 7, 0);
  const high = crinkleBurstSamples(SR, 7, 1);
  assert.ok(low.length > 0 && high.length > 0);
  // intensity scales duration (0.08s..0.13s -- see the function's own constants)
  assert.ok(high.length > low.length);
  assert.ok(low.length >= Math.floor(SR * 0.08) - 1);
  assert.ok(high.length <= Math.floor(SR * 0.13) + 1);

  // same seed+intensity is deterministic; a different seed isn't
  const a = crinkleBurstSamples(SR, 7, 0.5), b = crinkleBurstSamples(SR, 7, 0.5), c = crinkleBurstSamples(SR, 9, 0.5);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);

  // a higher intensity is louder (levelDb scales from -32 to -23)
  const peak = s => Math.max(...Array.from(s, Math.abs));
  assert.ok(peak(crinkleBurstSamples(SR, 7, 1)) > peak(crinkleBurstSamples(SR, 7, 0)));

  // intensity is clamped to [0,1] -- an out-of-range value behaves like its clamped edge
  assert.deepEqual(crinkleBurstSamples(SR, 7, -5), crinkleBurstSamples(SR, 7, 0));
  assert.deepEqual(crinkleBurstSamples(SR, 7, 5), crinkleBurstSamples(SR, 7, 1));
});

test('playCrinkleBurst is a safe no-op without an audio graph, and a no-op in Pure', () => {
  S.ctx = null; S.nodes = null;
  assert.doesNotThrow(() => playCrinkleBurst(7, 0.5));

  S.ctx = {}; S.nodes = { wobble: {} }; S.mode = 'pure'; S.surfaceNoise = 'subtle';
  assert.doesNotThrow(() => playCrinkleBurst(7, 0.5));

  S.mode = 'vinyl';
  assert.doesNotThrow(() => playCrinkleBurst(7, 0.5));
  S.ctx = null; S.nodes = null; S.surfaceNoise = 'subtle';
});

/* ================= SN2 (Dec 19, 2026): "Under the music" is crackle, not hiss ================= */

const SR48 = 48000;
const peakDb = a => 20 * Math.log10(a.reduce((m, v) => Math.max(m, Math.abs(v)), 0));
const share = (a, f) => a.reduce((c, v) => c + (f(v) ? 1 : 0), 0) / a.length;
// tick onsets: a sample well above the floor after at least 5 ms of quiet
function onsets(a, thresh, sr){
  const out = []; let quiet = Infinity;
  for(let i = 0; i < a.length; i++){
    if(Math.abs(a[i]) > thresh){ if(quiet > sr * 0.005) out.push(i); quiet = 0; }
    else quiet++;
  }
  return out;
}

test('SN2: underMusicCrackle maps Subtle and Well-loved to the densities Ken heard; zero is silent', () => {
  const subtle = underMusicCrackle(0.55), loved = underMusicCrackle(1);
  assert.ok(Math.abs(subtle.perSecond - 4) < 0.2);
  assert.ok(Math.abs(subtle.levelDb - -52) < 0.1);
  assert.ok(Math.abs(subtle.popsPerMin - 6) < 0.3);
  assert.equal(loved.perSecond, 9);
  assert.equal(loved.levelDb, -48);
  assert.equal(loved.popsPerMin, 14);
  assert.equal(underMusicCrackle(0).perSecond, 0);
  assert.equal(underMusicCrackle(0).popsPerMin, 0);
  // a cleaner pressing is sparser and quieter than a standard one
  const clean = underMusicCrackle(0.3);
  assert.ok(clean.perSecond < subtle.perSecond && clean.levelDb < subtle.levelDb);
});

test('SN2: the bed is deterministic by seed and as long as asked', () => {
  assert.equal(underMusicSamples(SR48, 2, 7).length, SR48 * 2);
  assert.deepEqual(underMusicSamples(SR48, 1, 7, 0.55, 1), underMusicSamples(SR48, 1, 7, 0.55, 1));
  assert.notDeepEqual(underMusicSamples(SR48, 1, 7, 0.55, 1), underMusicSamples(SR48, 1, 8, 0.55, 1));
});

test('SN2: the bed is crackle, not hiss -- mostly silence between ticks, unlike the old hiss bed', () => {
  const bed = underMusicSamples(SR48, 8, 7, 0.55, 0.55);
  const hiss = hissSamples(SR48, 8, 7, -55);
  assert.ok(share(bed, v => Math.abs(v) < 1e-5) > 0.8, 'nearly all of the crackle bed is silent');
  assert.ok(share(hiss, v => Math.abs(v) < 1e-5) < 0.2, 'the hiss never is');
});

test('SN2: Subtle peaks stay faint under music, and Well-loved is busier and louder', () => {
  const subtle = underMusicSamples(SR48, 17, 7, 0.55, 0.55);
  const loved = underMusicSamples(SR48, 17, 7, 0.55, 1);
  assert.ok(peakDb(subtle) < -36 && peakDb(subtle) > -50, 'Subtle peaks ' + peakDb(subtle).toFixed(1));
  assert.ok(peakDb(loved) > peakDb(subtle));
  assert.ok(peakDb(loved) < -30, 'Well-loved peaks ' + peakDb(loved).toFixed(1));
  const thresh = Math.pow(10, -70 / 20);
  assert.ok(onsets(loved, thresh, SR48).length > onsets(subtle, thresh, SR48).length);
});

test('SN2: a scuff ticks once per revolution, so a slower platter spaces it wider', () => {
  const only = rate => vinylCrackleSamples(SR48, 30, 3, { perSecond: 0, popsPerMin: 0, scuffs: true, rateHz: rate, levelDb: -40 });
  const gaps = a => { const o = onsets(a, Math.pow(10, -70 / 20), SR48); return o.slice(1).map((x, i) => x - o[i]); };
  const rev = SR48 / 0.55;
  const near = gaps(only(0.55)).filter(g => Math.abs(g - rev) < rev * 0.02);
  assert.ok(near.length >= 2, 'consecutive scuff ticks about one revolution apart');
  const slowRev = SR48 / 0.4;
  assert.ok(gaps(only(0.4)).some(g => Math.abs(g - slowRev) < slowRev * 0.02));
});

test('SN2: the ticks-only and pops-only layers each leave the other part out', () => {
  const ticks = underMusicSamples(SR48, 17, 7, 0.55, 1, 'ticks');
  const pops = underMusicSamples(SR48, 17, 7, 0.55, 1, 'pops');
  const thresh = Math.pow(10, -70 / 20);
  assert.ok(onsets(ticks, thresh, SR48).length > 4 * onsets(pops, thresh, SR48).length);
  assert.ok(onsets(pops, thresh, SR48).length > 0);
});

test('SN2: startUnderMusicBed starts two looping layers of different lengths just after the call, and stop() before then starts none', async () => {
  const made = [];
  S.ctx = { sampleRate: 8000, currentTime: 0,
    createBuffer: (_ch, len) => ({ length: len, getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => { const src = { playbackRate: {}, connect(){ return this; }, start(){ made.push(src); }, stop(){} }; return src; },
    createGain: () => ({ connect(){ return this; }, disconnect(){}, gain: { setValueAtTime(){}, linearRampToValueAtTime(){}, cancelScheduledValues(){}, value: 1 } }),
  };
  S.nodes = { wobble: {} }; S.mode = 'vinyl'; S.surfaceNoise = 'subtle'; S.surfaceNoiseUnderMusic = true;
  const bed = startUnderMusicBed(7, 0.55);
  assert.equal(made.length, 0, 'nothing is built inside the call itself');
  await new Promise(r => setTimeout(r, 5));
  assert.equal(made.length, 2);
  assert.ok(made.every(s => s.loop === true));
  assert.deepEqual(made.map(s => s.buffer.length).sort((a, b) => a - b), [UNDER_POPS_SEC * 8000, UNDER_TICKS_SEC * 8000]);
  bed.stop(150);
  made.length = 0;
  startUnderMusicBed(7, 0.55).stop();
  await new Promise(r => setTimeout(r, 5));
  assert.equal(made.length, 0, 'stopped before it started: nothing plays');
  S.ctx = null; S.nodes = null; S.surfaceNoiseUnderMusic = false;
});

/* ================= SN4 (Dec 19, 2026): needle drop, lead-in and the gaps between songs ================= */

// energy above ~4 kHz: the sample-to-sample difference, which a hiss is
// full of and a low thud or rumble has almost none of
const hfShareQuiet = (a, thresh) => share(a.slice(1).map((v, i) => v - a[i]), d => Math.abs(d) < thresh);

test('SN4: the needle drop is a short low thud with the groove settling, not a pure tone', () => {
  const drop = needleDropSamples(SR48);
  assert.equal(drop.length, Math.floor(SR48 * NEEDLE_DROP_SEC));
  assert.deepEqual(drop, needleDropSamples(SR48));
  const peak = a => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const head = drop.slice(0, Math.floor(SR48 * 0.05)), tail = drop.slice(-Math.floor(SR48 * 0.05));
  assert.ok(peak(head) > 10 * peak(tail), 'loud at the landing, nearly gone by the end');
  assert.ok(peak(drop) <= 1);
  // not a sine: its zero crossings in the first 40 ms aren't evenly spaced
  const zc = []; for(let i = 1; i < SR48 * 0.04; i++) if((drop[i - 1] < 0) !== (drop[i] < 0)) zc.push(i);
  const gaps = zc.slice(1).map((z, i) => z - zc[i]);
  assert.ok(Math.max(...gaps) > 2 * Math.min(...gaps));
});

test('SN4: the lead-in is crackle over a low rumble, with no hiss, and busier than the bed', () => {
  const lead = leadInSamples(SR48, 3, 7, 0.55);
  assert.ok(hfShareQuiet(lead, 1e-5) > 0.8, 'between ticks the high end is silent');
  const oldHissy = hissSamples(SR48, 3, 7, -46);
  assert.ok(hfShareQuiet(oldHissy, 1e-5) < 0.2);
  const c = leadInCrackle(0.55), bed = underMusicCrackle(0.55);
  assert.ok(c.perSecond > bed.perSecond && c.levelDb > bed.levelDb);
  assert.ok(leadInSamples(SR48, 3, 7, 0).every(v => v === 0), 'scale 0 stays silent');
});

test('SN4: the groove rumble peaks where asked and is all low end', () => {
  const r = grooveRumbleSamples(SR48, 2, 3, -58);
  const pk = 20 * Math.log10(r.reduce((m, v) => Math.max(m, Math.abs(v)), 0));
  assert.ok(Math.abs(pk - -58) < 0.01);
  assert.ok(hfShareQuiet(r, 1e-4) > 0.99);
  assert.equal(grooveRumbleSamples(SR48, 0, 3).length, 0);
});

// a fake decoded track: `lead` seconds of silence, `body` of a tone, `tail` of silence
function fakeTrack({ lead = 0, body = 1, tail = 0, sr = 8000, delay = 0, padTail = 0 }){
  const n = Math.round((delay + lead + body + tail + padTail) * sr);
  const ch = new Float32Array(n);
  const from = Math.round((delay + lead) * sr), to = Math.round((delay + lead + body) * sr);
  for(let i = from; i < to; i++) ch[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / sr);
  return { gaplessDelaySec: delay, duration: lead + body + tail,
    buffer: { sampleRate: sr, length: n, duration: n / sr, numberOfChannels: 2, getChannelData: () => ch } };
}

test('SN4: edgeSilenceSec measures the silence a track already has at each end, within its trimmed audio', () => {
  const t = fakeTrack({ lead: 1.2, tail: 0.5 });
  assert.ok(Math.abs(edgeSilenceSec(t, 'start') - 1.2) <= 0.01);
  assert.ok(Math.abs(edgeSilenceSec(t, 'end') - 0.5) <= 0.01);
  const full = fakeTrack({});
  assert.equal(edgeSilenceSec(full, 'start'), 0, 'music right to the edge: no gap to fill');
  assert.equal(edgeSilenceSec(full, 'end'), 0);
  // the encoder's delay and padding aren't the song's silence
  const padded = fakeTrack({ lead: 0.3, delay: 0.05, padTail: 0.2 });
  assert.ok(Math.abs(edgeSilenceSec(padded, 'start') - 0.3) <= 0.01);
  assert.equal(edgeSilenceSec(padded, 'end'), 0);
  assert.ok(edgeSilenceSec(fakeTrack({ lead: 9 }), 'start') <= 6, 'capped at maxSec');
  assert.equal(edgeSilenceSec({}, 'start'), 0, 'no decoded audio: nothing');
});

test('SN4: the gap noise fades in and out over the gap, and is silent at scale 0', () => {
  const g = gapNoiseSamples(SR48, 2, 7, 0.55);
  assert.equal(g.length, SR48 * 2);
  assert.ok(Math.abs(g[0]) < 1e-9 && Math.abs(g[g.length - 1]) < 1e-9);
  assert.ok(g.some(v => v !== 0));
  assert.ok(gapNoiseSamples(SR48, 2, 7, 0).every(v => v === 0));
});

test('SN4: startGapNoise fills only silence that is already there, starting where the first song goes quiet', () => {
  const started = [];
  S.ctx = { sampleRate: 8000, currentTime: 0,
    createBuffer: (_ch, len) => ({ length: len, getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => { const src = { playbackRate: {}, connect(){ return this; }, start(w){ started.push({ when: w, len: src.buffer.length }); }, stop(){} }; return src; },
    createGain: () => ({ connect(){ return this; }, disconnect(){}, gain: { setValueAtTime(){}, linearRampToValueAtTime(){}, cancelScheduledValues(){}, value: 1 } }),
  };
  S.nodes = { wobble: {} }; S.mode = 'vinyl'; S.surfaceNoise = 'subtle'; S.surfaceNoiseUnderMusic = false;
  const cur = fakeTrack({ tail: 1.5 }), next = fakeTrack({ lead: 1 });
  startGapNoise(cur, next, 50, 1, 7, 0.55);
  assert.equal(started.length, 1);
  assert.ok(Math.abs(started[0].when - 48.5) <= 0.01, 'starts as the first song goes quiet');
  assert.ok(Math.abs(started[0].len / 8000 - 2.5) <= 0.02, 'and lasts until the next one begins');
  // a slowed record's silent seconds take longer in real time
  started.length = 0;
  startGapNoise(cur, next, 50, 0.5, 7, 0.55);
  assert.ok(Math.abs(started[0].len / 8000 - 5) <= 0.04);
  // nothing for a seamless join, with Under the music on, or with Surface Noise off
  started.length = 0;
  startGapNoise(fakeTrack({}), fakeTrack({ lead: GAP_MIN_SEC / 2 }), 50, 1, 7, 0.55);
  S.surfaceNoiseUnderMusic = true; startGapNoise(cur, next, 50, 1, 7, 0.55); S.surfaceNoiseUnderMusic = false;
  S.surfaceNoise = 'off'; startGapNoise(cur, next, 50, 1, 7, 0.55); S.surfaceNoise = 'subtle';
  startGapNoise(cur, next, 50, 1, 7, 0);
  assert.equal(started.length, 0);
  S.ctx = null; S.nodes = null;
});

test('MZF-1 rule 5: trackEdgeSilence stores both edges of the trimmed audio, to the millisecond', async () => {
  const { trackEdgeSilence, edgeSilenceOfSamples } = await import('../../src/audio/loudness.js');
  const sr = 1000;
  const ch = new Float32Array(10 * sr);
  for(let i = 2 * sr; i < 9 * sr; i++) ch[i] = 0.5;   // 2 s quiet, 7 s music, 1 s quiet
  assert.deepEqual(trackEdgeSilence([ch], sr, 0, 10), { headSilenceSec: 2, tailSilenceSec: 1 });
  assert.deepEqual(trackEdgeSilence([ch], sr, 1.5, 8), { headSilenceSec: 0.5, tailSilenceSec: 0.5 }, 'counted inside the gapless trim');
  assert.equal(edgeSilenceOfSamples([ch], sr, 0, ch.length, 'start', 1), 1, 'capped at maxSec');
  assert.equal(edgeSilenceOfSamples([], sr, 0, 0, 'start'), 0, 'no audio: nothing');
});
