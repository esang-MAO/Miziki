/* ================= record art: session tracking =================
   A "qualifying session" is one full play-through of an album, in order,
   with shuffle off, zero skips, and every track actually heard (not just
   scrubbed past) to 95%. See spec §7-8. Persisted one record per
   in-progress album so a backgrounded/killed app can resume within a
   4-hour gap.

   persistAlbumLastPlayed lives here (not with the profile screen) since
   S.albumLastPlayed is written only by sessionTrackComplete below — its
   setter belongs beside its one writer. persistSealedAlbums/
   restoreSealedAlbums/isAlbumSealed/breakSeal live in
   src/library/sealed.js instead: S.sealed is deliberately independent of
   listening history (SEALED spec §2), so sealing isn't session-tracking. */
import { S, current, touchBackupKey } from '../state.js';
import { albumKey, trackTier, selectVariant, isPressingLuck, VARIANT_DEFS, CHART_VERSION } from '../record-art/tiers.js';
import { albumTracks } from '../library/model.js';
import { sessions, meta, achievements, collection, profile } from '../storage/repo.js';
// BD19: this used to be a real circular import with looks.js (step 6b) --
// looks.js imported persistAlbumLookPref back from here. That function
// moved to library/thumbs.js (its own persistAlbumDisplay's home), so this
// is now a one-directional, non-circular import, the same as restoreThumbs
// below (thumbs.js doesn't depend on this module either way).
import { applyDiscVariant } from '../record-art/looks.js';
import { restoreThumbs, persistable } from '../library/thumbs.js';
// PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8): distinct calendar days —
// dayKeyFor() is the already-established local-calendar-day-key helper
// (RF22's own S.phasePlayCountsByDay bucketing), reused here rather than
// a second date-keying scheme.
import { dayKeyFor, pruneRecordsByAge, PLAYED_THROUGH_KEEP_DAYS, seasonKeyFor } from '../sundown/rhythm.js';
// GS2 (docs/30_GROOVES_AND_SHELF.md): splitSides() is the gatefold's own
// pure side-split model (shell/ceremony-timing.js) -- reused here, not
// reimplemented, so the played-through log's own side letters always
// agree with whatever the gatefold actually shows. sideBoundaryAt() is
// its thin sibling, added alongside it for this same use.
import { splitSides, sideBoundaryAt, albumRecordParts } from '../shell/ceremony-timing.js';
// DA5 (docs/DAY_ARC.md): the real clock, never S.previewMin -- see
// history/played.js's own incrementTrackPlay() for why realDayPosition(),
// not currentDayPosition(), is the one this file uses too.
import { realDayPosition } from '../sundown/solar.js';
import { roomFindsFor, roomsHad, weatherFindFor, liveSkyReady, LIVE_SKY_ROOMS, LIVE_SKY_DAYS, LIVE_SKY_ID } from '../profile/room-finds.js';
import { currentWeather } from '../weather/weather.js';
import { shelfFinishInfo, displayShelfFinish } from '../profile/shelf-finish.js';

const FOUR_HOURS = 4 * 3600 * 1000;

// PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8): kept in its own named
// constant, per the spec's own "keep the numbers in one config block so
// they're easy to tune" instruction. Raised from the spec's original 3 to
// 10 at Ken's request (2026-10-26): "I want the zoetrope to be a bit more
// challenging to earn than the metals" — the top metal (platinum) needs
// 40 qualifying sessions with no day-spread at all, so a determined
// binge-listener could clear it in a single sitting; a zoetrope can
// never be rushed that way regardless of this number, since each day
// only ever contributes one credit no matter how many full play-throughs
// happen on it. 10 keeps that "lived with it over time" shape (Ken's own
// stated preference for the different-days mechanic) while making the
// zoetrope clearly the harder, slower-to-earn of the two.
// PX1 (docs/48_PRESSINGS_REDESIGN.md, decision 5): about a third easier at
// Ken's request (2026-12-16) -- 10 days became 7, alongside platinum 40 ->
// 28 and the rare 50 -> 35 just below. Still the slower of the two, since
// 7 days can never be done in one sitting.
export const ZOETROPE_DAYS_TO_EARN = 7;
// PX1: the rare picture pressing's own number, named so the earning-
// thresholds snapshot freezes it like the others (it was a bare 50 inside
// checkRareUnlock()). One rung above platinum (28), the top of the album
// ladder.
export const RARE_SESSIONS_TO_EARN = 35;

// The songs that make a play of the album: its main record's, in order. Its
// extras and versions are records of their own (MZF-1 rules 1 and 2), which
// Play never queues, so the count can't wait for them.
export function albumExpectedOrder(albumId){
  return albumRecordParts(albumTracks(albumId), S.tracks).main.map(i => S.tracks[i].id);
}

