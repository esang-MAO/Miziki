import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PHASES, RHYTHM_MIN_PLAYS, RHYTHM_VERDICT_THRESHOLD, RHYTHM_AROUND_LABEL,
  RHYTHM_WINDOW_DAYS, RHYTHM_PRUNE_KEEP_DAYS,
  computeRhythmShares, rhythmVerdictLabel, bestAlbumPerPhase,
  dayKeyFor, windowedPhaseCounts, windowedCounts, pruneDayBuckets, seasonLabelFor,
  seasonKeyFor, foldIntoSeasons, pruneRecordsByAge, countSongInSeason, SEASON_SONGS_KEPT, PLAYED_THROUGH_KEEP_DAYS,
} from '../../src/sundown/rhythm.js';

// DA5 (docs/DAY_ARC.md) — pure functions over plain {phase: count} maps,
// no mocking needed at all (src/sundown/rhythm.js has no imports).

test('computeRhythmShares: every one of the seven phases is present, even with zero plays', () => {
  const { total, shares } = computeRhythmShares({});
  assert.equal(total, 0);
  assert.deepEqual(Object.keys(shares).sort(), PHASES.slice().sort());
  PHASES.forEach(p => assert.equal(shares[p], 0));
});

test('computeRhythmShares: shares are each count over the real total, summing to 1', () => {
  const { total, shares } = computeRhythmShares({ night: 6, morning: 3, golden: 1 });
  assert.equal(total, 10);
  assert.equal(shares.night, 0.6);
  assert.equal(shares.morning, 0.3);
  assert.equal(shares.golden, 0.1);
  assert.equal(shares.dawn, 0);
  const sum = PHASES.reduce((a, p) => a + shares[p], 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
});

test('computeRhythmShares: a null/undefined counts object is treated as empty, not thrown on', () => {
  assert.deepEqual(computeRhythmShares(undefined).shares.night, 0);
  assert.deepEqual(computeRhythmShares(null).total, 0);
});

test(`rhythmVerdictLabel: a phase at or above the ${RHYTHM_VERDICT_THRESHOLD} threshold wins its own label`, () => {
  const { shares } = computeRhythmShares({ night: 7, morning: 1, golden: 1, dawn: 1 });
  assert.equal(rhythmVerdictLabel(shares), 'Lately, mostly after dark');
});

// RF22 (docs/12_REFINE.md, "words that invite", point 3): reworded from
// "NIGHT LISTENER"-style labels to a sentence said about a season just
// passed — docs/12_REFINE.md's own "Lately, mostly after dark" example.
test('rhythmVerdictLabel: the three phases docs/DAY_ARC.md names verbatim, reworded by RF22', () => {
  assert.equal(rhythmVerdictLabel(computeRhythmShares({ morning: 10 }).shares), 'Lately, mostly a morning listener');
  assert.equal(rhythmVerdictLabel(computeRhythmShares({ golden: 10 }).shares), 'Lately, leaning golden hour');
  assert.equal(rhythmVerdictLabel(computeRhythmShares({ night: 10 }).shares), 'Lately, mostly after dark');
});

test('rhythmVerdictLabel: every other phase gets its own consistent "Lately, mostly <phase>" label', () => {
  assert.equal(rhythmVerdictLabel(computeRhythmShares({ dawn: 10 }).shares), 'Lately, often up with first light');
  assert.equal(rhythmVerdictLabel(computeRhythmShares({ midday: 10 }).shares), 'Lately, mostly midday');
  assert.equal(rhythmVerdictLabel(computeRhythmShares({ afternoon: 10 }).shares), 'Lately, mostly afternoon');
  assert.equal(rhythmVerdictLabel(computeRhythmShares({ twilight: 10 }).shares), 'Lately, mostly at dusk');
});

test('rhythmVerdictLabel: no phase above the threshold falls through to "Around the clock"', () => {
  // seven phases, spread so the largest share is 1/7 ~= 14%, well under 30%
  const counts = {}; PHASES.forEach(p => { counts[p] = 1; });
  const { shares } = computeRhythmShares(counts);
  assert.equal(rhythmVerdictLabel(shares), RHYTHM_AROUND_LABEL);
});

test('rhythmVerdictLabel: a share sitting exactly on the threshold still wins (>= not >)', () => {
  const shares = {}; PHASES.forEach(p => { shares[p] = 0; });
  shares.golden = RHYTHM_VERDICT_THRESHOLD;
  shares.night = 1 - RHYTHM_VERDICT_THRESHOLD;
  // night is still the larger share overall, so it should win regardless
  assert.equal(rhythmVerdictLabel(shares), 'Lately, mostly after dark');
  // now make golden alone the largest, exactly at the threshold
  const golden = {}; PHASES.forEach(p => { golden[p] = 0; });
  golden.golden = RHYTHM_VERDICT_THRESHOLD;
  assert.equal(rhythmVerdictLabel(golden), 'Lately, leaning golden hour');
});

test('rhythmVerdictLabel: no data at all (every share 0) reads "Around the clock", not a crash', () => {
  const shares = {}; PHASES.forEach(p => { shares[p] = 0; });
  assert.equal(rhythmVerdictLabel(shares), RHYTHM_AROUND_LABEL);
  assert.equal(rhythmVerdictLabel(null), RHYTHM_AROUND_LABEL);
});

test('bestAlbumPerPhase: picks the album with the highest count in each phase', () => {
  const out = bestAlbumPerPhase({
    alb1: { night: 5, morning: 1 },
    alb2: { night: 2, morning: 8 },
  });
  assert.equal(out.night, 'alb1');
  assert.equal(out.morning, 'alb2');
});

test('bestAlbumPerPhase: a phase with no plays for any album comes back null', () => {
  const out = bestAlbumPerPhase({ alb1: { night: 3 } });
  assert.equal(out.dawn, null);
  assert.equal(out.golden, null);
});

test('bestAlbumPerPhase: a tie keeps whichever album id sorts first alphabetically', () => {
  const out = bestAlbumPerPhase({ zzz: { night: 4 }, aaa: { night: 4 } });
  assert.equal(out.night, 'aaa');
});

test('bestAlbumPerPhase: empty/missing input never throws', () => {
  assert.deepEqual(Object.values(bestAlbumPerPhase(undefined)), PHASES.map(() => null));
  assert.deepEqual(Object.values(bestAlbumPerPhase({})), PHASES.map(() => null));
});

test('RHYTHM_MIN_PLAYS/RHYTHM_VERDICT_THRESHOLD match the doc\'s own stated values', () => {
  assert.equal(RHYTHM_MIN_PLAYS, 20);
  assert.equal(RHYTHM_VERDICT_THRESHOLD, 0.30);
});

// ================= RF22 (docs/12_REFINE.md, "words that invite", point 3) =================
// "listening rhythm as a season" — dayKeyFor/windowedPhaseCounts/pruneDayBuckets,
// the windowing primitives src/history/played.js writes through and
// src/profile/rhythm-card.js, src/share/crate-card.js and
// src/sync/backup.js all now read through before ever calling
// computeRhythmShares()/rhythmVerdictLabel().

test('dayKeyFor: a local-calendar YYYY-MM-DD string, from either a Date or epoch ms', () => {
  const d = new Date(2026, 2, 5, 23, 59); // local March 5, 2026, just before midnight
  assert.equal(dayKeyFor(d), '2026-03-05');
  assert.equal(dayKeyFor(d.getTime()), '2026-03-05');
  // zero-padded month/day
  assert.equal(dayKeyFor(new Date(2026, 0, 1)), '2026-01-01');
});

test('windowedPhaseCounts: sums only the buckets within the window, ignoring older ones', () => {
  const now = new Date(2026, 5, 15).getTime(); // June 15, 2026
  const byDay = {
    [dayKeyFor(new Date(2026, 5, 15))]: { night: 3 },       // today -- in
    [dayKeyFor(new Date(2026, 5, 1))]: { night: 2, dawn: 1 }, // 14 days ago -- in
    [dayKeyFor(new Date(2026, 2, 1))]: { night: 100 },      // ~106 days ago -- out
  };
  const out = windowedPhaseCounts(byDay, now, RHYTHM_WINDOW_DAYS);
  assert.deepEqual(out, { night: 5, dawn: 1 });
});

test('windowedPhaseCounts: empty/missing input never throws, reads as every phase absent', () => {
  assert.deepEqual(windowedPhaseCounts(undefined, Date.now(), RHYTHM_WINDOW_DAYS), {});
  assert.deepEqual(windowedPhaseCounts({}, Date.now(), RHYTHM_WINDOW_DAYS), {});
  assert.equal(computeRhythmShares(windowedPhaseCounts(null, Date.now(), RHYTHM_WINDOW_DAYS)).total, 0);
});

test('windowedPhaseCounts: feeds straight into computeRhythmShares/rhythmVerdictLabel like any other counts map', () => {
  const now = Date.now();
  const byDay = { [dayKeyFor(now)]: { golden: 10 } };
  const { shares } = computeRhythmShares(windowedPhaseCounts(byDay, now, RHYTHM_WINDOW_DAYS));
  assert.equal(rhythmVerdictLabel(shares), 'Lately, leaning golden hour');
});

test('pruneDayBuckets: drops buckets older than keepDays, keeps the rest, never mutates the input', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = new Date(2026, 5, 15).getTime();
  const oldKey = dayKeyFor(now - (RHYTHM_PRUNE_KEEP_DAYS + 10) * DAY_MS); // well past the keep window
  const recentKey = dayKeyFor(new Date(2026, 5, 1)); // 14 days ago
  const byDay = { [oldKey]: { night: 1 }, [recentKey]: { night: 2 } };
  const frozen = JSON.parse(JSON.stringify(byDay));
  const out = pruneDayBuckets(byDay, now, RHYTHM_PRUNE_KEEP_DAYS);
  assert.deepEqual(out, { [recentKey]: { night: 2 } });
  assert.deepEqual(byDay, frozen, 'the input object is never mutated');
});

