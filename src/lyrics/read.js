/* ================= lyrics: reading them out of a music file (docs/43_LYRICS.md, LY1) =================
   readEmbeddedLyrics(trackId) looks in the track's own stored file and
   returns the best lyrics it carries, as {timed, lines:[{t, text}]}, or
   null when it carries none.

   "Best" follows decision 8 within the file: timed beats untimed. So an
   ID3 SYLT frame wins over a USLT one, and a USLT/LYRICS/(c)lyr text that
   is itself LRC (has [mm:ss] stamps) counts as timed.

   Where it looks, per format -- the same places the tag readers in
   src/library/tags/ already read:
     MP3        ID3v2 at the start: SYLT, then USLT
     FLAC       VORBIS_COMMENT: LYRICS, then UNSYNCEDLYRICS
     M4A/ALAC   moov > udta > meta > ilst > (c)lyr
     WAV/AIFF   an ID3 chunk ('id3 ' or 'ID3 '), as MP3

   The file is never read whole. Each format is walked from its own
   headers with Blob.slice(), so only the tag bytes come into memory --
   for a 40 MB FLAC that is usually a few kilobytes. Lyrics are read fresh
   each time (decision 9: embedded lyrics are never copied into storage).

   readLyrics(trackId) (LY3) is what the Lyrics screen calls: it weighs
   these against a .lrc file saved in the `lyrics` store. */
import { tracks, lyrics } from '../storage/repo.js';
import { txt, u32be, synch, decodeText, afterId3 } from '../library/tags/bytes.js';
import { flacVorbisMap } from '../library/tags/flac.js';
import { mp4BoxChildren } from '../library/tags/mp4.js';
import { id3FindNull, id3NullWidth } from '../library/tags/id3.js';
import { parseLrc, hasWords } from './lrc.js';
import { parseSylt } from './sylt.js';

const MAX_TAG_BYTES = 16 * 1024 * 1024;   // a tag bigger than this is not one

async function bytesAt(blob, start, len){
  if(start < 0 || len <= 0 || start >= blob.size) return new Uint8Array(0);
  return new Uint8Array(await blob.slice(start, Math.min(blob.size, start + len)).arrayBuffer());
}

// Of several candidates in file order, the first timed one with words,
// else the first untimed one with words.
function best(candidates){
  const real = candidates.filter(hasWords);
  return real.find(c => c.timed) || real[0] || null;
}

/* ---- ID3v2 (MP3, and the ID3 chunk inside WAV/AIFF) ---- */
function id3Lyrics(b){
  if(txt(b, 0, 3) !== 'ID3') return null;
  const major = b[3], end = Math.min(b.length, 10 + synch(b, 6));
  const synced = [], unsynced = [];
  let i = 10;
  while(i + 10 < end){
    const id = txt(b, i, 4);
    const size = major >= 4 ? synch(b, i + 4) : u32be(b, i + 4);
    if(!size || i + 10 + size > end) break;
    const body = b.subarray(i + 10, i + 10 + size);
    try{
      if(id === 'SYLT') synced.push(parseSylt(body));
      else if(id === 'USLT'){
        // encoding(1) language(3) descriptor\0 text
        const enc = body[0], nul = id3FindNull(body, enc, 4);
        const text = nul < 0 ? '' : decodeText(body.slice(nul + id3NullWidth(enc)), enc);
        unsynced.push(parseLrc(text));
      }
    }catch(_e){}  // one malformed frame costs only itself
    i += 10 + size;
  }
  return best(synced.concat(unsynced));
}

async function readId3At(blob, start){
  const head = await bytesAt(blob, start, 10);
  if(head.length < 10 || txt(head, 0, 3) !== 'ID3') return null;
  const size = synch(head, 6);
  if(size <= 0 || size > MAX_TAG_BYTES) return null;
  return id3Lyrics(await bytesAt(blob, start, 10 + size));
}

/* ---- FLAC ---- */
async function readFlac(blob){
  let p = 4;
  while(p + 4 <= blob.size){
    const h = await bytesAt(blob, p, 4);
    const last = h[0] & 0x80, type = h[0] & 0x7f;
    const len = (h[1] << 16) | (h[2] << 8) | h[3];
    if(type === 4){
      const block = await bytesAt(blob, p + 4, len);
      // flacVorbisMap() walks from byte 4 of a whole file; give it just
      // the magic, this block's header and the block itself
      const mini = new Uint8Array(8 + block.length);
      mini.set([0x66, 0x4C, 0x61, 0x43]); mini.set(h, 4); mini.set(block, 8);
      const map = flacVorbisMap(mini);
      const texts = (map.LYRICS || []).concat(map.UNSYNCEDLYRICS || []);
      return best(texts.map(parseLrc));
    }
    if(last) break;
    p += 4 + len;
  }
  return null;
}

