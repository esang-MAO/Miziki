/* PL6 item 1 (docs/19_PLAYER.md): loudness measurement and hook detection,
   run off the main thread. Loaded via `new Worker(new URL(...), {type:
   'module'})` from analysis-client.js — the first genuine DOM Worker in
   this codebase (the AudioWorklet files elsewhere are a different
   mechanism, Web Audio's own render-thread processors).

   LM1 (docs/66_LONG_TRACK_MEMORY.md): a track arrives in pieces --
   `begin`, then one `push` per piece, then `end` -- and audio/
   track-analyzer.js keeps only running totals between them. Every message
   is answered (an empty reply, or the result for `end`), which is how the
   client knows to send the next piece. `drop` forgets a track part way
   through. Replies carry plain numbers and objects only. */
import { createTrackAnalyzer } from './track-analyzer.js';

const jobs = new Map();

self.onmessage = (e) => {
  const { id, op, job } = e.data;
  try{
    if(op === 'begin'){
      jobs.set(job, createTrackAnalyzer(e.data.sampleRate, e.data.channelCount));
      self.postMessage({ id });
    } else if(op === 'push'){
      const a = jobs.get(job);
      if(!a) throw new Error('unknown analysis');
      a.push(e.data.channels);
      self.postMessage({ id });
    } else if(op === 'end'){
      const a = jobs.get(job);
      jobs.delete(job);
      if(!a) throw new Error('unknown analysis');
      const { loudness, hook } = a.finish();
      self.postMessage({ id, loudness, hook });
    } else if(op === 'drop'){
      jobs.delete(job);
    }
  }catch(err){
    if(op !== 'drop') self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
