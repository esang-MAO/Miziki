/* ================= tag readers: AIFF (FORM, big-endian chunks) =================
   An AIFF keeps its names, credits and cover in an ID3 chunk, which nearly
   always comes after the sound, so the chunks are walked by their lengths.
   Looking for the letters "ID3" instead finds the chunk's own name first,
   or a chance match in the sound. */
import { txt, u32be } from './bytes.js';

// Where the ID3 tag starts, or -1 when the file has none.
export function aiffId3At(b){
  let i = 12;
  while(i + 8 <= b.length){
    const id = txt(b, i, 4), size = u32be(b, i + 4);
    if(id === 'ID3 ' || id === 'id3 ') return txt(b, i + 8, 3) === 'ID3' ? i + 8 : -1;
    i += 8 + size;
    // an odd length is followed by a spare byte, which some files leave out
    if(size % 2 && !/^id3 $/i.test(txt(b, i, 4))) i++;
  }
  return -1;
}
