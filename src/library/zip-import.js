/* ================= a zip as a record =================
   docs/75_ZIP_IMPORT.md: what a zip holds, which of its songs you have
   already, and the words for how it went. library/zip.js reads the zip
   itself; library/import.js adds the songs, one at a time, the same way as
   any other file. */
import { S } from '../state.js';
import { $, el } from '../util/dom.js';
import { nameKey, formatBytes } from '../util/text.js';
import { albumKey } from './album-key.js';
import { editionSongKey } from './editions.js';
import { readHeader, readTags } from './tags/index.js';
import { isPageImageName, isBackCoverName, isFrontCoverName, isLrcName } from './sidecar.js';
import { readZip, openEntry, crc32, audioType, zipTitle, tagsFromNames, ZipError } from './zip.js';
import { inTime, cantReach, patience } from '../util/async.js';
import { compactFormatLabel } from '../player/track-spec.js';
import { openLayer, closeLayer } from '../shell/nav-stack.js';
import { sheetHeader } from '../ui/parts.js';
import { setPathNote } from '../ui/path-note.js';

// What "Not saved" means, for a zip's songs and loose files alike.
export const NOT_SAVED_WHY = 'There may be no room left on this device, and they\u2019ll be gone once you close Miziki.';

export const specOf = compactFormatLabel;   // "FLAC 24/96", "MP3"
const baseName = path => path.split('/').pop();

// Which of two copies of a song is better. Lossy files count as equal,
// since a header doesn't say enough to rank them.
export function copyQuality(meta){
  const m = meta || {};
  return m.lossless ? 1e6 + (m.bits || 16) * 1000 + (m.rate || 44100) / 1000 : 0;
}

// A song still in the zip, shaped like the picked File addFiles() works on.
// Nothing is read until arrayBuffer() is called, and a song whose bytes
// don't add up says so there.
function songFile(zip, e, title){
  const name = baseName(e.path), type = audioType(name);
  return {
    name, type, size: e.size, lastModified: e.date, webkitRelativePath: title.album + '/' + e.path,
    // what the file's own tags leave out, from its name and the zip's
    fixTags(t){
      const f = tagsFromNames(name, title);
      if(t.album !== 'Unknown Album') return t.track ? t : Object.assign({}, t, { track: f.track });
      return Object.assign({}, t, { title: f.title, album: f.album || t.album, artist: f.artist || t.artist,
        albumArtist: title.artist || f.artist || t.albumArtist, track: t.track || f.track });
    },
    async arrayBuffer(){
      let raw;
      try{ raw = await inTime(openEntry(zip, e, type).then(b => b.arrayBuffer()), patience(e.size)); }
      catch(err){ throw cantReach(err) ? err : new ZipError('damaged'); }
      if(raw.byteLength !== e.size || crc32(new Uint8Array(raw)) !== e.crc) throw new ZipError('damaged');
      return raw;
    },
  };
}

// A cover or lyrics file beside the songs, small enough to take out whole.
async function besideFile(zip, e, title){
  const name = baseName(e.path);
  try{
    const f = new File([await inTime(openEntry(zip, e, isLrcName(name) ? 'text/plain' : 'image/jpeg'), patience(e.size))], name, { lastModified: e.date });
    Object.defineProperty(f, 'webkitRelativePath', { value: title.album + '/' + e.path });
    return f;
  }catch(_e){ return null; }   // a cover that can't be read never stops the songs
}

const goesBeside = n => isLrcName(n) || (isPageImageName(n) && (isFrontCoverName(n) || isBackCoverName(n)));

