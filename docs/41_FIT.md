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
| 9 | The EQ sheet's Hold to hear flat and Save preset sit under the bands, so on a phone they need a scroll. | FT5 |
| 10 | Sundown repeats itself: the night-pitch caption opens with its own row label, and a second mono line says the same thing again. The labels over the sky are faint in light theme, and "Deepest" is cut off in the desktop panel. | FT5 |
| 11 | Using the Sundown sheet moves the page behind it (Settings jumps), and on desktop it can open already scrolled down. Reaching the end of any sheet scrolls the page behind it. | FT5 |
| 12 | Desktop Profile leaves a large gap in its left column, and on a small phone the shelf ends under the mini player. | FT6 |
| 13 | Settings is long for what it holds, and the sub-page headers (Settings, Account, Privacy, Listening, Records) each take a tall strip. | FT6 |
| 14 | The Playlists tab row fades its edges even when nothing overflows, and desktop adds a tall gap above it. | FT7 |
| 15 | The desktop full player leaves its bottom half empty. | FT7 |
| 16 | Installed on the Home Screen on iOS 27.2 or later, every screen shows an empty strip about 62pt tall under the tab bar, in the page's sky color (Ken's phone, iOS 27.3 RC, Dec 15). | FT8 |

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

## FT5: sheets

**Read first:** `src/player/eq-sheet.js` `renderEqSheet()`/`openEqSheet()`; `src/shell/routes.js` `selectSundownView()`; `src/shell/sundown-sheet.js` `openSundownSheet()`; `src/shell/scroll-memory.js`; `25-day-arc-v2.css`; `26-sundown-sheet.css`.

**Changes:**
- EQ: Hold to hear flat and Save preset are a sticky row at the bottom of the sheet; the sheet may be 92dvh tall; it opens at the top.
- Sundown: the night-pitch caption no longer opens with "At night, the music", and the mono line under it is gone. The dial is one `--dial-size` (fluid on phones, 240px in the desktop panel) and the sky behind it follows it. Text over the sky uses `--on-dark`, which is light in both themes. The depth buttons have less side padding so "Deepest" fits the desktop panel.
- Day/Sound scroll memory saves and restores the sheet body's own scroll, not the window's, so the page behind the sheet never moves. Every open starts the sheet body at the top.
- `overscroll-behavior:contain` on every sheet scroller (Sundown body, edit, share, social, picture sleeve); `touch-action:none` on the Sundown scrim.

**Tests (Claude runs):** `tests/unit/routes.test.js` (Day/Sound memory lives on the sheet body; the page behind never moves), `tests/unit/sundown-sheet.test.js` (opens at the top), `tests/unit/solar.test.js` (the caption never repeats its row label).

**Preview focus (Ken runs):** on a phone, open EQ from the player and check both buttons without scrolling; open Sundown from Settings, switch Day/Sound, scroll to the end, close it, and check Settings hasn't moved; open Sundown in light theme and read the labels over the sky; on desktop, open Sundown and check it starts at the top and "Deepest" fits.

**Removes:** `nightPitchMonoLine()`, `#nightPitchMono` and its CSS; the desktop `.day-dial` 340px rule; the window-scroll save/restore in `selectSundownView()`.

