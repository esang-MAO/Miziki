// LM1 (docs/66_LONG_TRACK_MEMORY.md): analysing a track a piece at a time
// gives what the whole-track functions give for the same samples.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrackAnalyzer } from '../../src/audio/track-analyzer.js';
import { measureTrack } from '../../src/audio/loudness.js';
import { detectHook } from '../../src/audio/hook.js';

// a deterministic test signal: a tune that repeats, some noise, a few
// clipped runs, and a quiet stretch for the gate to drop
function signal(sr, sec, chans){
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff - 0.5; };
  const n = Math.floor(sr * sec);
  const out = Array.from({ length: chans }, () => new Float32Array(n));
  const notes = [220, 277, 330, 440, 330, 277];
  for(let i = 0; i < n; i++){
    const t = i / sr;
    const f = notes[Math.floor((t % 3) / 0.5)];
    const quiet = t > sec * 0.4 && t < sec * 0.5 ? 0.01 : 1;
    for(let c = 0; c < chans; c++){
      let v = quiet * (0.5 * Math.sin(2 * Math.PI * f * t + c) + 0.05 * rnd());
      if(i % 40000 < 5) v = 1;            // a short clipped run now and then
      out[c][i] = v;
    }
  }
  return out;
}

function inPieces(chans, sr, sizes){
  const a = createTrackAnalyzer(sr, chans.length);
  let at = 0, k = 0;
  while(at < chans[0].length){
    const len = Math.min(sizes[k++ % sizes.length], chans[0].length - at);
    a.push(chans.map(ch => ch.slice(at, at + len)));
    at += len;
  }
  return a.finish();
}

const close = (a, b) => (a === b) || Math.abs(a - b) < 1e-9;
function assertSame(got, want){
  assert.ok(close(got.loudness.lufs, want.loudness.lufs), got.loudness.lufs + ' vs ' + want.loudness.lufs);
  assert.equal(got.loudness.truePeakDb, want.loudness.truePeakDb);
  assert.equal(got.loudness.clipRuns, want.loudness.clipRuns);
  assert.ok(close(got.loudness.plr, want.loudness.plr));
  assert.equal(got.loudness.truePeakVersion, want.loudness.truePeakVersion);
  assert.deepEqual(got.hook, want.hook);
}

for(const [sr, chans, sizes] of [[44100, 2, [44100 * 3]], [48000, 2, [12345, 1, 7, 99999]], [22050, 1, [4410]], [11025, 2, [1000, 3]]]){
  test(`pieces match the whole track at ${sr} Hz, ${chans} channel(s), pieces of ${sizes.join('/')}`, () => {
    const ch = signal(sr, 20, chans);
    const want = { loudness: measureTrack(ch, sr), hook: detectHook(ch, sr) };
    assert.ok(want.hook, 'the test signal has a hook to find');
    assert.ok(want.loudness.clipRuns > 0);
    assertSame(inPieces(ch, sr, sizes), want);
  });
}

test('a track shorter than one 400 ms block, and one sample', () => {
  for(const len of [1000, 1]){
    const ch = [new Float32Array(len).map((_, i) => Math.sin(i / 10) * 0.3)];
    const want = { loudness: measureTrack(ch, 44100), hook: detectHook(ch, 44100) };
    assertSame(inPieces(ch, 44100, [333]), want);
  }
});

test('silence and nothing at all', () => {
  const ch = [new Float32Array(44100), new Float32Array(44100)];
  const got = inPieces(ch, 44100, [5000]);
  assert.equal(got.loudness.lufs, measureTrack(ch, 44100).lufs);
  assert.equal(got.loudness.truePeakDb, -Infinity);
  const empty = createTrackAnalyzer(44100, 2).finish();
  assert.equal(empty.loudness.lufs, -Infinity);
  assert.equal(empty.hook, null);
});
