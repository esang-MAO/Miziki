# 70 · The Miziki record format, MZF-1

From Ken (Dec 23): "speculate on what a new format for how to catch up with how artists make records today could look like … to have Miziki bridge the gap from the 33⅓ RPM LP that arrived in 1948", then "Build all 6 … afterwards we'll expand on the new format ideas", "What would this look like in the app", "No need for side D to only hold etchings. Or for the notes/explainers in the gatefold tracklist", and yes to adding later deluxe editions and singles you own. Draft (artifact `72ce3f7d`) and app mockup (artifact `2e6557a6`) agreed first.

Spatial and Atmos mixes, and streaming very long sides, wait for the native app and aren't part of MZF-1.

## What the format is

A written set of rules that turns an album's tracks into the record Miziki presses: the main LP and its sides, an extras record for bonus material, a versions record for other versions of its songs, and a pocket for the singles you own. The same tracks always give the same record, on every device. `src/format/plan.js` is the engine; `tests/fixtures/format-corpus.json` holds about 30 album shapes and the record each must make. **A change that alters any expected record bumps `FORMAT_VERSION`** (MZF-2, and so on), and the test set's own `version` with it.

## Inputs

| Input | Where it comes from |
|---|---|
| Titles, lengths, disc numbers, album and album artist | The file's tags, as today |
| Silence at each end of a track (`headSilenceSec`, `tailSilenceSec`) | New in PR 2: measured at import beside loudness. Unknown means "not run-on" |
| Which titles are editions of which record | New in PR 6: a saved list, made when you add a deluxe to your record, backed up like `S.albumSplits` |
| The singles you own | Your own library (PR 7) |
| Standard editions and release order | MusicBrainz, through `mb-connections`, once MB is on (PR 8): album artist and album title only |

## The rules, in order

