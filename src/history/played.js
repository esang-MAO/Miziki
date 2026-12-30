/* ---- played-duration tracking: which portions of the current track's timeline
   have actually sounded, not just been scrubbed past. Forward playback extends
   the last interval in O(1); a merge only runs when coverage is asked for. ---- */
import { S, current } from '../state.js';
import { trackIdentityKey, trackTier, albumKey } from '../record-art/tiers.js';
import { sessionTrackComplete, persistTrackPlayCounts, persistTrackMetalEligiblePlays, persistPhasePlayCounts, persistAlbumPhaseCounts, persistPhasePlayCountsByDay, persistAlbumPlayCountsByDay, persistSeasonSummaries, persistPlayedThrough, checkTurntableSeasonProgress, persistFirstEverPlayedAt } from './sessions.js';
import { snapshotAlbumDisplay, snapshotTrackDisplay } from '../library/thumbs.js';
import { applyDiscVariant } from '../record-art/looks.js';
import { checkAlbumAchievementAndCollection } from './achievements.js';
import { persistTrackLastPlayed } from '../profile/screens.js';
import { scheduleBackupSync } from '../sync/backup.js';
import { realDayPosition } from '../sundown/solar.js';
import { dayKeyFor, pruneDayBuckets, foldIntoSeasons, countSongInSeason, RHYTHM_PRUNE_KEEP_DAYS } from '../sundown/rhythm.js';

export function addPlayedRange(a, b){
  if(b <= a) return;
  const n = S.curPlayed.length;
  if(n && a <= S.curPlayed[n-1][1] + 0.05) S.curPlayed[n-1][1] = Math.max(S.curPlayed[n-1][1], b);
  else S.curPlayed.push([a, b]);
}
export function playedCoverage(){
  if(!S.curPlayed.length) return 0;
  const ivs = S.curPlayed.slice().sort((x,y) => x[0]-y[0]);
  let total = 0, curStart = ivs[0][0], curEnd = ivs[0][1];
  for(let i=1;i<ivs.length;i++){
    const [s,e] = ivs[i];
    if(s <= curEnd + 0.05) curEnd = Math.max(curEnd, e);
    else { total += curEnd - curStart; curStart = s; curEnd = e; }
  }
  total += curEnd - curStart;
  return total;
}

// same audio-actually-played measure as sessions, not playhead position —
// counts regardless of shuffle/order/skips, since track metals are earned
// outside album context (repeat listens, singles, queue, search). Keyed by
// trackIdentityKey(), not the file id, so the count survives a re-import.
export function incrementTrackPlay(t){
  const key = trackIdentityKey(t);
  S.trackPlayCounts[key] = (S.trackPlayCounts[key] || 0) + 1;
  if(trackTier(t) === 1) S.trackMetalEligiblePlays[key] = (S.trackMetalEligiblePlays[key] || 0) + 1;
  S.trackLastPlayed[key] = Date.now();
  // DA5 (docs/DAY_ARC.md): realDayPosition(), not currentDayPosition() —
  // the real clock, never S.previewMin, so Preview the day can never
  // create or change this stat.
  const phase = realDayPosition().phase;
  S.phasePlayCounts[phase] = (S.phasePlayCounts[phase] || 0) + 1;
  // ST4 (docs/32_SHELF_AND_TURNTABLES.md): the Slate turntable's own
  // "365 days since your first play ever" -- written once, same == null
  // rule as albumFirstPlayed's own per-album write (sessions.js).
  if(S.firstEverPlayedAt == null){
    S.firstEverPlayedAt = Date.now();
    persistFirstEverPlayedAt();
  }
  checkTurntableSeasonProgress(phase);
  const albumId = albumKey(t);
  const perAlbum = S.albumPhaseCounts[albumId] || (S.albumPhaseCounts[albumId] = {});
  perAlbum[phase] = (perAlbum[phase] || 0) + 1;
  // RF22 (docs/12_REFINE.md, "words that invite", point 3): the same
  // count, also bucketed by local calendar day, so the rhythm card can
  // read "a season" (a rolling window, sundown/rhythm.js's
  // windowedPhaseCounts()) rather than a lifetime total. Pruned on every
  // write, not just occasionally, since a write is the one guaranteed
  // chance to keep this bounded -- there's no other scheduled sweep.
  const today = dayKeyFor(Date.now());
  const todayBucket = S.phasePlayCountsByDay[today] || (S.phasePlayCountsByDay[today] = {});
  todayBucket[phase] = (todayBucket[phase] || 0) + 1;
  // GS1 (docs/30_GROOVES_AND_SHELF.md): fold whatever pruneDayBuckets() is
  // about to drop into its season first, so the season stays browsable
  // long after this day bucket itself ages out.
  S.seasonSummaries = foldIntoSeasons(S.phasePlayCountsByDay, Date.now(), RHYTHM_PRUNE_KEEP_DAYS, S.seasonSummaries, 'phases');
  S.phasePlayCountsByDay = pruneDayBuckets(S.phasePlayCountsByDay, Date.now(), RHYTHM_PRUNE_KEEP_DAYS);
  // QC2 (docs/24_QUIET_COUNTS.md): the per-album twin, same day-bucketing
  // and pruning, for the Season share card's windowed "most played" row.
  const todayAlbumBucket = S.albumPlayCountsByDay[today] || (S.albumPlayCountsByDay[today] = {});
  todayAlbumBucket[albumId] = (todayAlbumBucket[albumId] || 0) + 1;
  S.seasonSummaries = foldIntoSeasons(S.albumPlayCountsByDay, Date.now(), RHYTHM_PRUNE_KEEP_DAYS, S.seasonSummaries, 'albums');
  S.albumPlayCountsByDay = pruneDayBuckets(S.albumPlayCountsByDay, Date.now(), RHYTHM_PRUNE_KEEP_DAYS);
  // SV1 (docs/78_SEASON_VIDEOS.md): and the song, straight into its season.
  S.seasonSummaries = countSongInSeason(S.seasonSummaries, key, Date.now());
  persistTrackPlayCounts();
  persistTrackMetalEligiblePlays();
  persistTrackLastPlayed();
  persistPhasePlayCounts();
  persistAlbumPhaseCounts();
  persistPhasePlayCountsByDay();
  persistAlbumPlayCountsByDay();
  persistSeasonSummaries();
  snapshotAlbumDisplay(t);
  snapshotTrackDisplay(t, key);
  if(current() === t) applyDiscVariant(t, true);
}

export function checkTrackCompletion(t){
  if(S.curTrackDone || !t.duration) return;
  if(playedCoverage() >= 0.95 * t.duration){
    S.curTrackDone = true;
    incrementTrackPlay(t);
    // GS2 (docs/30_GROOVES_AND_SHELF.md): captured before
    // checkAlbumAchievementAndCollection() below, which is the one place
    // that can newly add this album to S.collection (a pressing found) —
    // sessionTrackComplete() runs first and so can't know that yet when
    // it writes its own playedThrough entry.
    const albumId = albumKey(t);
    const ownedBefore = !!S.collection[albumId];
    const playedThroughEntry = sessionTrackComplete(t);
    checkAlbumAchievementAndCollection(t);
    if(playedThroughEntry && !ownedBefore && S.collection[albumId]){
      playedThroughEntry.found = S.collection[albumId].variant;
      persistPlayedThrough();
    }
    scheduleBackupSync();
  }
}