async function persistSession(rec){ S.sessions[rec.albumId] = rec; await sessions.put(rec); }
export async function persistSessionCounts(){ await meta.put('sessionCounts', S.sessionCounts); }
export async function persistRareUnlocked(){ await meta.put('rareUnlocked', S.rareUnlocked); }
export async function persistTrackPlayCounts(){ await meta.put('trackPlayCounts', S.trackPlayCounts); }
export async function persistMetalEligibleSessions(){ await meta.put('metalEligibleSessions', S.metalEligibleSessions); }
export async function persistTrackMetalEligiblePlays(){ await meta.put('trackMetalEligiblePlays', S.trackMetalEligiblePlays); }
// DA5 (docs/DAY_ARC.md) — written by history/played.js's incrementTrackPlay(),
// persisted/restored here alongside every other history counter it's a
// sibling of (the same split this module already has for trackPlayCounts).
export async function persistPhasePlayCounts(){ await meta.put('phasePlayCounts', S.phasePlayCounts); }
export async function persistAlbumPhaseCounts(){ await meta.put('albumPhaseCounts', S.albumPhaseCounts); }
// RF22 (docs/12_REFINE.md) -- persisted/restored the same way as every
// sibling counter in this file; GS1 (docs/30_GROOVES_AND_SHELF.md) made it
// backed up too (see state.js's own S.phasePlayCountsByDay entry).
export async function persistPhasePlayCountsByDay(){ await meta.put('phasePlayCountsByDay', S.phasePlayCountsByDay); }
// QC2 (docs/24_QUIET_COUNTS.md) -- the per-album twin above, same posture
// as phasePlayCountsByDay.
export async function persistAlbumPlayCountsByDay(){ await meta.put('albumPlayCountsByDay', S.albumPlayCountsByDay); }
// GS1 (docs/30_GROOVES_AND_SHELF.md) -- the per-season roll-up above, same
// backed-up posture as its two source counters.
export async function persistSeasonSummaries(){ await meta.put('seasonSummaries', S.seasonSummaries); }
// GS2 (docs/30_GROOVES_AND_SHELF.md) -- the played-through log, backed up
// the same way, written by sessionTrackComplete() below and patched by
// history/played.js's checkTrackCompletion() when a pressing is found.
export async function persistPlayedThrough(){ await meta.put('playedThrough', S.playedThrough); }
// AU9 (docs/16_AUDIO.md §5): the personal per-album format override
// (Auto/33⅓/45) — same per-key-stamp shape as library/thumbs.js's
// persistAlbumDisplay/persistAlbumLookPref.
export async function persistAlbumFormat(keys){
  await meta.put('albumFormat', S.albumFormat);
  (Array.isArray(keys) ? keys : keys != null ? [keys] : []).forEach(k => touchBackupKey('albumFormat', k));
}
// GF7 (docs/29_GATEFOLD.md): the album-keyed liner-notes override — same
// per-key persist/stamp shape as persistAlbumFormat above.
export async function persistAlbumLinerNote(keys){
  await meta.put('albumLinerNote', S.albumLinerNote);
  (Array.isArray(keys) ? keys : keys != null ? [keys] : []).forEach(k => touchBackupKey('albumLinerNote', k));
}
// GS10 (docs/30_GROOVES_AND_SHELF.md): the album-keyed "Keep for…" claim —
// same per-key persist/stamp shape as persistAlbumFormat above.
export async function persistAlbumKeptFor(keys){
  await meta.put('albumKeptFor', S.albumKeptFor);
  (Array.isArray(keys) ? keys : keys != null ? [keys] : []).forEach(k => touchBackupKey('albumKeptFor', k));
}
export async function persistAlbumLastPlayed(){ await meta.put('albumLastPlayed', S.albumLastPlayed); }
// RW7 (docs/23_RHYTHM_AND_WEAR.md): written once, the first time an album
// completes a qualifying session — never overwritten after that, so it
// stays the true first-play time regardless of how old the entry is.
export async function persistAlbumFirstPlayed(){ await meta.put('albumFirstPlayed', S.albumFirstPlayed); }
// PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8): zoetropes get their own
// session milestone pool, entirely separate from rareUnlocked above — same
// union-of-flags backed-up shape, same persist-on-every-change posture.
export async function persistZoetropeUnlocked(){ await meta.put('zoetropeUnlocked', S.zoetropeUnlocked); }
export async function persistZoetropeDayProgress(){ await meta.put('zoetropeDayProgress', S.zoetropeDayProgress); }
// ST4 (docs/32_SHELF_AND_TURNTABLES.md): the shelf turntables found by
// listening — their own milestone pool, same union-by-id/progress-set
// shapes and persist-on-every-change posture as rareUnlocked/zoetrope*
// above. See checkTurntableUnlocks() below.
export async function persistTurntablesFound(){ await meta.put('turntablesFound', S.turntablesFound); }
export async function persistRoomsFound(){ await meta.put('roomsFound', S.roomsFound); }
export async function persistRoomDays(){ await meta.put('roomDays', S.roomDays); }
export async function persistTurntableProgress(){ await meta.put('turntableProgress', S.turntableProgress); }
// ST4: the Slate turntable's own "365 days since your first play ever"
// milestone — written once, same posture as persistAlbumFirstPlayed above.
export async function persistFirstEverPlayedAt(){ await meta.put('firstEverPlayedAt', S.firstEverPlayedAt); }
// PC2 (docs/76_PRESSINGS_388.md): the number behind lossy albums' chance
// at a Color, read at launch and made the first time there isn't one.
async function restorePressingLuck(){
  const saved = await meta.get('pressingLuck');
  if(isPressingLuck(saved)){ S.pressingLuck = saved; return; }
  S.pressingLuck = {seed: crypto.getRandomValues(new Uint32Array(1))[0], at: Date.now()};
  // full storage mustn't stop the library opening; the next launch tries again
  await meta.put('pressingLuck', S.pressingLuck).catch(() => {});
}

