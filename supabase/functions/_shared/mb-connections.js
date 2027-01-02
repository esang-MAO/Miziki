/* ================= connected crate: MusicBrainz parsing (docs/20_CONNECTED.md) =================
   Pure functions only — no fetch, no Deno, no Supabase — shared by the
   mb-connections edge function (which does the network and the writes)
   and tests/unit/connected.test.js (which runs them under Node against
   fixture JSON). Plain JavaScript on purpose, so both runtimes import the
   same file. */

// Must stay byte-for-byte equivalent to src/util/text.js's normKey(): the
// client sends its own normKey() as the cache key it reads, and the edge
// function keys what it writes with this. The unit test asserts parity.
export function normName(s){
  return (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9]+/g,' ').trim();
}

// A search hit is only trusted when it's an exact name (or alias) match
// after normalization and MusicBrainz itself scores it near-certain. A
// wrong artist is worse than no shelf at all, so anything less is a miss.
export const MIN_SCORE = 95;

export function pickArtist(searchJson, name){
  const want = normName(name);
  if(!want) return null;
  const hits = (searchJson && searchJson.artists) || [];
  for(const a of hits){
    if((a.score || 0) < MIN_SCORE) continue;
    const names = [a.name, a['sort-name'], ...((a.aliases || []).map(x => x && x.name))];
    if(names.some(n => normName(n) === want)) return { mbid: a.id, name: a.name };
  }
  return null;
}

// LC1 (docs/64_CREDIT_LINKS.md): the artist whose legal name a credit is,
// from an alias search (`alias:"..."`). Only an alias MusicBrainz types
// "Legal name", equal to the credit after normalization, counts, and only
// when exactly one artist has it: a shared legal name is a miss, the same
// "a wrong artist is worse than none" rule as pickArtist(). A credit that
// already is the artist's own name needs no link, so it's a miss too.
export function stageNameFrom(searchJson, legalName){
  const want = normName(legalName);
  if(!want) return null;
  const hits = ((searchJson && searchJson.artists) || []).filter(a => a && a.id && a.name &&
    (a.aliases || []).some(x => x && x.type === 'Legal name' && normName(x.name) === want));
  if(new Set(hits.map(a => a.id)).size !== 1) return null;
  if(normName(hits[0].name) === want) return null;
  return { mbid: hits[0].id, name: hits[0].name };
}

// LC1: the alias search for one credited name. Quotes and backslashes are
// dropped so the name stays one Lucene phrase.
export function legalNameQuery(name){
  return 'alias:"' + String(name || '').replace(/["\\]/g, '').trim() + '"';
}

// LC1: at most this many names in one request to the edge function.
export const LEGAL_BATCH = 10;

// How a related artist relates to the page's artist, from one MusicBrainz
// artist-artist relationship. Returns null for every relationship type
// the shelf doesn't use (teachers, tributes, voice actors, ...).
export function roleFor(rel){
  if(!rel || !rel.artist || !rel.artist.id) return null;
  if(rel.type === 'member of band') return rel.direction === 'backward' ? 'member' : 'band';
  if(rel.type === 'collaboration') return 'collab';
  return null;
}

// The shelf's order: the closest links first. 'bandmate' is someone this
// artist shared a band with, 'featured' someone credited alongside them
// on their tracks, 'labelmate' another artist on their label.
export const ROLE_ORDER = { member: 0, band: 1, collab: 2, bandmate: 3, featured: 4, labelmate: 5 };

// The related artists worth a release-group lookup, deduped (someone can
// be both a member and a collaborator — the closer role wins), members
// first, capped so one artist page never costs more than `cap` extra
// MusicBrainz calls.
export function relatedFrom(lookupJson, cap = 4){
  const byId = new Map();
  ((lookupJson && lookupJson.relations) || []).forEach(rel => {
    const role = roleFor(rel);
    if(!role) return;
    const id = rel.artist.id;
    const prev = byId.get(id);
    if(!prev || ROLE_ORDER[role] < ROLE_ORDER[prev.role]) byId.set(id, { mbid: id, name: rel.artist.name, role });
  });
  return [...byId.values()]
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name))
    .slice(0, cap);
}

