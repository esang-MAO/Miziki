# 44 · Test pressings

Playing a playlist from its page turns it into one record: a black test pressing with a plain white label, the playlist's name handwritten on it, split into sides by time and turned over like an album. The playlist page wears it as a white jacket with the tracklist handwritten on the back.

Written Dec 16 from a clone at `e683cd6`. Line numbers are from that commit, so re-find them before editing.

The steps run in order: TP2 to TP4 all read what TP1 adds.

---

## Decisions

From Ken (Dec 16, "Write the plan", on Claude's Dec 15 mockup of five phone screens: the player, the playlist page, the end of side A, the back of the jacket, the label close-up):

1. **When:** any start from a playlist's own page (Play, Shuffle, or tapping a song in its list) plays the playlist as one test pressing.
2. **The record:** black vinyl with a white paper label, the playlist's name handwritten (`--hand`) and a red TEST PRESSING stamp. No coloured pressings, metals, rares or zoetropes, and it never counts toward the pressings chart.
3. **Sides:** split by time in playlist order, the same time-balanced split albums use (`splitSingleDiscGroups()`). A long playlist becomes a double LP (sides C and D), the same way a long album does.
4. **Format:** always 12″ at 33⅓.
5. **The label never shows a cover.** The song's own title and artist still show under the record, as they do for an album.
6. **Stats and Sundown are unchanged.** Plays still count per song and per album, sessions and the played-through log work as today, and Sundown slows a test pressing like any record.
7. **Where it shows:** the full player, the playlist page (a white jacket; tap it to turn it over to the handwritten tracklist) and the end-of-side card.

Proposed by Claude (Dec 16); Ken confirms them by merging this plan:

8. **It follows the Sides setting.** With Sides off, the whole playlist is one side and never flips, as an album would be. With Auto-flip off, side A ends on the resting card, as an album's does.
9. **A test pressing lasts until something else is started.** Starting anything from anywhere else (the crate, an album, an artist, search, Songs) goes back to playing albums. A song added with Play next while a test pressing plays is not on the record: it plays on its own album's record, then the test pressing picks up again.
10. **Nothing new is saved.** The test pressing is runtime state only: no new saved key, no database change, nothing in the backup. After the app reloads, the restored queue plays as albums until the playlist is started from its page again.
11. **Shuffle on the playlist page presses the shuffled order,** so sides split over that order. The global shuffle switch in the player behaves as it does for albums today (no side flips while it's on).
12. **The pressing picker (Look) is hidden** while a test pressing plays, since there's nothing to pick.
13. **Desktop:** the same disc, label and jacket. The side panel (Up next, Liner notes, Credits) is unchanged and still shows the playing song's album.
14. **The dead-wax etching and the run-out noise seed** come from the playlist, so each test pressing sounds and reads as its own record rather than as whichever album the song is from.
15. **Empty playlists, and playlists with one song,** keep today's behaviour: Play is disabled for none, and a single song plays as its own album.

---

## What's there today

- The playlist page's Play, Shuffle and row taps (`src/library/view.js` around 962 and 1098–1111) call `setQueue(present, …, true)`, the same call every other start uses.
- `load()` (`src/player/transport.js` around 310–445) builds the record from the song's **album**: `albumTracks(t.tags.album)` for the side split, `albumFormatFor()` for size and speed, `applyDiscVariant()` for the pressing, `#labelArt`/`#labelTitle` for the label, the side kicker and the dead-wax etching.
- The side flip, the last-side stop and the run-out noise (`src/shell/runout.js` around 55, 240–260), the side caption (`src/player/clock.js` around 245), and the album/side boundaries (`src/player/queue.js` `isAlbumBoundary()`, `isSideBoundary()`, the resting card) all ask the album too.
- So a playlist today changes records at nearly every song: a new disc, label, format and pull each time, and sides never line up with the playlist.
- The playlist page shows a mosaic of up to four covers (`playlistMosaicArt()`, `src/library/playlist-mosaic.js`). The player's sleeve with no art is a house sleeve (`src/ui/house-sleeve.js` `buildHouseSleeve()`, called from `src/shell/start-sequence.js`).
- A paper label already exists as a look (`.label.paper-label`, `src/styles/02-stage-platter.css` 233–235).

---

## TP1: the record behind the song

**Read first:** `src/player/queue.js` `setQueue()`, `isAlbumBoundary()`, `isSideBoundary()`; `src/shell/ceremony-timing.js` `splitSides()`, `splitSingleDiscGroups()`, `sideTurn()`, `isLastSideEnd()`; `src/library/model.js` `albumTracks()`; `src/library/view.js` the playlist page's Play, Shuffle and row handlers; `src/state.js`.

**Changes:** a new `src/pressing/test-pressing.js` and one runtime field.
- `S.testPressing` (runtime only, `null` by default): `{playlistId, name, idx}`, where `idx` is the track indices in the order pressed.
- `startTestPressing(pl, order, startPos)`: sets `S.testPressing` and calls `setQueue()`. The playlist page's Play, Shuffle and row taps call it instead of `setQueue()` (decision 1). A playlist with fewer than two present songs skips it (decision 15).
- `setQueue()` clears `S.testPressing` unless the call came from `startTestPressing()` (decision 9).
- `recordTracks(t, i)`: the record a song at index `i` is on: the test pressing's `idx` when one is playing and `i` is on it, otherwise `albumTracks()` as today, or `null` for a song with no album.
- `recordSides(t, i)`: `splitSides()` over `recordTracks()`; for a test pressing it splits by time with `splitSingleDiscGroups()` (exported from `ceremony-timing.js` for this) and ignores disc-number tags (decision 3).
- `sameRecord(a, i, b, j)`: what `isAlbumBoundary()` asks, answered for either kind of record.
- `isTestPressing(i)`.

Nothing calls the last four from the player yet, so nothing on screen changes.

**Tests (Claude runs):** `tests/unit/test-pressing.test.js`: the three playlist starts set it, with the shuffled order for Shuffle; any other `setQueue()` clears it; a Play-next song off the record falls back to its album; sides split by time in playlist order across songs from different albums and disc numbers; a long playlist gives four sides; one present song doesn't start one.

**Preview focus (Ken runs):** none; nothing on screen changes.

**Removes:** nothing yet. This step only adds the model; TP2 is the one that changes the player.

**Not in this step:** anything drawn, the side flip, the playlist page's look.

## TP2: the player plays one record

**Read first:** `src/player/transport.js` `load()` and the side helpers above it (around 90–125); `src/record-art/looks.js` `applyDiscVariant()`, `discLook()`; `src/shell/runout.js` `currentSideLetter()`, `sideFlipTurnAt()`, `lastSideEndsAt()`; `src/player/clock.js` the side caption; `src/player/queue.js` `isAlbumBoundary()`, `isSideBoundary()`, `advance()`'s end-of-record sleep stop; `src/record-art/etchings.js`; `src/styles/02-stage-platter.css` the label rules; `miziki.html` `#label`.

**Changes:**
- `load()` reads `recordTracks()`/`recordSides()` instead of `albumTracks()`/`splitSides()` for the side split, side kicker, groove bands and side length. For a test pressing the format is 12″ 33⅓ (decision 4), and the spec line reads "12″ · 33⅓ · test pressing · <file format>".
- The disc: `applyDiscVariant()` gives a test pressing the plain black disc and a new `.label.test-label`: white paper, the playlist name in `--hand`, a red TEST PRESSING stamp, and "Side A" in `--hand` under the spindle. `#labelArt` is never set (decision 5). The stamp's red is a literal ink colour, not `--accent`/`--amber` (the FS2 amber rule). All text goes in by `textContent`.
- The top kicker reads "Test pressing · Side A · 2 of 7"; the clock's side caption counts over the test pressing's side.
- `runout.js`'s flip, wait and last-side checks, `queue.js`'s album and side boundaries (including the sleep timer's end-of-record stop) and the dead-wax etching use `sameRecord()`/`recordSides()`, so the record turns over at the playlist's own side break and the run-out noise is seeded from the playlist (decisions 8, 14).
- The Look button is hidden (decision 12).

**Tests (Claude runs):** `tests/unit/test-pressing-player.test.js`: `load()` on a test pressing sets 12″ 33⅓, the test label, the playlist name and side, no label art, and hides Look; consecutive songs from different albums don't count as an album boundary; the flip fires at the playlist's side break and not at an album change; the last side ends the record; a Play-next song plays as its own album and the test pressing resumes after it. Existing album tests unchanged. `amber-scope.test.js` still passes.

**Preview focus (Ken runs):** play a playlist of songs from several albums from its page: one disc through the side, the label, the kicker, the side flip at the break (Auto-flip on and off), Sundown slowing it, after dark, desktop width. Then start an album from the crate and check it plays as before.

**Removes:** the record change at every song while a playlist plays from its page: a new disc, label, pull and format per album.

**Not in this step:** the playlist page's jacket, the sleeve and end-of-side card (TP3, TP4).

## TP3: the white jacket on the playlist page

**Read first:** `src/library/view.js` the playlist page (around 1080–1115) and `playlistMosaicArt()`; `src/library/playlist-mosaic.js`; `src/ui/house-sleeve.js` `buildHouseSleeve()`; `src/gatefold/back-cover.js` `buildBackCoverData()` (the side-by-side tracklist with times); `src/styles/27-library-sleeves.css` the playlist page rules.

**Changes:**
- A new house-sleeve kind, `'test'`, in `buildHouseSleeve()`: a white jacket with the playlist name and "2 sides · 33⅓" in `--hand` and the red stamp, the shape of the mockup's jacket.
- The playlist page shows that jacket where the mosaic was. Tapping it turns it over to the back: the name, then each side's songs handwritten with their times (`recordSides()`, the same split TP2 plays), and "12″ · 33⅓ · <total>". Tapping again turns it back. Reduce Motion swaps without the turn.
- The caption under the title reads "14 songs · 52 min · plays as one record, 2 sides" (with Sides off: "one side").
- The jacket is a `<button>` with an `aria-label` that says which side is showing; the back's tracklist is real text a screen reader reads.

**Tests (Claude runs):** `tests/unit/test-pressing-jacket.test.js`: the jacket kind builds with the name by `textContent`; the back lists every present song under the right side with its time; the caption's side count matches `recordSides()`; the tap turns it over and back; Sides off shows one side.

**Preview focus (Ken runs):** a short playlist, a long one (four sides), one with a very long name, Sides off; turn the jacket over and back; VoiceOver on the jacket; desktop width.

**Removes:** the cover mosaic on the playlist page itself. The playlists grid still shows mosaics, so playlists stay easy to tell apart there.

**Not in this step:** the sleeve in the player and the end-of-side card (TP4).

## TP4: the sleeve and the end of a side

**Read first:** `src/shell/start-sequence.js` (the sleeve the record is pulled from, around 56); `src/shell/put-away.js`; `src/player/queue.js` the resting card (`paintRestingCard()`, `RESTING_COPY`, `otherSideQueuePos()`, the Flip button); `src/shell/runout.js` `runSideWait()`; `miziki.html` `#restingCard`.

**Changes:**
- Starting a test pressing pulls the record from the white jacket (TP3's `'test'` kind) instead of the first song's album sleeve, and put-away puts it back in the same jacket.
- The held sleeve and resting card at the end of a side show the white jacket. For a test pressing the card reads "Side A is over" / "Turn it over for side B" and names how many songs, how long, and the first song on the next side; Flip to Side B finds the next side through `recordSides()`.
- At the end of the last side the card reads as it does for an album, with the jacket.

**Tests (Claude runs):** `tests/unit/test-pressing-resting.test.js`: the sleeve kind for a test pressing is `'test'`; the resting copy names the next side's first song and length; Flip to Side B lands on the right queue position for a playlist whose sides mix albums; an album still rests as today. Rule 9: the pull's play gesture path is unchanged (the existing start-sequence tests pass untouched).

**Preview focus (Ken runs):** with Auto-flip off, let side A run out: the card, Flip to Side B, Back to the crate. With it on: the flip ceremony from the jacket. Start a test pressing with the player closed and open; minimise and reopen.

**Removes:** the first song's album sleeve as the thing a playlist is pulled from and rests in.

**Not in this step:** share cards and the social now-playing card (they still show the playing song's album), naming or saving a test pressing, test pressings in the crate.

---

## After

TP1–TP4 are all merged: TP1 #532, TP2 #533, TP3 #534, TP4 #535 (Dec 16, 2026), after the plan itself in #531.

Differences from the plan:
- TP1 has no `startTestPressing()`; `setQueue()` takes the pressing as an option instead, which avoids an import cycle with `queue.js`. A pressing is `{name, idx}` with no playlist id, because playlists have no id.
- TP4 moved the jacket helpers into `test-pressing.js` so player modules don't import the sleeve art. The resting card keeps the album's buttons (Play it again first, Flip second), where the mockup had Flip first and Back to the crate.

**What reached the iPhone broken:** nothing was reported in the chat by Dec 17, 2026. Each PR's description lists the iPhone check for that step; anything found there goes here, with the CLAUDE.md rule it leads to.
