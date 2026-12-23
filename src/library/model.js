/* ================= library model =================
   Pure library-indexing helpers moved out of main.js's "library",
   "favorites" and "persistence" sections (step 5a) — sort comparators,
   grouping, and track id/index lookups. No DOM, no storage: everything
   here reads only S.tracks and the small per-album prefs on S. */
import { S } from '../state.js';
import { letterKeyFor } from '../ui/letter-rail.js';
import { nameKey } from '../util/text.js';
import { albumKey, isSplitKey } from './album-key.js';
import { groupByLeadArtist } from './lead-artist.js';

// Ken's 2026-11-10 call, resolving a judgment call flagged in LB7 (PR #436):
// the letter rail (src/ui/letter-rail.js) always shows "#" after "Z", so the
// real list order has to agree. A plain localeCompare({numeric:true}) would
// put a digit-prefixed or otherwise unlettered name *before* "A" (digits
// sort below letters), so anything letterKeyFor() buckets under '#' -- the
// exact same rule the rail itself uses -- is pushed after every lettered
// name first; within the same bucket (both lettered, or both '#') the
// original natural compare still decides the order.
export const byName = (a,b) => {
  const hashA = letterKeyFor(a) === '#' ? 1 : 0;
  const hashB = letterKeyFor(b) === '#' ? 1 : 0;
  if(hashA !== hashB) return hashA - hashB;
  return String(a).localeCompare(String(b), undefined, {sensitivity:'base', numeric:true});
};

export const trackSort = (a,b) => (S.tracks[a].tags.disc - S.tracks[b].tags.disc)
  || (S.tracks[a].tags.track - S.tracks[b].tags.track)
  || byName(S.tracks[a].tags.title, S.tracks[b].tags.title);

export function allIdx(){ return S.tracks.map((_,i) => i); }

// [name, indices] pairs. Albums are grouped by record (albumKey()), so two
// spellings of a title are one entry and two artists' records on one title
// are two entries with the same name.
export function groupBy(key){
  if(key === 'album') return groupAlbums(allIdx());
  // MZF-1 rule 9 (library/lead-artist.js): artists are grouped by each
  // record's lead artist, so a featured name never makes an entry of its own
  if(key === 'artist') return groupByLeadArtist().sort((a,b) => byName(a[0], b[0]));
  const m = new Map();
  S.tracks.forEach((t,i) => {
    const k = t.tags[key];
    if(!m.has(k)) m.set(k, []);
    m.get(k).push(i);
  });
  return [...m.entries()].sort((a,b) => byName(a[0], b[0]));
}

// [title, indices, albumId] for each record the songs in `idx` are on.
export function groupAlbums(idx){
  const m = new Map();
  idx.forEach(i => {
    const id = albumKey(S.tracks[i]);
    if(!m.has(id)) m.set(id, []);
    m.get(id).push(i);
  });
  return [...m.entries()].map(([id, own]) => [S.tracks[own[0]].tags.album, own, id])
    .sort((a,b) => byName(a[0], b[0]) || byName(S.tracks[a[1][0]].tags.albumArtist || '', S.tracks[b[1][0]].tags.albumArtist || ''));
}

/* orders and playlists are saved as track ids, never as positions —
   positions mean nothing once the library is rebuilt */
export const idOf = i => (S.tracks[i] ? S.tracks[i].id : null);
export const idxOf = id => S.tracks.findIndex(t => t.id === id);

