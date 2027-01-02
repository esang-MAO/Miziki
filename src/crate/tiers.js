/* ================= S4: crate image tiers (720px "S", 1200px "L") =========
   Stored in the existing `artwork` store (keyed by id, never `meta` — that
   would read hundreds of MB into memory on every launch) under prefixed
   ids `crate640:<albumId>` / `crate1200:<albumId>`, built lazily and
   fetched through a small LRU of object URLs. See the image-quality spec
   §B1-B3. No DB version bump — the store already exists. HD4
   (docs/42_SHARP.md) raised "S" from 640 to 720px; the stored key keeps
   its old `crate640:` name so nothing already built is orphaned. */
import { S } from '../state.js';
import { sleep } from '../util/async.js';
import { cropSquareImage } from '../util/image-scale.js';
import { albumKey } from '../record-art/tiers.js';
import { artwork } from '../storage/repo.js';

// HD4: the crate's centre card is 278 x .86 ≈ 239pt, about 717px on a 3x
// iPhone, so "S" covers it while flicking, not only after the L swap
export const CRATE_TIER_S_PX = 720, CRATE_TIER_L_PX = 1200;
// the size a record with no `px` on it was built at (before HD4 stored one)
const CRATE_TIER_LEGACY_PX = { S: 640, L: 1200 };
const CRATE_TIER_S_Q = 0.88, CRATE_TIER_L_Q = 0.92;
const CRATE_TIER_S_CAP = 40, CRATE_TIER_L_CAP = 4;
// albumId -> object URL; Map insertion order is LRU recency.
export const crateArtCache = { S: new Map(), L: new Map() };
const crateArtBuilding = new Set();                      // 'tier:albumId' in flight, so concurrent askers don't double-build

function crateTierKey(tier, albumId){ return (tier === 'L' ? 'crate1200:' : 'crate640:') + albumId; }

// HD4: whether a stored tier record was built at (at least) the tier's
// current size. Each record carries the `px` it was built at; one without
// it predates HD4 and counts as its old size. A source image smaller than
// the tier is never upscaled, so `px` is the size asked for, not the
// blob's -- an album whose art is only 500px still counts as current.
export function crateTierIsCurrent(rec, tier){
  if(!rec) return false;
  const want = tier === 'L' ? CRATE_TIER_L_PX : CRATE_TIER_S_PX;
  const had = rec.px > 0 ? rec.px : CRATE_TIER_LEGACY_PX[tier === 'L' ? 'L' : 'S'];
  return had >= want;
}

// the album's best available source art — first track with art wins (a
// user edit already wins inside t.art itself, see applyEdit()); always cut
// from this original, never from an existing 800px thumbnail (spec §B3)
function crateArtSourceFor(albumId){
  for(const t of S.tracks) if(albumKey(t) === albumId && t.art) return t.art;
  return null;
}

export async function buildCrateTier(albumId, tier){
  const buildKey = tier + ':' + albumId;
  if(crateArtBuilding.has(buildKey)) return false;
  crateArtBuilding.add(buildKey);
  try{
    const key = crateTierKey(tier, albumId);
    const existing = await artwork.get(key);
    // resumable: a heal pass just skips what's already built at the
    // current size; HD4: an older, smaller one is rebuilt in place
    if(crateTierIsCurrent(existing, tier)) return true;
    const srcUrl = crateArtSourceFor(albumId);
    if(!srcUrl) return false;
    const blob = await (await fetch(srcUrl)).blob();
    const px = tier === 'L' ? CRATE_TIER_L_PX : CRATE_TIER_S_PX;
    const q = tier === 'L' ? CRATE_TIER_L_Q : CRATE_TIER_S_Q;
    const out = await cropSquareImage(blob, px, q);
    await artwork.put({id: key, blob: out, px});
    if(existing) revokeCrateArtTier(albumId, tier);   // HD4: drop a cached URL to the old, smaller copy
    return true;
  }catch(_e){ return false; }
  finally{ crateArtBuilding.delete(buildKey); }
}

function crateArtCacheSet(tier, albumId, url){
  const cache = crateArtCache[tier], cap = tier === 'L' ? CRATE_TIER_L_CAP : CRATE_TIER_S_CAP;
  cache.delete(albumId);
  cache.set(albumId, url);
  while(cache.size > cap){
    const oldestId = cache.keys().next().value;
    try{ URL.revokeObjectURL(cache.get(oldestId)); }catch(_e){} // already revoked/not a blob: URL -- expected, not logged
    cache.delete(oldestId);
  }
}

// looks up (building on demand) an album's crate-tier object URL, through
// a small LRU so a long flick never accumulates hundreds of live object
// URLs (spec §B2)
// CL6 (docs/68_CRATE_IDEAS.md): one cover's small tier as a short-lived
// object URL, outside the LRU above, for the colour pass, which reads every
// cover once and would otherwise push the visible ones out. The caller
// revokes it.
export async function crateArtSampleURL(albumId){
  const key = crateTierKey('S', albumId);
  let rec = await artwork.get(key);
  if(!rec){
    if(!(await buildCrateTier(albumId, 'S'))) return null;
    rec = await artwork.get(key);
    if(!rec) return null;
  }
  return URL.createObjectURL(rec.blob);
}