// An artist's own Bandcamp first, then their official site — the "buy
// from the artist" destination. https only.
export function urlsFrom(lookupJson){
  const out = [];
  ((lookupJson && lookupJson.relations) || []).forEach(rel => {
    const url = rel && rel.url && rel.url.resource;
    if(typeof url !== 'string' || !/^https:\/\//.test(url) || url.length > 500) return;
    if(rel.type === 'bandcamp') out.push({ kind: 'bandcamp', url });
    else if(rel.type === 'official homepage') out.push({ kind: 'official', url });
  });
  out.sort((a, b) => (a.kind === 'bandcamp' ? 0 : 1) - (b.kind === 'bandcamp' ? 0 : 1));
  return out.slice(0, 3);
}

export function buyUrlFrom(urls){ return (urls && urls[0] && urls[0].url) || null; }

function yearOf(date){
  const y = parseInt(String(date || '').slice(0, 4), 10);
  return y >= 1860 && y <= 2200 ? y : null;
}

// A related artist's studio albums and EPs (no compilations, live,
// soundtracks, remixes...), oldest first, capped per artist so one
// prolific member can't crowd out the rest of the shelf.
export function releaseGroupsFrom(lookupJson, cap = 4){
  return ((lookupJson && lookupJson['release-groups']) || [])
    .filter(rg => rg && rg.id && rg.title
      && (rg['primary-type'] === 'Album' || rg['primary-type'] === 'EP')
      && !(rg['secondary-types'] || []).length)
    .map(rg => ({ release_group_mbid: rg.id, title: String(rg.title).slice(0, 300), year: yearOf(rg['first-release-date']) }))
    .sort((a, b) => (a.year || 9999) - (b.year || 9999) || a.title.localeCompare(b.title))
    .slice(0, cap);
}

// MZF-1 (docs/70_MIZIKI_FORMAT.md, PR 8): an artist's own albums, singles
// and EPs from a release-group browse, for the record format's standard
// editions and singles in release order: [{title, title_norm, type
// ('album'|'single'|'ep'), date ('YYYY-MM-DD', 'YYYY-MM', 'YYYY' or '')}],
// oldest first, live/compilation/remix release groups left out.
export const DISCOGRAPHY_CAP = 200;
const DISCOGRAPHY_TYPES = { Album: 'album', Single: 'single', EP: 'ep' };
export function discographyFrom(browseJson){
  const out = [];
  const seen = new Set();
  ((browseJson && browseJson['release-groups']) || []).forEach(rg => {
    if(!rg || !rg.title) return;
    const type = DISCOGRAPHY_TYPES[rg['primary-type']];
    if(!type) return;
    const secondary = rg['secondary-types'] || [];
    if(secondary.some(t => t === 'Live' || t === 'Compilation' || t === 'Remix' || t === 'DJ-mix')) return;
    const title = String(rg.title).slice(0, 300);
    const date = /^\d{4}(-\d{2}(-\d{2})?)?$/.test(String(rg['first-release-date'] || '')) ? String(rg['first-release-date']) : '';
    const key = type + '|' + normName(title) + '|' + date;
    if(seen.has(key) || !normName(title)) return;
    seen.add(key);
    out.push({ title, title_norm: normName(title), type, date });
  });
  return out.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.title.localeCompare(b.title)).slice(0, DISCOGRAPHY_CAP);
}

const smallint = n => Number.isInteger(n) && n > 0 ? Math.min(n, 32767) : null;

// One related artist's lookup (inc=release-groups+url-rels) → the rows
// artist_connections stores for it. `via` can carry `shared` (tracks the
// two are credited on together) and, for a labelmate, the label it came
// from; `onTracks` maps a release group to how many of its tracks credit
// the page's artist (onTracksByReleaseGroup()).
export function connectionRows(artistMbid, via, viaLookupJson, perArtist = 3, onTracks = null){
  const buy = buyUrlFrom(urlsFrom(viaLookupJson));
  const label = via.label || null;
  return releaseGroupsFrom(viaLookupJson, perArtist).map(rg => ({
    artist_mbid: artistMbid, ...rg,
    via_mbid: via.mbid, via_name: String(via.name).slice(0, 300), role: via.role, buy_url: buy,
    shared: smallint(via.shared),
    on_tracks: smallint(onTracks ? onTracks.get(rg.release_group_mbid) : null),
    label_name: label ? String(label.name).slice(0, 300) : null,
    label_rank: label ? label.rank : null,
    label_big: label ? !!label.big : null,
    label_genre: label && label.big && label.genre ? String(label.genre).slice(0, 100) : null
  }));
}

// ---------------- bandmates, featured artists, labelmates ----------------

