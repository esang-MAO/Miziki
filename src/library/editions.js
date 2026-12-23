/* ================= new editions (MZF-1 rule 7, docs/70_MIZIKI_FORMAT.md) =================
   An album you add whose title matches one you have once edition words are
   set aside ("Golden Hour (Deluxe)" and "Golden Hour"), by the same album
   artist, gets one question on import: add it to that record, or keep it
   separate. The answer is saved in S.albumEditions, backed up per key:
     {editionKey: {base: baseAlbumKey, at: ms}}   added to that record
     {editionKey: {base: '', at: ms}}             kept separate
   editionKey is the edition's own albumKey() before the join
   (rawAlbumKey(), library/album-key.js), which then answers the base's key
   for every song on it, so plays, pressings, wear and marks stay the
   record's. A song you already have isn't added twice: your copy stays,
   unless the new one is a remaster (its title says so, or its length
   differs by more than 2 seconds), whose file then takes your copy's
   place under your copy's own id. The record isn't sealed again, sits in
   New arrivals for two weeks with a "New edition" sticker, and the new
   songs go to its extras or versions record, so its sides don't move. */
import { S, touchBackupKey } from '../state.js';
import { rawAlbumKey } from './album-key.js';
import { isNewEditionOf } from '../format/plan.js';
import { normKey } from '../util/text.js';
import { discographyFor, isMbEditionOf } from './discography.js';

export const NEW_EDITION_WINDOW_MS = 14 * 24 * 3600 * 1000;
export const REMASTER_LENGTH_SEC = 2;
const REMASTER_WORD = /\bremaster(ed)?\b/i;

const albumArtistOf = t => t.tags.albumArtist || t.tags.artist;

// The song a track is, for telling a copy you have from a new one: its
// title with any remaster note taken off ("Lagos Rain (Remastered 2024)",
// "Lagos Rain - 2024 Remaster" → "lagos rain"), and nothing else, so a
// remix stays its own song.
export function editionSongKey(title){
  let s = String(title || '');
  s = s.replace(/\s*[([]([^)\]]*)[)\]]/g, (m, inner) => REMASTER_WORD.test(inner) ? '' : m);
  s = s.replace(/\s+[-–—]\s+(.*)$/, (m, tail) => REMASTER_WORD.test(tail) ? '' : m);
  return normKey(s);
}

// Is `fresh` a remaster of `mine`, the copy you have of the same song?
export function isRemasterOf(fresh, mine){
  const says = REMASTER_WORD.test(fresh.tags.title || '') && !REMASTER_WORD.test(mine.tags.title || '');
  return says || Math.abs((fresh.duration || 0) - (mine.duration || 0)) > REMASTER_LENGTH_SEC;
}

// The new editions an import brought in: for each album new to this batch
// that no answer covers yet, the record you already had that it's an
// edition of, with what joining would do. `before` is the set of album
// keys in the library before the batch; `batch` the songs it added.
export function findNewEditions(tracks, batch, before){
  const out = [];
  const seen = new Set();
  const existing = new Map();
  tracks.forEach(t => {
    const k = rawAlbumKey(t);
    if(before.has(k) && !existing.has(k) && !batch.includes(t)) existing.set(k, t);
  });
  batch.forEach(t => {
    const key = rawAlbumKey(t);
    if(seen.has(key) || before.has(key) || hasAnswer(key)) return;
    seen.add(key);
    for(const [baseKey, b] of existing){
      if(!isEditionOf(t, b)) continue;
      out.push(editionPlan(tracks, key, baseKey));
      break;
    }
  });
  return out;
}
// By the edition words, or (PR 8) exactly, from the artist's discography
// on MusicBrainz, when it's known (library/discography.js).
function isEditionOf(t, b){
  if(isNewEditionOf(t.tags.album, albumArtistOf(t), b.tags.album, albumArtistOf(b))) return true;
  if(normKey(albumArtistOf(t)) !== normKey(albumArtistOf(b))) return false;
  return isMbEditionOf(t.tags.album, b.tags.album, discographyFor(albumArtistOf(b)));
}
function hasAnswer(key){ return !!S.albumEditions && Object.prototype.hasOwnProperty.call(S.albumEditions, key); }

// What adding the edition at `key` to the record at `baseKey` would do:
// which of its songs are new, which are copies you have (kept), and which
// are remasters of them (replacing your files).
export function editionPlan(tracks, key, baseKey){
  const fresh = tracks.filter(t => rawAlbumKey(t) === key);
  const mine = tracks.filter(t => rawAlbumKey(t) === baseKey);
  const bySong = new Map(mine.map(t => [editionSongKey(t.tags.title), t]));
  const plan = { key, baseKey, title: fresh[0] ? fresh[0].tags.album : '', baseTitle: mine[0] ? mine[0].tags.album : '',
    artist: fresh[0] ? albumArtistOf(fresh[0]) : '', haveCount: mine.length, added: [], copies: [], remasters: [] };
  fresh.forEach(t => {
    const have = bySong.get(editionSongKey(t.tags.title));
    if(!have) plan.added.push(t);
    else if(isRemasterOf(t, have)) plan.remasters.push({ fresh: t, mine: have });
    else plan.copies.push(t);
  });
  return plan;
}

// Saves an answer: base '' keeps the edition separate.
export function saveEditionAnswer(key, baseKey, now = Date.now()){
  if(!S.albumEditions) S.albumEditions = {};
  S.albumEditions[key] = { base: baseKey || '', at: now };
  touchBackupKey('albumEditions', key);
}

// The record a new edition was added to in the last two weeks, for its
// "New edition" sticker.
export function isNewEditionRecord(albumId, now = Date.now()){
  const map = S.albumEditions || {};
  return Object.keys(map).some(k => map[k] && map[k].base === albumId && now - (map[k].at || 0) < NEW_EDITION_WINDOW_MS);
}

// A backed-up map, checked on a pull: only {base: string, at: number}
// entries whose base names no other edition.
export function cleanAlbumEditions(map){
  const out = {};
  Object.keys(map || {}).forEach(k => {
    const e = map[k];
    if(!e || typeof e !== 'object' || typeof e.base !== 'string' || !(typeof e.at === 'number')) return;
    if(e.base === k) return;
    out[k] = { base: e.base, at: e.at };
  });
  Object.keys(out).forEach(k => { if(out[k].base && out[out[k].base] && out[out[k].base].base) out[k] = { base: out[out[k].base].base, at: out[k].at }; });
  return out;
}
