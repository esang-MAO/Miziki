/* ================= an artist's discography (MZF-1 PR 8, docs/70_MIZIKI_FORMAT.md) =================
   The artist's own albums, singles and EPs with their first release dates,
   from MusicBrainz through the shared cache (migration 036, read through
   MizikiSocial.artistDiscography()). Phones never call MusicBrainz
   themselves, and what the server sends it is the artist's name only.
   With the cache empty, social not configured or MusicBrainz switched
   off, nothing here knows anything, and the record format falls back to
   its own rules: edition words for new editions, the order you added them
   for singles. Kept for the session only. */
import { normKey } from '../util/text.js';
import { singleBaseTitle, editionBaseTitle } from '../format/plan.js';

const known = new Map();   // artist normKey -> items

export function discographyFor(artist){ return known.get(normKey(artist)) || null; }
export function rememberDiscography(artist, items){ if(Array.isArray(items)) known.set(normKey(artist), items); }

// Asks the shared cache once per artist per session. Resolves to the items,
// or null when nothing is known.
export async function loadDiscography(artist){
  const key = normKey(artist);
  if(!key) return null;
  if(known.has(key)) return known.get(key);
  if(typeof MizikiSocial === 'undefined' || !MizikiSocial.artistDiscography || !MizikiSocial.status || !MizikiSocial.status().enabled) return null;
  try{
    const res = await MizikiSocial.artistDiscography(artist, key);
    if(res && res.ok && (res.status === 'fresh' || res.status === 'stale')){ known.set(key, res.items); return res.items; }
  }catch(_e){ /* offline or not deployed: the format's own rules stand */ }
  return null;
}

// Rule 6: the first release date of the single or EP named for `song`
// (its base title, singleBaseTitle()), or '' when MusicBrainz doesn't list one.
export function singleReleaseDate(items, songBase){
  const hit = (items || []).filter(it => it && (it.type === 'single' || it.type === 'ep') && it.date)
    .find(it => singleBaseTitle(it.title) === songBase);
  return hit ? hit.date : '';
}

// Rule 7, exactly: `newTitle` is an edition of `baseTitle` when MusicBrainz
// lists `baseTitle` as one of the artist's albums, doesn't list `newTitle`
// as an album of its own, and `newTitle` is `baseTitle` with a note added
// ("Golden Hour (Ade's Version)", "Golden Hour - Live Lounge Edition").
export function isMbEditionOf(newTitle, baseTitle, items){
  const albums = new Set((items || []).filter(it => it && it.type === 'album').map(it => it.title_norm || normKey(it.title)));
  const base = normKey(baseTitle), fresh = normKey(newTitle);
  if(!base || fresh === base || !albums.has(base) || albums.has(fresh)) return false;
  let s = String(newTitle || '');
  s = s.replace(/\s*[([][^)\]]*[)\]]/g, '');
  s = s.replace(/\s+[-–—:]\s+.*$/, '');
  return normKey(s) === base;
}

// Rule 8: what MusicBrainz lists the album as, 'album' or 'ep', or null
// when the artist's discography isn't known or doesn't list it. Matched
// on the title, and on the title without edition words ("Golden Hour
// (Deluxe)" is the album "Golden Hour").
export function releaseTypeOf(items, albumTitle){
  const keys = new Set([normKey(albumTitle), normKey(editionBaseTitle(albumTitle))].filter(Boolean));
  if(!keys.size) return null;
  const hit = (items || []).find(it => it && (it.type === 'album' || it.type === 'ep') && keys.has(it.title_norm || normKey(it.title)));
  return hit ? hit.type : null;
}
