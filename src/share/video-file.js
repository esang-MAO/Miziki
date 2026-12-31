/* VQ1 (docs/79_VIDEO_QUALITY.md): makes a share video a frame at a time, with
   the phone's own H.264 encoder (WebCodecs), instead of recording the
   canvas as it plays. No frame is late or missing however busy the phone
   is, so it can be 60 a second and as sharp as the drawing.

   Where the browser can't (iOS before 26 with a song in it, some desktop
   browsers), spin-video.js's recordClip() still makes it. */
import { writeMp4 } from './mp4.js';
import { whileOpen } from './spin-video.js';

const SHAPES = [{ fps: 60, codec: 'avc1.64002A' }, { fps: 30, codec: 'avc1.640028' }];   // High profile; level 4.2 holds 1080 x 1920 at 60
export const VIDEO_BITRATE = 16000000;     // about what an iPhone's own camera gives 1080p at 60
const KEY_EVERY = 2;                       // seconds
const SOUND_BITRATES = [256000, 192000, 128000];
const WAITING = 4;                         // frames handed over and not yet encoded
const STUCK_MS = 15000;                    // an encoder that says nothing for this long isn't going to

const encodeError = why => Object.assign(new Error(why), { name: 'EncodeError' });
const pause = () => new Promise(r => setTimeout(r, 0));

async function supported(Encoder, configs){
  for(const c of configs){
    try{ if((await Encoder.isConfigSupported(c)).supported) return c; }
    catch(_e){} // a browser that throws on the question can't
  }
  return null;
}

// How this browser would make this clip, or null when it can't. `sound` is
// the finished AudioBuffer that goes in it, if there is one.
export async function videoPlan({ width, height, clip, sound }, g = globalThis){
  if(!g.VideoEncoder || !g.VideoFrame || (sound && !(g.AudioEncoder && g.AudioData))) return null;
  const video = await supported(g.VideoEncoder, SHAPES.map(({ fps, codec }) => ({ codec, width, height, framerate: fps,
    bitrate: clip.bitsPerSecond || VIDEO_BITRATE, latencyMode: 'quality', avc: { format: 'avc' } })));
  if(!video) return null;
  const audio = sound && await supported(g.AudioEncoder, SOUND_BITRATES.map(bitrate => ({ codec: 'mp4a.40.2', sampleRate: sound.sampleRate, numberOfChannels: 2, bitrate })));
  return sound && !audio ? null : { video, audio: audio || null };
}

const bytesOf = b => new Uint8Array(b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b.slice(0));

// an encoder that keeps what it makes: {encoder, samples, info, failed}
function collecting(Encoder, config){
  const got = { samples: [], info: null, failed: null, last: performance.now() };
  got.encoder = new Encoder({
    output(chunk, meta){
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      got.samples.push({ data, at: chunk.timestamp, key: chunk.type === 'key' });
      if(meta && meta.decoderConfig && !got.info) got.info = meta.decoderConfig;
      got.last = performance.now();
    },
    error(e){ got.failed = e; },
  });
  got.encoder.configure(config);
  return got;
}

async function encodeSound(sound, config){
  const got = collecting(globalThis.AudioEncoder, config), rate = sound.sampleRate, size = rate;
  const left = sound.getChannelData(0), right = sound.getChannelData(sound.numberOfChannels > 1 ? 1 : 0);
  try{
    for(let from = 0; from < sound.length; from += size){
      const n = Math.min(size, sound.length - from), data = new Float32Array(n * 2);
      data.set(left.subarray(from, from + n)); data.set(right.subarray(from, from + n), n);
      const piece = new globalThis.AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(from / rate * 1e6), data });
      got.encoder.encode(piece); piece.close();
    }
    await got.encoder.flush();
  } finally { if(got.encoder.state !== 'closed') got.encoder.close(); }
  if(got.failed) throw got.failed;
  // all of it, or the recorder makes the video instead: never one gone quiet
  if(got.samples.length < Math.floor(sound.length / 1024) - 4) throw encodeError('sound is missing');
  return { rate, channels: 2, bitrate: config.bitrate, samples: got.samples };
}

// Draws every frame of `clip` onto `canvas` and encodes it. Resolves to
// {blob, type}, like recordClip(), and ends the same ways: an AbortError
// from `signal`, a LeftError when the app is left. Anything the encoder
// itself can't do is an EncodeError, and recordClip() can still be tried.
export async function encodeClip({ canvas, clip, seconds, plan, sound, onProgress, signal }){
  const ctx = canvas.getContext('2d'), { width, height, framerate: fps } = plan.video, total = Math.round(seconds * fps);
  let left = false, got = null;
  const done = whileOpen(() => { left = true; });
  const check = () => {
    if(signal && signal.aborted) throw new DOMException('stopped', 'AbortError');
    if(left) throw Object.assign(new Error('left the app'), { name: 'LeftError' });
    if(got && got.failed) throw got.failed;
    if(got && got.encoder.encodeQueueSize > WAITING && performance.now() - got.last > STUCK_MS) throw encodeError('stuck');
  };
  try{
    const audio = plan.audio ? await encodeSound(sound, plan.audio) : null;
    check();
    got = collecting(globalThis.VideoEncoder, plan.video);
    let breath = performance.now();
    for(let i = 0; i < total; i++){
      clip.draw(ctx, i * 1000 / fps);
      const frame = new globalThis.VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      try{ got.encoder.encode(frame, { keyFrame: i % (fps * KEY_EVERY) === 0 }); } finally { frame.close(); }
      // let the sheet show how far it is, and the encoder catch up
      if(performance.now() - breath > 30 || got.encoder.encodeQueueSize > WAITING){
        if(onProgress) onProgress(i / total);
        do{ await pause(); check(); } while(got.encoder.encodeQueueSize > WAITING);
        breath = performance.now();
      }
    }
    await got.encoder.flush();
    check();
    if(!got.info || got.samples.length !== total) throw encodeError('frames are missing');
    const video = { description: bytesOf(got.info.description), color: got.info.colorSpace, fps, samples: got.samples };
    return { blob: new Blob(writeMp4({ width, height, video, audio }), { type: 'video/mp4' }), type: 'video/mp4' };
  } catch(e){
    if(e && ['AbortError', 'LeftError', 'EncodeError'].includes(e.name) && !(e.name === 'AbortError' && !(signal && signal.aborted))) throw e;
    if(left) throw Object.assign(new Error('left the app'), { name: 'LeftError' });
    throw encodeError(String(e && e.message));
  } finally {
    done();
    if(got && got.encoder.state !== 'closed') got.encoder.close();
  }
}