// UN5 (docs/36_UNIFORMITY.md point 5): a song row's subline drops "·
// CODEC · lossy" when it's the same on every row of a typical library --
// shown only for a track whose format differs from the library's own most
// common one. Pure/testable: takes the tracks array directly rather than
// reading S, so a caller (or a test) can pass any list.
export function mostCommonFormat(tracks){
  const counts = new Map();
  tracks.forEach(t => {
    const key = t.meta.codec + '|' + (t.meta.lossless ? '1' : '0');
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  let best = null, bestCount = 0;
  for(const [key, count] of counts){
    if(count > bestCount){ bestCount = count; best = key; }
  }
  if(!best) return null;
  const [codec, lossless] = best.split('|');
  return { codec, lossless: lossless === '1' };
}

// '' when t's format matches `common` (the library's most common one, or
// null for a library of one track/format), else the same " · CODEC[ ·
// lossy]" suffix the subline always showed before this point.
export function formatSuffix(t, common){
  if(common && t.meta.codec === common.codec && t.meta.lossless === common.lossless) return '';
  return ' · ' + t.meta.codec + (t.meta.lossless ? '' : ' · lossy');
}

// UN5 point 3: a grouped crate section (genre:/decade:) reads "{n} in
// {section}" ("1 in Ambient"); A-Z and the virtual bins keep "{n} records"
// -- section.key's own prefix (src/crate/model.js's buildCrateModel) is
// the one place that already distinguishes a real group from a plain list.
export function crateCountLabel(count, section){
  const grouped = section && (section.key.startsWith('genre:') || section.key.startsWith('decade:'));
  if(grouped) return count + ' in ' + section.label;
  return count + (count === 1 ? ' record' : ' records');
}

// LB8 (docs/36A_LIBRARY_AND_LAUNCH.md decision 10): the Artists list's own
// round photo is "the artist's most-played record's cover" -- one
// representative track index per album (first-seen order within `idx`,
// so an artist who's never been played still gets a deterministic photo
// rather than whichever album the sort order happens to put first) with
// the most full plays (`sessionCounts`, the same per-record counter
// history/achievements.js's topAlbums()/topAlbumsFromCounts() already
// read) winning; ties go to whichever album was seen first. `albumKeyFn`
// is passed in rather than imported so this stays a pure function of its
// own arguments, no different from byName/trackSort above.
// LB8 (docs/36A_LIBRARY_AND_LAUNCH.md decision 9): "every display of
// [parseTags' 'Unknown Artist' fallback] is replaced" -- anywhere a
// track's own artist shows as plain text to the listener (a song row, a
// song's ⋯ menu), this returns '' instead of the literal fallback
// string, rather than printing it as if it were a real artist name. A
// real *album* that merely lacks an artist tag (still has an album tag)
// is a different case decision 9 leaves alone -- its own "Unknown
// Artist" still shows wherever an album's artist does today.
export function displayArtist(artist){
  return artist === 'Unknown Artist' ? '' : artist;
}

export function mostPlayedTrackIdxFor(idx, tracks, sessionCounts, albumKeyFn){
  const albumAt = new Map();
  idx.forEach(i => { const alb = albumKeyFn(tracks[i]); if(!albumAt.has(alb)) albumAt.set(alb, i); });
  let best = null, bestPlays = -1;
  albumAt.forEach(i => {
    const plays = sessionCounts[albumKeyFn(tracks[i])] || 0;
    if(plays > bestPlays){ bestPlays = plays; best = i; }
  });
  return best;
}

// What a record's saved order (S.albumSort/S.albumOrder) is kept under: its
// title as the tags spell it, which is how both have always been saved and
// backed up -- whichever spelling has one, if its songs differ. A record
// split from another on the same title uses its own key.
export function albumOrderKey(albumId){
  if(isSplitKey(albumId)) return albumId;
  let first = null;
  for(const t of S.tracks){
    if(albumKey(t) !== albumId) continue;
    const title = t.tags.album;
    if(Object.prototype.hasOwnProperty.call(S.albumSort || {}, title)) return title;
    if(first === null) first = title;
  }
  return first === null ? albumId : first;
}

// The order a record plays in when it's started from outside the
// gatefold (the crate's Play buttons): the same order the gatefold lists
// it in -- by title, the saved Track order, or disc and track number --
// kept to this record's own tracks. Unlike albumTracks() below it never
// writes S.albumOrder, since `base` may be only part of the album.
export function albumPlayOrder(albumId, base){
  const sorted = base.slice().sort(trackSort);
  const album = albumOrderKey(albumId);
  const mode = (S.albumSort && S.albumSort[album]) || 'auto';
  if(mode === 'title') return base.slice().sort((a,b) => byName(S.tracks[a].tags.title, S.tracks[b].tags.title));
  const ord = mode === 'manual' && S.albumOrder && S.albumOrder[album];
  if(ord){
    const pos = new Map(ord.map((id, k) => [id, k]));
    const saved = sorted.filter(i => pos.has(idOf(i))).sort((a,b) => pos.get(idOf(a)) - pos.get(idOf(b)));
    return saved.concat(sorted.filter(i => !pos.has(idOf(i))));
  }
  return sorted;
}

// Whose songs a record holds. Two artists on one title are only told apart
// when their track numbers repeat (library/album-splits.js), so a record can
// still hold more than one artist's songs: the Remove confirm names them.
export function albumArtistNames(albumId){
  const names = new Map();
  S.tracks.forEach(t => {
    if(albumKey(t) !== albumId) return;
    const name = t.tags.albumArtist || t.tags.artist || 'Unknown Artist';
    const key = nameKey(name);
    if(!names.has(key)) names.set(key, name);
  });
  return [...names.values()];
}
// '' unless more than one artist's songs would go.
export function removeAlbumWarning(names){
  if(names.length < 2) return '';
  const shown = names.length > 3 ? names.slice(0, 2).concat((names.length - 2) + ' other artists') : names;
  return 'This record holds songs by ' + shown.slice(0, -1).join(', ') + ' and ' + shown[shown.length - 1]
    + '. All of them will be removed. ';
}

// A record's tracks, by its albumKey(), in the order it plays.
export function albumTracks(albumId){
  const base = allIdx().filter(i => albumKey(S.tracks[i]) === albumId);
  const album = albumOrderKey(albumId);
  const mode = S.albumSort[album] || 'auto';
  if(mode === 'title') return base.sort((a,b) => byName(S.tracks[a].tags.title, S.tracks[b].tags.title));
  if(mode === 'manual'){
    // S.albumOrder[album] holds track ids, not positions (F3 spec) — ids
    // the user can no longer see (forgotten, not yet reconnected) just
    // stay in the saved order rather than being dropped from it
    let ord = S.albumOrder[album];
    if(!ord) ord = base.slice().sort(trackSort).map(idOf);
    base.forEach(i => { const id = idOf(i); if(ord.indexOf(id) < 0) ord.push(id); });   // pick up newly added files
    S.albumOrder[album] = ord;
    const baseSet = new Set(base);
    return ord.map(idxOf).filter(i => i >= 0 && baseSet.has(i));
  }
  return base.sort(trackSort);
}
