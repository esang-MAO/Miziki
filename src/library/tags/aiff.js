/* ================= tag readers: AIFF (FORM, big-endian chunks) =================
   An AIFF keeps its names, credits and cover in an ID3 chunk, which nearly
   always comes after the sound, so the chunks are walked by their lengths.
   Looking for the letters "ID3" instead finds the chunk's own name first,
   or a chance match in the sound. */
import { txt, u32be } from './bytes.js';

// Where the first chunk whose name matches starts, or -1.
function chunkAt(b, name){
  let i = 12;
  while(i + 8 <= b.length){
    if(name.test(txt(b, i, 4))) return i + 8;
    const size = u32be(b, i + 4);
    i += 8 + size;
    // an odd length is followed by a spare byte, which some files leave out
    if(size % 2 && !/^(id3 |COMM)$/i.test(txt(b, i, 4))) i++;
  }
  return -1;
}

// Where the ID3 tag starts, or -1 when the file has none.
export function aiffId3At(b){
  const at = chunkAt(b, /^id3 $/i);
  return at > 0 && txt(b, at, 3) === 'ID3' ? at : -1;
}

// The rate is an 80-bit float: 15 bits of exponent, then a 64-bit fraction
// whose first 32 bits hold any real sample rate exactly.
export function aiffInfo(b){
  const at = chunkAt(b, /^COMM$/);
  if(at < 0 || at + 18 > b.length) return { codec: 'AIFF', lossless: true };
  const rate = Math.round(u32be(b, at + 10) * Math.pow(2, (((b[at + 8] & 0x7F) << 8) | b[at + 9]) - 16383 - 31));
  const frames = u32be(b, at + 2);
  return { codec: 'AIFF', lossless: true, ch: (b[at] << 8) | b[at + 1], bits: (b[at + 6] << 8) | b[at + 7],
    rate: rate > 0 && rate < 1e6 ? rate : null, durationSec: frames && rate > 0 && rate < 1e6 ? frames / rate : null };
}