test('pruneDayBuckets: empty/missing input never throws', () => {
  assert.deepEqual(pruneDayBuckets(undefined, Date.now(), RHYTHM_PRUNE_KEEP_DAYS), {});
  assert.deepEqual(pruneDayBuckets({}, Date.now(), RHYTHM_PRUNE_KEEP_DAYS), {});
});

test('RHYTHM_WINDOW_DAYS/RHYTHM_PRUNE_KEEP_DAYS: the prune window is comfortably wider than the read window', () => {
  assert.equal(RHYTHM_WINDOW_DAYS, 90);
  assert.ok(RHYTHM_PRUNE_KEEP_DAYS > RHYTHM_WINDOW_DAYS);
});

// QC2 (docs/24_QUIET_COUNTS.md) — windowedCounts(), windowedPhaseCounts()'s
// generic sibling for S.albumPlayCountsByDay (arbitrary keys, not the
// fixed PHASES set), underlying the Season share card's "most played this
// season" row (history/achievements.js's topAlbumsFromCounts()).
test('windowedCounts: sums only the buckets within the window, over whatever keys a bucket actually holds', () => {
  const now = new Date(2026, 5, 15).getTime(); // June 15, 2026
  const byDay = {
    [dayKeyFor(new Date(2026, 5, 15))]: { alpha: 3 },          // today -- in
    [dayKeyFor(new Date(2026, 5, 1))]: { alpha: 2, bravo: 1 }, // 14 days ago -- in, exactly at the window edge
    [dayKeyFor(new Date(2026, 2, 1))]: { alpha: 100 },         // ~106 days ago -- out
  };
  assert.deepEqual(windowedCounts(byDay, now, RHYTHM_WINDOW_DAYS), { alpha: 5, bravo: 1 });
});