// MusicBrainz's "Various Artists" — credited on compilations, never a
// person anyone shares a band or a label with.
export const VARIOUS_ARTISTS = '89ad4ac3-39f7-470e-963a-56509c546377';
// MusicBrainz's "[no label]" — on self-released records.
export const NO_LABEL = '157afde4-4bf5-4039-8ad2-5a15acc85176';
// A label with albums from more than this many different artists is a
// big one, where only artists sharing one of the page artist's genres
// count as labelmates.
export const BIG_LABEL_ARTISTS = 20;

// An artist's main genres from a lookup with inc=genres: the most-voted
// first, lower case.
export function genresOf(lookupJson, n = 3){
  return ((lookupJson && lookupJson.genres) || [])
    .filter(g => g && g.name && (g.count || 0) > 0)
    .sort((a, b) => (b.count || 0) - (a.count || 0) || String(a.name).localeCompare(String(b.name)))
    .slice(0, n)
    .map(g => String(g.name).toLowerCase());
}

// Whether a looked-up artist (inc=genres) shares one of `genres`. Their
// own top five count, so a rapper whose first genre is "west coast hip
// hop" still matches a page artist whose first is "hip hop".
export function sharesGenre(lookupJson, genres){
  if(!genres || !genres.length) return false;
  const want = new Set(genres);
  return genresOf(lookupJson, 5).some(g => want.has(g));
}

// A band's lookup (inc=artist-rels) → the band's members, minus the page
// artist themselves: this artist's bandmates.
export function bandmatesFrom(bandLookupJson, selfMbid){
  const byId = new Map();
  ((bandLookupJson && bandLookupJson.relations) || []).forEach(rel => {
    if(roleFor(rel) !== 'member' || rel.artist.id === selfMbid) return;
    byId.set(rel.artist.id, { mbid: rel.artist.id, name: rel.artist.name, role: 'bandmate' });
  });
  return [...byId.values()];
}

function creditIds(credit){
  return ((credit) || []).map(c => c && c.artist && c.artist.id ? { mbid: c.artist.id, name: c.artist.name } : null).filter(Boolean);
}

// A browse of the page artist's recordings (inc=artist-credits) → who is
// credited alongside them, and on how many recordings. Each recording
// counts once per artist.
export function coCreditsFrom(recordingsJson, selfMbid){
  const out = new Map();
  ((recordingsJson && recordingsJson.recordings) || []).forEach(rec => {
    const seen = new Set();
    creditIds(rec && rec['artist-credit']).forEach(a => {
      if(a.mbid === selfMbid || a.mbid === VARIOUS_ARTISTS || seen.has(a.mbid)) return;
      seen.add(a.mbid);
      const prev = out.get(a.mbid);
      if(prev) prev.count++;
      else out.set(a.mbid, { mbid: a.mbid, name: a.name, count: 1 });
    });
  });
  return out;
}

// The related artists the shelf shows: the closest links first (members,
// bands, collaborations, then bandmates by tracks together), at most
// `closeCap` of them, then featured artists (two or more tracks together,
// most first) up to `max` in all. Everyone carries `shared`.
export function pickRelated(close, bandmates, coCredits, { max = 6, closeCap = 4, minShared = 2 } = {}){
  const sharedOf = id => (coCredits && coCredits.get(id) ? coCredits.get(id).count : 0);
  const seen = new Set();
  const picked = [];
  (close || []).forEach(r => { if(!seen.has(r.mbid)){ seen.add(r.mbid); picked.push({ ...r, shared: sharedOf(r.mbid) }); } });
  (bandmates || [])
    .filter(b => !seen.has(b.mbid))
    .map(b => ({ ...b, shared: sharedOf(b.mbid) }))
    .sort((a, b) => b.shared - a.shared || a.name.localeCompare(b.name))
    .forEach(b => { if(!seen.has(b.mbid)){ seen.add(b.mbid); picked.push(b); } });
  const closeOut = picked.slice(0, closeCap);
  const closeIds = new Set(closeOut.map(r => r.mbid));
  const featured = [...((coCredits && coCredits.values()) || [])]
    .filter(c => c.count >= minShared && !seen.has(c.mbid) && !closeIds.has(c.mbid))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .map(c => ({ mbid: c.mbid, name: c.name, role: 'featured', shared: c.count }));
  return [...closeOut, ...featured.slice(0, Math.max(0, max - closeOut.length))];
}

