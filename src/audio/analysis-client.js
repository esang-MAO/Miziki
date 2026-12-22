/* PL6 item 1 (docs/19_PLAYER.md): the request/response wrapper every real
   caller — library/thumbs.js's healAnalysis() (BD4,
   docs/38_BEFORE_THE_DOMAIN.md: the sole caller since the import loop
   itself stopped awaiting this inline) — actually calls; analysis-worker.js
   itself only speaks postMessage. One request per track returns both the
   loudness measurement and the hook detection together, since every
   caller already wants both from the same decode.

   LM1 (docs/66_LONG_TRACK_MEMORY.md): the track goes over in pieces of
   PIECE_SEC each, one at a time -- the next is sent only once the worker
   has taken the last -- so no second copy of the whole track ever exists.
   This used to copy every channel whole to hand it to the worker, and the
   worker then made float64 copies of its own: for a 15-minute song, well
   over a gigabyte on top of the decode, enough for iOS to close the app.

   Falls back to running the same analyzer directly on the main thread
   when Workers aren't available at all (an older WebView, or a test
   environment with no Worker global) — the same result, a piece at a time
   with a pause between pieces so the page stays responsive. */
import { createTrackAnalyzer } from './track-analyzer.js';

export const PIECE_SEC = 10;

// Thrown when `shouldStop` asks for the measurement to be dropped part way
// (music started): the caller leaves the track unmeasured for a later pass.
export class AnalysisStopped extends Error {}

let worker = null;
let nextId = 1;
const pending = new Map();

function ensureWorker(){
  if(worker || typeof Worker === 'undefined') return worker;
  try{
    worker = new Worker(new URL('./analysis-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const { id, loudness, hook, error } = e.data;
      const p = pending.get(id);
      if(!p) return;
      pending.delete(id);
      if(error) p.reject(new Error(error)); else p.resolve({ loudness, hook });
    };
    worker.onerror = (err) => {
      // The whole worker thread died -- fail every in-flight request so
      // each caller's own existing catch block treats it like any other
      // measurement failure (thumbs.js's heal passes already just retry
      // an unmeasured track on the next pass). A fresh worker is created
      // lazily on the next analyzeTrack() call.
      for(const [, p] of pending) p.reject(err instanceof Error ? err : new Error('analysis worker error'));
      pending.clear();
      worker = null;
    };
  }catch(_e){ worker = null; }
  return worker;
}

// One message to the worker, answered by one message back.
function ask(w, msg, transfer){
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    try{ w.postMessage({ ...msg, id }, transfer || []); }
    catch(err){ pending.delete(id); reject(err); }
  });
}

const pause = () => new Promise(r => setTimeout(r, 0));

// `channels` is an array of Float32Arrays, almost always views straight
// out of an AudioBuffer (getChannelData()). Those can't be transferred (it
// would detach memory the AudioBuffer itself still owns), so each piece is
// copied just before it's sent. `opts.shouldStop()`, checked between
// pieces, drops the measurement.
export async function analyzeTrack(channels, sampleRate, opts = {}){
  const stop = typeof opts.shouldStop === 'function' ? opts.shouldStop : () => false;
  const len = channels.length ? channels[0].length : 0;
  const piece = Math.max(1, Math.round(PIECE_SEC * sampleRate));
  const w = ensureWorker();
  if(!w){
    const a = createTrackAnalyzer(sampleRate, channels.length);
    for(let at = 0; at < len; at += piece){
      if(stop()) throw new AnalysisStopped();
      a.push(channels.map(c => c.subarray(at, Math.min(len, at + piece))));
      await pause();
    }
    return a.finish();
  }
  const job = nextId++;
  await ask(w, { op: 'begin', job, sampleRate, channelCount: channels.length });
  try{
    for(let at = 0; at < len; at += piece){
      if(stop()) throw new AnalysisStopped();
      const copies = channels.map(c => c.slice(at, Math.min(len, at + piece)));
      await ask(w, { op: 'push', job, channels: copies }, copies.map(c => c.buffer));
    }
    return await ask(w, { op: 'end', job });
  }catch(err){
    if(worker === w) w.postMessage({ op: 'drop', job });
    throw err;
  }
}
