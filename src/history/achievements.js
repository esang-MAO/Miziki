import { S } from '../state.js';
import { albumKey, trackTier, trackIdentityKey, VARIANT_DEFS, selectVariant, selectRareVariant, selectZoetropeVariant, albumPressingTrack, CHART_VERSION } from '../record-art/tiers.js';
import { albumMetalFor } from '../record-art/metals.js';
import { albumSigns, albumKongo } from '../record-art/signs.js';
import { albumExpectedOrder } from './sessions.js';
import { windowedCounts, RHYTHM_WINDOW_DAYS } from '../sundown/rhythm.js';
import { idxOf } from '../library/model.js';
import { achievements, collection } from '../storage/repo.js';
import { thumbURL, persistable } from '../library/thumbs.js';
// GS5 (docs/30_GROOVES_AND_SHELF.md): the dead-wax etching's third line
// reads this phase, same "real clock, never Preview the day" rule
// GS2's playedThrough entries already follow (history/sessions.js).
import { realDayPosition } from '../sundown/solar.js';

/* ================= profile tab =================
   Everything here reads from existing counters — session records, track
   play counts, variant assignments. No new tracking, per the spec's build
   notes. Achievements and Collection do persist lightweight pointer+tier
   records, since "has this album reached Gold" can't assume the source
   track is still in the library to read a display name/cover off of —
   albumDisplay is the one place that snapshot lives, shared by both. */

async function upsertAchievement(albumId, tier){
  const existing = S.achievements[albumId];
  if(existing && existing.tier === tier) return;
  const disp = S.albumDisplay[albumId] || {};
  const rec = {albumId, tier, name:disp.name || albumId, artist:disp.artist || '',
    art:thumbURL['album:' + albumId] || null, updatedAt:Date.now()};
  S.achievements[albumId] = rec;
  await achievements.put(persistable(rec));
}

async function upsertCollectionEntry(albumId, tier, variant, pattern){
  if(S.collection[albumId]) return;   // discovered once, stays discovered
  const disp = S.albumDisplay[albumId] || {};
  // chartVersion: PRESSINGS_110 §8 point 1 -- stamps which catalogue
  // shelf size this draw was made against, so a later shelf growth (see
  // tiers.js's own CHART_VERSION entry) can tell a stale tier-3 draw apart
  // from a fresh one and re-draw only the stale ones, once.
  const rec = {albumId, tier, variant, pattern, name:disp.name || albumId, artist:disp.artist || '',
    art:thumbURL['album:' + albumId] || null, discoveredAt:Date.now(), chartVersion:CHART_VERSION,
    phase: realDayPosition().phase};
  S.collection[albumId] = rec;
  await collection.put(persistable(rec));
}

// deliberately looser than a qualifying session — every track in the album
// has been heard (95% played) at least once, in any order, across any
// number of sittings. Used for Collection discovery and the crate/sleeve
// first-run signals (see PROFILE spec §5, §10) — the bar is discovery, not
// achievement, so shuffle/skips/order don't disqualify it here
function albumPlayedThrough(albumId){
  const order = albumExpectedOrder(albumId);
  if(!order.length) return false;
  return order.every(trackId => {
    const t = S.tracks[idxOf(trackId)];
    return t && (S.trackPlayCounts[trackIdentityKey(t)] || 0) > 0;
  });
}

// checked after every track-completion event, since that's the only thing
// that can flip either condition from false to true
export function checkAlbumAchievementAndCollection(t){
  const albumId = albumKey(t);
  const tier = S.rareUnlocked[albumId] ? 'rare' : albumMetalFor(albumId);
  if(tier) upsertAchievement(albumId, tier);
  // The album's own pressing, not whichever track just finished and
  // triggered this check — see albumPressingTrack()'s own comment
  // (record-art/tiers.js) for why trackTier()/selectVariant() need one
  // fixed track, the same one the crate/chart already read a pressing
  // from, rather than whichever side completed the play-through.
  const pressingTrack = albumPressingTrack(albumId) || t;
  const tn = trackTier(pressingTrack);
  if((tn === 2 || tn === 3) && albumPlayedThrough(albumId)){
    const {variant} = selectVariant(pressingTrack);
    upsertCollectionEntry(albumId, tn, variant, VARIANT_DEFS[variant].pattern);
  }
}