function startSession(albumId){
  const order = albumExpectedOrder(albumId);
  if(!order.length) return null;
  const rec = {albumId, startedAt:Date.now(), lastActivityAt:Date.now(),
    tracksCompleted:[], expectedOrder:order, invalidated:false,
    // ST4 (docs/32_SHELF_AND_TURNTABLES.md): the Linear turntable's own
    // "clean" side -- set by markSessionSeek() below, read (and reset for
    // the next side) by sessionTrackComplete()'s own playedThroughEntry.
    // Not itself persisted/restored across a restart — a resumed session
    // simply starts its next side counted as clean, the same forgiving
    // posture a 4-hour resume gap already has for everything else here.
    seeked:false};
  persistSession(rec);
  return rec;
}

// transport.js's seek() calls this on every seek (spin-to-scrub, drop the
// needle, the scrubber) -- a no-op with no active session, so it costs
// nothing outside a qualifying play-through.
export function markSessionSeek(){
  const rec = S.sessionActive && S.sessions[S.sessionActive];
  if(rec) rec.seeked = true;
}


// skip, shuffle-on, and out-of-order jumps are all "invalidating events" —
// write the flag (per spec §8), then drop it from the active set
function invalidateSession(albumId){
  const rec = S.sessions[albumId];
  if(!rec) return;
  rec.invalidated = true; rec.lastActivityAt = Date.now();
  sessions.put(rec);
  delete S.sessions[albumId];
}
function discardSession(albumId){ delete S.sessions[albumId]; sessions.put({albumId, invalidated:true, lastActivityAt:Date.now(), tracksCompleted:[], expectedOrder:[], startedAt:Date.now()}); }

export function invalidateActiveSessionIfAny(){
  if(S.sessionActive) invalidateSession(S.sessionActive);
  S.sessionActive = null;
}

export function touchActiveSession(){
  const rec = S.sessionActive && S.sessions[S.sessionActive];
  if(!rec) return;
  rec.lastActivityAt = Date.now();
  sessions.put(rec);
}

// called whenever a new track finishes loading; decides whether this track
// continues, starts, or falls outside of album session tracking
export function sessionOnLoad(t){
  if(!t){ S.sessionActive = null; return; }
  if(S.shuffle){ S.sessionActive = null; return; }
  const albumId = albumKey(t);
  const order = albumExpectedOrder(albumId);
  const idx = order.indexOf(t.id);
  let rec = S.sessions[albumId];

  if(rec && Date.now() - rec.lastActivityAt > FOUR_HOURS){
    discardSession(albumId);
    rec = null;
  }

  if(rec){
    const expectedNext = rec.tracksCompleted.length;
    if(idx === expectedNext){
      rec.lastActivityAt = Date.now();
      persistSession(rec);
      S.sessionActive = albumId;
      return;
    }
    invalidateSession(albumId);
    rec = null;
  }

  if(idx === 0){
    startSession(albumId);
    S.sessionActive = albumId;
  } else {
    S.sessionActive = null;
  }
}