test('windowedCounts: the day exactly windowDays ago is still inside the window; one day earlier is not', () => {
  const now = new Date(2026, 5, 15).getTime();
  const DAY_MS = 24 * 60 * 60 * 1000;
  const edgeDay = new Date(now - RHYTHM_WINDOW_DAYS * DAY_MS);
  const justOutside = new Date(now - (RHYTHM_WINDOW_DAYS + 1) * DAY_MS);
  const byDay = { [dayKeyFor(edgeDay)]: { alpha: 9 }, [dayKeyFor(justOutside)]: { alpha: 100 } };
  assert.deepEqual(windowedCounts(byDay, now, RHYTHM_WINDOW_DAYS), { alpha: 9 });
});

test('windowedCounts: empty/missing input never throws', () => {
  assert.deepEqual(windowedCounts(undefined, Date.now(), RHYTHM_WINDOW_DAYS), {});
  assert.deepEqual(windowedCounts({}, Date.now(), RHYTHM_WINDOW_DAYS), {});
  assert.deepEqual(windowedCounts(null, Date.now(), RHYTHM_WINDOW_DAYS), {});
});

// FS8 (docs/25_FROM_SCRATCH.md point 4) — seasonLabelFor(), the Season
// share card's own headline: the meteorological season the window's end
// falls in, plus the month range the window spans.
test('seasonLabelFor: names the meteorological season the window ends in', () => {
  assert.equal(seasonLabelFor(new Date(2026, 9, 31), 90).name, 'Autumn'); // Oct 31
  assert.equal(seasonLabelFor(new Date(2026, 0, 15), 90).name, 'Winter'); // Jan 15
  assert.equal(seasonLabelFor(new Date(2026, 3, 1), 90).name, 'Spring'); // Apr 1
  assert.equal(seasonLabelFor(new Date(2026, 6, 4), 90).name, 'Summer'); // Jul 4
  assert.equal(seasonLabelFor(new Date(2026, 11, 25), 90).name, 'Winter'); // Dec 25
});

