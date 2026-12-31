// VQ1 (docs/79_VIDEO_QUALITY.md): a share video made a frame at a time, and
// the MP4 it goes in.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { writeMp4 } from '../../src/share/mp4.js';
import { videoPlan, encodeClip, VIDEO_BITRATE } from '../../src/share/video-file.js';

// {name: [box, ...]} for every box in `bytes`, looking inside the ones that hold others
const HOLDS = ['moov', 'trak', 'edts', 'mdia', 'minf', 'dinf', 'stbl'];
function boxes(bytes, out = {}, from = 0, to = bytes.length){
  const v = new DataView(bytes.buffer, bytes.byteOffset);
  while(from < to){
    const size = v.getUint32(from), name = String.fromCharCode(...bytes.subarray(from + 4, from + 8));
    assert.ok(size >= 8 && from + size <= to, name + ' stays inside its parent');
    (out[name] ||= []).push({ at: from, body: bytes.subarray(from + 8, from + size) });
    if(HOLDS.includes(name)) boxes(bytes, out, from + 8, from + size);
    from += size;
  }
  return out;
}
const words = b => Array.from({ length: Math.floor(b.length / 4) }, (_, i) => new DataView(b.buffer, b.byteOffset).getUint32(i * 4));
const join = parts => Uint8Array.from(parts.flatMap(p => [...p]));

const video = (n, at = i => i) => ({ description: Uint8Array.of(1, 100, 0, 42), fps: 60, samples: Array.from({ length: n }, (_, i) => ({ data: new Uint8Array(3 + i % 5).fill(i), at: Math.round(at(i) * 1e6 / 60), key: i % 120 === 0 })) });
const audio = n => ({ rate: 48000, channels: 2, bitrate: 192000, samples: Array.from({ length: n }, (_, i) => ({ data: new Uint8Array(2 + i % 3).fill(200 + i % 50) })) });

test('writeMp4: every sample is where the index says, with the index first', () => {
  const v = video(150), a = audio(117), file = join(writeMp4({ width: 1080, height: 1920, video: v, audio: a })), b = boxes(file);
  assert.deepEqual(Object.keys(b).slice(0, 2), ['ftyp', 'moov']);
  assert.ok(b.moov[0].at < b.mdat[0].at);
  [v, a].forEach((t, k) => {
    const sizes = words(b.stsz[k].body).slice(3), starts = words(b.stco[k].body).slice(2), groups = words(b.stsc[k].body).slice(2);
    let n = 0;
    starts.forEach((at, c) => {
      let per = 0;
      for(let g = 0; g < groups.length; g += 3) if(groups[g] <= c + 1) per = groups[g + 1];
      for(let i = 0; i < per; i++, n++){ assert.deepEqual([...file.subarray(at, at + sizes[n])], [...t.samples[n].data]); at += sizes[n]; }
    });
    assert.equal(n, t.samples.length);
  });
  assert.deepEqual(words(b.stss[0].body).slice(1), [2, 1, 121]);
  assert.deepEqual(words(b.stts[0].body).slice(1), [1, 150, 1500]);
  assert.equal(b.ctts, undefined, 'in order, so nothing to say'); assert.equal(b.edts, undefined);
});

// Ken, 2026-12-30: "the sound is not attaching to the video". Safari's
// encoder describes AAC in a wrapper of its own, which made the track one
// that nothing could play.
test('writeMp4: the sound says what it is in the two bytes players look for', () => {
  const said = (rate, channels) => {
    const { body } = boxes(join(writeMp4({ width: 2, height: 2, video: video(1), audio: { ...audio(1), rate, channels } }))).stsd[1];
    const at = body.findIndex((b, i) => b === 5 && body[i + 1] === 2 && body[i + 4] === 6);
    return [...body.subarray(at + 2, at + 4)];
  };
  assert.deepEqual(said(48000, 2), [0x11, 0x90]);
  assert.deepEqual(said(44100, 1), [0x12, 0x08]);
});

test('writeMp4: frames encoded out of order still show in order; no sound, no sound track', () => {
  // I P B B P B B: shown 0 3 1 2 6 4 5
  const order = [0, 3, 1, 2, 6, 4, 5], b = boxes(join(writeMp4({ width: 1080, height: 1080, video: video(7, i => order[i]), audio: null })));
  const table = words(b.ctts[0].body).slice(2), offsets = [];
  for(let i = 0; i < table.length; i += 2) for(let n = 0; n < table[i]; n++) offsets.push(table[i + 1]);
  const late = words(b.elst[0].body)[3];
  assert.deepEqual(offsets.map((o, i) => (i * 1500 + o - late) / 1500), order);
  assert.equal(b.trak.length, 1);
});

