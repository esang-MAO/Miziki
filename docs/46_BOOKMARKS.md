# 46 · Bookmarks in long tracks

On a long track, such as a DJ mix or a live set, "Mark this spot" in the player's ⋯ menu saves where you are. Each mark shows as a small numbered paper tag above the progress bar and a pencil dot on the record's groove. You tap a tag to jump back, and the "Marks" list shows every mark on the track to jump to or remove.

Written Dec 16 from a clone at `0d3707b`. Line numbers are from that commit, so re-find them before editing.

The steps run in order: BM2 and BM3 use the store BM1 adds, and BM4 backs up what BM1 saves.

---

## Decisions

From Ken (Dec 16, "Write the plan", on Claude's Dec 16 mockup of four phone screens: the ⋯ menu with "Mark this spot", the player just after marking, the numbered tags above the bar, and the Marks list):

1. **Where marking lives:** "Mark this spot" is the first row of the player's ⋯ menu, with the current position in small figures on the right. Once a track has marks, a "Marks" row under it shows how many. The player gets no new button.
2. **What a mark looks like:** a small manila tag with the mark's number in Caveat, standing on a thin cream line above the progress bar at the mark's place, and a small paper dot on the record's groove. Nothing about a mark is amber.
3. **Marking says so:** the caption under the bar (where "Side A · 1 of 2" sits) reads "Marked at 23:41" for a moment, then goes back.
4. **Jumping back:** tapping a tag moves playback to that mark, and the caption reads "Mark 2 · 23:41" for a moment.
5. **The Marks list:** a sheet titled "Marks", with the track's name, one row per mark (its number and time), a tap on a row to jump there, × on a row to remove it, and "Mark this spot" at the bottom.

Proposed by Claude (Dec 16); Ken confirms them by merging this plan:

6. **Only long tracks:** both menu rows, the tags and the dots appear only on tracks 10 minutes or longer. Every other track's player is exactly as it is today.
7. **Numbers follow time:** mark 1 is the earliest in the track. Adding or removing a mark renumbers the rest. Marks have no names in this first version.
8. **A mark is a position in the track, never a time of day.** "23:41" is 23 minutes 41 seconds in. Nothing about marks names a time of day, so CLAUDE.md's rule holds.
9. **Marking the same spot twice:** a new mark within 2 seconds of an existing one isn't added; the caption still confirms the existing one. A track holds at most 20 marks; at 20, "Mark this spot" is hidden in the menu and the list says "20 marks is the most one track can hold."
10. **Jumping keeps play or pause as it was.** A jump while paused moves the needle and stays paused. It goes through the same `seek()` the bar uses, with the same haptic tick a needle drop gives.
11. **The dots on the groove** sit on a layer that doesn't spin (a sibling of `.disc`, like `#needleRing`), on the same line from the centre as the needle ring's own dot, at the radius the needle will be at that mark. So the needle visibly passes over each mark as the track plays. (The mockup spread the dots around the record; this puts them where they mean something.)
12. **Tags that sit close together** can overlap; the later one draws on top. Each stays a 44px tap target, and the Marks list always reaches every mark.
13. **The bar doesn't move.** The tag strip floats in the space above the bar rather than adding height, so the player's layout is the same with or without marks.
14. **Removing needs no confirm.** One tap removes, and marking again is one tap.
15. **Where marks are saved:** a new `trackMarks` key in the `meta` store, keyed by the track's identity (`trackIdentityKey()`, artist, album and title), so a re-added file gets its marks back. Deleting a track deletes its marks; "Forget library" keeps them, like track edits and lyrics.
16. **Marks follow the account** (BM4): backed up with last write wins per track, the same shape as `albumKeptFor`, with a `null` tombstone when a track's last mark is removed. "Download my data" includes them.
17. **What doesn't change:** the lock screen, the desktop player bar (`#barScrub`), the queue, and drop the needle's snap to track starts.
18. **After dark it works the same.** Marks only appear when you make them, so they push nothing.
19. **One in, one out:** nothing is removed. The rows, tags and dots show only on tracks 10 minutes or longer and only once you use them, so no other track's player gains anything. Each step's Removes line says this again for its own part.

---

## What's there today

- The ⋯ menu is `#playerOverflowMenu` (`miziki.html` 1149), three groups drawn as `.p-list-menu-item` rows. Its rows are wired in `src/wiring/transport.js` (Sleep timer and EQ at 88–105) through `closeLayerThen('player-overflow-menu', …)`. Rows that need a loaded track are shown by `load()` (`src/player/transport.js` 489) and hidden by `src/library/delete.js` (165, 243) and `src/shell/runout.js` (116).
- The progress bar is `#scrub` (`miziki.html` 1183); `change` calls `seek()` (`src/wiring/transport.js` 53). `seek(sec)` is `src/player/transport.js` 732.
- The caption `#timeCaption` is written every tick by `renderSideMap()` (`src/player/clock.js` 229); the same function places `#needleRing` with `needleRadiusPct()` (`src/record-art/grooves.js` 97).
- `#needleRing` (`miziki.html` 979) and `#needleDropTag` are siblings of `.disc`, so they never spin. `.needle-ring` is `src/styles/02-stage-platter.css` 120.
- Sheets: `openSleepSheet()` (`src/player/sleep-timer.js` 139) builds its header with `sheetHeader()` (`src/ui/parts.js` 30) into `#sleepOverlay` (`miziki.html` 1501) and opens it with `openLayer()`.
- Saving: `saveMeta()`/`restoreMeta()` (`src/storage/meta.js`); a track's lyrics are deleted with it at `src/library/delete.js` 111.
- Backup: `albumKeptFor` is the model, in `src/sync/backup.js` 202 and 780, `src/sync/backup-doc.js` 370 and 666, and `src/sync/merge.js` 483. CLAUDE.md's backup table needs a row for every new saved key.

---

## BM1: the marks store

**Read first:** `src/storage/meta.js` `saveMeta()`, `restoreMeta()`; `src/state.js` around `S.albumKeptFor`; `src/record-art/tiers.js` `trackIdentityKey()`; `src/library/delete.js` around 100–120 and the Forget library path.

**Changes:** a new `src/player/marks.js`, pure apart from reading and writing `S`.
- `S.trackMarks` (`{identityKey: {at: [seconds…], updatedAt}}`, default `{}`), saved under `trackMarks` in `meta` by `saveMeta()` and read back by `restoreMeta()`.
- `isLongTrack(t)`: duration of 600 seconds or more (decision 6).
- `marksFor(t)`: the track's marks, sorted, as `[{n, at}]` (decision 7).
- `addMark(t, sec)`: adds a mark unless one is within 2 seconds or the track already has 20 (decision 9); returns `{added, mark}` so the caller can confirm either way. Whole seconds only.
- `removeMark(t, n)`: removes mark `n`; removing the last one leaves a `null` entry with `updatedAt`, ready for BM4's tombstone (decision 16).
- The module only changes `S`; whoever changes marks calls `queueSave()`. (Changed in BM1: importing `storage/meta.js` here pulled the module into the app's large import cycle. `touchBackupKey()` moves to BM4, so no unknown key reaches the uploaded doc early.)
- Deleting a track drops its entry; "Forget library" leaves `S.trackMarks` alone (decision 15).
- CLAUDE.md: a row in the backup table, marked device-only until BM4.

Nothing calls these from the player yet, so nothing on screen changes.

**Tests (Claude runs):** `tests/unit/track-marks.test.js`: a 9:59 track isn't long and a 10:00 one is; marks come back sorted and numbered from 1; a mark within 2 seconds isn't added but returns the existing one; the 21st mark isn't added; removing renumbers; removing the last leaves a `null` entry; the same file re-added (same identity key) finds its marks; a save and restore round-trips; deleting a track drops its marks and Forget library keeps them.

**Preview focus (Ken runs):** none; nothing on screen changes.

**Removes:** nothing yet; this step only adds the store.

**Not in this step:** anything on screen, the backup.

## BM2: marking and the tags above the bar

**Read first:** `miziki.html` 1140–1195; `src/wiring/transport.js` 40–110; `src/player/transport.js` `load()` around 489 and `seek()`; `src/player/clock.js` `renderSideMap()`, `drawTime()`; `src/library/delete.js` 160–170 and 240–246; `src/shell/runout.js` 116; `src/ui/haptic.js`; `src/styles/01-header.css` `.overflow-menu`; the player's layout CSS around `.scrub` and `.times`; `src/styles/10-crate.css` `.crate-sticker-pulled` (the tag stock to match).

**Changes:**
- Two new first rows in `#playerOverflowMenu`, in their own group above Queue: `#markSpotBtn` "Mark this spot" with the position on the right in `.p-list-menu-item`'s small figures, and `#marksBtn` "Marks" with the count (decision 1). Shown only for a long track (decision 6), `#marksBtn` only once it has marks, `#markSpotBtn` hidden at 20 (decision 9). Hidden wherever the other track rows are hidden.
- `#markSpotBtn` closes the menu and calls `addMark()` at `S.pos`, then shows "Marked at 23:41" in the caption (decision 3).
- A `#markFlags` strip above `#scrub`, absolutely placed so the layout doesn't move (decision 13). One `<button>` per mark at its place along the bar: a manila Caveat number tag on a thin cream line, `aria-label` "Jump to mark 2, 23:41", 44px wide (decision 12). Redrawn only when the track or its marks change, never every tick. Text by `textContent`.
- A tag's tap calls `seek()` with `hapticTick()` and shows "Mark 2 · 23:41" (decisions 4 and 10).
- The caption message: `renderSideMap()` shows a held message, when one is set, for 3 seconds in place of the side caption, then goes back. A plain text swap, no motion.
- `#marksBtn` opens nothing yet beyond closing the menu; BM3 gives it the list.

**Tests (Claude runs):** `tests/unit/marks-player.test.js`: the rows are hidden on a short track and shown on a long one; "Marks" appears only with marks and shows the count; "Mark this spot" hides at 20; marking writes the caption message and it clears after 3 seconds; one tag per mark at the right place and in time order; a tag tap seeks to the mark and keeps play or pause as it was; tag labels read "Jump to mark N, M:SS"; text goes in by `textContent`; `amber-scope.test.js` still passes; the strip isn't redrawn by a plain tick.

**Preview focus (Ken runs):** a mix over 10 minutes and an ordinary song; mark a few spots, playing and paused; tap tags near the start, middle and end; two marks close together; VoiceOver on the menu rows and the tags; small phone and desktop width; after dark.

**Removes:** nothing; decision 19 says why.

**Not in this step:** the Marks list, the dots on the record, the backup.

## BM3: the Marks list and the dots on the record

**Read first:** `src/player/sleep-timer.js` `openSleepSheet()`/`closeSleepSheet()`; `src/ui/parts.js` `sheetHeader()`; `miziki.html` 1501 (`#sleepOverlay`) and 960–985; `src/shell/nav-stack.js` `openLayer()`, `closeLayerThen()`; `src/record-art/grooves.js` `needleRadiusPct()`; `src/styles/02-stage-platter.css` 115–130.

**Changes:**
- A `#marksOverlay` sheet in `miziki.html` beside `#sleepOverlay`, opened by `#marksBtn` through `closeLayerThen('player-overflow-menu', openMarksSheet)` as a `'marks'` layer (decision 5). Header "Marks" from `sheetHeader()`, the track's title under it. One row per mark: a `<button>` with the number tag and time that jumps and closes the sheet, and a × `<button>` labelled "Remove mark N" (decision 14). "Mark this spot · 23:41" at the bottom. At 20 marks that button is replaced by decision 9's line; with none left the list reads "No marks on this track yet."
- A `#markDots` layer, a sibling of `.disc` like `#needleRing`, `aria-hidden`: one small paper dot per mark on the needle dot's line, at `needleRadiusPct()` for that mark's place (decision 11). Redrawn when the track, its side bands or its marks change.
- Removing a mark redraws the list, the tags, the dots and the menu count.

**Tests (Claude runs):** `tests/unit/marks-sheet.test.js`: the sheet lists marks in order with numbers and times; a row tap seeks and closes; × removes and renumbers everywhere; the bottom button adds a mark; the 20 limit and the empty line; labels for VoiceOver; text by `textContent`. `tests/unit/marks-dots.test.js`: one dot per mark; a later mark sits nearer the centre; the layer doesn't spin (not inside `.disc`); dots clear on a short track.

**Preview focus (Ken runs):** open the list from the menu, jump from it, remove marks until none are left; watch the needle ring pass a dot; a record with sides and one without; VoiceOver in the sheet; Reduce Motion; after dark; desktop width.

**Removes:** nothing; decision 19 says why.

**Not in this step:** names on marks, sharing marks, the backup.

## BM4: marks in the account backup

**Read first:** `src/sync/backup.js` around 202 and 760–790; `src/sync/backup-doc.js` 360–375 and 660–670; `src/sync/merge.js` `mergeKeyedLastWriteWins()` and 483; `src/profile/privacy.js` (Download my data); CLAUDE.md's backup and server-side tables.

**Changes:**
- `S.backupUpdatedAt` gains `trackMarks:{}`, and every change to a track's marks calls `touchBackupKey('trackMarks', key)`.
- `trackMarks` joins the backup the way `albumKeptFor` does: in the uploaded doc, in `itemWriteFields`, merged by `mergeKeyedLastWriteWins()` per identity key, with a `null` entry as the tombstone (decision 16), and written back to `S.trackMarks` and `meta` after a merge.
- "Download my data" includes `trackMarks`.
- CLAUDE.md: the BM1 row moves to "backed up, last write wins per key", and the server-side table's `library_backup.doc` line names marks.

**Tests (Claude runs):** `tests/unit/backup-track-marks.test.js`: marks upload; two devices' edits to different tracks both survive; the later edit to the same track wins; a removal (tombstone) beats an older add; a merge redraws nothing it doesn't need to; the export includes marks. Existing backup and merge tests pass unchanged.

**Preview focus (Ken runs):** signed in on two devices, mark a spot on one and see it on the other after it syncs; remove it and see it go; signed out, marks still save on the device.

**Removes:** nothing; this step changes where marks are kept, not what's on screen.

**Not in this step:** marks on the lock screen, marks in shared or social features, a mark that plays from the crate.

---

## After

BM1–BM4 are all merged: BM1 #542, BM2 #543, BM3 #544, BM4 #545 (Dec 16, 2026), after the plan itself in #541.

Differences from the plan:
- BM1's `marks.js` works on the state only and leaves saving to its callers, because importing `storage/meta.js` there pulled it into the app's large import cycle. Marking the backup as changed (`touchBackupKey`) moved from BM1 to BM4, as the plan's BM1 section notes.
- BM4 stamps marks made before backup existed with their own `updatedAt`, so they merge like any other edit.

**What reached the iPhone broken:** nothing was reported in the chat by Dec 17, 2026. Each PR's description lists the iPhone check for that step; anything found there goes here, with the CLAUDE.md rule it leads to.