export function sessionTrackComplete(t){
  const albumId = albumKey(t);
  if(S.sessionActive !== albumId) return null;
  const rec = S.sessions[albumId];
  if(!rec) return null;
  const nextIdx = rec.tracksCompleted.length;
  if(rec.expectedOrder[nextIdx] !== t.id) return null;
  rec.tracksCompleted.push(t.id);
  rec.lastActivityAt = Date.now();
  // FR1 (docs/51_FREE.md): Ink needs Focus on as every track finishes.
  // Focus itself resets on relaunch, so a record resumed after a restart
  // simply counts as not in Focus from then on.
  if(!S.focus) rec.unfocused = true;
  const completedCount = rec.tracksCompleted.length;
  const wholeDone = completedCount >= rec.expectedOrder.length;

  // GS2 (docs/30_GROOVES_AND_SHELF.md): "the played-through log" — one
  // entry per completed side, at this exact qualifying-session gate (the
  // same in-order/no-skip/S.sessionActive check sessions/metals already
  // require above). A side completes either at a real side boundary
  // (splitSides(), a multi-side release with Sides on) or, for a
  // one-sided release (splitSides() returns null — 3 or fewer tracks,
  // Sides off, or a disc with fewer than two tracks of its own), only
  // once the whole record does.
  const sides = splitSides(albumTracks(albumId), S.tracks, S.albumSides);
  const sideLabel = sides ? sideBoundaryAt(sides, completedCount) : (wholeDone ? '' : null);
  let playedThroughEntry = null;
  if(sideLabel !== null){
    const at = Date.now();
    const id = albumId + '\u0000' + at + '\u0000' + sideLabel;
    // ST4 (docs/32_SHELF_AND_TURNTABLES.md): the Linear turntable's own
    // "no skip, lift or seek" bar — this gate already requires no skip
    // (sequential tracksCompleted, checked above); rec.seeked (set by
    // markSessionSeek(), transport.js's seek()) is the only one of the
    // three it doesn't already guarantee, so `clean` just adds that.
    // Reset for the next side either way, so one seeky side doesn't
    // disqualify every side after it.
    playedThroughEntry = { id, albumId, side: sideLabel, whole: wholeDone, phase: realDayPosition().phase, at, clean: !rec.seeked };
    rec.seeked = false;
    S.playedThrough[id] = playedThroughEntry;
    S.playedThrough = pruneRecordsByAge(S.playedThrough, at, PLAYED_THROUGH_KEEP_DAYS);
    persistPlayedThrough();
    // ST4 (docs/32_SHELF_AND_TURNTABLES.md): Linear -- 10 clean sides,
    // same side-level grain as the played-through log itself, independent
    // of whether this particular side also completed the whole record.
    if(playedThroughEntry.clean && !S.turntablesFound.linear){
      const cleanSides = S.turntableProgress.linear || (S.turntableProgress.linear = []);
      cleanSides.push(id);
      if(cleanSides.length >= LINEAR_CLEAN_SIDES_TO_EARN) markTurntableFound('linear', playedThroughEntry.phase);
      else persistTurntableProgress();
    }
  }

  if(wholeDone){
    delete S.sessions[albumId];
    sessions.put(rec);
    S.sessionActive = null;
    S.sessionCounts[albumId] = (S.sessionCounts[albumId] || 0) + 1;
    if(trackTier(t) === 1) S.metalEligibleSessions[albumId] = (S.metalEligibleSessions[albumId] || 0) + 1;
    S.albumLastPlayed[albumId] = Date.now();
    // RW7: written once -- a later qualifying session never overwrites it.
    // == null (not a bare falsy check) so a genuine epoch-0 timestamp
    // doesn't read as "not set yet" and get silently overwritten.
    if(S.albumFirstPlayed[albumId] == null){
      S.albumFirstPlayed[albumId] = Date.now();
      persistAlbumFirstPlayed();
    }
    persistSessionCounts();
    persistMetalEligibleSessions();
    persistAlbumLastPlayed();
    checkRareUnlock(albumId);
    // The Settings "Zoetropes earned" switch — off stops awarding new
    // zoetropes outright, freezing zoetropeDayProgress exactly where it
    // is rather than resetting it, so turning it back on resumes with
    // zero progress lost. rareUnlock above is unaffected either way.
    if(S.zoetropesEnabled) checkZoetropeUnlock(albumId);
    checkTurntableWholeRecordUnlocks(t, albumId, realDayPosition().phase);
    checkRoomFinds(rec, Date.now(), t.tags && t.tags.album);
    checkWeatherFind(Date.now(), t.tags && t.tags.album);
    checkRoomDays(Date.now());
    MizikiSocial.listeningChanged();
    // the album metal (if any) is a pure function of the count that just
    // changed — re-render the platter if this album is still what's showing
    const cur = current();
    if(cur && albumKey(cur) === albumId) applyDiscVariant(cur, true);
  } else {
    persistSession(rec);
  }
  return playedThroughEntry;
}

// no indicator, no progress display — the unlock is silent by design
// sits above Platinum as the true ceiling of the album ladder — PX1
// (docs/48_PRESSINGS_REDESIGN.md) retuned METAL spec §5's ladder to
// Bronze 5 -> Silver 10 -> Gold 18 -> Platinum 28 -> Rare 35
function checkRareUnlock(albumId){
  if(S.rareUnlocked[albumId]) return;
  if((S.sessionCounts[albumId] || 0) >= RARE_SESSIONS_TO_EARN){
    S.rareUnlocked[albumId] = true;
    persistRareUnlocked();
    const t = current();
    if(t && albumKey(t) === albumId) applyDiscVariant(t, true);
  }
}

// PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8): the zoetrope's own milestone
// pool — a full, in-order, no-skip play-through (the same completion this
// function already requires to even reach here, per spec §8's "reuse the
// existing in-order/no-skip session-completion machinery") on
// ZOETROPE_DAYS_TO_EARN distinct calendar days. "Session, never the file" —
// nothing here reads the album's hash; the zoetrope stays unreachable from
// looks.js's rendering until this flag flips, same reasoning as rareUnlocked.
function checkZoetropeUnlock(albumId){
  if(S.zoetropeUnlocked[albumId]) return;
  const days = S.zoetropeDayProgress[albumId] || (S.zoetropeDayProgress[albumId] = []);
  const today = dayKeyFor(Date.now());
  if(!days.includes(today)){
    days.push(today);
    persistZoetropeDayProgress();
  }
  if(days.length >= ZOETROPE_DAYS_TO_EARN){
    S.zoetropeUnlocked[albumId] = true;
    persistZoetropeUnlocked();
    // reveal happens on its own via the existing pressing peek (discLook()
    // is called fresh every time, record-art/peek.js) — this refresh is
    // only for the platter if this same album happens to be loaded right
    // now, the same "refresh what's already showing" shape checkRareUnlock
    // uses just below.
    const t = current();
    if(t && albumKey(t) === albumId) applyDiscVariant(t, true);
  }
}