/* ---- MP4 / M4A / ALAC ---- */
async function readMp4(blob){
  let p = 0;
  while(p + 8 <= blob.size){
    const h = await bytesAt(blob, p, 16);
    let size = u32be(h, 0), hdr = 8;
    const type = txt(h, 4, 4);
    if(size === 1){ if(u32be(h, 8) !== 0) return null; size = u32be(h, 12); hdr = 16; }
    else if(size === 0) size = blob.size - p;
    if(size < hdr) return null;
    if(type === 'moov'){
      if(size > MAX_TAG_BYTES) return null;
      const m = await bytesAt(blob, p, size);
      return mp4LyrAtom(m, hdr);
    }
    p += size;
  }
  return null;
}

function mp4LyrAtom(m, hdr){
  const find = (list, t) => list.find(x => x.type === t);
  const udta = find(mp4BoxChildren(m, hdr, m.length), 'udta'); if(!udta) return null;
  const meta = find(mp4BoxChildren(m, udta.start, udta.end), 'meta'); if(!meta) return null;
  const ilst = find(mp4BoxChildren(m, meta.start, meta.end, 4), 'ilst'); if(!ilst) return null;
  const lyr = find(mp4BoxChildren(m, ilst.start, ilst.end), '\xA9lyr'); if(!lyr) return null;
  const data = find(mp4BoxChildren(m, lyr.start, lyr.end), 'data'); if(!data) return null;
  // a 'data' box's payload starts after 4 bytes of type and 4 of locale
  return best([parseLrc(new TextDecoder('utf-8').decode(m.subarray(data.start + 8, data.end)))]);
}

/* ---- WAV (RIFF, little-endian) and AIFF (FORM, big-endian) ---- */
async function readChunked(blob, littleEndian){
  let p = 12;
  while(p + 8 <= blob.size){
    const h = await bytesAt(blob, p, 8);
    const id = txt(h, 0, 4);
    const size = littleEndian
      ? (h[4] | (h[5] << 8) | (h[6] << 16) | (h[7] << 24)) >>> 0
      : u32be(h, 4);
    if(id === 'id3 ' || id === 'ID3 ') return readId3At(blob, p + 8);
    p += 8 + size + (size % 2);
  }
  return null;
}

// The file-level reader, exported for tests and for LY3/LY4's callers
// that already hold a blob.
export async function readLyricsFromBlob(blob){
  if(!blob || !blob.size) return null;
  try{
    const head = await bytesAt(blob, 0, 12);
    if(txt(head, 0, 4) === 'fLaC') return await readFlac(blob);
    if(txt(head, 4, 4) === 'ftyp') return await readMp4(blob);
    if(txt(head, 0, 3) === 'ID3'){
      const at = afterId3(head);
      if(txt(await bytesAt(blob, at, 4), 0, 4) === 'fLaC') return await readFlac(blob.slice(at));
      return await readId3At(blob, 0);
    }
    if(txt(head, 0, 4) === 'RIFF') return await readChunked(blob, true);
    if(txt(head, 0, 4) === 'FORM') return await readChunked(blob, false);
  }catch(_e){}  // a damaged file reads as having no lyrics, the same as the tag readers
  return null;
}

export async function readEmbeddedLyrics(trackId){
  const blob = await tracks.audio(trackId);
  return readLyricsFromBlob(blob);
}

// LY3: the lyrics the Lyrics screen shows, from every source, in decision
// 8's order: a .lrc file imported beside the song, then timed lyrics inside
// the file, then a saved LRCLIB lookup (LY4), then untimed lyrics inside
// the file. Comes back as {timed, lines, source} with source 'lrc', 'file'
// or 'lrclib', or null when there are none anywhere.
export async function readLyrics(trackId){
  let saved = null;
  try{
    const row = await lyrics.get(trackId);
    if(row && typeof row.text === 'string'){
      const parsed = parseLrc(row.text);
      if(hasWords(parsed)) saved = { ...parsed, source: row.source === 'lrclib' ? 'lrclib' : 'lrc' };
    }
  }catch(_e){}  // an unreadable row reads as none
  if(saved && saved.source === 'lrc') return saved;
  const inFile = await readEmbeddedLyrics(trackId);
  const fromFile = inFile ? { ...inFile, source: 'file' } : null;
  if(fromFile && fromFile.timed) return fromFile;
  return saved || fromFile;
}
