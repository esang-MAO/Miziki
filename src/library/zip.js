/* ================= reading a zip (pure) =================
   docs/75_ZIP_IMPORT.md: Bandcamp hands an album over as one .zip. This reads it where it lies:
   the list of files sits at the end of a zip, so only that is read first,
   and each song is then a slice of the picked file. Nothing is unpacked
   up front, so a 2 GB zip never has to fit in memory. No DOM, no S.

   Stored files (what audio in a zip nearly always is) are plain slices.
   Squashed ones go through the browser's own DecompressionStream. */

const EOCD = 0x06054b50, EOCD64 = 0x06064b50, LOC64 = 0x07064b50, CEN = 0x02014b50, LOC = 0x04034b50;
const FF32 = 0xffffffff;
const DIR_MAX = 64 * 1024 * 1024;   // a list of files bigger than this isn't one

export class ZipError extends Error{
  constructor(code){ super(code); this.code = code; }   // 'damaged' | 'locked'
}

export function isZipName(name){ return /\.zip$/i.test(name || ''); }

async function viewOf(file, start, end){ return new DataView(await file.slice(start, end).arrayBuffer()); }
const u64 = (dv, p) => dv.getUint32(p, true) + dv.getUint32(p + 4, true) * 0x100000000;

function decodeName(bytes){
  try{ return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch(_e){ return new TextDecoder('windows-1252').decode(bytes); }   // an old zip tool's own letters
}

function dosTime(time, date){
  return new Date(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2).getTime() || 0;
}

async function findDirectory(file){
  const from = Math.max(0, file.size - 65557);
  const dv = await viewOf(file, from, file.size);
  let p = dv.byteLength - 22;
  while(p >= 0 && dv.getUint32(p, true) !== EOCD) p--;
  if(p < 0) throw new ZipError('damaged');   // the end is missing: a download that stopped early
  let count = dv.getUint16(p + 10, true), size = dv.getUint32(p + 12, true), offset = dv.getUint32(p + 16, true);
  if((count === 0xffff || size === FF32 || offset === FF32) && p >= 20 && dv.getUint32(p - 20, true) === LOC64){
    const at = u64(dv, p - 12), z = await viewOf(file, at, at + 56);   // over 4 GB
    if(z.byteLength < 56 || z.getUint32(0, true) !== EOCD64) throw new ZipError('damaged');
    count = u64(z, 32); size = u64(z, 40); offset = u64(z, 48);
  }
  if(offset + size > file.size || size > DIR_MAX) throw new ZipError('damaged');
  return { count, size, offset };
}

export async function readZip(file){
  const { count, size, offset } = await findDirectory(file);
  const dv = await viewOf(file, offset, offset + size);
  const entries = [];
  let p = 0;
  for(let i = 0; i < count; i++){
    if(p + 46 > dv.byteLength || dv.getUint32(p, true) !== CEN) throw new ZipError('damaged');
    const flags = dv.getUint16(p + 8, true), nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true);
    const e = {
      path: decodeName(new Uint8Array(dv.buffer, p + 46, nameLen)).replace(/\\/g, '/'),
      locked: !!(flags & 1), method: dv.getUint16(p + 10, true),
      date: dosTime(dv.getUint16(p + 12, true), dv.getUint16(p + 14, true)),
      crc: dv.getUint32(p + 16, true), packed: dv.getUint32(p + 20, true), size: dv.getUint32(p + 24, true),
      at: dv.getUint32(p + 42, true),
    };
    for(let x = p + 46 + nameLen, end = x + extraLen; x + 4 <= end;){
      const id = dv.getUint16(x, true), len = dv.getUint16(x + 2, true);
      if(id === 1){
        let q = x + 4;
        if(e.size === FF32){ e.size = u64(dv, q); q += 8; }
        if(e.packed === FF32){ e.packed = u64(dv, q); q += 8; }
        if(e.at === FF32) e.at = u64(dv, q);
      }
      x += 4 + len;
    }
    p += 46 + nameLen + extraLen + dv.getUint16(p + 32, true);
    const base = e.path.split('/').pop();
    // folders, and the hidden copies a Mac adds
    if(base && !base.startsWith('.') && !/(^|\/)__MACOSX\//.test(e.path)) entries.push(e);
  }
  if(entries.some(e => e.locked)) throw new ZipError('locked');
  return entries;
}

// One file out of the zip, as a Blob. A stored one costs no memory until
// it's read.
export async function openEntry(file, e, type){
  const h = await viewOf(file, e.at, e.at + 30);
  if(h.byteLength < 30 || h.getUint32(0, true) !== LOC) throw new ZipError('damaged');
  const start = e.at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
  if(start + e.packed > file.size) throw new ZipError('damaged');
  const packed = file.slice(start, start + e.packed, type);
  if(e.method === 0) return packed;
  if(e.method !== 8 || typeof DecompressionStream === 'undefined') throw new ZipError('damaged');
  return inflate(packed, e.size, type);
}

// Stops at the size the zip gave for the file, so a zip made to swell can't
// fill the phone's memory.
async function inflate(packed, size, type){
  const reader = packed.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  for(let got = 0;;){
    const { done, value } = await reader.read();
    if(done) return new Blob(parts, { type });
    got += value.byteLength;
    if(got > size){ reader.cancel().catch(() => {}); throw new ZipError('damaged'); }
    parts.push(value);
  }
}

let table = null;
export function crc32(bytes){
  if(!table){
    table = new Uint32Array(256);
    for(let n = 0; n < 256; n++){ let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  }
  let c = FF32;
  for(let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ FF32) >>> 0;
}

const AUDIO = { flac: 'audio/flac', wav: 'audio/wav', aiff: 'audio/aiff', aif: 'audio/aiff', m4a: 'audio/mp4', alac: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg' };
export const extOf = name => (/\.([^./]+)$/.exec(name || '') || ['', ''])[1].toLowerCase();
export const audioType = name => AUDIO[extOf(name)] || null;

// "Nala Sorel - Low Tide Almanac.zip" -> who and what it is, before a song
// is read. A second download of the same zip is "… (1).zip" or "… 2.zip".
export function zipTitle(name){
  const stem = String(name || '').replace(/\.zip$/i, '').replace(/ \(\d+\)$/, '').trim();
  const cut = stem.indexOf(' - ');
  return cut > 0 ? { artist: stem.slice(0, cut).trim(), album: stem.slice(cut + 3).trim() } : { artist: '', album: stem };
}

// AIFF and WAV files often have no names inside them that Miziki can read.
// Bandcamp's own file name says the rest: "Artist - Album - 01 Title.aiff".
export function tagsFromNames(fileName, zip){
  const stem = fileName.replace(/\.[^.]+$/, '');
  const m = /^(?:(.+?) - )?(?:(.+) - )?(\d{1,3})[ .-]+(.+)$/.exec(stem);
  return { title: m ? m[4].trim() : stem, artist: (m && m[1]) || zip.artist, album: zip.album, track: m ? +m[3] : 0 };
}
