/* SV2 (docs/78_SEASON_VIDEOS.md): what the season's share video is made
   of. Always a calendar season, unlike the Listening screen's first view
   (the last 90 days), because songs are counted by season and a video keeps
   its name after it's shared. Reads the same counts as the screen itself,
   and names the most played song and album without saying how often.

   The two rankings are handed in (history/achievements.js's
   topAlbumsFromCounts() and topTracksFromCounts()), so this file stays out
   of the profile's import cycle. */
import { S } from '../state.js';
import { seasonAtOffset, sumBucketsInRange, mergeCounts } from '../sundown/rhythm.js';
import { grooveEntries } from './season-groove.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "Sep to Nov 2026", "Dec 2026 to Feb 2027". A season still going ends
// with the month it is now: "Dec 2026".
export function seasonSpan(startMs, endMs, now){
  const a = new Date(startMs), b = new Date(Math.min(endMs - 1, now));
  const from = MONTHS[a.getMonth()], to = MONTHS[b.getMonth()];
  if(a.getFullYear() !== b.getFullYear()) return from + ' ' + a.getFullYear() + ' to ' + to + ' ' + b.getFullYear();
  return (from === to ? from : from + ' to ' + to) + ' ' + a.getFullYear();
}

const recordOf = albumId => {
  const d = S.albumDisplay[albumId] || { name: albumId, artist: '', art: null };
  return { albumId, name: d.name, artist: d.artist || '', art: d.art || null };
};

// Everything the season's video draws, or null for a season nothing was
// played through in. `records`: each record once, in the order it first
// came on.
export function seasonShareData(stepsBack, { topAlbums, topSongs }, now = Date.now()){
  const season = seasonAtOffset(now, stepsBack);
  const entries = grooveEntries(Object.values(S.playedThrough).filter(e => e.at >= season.startMs && e.at < season.endMs));
  if(!entries.length) return null;
  const summary = S.seasonSummaries[season.key] || {};
  const albums = mergeCounts(sumBucketsInRange(S.albumPlayCountsByDay, season.startMs, season.endMs), summary.albums);
  const album = topAlbums(albums, 1)[0], song = topSongs(summary.tracks || {}, 1)[0];
  const [year, name] = season.key.split('-');
  return {
    title: season.name, span: seasonSpan(season.startMs, season.endMs, now), stem: name + '-' + year,
    entries, records: [...new Set(entries.map(e => e.albumId))].map(recordOf),
    topAlbum: album ? recordOf(album.albumId) : null,
    topSong: song ? { name: song.title, artist: song.artist || '' } : null,
    ownerName: S.profile.name || null,
  };
}
