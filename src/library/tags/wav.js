/* ================= tag readers: WAV (RIFF, little-endian chunks) =================
   A WAV keeps its names in a LIST/INFO chunk, an ID3 chunk, or both, before
   or after the sound, so the chunks are walked by their lengths to the end
   of the file. Where a file has both, the ID3 tag wins: it holds more
   (an album artist, credits, a cover), and INFO fills in what it leaves out. */
import { txt, clean } from './bytes.js';
import { emptyDetails, splitNames, parseYear, parseReleaseDate } from './details.js';
import { id3Tags, id3Details } from './id3.js';

// Calls visit(id, start, size) for each chunk until it returns true.
export function wavChunks(b, visit){
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 12;
  while(i + 8 <= b.length){
    const id = txt(b, i, 4), size = dv.getUint32(i + 4, true);
    if(visit(id, i + 8, size)) return;
    i += 8 + size + (size % 2);
  }
}

// Where the ID3 tag starts, or -1 when the file has none.
export function wavId3At(b){
  let at = -1;
  wavChunks(b, (id, start) => {
    if(/^id3 $/i.test(id) && txt(b, start, 3) === 'ID3') at = start;
    return at > 0;
  });
  return at;
}

function wavInfo(b){
  const out = {}, dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  wavChunks(b, (id, start, size) => {
    if(id !== 'LIST' || txt(b, start, 4) !== 'INFO') return false;
    const end = Math.min(b.length, start + size);
    let p = start + 4;
    while(p + 8 < end){
      const sid = txt(b, p, 4), ssize = dv.getUint32(p + 4, true);
      out[sid] = clean(new TextDecoder('utf-8').decode(b.slice(p + 8, p + 8 + ssize)));
      p += 8 + ssize + (ssize % 2);
    }
    return true;
  });
  return out;
}

export function wavTags(b){
  const info = wavInfo(b), at = wavId3At(b);
  const out = { title: info.INAM, artist: info.IART, album: info.IPRD, track: parseInt(info.ITRK || info.IPRT) || 0 };
  const id3 = at > 0 ? id3Tags(b, at) : {};
  Object.keys(id3).forEach(k => { if(id3[k]) out[k] = id3[k]; });
  return out;
}

export function wavDetails(b){
  let d = emptyDetails();
  try{
    const at = wavId3At(b);
    if(at > 0) d = id3Details(b, at);
    const info = wavInfo(b);
    if(!d.genre) d.genre = info.IGNR || '';
    if(!d.comment) d.comment = info.ICMT || '';
    if(!d.year && info.ICRD){ d.year = parseYear(info.ICRD); d.releaseDate = parseReleaseDate(info.ICRD); }
    if(!d.engineers.length && info.IENG) d.engineers = splitNames(info.IENG);
  }catch(_e){}  // malformed/truncated tag bytes -- expected (LI7 covers hardening this further), not logged
  return d;
}
