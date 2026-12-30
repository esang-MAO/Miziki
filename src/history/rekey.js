/* ================= saved keys that have changed =================
   Runs once per launch, after every counter is loaded, and finds nothing to
   do once it has run on a library.

   A song title with no Latin letters or digits used to be saved as a blank,
   so all of an artist's such songs on one album shared one count. Where
   only one song in the library can own that count it moves to the song's own
   key. Where several can, there's no telling whose plays they were: it is
   left where it is and each song starts fresh.

   "Keep for…" was saved under the album title as typed, while everything
   that reads it looks under the album's key. */
import { S, touchBackupKey } from '../state.js';
import { normKey } from '../util/text.js';
import { meta } from '../storage/repo.js';
import { albumKey, trackIdentityKey } from '../record-art/tiers.js';
import { persistTrackPlayCounts, persistTrackMetalEligiblePlays, persistAlbumKeptFor, persistSeasonSummaries } from './sessions.js';
import { persistTrackDisplay } from '../library/thumbs.js';

const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

async function rekeySongs(){
  const owners = new Map();
  S.tracks.forEach(t => {
    if(normKey(t.tags.title)) return;
    const key = trackIdentityKey(t);
    const old = normKey(t.tags.artist) + '|' + normKey(t.tags.album) + '|';
    if(key === old) return;
    if(!owners.has(old)) owners.set(old, new Set());
    owners.get(old).add(key);
  });
  const pairs = [];
  owners.forEach((keys, old) => { if(keys.size === 1) pairs.push([old, [...keys][0]]); });
  return moveSongHistory(pairs);
}

// Moves everything saved under a song's old key to its new one, for each
// [old, new] pair. Also how a song whose names were read again keeps its
// plays (library/reread.js). True when anything moved.
export async function moveSongHistory(pairs){
  const merged = S.mergedStats || {};
  // SV1 (docs/78_SEASON_VIDEOS.md): each season's songs are counts under the same keys
  const seasonSongs = [S.seasonSummaries, merged.seasonSummaries].flatMap(m => Object.values(m || {}).map(s => s.tracks));
  const counts = [S.trackPlayCounts, S.trackMetalEligiblePlays, merged.trackPlayCounts, merged.trackMetalEligiblePlays, ...seasonSongs];
  const moved = [];
  pairs.forEach(([old, key]) => {
    if(![...counts, S.trackLastPlayed, S.trackDisplay, S.trackMarks].some(map => has(map, old))) return;
    counts.forEach(map => {
      if(!has(map, old)) return;
      map[key] = (map[key] || 0) + map[old];
      delete map[old];
    });
    if(has(S.trackLastPlayed, old)){
      S.trackLastPlayed[key] = Math.max(S.trackLastPlayed[key] || 0, S.trackLastPlayed[old]);
      delete S.trackLastPlayed[old];
    }
    [S.trackDisplay, S.trackMarks].forEach(map => {
      if(!has(map, old)) return;
      if(!has(map, key)) map[key] = map[old];
      delete map[old];
    });
    touchBackupKey('trackMarks', old); touchBackupKey('trackMarks', key);
    moved.push(old, key);
  });
  if(!moved.length) return false;
  await persistTrackPlayCounts();
  await persistTrackMetalEligiblePlays();
  await persistSeasonSummaries();
  await meta.put('trackLastPlayed', S.trackLastPlayed);
  if(S.mergedStats) await meta.put('mergedStats', S.mergedStats);
  await persistTrackDisplay(moved);
  return true;
}

async function rekeyKeptFor(){
  const changed = [];
  S.tracks.forEach(t => {
    const title = t.tags.album, id = albumKey(t);
    if(title === id || !has(S.albumKeptFor, title)) return;
    if(!has(S.albumKeptFor, id)) S.albumKeptFor[id] = S.albumKeptFor[title];
    delete S.albumKeptFor[title];
    changed.push(title, id);
  });
  if(changed.length) await persistAlbumKeptFor(changed);
  return changed.length > 0;
}

// True when anything moved, so the caller can save the stamps with it.
export async function rekeySavedHistory(){
  const songs = await rekeySongs();
  const kept = await rekeyKeptFor();
  return songs || kept;
}