// CR11 point 3: the pressing chart's "owned" set — every solid/effect id
// any album currently in the library draws, one representative track per
// album (the same S.tracks[idx[0]]-first-occurrence convention every
// crate card/sticker already reads its variant from). Jet and the four
// session-unlock rares are left out on purpose: Jet isn't a catalogue
// pressing to collect, and rares already have their own Collection
// surface (upsertCollectionEntry, above) — this is about what the file-
// driven catalogue (CR7) looks like across the whole crate, not rares.
export function ownedPressingIds(){
  const seen = new Set(), owned = new Set();
  for(const t of S.tracks){
    const id = albumKey(t);
    if(seen.has(id)) continue;
    seen.add(id);
    const {variant} = selectVariant(t);
    if(variant !== 'jet') owned.add(variant);
  }
  return owned;
}

// PRESSINGS_110 PR8 (§7): the chart's own RARE/ZOETROPES columns —
// same one-representative-track-per-album shape as ownedPressingIds()
// above, gated on the actual earned flag (S.rareUnlocked/S.zoetropeUnlocked)
// rather than drawn unconditionally the way a solid/effect variant always
// is, since rare and zoetrope pressings are session-earned, never
// file-drawn. zoetropesEnabled off (the Settings toggle) hides an earned
// zoetrope from this count too, the same "pretend the feature doesn't
// exist" posture record-art/looks.js's availableLooks() already applies.
export function ownedRarePressingIds(){
  const seen = new Set(), owned = new Set();
  for(const t of S.tracks){
    const id = albumKey(t);
    if(seen.has(id)) continue;
    seen.add(id);
    if(S.rareUnlocked[id]) owned.add(selectRareVariant(t));
  }
  return owned;
}
export function ownedZoetropePressingIds(){
  const seen = new Set(), owned = new Set();
  for(const t of S.tracks){
    const id = albumKey(t);
    if(seen.has(id)) continue;
    seen.add(id);
    if(S.zoetropesEnabled && S.zoetropeUnlocked[id]) owned.add(selectZoetropeVariant(t));
  }
  return owned;
}
// PS2 (docs/59_PRESSINGS_250.md): the chart's SIGNS row, every sign an
// album has earned (a dated album can hold two)
export function ownedSignPressingIds(){
  const seen = new Set(), owned = new Set();
  for(const t of S.tracks){
    const id = albumKey(t);
    if(seen.has(id)) continue;
    seen.add(id);
    for(const signId of albumSigns(t)) owned.add(signId);
  }
  return owned;
}
// PS3: the chart's KONGO row
export function ownedKongoPressingIds(){
  const seen = new Set(), owned = new Set();
  for(const t of S.tracks){
    const id = albumKey(t);
    if(seen.has(id)) continue;
    seen.add(id);
    const k = albumKongo(t);
    if(k) owned.add(k);
  }
  return owned;
}

// RF4 (docs/12_REFINE.md): the merged cross-device total, when one exists
// (signed in, at least one pull done), in place of this device's own
// counter — see state.js's own S.mergedStats comment. Signed out, or
// before the first pull, S.mergedStats is null and both fall back to
// exactly what they read before this PR.
export function topAlbums(n){
  const counts = S.mergedStats ? S.mergedStats.sessionCounts : S.sessionCounts;
  return Object.keys(counts)
    .map(albumId => ({albumId, count:counts[albumId], last:S.albumLastPlayed[albumId] || 0,
      display: S.albumDisplay[albumId] || {name:albumId, artist:'', art:null}}))
    .sort((a,b) => b.count - a.count || b.last - a.last)
    .slice(0, n);
}
export function topTracks(n){
  const counts = S.mergedStats ? S.mergedStats.trackPlayCounts : S.trackPlayCounts;
  let library = null;
  return Object.keys(counts)
    .map(trackKey => {
      let disp = S.trackDisplay[trackKey];
      // PS7 (docs/50_PROFILE_SIDES.md): a track with no display snapshot
      // (counted on another device, or before snapshots existed) reads its
      // name from the library, and failing that from its own key, so a
      // song is never shown as "artist|album|title".
      if(!disp){
        if(!library) library = libraryTrackNames();
        disp = library[trackKey] || trackNameFromKey(trackKey);
      }
      return {trackKey, count:counts[trackKey], last:S.trackLastPlayed[trackKey] || 0,
        title: disp.title, artist: disp.artist, art: disp.art || null};
    })
    .sort((a,b) => b.count - a.count || b.last - a.last)
    .slice(0, n);
}

