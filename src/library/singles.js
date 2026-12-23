/* ================= the singles pocket (MZF-1 rule 6, docs/70_MIZIKI_FORMAT.md) =================
   A single you own whose song is on an album by the same album artist
   sits in that album's pocket, inside the gatefold, as its own 7″ sleeve.
   It isn't folded into the album and stays in the crate as its own record.
   A single is a record of up to SINGLE_MAX_TRACKS songs named for one of
   the album's songs ("Ocean Floor", "Ocean Floor - Single", "Ocean Floor
   (Radio Edit) - EP"). Without MusicBrainz they go in the order you added
   them; with it (library/discography.js), in release order. Either way
   they show their order, never dates. Singles you don't own
   aren't shown. */
import { S } from '../state.js';
import { albumKey } from './album-key.js';
import { baseSongTitle, singleBaseTitle } from '../format/plan.js';
import { nameKey, normKey } from '../util/text.js';
import { discographyFor, singleReleaseDate } from './discography.js';

export const SINGLE_MAX_TRACKS = 4;
const LOOSE = 'Unknown Album';
const artistOf = t => nameKey(t.tags.albumArtist || t.tags.artist);

// Is the record titled `albumTitle` a single of the song `songTitle`?
export function isSingleOf(albumTitle, songTitle){
  const single = singleBaseTitle(albumTitle);
  return !!single && single === baseSongTitle(songTitle);
}

// The singles you own of the songs on album `albumId`'s main LP (`mainIdx`,
// indices into S.tracks), first added first: [{albumId, title, song, idx,
// order}] where order is 1 for the 1st single.
export function albumSingles(albumId, mainIdx){
  if(!mainIdx || !mainIdx.length) return [];
  const first = S.tracks[mainIdx[0]];
  if(!first) return [];
  const artist = artistOf(first);
  const songs = new Map(mainIdx.map(i => [baseSongTitle(S.tracks[i].tags.title), S.tracks[i].tags.title]));
  const records = new Map();
  S.tracks.forEach((t, i) => {
    if(!t || !t.tags || !t.tags.album || t.tags.album === LOOSE || artistOf(t) !== artist) return;
    const key = albumKey(t);
    if(key === albumId) return;
    let rec = records.get(key);
    if(!rec){ rec = { albumId: key, title: t.tags.album, idx: [], addedAt: Infinity }; records.set(key, rec); }
    rec.idx.push(i);
    rec.addedAt = Math.min(rec.addedAt, t.addedAt || 0);
  });
  const out = [];
  records.forEach(rec => {
    if(rec.idx.length > SINGLE_MAX_TRACKS) return;
    const song = singleBaseTitle(rec.title);
    if(!song || !songs.has(song)) return;
    out.push({ albumId: rec.albumId, title: rec.title, song: songs.get(song), idx: rec.idx, addedAt: rec.addedAt });
  });
  // PR 8: with the artist's discography from MusicBrainz, release order;
  // a single it doesn't date goes after those it does, by when you added it.
  const items = discographyFor(first.tags.albumArtist || first.tags.artist);
  out.forEach(s => { s.date = items ? singleReleaseDate(items, singleBaseTitle(s.title)) : ''; });
  out.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.addedAt - b.addedAt || (a.albumId < b.albumId ? -1 : 1));
  return out.map((s, k) => ({ albumId: s.albumId, title: s.title, song: s.song, idx: s.idx, order: k + 1 }));
}

// "1st single", "2nd single", "3rd single", "11th single".
export function singleOrderText(n){
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th';
  return n + suffix + ' single';
}

// Rule 6's one question: a song you're adding that's the same recording
// as one you have on its single or its album (same artist, same title,
// within 2 seconds) goes to the duplicates sheet, which asks whether to
// keep both copies.
export function isSingleCopyOf(newTags, t, newDuration, toleranceSec){
  if(!t || !t.tags || !newTags) return false;
  if(normKey(newTags.albumArtist || newTags.artist) !== normKey(t.tags.albumArtist || t.tags.artist)) return false;
  if(normKey(newTags.title) !== normKey(t.tags.title)) return false;
  if(Math.abs((t.duration || 0) - (newDuration || 0)) > toleranceSec) return false;
  if(nameKey(newTags.album || '') === nameKey(t.tags.album || '')) return false;
  return isSingleOf(newTags.album || '', newTags.title) || isSingleOf(t.tags.album || '', t.tags.title);
}