// PX1 (docs/48_PRESSINGS_REDESIGN.md, decision 7): the rare and zoetrope
// unlocks are only checked when a play-through finishes, so lowering their
// numbers alone would leave an album already past the new bar waiting for
// one more full play. This runs at every launch, once the maps are loaded,
// and flips the flag for any album already there. Idempotent (an earned
// flag is never re-earned or cleared), silent like the normal reveal, and,
// like checkZoetropeUnlock()'s only caller, gives no zoetrope while the
// Settings switch is off -- the next launch with it on catches up instead.
// Returns the album ids it unlocked, for tests.
export function catchUpUnlocks(){
  const rare = [], zoetrope = [];
  for(const albumId of Object.keys(S.sessionCounts || {})){
    if(S.rareUnlocked[albumId]) continue;
    if((S.sessionCounts[albumId] || 0) >= RARE_SESSIONS_TO_EARN){
      S.rareUnlocked[albumId] = true;
      rare.push(albumId);
    }
  }
  if(S.zoetropesEnabled){
    for(const albumId of Object.keys(S.zoetropeDayProgress || {})){
      if(S.zoetropeUnlocked[albumId]) continue;
      const days = S.zoetropeDayProgress[albumId];
      if(Array.isArray(days) && days.length >= ZOETROPE_DAYS_TO_EARN){
        S.zoetropeUnlocked[albumId] = true;
        zoetrope.push(albumId);
      }
    }
  }
  if(rare.length) persistRareUnlocked();
  if(zoetrope.length) persistZoetropeUnlocked();
  return { rare, zoetrope };
}

// ST4 (docs/32_SHELF_AND_TURNTABLES.md): the shelf turntables found by
// listening. Nine of the plan's ten remaining listening-earned models are
// implemented here (Lathe reuses rareUnlocked outright, with no progress
// counter of its own); Upright (90 days pinned, played each of those
// months) needs a signal this pass doesn't yet have a reliable source for
// -- a local pin-start timestamp, not verified in a reusable shape -- and
// is left for a follow-up rather than guessed at. Horn stays dormant
// until the 78 format exists, per the plan's own note. Suitcase itself
// was removed outright by BD8 (docs/38_BEFORE_THE_DOMAIN.md), since its
// earning rule leaned on the held-for-you social feature that step also
// removes.
export const LINEAR_CLEAN_SIDES_TO_EARN = 10;
export const CLEAR_HIRES_ALBUMS_TO_EARN = 5;
export const BROADCAST_NIGHT_ALBUMS_TO_EARN = 7;
export const CONSOLE_MONTHS_TO_EARN = 3;
export const RADIOGRAM_PHASES_TO_EARN = 7; // every phase in sundown/rhythm.js's own PHASES list
export const SLATE_DAYS_TO_EARN = 365;

function markTurntableFound(id, phase){
  if(S.turntablesFound[id]) return;
  S.turntablesFound[id] = {foundAt: Date.now(), phase};
  persistTurntablesFound();
}

// Clear (5 whole hi-res records), Broadcast (7 whole records finished in
// the 'night' phase -- solar midnight to first light, sundown/day.js's own
// definition of that phase), Lathe (your first rare pressing, reusing
// rareUnlocked outright) -- all whole-record-level, called only once
// sessionTrackComplete() above already knows wholeDone is true.
function checkTurntableWholeRecordUnlocks(t, albumId, phase){
  let progressChanged = false;
  if(!S.turntablesFound.clear && trackTier(t) === 3){
    const albums = S.turntableProgress.clear || (S.turntableProgress.clear = []);
    if(!albums.includes(albumId)){ albums.push(albumId); progressChanged = true; }
    if(albums.length >= CLEAR_HIRES_ALBUMS_TO_EARN) markTurntableFound('clear', phase);
  }
  if(!S.turntablesFound.broadcast && phase === 'night'){
    const albums = S.turntableProgress.broadcast || (S.turntableProgress.broadcast = []);
    if(!albums.includes(albumId)){ albums.push(albumId); progressChanged = true; }
    if(albums.length >= BROADCAST_NIGHT_ALBUMS_TO_EARN) markTurntableFound('broadcast', phase);
  }
  if(!S.turntablesFound.lathe && Object.keys(S.rareUnlocked).length > 0) markTurntableFound('lathe', phase);
  if(progressChanged) persistTurntableProgress();
}

// FR1 (docs/51_FREE.md): room colours found by listening -- one moment at
// the end of a whole record (src/profile/room-finds.js has the rules).
// Called only once sessionTrackComplete() knows wholeDone is true. A
// colour already found keeps its first date. FR2: the album's title is
// kept with the find for the note on the profile (src/profile/find-note.js).
export function checkRoomFinds(rec, now = Date.now(), album = ''){
  const finds = roomFindsFor({startedAt: rec.startedAt, endedAt: now, sun: S.sun, focusWhole: !rec.unfocused});
  let changed = false;
  finds.forEach(({id, how}) => {
    if(S.roomsFound[id]) return;
    S.roomsFound[id] = album ? {foundAt: now, how, album: String(album).slice(0, 200)} : {foundAt: now, how};
    changed = true;
  });
  if(changed) persistRoomsFound();
  return changed;
}

