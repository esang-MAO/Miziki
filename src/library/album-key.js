/* ================= which record a song is on =================
   albumKey() is the id everything about an album is saved under: plays,
   pressings, cover art, backup. It is the album's title, normalised, so
   two spellings of one title are one record and nothing saved before two
   artists could share a title ever moves.

   S.albumSplits holds the two exceptions, both written by
   library/album-splits.js and backed up:
     {titleKey: {artistKey: group}}  titles shared by different artists.
       '' is the group that keeps the plain title key (and the history
       saved under it); any other group gets a key of its own.
     {'|': {titleKey: ''}}  titles with no Latin letters or digits all used
       to share the key ''. This names the one that keeps it.
   Neither part of a key ever contains '|' itself (util/text.js). */
import { S } from '../state.js';
import { nameKey } from '../util/text.js';

export const SHARED_BLANK = '|';
const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

// The key for each title is worked out once and kept: looking up an album
// walks every song, and the Profile and Records screens do that for each
// record they draw. A title always gives the same key, so nothing needs
// updating when songs are added, edited or deleted.
const titleKeys = new Map();
export function albumTitleKey(t){
  const album = t.tags.album;
  let key = titleKeys.get(album);
  if(key === undefined) titleKeys.set(album, key = nameKey(album));
  return key;
}
export function albumArtistKey(t){ return nameKey(t.tags.albumArtist || t.tags.artist); }

// The title half of the key on its own, the same for every artist.
export function albumBaseKey(t){
  const title = albumTitleKey(t);
  return has(S.albumSplits && S.albumSplits[SHARED_BLANK], title) ? '' : title;
}
export function albumKey(t){
  const title = albumTitleKey(t);
  if(!has(S.albumSplits, title)) return albumBaseKey(t);
  const groups = S.albumSplits[title], artist = albumArtistKey(t);
  const group = has(groups, artist) ? groups[artist] : '';
  return group ? albumBaseKey(t) + '|' + group : albumBaseKey(t);
}
export const isSplitKey = albumId => String(albumId).includes('|');
