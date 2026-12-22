/* ---- decoded audio is enormous (a four-minute stereo track is ~85 MB of
   float32), so only a few tracks stay decoded at once. Everything else is
   re-decoded from its stored file on demand. BD3 (docs/38_BEFORE_THE_DOMAIN.md):
   a track whose decode would be enormous gets a hard ceiling (never
   decoded at all, the same "file unavailable" path a missing file takes)
   and a softer one just below it (this track clears every other decoded
   one except the song that's playing, and once it's current only it and
   the next song stay decoded). ---- */
import { S } from '../state.js';
import { tracks } from '../storage/repo.js';
import { setPathNote } from '../ui/path-note.js';
import { ensureContext } from '../audio/engine.js';

// ~13 minutes of stereo float32 at 48kHz.
export const DECODE_SOLO_BYTES = 300 * 1024 * 1024;
// ~52 minutes of stereo float32 at 48kHz. The native build (Capacitor)
// streams instead of decoding whole, so this ceiling is web-only.
export const DECODE_MAX_BYTES = 1.2 * 1024 * 1024 * 1024;

// LM2 (docs/66_LONG_TRACK_MEMORY.md): a file whose header gives no channel
// count (AAC in an .m4a, before LM2) counts as stereo, not mono -- counting
// one channel halved the estimate, so a long song never made room before
// its decode.
export function decodedBytesFor(durationSec, channels, sampleRate){
  return Math.max(0, durationSec || 0) * Math.max(1, channels || 2) * Math.max(1, sampleRate || 0) * 4;
}

function isSolo(buffer){
  return (buffer.length * buffer.numberOfChannels * 4) > DECODE_SOLO_BYTES;
}

// Drops every decoded song `keep` says no to. The current song always
// stays, on the list as well as in memory: a seek starts a new source from
// its buffer, and off the list it would never be released later. While it's
// playing this costs nothing, since its source holds the buffer anyway.
function evict(keep){
  S.lru = S.lru.filter((idx, n) => {
    if(idx === S.index || keep(idx, n)) return true;
    if(S.tracks[idx]) S.tracks[idx].buffer = null;
    return false;
  });
}

// LM1: before a long track is decoded to be measured (library/thumbs.js's
// healAnalysis()), every song kept decoded but the current one lets go.
export function releaseDecodedExceptCurrent(){
  evict(() => false);
}

export function touchLRU(i, maxKeep = 3){
  S.lru = [i].concat(S.lru.filter(x => x !== i));
  evict((_idx, n) => n < maxKeep);
}

// While a very long song is current, only it and the next one stay decoded.
// A gapless change of song never reaches ensureBuffer(), so preloadNextTrack()
// calls this to let go of the song before it.
export function releaseBesideSolo(nextIdx){
  const t = S.tracks[S.index];
  if(t && t.buffer && isSolo(t.buffer)) evict(idx => idx === nextIdx);
}

// Songs being decoded right now, by track. The next song is prepared ahead of
// time, so a tap on Next can ask for it before it's ready: that tap waits for
// the decode already running instead of starting a second one.
const decoding = new Map();

export async function ensureBuffer(i){
  const t = S.tracks[i];
  if(!t) return false;
  if(t.buffer){
    touchLRU(i, isSolo(t.buffer) ? 1 : 3);
    return true;
  }
  if(decoding.has(t)){
    setPathNote('Decoding ' + t.tags.title + '…', false, 'quiet');
    return decoding.get(t);
  }
  const work = decodeTrack(t);
  decoding.set(t, work);
  try{ return await work; }
  finally{ decoding.delete(t); }
}

async function decodeTrack(t){
  let blob = t.blob;
  if(!blob && t.stored){ blob = await tracks.audio(t.id); }
  if(!blob){ setPathNote('The file for this track is no longer available. Add it again from Library.', true); return false; }
  try{
    // AU3 (docs/16_AUDIO.md §2.3): one fixed-rate context, never rebuilt
    // per track — decodeAudioData resamples to it regardless, so the
    // estimate below uses the context's own rate, not the file's.
    await ensureContext();
    const estBytes = decodedBytesFor(t.duration, t.meta && t.meta.ch, S.ctx.sampleRate);
    if(estBytes > DECODE_MAX_BYTES){
      setPathNote('This track is too long to play in the web version of Miziki.', true);
      return false;
    }
    const solo = estBytes > DECODE_SOLO_BYTES;
    setPathNote('Decoding ' + t.tags.title + '…', false, 'quiet');
    const raw = await blob.arrayBuffer();
    if(solo) evict(() => false);   // make room before the decode, not after
    t.buffer = await S.ctx.decodeAudioData(raw);
    // don't clobber the already-trimmed duration (encoder delay/padding
    // excluded) with the raw buffer's — see PLAYBACK spec §1
    t.duration = Math.max(0, t.buffer.duration - (t.gaplessDelaySec || 0) - (t.gaplessPaddingSec || 0)) || t.buffer.duration;
    // a delete can move or remove the song while it decodes
    const at = S.tracks.indexOf(t);
    if(at >= 0) touchLRU(at, solo ? 1 : 3);
    setPathNote();
    return true;
  }catch(_e){
    setPathNote('Could not decode ' + t.tags.title + '.', true);
    return false;
  }
}