export async function getCrateArtURL(albumId, tier){
  const cache = crateArtCache[tier];
  if(cache.has(albumId)){
    const url = cache.get(albumId);
    crateArtCacheSet(tier, albumId, url);   // bump recency
    return url;
  }
  const key = crateTierKey(tier, albumId);
  let rec = await artwork.get(key);
  if(!rec){
    if(!(await buildCrateTier(albumId, tier))) return null;
    rec = await artwork.get(key);
    if(!rec) return null;
  }
  const url = URL.createObjectURL(rec.blob);
  crateArtCacheSet(tier, albumId, url);
  return url;
}

/* MO1 (docs/85_MOTION.md): a 200px copy of each cover near the front of the
   crate, held in memory and ready at once, so a card never has to be drawn
   blank while the crate moves. Cut from the S tier above and never stored.
   Map insertion order is recency, as in crateArtCache. */
const SMALL_COVER_PX = 200, SMALL_COVER_Q = 0.8;
export const SMALL_COVER_CAP = 300;
const smallCovers = new Map();   // albumId -> object URL
export function smallCover(albumId){ return smallCovers.get(albumId) || null; }

function dropSmallCover(albumId){
  const url = smallCovers.get(albumId);
  if(!url) return;
  smallCovers.delete(albumId);
  URL.revokeObjectURL(url);
}

async function buildSmallCover(albumId){
  const src = await crateArtSampleURL(albumId);
  if(!src) return false;
  try{
    const blob = await cropSquareImage(await (await fetch(src)).blob(), SMALL_COVER_PX, SMALL_COVER_Q);
    dropSmallCover(albumId);
    smallCovers.set(albumId, URL.createObjectURL(blob));
    while(smallCovers.size > SMALL_COVER_CAP) dropSmallCover(smallCovers.keys().next().value);
    return true;
  }catch(_e){ return false; }   // the card keeps its palette colour, as before
  finally{ URL.revokeObjectURL(src); }
}

// makes the small covers for `albumIds` in the order given and tells onReady
// as each is there, those already made included: a card can be older than
// its cover. A newer call takes over from one still at work.
let smallCoverRun = 0;
export async function warmSmallCovers(albumIds, onReady){
  const run = ++smallCoverRun;
  for(const albumId of albumIds.slice(0, SMALL_COVER_CAP)){
    if(smallCovers.has(albumId)){
      const url = smallCovers.get(albumId);   // bump recency
      smallCovers.delete(albumId); smallCovers.set(albumId, url);
      onReady(albumId);
      continue;
    }
    const made = await buildSmallCover(albumId);
    if(made) onReady(albumId);
    if(run !== smallCoverRun) return;
  }
}

function revokeCrateArtTier(albumId, tier){
  const cache = crateArtCache[tier];
  if(cache.has(albumId)){ try{ URL.revokeObjectURL(cache.get(albumId)); }catch(_e){} cache.delete(albumId); } // already revoked -- expected, not logged
}

export async function deleteCrateArtTiers(albumId){
  revokeCrateArtTier(albumId, 'S'); revokeCrateArtTier(albumId, 'L'); dropSmallCover(albumId);
  await artwork.del(crateTierKey('S', albumId));
  await artwork.del(crateTierKey('L', albumId));
}

// background S-tier pass for the whole library, starting at the crate
// anchor and working outward, yielding between albums so it never blocks a
// frame, and resumable (buildCrateTier skips anything already built) —
// spec §B3. Triggered from restoreLibrary() and after imports/art edits.
let healCrateArtToken = 0;
export async function healCrateArt(){
  const token = ++healCrateArtToken;
  const seen = new Set(), ids = [];
  S.tracks.forEach(t => { const id = albumKey(t); if(!seen.has(id)){ seen.add(id); ids.push(id); } });
  if(!ids.length) return;
  const anchorPos = Math.max(0, S.crateAnchor ? ids.indexOf(S.crateAnchor) : 0);
  const ordered = [];
  for(let d = 0; d < ids.length; d++){
    if(anchorPos + d < ids.length) ordered.push(ids[anchorPos + d]);
    if(d > 0 && anchorPos - d >= 0) ordered.push(ids[anchorPos - d]);
  }
  for(const albumId of ordered){
    if(token !== healCrateArtToken) return;   // superseded by a newer pass
    await buildCrateTier(albumId, 'S');
    await sleep(0);
  }
}

// a quiet pre-warm of the L tier around the crate anchor, so the centre
// record (and a quick flick either way) is usually already sharp the first
// time it's looked at (spec §B2, "plus a quiet pre-warm")
export async function prewarmCrateAnchorL(){
  if(!S.crate || !S.crate.model || !S.crate.model.items.length) return;
  const items = S.crate.model.items;
  const pos = Math.round(S.crate.pos != null ? S.crate.pos : 0);
  const ids = [];
  for(let d = -3; d <= 3; d++){
    const item = items[pos + d];
    if(item && item.type === 'rec' && !ids.includes(item.albumId)) ids.push(item.albumId);
  }
  for(const albumId of ids) await buildCrateTier(albumId, 'L');
}
