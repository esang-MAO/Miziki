/* ================= listening rhythm (DA5, docs/DAY_ARC.md; windowed RF22) =================
   Pure functions over a {phase: count} / {albumId: {phase: count}} map —
   no DOM, no network, no S import, the same "testable without a browser"
   shape as sundown/day.js and sundown/drift.js. S.phasePlayCountsByDay
   (src/history/played.js, counted from the real clock only — see
   sundown/solar.js's realDayPosition()), summed over the last
   RHYTHM_WINDOW_DAYS by windowedPhaseCounts() below, is what every real
   caller now feeds computeRhythmShares() (RF22, "a season" — was
   S.phasePlayCounts, a lifetime total, before this step). bestAlbumPerPhase
   still reads lifetime S.albumPhaseCounts — RF22 only asks for the
   verdict/share ring itself to be windowed, not the per-phase "best
   record" list, which isn't part of the shared {verdict, shares} payload
   in the first place. src/sync/backup.js's merged.totals.counters.* (the
   cross-device grand totals) are shaped identically to the lifetime maps
   and could still be fed into computeRhythmShares() directly, though
   nothing does — the profile card and the shared snapshot both read this
   device's own local, windowed counts, the same "never written back from
   a merge" posture every other per-device counter in this app already
   has (see src/sync/merge.js's own header comment). */

// The seven phases named throughout docs/DAY_ARC.md's own day model —
// the fixed iteration order every function below uses, so a caller never
// has to guess which phases exist or in what order to read them.
export const PHASES = ['night', 'dawn', 'morning', 'midday', 'afternoon', 'golden', 'twilight'];

// "Show it only after at least 20 counted plays" (DA5 point 2) — gates
// both the profile card itself and what the sharing toggle is allowed to
// publish (src/sync/backup.js's own push cycle checks this too, so an
// account can never end up sharing a near-empty rhythm just because the
// toggle happened to be flipped on early).
export const RHYTHM_MIN_PLAYS = 20;

// "no phase is above about 30%" (DA5 point 2) — below this, the verdict
// falls through to "Around the clock" regardless of which phase happens
// to be nominally largest.
export const RHYTHM_VERDICT_THRESHOLD = 0.30;

// {total, shares: {phase: 0..1}} — every one of the seven phases is
// always present in `shares` (0 for a phase with no plays at all), so a
// caller (the ring, the legend) never has to guard a missing key.
export function computeRhythmShares(counts){
  const c = counts || {};
  let total = 0;
  PHASES.forEach(p => { total += c[p] || 0; });
  const shares = {};
  PHASES.forEach(p => { shares[p] = total ? (c[p] || 0) / total : 0; });
  return { total, shares };
}

// RF22 (docs/12_REFINE.md, "words that invite", point 3): "listening
// rhythm as a season" — a rolling window over the day-bucketed counts
// (S.phasePlayCountsByDay, kept by history/played.js) rather than a
// lifetime total, so the card/verdict/share reflect lately, not ever.
// 90 days reads as a season (three-ish months); PRUNE_KEEP_DAYS is kept
// well past the window so a write never prunes a bucket the window
// itself still needs to read.
export const RHYTHM_WINDOW_DAYS = 90;
// GS1 (docs/30_GROOVES_AND_SHELF.md): 120 → 400, so a season's day buckets
// stay around long enough to browse back through roughly a year before
// foldIntoSeasons() below has folded them into a summary instead.
export const RHYTHM_PRUNE_KEEP_DAYS = 400;
// SV1 (docs/78_SEASON_VIDEOS.md): the played-through log is kept a season
// longer than the day buckets, so a year (December to November) is still
// whole all through the winter after it.
export const PLAYED_THROUGH_KEEP_DAYS = 460;
// SV1: an old season keeps this many of its songs, the most played ones,
// so the account backup doesn't grow with every song ever played.
export const SEASON_SONGS_KEPT = 50;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// FS8 (docs/25_FROM_SCRATCH.md): the Season share card's own headline --
// "Autumn" plus "Sep – Nov · 41 records" -- names the meteorological
// season (Northern Hemisphere: Dec–Feb Winter, Mar–May Spring, Jun–Aug
// Summer, Sep–Nov Autumn) the window's *end* (today) falls in, and the
// month range the window itself spans. Pure: takes `now` and `windowDays`
// rather than calling Date.now() itself, so it's directly testable.
const SEASON_NAMES = ['Winter', 'Winter', 'Spring', 'Spring', 'Spring', 'Summer', 'Summer', 'Summer', 'Autumn', 'Autumn', 'Autumn', 'Winter'];
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function seasonLabelFor(now, windowDays){
  const end = now instanceof Date ? now : new Date(now);
  const start = new Date(end.getTime() - windowDays * MS_PER_DAY);
  const name = SEASON_NAMES[end.getMonth()];
  const range = start.getMonth() === end.getMonth()
    ? MONTH_ABBR[end.getMonth()]
    : MONTH_ABBR[start.getMonth()] + ' – ' + MONTH_ABBR[end.getMonth()];
  return { name, range };
}