test('seasonLabelFor: the range spans the window\'s start month to its end month', () => {
  // a 90-day window ending Oct 31, 2026 starts Aug 2, 2026
  assert.equal(seasonLabelFor(new Date(2026, 9, 31), 90).range, 'Aug – Oct');
});

test('seasonLabelFor: a window that never leaves the current month gives one month, not a range', () => {
  assert.equal(seasonLabelFor(new Date(2026, 9, 2), 1).range, 'Oct');
});

// ================= GS1 (docs/30_GROOVES_AND_SHELF.md) =================
// "keep a year of listening" — seasonKeyFor()/foldIntoSeasons(), the
// season roll-up written just before pruneDayBuckets() would otherwise
// drop a day bucket for good.

test('seasonKeyFor: names the same meteorological season as seasonLabelFor, keyed by year', () => {
  assert.equal(seasonKeyFor(new Date(2026, 9, 31)), '2026-autumn'); // Oct 31
  assert.equal(seasonKeyFor(new Date(2026, 3, 1)), '2026-spring'); // Apr 1
  assert.equal(seasonKeyFor(new Date(2026, 6, 4)), '2026-summer'); // Jul 4
});

test('seasonKeyFor: winter is keyed by the year of its December, not the calendar year', () => {
  assert.equal(seasonKeyFor(new Date(2026, 11, 25)), '2026-winter'); // Dec 25, 2026
  assert.equal(seasonKeyFor(new Date(2027, 0, 15)), '2026-winter');  // Jan 15, 2027 -- same winter
  assert.equal(seasonKeyFor(new Date(2027, 1, 20)), '2026-winter');  // Feb 20, 2027 -- same winter
  assert.equal(seasonKeyFor(new Date(2027, 2, 1)), '2027-spring');   // Mar 1, 2027 -- the next season
});

test('seasonKeyFor: accepts either a Date or epoch ms', () => {
  const d = new Date(2026, 5, 1);
  assert.equal(seasonKeyFor(d), seasonKeyFor(d.getTime()));
});

test('foldIntoSeasons: folds a bucket older than keepDays into its season, leaves a recent bucket alone', () => {
  const now = new Date(2026, 5, 15).getTime(); // June 15, 2026 (summer)
  const DAY_MS = 24 * 60 * 60 * 1000;
  const oldKey = dayKeyFor(now - (RHYTHM_PRUNE_KEEP_DAYS + 10) * DAY_MS); // well before keepDays
  const recentKey = dayKeyFor(new Date(2026, 5, 1)); // 14 days ago -- kept, not folded
  const byDay = { [oldKey]: { night: 3, morning: 1 }, [recentKey]: { night: 5 } };
  const out = foldIntoSeasons(byDay, now, RHYTHM_PRUNE_KEEP_DAYS, {}, 'phases');
  const season = seasonKeyFor(oldKey);
  assert.deepEqual(out[season].phases, { night: 3, morning: 1 });
  assert.deepEqual(out[season].albums, {});
});

