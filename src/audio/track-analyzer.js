/* ================= a track's analysis, a piece at a time ==================
   LM1 (docs/66_LONG_TRACK_MEMORY.md). The same loudness, true peak,
   clipping count and hook measureTrack() and detectHook() give for a whole
   decoded track, built from the track handed over in pieces of a few
   seconds each. Nothing here holds more than the pieces in flight plus
   small running totals, and, for the hook, the 11 kHz mono copy the hook
   search itself needs (about 40 MB for 15 minutes, where the whole-track
   path held a float64 copy of every channel, twice over).

   Pure, zero-DOM leaf: audio/analysis-worker.js runs it off the main
   thread, analysis-client.js runs it directly when there is no Worker.
   tests/unit/track-analyzer.test.js checks it against the whole-track
   functions on the same signal. */
import {
  kWeightCoeffs, meanSquareToLufs, gatedLoudness, truePeakPhases, linearToDb,
  peakToLoudnessRatio, BLOCK_SEC, STEP_SEC, TRUE_PEAK_VERSION,
} from './loudness.js';
import { computeChromaFrames, findRepeatedSegment } from './hook.js';

const CLIP_THRESHOLD = 0.999, CLIP_MIN_RUN = 3;      // countClippingRuns()'s defaults
const HOOK_RATE = 11025, HOOK_MIN_SEC = 8;           // detectHook()'s defaults

function biquadState(){ return { x1: 0, x2: 0, y1: 0, y2: 0 }; }
function biquadStep(c, st, xi){
  const yi = c.b0 * xi + c.b1 * st.x1 + c.b2 * st.x2 - c.a1 * st.y1 - c.a2 * st.y2;
  st.x2 = st.x1; st.x1 = xi; st.y2 = st.y1; st.y1 = yi;
  return yi;
}

