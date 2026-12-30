/* SV2, SV3 (docs/78_SEASON_VIDEOS.md): what the season's and the year's
   share videos are made of. Always calendar seasons, unlike the Listening
   screen's first view (the last 90 days), because songs are counted by
   season and a video keeps its name after it's shared. Reads the same counts as the screen itself,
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

// how far down the ranking to look for songs whose files are here (SV4)
const SONGS_OFFERED = 40;

const recordOf = albumId => {
  const d = S.albumDisplay[albumId] || { name: albumId, artist: '', art: null };
  return { albumId, name: d.name, artist: d.artist || '', art: d.art || null };
};

// one calendar season as the counts have it: its groove, and its albums'
// and songs' counts, which stay in this file
function seasonAt(stepsBack, now){
  const season = seasonAtOffset(now, stepsBack), summary = S.seasonSummaries[season.key] || {};
  return Object.assign(season, {
    entries: grooveEntries(Object.values(S.playedThrough).filter(e => e.at >= season.startMs && e.at < season.endMs)),
    albums: mergeCounts(sumBucketsInRange(S.albumPlayCountsByDay, season.startMs, season.endMs), summary.albums),
    songs: summary.tracks || {},
  });
}
const recordsIn = entries => [...new Set(entries.map(e => e.albumId))].map(recordOf);
function mostPlayed(albums, songs, { topAlbums, topSongs }){
  const album = topAlbums(albums, 1)[0], song = topSongs(songs, 1)[0];
  return {
    topAlbum: album ? recordOf(album.albumId) : null,
    topSong: song ? { name: song.title, artist: song.artist || '' } : null,
    songKeys: topSongs(songs, SONGS_OFFERED).map(s => s.trackKey),
  };
}

// Everything the season's video draws, or null for a season nothing was
// played through in. `records`: each record once, in the order it first
// came on.
export function seasonShareData(stepsBack, rankings, now = Date.now()){
  const season = seasonAt(stepsBack, now), { entries } = season;
  if(!entries.length) return null;
  const [year, name] = season.key.split('-');
  return {
    title: season.name, span: seasonSpan(season.startMs, season.endMs, now), stem: name + '-' + year,
    entries, records: recordsIn(entries), ...mostPlayed(season.albums, season.songs, rankings),
    ownerName: S.profile.name || null,
  };
}

// SV3: the year that has just ended, December to November, for its video.
// Only through the Winter after it: the played-through log keeps the whole
// year that long (sundown/rhythm.js's PLAYED_THROUGH_KEEP_DAYS). A season
// nothing was played through in gets no side, and a year needs two to be a
// record at all.
export function yearShareData(rankings, now = Date.now()){
  const month = new Date(now).getMonth();
  if(month > 1 && month < 11) return null;
  const year = new Date(now).getFullYear() - (month === 11 ? 0 : 1);
  const seasons = [4, 3, 2, 1].map(back => seasonAt(back, now)).filter(s => s.entries.length);
  if(seasons.length < 2) return null;
  const all = field => seasons.reduce((sum, s) => mergeCounts(sum, s[field]), {});
  const entries = seasons.flatMap(s => s.entries);
  return {
    title: String(year), stem: String(year), discs: Math.ceil(seasons.length / 2),
    seasons: seasons.map(s => ({
      title: s.name, span: MONTHS[new Date(s.startMs).getMonth()] + ' to ' + MONTHS[new Date(s.endMs - 1).getMonth()],
      entries: s.entries, records: recordsIn(s.entries), songKeys: rankings.topSongs(s.songs, SONGS_OFFERED).map(t => t.trackKey),
    })),
    entries, records: recordsIn(entries), ...mostPlayed(all('albums'), all('songs'), rankings),
    ownerName: S.profile.name || null,
  };
}
