/* ================= tag readers: format dispatch =================
   readHeader/readTags/readDetails/findArtworkBlob are the public surface
   of src/library/tags/: everything that needs to read a music file's
   bytes (today, just src/library/import.js) goes through these four,
   plus emptyDetails (re-exported here for convenience — the same default
   details object a caller falls back to when a file has none). */
import { txt, clean, afterId3 } from './bytes.js';
import { emptyDetails } from './details.js';
import { flacTags, flacDetails, flacPicture } from './flac.js';
import { mp4Info, mp4Tags, mp4Details, mp4Cover } from './mp4.js';
import { mp3Info } from './mp3.js';
import { id3Tags, id3Details, id3Apic } from './id3.js';
import { wavTags, wavDetails, wavId3At } from './wav.js';
import { aiffId3At, aiffInfo } from './aiff.js';
import { oggInfo, oggTags, oggDetails, oggPicture } from './ogg.js';

export { emptyDetails };

// The file's bytes, past the ID3 tag some taggers put in front of a FLAC,
// which would otherwise be read as an MP3.
function bytesOf(buf){
  const b = new Uint8Array(buf), at = afterId3(b);
  return at && txt(b, at, 4) === 'fLaC' ? b.subarray(at) : b;
}

function readHeader(buf){
  const b = bytesOf(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = txt(b,0,4);
  if(tag === 'fLaC'){
    const p = 18;                       // 4 magic + 4 block header + 10 into STREAMINFO
    const rate = (b[p]<<12) | (b[p+1]<<4) | (b[p+2]>>4);
    // BD3 (docs/38_BEFORE_THE_DOMAIN.md): STREAMINFO's own total_samples,
    // a 36-bit field spanning the low nibble of b[p+3] through b[p+7] --
    // 0 means "unknown" per the FLAC spec, same as a missing duration
    // anywhere else in this app. Built with multiplication, not `<<`,
    // since the high nibble would otherwise need a 36-bit shift.
    const totalSamples = (b[p+3] & 0x0F) * 0x100000000
      + (((b[p+4]<<24) | (b[p+5]<<16) | (b[p+6]<<8) | b[p+7]) >>> 0);
    return {codec:'FLAC', lossless:true, rate,
      ch: ((b[p+2]>>1) & 0x07) + 1,
      bits: (((b[p+2] & 1) << 4) | (b[p+3] >> 4)) + 1,
      durationSec: (totalSamples > 0 && rate > 0) ? totalSamples / rate : null};
  }
  if(tag === 'RIFF'){
    let i = 12, fmt = null, dataSize = null;
    while(i + 8 <= b.length){
      const id = txt(b,i,4), size = dv.getUint32(i+4, true);
      // LI7 (docs/35_LEAD_IN.md): a file truncated partway through the
      // 'fmt ' chunk's own body declares a chunk id/size that read fine,
      // but the rate/channels/bits fields past it fall outside the real
      // buffer -- DataView throws a RangeError there (unlike u32be()/txt()
      // elsewhere in this module, which are bounds-checked), so this one
      // read is guarded the same way every other truncation case here
      // already falls back to "codec known, details unknown."
      if(id === 'fmt ' && !fmt){
        try{ fmt = {ch:dv.getUint16(i+10,true), rate:dv.getUint32(i+12,true), bits:dv.getUint16(i+22,true)}; }
        catch(_e){ fmt = {}; }
      }
      // BD3: the 'data' chunk's own size, so duration can come from the
      // header (uncompressed PCM: byte size / frame size / rate is exact)
      // without decoding the file -- kept scanning for even after 'fmt '
      // is found, since encoders order chunks either way.
      if(id === 'data' && dataSize === null) dataSize = size;
      if(fmt && dataSize !== null) break;
      i += 8 + size + (size % 2);
    }
    if(!fmt) return {codec:'WAV', lossless:true};
    const bytesPerFrame = (fmt.ch || 0) * ((fmt.bits || 0) / 8);
    const durationSec = (dataSize !== null && bytesPerFrame > 0 && fmt.rate > 0)
      ? dataSize / bytesPerFrame / fmt.rate : null;
    return {codec:'WAV', lossless:true, ...fmt, durationSec};
  }
  if(tag === 'FORM') return aiffInfo(b);
  if(tag === 'OggS') return oggInfo(b);
  if(txt(b,4,4) === 'ftyp') return mp4Info(b);
  const mp3 = mp3Info(b);
  if(mp3) return mp3;
  return {codec:'Audio'};
}

function readTags(buf, filename){
  let t = {};
  try{
    const b = bytesOf(buf), tag = txt(b,0,4);
    if(tag === 'fLaC') t = flacTags(b);
    else if(tag === 'OggS') t = oggTags(b);
    else if(txt(b,4,4) === 'ftyp') t = mp4Tags(b);
    else if(txt(b,0,3) === 'ID3') t = id3Tags(b, 0);
    else if(tag === 'RIFF') t = wavTags(b);
    else if(tag === 'FORM'){ const at = aiffId3At(b); if(at > 0) t = id3Tags(b, at); }
  }catch(_e){}  // malformed/truncated tag bytes -- expected (LI7 covers hardening this further), not logged
  return {
    title: clean(t.title) || filename.replace(/\.[^.]+$/,''),
    artist: clean(t.artist) || 'Unknown Artist',
    album: clean(t.album) || 'Unknown Album',
    albumArtist: clean(t.albumArtist) || clean(t.artist) || 'Unknown Artist',
    track: t.track || 0,
    disc: t.disc || 0
  };
}

function readDetails(buf){
  try{
    const b = bytesOf(buf), tag = txt(b,0,4);
    if(tag === 'fLaC') return flacDetails(b);
    if(tag === 'OggS') return oggDetails(b);
    if(txt(b,4,4) === 'ftyp') return mp4Details(b);
    if(txt(b,0,3) === 'ID3') return id3Details(b, 0);
    if(tag === 'RIFF') return wavDetails(b);
    if(tag === 'FORM'){ const at = aiffId3At(b); if(at > 0) return id3Details(b, at); }
  }catch(_e){}  // malformed/truncated tag bytes -- expected (LI7 covers hardening this further), not logged
  return emptyDetails();
}

function findArtworkBlob(buf){
  try{
    const b = bytesOf(buf);
    if(txt(b,0,4) === 'fLaC') return flacPicture(b);
    if(txt(b,0,4) === 'OggS') return oggPicture(b);
    if(txt(b,4,4) === 'ftyp') return mp4Cover(b);
    if(txt(b,0,3) === 'ID3')  return id3Apic(b, 0);
    if(txt(b,0,4) === 'FORM'){ const at = aiffId3At(b); return at > 0 ? id3Apic(b, at) : null; }
    if(txt(b,0,4) === 'RIFF'){ const at = wavId3At(b); return at > 0 ? id3Apic(b, at) : null; }
  }catch(_e){}  // malformed/truncated tag bytes -- expected (LI7 covers hardening this further), not logged
  return null;
}

export { readHeader, readTags, readDetails, findArtworkBlob };
