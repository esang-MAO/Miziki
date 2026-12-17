# 47 · Getting around an open record

Once a record is open in the gatefold, the tab bar and the mini-player still show on screen but don't respond, and the only ways out are a small fixed "‹ Crate" label, a drag on the strip under the cover, Escape and the browser's back. This plan makes the tabs and the mini-player work over an open record, gives the back button the name of where you came from, lets you pull the record down to close it, steps to the next or previous record without closing, and adds a Play button to each side of the tracklist.

Written Dec 16 from a clone at `c102f20`. Line numbers are from that commit, so re-find them before editing.

GX1 and GX4 stand alone. GX3 uses the "where it was opened from" context that GX2 adds, so GX2 comes first. The steps run in order, one PR each.

---

## Decisions

From Ken (Dec 16, "Write the plan for 1-4. I like the idea of 5 but feels it clutters the gatefold track list a bit", on Claude's Dec 16 mockup of five boards: Main, Back, Next, Sides and Marks):

1. **Tabs and the mini-player work over an open record.** A tab tap closes the record and shows that tab. A tap on the mini-player opens the full player over the record, and closing the player goes back to the record.
2. **The back button names where you came from:** "‹ Crate", "‹ Albums" or the artist's name, in a larger button that is easy to hit.
3. **Pull the record down to close it,** from anywhere on the panel, as long as the tracklist is scrolled to the top. Lower down, the same drag scrolls the list as it does today.
4. **Next and previous record without closing:** a button on each side of the flip button under the cover, each showing the neighbour's title, plus a sideways swipe on the area below the cover. The neighbours come from the list the record was opened from.
5. **Play a side:** a "▶ Play" pill on each side heading of the tracklist starts that side.
6. **Marks stay out of the tracklist.** The fifth mockup board (a "N marks" tag on tracks with marks) is not part of this plan, because it clutters the tracklist.

Proposed by Claude (Dec 16); Ken confirms them by merging this plan:

7. **Every tab closes the record, Library included.** Home and Profile already close it (`showRoute()`); a Library tap with a record open now closes it too and leaves you on the crate or list behind it. The close is instant, as a tab switch is today, not the swing. The desktop sidebar works the same way.
8. **The player over the record keeps today's hand-off.** Playing a track from another album while the player is over the record still closes the record (`handoff.js`), exactly as now.
9. **The labels:** "‹ Crate" from the crate, "‹ Albums" from the Albums list, the artist's name from an artist shelf or that artist's Most spun, and "‹ Search" from search results. A long artist name is cut with an ellipsis by CSS. The button's accessible name is "Back to Crate", "Back to Albums", and so on. A record opened any other way (a sealed record after peeling keeps the label it was opened with; anything with no context) reads "‹ Crate". The short-mode back button (`#gfFlatBack`) uses the same label.
10. **The back button is a 44px pill** in the same top-left place, with the same quiet look as the ⋯ button beside it, not a bright control.
11. **Pulling down uses today's thresholds:** the record follows the finger and closes past 120px or on a flick (`GF_CLOSE_DRAG_DISTANCE`, `GF_CLOSE_DRAG_VELOCITY`), and springs back otherwise. With Reduce Motion nothing follows the finger; it decides on release from the same distance and speed, as the info strip does today. The drag on the info strip stays as it is.
12. **The pull only starts at the top, and only downward.** A drag that starts with the tracklist scrolled down, or that moves up or sideways first, is never a close. On iPhone, a non-passive `touchmove` listener cancels the native scroll only once a downward drag has started at the top, so the list's own scrolling is untouched otherwise.
13. **Neighbours are a snapshot of the list at the moment the record opened,** in that list's order, so the order doesn't shift while you step. Sealed records, singles and loose tracks are skipped, because they open in other views. There is no wrap-around: at either end that button is hidden (its space stays, so the flip button doesn't move).
14. **Stepping swaps the record in place.** It adds no history entry, so back (and the back button) still returns to where you came from, not to the previous record. The cover slides sideways (about 200ms); with Reduce Motion it changes at once. The new record opens on its tracklist side with the front cover showing. What's playing carries on untouched. Opening a record through a step clears the crate's "Pulled for you" tag the same way opening it directly does.
15. **Where next and previous show:** on a phone and in wide mode, under the cover. Not in short mode (a phone held sideways), where the flat list already uses the sideways swipe to change panels.
16. **Track order and select modes** (from the ⋯ menu) hide next, previous and the side Play pills, and turn off the pull-down, so a drag there only does what that mode does.
17. **A side's Play is the same as tapping that side's first track:** the queue is the whole record starting there, through the same `gatefoldPlayTrack()` path, so the hand-off and the sleeve flourish behave as they do for a row tap. The pill shows only when the record has two or more sides. Its accessible name is "Play side A".
18. **One in, one out:** GX2 replaces the fixed "‹ Crate" label rather than adding a button. GX3's two buttons sit in the empty band beside the flip button, so no new row is added. GX4's pill sits in the side heading's existing row. GX1 adds nothing; it makes what's already on screen work. Each step's Removes line says this again for its own part.

---

## What's there today

- `openGatefold(item, opts)` (`src/gatefold/view.js` ~1829) builds the record and calls `openLayer('gatefold', closeGatefold, { instantClose: closeGatefoldInstant, container: overlay })`. `closeGatefold()` animates; `closeGatefoldInstant()` doesn't.
- `openLayer()` (`src/shell/nav-stack.js` 161) takes `opts.container` as one element or an array, and `applyInert()` (127) inerts every sibling of the containers under `body#app`. `#miniPlayer`, `#sidebar` (which holds `#tabbar`), `#playerOverlay` and `#gatefold` are all direct children of `body#app`, so today the tab bar and mini-player are drawn over the record (z-index 40 over 30, `src/styles/08-shell.css`, `src/styles/11-gatefold.css` 29) but inert. Other layers already pass arrays, for example `'player-overflow-menu'` with its scrim.
- `showRoute(name)` (`src/shell/routes.js` 70) already calls `forceCloseLayer('gatefold')` for any route but Library (105). Tab buttons call it from `src/wiring/routes.js`. Tabs are `library`, `home` and `profile` (`miziki.html` 542–558).
- The mini-player tap (`#miniTap`, `src/wiring/transport.js` 210) calls `openPlayer()` (`src/shell/player-overlay.js` 50), which opens layer `'player'` on top of the stack.
- `src/shell/handoff.js` closes the gatefold with `forceCloseLayer('gatefold', {skipHistory:true})` (95, 207) when a track from another album starts.
- The back button is `#gfBack` (`miziki.html` 1789, text "‹ Crate", fixed), styled `.gf-back` (6px 4px padding). `#gfFlatBack` is the short-mode one. `#gfMoreBtn` is the 32px ⋯ circle beside it.
- Who opens a record: `openCrateAlbum(item, opts)` (`src/crate/view.js` 141), called from the crate (470, 1481, 1634, 1701, 1771; the crate's items come from `itemAt()`), and `openAlbumFromLibrary(album, idx)` (`src/library/view.js` 578), called from the Albums list (1694), the artist shelf (1798), the artist's Most spun (1818, through `src/library/artist-shelves.js`) and search (`src/library/search.js` 366). `src/gatefold/sealed-front.js` 122 opens the gatefold after a peel.
- Gestures are `gatefoldWireGestures()` (`src/gatefold/view.js` 1616): `#gfStage` locks direction at 8px and pans sideways between panels; the vertical lock does nothing. `#gfFlatBody` has its own handlers. The drag-to-close lives on `#gfInfo` only, with thresholds at 73–74. Nothing in the gatefold sets `touch-action`.
- The flip button is `#gfTurnOver` with `#gfFlipDots` (`miziki.html` 1834–1835).
- Side headings are built in `buildGatefoldTracklist()` (~457) as `.gf-side-head` with a `<b>` label and a count span; `gatefoldSideSplits()` (157) gives the sides. A row tap goes through `gatefoldPlayTrack(trackIdx, i)` (~937). Select mode uses `GF.selection`; track order mode draws its own mode bar (~376).

---

## GX1: tabs and the mini-player over an open record

**Read first:** `src/shell/nav-stack.js` `openLayer()`, `applyInert()`, `forceCloseLayer()`; `src/shell/routes.js` `showRoute()`; `src/shell/player-overlay.js` `openPlayer()`, `closePlayer()`; `src/gatefold/view.js` `openGatefold()`.

**Changes:**
- `openGatefold()` passes `container: [overlay, $('#miniPlayer'), $('#sidebar')]`, so those stay live (decision 1). Focus still goes to the gatefold first.
- `showRoute()`: a tap on the Library tab while a record is open closes it with `forceCloseLayer('gatefold')` (decision 7). Keep it to a tab tap, not every internal `showRoute('library')` call, if any caller re-shows Library while a record should stay open.
- No change is expected for the mini-player: `openPlayer()` stacks `'player'` above `'gatefold'`, and closing the player pops back to it (decisions 1 and 8). Confirm it with a test.
- Check the desktop sidebar's own links route through `showRoute()`; if any don't, they close the record the same way.

**Tests (Claude runs):** with a record open, the tab bar, mini-player and sidebar aren't inert, and the rest of the app still is; a Home, Profile and Library tap each closes the record; the mini-player opens the player with the gatefold still in the stack, and closing the player leaves the gatefold open with focus back in it; a hand-off from the player still closes the record.

**Preview focus (Ken runs):** on iPhone, open a record from the crate, tap each tab, and tap the mini-player and close the player again. Open a record from the Albums tab and tap Library. On a computer, try the sidebar.

**Removes:** nothing; this makes what's already on screen work (decision 18).

**Not in this step:** the back label, pull-down, next and previous, side Play.

---

## GX2: the back button and pull-down to close

**Read first:** `src/crate/view.js` `openCrateAlbum()` and its callers; `src/library/view.js` `openAlbumFromLibrary()` and its callers; `src/library/artist-shelves.js` `appendMostSpun()`; `src/library/search.js` `appendAlbumRows()`; `src/gatefold/sealed-front.js`; `src/gatefold/view.js` `openGatefold()`, `gatefoldWireGestures()`.

**Changes:**
- An origin context, `{from, label, list}`, passed through `openCrateAlbum(item, opts)` (as `opts.origin`) and a new third argument to `openAlbumFromLibrary(album, idx, origin)`. Each caller says where it is: `'crate'`, `'albums'`, `'artist'` (label = the artist's name), `'search'`. `list` is the list of album items in view, in order, kept for GX3 and unused here. The sealed front passes its origin on to `openGatefold()` after a peel. `GF.origin` holds it.
- `#gfBack` and `#gfFlatBack` get their text from `GF.origin.label` with `textContent` and an `aria-label` "Back to …" (decision 9). Default "Crate".
- `.gf-back` becomes a 44px pill (decision 10), with `max-width` and `text-overflow: ellipsis` for long names.
- Pull-down on the panel (decisions 3, 11, 12): extend the vertical lock in `gatefoldWireGestures()` on `#gfStage` and `#gfFlatBody`. It starts a close drag only when the tracklist's `scrollTop` is 0 at pointer-down and the first locked move is downward, then shares the info strip's follow, spring-back and commit code (pull it into one helper rather than copying it). Add a non-passive `touchmove` on the tracklist that calls `preventDefault()` only while such a drag is live. Off in track order and select modes (decision 16).

**Tests (Claude runs):** each caller passes the right origin and the button reads "‹ Crate", "‹ Albums", the artist's name and "‹ Search"; a peeled sealed record keeps its label; no origin reads "‹ Crate"; the label is set as text; a pull from the top past 120px closes, a short slow one springs back, a pull with the list scrolled down doesn't close, an upward or sideways first move doesn't close; Reduce Motion writes no transform while dragging; select mode turns the pull off.

**Preview focus (Ken runs):** on iPhone, open records from the crate, the Albums tab, an artist page and search, and read the back button. Pull the record down from the top of the tracklist to close it, then scroll the tracklist down and check the same drag scrolls instead. A long album list is the one to try.

**Removes:** the fixed "‹ Crate" text, replaced by the named button (decision 18).

**Not in this step:** next and previous (GX3 reads `GF.origin.list`), side Play.

---

## GX3: next and previous record

**Read first:** `GF.origin` from GX2; `src/gatefold/view.js` `openGatefold()`, `closeGatefoldInstant()`, `gatefoldWireGestures()`; `src/crate/view.js` `openCrateAlbum()` (which views take sealed records, singles and loose tracks); `src/crate/pick.js` `clearPulledAlbum()`; `miziki.html` around `#gfTurnOver`.

**Changes:**
- `gatefoldNeighbours()`: from `GF.origin.list` and the current album, the previous and next items that open in the gatefold, skipping sealed records, singles and loose tracks, with no wrap (decision 13).
- Two buttons in the band around `#gfTurnOver`, `#gfPrevRecord` and `#gfNextRecord`, each a chevron and the neighbour's title (set with `textContent`, cut with an ellipsis), `aria-label` "Previous album, {title}" or "Next album, {title}". At an end the button is `visibility: hidden` (decision 13). Shown on a phone and in wide mode, not in short mode (decision 15), and hidden in track order and select modes (decision 16).
- A sideways swipe on the area below the cover steps too: a horizontal lock past 60px there, leaving the cover's own sideways pan between panels as it is.
- Split `openGatefold()`'s building of the record (tracklist, left panel, covers, sleeve pockets, flat body) from its opening (animation, `openLayer()`), so `gatefoldStepTo(item)` rebuilds the record in place: no new layer and no history entry, the panel back on the tracklist side with the front cover showing, a short sideways slide or, with Reduce Motion, an instant change (decision 14). It clears the "Pulled for you" tag as `openCrateAlbum()` would. The back label stays the origin's.

**Tests (Claude runs):** neighbours skip sealed, single and loose items and stop at the ends; the buttons read the right titles and names, and hide at an end, in short mode and in select mode; a step changes the album with the nav stack and history length unchanged and back still closing to the origin; a step doesn't touch the queue or playback; the Pulled tag clears; titles are set as text.

**Preview focus (Ken runs):** on iPhone, open a record from the crate and step through several with the buttons and the swipe, then tap back. Do the same from an artist page. Check the cover's own swipe still opens the inside panel.

**Removes:** nothing; the buttons use the empty band beside the flip button (decision 18).

**As built:** in the wide spread the band under the seam is where the info lines sit on a computer, so there the two buttons stand beside the spread, at the panels' mid-height, rather than beside the flip button.

**Not in this step:** side Play.

---

## GX4: play a side

**Read first:** `src/gatefold/view.js` `buildGatefoldTracklist()` around the side heading, `gatefoldSideSplits()`, `gatefoldPlayTrack()`; `src/styles/11-gatefold.css` `.gf-side-head`.

**Changes:**
- In each `.gf-side-head`, when the record has two or more sides, a "▶ Play" pill button after the count, `aria-label` "Play side {label}" (decision 17). It calls the same play handler a row tap uses with that side's first track index, so it goes through `gatefoldPlayTrack()`.
- Hidden in track order and select modes (decision 16).
- CSS for a quiet pill: a 44px tap target with a smaller drawn pill inside, cream outline on the dark panel, no amber.

**Tests (Claude runs):** a two-sided record has a pill on each heading and a one-sided record has none; the pill starts the side's first track through the row-tap path (same album and other-album cases); its accessible names read "Play side A", "Play side B"; it's absent in select mode.

**Preview focus (Ken runs):** on iPhone, open a double album and play side C, then a record from another album's side, and check the hand-off to the player looks the same as tapping a track.

**Removes:** nothing; the pill sits in the side heading's existing row (decision 18).

**Not in this step:** marks in the tracklist (decision 6).

---

## After

GX1–GX4 are all merged: GX1 #547, GX2 #548, GX3 #549, GX4 #550 (Dec 16, 2026), after the plan itself in #546. Idea 5 from the mockup stayed out, as Ken asked ("feels it clutters the gatefold track list a bit").

Differences from the plan:
- GX1: a Library tab tap closes the record, but `showRoute('library')` alone doesn't, because restoring a route and other internal calls use it.
- GX3: on a computer, the step buttons stand beside the spread (see "As built" in GX3).

Follow-up, from Ken after GX4: #551 (Dec 16) opens a record at track 1, since Safari had kept the old scroll position, and makes Play on a crate record start at track 1 and play in order. Shuffle was left as it is.

**What reached the iPhone broken:** nothing was reported in the chat by Dec 17, 2026. Each PR's description lists the iPhone check for that step; anything found there goes here, with the CLAUDE.md rule it leads to.
