/* ================= what an album's own songs say about it =================
   TH (docs/71_THREADS.md): pure readers of S.tracks, moved here unchanged
   from crate/model.js (which re-exports labelKeyFor, albumArtistFor and
   albumYearFor for its existing callers) so library/threads.js can use them
   without joining the app's large import cycle. */
import { S } from '../state.js';
import { normKey } from '../util/text.js';

export function titleCaseGenre(s){
  return s.split(/\s+/).filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}
export function firstGenreValue(raw){ return raw ? raw.split(/[;,]/)[0].trim() : ''; }

// "Blue Note" and "Blue Note Records" are one label: case, spacing,
// punctuation and a trailing company word don't split it.
const LABEL_SUFFIX = /\s+(records|recordings|music|entertainment|label|ltd\.?|inc\.?|llc)\s*$/i;
export function labelKeyFor(name){
  let s = String(name || '').trim();
  for(let i = 0; i < 2; i++) s = s.replace(LABEL_SUFFIX, '');
  return normKey(s.replace(/[.,]/g, '').replace(/\s+/g, ' ').trim());
}

export function albumGenreFor(idx){
  const counts = new Map();
  idx.forEach((i, pos) => {
    const g = firstGenreValue(S.tracks[i].details && S.tracks[i].details.genre);
    if(!g) return;
    const key = g.toLowerCase();
    if(!counts.has(key)) counts.set(key, {count:0, display:titleCaseGenre(g), firstPos:pos});
    counts.get(key).count++;
  });
  if(!counts.size) return '';
  let best = null;
  counts.forEach(v => { if(!best || v.count > best.count || (v.count === best.count && v.firstPos < best.firstPos)) best = v; });
  return best.display;
}

// GF12 (docs/29_GATEFOLD.md): extracted out of buildCrateRecords() below so
// library/view.js's own album entry points (the Albums tab and an artist's
// album drill-down) resolve an album's artist the same way the crate
// already does, rather than a second, looser guess — the two need to agree
// since they can open the exact same gatefold for the exact same album.
export function albumArtistFor(idx){
  const tracks = idx.map(i => S.tracks[i]);
  const artistSet = new Set(tracks.map(t => t.tags.artist));
  const albumArtistSet = new Set(tracks.map(t => t.tags.albumArtist));
  // Trap: when no track in the album carries an albumArtist tag at all (a
  // common real-world case -- it's an optional tag many rippers never
  // write), every track's tags.albumArtist is the same `undefined`, so the
  // set still has size 1. Trusting that blindly picks undefined as the
  // record's own artist, which reaches buildGatefoldTracklist()'s
  // `item.artist.toUpperCase()` and throws. Guard: only trust the set's one
  // value when it's a real, non-empty tag.
  const [onlyAlbumArtist] = albumArtistSet;
  if(albumArtistSet.size === 1 && onlyAlbumArtist) return onlyAlbumArtist;
  if(artistSet.size > 1) return 'Various Artists';   // different artists, no consistent albumArtist
  return tracks[0].tags.artist || 'Unknown Artist';
}

// an album's year is the most common non-zero t.details.year among its
// tracks, ties going to the earliest (CRATE spec §2) — 0 means unknown
export function albumYearFor(idx){
  const counts = new Map();
  idx.forEach(i => {
    const y = S.tracks[i].details && S.tracks[i].details.year;
    if(!y) return;
    counts.set(y, (counts.get(y) || 0) + 1);
  });
  if(!counts.size) return 0;
  let best = 0, bestCount = -1;
  counts.forEach((count, year) => {
    if(count > bestCount || (count === bestCount && year < best)) { best = year; bestCount = count; }
  });
  return best;
}
