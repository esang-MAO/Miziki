# 41 · Fit

Every screen fits the phone it's on, by default, with no scrolling where it isn't needed. Longer menus and lists still scroll. This plan comes from a test of the live app at miziki.app (Dec 15) and Ken's answers to the fix list.

Written Dec 15 from a clone at `5599c9c`. Line numbers are from that commit, so re-find them before editing.

The steps are independent PRs. FT1 goes first because FT2–FT4 assume `--chrome-h` exists.

---

## Decisions (Ken, Dec 15)

1. **Fluid, not per-device.** The app adjusts to the phone's size by itself: viewport-height units (`dvh` with a `vh` fallback), safe-area insets, and the bottom bars reserving their own space. No new device breakpoints.
2. **Full player:** every control (platter, scrub, transport, bottom row) fits on one screen without scrolling. The platter gives up size first.
3. **Record card into the mini player.** The cream catalog card under the crate becomes a slim row on top of the mini player.
4. **Now playing pill** sits between Sort and the record count, as a ticker that scrolls only when the album name doesn't fit.
5. **Sort pill** says just "Sort". Tapping it opens the choices (A–Z, Genre, Decade); picking one closes the list.
6. **Longer menus stay scrollable.** The goal is "nothing cut off", not "everything on one screen".

---

## What the test found

| # | Finding | Step |
|---|---|---|
| 1 | The undo banner, the playlist Add bar and the A–Z letter rail sit at fixed `bottom: 1xxpx` values written for one phone. On a taller mini player, or on desktop, they land under or far above the bars. | FT1 |
| 2 | The single's picture sleeve runs to the bottom of the screen, so its last rows (Pin to crate and below) sit under the mini player and tab bar. Its title is dark on dark in light theme. It opens scrolled to wherever focus lands. | FT1 |
| 3 | The album gatefold's ··· and Keep for menus always open below their button, so near the bottom of the screen their last items are off the screen. | FT1 |
| 4 | The sealed record's cover, sticker, hotspot and text use fixed pixel tops. On a short phone the text and buttons overlap. | FT1 |
| 5 | The Sundown sheet and the edit and share sheets use `vh`, which on iOS includes the area behind the toolbar, and the Sundown body has no home-bar padding. | FT1 |
| 6 | On a phone under ~800pt tall, the full player's bottom controls need a scroll. Five `max-height:700px` rules only cover the very shortest phones. | FT2 |
| 7 | The Now playing pill takes its own row above the crate, and the Sort pill cycles on each tap with no way to see the choices. | FT3 |
| 8 | The catalog card under the crate repeats what the mini player shows and takes the room the crate needs. | FT4 |

---

## FT1: bottom bars reserve their space; cut-off fixes

**Read first:** `src/shell/mini-player.js` `updateChromeInset()`; `00-base.css` `.wrap`; `23-desktop.css` desktop player bar.

**Changes:**
- `--chrome-h` (00-base.css): the bottom chrome's own height, from `--chrome-inset` minus its 16px. 23-desktop.css sets it to the 88px player bar.
- Undo banner, Add bar, A–Z rail and picture sleeve sit at `var(--chrome-h)` plus a gap, not a fixed pixel value.
- Picture sleeve: ends at the top of the bars; title uses `--paper`; body focuses with `preventScroll` so it opens at the top.
- Gatefold ··· and Keep for menus use `anchoredMenuTop()` (already used elsewhere), so they open upward when there's no room below.
- Sealed record: one `--sf-size` that is the smallest of the screen width, 520px, and the height left after the top bar, text and buttons. Every piece is placed from it.
- Sundown, edit and share sheets: `dvh` after a `vh` fallback; Sundown body padding includes the home bar.

**Tests:** `tests/unit/fit-bottom-chrome.test.js`.

**Preview focus (Ken runs):** on a phone, delete a record (undo banner), open a playlist's Add bar, use the A–Z letters, open a single's sleeve and scroll to Pin to crate, open ··· on an album near the bottom, open a sealed record, open Sundown full height.

**Removes:** the five fixed `bottom` pixel values and the sealed record's fixed tops.

**Not in this step:** the full player (FT2), the crate (FT3, FT4).

---

## FT2: full player fits on one screen

**Read first:** `13-player-overlay.css`, `02-stage-platter.css`, `05-transport.css`, `04-liner-notes.css`, `03-sleeve-pull.css`. CLAUDE.md rule 9: no await in the open ceremony changes.

**Changes:**
- A small module measures whether the open player overflows and, if it does, shrinks `--platter-size` by the overflow (never below 160px). It runs on open and on resize.
- The five `max-height:700px` spacing rules become `clamp()` values tied to the screen height.

**Tests:** a unit test of the sizing function; a check that no `max-height:700px` rule remains.

**Preview focus (Ken runs):** open the full player on the smallest and largest phone at hand; every control should be visible without scrolling, and the platter should be as big as fits.

**Removes:** the five `max-height:700px` rules.

**Not in this step:** desktop (already fits).

---

## FT3: crate sort row

**Changes:**
- The Now playing pill moves into `#crateSortRow`, between Sort and the count. Its text scrolls as a ticker only when it doesn't fit; with reduced motion it stays still and ends in "…".
- The Sort pill says "Sort" and opens a list of A–Z, Genre (when the library has genres) and Decade. Picking one closes the list.
- `applyCrateMiniInset()` stops reserving the pill's old row.

**Removes:** the pill's own row above the crate; the tap-to-cycle order.

---

## FT4: record card in the mini player

**Changes:**
- On phones, `.crate-info` docks as a slim row on top of the mini player (or the tab bar before anything has played), in the mini player's own chrome: album, "artist · catalog line" on one line, and Play. A divider shows its name, count line and Play all.
- When the record in front is the one playing, the row says "Now playing" where Play was. It stays up rather than hiding, so the crate doesn't change size each time you flip onto or off the playing record (a change from the mockup, flagged to Ken).
- The library route fades in without its rise on phones, because a transform on the route would carry the docked row with it.

**Removes:** the cream catalog card under the crate on phones (desktop keeps it).

**Preview focus (Ken runs):** the row sits on the mini player and the front record is fully visible above it; flip onto a divider and onto the playing album; tap Play; hold the row for the hold card; switch tabs and back.

---

## After

The other fixes from the Dec 15 test (EQ preset footer, Sundown repeats, Profile on desktop, Settings length, Playlists fade, sub-page strip, background scroll under sheets) are a separate plan.