1. **Main LP and extras.** The trailing run of tracks that are bonus material (a title with Bonus, Demo, Voice Memo, Commentary, Interview, Outtake, Rehearsal, Alternate take, Live, Instrumental, A cappella or Session) or another version of an earlier song (rule 2's version words) leaves the main LP. Nothing leaves when most of what would stay carries the same words (a live album, an album of demos), or when fewer than `MIN_MAIN_TRACKS` (4) would stay (a single or EP is its B-sides and mixes). A remix in the middle of the album stays where it is.
2. **Versions.** Of the tracks that left, one whose base title (`baseSongTitle()`: any (…) or […] part, and a " - …" tail naming a version, set aside) matches a main-LP song goes to the versions record; the rest go to the extras record. Each record takes its size from the 45 table (FL1, docs/69_SHORTER_45_LIMITS.md).
3. **Sides.** A record gets the fewest LPs (an even number of sides) that keep every side under 22:00, with its songs shared over every side, as evenly as rules 4 and 5 allow. One track is one side. A side that is one track longer than 22:00 is allowed, since it can't be split. No limit on discs. A disc the tags name is always split on its own, so a tagged disc boundary is always a side boundary.
4. **Interludes stay with their song.** A track under `INTERLUDE_MAX_SEC` (90 s) or titled Intro, Interlude, Skit or Prelude never ends a side unless it ends the record: it stays with the song after it. A track titled Outro never starts a side: it stays with the song before it.
5. **Run-on songs stay together.** When one track ends and the next begins with under `RUN_ON_MAX_SILENCE_SEC` (0.25 s) of silence, a side doesn't break between them, unless every split into the fewest LPs would. The player draws no band gap there (PR 2).
6. **The singles pocket.** A single you own whose song (`singleBaseTitle()`: "Ocean Floor - Single" → "ocean floor") is on an album by the same album artist sits in that album's pocket as its own 7″ sleeve. It isn't folded into the main LP, and it stays in the crate as its own record. Without MusicBrainz, singles go in the order you added them; with it, in release order. They show their order (1st, 2nd, 3rd single), never dates. Singles you don't own are left out. When your single's song is within 2 seconds of the album's, Miziki asks once whether to keep both copies.
7. **New editions.** An album whose title matches one you have once edition words are set aside (`editionBaseTitle()`: Deluxe, Expanded, Anniversary, Remastered, Special, Collector's, Bonus Tracks, Super, Complete, Definitive, Platinum, Tour, Extended), by the same album artist (`isNewEditionOf()`), gets one question on import: add it to that record, or keep it separate. Added, the songs you already had stay the main LP, so its sides, play counts, wear, pressing and marks stay as they are; the new tracks go through rules 1 and 2. A song you already have isn't added twice: your file stays, unless the new one is a remaster (its title says so, or its length differs by more than 2 seconds), which replaces it. The record isn't sealed again and sits in New arrivals for two weeks with a "New edition" sticker.

How a split is chosen (rules 3 to 5): least total time over 22:00 first, then fewest cuts rules 4 and 5 forbid, then the most even sides (least sum of squared side lengths). Ties keep the earlier cut.

## What it gives back

`planRecord(tracks)` → `{version, main, extras, versions}`. Each record is `{sides: [{label, idx, sec}], format: {size, speed}, discs}` or `null`; `idx` values index into `tracks`. A main LP with more than one LP, or with two or more tagged discs, is a 12″ at 33⅓.

The gatefold track list shows only the songs, under their sides: no notes about interludes, run-on songs or why a side breaks where it does (Ken, Dec 23).

## Build order (one PR each)

1. **This one:** the spec, the test set and the engine, read by nothing in the app.
2. Edge silence at import, and run-on songs in side splits. Done: the heal pass (`library/thumbs.js`'s `healAnalysis()`) stores `t.details.headSilenceSec`/`tailSilenceSec` (10 ms blocks under −50 dBFS, inside the gapless trim, up to 6 s), using the same scan SN4's gap noise already ran live (`audio/loudness.js`'s `edgeSilenceOfSamples()`); a library measured before this gets one decode per track for it, with no second loudness or hook run. `shell/ceremony-timing.js`'s `splitSides()` keeps run-on songs on one side unless every other cut puts more time over 22:00. The player needed nothing: playback was already gapless, the gap noise already skips a gap under 0.25 s, and the platter draws no band lines (reverted 2026-11-05).
3. Sides and interludes: the gatefold, player and crate read the engine's sides. Done: `shell/ceremony-timing.js`'s `splitSides()`, `discGroupsFor()` and `sideLengthsFor()` call `pressTrackSides()`, rules 3 to 5 over every track (bonus tracks stay on the album's own sides until PR 4). What changed for a listener: an interlude now stays with the song after it and an outro with the song before it; a tagged disc over 44 minutes is two LPs of its own instead of two long sides; and a very long album is no longer stopped at four LPs (eight sides), so no side runs over 22:00 when it can be helped. A disc's "Disc N" number stays its tag unless a disc runs past two sides, when the LPs are numbered 1, 2, 3 in order. An untagged track among tagged discs joins the disc before it, rather than making a disc of its own. A playlist's test pressing still splits by time alone, up to eight sides, since its songs come from different records.
4. Extras record in the gatefold. Done: `shell/ceremony-timing.js`'s `albumRecordParts()` splits an album into its main LP and extras record with `planRecord()` (versions stay on the main LP until PR 5), and `splitSides()`, `discGroupsFor()`, `sideLengthsFor()` and so `albumFormatFor()` press the main LP only. The gatefold lists the extras under the main LP's sides ("EXTRAS · 7″ AT 45", rows numbered A, B or A1, A2, with its own Play) and adds a smaller pocket marked with its size beside the LPs' sleeves. `pressing/test-pressing.js` treats the extras as a record of their own (`recordTracks()`, `recordSides()`, `sameRecord()`, `recordKey()` + `:extras`), so the player takes them as a 7″ or 10″ at 45 with their own sides, and the last side of the main LP ends the album. A crate Play, a side's Play and a tap on a main-LP row queue the main LP only; a tap on an extras row queues the extras. The catalog line says "2 LP + 7″".
5. Versions record. Done: `albumRecordParts()` now returns the versions too, and `companionRecordsFor()` presses both companion records (`companionSides()`/`companionFormatFor()` for the player). The gatefold lists the versions under the extras ("VERSIONS · 10″ AT 45", rows A, B or A1, A2, with its own Play) and gives them a pocket marked with their size, full-size for a 12″. In the player they're a record of their own (`recordKey()` + `:versions`), and the catalog line names both: "2 LP + 7″ + 12″".
6. New editions.
7. Singles pocket.
8. MusicBrainz: exact standard editions, and singles in release order.