// WX1 (docs/53_WEATHER.md): the Weather room turns up when a whole record
// finishes while it's raining or snowing where you are. Only until it's
// found, and only with location on (currentWeather() sends nothing
// otherwise): one weather check per whole record, answered from the
// device's last answer when that is under 15 minutes old. Never throws;
// resolves to whether it found the room.
export async function checkWeatherFind(endedAt = Date.now(), album = '', ask = currentWeather){
  if(S.roomsFound.weather) return false;
  const w = await ask({maxAgeMs: 15 * 60 * 1000});
  if(!w || w.status !== 'ok' || S.roomsFound.weather) return false;
  const [find] = weatherFindFor(w.kind);
  if(!find) return false;
  S.roomsFound.weather = album ? {foundAt: endedAt, how: find.how, album: String(album).slice(0, 200)} : {foundAt: endedAt, how: find.how};
  persistRoomsFound();
  return true;
}

// WX2 (docs/53_WEATHER.md): Live sky. Each whole record that finishes
// with Weather or Night sky as the room (the room as it shows, found
// gating applied) adds that day to S.roomDays for that room, up to three.
// Once both rooms are found and each has three days, Live sky is found.
// Nothing is counted once it has been. Returns whether it found it.
export function checkRoomDays(now = Date.now()){
  if(S.roomsFound[LIVE_SKY_ID]) return false;
  const room = displayShelfFinish(S.shelfFinish, S.roomsFound);
  if(LIVE_SKY_ROOMS.includes(room)){
    const days = S.roomDays[room] || (S.roomDays[room] = []);
    const today = dayKeyFor(now);
    if(!days.includes(today) && days.length < LIVE_SKY_DAYS){
      days.push(today);
      persistRoomDays();
    }
  }
  if(!liveSkyReady(S.roomsFound, S.roomDays)) return false;
  S.roomsFound[LIVE_SKY_ID] = {foundAt: now, how: 'days'};
  persistRoomsFound();
  return true;
}

// FR1 decision 9: nobody loses anything. A room colour or turntable that
// is saved but not found (only possible in data from before colours were
// found by listening) counts as found, marked 'kept' so the picker shows no found
// line. Runs once restoreSessions() has both the saved prefs (restoreMeta()
// runs first) and the found maps.
export function keepSavedPicks(now = Date.now()){
  const room = shelfFinishInfo(S.shelfFinish).id;
  if(!roomsHad(S.roomsFound).has(room)){
    S.roomsFound[room] = {foundAt: now, how: 'kept'};
    persistRoomsFound();
  }
  if(['console', 'linear'].includes(S.turntable) && !S.turntablesFound[S.turntable]){
    S.turntablesFound[S.turntable] = {foundAt: now, phase: 'kept'};
    persistTurntablesFound();
  }
}

// Console (plays across all three months of one calendar season) and
// Radiogram (plays across every one of the seven day phases within one
// season) both read every counted play, not a qualifying session --
// history/played.js's incrementTrackPlay() calls this directly. Slate
// (365 days since the very first counted play, with a play in every one
// of the four season names along the way) rides along here too, since
// it's the same "every counted play" grain. A season's own progress entry
// is simply never touched again once that season has closed -- nothing
// prunes it, since nothing ever re-reads an old season's key either.
export function checkTurntableSeasonProgress(phase){
  const now = Date.now();
  let progressChanged = false;
  const seasonKey = seasonKeyFor(now);
  if(!S.turntablesFound.console){
    const key = 'console:' + seasonKey;
    const months = S.turntableProgress[key] || (S.turntableProgress[key] = []);
    const month = new Date(now).getMonth();
    if(!months.includes(month)){ months.push(month); progressChanged = true; }
    if(months.length >= CONSOLE_MONTHS_TO_EARN) markTurntableFound('console', phase);
  }
  if(!S.turntablesFound.radiogram){
    const key = 'radiogram:' + seasonKey;
    const phases = S.turntableProgress[key] || (S.turntableProgress[key] = []);
    if(!phases.includes(phase)){ phases.push(phase); progressChanged = true; }
    if(phases.length >= RADIOGRAM_PHASES_TO_EARN) markTurntableFound('radiogram', phase);
  }
  if(!S.turntablesFound.slate){
    const names = S.turntableProgress.slate || (S.turntableProgress.slate = []);
    const name = seasonKey.split('-')[1];
    if(!names.includes(name)){ names.push(name); progressChanged = true; }
    if(names.length >= 4 && S.firstEverPlayedAt != null && now - S.firstEverPlayedAt >= SLATE_DAYS_TO_EARN * 24 * 3600 * 1000){
      markTurntableFound('slate', phase);
    }
  }
  if(progressChanged) persistTurntableProgress();
}