const fake = { closed: 0, frames: [], failAt: -1, drop: false };
class Encoder {
  static async isConfigSupported(c){ return { supported: fake.can(c) }; }
  constructor(h){ this.h = h; this.encodeQueueSize = 0; this.state = 'configured'; }
  configure(c){ this.c = c; }
  encode(f, o){
    fake.frames.push([f.timestamp, o && o.keyFrame]);
    if(fake.failAt === fake.frames.length) return this.h.error(new Error('hardware'));
    this.encodeQueueSize++;
    const made = this.c.sampleRate ? (fake.mute ? 0 : Math.ceil(f.numberOfFrames / 1024)) : fake.drop && !f.timestamp ? 0 : 1;
    setTimeout(() => { this.encodeQueueSize--; for(let i = 0; i < made; i++) this.h.output({ byteLength: 4, timestamp: f.timestamp, type: o && o.keyFrame ? 'key' : 'delta', copyTo(d){ d.fill(7); } }, { decoderConfig: { description: Uint8Array.of(1, 2, 3).buffer, colorSpace: {} } }); }, 0);
  }
  async flush(){ while(this.encodeQueueSize) await new Promise(r => setTimeout(r, 1)); }
  close(){ this.state = 'closed'; fake.closed++; }
}
class Frame { constructor(a, o){ Object.assign(this, o || a); } close(){} }
let hidden = null;
function browser(can = () => true){
  Object.assign(fake, { can, frames: [], closed: 0, failAt: -1, drop: false, mute: false });
  Object.assign(globalThis, { VideoEncoder: Encoder, AudioEncoder: Encoder, VideoFrame: Frame, AudioData: Frame,
    document: { visibilityState: 'visible', addEventListener: (_t, fn) => { hidden = fn; }, removeEventListener: () => { hidden = null; } } });
}
afterEach(() => { ['VideoEncoder', 'AudioEncoder', 'VideoFrame', 'AudioData', 'document'].forEach(k => { delete globalThis[k]; }); });
const sound = { sampleRate: 48000, numberOfChannels: 2, length: 60000, getChannelData: () => new Float32Array(60000) };
const clip = { drawn: [], draw(_c, ms){ this.drawn.push(ms); } }, size = { width: 1080, height: 1920, clip };
const canvas = { getContext: () => ({}) };

test('videoPlan: 60 a second, 30 where that is too much, and null where it can’t', async () => {
  browser();
  const plan = await videoPlan({ ...size, sound });
  assert.deepEqual([plan.video.framerate, plan.video.bitrate, plan.audio.codec], [60, VIDEO_BITRATE, 'mp4a.40.2']);
  assert.equal((await videoPlan(size)).audio, null);
  assert.equal((await videoPlan({ ...size, clip: { bitsPerSecond: 9 } })).video.bitrate, 9);
  browser(c => c.framerate !== 60);
  assert.equal((await videoPlan(size)).video.framerate, 30);
  browser(c => !c.sampleRate);
  assert.equal(await videoPlan({ ...size, sound }), null, 'no sound encoder: the recorder can still do it');
  assert.ok(await videoPlan(size));
  assert.equal(await videoPlan(size, {}), null);
});

test('encodeClip: every frame at its own moment, none late or missing', async () => {
  browser();
  clip.drawn = [];
  const seen = [], out = await encodeClip({ canvas, clip, seconds: 3, plan: await videoPlan({ ...size, sound }), sound, onProgress: p => seen.push(p) });
  assert.equal(out.type, 'video/mp4');
  assert.equal(clip.drawn.length, 180);
  assert.ok(clip.drawn.every((ms, i) => Math.abs(ms - i * 1000 / 60) < 1e-6));
  assert.deepEqual(fake.frames.filter(f => f[1]).map(f => f[0]), [0, 2000000]);
  assert.ok(seen.length && seen.every(p => p < 1));
  const b = boxes(new Uint8Array(await out.blob.arrayBuffer()));
  assert.equal(b.trak.length, 2);
  assert.equal(fake.closed, 2); assert.equal(hidden, null);
});

test('encodeClip: stops when told, when the app is left, and when the encoder gives up', async () => {
  browser();
  const plan = await videoPlan(size), make = more => encodeClip({ canvas, clip, seconds: 3, plan, ...more });
  const ctl = new AbortController(), stopped = make({ signal: ctl.signal });
  ctl.abort();
  await assert.rejects(stopped, { name: 'AbortError' });
  const leaving = make();
  globalThis.document.visibilityState = 'hidden'; hidden();
  await assert.rejects(leaving, { name: 'LeftError' });
  browser(); fake.failAt = 20;
  await assert.rejects(make(), { name: 'EncodeError' });
  browser(); fake.drop = true;
  await assert.rejects(make(), { name: 'EncodeError' }, 'a missing frame is not a video');
  assert.equal(fake.closed, 1); assert.equal(hidden, null);
  browser(); fake.mute = true;
  await assert.rejects(encodeClip({ canvas, clip, seconds: 1, plan: await videoPlan({ ...size, sound }), sound }), { name: 'EncodeError' }, 'nor is one that lost its song');
});