test('foldIntoSeasons: accumulates onto an existing summary rather than replacing it', () => {
  const now = new Date(2026, 5, 15).getTime();
  const DAY_MS = 24 * 60 * 60 * 1000;
  const oldKey = dayKeyFor(now - (RHYTHM_PRUNE_KEEP_DAYS + 10) * DAY_MS);
  const season = seasonKeyFor(oldKey);
  const existing = { [season]: { phases: { night: 10 }, albums: { alb1: 2 } } };
  const byDay = { [oldKey]: { night: 1, dawn: 2 } };
  const out = foldIntoSeasons(byDay, now, RHYTHM_PRUNE_KEEP_DAYS, existing, 'phases');
  assert.deepEqual(out[season].phases, { night: 11, dawn: 2 });
  // the 'albums' sub-map, untouched by this 'phases' call, survives unchanged
  assert.deepEqual(out[season].albums, { alb1: 2 });
  // the input summary object is never mutated
  assert.deepEqual(existing[season].phases, { night: 10 });
});

test('foldIntoSeasons: a bucket within the keep window is left for pruneDayBuckets to keep, not folded yet', () => {
  const now = new Date(2026, 5, 15).getTime();
  const recentKey = dayKeyFor(new Date(2026, 5, 1)); // 14 days ago
  const out = foldIntoSeasons({ [recentKey]: { night: 5 } }, now, RHYTHM_PRUNE_KEEP_DAYS, {}, 'phases');
  assert.deepEqual(out, {});
});

test('foldIntoSeasons: fold-then-prune keeps the day bucket\'s total intact, just relocated', () => {
  const now = new Date(2026, 5, 15).getTime();
  const DAY_MS = 24 * 60 * 60 * 1000;
  const oldKey = dayKeyFor(now - (RHYTHM_PRUNE_KEEP_DAYS + 10) * DAY_MS);
  const recentKey = dayKeyFor(new Date(2026, 5, 1));
  const byDay = { [oldKey]: { night: 4, morning: 2 }, [recentKey]: { night: 1 } };
  const totalBefore = Object.values(byDay).reduce((sum, bucket) =>
    sum + Object.values(bucket).reduce((s, n) => s + n, 0), 0);

  const folded = foldIntoSeasons(byDay, now, RHYTHM_PRUNE_KEEP_DAYS, {}, 'phases');
  const pruned = pruneDayBuckets(byDay, now, RHYTHM_PRUNE_KEEP_DAYS);

  const seasonTotal = Object.values(folded).reduce((sum, entry) =>
    sum + Object.values(entry.phases || {}).reduce((s, n) => s + n, 0), 0);
  const prunedTotal = Object.values(pruned).reduce((sum, bucket) =>
    sum + Object.values(bucket).reduce((s, n) => s + n, 0), 0);

  assert.equal(seasonTotal + prunedTotal, totalBefore);
  assert.deepEqual(pruned, { [recentKey]: { night: 1 } });
});

test('foldIntoSeasons: 400-day prune keeps a season\'s day buckets around for roughly a year', () => {
  assert.equal(RHYTHM_PRUNE_KEEP_DAYS, 400);
});

test('foldIntoSeasons: empty/missing input never throws', () => {
  assert.deepEqual(foldIntoSeasons(undefined, Date.now(), RHYTHM_PRUNE_KEEP_DAYS, undefined, 'phases'), {});
  assert.deepEqual(foldIntoSeasons({}, Date.now(), RHYTHM_PRUNE_KEEP_DAYS, {}, 'albums'), {});
});

// SV1 (docs/78_SEASON_VIDEOS.md): the songs of each season
test('countSongInSeason: counts a play into the season it falls in, and never mutates the input', () => {
  const dec = new Date(2026, 11, 30).getTime(), feb = new Date(2027, 1, 2).getTime(), mar = new Date(2027, 2, 1).getTime();
  const before = { '2026-winter': { phases: { night: 2 }, albums: { alb1: 2 } } };
  let s = countSongInSeason(before, 'a|b|c', dec);
  s = countSongInSeason(s, 'a|b|c', feb);
  s = countSongInSeason(s, 'a|b|d', mar);
  assert.deepEqual(s, {
    '2026-winter': { phases: { night: 2 }, albums: { alb1: 2 }, tracks: { 'a|b|c': 2 } },
    '2027-spring': { phases: {}, albums: {}, tracks: { 'a|b|d': 1 } },
  });
  assert.deepEqual(before, { '2026-winter': { phases: { night: 2 }, albums: { alb1: 2 } } });
});