// Deck (scratching used on 3 different days) -- player/scrub.js's
// startScratch() calls this the moment a gesture is claimed as a real
// scratch (Vinyl + Scratch on), the same "the moment it actually
// happens" grain checkZoetropeUnlock() above uses for its own day-set.
export const DECK_SCRATCH_DAYS_TO_EARN = 3;
export function markTurntableScratchDay(){
  if(S.turntablesFound.deck) return;
  const days = S.turntableProgress.scratch || (S.turntableProgress.scratch = []);
  const today = dayKeyFor(Date.now());
  if(!days.includes(today)){
    days.push(today);
    persistTurntableProgress();
  }
  if(days.length >= DECK_SCRATCH_DAYS_TO_EARN) markTurntableFound('deck', realDayPosition().phase);
}

// PRESSINGS_110 (docs/PRESSINGS_110.md §8, point 1): the effects shelf grew
// 32 -> 54, which changes where `hash % shelfSize` lands for a hi-res
// (tier 3) album whose draw happened to land on an effect. A Collection
// record discovered before this growth has no chartVersion stamp at all
// (or one below the current CHART_VERSION); re-run selectVariant() against
// a still-in-library sample track and overwrite the stored variant/pattern
// — discoveredAt is untouched, since this isn't a new discovery, just the
// one-time re-draw the spec calls for. An album with no track left in the
// library (forgotten, not deleted) keeps its stale record, same as any
// other "nothing to recompute against" case elsewhere in this codebase —
// it'll be picked up the next time this runs, once a matching file
// reappears.
//
// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR A): v3 moves every
// draw, tier 2 (solid) included — the band/colour draw was just as
// correlated for a lossless album as it was for a hi-res one — so this
// only skips a tier-1 Jet (nothing to re-draw; PC2's lossy Colors do
// re-draw, so a Color stays the same in every crate) rather than skipping
// everything but tier 3. Also writes `rec.tier` alongside `rec.variant`/
// `.pattern` so a record's stored tier and pressing can never disagree,
// and (PRESSING_DRAW A.3.3) carries any played-through "found" sticker
// for this album over to its new variant, so the Listening screen never
// names a pressing the record no longer has.
export async function migrateChartVersion(){
  for(const albumId of Object.keys(S.collection)){
    const rec = S.collection[albumId];
    if(rec.tier === 1 && rec.variant === 'jet') continue;
    if((rec.chartVersion || 1) >= CHART_VERSION) continue;
    const sample = S.tracks.find(t => albumKey(t) === albumId);
    if(!sample) continue;
    const oldVariant = rec.variant;
    const {tier, variant} = selectVariant(sample);
    rec.tier = tier;
    rec.variant = variant;
    rec.pattern = VARIANT_DEFS[variant].pattern;
    rec.chartVersion = CHART_VERSION;
    await collection.put(persistable(rec));
    if(variant !== oldVariant){
      let touched = false;
      for(const entry of Object.values(S.playedThrough)){
        if(entry.albumId === albumId && entry.found === oldVariant){
          entry.found = variant;
          touched = true;
        }
      }
      if(touched) await persistPlayedThrough();
    }
  }
}

// RW7 (docs/23_RHYTHM_AND_WEAR.md): one-shot backfill, same shape as
// migrateChartVersion() above. Albums played before this PR have no
// albumFirstPlayed entry -- give them one from the earliest timestamp
// already on record (albumLastPlayed, or whichever of achievements'/
// collection's own discoveredAt is older), falling back to "now" when
// there's genuinely nothing to go on. Runs once per album: an entry
// already present (new play, or an earlier run of this migration) is
// left untouched.
export async function migrateAlbumFirstPlayed(){
  let changed = false;
  for(const albumId of Object.keys(S.sessionCounts)){
    if(S.albumFirstPlayed[albumId] != null) continue;
    const candidates = [S.albumLastPlayed[albumId],
      S.achievements[albumId] && S.achievements[albumId].discoveredAt,
      S.collection[albumId] && S.collection[albumId].discoveredAt]
      .filter(t => typeof t === 'number' && t > 0);
    S.albumFirstPlayed[albumId] = candidates.length ? Math.min(...candidates) : Date.now();
    changed = true;
  }
  if(changed) await persistAlbumFirstPlayed();
}