// A local-calendar 'YYYY-MM-DD' string for `ts` (a Date or epoch ms) —
// local time, not UTC, the same calendar day a person would name, and
// consistent with realDayPosition()'s own local-solar-time basis (the
// phase a play is tallied under already depends on the device's local
// clock, so the day it's bucketed under should too).
export function dayKeyFor(ts){
  const d = ts instanceof Date ? ts : new Date(ts);
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  return y + '-' + String(m).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

// Sums every day-bucket within the last `windowDays` of `now` (inclusive
// of today) into a flat {phase: count} map — the same shape
// computeRhythmShares() already takes, so a caller just threads this in
// ahead of it rather than computeRhythmShares() itself needing to know
// anything about days at all.
export function windowedPhaseCounts(byDay, now, windowDays){
  const map = byDay || {};
  const cutoff = (now instanceof Date ? now.getTime() : now) - windowDays * MS_PER_DAY;
  const out = {};
  Object.keys(map).forEach(key => {
    // dayKeyFor() always produces a key whose own local midnight is a
    // stable, parseable instant — re-deriving it from the key itself
    // (rather than trusting insertion order) means this works regardless
    // of how `byDay` was built or iterated.
    const parts = key.split('-');
    const keyMs = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
    if(keyMs < cutoff) return;
    const bucket = map[key] || {};
    PHASES.forEach(p => { if(bucket[p]) out[p] = (out[p] || 0) + bucket[p]; });
  });
  return out;
}

// Generic sibling of windowedPhaseCounts() above, for a day-bucket map
// whose per-day value isn't the fixed PHASES set — QC2 (docs/
// 24_QUIET_COUNTS.md)'s S.albumPlayCountsByDay, one {albumId: count} map
// per day, sums however many distinct keys a bucket actually holds
// instead of iterating a known list.
export function windowedCounts(byDay, now, windowDays){
  const map = byDay || {};
  const cutoff = (now instanceof Date ? now.getTime() : now) - windowDays * MS_PER_DAY;
  const out = {};
  Object.keys(map).forEach(key => {
    const parts = key.split('-');
    const keyMs = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
    if(keyMs < cutoff) return;
    const bucket = map[key] || {};
    Object.keys(bucket).forEach(k => { out[k] = (out[k] || 0) + bucket[k]; });
  });
  return out;
}

// GS1 (docs/30_GROOVES_AND_SHELF.md): the meteorological season `ts` falls
// in, keyed by year — the same four names/month boundaries seasonLabelFor()
// above already uses (SEASON_NAMES), just read for a single instant rather
// than a window. Winter is keyed by the year of its *December*, so Jan/Feb
// of the following calendar year still fold into the same '2026-winter' a
// December 2026 day would.
export function seasonKeyFor(ts){
  const d = ts instanceof Date ? ts : new Date(ts);
  const month = d.getMonth();
  let year = d.getFullYear();
  let name;
  if(month === 11){ name = 'winter'; }
  else if(month <= 1){ name = 'winter'; year -= 1; }
  else if(month <= 4){ name = 'spring'; }
  else if(month <= 7){ name = 'summer'; }
  else { name = 'autumn'; }
  return year + '-' + name;
}

// GS9 (docs/30_GROOVES_AND_SHELF.md point 1): "earlier seasons are
// calendar seasons" -- the Listening screen's ‹ › navigation steps back
// one meteorological season at a time from the one `now` falls in
// (seasonKeyFor()'s own four names/boundaries), independent of the
// current season's own rolling-90-day window (offset 0, which stays
// seasonLabelFor()'s own definition and never calls this). `stepsBack`
// is always a positive integer -- the caller supplies `-offset` once
// `offset` (0 = current, negative = earlier) has already ruled out 0.
// Returns {name, range, key, startMs, endMs} -- `key` matches
// seasonKeyFor()'s own format, directly indexing S.seasonSummaries;
// [startMs, endMs) is the season's exact calendar span, for summing
// whatever day buckets haven't been folded into that summary yet.
// Chronological order *within a given seasonKeyFor() year* -- Winter(Y)'s
// own December falls after Spring/Summer/Autumn(Y)'s Mar-Nov, so Winter
// has to sort last here despite being spoken of first, or consecutive
// integers wouldn't stay chronological across a year boundary.
const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'];
const SEASON_START_MONTH = {spring: 2, summer: 5, autumn: 8, winter: 11};
// a season key as one running number, so two seasons can be compared
function seasonIndex(key){
  const [year, name] = key.split('-');
  return Number(year) * 4 + SEASON_ORDER.indexOf(name);
}
export function seasonAtOffset(now, stepsBack){
  const index = seasonIndex(seasonKeyFor(now)) - stepsBack;
  const year = Math.floor(index / 4), ord = ((index % 4) + 4) % 4;
  const name = SEASON_ORDER[ord];
  // Winter's own boundary starts in December of `year` (seasonKeyFor()'s
  // own "keyed by the year of its December" convention) and runs into
  // March of `year + 1`; every other season starts and ends within `year`.
  const start = new Date(year, SEASON_START_MONTH[name], 1).getTime();
  const end = new Date(year, SEASON_START_MONTH[name] + 3, 1).getTime();
  const rangeStartMonth = SEASON_START_MONTH[name] % 12;
  const rangeEndMonth = (SEASON_START_MONTH[name] + 2) % 12;
  return {
    name: name[0].toUpperCase() + name.slice(1),
    range: MONTH_ABBR[rangeStartMonth] + ' – ' + MONTH_ABBR[rangeEndMonth],
    key: year + '-' + name, startMs: start, endMs: end,
  };
}

// GS9: the generic sibling of windowedCounts() above, for an explicit
// [startMs, endMs) span rather than "the last windowDays up to now" --
// a past calendar season's own exact boundaries (seasonAtOffset() above),
// not a rolling window. Works for either day-bucket shape (phases or
// albums), same as windowedCounts().
export function sumBucketsInRange(byDay, startMs, endMs){
  const map = byDay || {};
  const out = {};
  Object.keys(map).forEach(key => {
    const parts = key.split('-');
    const keyMs = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
    if(keyMs < startMs || keyMs >= endMs) return;
    const bucket = map[key] || {};
    Object.keys(bucket).forEach(k => { out[k] = (out[k] || 0) + (bucket[k] || 0); });
  });
  return out;
}

// GS9: merges two plain {key: count} maps (a past season's own already-
// folded S.seasonSummaries entry plus whatever of its day buckets haven't
// aged into one yet) -- pure, never mutates either input.
export function mergeCounts(a, b){
  const out = Object.assign({}, a);
  Object.keys(b || {}).forEach(k => { out[k] = (out[k] || 0) + b[k]; });
  return out;
}

// GS1: before pruneDayBuckets() below drops a day bucket, fold it into a
// running per-season summary instead of losing it outright, so a season
// stays browsable (Listening ‹ ›) for good once its own day buckets have
// aged past RHYTHM_PRUNE_KEEP_DAYS. Pure — returns a new `summaries` object,
// shaped { [seasonKey]: { phases: {...}, albums: {...} } }. `field` picks
// which of those two sub-maps this call folds into ('phases' for
// phasePlayCountsByDay, 'albums' for albumPlayCountsByDay) — the two day-
// bucketed maps are folded in separate calls (history/played.js) since each
// is keyed by a different inner shape, but both land in the one summary
// object per season.
export function foldIntoSeasons(byDay, now, keepDays, summaries, field){
  const map = byDay || {};
  const cutoff = (now instanceof Date ? now.getTime() : now) - keepDays * MS_PER_DAY;
  const out = {};
  Object.keys(summaries || {}).forEach(season => {
    const src = summaries[season] || {};
    out[season] = { phases: Object.assign({}, src.phases), albums: Object.assign({}, src.albums) };
    if(src.tracks) out[season].tracks = src.tracks; // counted by countSongInSeason() below, never folded
  });
  Object.keys(map).forEach(key => {
    const parts = key.split('-');
    const keyMs = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
    if(keyMs >= cutoff) return; // pruneDayBuckets() is about to keep this one — nothing to fold yet
    const season = seasonKeyFor(keyMs);
    const bucket = map[key] || {};
    const entry = out[season] || (out[season] = { phases: {}, albums: {} });
    const target = entry[field] || (entry[field] = {});
    Object.keys(bucket).forEach(k => { target[k] = (target[k] || 0) + (bucket[k] || 0); });
  });
  return out;
}

// SV1 (docs/78_SEASON_VIDEOS.md): one play of a song, counted straight into
// its season, `{ [seasonKey]: { tracks: { [trackIdentityKey]: count } } }`.
// Songs have no day buckets the way albums do: nothing asks which day, and
// a year of them would be too much for the account backup. Seasons more
// than a year back keep only their SEASON_SONGS_KEPT most played. Pure --
// returns a new object, sharing whatever didn't change.
export function countSongInSeason(summaries, key, now){
  const out = Object.assign({}, summaries);
  const current = seasonKeyFor(now), index = seasonIndex(current);
  const entry = out[current] || { phases: {}, albums: {} };
  const tracks = entry.tracks || {};
  out[current] = Object.assign({}, entry, { tracks: Object.assign({}, tracks, { [key]: (tracks[key] || 0) + 1 }) });
  Object.keys(out).forEach(season => {
    const songs = out[season].tracks;
    if(!songs || index - seasonIndex(season) <= 4) return;
    const keys = Object.keys(songs);
    if(keys.length <= SEASON_SONGS_KEPT) return;
    const kept = keys.sort((a, b) => songs[b] - songs[a]).slice(0, SEASON_SONGS_KEPT);
    out[season] = Object.assign({}, out[season], { tracks: Object.fromEntries(kept.map(k => [k, songs[k]])) });
  });
  return out;
}

// GS2 (docs/30_GROOVES_AND_SHELF.md): the same bounded-retention idea as
// pruneDayBuckets() above, for a map of individual timestamped records
// (history/sessions.js's S.playedThrough, `{id: {..., at}}`) rather than
// a map of calendar-day buckets -- each record's own `at` is compared
// directly against the cutoff instead of a day key. Pure, never mutates.
export function pruneRecordsByAge(records, now, keepDays){
  const map = records || {};
  const cutoff = (now instanceof Date ? now.getTime() : now) - keepDays * MS_PER_DAY;
  const out = {};
  Object.keys(map).forEach(id => {
    const rec = map[id];
    if(rec && (rec.at || 0) >= cutoff) out[id] = rec;
  });
  return out;
}

// Pure — returns a new object, never mutates `byDay`. Drops any bucket
// older than `keepDays`, so the map a device persists never grows past a
// bounded size no matter how long the library's been played.
export function pruneDayBuckets(byDay, now, keepDays){
  const map = byDay || {};
  const cutoff = (now instanceof Date ? now.getTime() : now) - keepDays * MS_PER_DAY;
  const out = {};
  Object.keys(map).forEach(key => {
    const parts = key.split('-');
    const keyMs = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
    if(keyMs >= cutoff) out[key] = map[key];
  });
  return out;
}

// One line from the largest share, phrased as something said about a
// season just passed rather than a label pinned to the person ("NIGHT
// LISTENER") — RF22's own "Lately, mostly after dark" example. docs/
// DAY_ARC.md's original three verbatim examples ("Mostly a night
// listener", "A morning listener", "Golden-hour leaning") are reworded
// the same way; the other four phases keep a plain, consistent "Lately,
// mostly <phase>" shape.
const VERDICT_LABEL = {
  night: 'Lately, mostly after dark',
  dawn: 'Lately, often up with first light',
  morning: 'Lately, mostly a morning listener',
  midday: 'Lately, mostly midday',
  afternoon: 'Lately, mostly afternoon',
  golden: 'Lately, leaning golden hour',
  twilight: 'Lately, mostly at dusk',
};
export const RHYTHM_AROUND_LABEL = 'Lately, around the clock';

export function rhythmVerdictLabel(shares){
  let best = null, bestShare = 0;
  PHASES.forEach(p => {
    const s = (shares && shares[p]) || 0;
    if(s > bestShare){ bestShare = s; best = p; }
  });
  if(!best || bestShare < RHYTHM_VERDICT_THRESHOLD) return RHYTHM_AROUND_LABEL;
  return VERDICT_LABEL[best];
}

// "Optionally, a record per phase: the most-played album in each phase"
// (DA5 point 2) — returns {phase: albumId|null}, every phase present. A
// tie keeps whichever album id sorts first alphabetically, a
// deterministic (if arbitrary) tiebreak — a {phase: count} map carries no
// "most recent" signal to break a tie by instead.
export function bestAlbumPerPhase(albumPhaseCounts){
  const perAlbum = albumPhaseCounts || {};
  const albumIds = Object.keys(perAlbum).sort();
  const out = {};
  PHASES.forEach(phase => {
    let bestAlbum = null, bestCount = 0;
    albumIds.forEach(albumId => {
      const c = (perAlbum[albumId] && perAlbum[albumId][phase]) || 0;
      if(c > bestCount){ bestCount = c; bestAlbum = albumId; }
    });
    out[phase] = bestAlbum;
  });
  return out;
}