**Not in this step:** a scroll lock on the page body behind a sheet. Toggling body overflow mid-scroll is an iOS Safari problem this app already hit (#164, reverted in #165); `overscroll-behavior` and the scrim's `touch-action` stop the page moving without it.

---

## FT6: Profile and Settings

**Read first:** `src/profile/screens.js` (`renderProfile()`, `renderAppSettingsScreen()` and the sub-page renderers); `23-desktop.css` Profile layout; the sub-page header CSS.

**Changes:**
- Desktop Profile: the name card goes to the top of the left column so the column has no gap. The shelf ends above the bottom bars on every phone (`--chrome-h`), and the "your crate" label no longer clips.
- Settings: Appearance's options sit in one row; one-row sections are merged; helper text is shorter; Playback moves to its own page (approved on the fixes page).
- Sub-pages: one compact header row with Back and the page title. Back is named after the page you came from.

**Tests (Claude runs):** unit tests for the Back label and the Settings sections, in the existing Profile test file.

**Preview focus (Ken runs):** desktop Profile with and without a crate; Settings on a small phone; open Account from Settings and from Profile and read the Back label each time.

**Removes:** the separate one-row Settings sections; the tall sub-page header strip.

**Not in this step:** the Profile tab's own content and order beyond the desktop gap.

---

## FT7: small polish

**Read first:** the Playlists tab row CSS; `23-desktop.css` full player.

**Changes:**
- Playlists tabs fade their edges only while the row actually overflows, and desktop loses the extra gap above the row.
- Desktop full player: the player is centred in the height it has instead of leaving its bottom half empty.

**Tests (Claude runs):** a unit test for the overflow check behind the fade.

**Preview focus (Ken runs):** Playlists with two playlists and with many; the full player on a desktop window.

**Removes:** the always-on fade mask.

**Not in this step:** the Queue and More icons that drew blank in the test browser. They need a check on a real phone before anything changes.

## FT8: strip under the tab bar matches the bar

**Cause:** an iOS bug, not the app's layout. On iOS 27.2 and later, a Home Screen web app gets a viewport about one status bar shorter than the screen ([WebKit bug 301994](https://bugs.webkit.org/show_bug.cgi?id=301994), reopened for iOS 27). iOS fills the leftover strip itself with the page's background color. No page code can reach into the strip. The Safari 27.3 release notes (Dec 14) fix only the blur at the top of the screen, not this.

**Read first:** `00-base.css`'s `html,body` rule and `--chrome`; the three `--chrome` overrides in `22-theme.css`.

**Changes:**
- New `--chrome-solid` beside every `--chrome`: the tab bar's color as it reads over `--sky2`, made opaque (`#0C0B0B` dark, `#F5F0E6` light).
- `html` paints `--chrome-solid`, so the strip iOS fills reads as part of the tab bar. `body` still paints `--sky2`, so nothing inside the viewport changes.

**Tests (Claude runs):** `html` paints `--chrome-solid` and `body` keeps `--sky2`; every `--chrome` has a `--chrome-solid` that matches it composited over that theme's `--sky2`.

**Preview focus (Ken runs):** on the iPhone, close Miziki fully and reopen it from the Home Screen (iOS picks up the color only on relaunch), then check the strip in dark and light themes.

**Removes:** `html`'s own `--sky2` background. Only `body` paints the sky now.

**Not in this step:** removing the strip itself, which needs Apple's fix. The native build (Capacitor) doesn't run as a Home Screen web app, so it shouldn't have this strip.

## FX1: the record never changes size (Ken, Dec 23)

FT2 shrank the platter by each song's overflow, so a long title or a two-line artist and album line made the record smaller for that song. Ken: "The platter/record should never change in size and should remain consistent. The font size of the title should be smaller", then "Long titles and the artist and album line should scroll". Mockup approved the same day.

- **Size:** `shell/player-fit.js` still shrinks the platter by the overflow, but measures with `.fit-measure` on the overlay: the look line under the sound line shown at one line, the resting card hidden. So the size depends on the screen and Larger text, never on the song. Focus and Lyrics keep the size the ordinary view gave.
- **Title:** two thirds of `--fs-giant` on phones, one line.
- **Artist and album line:** one line.
- **Scrolling:** a line too long for the screen scrolls sideways (`util/line-ticker.js`, `.line-ticker.ticking` in 03-sleeve-pull.css): it holds at the start, scrolls to the end, holds, and comes back. With Reduce Motion it stays still and ends in "…". The `.long-title` step down for titles over two lines is gone.
- **Sound line:** always has room for two lines.
- **Crate Now playing pill (FT3):** its ticker measured the inline run, whose `scrollWidth` is always 0, so a long album name never scrolled. It measures the clip box now.

