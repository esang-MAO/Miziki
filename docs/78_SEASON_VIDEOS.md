# 78 · Share a season, and a year on two records

Ken asked (Dec 30) for a share card for the Listening screen that is a short video of the season's groove, and a year-end one drawn as a two-disc record with a season on each side. He then asked for the most played song and album on both, and whether people could add a song. After the mockup "Miziki season and year share videos" he chose "Both, with a song".

Four steps, one PR each: SV1 counts songs by season, SV2 is the season video, SV3 the year, SV4 the song.

Written Dec 30 from a clone at `0378ac6`.

BD11 (docs/38_BEFORE_THE_DOMAIN.md) took the old season share card out before launch. This brings one back in a new form, on Ken's ask.

## What holds for both videos

- **Names, never numbers.** The most played song and album are named. How often they played isn't shown (QC2, docs/24_QUIET_COUNTS.md).
- **The verdict stays home.** "Leaning golden hour" and the metals never leave the app (RF20, docs/18_SHARE.md).
- **Nothing asks to be shared.** The rows sit on the Listening screen, under the groove, and nothing else mentions them.

## SV1: songs by season

A season's most played album is already known (`albumPlayCountsByDay`, `seasonSummaries`). Songs had only an all-time count, so no season could name its song. Counting starts the day this ships: Winter 2026, which began on Dec 1, is a partial one.

**Read first:** `src/history/played.js` (`incrementTrackPlay()`), `src/sundown/rhythm.js` (`foldIntoSeasons()`), `src/sync/merge.js` (`sumSeasonSummaries()`).

**Changes:**
- `src/sundown/rhythm.js`: `countSongInSeason()` adds a play to `S.seasonSummaries[season].tracks`, keyed like `trackPlayCounts`. `PLAYED_THROUGH_KEEP_DAYS` is 460.
- `src/history/played.js` calls it wherever a play is counted, so the bar is the same 95% as every other play.
- `src/history/sessions.js`: the played-through log keeps 460 days, was 400.
- `src/sync/merge.js`, `src/sync/backup-doc.js`: `tracks` sums across devices and is checked like the maps beside it. A backup without it is still fine.
- `src/history/clear.js`, `src/history/rekey.js`: cleared, and moved to a song's new key, along with the other song counts.

**Decisions:**
1. **No day buckets for songs.** Nothing asks which day a song played, and a year of days times songs would crowd the backup, which has a 2 MB limit. A song goes straight into its season.
2. **An old season keeps its 50 most played songs.** That starts once it's more than a year back, for the same reason.
3. **The log keeps a season longer.** A year runs from December to November. At 400 days its first week would be gone by early January, before many people had shared it. At 460 the whole year stays through the next Winter.
4. **Nothing on screen changes.**

**Tests:** `rhythm.test.js` (the season a play falls in, the trim, folding leaves songs alone, a year still whole the next Feb 29), `history.test.js` (a play counts, both clears), `backup-merge.test.js` (sum across devices, bad counts turned away), `album-splits.test.js` (a song's new key).

**Preview focus (Ken):** nothing to see. Play a song to the end and check that Listening looks as it did.

**Removes:** nothing. It adds one count, which only the two videos will read.
