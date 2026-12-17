# 45 · Pick a record for me

"Pull one for me" in the crate's Sort list lets the crate flip through on its own and stop on one record, with a paper "Pulled for you" tag on it. Nothing plays until the record is pulled up, the same pull every record already has.

Written Dec 16 from a clone at `bba40e4`. Line numbers are from that commit, so re-find them before editing.

The steps run in order: PK2 calls what PK1 adds, and PK3 tags what PK2 lands on.

---

## Decisions

From Ken (Dec 16, "Write the plan", on Claude's Dec 16 mockup of four phone screens: the open Sort list, the crate flipping on its own, the record it stops on, and an unopened record coming up the same way):

1. **Where it lives:** "Pull one for me" is the first row of the crate's Sort list, above a divider and the three orders (A–Z, Genre, Decade). The crate gets no new button.
2. **What happens:** the list closes, the crate flips through on its own and slows to a stop on one record, with the same easing as a hard flick (`momentumThenSnap()`'s ease-out).
3. **The tag:** the record it stops on wears a manila "Pulled for you" tag in Caveat, top right, in place of its usual sticker. The tag goes when the crate is flipped away from that record.
4. **How it picks:** a record not played in the last 30 days, leaning toward records that have often been played at this part of the day (dusk, night, morning), from the listener's own history on this device. Never the record that's playing, and not one it pulled in the last few tries.
5. **Nothing plays until the record is pulled up.** No sound, no preview, no queue change.
6. **No time of day is ever named on screen.** The row, the tag and anything VoiceOver reads say nothing about why this record came up.
7. **Unopened (sealed) records can come up** like any other.

Proposed by Claude (Dec 16); Ken confirms them by merging this plan:

8. **Which records count:** album records only. Loose tracks and dividers are never picked. A record never played at all counts as not played in the last 30 days.
9. **Leaning, not choosing:** among the records that count, each gets a weight of 1, plus 3 times the share of its own lifetime plays (`S.albumPhaseCounts`) that fell in the current phase. A record never played gets the plain weight of 1. The pick is random by those weights, so the same tap twice in a row can give different records.
10. **The phase is the real one** (`realDayPosition().phase`), never the Preview the day slider's, the same rule `incrementTrackPlay()` follows.
11. **When too few records count:** if fewer than 3 records were last played over 30 days ago, the 30-day rule is dropped for that tap and every album record but the playing one and the recent picks counts. A crate with fewer than 2 album records hides the row.
12. **"The last few tries" is the last 5 pulls,** held in memory only. Nothing new is saved: no new saved key, no database change, nothing in the backup. A reload starts the list fresh.
13. **Which copy of the record:** a record can sit in more than one place in the crate (a bin and A–Z, say). The crate lands on its copy in the section showing; if that section doesn't hold it, the crate first moves to the first section that does, the same sideways move a swipe makes, then flips through.
14. **Length of the flip-through:** it lasts from 0.6 s to 1.6 s, longer the further the record is, and eases out the whole way with no burst at the start. Reduce Motion skips the flip-through: the crate crossfades to the record.
15. **The tag also goes** when the Sort list changes the order, when another record is opened, and when the library is left. Opening the pulled record itself and coming back keeps the tag.
16. **On a sealed record** the tag sits top right over the film, and the film's own date tag (bottom left) hides while the tag shows, so the card still carries one paper tag. The film and its tear strip work as today.
17. **After dark it works the same.** It only runs when asked, so it pushes nothing (the "less after dark" rule is about what the app shows unasked).
18. **One in, one out:** nothing is removed. The row joins a list that already exists, so no control is added to the crate itself, and the tag takes the place of the record's own sticker rather than adding a second.

---

## What's there today

- The Sort pill (`#crateGroupToggleTab`) opens `#crateSortMenu` (`src/crate/sort-menu.js` `openCrateSortMenu()`), one `listMenu()` group of the orders with a check on the one in use. `listMenu()` (`src/ui/parts.js` 106) already draws a divider between groups.
- The crate's motion lives in `renderCrate()` (`src/crate/view.js` 480 on): `snapTo()` (1082) and `momentumThenSnap()` (1100) move `S.crate.pos`; `switchToSectionIndex()` (1165) moves between sections; `onSettled()` (1069) announces the front record.
- Stickers: `stickerFor()` (`src/crate/model.js` 668) returns at most one, by priority sealed, new, friends, hi-res, metal; `buildStickerEl()` (`src/crate/view.js` 94) draws it; `.crate-sticker-friends` (`src/styles/10-crate.css` 380–384) is already a manila Caveat tag. A sealed card draws `buildSealOverlay()` (`src/library/sealed.js` 171) and no sticker.
- History: `S.albumLastPlayed` (written by `sessionTrackComplete()`, `src/history/sessions.js` 274) and `S.albumPhaseCounts` (`{phase: count}` per album, `src/history/played.js` 57), both keyed by `albumKey()`.
- `crateAlbumJumpTarget(model, albumId)` (`src/crate/model.js` 770) finds a record's first place in the crate. `isNowPlayingAlbum(item)` (726) tells the playing record.

---

## PK1: choosing the record

**Read first:** `src/crate/model.js` (the model's `items`/`sections` shape, `crateAlbumJumpTarget()`, `isNowPlayingAlbum()`); `src/history/played.js` around 40–60; `src/sundown/solar.js` `realDayPosition()`; `src/state.js` around `S.albumPhaseCounts` and `S.crate`.

**Changes:** a new `src/crate/pick.js`, pure apart from reading `S`.
- `pickCandidates(model, {nowMs, playingAlbumId, recent})`: the album records that count (decisions 4, 8, 11), one entry per album id.
- `pickWeight(albumId, phase)`: decision 9's weight.
- `pickRecord(model, {nowMs, phase, playingAlbumId, recent, rng})`: returns an album id or `null`; `rng` is passed in so tests can fix it.
- `pickTarget(model, albumId, sectionIdx)`: the item index to land on and the section it's in (decision 13).
- `S.crate.recentPicks` (runtime only, `[]`): the last 5 picks (decision 12).

Nothing calls these yet, so nothing on screen changes.

**Tests (Claude runs):** `tests/unit/crate-pick.test.js`: a record played 10 days ago is never picked while older ones exist; a never-played record can be; the playing record and the last 5 picks never come up; with a fixed `rng`, a record played mostly at night wins more often at night than at noon over many picks; fewer than 3 old records widens the pool; under 2 album records gives `null`; loose tracks and dividers never come up; `pickTarget()` prefers the copy in the section showing and falls back to the first section that holds it.

**Preview focus (Ken runs):** none; nothing on screen changes.

**Removes:** nothing yet; this step only adds the chooser.

**Not in this step:** the Sort list row, any motion, the tag.

## PK2: the row and the flip-through

**Read first:** `src/crate/sort-menu.js`; `src/ui/parts.js` `listMenu()`; `src/crate/view.js` `renderCrate()`, `snapTo()`, `momentumThenSnap()`, `switchToSectionIndex()`, `onSettled()`, `cancelAnim()`; `src/styles/01-header.css` `.crate-sort-menu`.

**Changes:**
- `openCrateSortMenu()` builds two groups: "Pull one for me" first (decision 1), then the orders as today. The row is a plain `menuitem`, never checked. It's left out when `pickRecord()` would return `null` (decision 11). The menu widens from 160px to fit the row.
- Tapping it closes the list, calls `pickRecord()`, records the pick in `S.crate.recentPicks`, and asks the crate to flip to it through a new `riffleTo(itemIdx, sectionIdx)` that `renderCrate()` exposes the way the Sort list already reaches `renderTracks()`.
- `riffleTo()`: moves to the target's section first when needed (decision 13), then eases `S.crate.pos` to the target over 0.6–1.6 s with the same ease-out as `momentumThenSnap()`, drawing the moving pose as a flick does, and ends in `onSettled()` (decision 14). Any touch on the crate stops it where it is, as a touch stops a flick today. Reduce Motion: a crossfade to the record, no flip-through.
- Nothing plays and the queue is untouched (decision 5).

**Tests (Claude runs):** `tests/unit/crate-pick-menu.test.js`: the Sort list has the row first, then a divider, then the orders with the check on the one in use; the row is hidden under 2 album records; tapping it closes the list and calls the crate with the picked target; the pick lands in `recentPicks`; nothing calls `setQueue()` or `play()`. `tests/unit/crate-riffle.test.js` (with the crate's existing test harness): the flip-through ends with the target in front; its length stays within 0.6–1.6 s; a touch stops it; Reduce Motion lands without passing through other records; a target in another section moves to that section first. Existing sort menu tests pass unchanged.

**Preview focus (Ken runs):** pull a few times in A–Z, Genre and Decade, near and far records, with something playing and with nothing playing; touch the crate mid-flip; Reduce Motion on; VoiceOver reads the record it lands on; after dark; desktop width.

**Removes:** nothing; decision 18 says why.

**Not in this step:** the "Pulled for you" tag (PK3).

## PK3: the "Pulled for you" tag

**Read first:** `src/crate/view.js` `makeCardEl()` (752 on), `buildStickerEl()`, `announceCurrent()`, `onSettled()`; `src/crate/model.js` `stickerFor()`, `stickerAriaLabel()`; `src/library/sealed.js` `buildSealOverlay()`; `src/styles/10-crate.css` the sticker rules; `src/styles/12-sealed-records.css` `.seal-date-tag`.

**Changes:**
- `S.crate.pulledAlbum` (runtime only): set when a pull lands, cleared by decisions 3 and 15.
- `stickerFor()` returns `{kind:'pulled'}` first for the pulled record, ahead of every other kind, so the card keeps one sticker (decision 3). `buildStickerEl()` draws it as `.crate-sticker-pulled`: the manila stock and Caveat of `.crate-sticker-friends`, text "Pulled for you" by `textContent`. Never amber.
- On a sealed card the tag goes on top of the film and `.seal-date-tag` hides while it shows (decision 16).
- `stickerAriaLabel()` reads "Pulled for you", so VoiceOver says it after the record's name (decision 6).
- The front card's tag is redrawn in place when it lands or clears; the rest of the crate isn't rebuilt.

**Tests (Claude runs):** `tests/unit/crate-pick-tag.test.js`: the pulled record's sticker is `pulled` whatever it would have been; flipping away, changing the order, opening another record and leaving the library clear it; opening the pulled record and coming back keeps it; a sealed pulled record shows the tag and hides the date tag; the tag text goes in by `textContent`; `amber-scope.test.js` still passes.

**Preview focus (Ken runs):** pull a record with a New sticker, one with a metal, a sealed one and a plain one; flip away and back; change the order; open the pulled record and return; VoiceOver on the tag; after dark; desktop width.

**Removes:** nothing; the tag takes the record's own sticker slot rather than adding a second (decision 18).

**Not in this step:** pulling from anywhere but the crate (the Albums tab, search, the shelves), a pull that plays by itself, sharing a pull.

---

## After

PK1–PK3 are all merged: PK1 #538, PK2 #539, PK3 #540 (Dec 16, 2026), after the plan itself in #537.

Differences from the plan:
- With Reduce Motion on, the crate shows its flat list, so the pull crossfades onto the record there rather than flipping through.
- The flat list has no stickers, so the "Pulled for you" tag shows in the record's title line there.

**What reached the iPhone broken:** nothing was reported in the chat by Dec 17, 2026. Each PR's description lists the iPhone check for that step; anything found there goes here, with the CLAUDE.md rule it leads to.
