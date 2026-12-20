# 58 · Crate and gatefold polish

**Goal:** a cleaner bottom edge on the phone. The crate's record row gets out of the way of an open gatefold, the mini player sits right on the tab bar, the gatefold's sleeves do something when tapped and say which disc is which, and the full player's More button can be found in Light and Dark.

Mockups Ken approved on Dec 19, 2026: the crate with a gatefold open, today beside the proposed version, with the three sleeve ideas on a two-disc set; and the player's More button in Light and Dark, where Ken picked the dots on a chip.

## What was wrong

1. **The record row covered the gatefold.** On phones the crate's record row docks above the mini player at `z-index:40` (FT4, [41_FIT.md](41_FIT.md)), and the gatefold is `z-index:30`, so the row stayed on top of an open gatefold and covered the lower edge of its sleeves.
2. **A strip between the mini player and the tab bar.** The mini player sat a fixed 58px up, but the tab bar measures about 54px (its 12px label at Archivo's 1.088 line height), so about 4px showed between them, about 2px with Larger text. The record row docks on the measured heights (`--dock-bottom`), so it also overlapped the mini player's top edge by the same amount.
3. **The sleeves did nothing.** A tap on a sleeve went straight through (`.gf-sleeve` is `pointer-events:none`), and nothing said which sleeve held which disc.
4. **The More button's dots were black.** The SVG had no size or fill of its own, so its circles drew in the SVG default black, all but invisible on the dark player.

## Decisions

1. **The record row fades out while a gatefold is open** (0.2 s) and back once it has closed, whichever way it closes. It's pure CSS (`body:has(#gatefold.open)`), the same shape the player overlay already uses for the mini player. Desktop's card is unchanged.
2. **The mini player sits on the tab bar's measured height** (`--tabbar-h`, written by `updateChromeInset()`), re-measured when the tab bar resizes (Larger text, the font arriving) as well as on a window resize. The old 58px stays as the first-paint fallback and wherever there's no tab bar (desktop, Focus).
3. **A tap on a sleeve plays that disc from its first track,** exactly as a tap on that track's row: the same pull-out and "on the platter" in the gatefold, or the same hand-off to the full player when Play in full player is on and another record is playing. The empty sleeve of the disc already playing does nothing, and so does every sleeve while Track order or Select is open. Only a settled spread's sleeves take taps; the space around them still passes drags through.
4. **"Disc 1", "Disc 2" are penciled on the sleeves,** in the hand lettering and ink "on the platter" already uses, only when a record has more than one disc, in reading order. A single disc's sleeve stays blank.
5. **The sleeves rise into place from behind the mini player** as the spread settles (0.4 s, after 0.12 s), once per open: a one-shot class, so the next record (GX3) doesn't replay it. With Reduce Motion they're simply there.
6. **The More button's dots take the title's color** (`--paper`: cream in Dark, ink in Light, the night phase's softer cream) at 22px, on a faint round chip of the same color that darkens a little while the menu is open, in a 44px tap area. The row's height and the button's right edge stay where they were.

## CG1: the mini player on the tab bar

**Changes:**
- `shell/mini-player.js`: `updateChromeInset()` writes `--tabbar-h` (the tab bar's `offsetHeight`, safe area included), or removes it with no tab bar.
- `main.js`: a `ResizeObserver` on `#tabbar` calls `updateChromeInset()`.
- `styles/08-shell.css`: `.mini-player`'s `bottom` reads `var(--tabbar-h, calc(58px + env(safe-area-inset-bottom)))`.

## CG2: the record row and the gatefold

**Changes:**
- `styles/10-crate.css`: inside the phone block, `body:has(#gatefold.open) .crate-info` fades to `opacity:0`, then `visibility:hidden`, with no pointer events.

## CG3: tap a sleeve to play

**Changes:**
- `gatefold/view.js`: `gatefoldPlaySleeve(wrap)` finds the sleeve's disc in `GF.discGroups` and calls `gatefoldPlayTrack()` with its first track.
- `wiring/gatefold.js`: one click listener on `#gfSleevePockets`, since every pocket after the first is rebuilt on each open.
- `styles/11-gatefold.css`: `.gatefold.gf-chrome-in .gf-sleeve-disc-wrap` takes pointer events; the empty one doesn't.

## CG4: disc numbers

**Changes:**
- `miziki.html`: `.gf-disc-pencil` in `#gfSleeveDiscWrap`, so every cloned pocket has one.
- `gatefold/view.js`: `gatefoldBuildSleevePockets()` fills each with "Disc N" when there's more than one disc, or leaves it empty.
- `styles/11-gatefold.css`: `.gf-disc-pencil` sits on the sleeve band, sized from `--gf-row-disc-size`; `:empty` hides it, and it fades with the disc when that disc is on the platter.

## CG5: the sleeves rise in

**Changes:**
- `gatefold/view.js`: `gatefoldChromeIn()` adds `gf-chrome-in` with `gf-sleeves-rise` the first time, and drops the second after 700 ms; every place that added `gf-chrome-in` goes through it.
- `styles/11-gatefold.css`: `gfSleeveRise` animates `translate` (not `transform`, so it never fights `.gf-disc-out`), with no animation under Reduce Motion.

## CG6: the More button

**Changes:**
- `styles/03-sleeve-pull.css`: `#playerOverflowBtn` is 44px with negative margins, `color:var(--paper)`, a `::before` chip from `color-mix()` of `--paper`; its SVG is 22px with `fill:currentColor`.

**Tests:** `tests/unit/crate-gatefold-polish.test.js`.
