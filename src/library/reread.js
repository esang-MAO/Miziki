/* ================= reading stored files again =================
   Songs added before a reader was fixed keep what it got wrong: no names,
   the wrong format, or a CD-quality file shown as hi-res. Once per song,
   while nothing plays, the file is read again, on this device, and only
   what was wrong is changed. The song keeps its id, so its playlists, its
   edits and its place in the library stay; its play counts move with its
   name. */
import { S } from '../state.js';
import { storage, tracks, overlays } from '../storage/repo.js';
import { readHeader, readTags, readDetails, findArtworkBlob } from './tags/index.js';
import { READ_VERSION } from './tags/version.js';
import { runIdlePass } from './thumbs.js';
import { albumKey, albumPressingTrack, trackIdentityKey, trackTier } from '../record-art/tiers.js';
import { moveSongHistory } from '../history/rekey.js';
import { migrateChartVersion } from '../history/sessions.js';

// The formats the readers could get wrong, a FLAC or Ogg read as something
// else, and any song with no album. An id is "file name|size|modified".
const DOUBTFUL = new Set(['AIFF', 'MP4 audio', 'MP1', 'MP2', 'Audio']);
const TRUE_TYPE = { flac: ['FLAC'], ogg: ['Vorbis', 'Opus'], oga: ['Vorbis', 'Opus'], opus: ['Opus'] };
const fileName = t => t.id.replace(/\|\d+\|\d+$/, '');
const namesOf = t => t.embeddedTags || t.tags;
function doubtful(t){
  if(!t.stored || t.read === READ_VERSION) return false;
  const codec = t.meta && t.meta.codec, expected = TRUE_TYPE[fileName(t).split('.').pop().toLowerCase()];
  return DOUBTFUL.has(codec) || namesOf(t).album === 'Unknown Album' || !!(expected && !expected.includes(codec));
}

const MEASURED = ['loudness', 'hookStart', 'hookEnd', 'headSilenceSec', 'tailSilenceSec'];

function metaFrom(h, was){
  return { codec: h.codec || was.codec, rate: h.rate || was.rate || null, bits: h.bits || null,
    lossless: h.lossless === true, ch: h.ch || was.ch || null };
}

async function giveNames(t, raw, tags){
  const saved = await overlays.get(t.id);
  const edits = Object.assign({}, saved && saved.fields), detailEdits = {};
  ['genre', 'year'].forEach(k => { if(k in edits){ detailEdits[k] = edits[k]; delete edits[k]; } });
  const details = readDetails(raw);
  MEASURED.forEach(k => { if(t.details && t.details[k] !== undefined) details[k] = t.details[k]; });
  t.embeddedTags = tags;
  t.embeddedDetails = Object.assign({}, details);
  t.tags = Object.assign({}, tags, edits);
  t.details = Object.assign({}, details, detailEdits);
  t.name = t.tags.title;
  const art = t.art ? null : findArtworkBlob(raw);
  if(art) t.art = t.embeddedArt = URL.createObjectURL(art);
  return { details, art };
}

// Resolves true when anything changed, so the caller can redraw.
export async function rereadFiles(){
  if(!storage.available()) return false;
  const moved = [], albums = new Set();
  let changed = false;
  await runIdlePass(S.tracks.filter(doubtful), async t => {
    try{
      const was = t.meta || {};
      const blob = await tracks.audio(t.id);
      if(!blob) return;
      const raw = await blob.arrayBuffer();
      // deleted, or a better copy put in its place, while it was being read
      if(!S.tracks.includes(t) || (t.meta || was) !== was) return;
      const meta = metaFrom(readHeader(raw), was);
      const oldKey = trackIdentityKey(t), had = namesOf(t);
      const tags = readTags(raw, fileName(t));
      const named = had.album === 'Unknown Album' && (tags.album !== had.album || tags.artist !== had.artist);
      const found = named ? await giveNames(t, raw, tags) : null;
      if(named || Object.keys(meta).some(k => meta[k] !== (was[k] || (k === 'lossless' ? false : null)))) changed = true;
      t.meta = meta;
      t.read = READ_VERSION;
      albums.add(albumKey(t));
      await tracks.update(t.id, rec => {
        rec.meta = meta;
        rec.read = READ_VERSION;
        if(!found) return;
        rec.tags = tags;
        rec.details = found.details;
        if(found.art) rec.art = found.art;
      });
      if(named) moved.push([oldKey, trackIdentityKey(t)]);
    }catch(_e){ /* left as it was; the next launch tries again */ }
  });
  if(!changed) return false;
  // Two songs can share an old, nameless key, and then there's no telling
  // whose plays they were, so they stay where they are.
  const still = new Set(S.tracks.map(trackIdentityKey)), seen = {};
  moved.forEach(([old]) => { seen[old] = (seen[old] || 0) + 1; });
  await moveSongHistory(moved.filter(([old, key]) => old !== key && seen[old] === 1 && !still.has(old)));
  // A pressing found while the file's quality was read wrong is drawn again.
  let redraw = false;
  albums.forEach(id => {
    const rec = S.collection[id], t = rec && albumPressingTrack(id);
    if(t && rec.tier !== trackTier(t)){ rec.chartVersion = 0; redraw = true; }
  });
  if(redraw) await migrateChartVersion();
  return true;
}