// What addZip() fills in as it goes. `code` is set when nothing more can be
// done with this zip: see zipSentence() for each.
export async function unpackZip(file){
  const title = zipTitle(file.name);
  const z = { file: file.name, inFolder: !!file.webkitRelativePath, artist: title.artist, album: title.album, art: null,
    songs: [], beside: [], extras: 0, code: null, added: 0, replaced: 0, broken: [], stalled: [], unplayable: [], tooLong: [], notSaved: [], tags: null, albumId: null };
  let entries;
  try{ entries = await inTime(readZip(file), patience()); }
  catch(e){ return Object.assign(z, { code: cantReach(e) ? 'unread' : e instanceof ZipError ? e.code : 'damaged' }); }
  const songs = entries.filter(e => e.size > 0 && audioType(baseName(e.path)))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  if(!songs.length) return Object.assign(z, { code: 'empty' });
  z.songs = songs.map(e => songFile(file, e, title));
  z.beside = (await Promise.all(entries.filter(e => goesBeside(baseName(e.path))).map(e => besideFile(file, e, title)))).filter(Boolean);
  const front = z.beside.find(f => isFrontCoverName(f.name));
  if(front) z.art = URL.createObjectURL(front);
  z.extras = entries.length - songs.length - z.beside.length;
  return z;
}

async function readSong(f){
  const raw = await f.arrayBuffer();
  return { tags: f.fixTags(readTags(raw, f.name)), meta: readHeader(raw) };
}

// Is a library song the same one? Both are on the same record already; two
// songs there can share a title, so the length decides, or the track
// number where a header doesn't give a length.
export function isSameSong(tags, durationSec, t){
  if(editionSongKey(tags.title) !== editionSongKey(t.tags.title) || nameKey(tags.artist) !== nameKey(t.tags.artist)) return false;
  if(durationSec && t.duration) return Math.abs(durationSec - t.duration) <= 2;
  return !tags.track || !t.tags.track || tags.track === t.tags.track;
}

// Compares the zip with the library, song by song, but only when its first
// readable song belongs to a record that's already here.
// `fresh`: songs to add. `better`: {file, mine, meta, load()} for songs you
// have in lower quality. `mine`: that lower quality, as a label. Throws when
// the phone stops answering for the zip (cantReach()).
export async function songsYouHave(z){
  const none = { fresh: z.songs, better: [], mine: '' };
  let first = null;
  for(const f of z.songs){ try{ first = await readSong(f); break; }catch(e){ if(cantReach(e)) throw e; } }   // the import loop names a damaged one
  if(!first) return none;
  z.album = first.tags.album; z.artist = first.tags.albumArtist; z.tags = first.tags;
  const id = albumKey({ tags: first.tags });
  if(!S.tracks.some(t => albumKey(t) === id)) return none;
  const fresh = [], better = [], taken = new Set(); let mineSpec = '';
  for(const f of z.songs){
    let r;
    try{ r = await readSong(f); }catch(e){ if(cantReach(e)) throw e; fresh.push(f); continue; }
    const key = albumKey({ tags: r.tags });
    const mine = S.tracks.find(t => !taken.has(t.id) && albumKey(t) === key && isSameSong(r.tags, r.meta.durationSec, t));
    if(!mine){ fresh.push(f); continue; }
    taken.add(mine.id);
    if(copyQuality(r.meta) <= copyQuality(mine.meta)) continue;
    mineSpec = specOf(mine.meta);
    better.push({ file: f, mine, meta: r.meta, load: () => loadCopy(f, mine) });
  }
  return { fresh, better, mine: mineSpec };
}

// The zip's copy of a song, as import.js's replaceAudio() takes it.
async function loadCopy(f, mine){
  const raw = await f.arrayBuffer(), m = readHeader(raw), g = m.rate ? m.gapless : null;
  return { blob: new Blob([raw], { type: f.type }), duration: m.durationSec || mine.duration, sizeBytes: raw.byteLength,
    gaplessDelaySec: g ? g.delay / m.rate : 0, gaplessPaddingSec: g ? g.padding / m.rate : 0,
    meta: { codec: m.codec || 'Audio', rate: m.rate || null, bits: m.bits || null, lossless: m.lossless === true, ch: m.ch || null } };
}