export function createTrackAnalyzer(sampleRate, channelCount, opts = {}){
  const nCh = Math.max(1, channelCount | 0);
  const coeffs = kWeightCoeffs(sampleRate);
  const blockFrames = Math.round(BLOCK_SEC * sampleRate);
  const stepFrames = Math.round(STEP_SEC * sampleRate);
  const k = Array.from({ length: nCh }, () => ({ s1: biquadState(), s2: biquadState() }));
  // loudness: every 400 ms block still open (blocks start each 100 ms)
  const open = [];          // { start, sum }
  const blocks = [];
  let totalSq = 0;
  // true peak: per channel, the samples the 8-tap filter still needs
  const phases = truePeakPhases();
  const tp = Array.from({ length: nCh }, () => ({ buf: new Float32Array(0), base: 0, next: 0 }));
  let peak = 0;
  // clipping: the run each channel is in
  const runs = new Array(nCh).fill(0);
  let clipRuns = 0;
  // hook: the 11 kHz mono copy, built as samples arrive
  const hookRate = opts.targetRate || HOOK_RATE;
  const ratio = sampleRate / hookRate;
  let hookOut = new Float32Array(1 << 16), hookLen = 0;
  let monoPrev = 0;                    // the last mono sample of the previous piece
  let n = 0;                           // samples per channel so far

  function pushHook(mono, at){
    // out[i] needs mono[floor(i*ratio)] and the sample after it
    for(;;){
      const srcPos = hookLen * ratio;
      const i0 = Math.floor(srcPos);
      if(i0 + 1 > at + mono.length - 1) return;   // wait for the next piece (or finish)
      const v0 = i0 < at ? monoPrev : mono[i0 - at];
      const v1 = mono[i0 + 1 - at];
      const frac = srcPos - i0;
      appendHook(v0 * (1 - frac) + v1 * frac);
    }
  }
  function appendHook(v){
    if(hookLen === hookOut.length){
      const bigger = new Float32Array(hookOut.length * 2);
      bigger.set(hookOut); hookOut = bigger;
    }
    hookOut[hookLen++] = v;
  }

  function truePeakRun(state, final, len){
    const b = state.buf, base = state.base;
    const last = final ? len - 2 : base + b.length - 5;   // the filter reads 4 samples ahead
    for(let i = state.next; i <= last; i++){
      for(const phase of phases){
        let val = 0;
        for(let j = 0; j < phase.offsets.length; j++){
          const idx = Math.min(len - 1, Math.max(0, i + phase.offsets[j]));
          val += b[idx - base] * phase.coeffs[j];
        }
        const a = Math.abs(val);
        if(a > peak) peak = a;
      }
    }
    if(last + 1 > state.next) state.next = last + 1;
  }

  function push(channels){
    if(!channels || !channels.length) return;
    const len = channels[0].length;
    if(!len) return;
    // the whole-track functions only read channels.length channels
    const chans = channels.slice(0, nCh);
    // true peak and clipping, per channel
    for(let c = 0; c < chans.length; c++){
      const ch = chans[c];
      const st = tp[c];
      // keep the 3 samples before st.next and everything after it
      const keepFrom = Math.max(0, st.next - 3);
      const kept = st.buf.subarray(keepFrom - st.base);
      const buf = new Float32Array(kept.length + len);
      buf.set(kept); buf.set(ch, kept.length);
      st.buf = buf; st.base = keepFrom;
      for(let i = 0; i < len; i++){
        const a = Math.abs(ch[i]);
        if(a > peak) peak = a;
        if(a >= CLIP_THRESHOLD) runs[c]++;
        else { if(runs[c] >= CLIP_MIN_RUN) clipRuns++; runs[c] = 0; }
      }
      truePeakRun(st, false, Infinity);
    }
    // loudness and the hook's mono mix, sample by sample
    const mono = new Float32Array(len);
    for(let i = 0; i < len; i++){
      const at = n + i;
      if(at % stepFrames === 0) open.push({ start: at, sum: 0 });
      let sq = 0;
      for(let c = 0; c < chans.length; c++){
        const x = chans[c][i];
        const w = biquadStep(coeffs.stage2, k[c].s2, biquadStep(coeffs.stage1, k[c].s1, x));
        sq += w * w;
      }
      totalSq += sq;
      for(const b of open) b.sum += sq;
      while(open.length && at - open[0].start + 1 === blockFrames){
        const b = open.shift();
        blocks.push(b.sum / (blockFrames * chans.length));
      }
    }
    for(let c = 0; c < chans.length; c++){
      const ch = chans[c];
      for(let i = 0; i < len; i++) mono[i] += ch[i];
    }
    if(chans.length > 1) for(let i = 0; i < len; i++) mono[i] /= chans.length;
    pushHook(mono, n);
    monoPrev = mono[len - 1];
    n += len;
  }

  function finish(){
    if(!n) return { loudness: { lufs: -Infinity, truePeakDb: -Infinity, clipRuns: 0, plr: null, measured: true, truePeakVersion: TRUE_PEAK_VERSION }, hook: null };
    for(let c = 0; c < nCh; c++){
      if(runs[c] >= CLIP_MIN_RUN) clipRuns++;
      truePeakRun(tp[c], true, n);
      tp[c].buf = new Float32Array(0);
    }
    const lufs = n < blockFrames ? meanSquareToLufs(totalSq / (n * nCh)) : gatedLoudness(blocks);
    const truePeakDb = peak > 0 ? linearToDb(peak) : -Infinity;
    const loudness = { lufs, truePeakDb, clipRuns, plr: peakToLoudnessRatio(truePeakDb, lufs), measured: true, truePeakVersion: TRUE_PEAK_VERSION };
    // the resample's last output samples read past the end: the end
    // sample stands in, as resampleLinear() clamps it
    const outLen = sampleRate === hookRate ? n : Math.max(1, Math.floor(n / ratio));
    while(hookLen < outLen){
      const srcPos = hookLen * ratio;
      const i0 = Math.floor(srcPos);
      const frac = srcPos - i0;
      appendHook(monoPrev * (1 - frac) + monoPrev * frac);
    }
    const minSec = opts.minSec != null ? opts.minSec : HOOK_MIN_SEC;
    let hook = null;
    if(n / sampleRate >= minSec * 2 && outLen / hookRate >= minSec * 2){
      const { frames, hopSec } = computeChromaFrames(hookOut.subarray(0, outLen), hookRate, opts);
      const seg = findRepeatedSegment(frames, hopSec, opts);
      if(seg) hook = { hookStart: seg.startSec, hookEnd: seg.endSec };
    }
    hookOut = null;
    return { loudness, hook };
  }

  return { push, finish };
}
