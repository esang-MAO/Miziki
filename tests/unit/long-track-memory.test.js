// LM1/LM2 (docs/66_LONG_TRACK_MEMORY.md): long tracks without the extra
// whole-track copies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mp4Info } from '../../src/library/tags/mp4.js';
import { analyzeTrack, AnalysisStopped, PIECE_SEC } from '../../src/audio/analysis-client.js';
import { measureTrack } from '../../src/audio/loudness.js';

const ascii = s => Uint8Array.from(s, c => c.charCodeAt(0));
const u32 = n => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const cat = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for(const p of parts){ out.set(p, o); o += p.length; } return out; };

// an 'mp4a' AudioSampleEntry: size, type, 6 reserved, data ref index,
// 8 reserved, channel count, sample size, 4 more, rate (16.16)
function mp4aEntry(ch){
  const body = cat([new Uint8Array(6), new Uint8Array([0, 1]), new Uint8Array(8),
    new Uint8Array([0, ch]), new Uint8Array([0, 16]), new Uint8Array(4), u32(44100 << 16)]);
  return cat([u32(8 + body.length + 8), ascii('mp4a'), body, new Uint8Array(8)]);
}

test('LM2: an AAC file\'s channel count is read from its sample entry', () => {
  const pad = new Uint8Array(64);
  assert.equal(mp4Info(cat([pad, mp4aEntry(2), pad])).ch, 2);
  assert.equal(mp4Info(cat([pad, mp4aEntry(1), pad])).ch, 1);
  // a bare marker with no sample entry behind it gives none
  assert.equal(mp4Info(cat([pad, ascii('mp4a'), pad])).ch, undefined);
  assert.equal(mp4Info(cat([pad, ascii('mp4a'), pad])).codec, 'AAC');
});

test('LM1: with no Worker, the track is measured a piece at a time', async () => {
  const sr = 8000;
  const len = sr * PIECE_SEC * 2 + 123;
  const ch = [new Float32Array(len).map((_, i) => 0.4 * Math.sin(i / 7))];
  const got = await analyzeTrack(ch, sr);
  const want = measureTrack(ch, sr);
  assert.ok(Math.abs(got.loudness.lufs - want.lufs) < 1e-9);
  assert.equal(got.loudness.truePeakDb, want.truePeakDb);
});

test('LM1: music starting part way drops the measurement', async () => {
  const sr = 8000;
  const ch = [new Float32Array(sr * PIECE_SEC * 3)];
  let asked = 0;
  await assert.rejects(analyzeTrack(ch, sr, { shouldStop: () => ++asked > 1 }), AnalysisStopped);
  assert.equal(asked, 2);
});

test('LM1: no whole-track copy is made for the worker, and the heal pass stops for music', () => {
  const client = readFileSync(new URL('../../src/audio/analysis-client.js', import.meta.url), 'utf8');
  assert.doesNotMatch(client, /channels\.map\(c => c\.slice\(\)\)/);
  assert.match(client, /c\.slice\(at, Math\.min\(len, at \+ piece\)\)/);
  const thumbs = readFileSync(new URL('../../src/library/thumbs.js', import.meta.url), 'utf8');
  assert.match(thumbs, /analyzeTrack\(channels, buffer\.sampleRate, \{ shouldStop: \(\) => S\.playing \|\| S\.scrubbing \}\)/);
  assert.match(thumbs, /> DECODE_SOLO_BYTES\) releaseDecodedExceptCurrent\(\);/);
});