test('countSongInSeason: starts from nothing', () => {
  assert.deepEqual(countSongInSeason(undefined, 'k', new Date(2027, 6, 1)), { '2027-summer': { phases: {}, albums: {}, tracks: { k: 1 } } });
});

test('countSongInSeason: a season more than a year back keeps only its most played songs, newer ones keep them all', () => {
  const songs = Object.fromEntries(Array.from({ length: SEASON_SONGS_KEPT + 30 }, (_, i) => ['s' + i, i + 1]));
  const old = { phases: {}, albums: { alb1: 9 }, tracks: songs };
  const out = countSongInSeason({ '2026-winter': old, '2027-spring': old }, 'new', new Date(2028, 3, 1)); // spring 2028
  assert.equal(Object.keys(out['2026-winter'].tracks).length, SEASON_SONGS_KEPT);
  assert.equal(Math.min(...Object.values(out['2026-winter'].tracks)), 31);
  assert.deepEqual(out['2026-winter'].albums, { alb1: 9 });
  assert.equal(Object.keys(out['2027-spring'].tracks).length, SEASON_SONGS_KEPT + 30);
  assert.equal(Object.keys(songs).length, SEASON_SONGS_KEPT + 30);
});

test('foldIntoSeasons: folding old days leaves a season\'s songs as they are', () => {
  const now = new Date(2028, 3, 1).getTime();
  const existing = { '2026-winter': { phases: {}, albums: {}, tracks: { k: 4 } } };
  const out = foldIntoSeasons({ '2026-12-20': { alb1: 3 } }, now, RHYTHM_PRUNE_KEEP_DAYS, existing, 'albums');
  assert.deepEqual(out['2026-winter'], { phases: {}, albums: { alb1: 3 }, tracks: { k: 4 } });
});

test('PLAYED_THROUGH_KEEP_DAYS: a year from December to November is still whole at the end of the next winter', () => {
  const first = new Date(2026, 11, 1).getTime(), end = new Date(2028, 1, 29, 23, 59).getTime();
  assert.deepEqual(Object.keys(pruneRecordsByAge({ a: { at: first } }, end, PLAYED_THROUGH_KEEP_DAYS)), ['a']);
});

// GS2 (docs/30_GROOVES_AND_SHELF.md): pruneRecordsByAge() is pruneDayBuckets's
// twin for a flat, id-keyed map (S.playedThrough) where each record carries
// its own `at` timestamp rather than a calendar-day key.
test('pruneRecordsByAge: drops records older than keepDays, keeps the rest, never mutates the input', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = new Date(2026, 5, 15).getTime();
  const oldAt = now - (RHYTHM_PRUNE_KEEP_DAYS + 10) * DAY_MS;
  const recentAt = now - 14 * DAY_MS;
  const records = {
    old1: { id: 'old1', at: oldAt },
    recent1: { id: 'recent1', at: recentAt },
  };
  const out = pruneRecordsByAge(records, now, RHYTHM_PRUNE_KEEP_DAYS);
  assert.deepEqual(out, { recent1: { id: 'recent1', at: recentAt } });
  assert.ok('old1' in records, 'input left untouched');
});

test('pruneRecordsByAge: a record exactly at the cutoff is kept', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = new Date(2026, 5, 15).getTime();
  const edgeAt = now - RHYTHM_PRUNE_KEEP_DAYS * DAY_MS;
  const out = pruneRecordsByAge({ edge: { id: 'edge', at: edgeAt } }, now, RHYTHM_PRUNE_KEEP_DAYS);
  assert.deepEqual(out, { edge: { id: 'edge', at: edgeAt } });
});

test('pruneRecordsByAge: empty/missing input never throws', () => {
  assert.deepEqual(pruneRecordsByAge(undefined, Date.now(), RHYTHM_PRUNE_KEEP_DAYS), {});
  assert.deepEqual(pruneRecordsByAge({}, Date.now(), RHYTHM_PRUNE_KEEP_DAYS), {});
});