// A browse of releases the page artist appears on as a track artist
// (track_artist=, inc=recordings+artist-credits+release-groups) → for
// each release group, how many of its tracks credit them. Editions of one
// album can differ, so the most any edition has wins.
export function onTracksByReleaseGroup(releasesJson, selfMbid){
  const out = new Map();
  ((releasesJson && releasesJson.releases) || []).forEach(rel => {
    const rg = rel && rel['release-group'] && rel['release-group'].id;
    if(!rg) return;
    let n = 0;
    ((rel.media) || []).forEach(m => ((m && m.tracks) || []).forEach(t => {
      const credits = [...creditIds(t && t['artist-credit']), ...creditIds(t && t.recording && t.recording['artist-credit'])];
      if(credits.some(a => a.mbid === selfMbid)) n++;
    }));
    if(n > (out.get(rg) || 0)) out.set(rg, n);
  });
  return out;
}

const SKIP_LABEL_TYPES = new Set(['distributor', 'holding']);

// A browse of the page artist's own albums (inc=labels+release-groups) →
// their main labels: the one on the most of their albums, and for a joint
// deal a second that's on at least half of them too. Each album counts
// once per label however many editions it has; "[no label]",
// distributors and parent companies don't count.
export function mainLabelsFrom(releasesJson, max = 2){
  const albums = new Map(); // release group id → Set of label ids
  const names = new Map();
  ((releasesJson && releasesJson.releases) || []).forEach(rel => {
    const rg = (rel && rel['release-group'] && rel['release-group'].id) || (rel && rel.id);
    if(!rg) return;
    if(!albums.has(rg)) albums.set(rg, new Set());
    ((rel['label-info']) || []).forEach(li => {
      const l = li && li.label;
      if(!l || !l.id || l.id === NO_LABEL) return;
      if(l.type && SKIP_LABEL_TYPES.has(String(l.type).toLowerCase())) return;
      albums.get(rg).add(l.id);
      names.set(l.id, l.name);
    });
  });
  const counts = new Map();
  albums.forEach(ids => ids.forEach(id => counts.set(id, (counts.get(id) || 0) + 1)));
  const ranked = [...counts.entries()]
    .map(([mbid, n]) => ({ mbid, name: names.get(mbid), albums: n }))
    .sort((a, b) => b.albums - a.albums || String(a.name).localeCompare(String(b.name)));
  if(!ranked.length) return [];
  const half = albums.size / 2;
  return [ranked[0], ...ranked.slice(1).filter(l => l.albums >= half)].slice(0, max);
}

// A browse of a label's albums (inc=artist-credits) → how many different
// artists it has (to tell a big label from a small one) and its other
// artists, most albums first, minus anyone in `exclude`.
export function labelArtistsFrom(releasesJson, exclude){
  const albumsBy = new Map();
  ((releasesJson && releasesJson.releases) || []).forEach(rel => {
    const seen = new Set();
    creditIds(rel && rel['artist-credit']).forEach(a => {
      if(a.mbid === VARIOUS_ARTISTS || seen.has(a.mbid)) return;
      seen.add(a.mbid);
      const prev = albumsBy.get(a.mbid);
      if(prev) prev.albums++;
      else albumsBy.set(a.mbid, { mbid: a.mbid, name: a.name, albums: 1 });
    });
  });
  const skip = exclude || new Set();
  return {
    artistCount: albumsBy.size,
    candidates: [...albumsBy.values()]
      .filter(a => !skip.has(a.mbid))
      .sort((a, b) => b.albums - a.albums || a.name.localeCompare(b.name))
  };
}

// ---------------- when MusicBrainz is busy ----------------

// MusicBrainz answers 503 when too many requests reach it from one
// address, and edge function servers are shared with other apps that call
// it too. A busy answer is retried this many times before the call gives up.
export const BUSY_RETRIES = 3;
export const BUSY_WAIT_MAX_MS = 10000;

// How long to wait before retry number `attempt` (0 for the first retry):
// the Retry-After seconds MusicBrainz sent, if any, or 2s, 4s, 8s, never
// more than BUSY_WAIT_MAX_MS.
export function busyWaitMs(retryAfter, attempt){
  const secs = Number(retryAfter);
  const ms = retryAfter != null && String(retryAfter).trim() !== '' && Number.isFinite(secs) && secs >= 0
    ? secs * 1000
    : 2000 * 2 ** attempt;
  return Math.min(Math.max(ms, 1000), BUSY_WAIT_MAX_MS);
}

