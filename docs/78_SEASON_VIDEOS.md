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

## SV2: the season video

**Read first:** `src/profile/season-groove.js`, `src/share/sheet.js`, `src/share/spin-video.js`, `src/share/room-kit.js`, docs/56_SHARE_ROOM.md.

**Changes:**
- `src/share/season-scene.js` (new): the video. The Listening screen's own groove (`grooveLayout()`, `pointAt()`) winds out from the middle while each record takes its turn there, and every stretch it played lights up. It closes on the whole groove, the most played song and album, and a row of every cover. `composeSeasonScene()` returns a clip: `draw(ctx, ms)` is one moment of it.
- `src/profile/season-share.js` (new): what goes in it, read from the counts the screen already uses.
- `src/profile/screens.js`: one row under "All of [season] ›". "Share Autumn ›" on a past season, "Share Winter so far ›" on the first view.
- `src/share/sheet.js`: a third card, `seasonVideo`. It opens on Video, with Picture (the closing frame) beside it, Story or Square, and Time of day under More options.
- `src/share/spin-video.js`: the recorder and the preview take any clip, so the spinning record and the season share them (`recordClip()`, `startClipPreview()`, `spinClip()`).
- `src/share/room-kit.js`: `darkRoomStops()` and `paintDark()`, the room after dark.
- `S.shareFormatByCard.seasonVideo`, saved with the other cards' choices. It isn't the old `season` key, where Square is already saved on every device.

**Decisions:**
1. **A calendar season, always.** The screen opens on the last 90 days, but songs are counted by season and a shared video keeps its name. So the first view shares the season it is now, with "so far", and its dates stop at this month.
2. **Each record once,** in the order it first came on, about two thirds of a second each. So most videos are about 15 seconds, and 10 to 30 at the ends.
3. **A record never shows before the groove reaches it.** The needle moves steadily and hurries only for that.
4. **The groove is zoomed to fill the card,** up to a point, so a quiet season is smaller but not lost.
5. **One style, the room after dark.** The groove's seven colours need a dark ground, so the room's own top colour is taken down until all seven clear 3:1. Cover and Paper aren't offered.
6. **Time of day can be left off,** as on Now Playing. The groove is then one colour.
7. **No song counted, none named.** Seasons before SV1 name the album alone.
8. **Reduce Motion** shows the closing frame in the sheet. The video itself still moves.

**Tests:** `season-share.test.js` (new: the dates, what goes in, the timing, the needle and the records, nothing touching on either shape, no numbers), `share-room.test.js` (every room and weather dark enough, the preview, file names), `share.test.js`, `prefs.test.js`, `profile.test.js`.

**Preview focus (Ken), on the iPhone:** Profile › Listening › Share Winter so far. Watch the preview, make the video, save it and play it in Photos. Try Square, Picture, and Time of day off. Then go back to Autumn and share that. Share Now Playing as a video once too, because its recorder changed.

**Removes:** nothing on screen. The recorder now has one path for both videos instead of a second one.

## SV3: the year on two records

**Read first:** `src/share/season-scene.js`, `src/styles/03-sleeve-pull.css`, `src/share/spin-video.js`.

**Changes:**
- `src/share/year-scene.js` (new): the video. The jacket slides in and the first record comes up out of it. Winter's groove is cut under the needle while its records take their turn below, the record flips to Spring, and goes back. The second does Summer and Autumn. It closes on the jacket with both records leaning out, the year's most played song and album, and every cover.
- `src/share/clip-parts.js` (new): what the two videos share, moved out of `season-scene.js`. `steadyPace()` is new there: a season of one record over and over and then a run of new ones no longer makes the needle rush.
- `src/profile/season-share.js`: `yearShareData()`.
- `src/profile/screens.js`: "Share 2027 on two records ›", under the season's own row.
- `src/share/sheet.js`: a card, `yearVideo`, with the season's choices.
- `src/share/spin-video.js`: for as long as a video is being made, the screen is asked to stay on, and leaving the app stops it and says why.

**Decisions:**
1. **A year is December to November,** the four seasons as the app has them, and takes the year it ends in.
2. **Only through the Winter after.** The row comes on December 1 and goes at the end of February, because the log keeps the whole year that long. Nothing else announces it.
3. **A season nothing was played through in gets no side.** Three seasons are two records with a blank last side, and two are one record. One season is only the season video. So the first row shows on December 1, 2027 for anyone who played something through in two seasons of that year.
4. **The app's own moves and timings:** the sleeve pull, the side flip, 33⅓ turns a minute. The cut end of the groove stays under the needle and the record turns beneath it.
5. **The fullest season fills its side,** and the others fill theirs by comparison, never less than two turns. A quiet side turns a little slower so its records can be read.
6. **Always under a minute,** which is what a story holds. About 50 seconds for a full year.
7. **Made at the size it shows.** The record and jacket are drawn once at their final size, because fine lines scaled down shimmer.

**Tests:** `season-share.test.js` (the year's months, sides and totals, when the row shows, the running order, nothing touching on either shape, every quarter second drawn for two, three and four seasons, no numbers but the year), `share-room.test.js` (the screen stays on, leaving stops it), `share.test.js`, `prefs.test.js`.

**Preview focus (Ken):** the row can't show before December 1, 2027. Until then, share a season again on the iPhone: its drawing moved files and its recorder changed. Leave the app while a video is being made, and check the note when you come back.

**Removes:** nothing on screen.

## SV4: a song in either video

**Read first:** `src/share/spin-video.js` (`recordClip()`), `src/audio/hook-preview.js`, `src/share/sheet.js`.

**Changes:**
- `src/share/clip-song.js` (new): which songs are offered, which part plays and when, and the sound for the recorder. `loadSong()` reads each song from this phone, keeps only the seconds it needs, and plays them into a stream of its own.
- `src/share/song-picker.js` (new): the Song row on the share sheet.
- `src/share/spin-video.js`: `recordClip()` takes the sound beside the picture, in AAC where the browser can.
- `src/share/year-scene.js`: `cuts`, the seconds at which each side turns up.
- `src/profile/season-share.js`: `songKeys`, a season's or a year's songs from the most played down. Names go to the sheet, counts don't.

**Decisions:**
1. **No song until one is picked,** each time the sheet opens. Nothing new is saved.
2. **Up to eight songs, only ones whose file is on this phone.** The season's most played come first, then the most played songs from its records. Autumn 2026 has no song counts, so it goes by its records. A song over 13 minutes isn't offered, because reading it takes too much memory.
3. **The part Miziki already found.** It starts a little before the hook, like the crate's preview, or from the first note where none was measured. It fades out as the video ends.
4. **A year can change songs at each side.** "Each season's own" comes first on its list, when that makes at least two songs. One fades into the next as the record flips or goes back. One song for the whole year is there too.
5. **Heard while it's made,** unless something is already playing. That music goes on and stays out of the video.
6. **The player is untouched.** The sound has its own sources, never calls `play()` or `pause()`, and never counts as a play (rule 9).
7. **A call or Siri ends the video,** since the song stops with it, and the sheet says to try again.
8. **One line about muting,** shown once a song is picked: "Some apps mute a video with a released song in it."

**Tests:** `clip-song.test.js`, `share-room.test.js` (the sound starts with the first frame and stops however it ends), `share.test.js` (when the row shows, None each time, a song that can't be read), `season-share.test.js`.

**Preview focus (Ken), on the iPhone:** make a season video with a song, play it in Photos, and check that the song is there, starts with the picture and lasts to the end. Make one with music already playing: it should go on, and only the picked song should be in the video. Make one with no song.

**Removes:** nothing on screen. One row on two of the sheet's cards.