// One question for the whole record: 'use' the zip's copy or 'keep' yours.
// Closing the sheet keeps yours. Shares the new-edition sheet's box.
export function askBetterCopy({ art, title, mine, theirs }){
  return new Promise(resolve => {
    let pick = 'keep';
    setPathNote('', false, 'done');   // the sheet has the record's name on it now
    const overlay = $('#editionOverlay'), head = $('#editionHead'), body = $('#editionBody');
    const heading = 'A better copy of ' + title;
    const built = sheetHeader(heading);
    built.closeBtn.addEventListener('click', () => closeLayer('better-copy'));
    head.innerHTML = ''; head.appendChild(built);
    overlay.setAttribute('aria-label', heading);
    const row = el('div', 'better-copy');
    if(art){ const i = el('img'); i.src = art; i.alt = ''; row.appendChild(i); }
    row.appendChild(el('p', null, 'Yours is ' + mine + '. This one is ' + theirs + '.'));
    const stack = el('div', 'stack dup-actions');
    const use = el('button', 'p-btn p-btn--primary', 'Use the ' + theirs.split(' ')[0] + ' copy');
    use.type = 'button';
    use.addEventListener('click', () => { pick = 'use'; closeLayer('better-copy'); });
    const keep = el('button', 'p-btn', 'Keep mine');
    keep.type = 'button';
    keep.addEventListener('click', () => closeLayer('better-copy'));
    stack.appendChild(use); stack.appendChild(keep);
    body.innerHTML = '';
    body.appendChild(row);
    body.appendChild(el('p', 'note', 'Your plays and edits stay. It may get a new pressing.'));
    body.appendChild(stack);
    overlay.classList.add('open'); overlay.setAttribute('aria-hidden', 'false');
    openLayer('better-copy', () => {
      overlay.classList.remove('open'); overlay.setAttribute('aria-hidden', 'true');
      resolve(pick);
    }, { container: overlay });
  });
}

const list = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
const songs = n => n + (n === 1 ? ' song' : ' songs');

// What a zip came to when it isn't simply "added". Pure.
export function zipSentence(z){
  const album = '“' + z.album + '”';
  switch(z.code){
    case 'damaged': return z.file + ' is damaged or didn’t finish downloading. Download it again, then add it here.';
    case 'locked': return z.file + ' has a password, so Miziki can’t open it.';
    case 'empty': return z.inFolder ? '' : 'There’s no music in ' + z.file + '.';   // a folder can hold any zips at all
    case 'failed': return z.file + ' couldn’t be opened.';
    case 'unread': return album + ' didn’t finish, so nothing was added. Add the zip again.';
    case 'space': return album + ' needs ' + formatBytes(z.bytes) + ' and Miziki has ' + formatBytes(z.free) + ' free on this device.';
    case 'format': return 'This device can’t play the songs in ' + z.file + '. Download the album again as FLAC, ALAC or MP3.';
    case 'have': return 'You already have ' + album + ', so nothing was added.';
    case 'kept': return '';
  }
  const out = [], titles = names => names.map(n => '“' + tagsFromNames(n, z).title + '”');
  const them = z.broken.length > 1;
  if(z.broken.length || z.unplayable.length || z.stalled.length){
    const all = z.added + z.replaced + z.broken.length + z.unplayable.length + z.stalled.length;
    if(z.added + z.replaced) out.push('Added ' + (z.added + z.replaced) + ' of ' + songs(all) + ' from ' + album + '.');
  }
  if(z.broken.length) out.push(list(titles(z.broken)) + (them ? ' are' : ' is') + ' damaged in the zip, so download '
    + (z.added + z.replaced ? 'it' : album) + ' again to get ' + (them ? 'them.' : 'it.'));
  if(z.stalled.length) out.push(songs(z.stalled.length) + ' didn’t finish, so add the zip again to get ' + (z.stalled.length > 1 ? 'them.' : 'it.'));
  if(z.unplayable.length) out.push('This device can’t play ' + list(titles(z.unplayable)) + '.');
  if(z.tooLong.length) out.push('Too long to play in the web version of Miziki: ' + list(titles(z.tooLong)) + '.');
  if(z.notSaved.length) out.push('Not saved on this device: ' + list(titles(z.notSaved)) + '. ' + NOT_SAVED_WHY);
  return out.join(' ');
}

// { good: records that came in whole, problems: sentences to read }
export function zipSummary(done){
  const said = done.map(z => ({ z, text: zipSentence(z) }));
  return { good: said.filter(s => !s.text && !s.z.code && (s.z.added || s.z.replaced)).map(s => s.z), problems: said.map(s => s.text).filter(Boolean) };
}