// A lookup that had to skip some of its steps (MusicBrainz stayed busy, or
// time ran out) is still saved, but stamped as if fetched this many days
// before the 30-day freshness window ends, so it's fetched again the next
// day instead of a month later.
export const FRESH_DAYS = 30;
export const PARTIAL_REFRESH_DAYS = 1;
export function fetchedAtFor(partial, nowMs){
  const back = partial ? (FRESH_DAYS - PARTIAL_REFRESH_DAYS) * 24 * 60 * 60 * 1000 : 0;
  return new Date(nowMs - back).toISOString();
}

// ---- TH7 (docs/71_THREADS.md): a song's family ----
// The cache key for one song: the same normName() the client's normKey()
// matches, artist then title.
export function songKey(artist, title){
  const a = normName(artist), t = normName(title);
  return a && t ? a + '|' + t : '';
}
// An artist credit as MusicBrainz writes it ("Ade feat. Bisi").
export function creditText(ac){
  return (Array.isArray(ac) ? ac : []).map(c => (c && (c.name || (c.artist && c.artist.name)) || '') + ((c && c.joinphrase) || '')).join('').trim();
}
// The one recording a search found for this artist and title: score at
// least MIN_SCORE, the title equal after normName(), and the artist among
// its credited names. Anything less is a miss: a wrong family is worse
// than none.
export function pickRecording(searchJson, artist, title){
  const wantT = normName(title), wantA = normName(artist);
  if(!wantT || !wantA) return null;
  for(const r of (searchJson && searchJson.recordings) || []){
    if((r.score || 0) < MIN_SCORE || normName(r.title) !== wantT) continue;
    const names = (r['artist-credit'] || []).flatMap(c => [c && c.name, c && c.artist && c.artist.name]);
    if(names.some(n => normName(n) === wantA) || normName(creditText(r['artist-credit'])) === wantA) return { mbid: r.id };
  }
  return null;
}
// The search for that recording.
export function recordingQuery(artist, title){
  const clean = s => String(s || '').replace(/["\\]/g, '').slice(0, 200);
  return 'recording:"' + clean(title) + '" AND artist:"' + clean(artist) + '"';
}
export const FAMILY_PER_REL = 8;
const yearText = d => (/^(\d{4})/.exec(String(d || '')) || [])[1] || '';
const isCover = rel => (rel.attributes || []).some(a => String(a).toLowerCase() === 'cover');

// The recording's own lookup (inc=recording-rels+work-rels+artist-credits)
// and, when it performs a work, that work's lookup (inc=recording-rels+
// artist-credits) → [{rel, title, artist, year}], earlier ties first.
//   samples / sampled_by: a "samples material" relationship to another
//     recording, forward (this one samples it) or backward;
//   cover_of: this recording is a cover, and the work's other recordings
//     that aren't covers are the originals;
//   covered_by: this recording isn't a cover, and the work's recordings
//     that are.
export function familyFrom(recordingJson, workJson){
  const out = [], seen = new Set();
  const add = (rel, r) => {
    if(!r || !r.title || (recordingJson && r.id === recordingJson.id)) return;
    const artist = creditText(r['artist-credit']).slice(0, 300);
    const key = rel + '|' + normName(r.title) + '|' + normName(artist);
    if(seen.has(key) || out.filter(x => x.rel === rel).length >= FAMILY_PER_REL) return;
    seen.add(key);
    out.push({ rel, title: String(r.title).slice(0, 300), artist, year: yearText(r['first-release-date']) });
  };
  const rels = (recordingJson && recordingJson.relations) || [];
  rels.forEach(rel => {
    if(rel.type !== 'samples material' || rel['target-type'] !== 'recording') return;
    add(rel.direction === 'backward' ? 'sampled_by' : 'samples', rel.recording);
  });
  const perf = rels.find(rel => rel.type === 'performance' && rel['target-type'] === 'work');
  if(perf && workJson){
    const mine = isCover(perf);
    ((workJson.relations) || []).forEach(rel => {
      if(rel.type !== 'performance' || rel['target-type'] !== 'recording') return;
      if(mine && !isCover(rel)) add('cover_of', rel.recording);
      else if(!mine && isCover(rel)) add('covered_by', rel.recording);
    });
  }
  const order = { samples: 0, cover_of: 1, sampled_by: 2, covered_by: 3 };
  return out.sort((a, b) => order[a.rel] - order[b.rel] || (a.year || '9999').localeCompare(b.year || '9999') || a.title.localeCompare(b.title));
}
// Which work, if any, the recording performs.
export function performedWork(recordingJson){
  const perf = ((recordingJson && recordingJson.relations) || []).find(rel => rel.type === 'performance' && rel['target-type'] === 'work');
  return perf && perf.work && perf.work.id || null;
}

// ---- AP1/AP2 (docs/82_ARTIST_PORTRAITS.md): a photo for the artist page,
// and covers for the Connected shelf. MusicBrainz holds no photos of
// artists. It can point to one: an `image` link to a file on Wikimedia
// Commons, or the artist's Wikidata page, which names one (P18).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isMbid(s){ return typeof s === 'string' && UUID.test(s); }

const urlOf = (s) => { try { return new URL(s); } catch(_e) { return null; } };

// From /artist/<mbid>?inc=url-rels: { file, wikidata }, either one null.
export function portraitSources(lookupJson){
  const out = { file: null, wikidata: null };
  ((lookupJson && lookupJson.relations) || []).forEach(r => {
    const u = urlOf(r && !r.ended && r.url && r.url.resource);
    if(!u) return;
    if(r.type === 'image' && u.hostname === 'commons.wikimedia.org' && !out.file){
      const m = /^\/wiki\/File:(.+)$/.exec(u.pathname);
      if(m){ try { out.file = decodeURIComponent(m[1]).replace(/_/g, ' '); } catch(_e) { /* a broken link: no file */ } }
    }
    if(r.type === 'wikidata' && !out.wikidata){
      const m = /(?:^|\/)(Q\d+)$/.exec(u.pathname);
      if(m && /(^|\.)wikidata\.org$/.test(u.hostname)) out.wikidata = m[1];
    }
  });
  return out;
}

// From Wikidata's wbgetclaims for P18: the file's name, a preferred claim
// first.
export function wikidataImage(claimsJson){
  const claims = ((claimsJson && claimsJson.claims && claimsJson.claims.P18) || []).filter(c => c && c.rank !== 'deprecated');
  const best = claims.find(c => c.rank === 'preferred') || claims[0];
  const v = best && best.mainsnak && best.mainsnak.datavalue && best.mainsnak.datavalue.value;
  return typeof v === 'string' && v ? v : null;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
// Commons gives credits as HTML. Only the words are kept; the phone shows
// them as text, never as markup.
export function plainCredit(html, max = 120){
  let t = String(html || '');
  for(let was = ''; was !== t;){ was = t; t = t.replace(/<[^<>]*>/g, ' '); }
  t = t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if(e[0] !== '#') return ENTITIES[e.toLowerCase()] || ' ';
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
  }).replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

// A picture the server may pass on: Wikimedia's own image host, nothing else.
export function isWikimediaPicture(u){
  const x = urlOf(u);
  return !!x && x.protocol === 'https:' && x.hostname === 'upload.wikimedia.org' && !x.username && !x.port;
}

// Too small to open a page with, below this many pixels across.
export const PORTRAIT_MIN = 480;
// One of the widths Wikimedia keeps ready-made.
export const PORTRAIT_WIDTH = 960;

// From Commons' imageinfo: what the cache keeps about one photo, or null
// when there isn't a photo that can be shown with its credit.
export function commonsPortrait(queryJson){
  const pages = (queryJson && queryJson.query && queryJson.query.pages) || [];
  const page = Array.isArray(pages) ? pages[0] : Object.values(pages)[0];
  const info = page && page.imageinfo && page.imageinfo[0];
  if(!info || !/^image\/(jpeg|png|webp)$/.test(info.mime || '') || !(info.width >= PORTRAIT_MIN)) return null;
  const meta = info.extmetadata || {};
  const field = k => (meta[k] && meta[k].value) || '';
  const licence = plainCredit(field('LicenseShortName'), 60);
  const picture = info.thumburl || info.url, where = urlOf(info.descriptionurl);
  if(!licence || !isWikimediaPicture(picture)) return null;
  if(!where || where.protocol !== 'https:' || where.hostname !== 'commons.wikimedia.org') return null;
  return { picture_url: picture, page_url: where.href, author: plainCredit(field('Artist')) || null, licence };
}

// The Cover Art Archive's front cover of a release group, 250px.
export function coverUrl(releaseGroupMbid){
  return isMbid(releaseGroupMbid) ? 'https://coverartarchive.org/release-group/' + releaseGroupMbid.toLowerCase() + '/front-250' : null;
}
// It answers by sending you on to the Internet Archive, which holds the files.
export function isArchiveHost(u){
  const x = urlOf(u);
  return !!x && x.protocol === 'https:' && /(^|\.)(archive\.org|coverartarchive\.org)$/.test(x.hostname);
}
export const PICTURE_MAX_BYTES = 4 * 1024 * 1024;