// {trackIdentityKey: {title, artist, art:null}} for the tracks in the library.
function libraryTrackNames(){
  const out = {};
  (S.tracks || []).forEach(t => {
    if(t && t.tags) out[trackIdentityKey(t)] = {title: t.tags.title || '', artist: t.tags.artist || '', art: null};
  });
  return out;
}

// Pure: a name from a track identity key ("artist|album|title", each part
// already lowercased by normKey()), with each word capitalised. The last
// resort, for a track that is no longer in the library.
export function trackNameFromKey(key){
  const parts = String(key).split('|');
  const cap = s => (s || '').replace(/\b[a-z]/g, c => c.toUpperCase());
  if(parts.length < 3) return {title: cap(parts.join(' ')), artist: '', art: null};
  return {title: cap(parts.slice(2).join(' ')), artist: cap(parts[0]), art: null};
}

// highest tier first; 'rare' outranks platinum since it sits above the ladder
const METAL_RANK = {rare:5, platinum:4, gold:3, silver:2, bronze:1};
export function achievementsList(){
  return Object.values(S.achievements).sort((a,b) => METAL_RANK[b.tier] - METAL_RANK[a.tier] || b.updatedAt - a.updatedAt);
}

// QC2 (docs/24_QUIET_COUNTS.md): the Season share card's "most played this
// season" row — the top n albums by plays within the last windowDays
// (default the same RHYTHM_WINDOW_DAYS the rhythm verdict uses), summed
// from S.albumPlayCountsByDay via sundown/rhythm.js's generic
// windowedCounts(). Not merged cross-device (that counter is device-only,
// state.js's own S.albumPlayCountsByDay comment) — a season is what this
// device heard lately, the same posture the rhythm card already has.
// FS8 (docs/25_FROM_SCRATCH.md): the Season share card's header count --
// "Sep – Nov · 41 records" -- is how many distinct albums were played in
// the window, not the ring's own total (plays). Same windowedCounts() data
// topAlbumsInWindow() above reads, just counting keys instead of mapping them.
export function recordsInWindowCount(windowDays = RHYTHM_WINDOW_DAYS){
  return Object.keys(windowedCounts(S.albumPlayCountsByDay, Date.now(), windowDays)).length;
}

// GS9 (docs/30_GROOVES_AND_SHELF.md point 2): "Most spun" needs the same
// top-n-by-plays shape for an arbitrary {albumId: count} map, not just
// the rolling window below -- a past calendar season's own counts
// (sundown/rhythm.js's sumBucketsInRange()/mergeCounts(), src/profile/
// screens.js) reuse this rather than a second copy of the mapping/sort.
export function topAlbumsFromCounts(counts, n){
  return Object.keys(counts)
    .map(albumId => {
      const disp = S.albumDisplay[albumId] || {name:albumId, artist:'', art:null};
      return {albumId, count:counts[albumId], name:disp.name, artist:disp.artist,
        art: thumbURL['album:' + albumId] || disp.art};
    })
    .sort((a,b) => b.count - a.count || (S.albumLastPlayed[b.albumId] || 0) - (S.albumLastPlayed[a.albumId] || 0))
    .slice(0, n);
}

export function topAlbumsInWindow(n, windowDays = RHYTHM_WINDOW_DAYS){
  return topAlbumsFromCounts(windowedCounts(S.albumPlayCountsByDay, Date.now(), windowDays), n);
}

// colors / splits / splatter as distinct groups, per PROFILE spec §9
export function collectionGroups(){
  const groups = {solid:[], split:[], splatter:[], swirl:[]};
  Object.values(S.collection).forEach(rec => { (groups[rec.pattern] || (groups[rec.pattern] = [])).push(rec); });
  return groups;
}