export async function restoreSessions(){
  const recs = await sessions.all();
  const now = Date.now();
  recs.forEach(r => {
    if(r.invalidated) return;
    if(now - r.lastActivityAt > FOUR_HOURS) return;
    S.sessions[r.albumId] = r;
  });
  const counts = await meta.get('sessionCounts');
  if(counts) S.sessionCounts = counts;
  const unlocked = await meta.get('rareUnlocked');
  if(unlocked) S.rareUnlocked = unlocked;
  // PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8)
  const zoetropeUnlocked = await meta.get('zoetropeUnlocked');
  if(zoetropeUnlocked) S.zoetropeUnlocked = zoetropeUnlocked;
  const zoetropeDayProgress = await meta.get('zoetropeDayProgress');
  if(zoetropeDayProgress) S.zoetropeDayProgress = zoetropeDayProgress;
  // ST4 (docs/32_SHELF_AND_TURNTABLES.md)
  const turntablesFound = await meta.get('turntablesFound');
  if(turntablesFound) S.turntablesFound = turntablesFound;
  const turntableProgress = await meta.get('turntableProgress');
  if(turntableProgress) S.turntableProgress = turntableProgress;
  // FR1 (docs/51_FREE.md)
  const roomsFound = await meta.get('roomsFound');
  if(roomsFound) S.roomsFound = roomsFound;
  // WX2 (docs/53_WEATHER.md)
  const roomDays = await meta.get('roomDays');
  if(roomDays) S.roomDays = roomDays;
  keepSavedPicks();
  const firstEverPlayedAt = await meta.get('firstEverPlayedAt');
  if(firstEverPlayedAt != null) S.firstEverPlayedAt = firstEverPlayedAt;
  const plays = await meta.get('trackPlayCounts');
  if(plays) S.trackPlayCounts = plays;
  // fall back to a copy of the true lifetime counters if this is the first
  // load since the metal-eligible shadow counters were introduced — correct
  // for anyone who hasn't upgraded a tier-1 album yet, which is the common
  // case, and only diverges going forward for those who have
  const metalSessions = await meta.get('metalEligibleSessions');
  S.metalEligibleSessions = metalSessions || Object.assign({}, S.sessionCounts);
  const metalPlays = await meta.get('trackMetalEligiblePlays');
  S.trackMetalEligiblePlays = metalPlays || Object.assign({}, S.trackPlayCounts);
  const phaseCounts = await meta.get('phasePlayCounts');
  if(phaseCounts) S.phasePlayCounts = phaseCounts;
  const albumPhase = await meta.get('albumPhaseCounts');
  if(albumPhase) S.albumPhaseCounts = albumPhase;
  // RF22 (docs/12_REFINE.md) -- a device that hasn't written this yet
  // (every install before this step) just reads an empty season, not a
  // thrown error; the rhythm card then simply reads as "not enough plays
  // yet" until new plays repopulate it.
  const phaseCountsByDay = await meta.get('phasePlayCountsByDay');
  if(phaseCountsByDay) S.phasePlayCountsByDay = phaseCountsByDay;
  const albumCountsByDay = await meta.get('albumPlayCountsByDay');
  if(albumCountsByDay) S.albumPlayCountsByDay = albumCountsByDay;
  // GS1 (docs/30_GROOVES_AND_SHELF.md) -- a device that hasn't written this
  // yet just reads no seasons at all, the same forward-compat shape as
  // phaseCountsByDay right above.
  const seasonSummaries = await meta.get('seasonSummaries');
  if(seasonSummaries) S.seasonSummaries = seasonSummaries;
  // GS2 (docs/30_GROOVES_AND_SHELF.md) -- same forward-compat shape: a
  // device that hasn't written this yet just reads no log at all.
  const playedThrough = await meta.get('playedThrough');
  if(playedThrough) S.playedThrough = playedThrough;
  const lookPref = await meta.get('albumLookPref');
  if(lookPref) S.albumLookPref = lookPref;
  // AU9 (docs/16_AUDIO.md §5)
  const albumFormatPref = await meta.get('albumFormat');
  if(albumFormatPref) S.albumFormat = albumFormatPref;
  // GF6 (docs/29_GATEFOLD.md)
  const albumBackCoverPref = await meta.get('albumBackCover');
  if(albumBackCoverPref) S.albumBackCover = albumBackCoverPref;
  // GF7 (docs/29_GATEFOLD.md)
  const albumLinerNotePref = await meta.get('albumLinerNote');
  if(albumLinerNotePref) S.albumLinerNote = albumLinerNotePref;
  // GS10 (docs/30_GROOVES_AND_SHELF.md)
  const albumKeptForPref = await meta.get('albumKeptFor');
  if(albumKeptForPref) S.albumKeptFor = albumKeptForPref;
  const albumLast = await meta.get('albumLastPlayed');
  if(albumLast) S.albumLastPlayed = albumLast;
  const albumFirst = await meta.get('albumFirstPlayed');
  if(albumFirst) S.albumFirstPlayed = albumFirst;
  const trackLast = await meta.get('trackLastPlayed');
  if(trackLast) S.trackLastPlayed = trackLast;
  const display = await meta.get('albumDisplay');
  if(display) S.albumDisplay = display;
  const trackDisp = await meta.get('trackDisplay');
  if(trackDisp) S.trackDisplay = trackDisp;
  const edge = await meta.get('albumEdge');
  if(edge) S.albumEdge = edge;
  (await achievements.all()).forEach(r => { S.achievements[r.albumId] = r; });
  (await collection.all()).forEach(r => { S.collection[r.albumId] = r; });
  await restorePressingLuck();
  catchUpUnlocks();   // PX1: before any record draws, so the new look shows on first paint
  await migrateChartVersion();
  await migrateAlbumFirstPlayed();
  await restoreThumbs();   // rebuilds every record's `art` from its stored thumbnail
  const prof = await profile.get('me');
  if(prof){
    S.profile.name = prof.name || '';
    S.profile.username = prof.username || '';
    if(prof.pictureBlob) S.profile.art = URL.createObjectURL(prof.pictureBlob);
  }
}
