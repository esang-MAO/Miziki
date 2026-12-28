/* ================= tag readers: Ogg (Vorbis and Opus) =================
   An Ogg file is a run of pages, each holding pieces of packets. The first
   packet says what the sound is, and the second holds the same comments a
   FLAC does, with the cover as a base64 PICTURE block. */
import { txt } from './bytes.js';
import { vorbisComments, vorbisTags, vorbisDetails, pictureBlock } from './flac.js';

const MAX_HEADER_BYTES = 32 * 1024 * 1024;   // a cover can make the comments large

// The first two packets of the first stream.
function headerPackets(b){
  const packets = [], parts = [];
  let i = 0, held = 0;
  while(i + 27 <= b.length && txt(b, i, 4) === 'OggS' && packets.length < 2){
    const segs = b[i + 26];
    let p = i + 27 + segs;
    for(let k = 0; k < segs && packets.length < 2; k++){
      const len = b[i + 27 + k];
      if(p + len > b.length) return packets;
      parts.push(b.subarray(p, p + len)); held += len; p += len;
      if(held > MAX_HEADER_BYTES) return packets;
      if(len < 255){
        const packet = new Uint8Array(held);
        let at = 0;
        parts.forEach(x => { packet.set(x, at); at += x.length; });
        packets.push(packet);
        parts.length = 0; held = 0;
      }
    }
    i += 27 + segs + pageBody(b, i, segs);
  }
  return packets;
}
function pageBody(b, i, segs){
  let n = 0;
  for(let k = 0; k < segs; k++) n += b[i + 27 + k];
  return n;
}

function commentMap(b){
  const second = headerPackets(b)[1];
  if(!second) return {};
  const at = txt(second, 0, 8) === 'OpusTags' ? 8 : txt(second, 1, 6) === 'vorbis' ? 7 : -1;
  return at < 0 ? {} : vorbisComments(second, at, second.length);
}

export function oggInfo(b){
  const first = headerPackets(b)[0];
  if(first && txt(first, 0, 8) === 'OpusHead') return { codec: 'Opus', lossless: false, ch: first[9] || null, rate: 48000 };
  if(first && txt(first, 1, 6) === 'vorbis' && first.length >= 16){
    return { codec: 'Vorbis', lossless: false, ch: first[11] || null,
      rate: (first[12] | first[13] << 8 | first[14] << 16 | first[15] << 24) >>> 0 || null };
  }
  return { codec: 'Ogg', lossless: false };
}
export const oggTags = b => vorbisTags(commentMap(b));
export const oggDetails = b => vorbisDetails(commentMap(b));

export function oggPicture(b){
  const pics = commentMap(b).METADATA_BLOCK_PICTURE;
  if(!pics) return null;
  const raw = atob(pics[0].trim());
  return pictureBlock(Uint8Array.from(raw, c => c.charCodeAt(0)), 0);
}
