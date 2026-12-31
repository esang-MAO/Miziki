# 55 · Library navigation that retraces your steps

**Goal:** getting around the library should never lose your place. Back goes where you came from, the phone's own Back does the same, an artist's name takes you to their page wherever you see it, and an artist page scrolls straight down with one sideways shelf.

Mockup Ken approved on Dec 18, 2026: six phones you can tap through (crate → Ab-Soul → Kendrick Lamar → Back, Back; the player; a one-record artist).

## What was wrong

1. **Back went to a fixed parent, not where you came from.** An artist page always said "‹ Artists" and went to the Artists list, even when you opened it from a record in the crate, from the gatefold's credits or from another artist's Connected shelf. A person page remembered one step only.
2. **The phone's Back skipped the library's pages.** Only layers (sheets, the gatefold, the player) had history entries, so Back on an artist or playlist page left the library altogether.
3. **Artist names weren't links outside the gatefold.** The crate card and the player showed the artist as plain text.
4. **Two sideways scrollers on an artist page.** The records shelf and Your pressings both scrolled sideways, so a vertical swipe could catch either.

## Decisions

1. **The back button names the page it returns to:** "‹ Crate", "‹ Ab-Soul", "‹ Sunday morning", "‹ Now playing". With no trail (the very first page of a session), it falls back to the old fixed parent and label.
2. **Each library page is one history entry.** An artist, a playlist, a person, a crate artist's loose songs and the songs without an artist are pages; a sheet or the gatefold stays a layer. The button and the phone's Back take the same path (`popPage()` is a plain `history.back()`).
3. **A library tab starts over.** Tapping Crate/Songs/Artists/Playlists, a sidebar bin, the desktop rest state's way back, or a jump from the profile into the crate clears the trail.
4. **Scroll comes back with the page,** through the per-view memory `renderTracks()` already keeps (Oct 31).
5. **The crate card's and the player's artist name are links,** with the gatefold credit names' underline (`.gf-credit-link`), in the colour of the line they sit in. Tapping the mini-player still opens the player. From the player, Back from the artist page reopens the player.
6. **On an artist page only the records shelf scrolls sideways,** and only when there are more records than fit; a fade at its right edge shows there's more and goes at the end. Your pressings wrap into rows.
7. A long back label ends with "…" (at most 55% of the header row).

## LN1: the trail, Back and the artist links

**Read first:** `src/shell/nav-stack.js` (layers, `recordRoute()`), `src/library/view.js` (`renderTracks()`'s crumb and back headers), `src/library/credits.js` (`openPersonOrArtist()`), `src/crate/view.js` (the catalog card), `src/player/transport.js` line writing `#trackBy` (rule 9).

**Changes:**
- `shell/nav-stack.js`: library pages beside layers: `pushPage(back)`, `popPage()`, `clearPages()`, `afterLayersClosed(ids, fn)`, `pageDepth()`. Every history entry (page, layer, route) carries `navPage`, how many pages deep the library stood; a popstate pops every page deeper than its entry's `navPage`. `clearPages()` rewinds history only when the deepest page is the entry on screen; otherwise it leaves the entries as harmless no-op Backs.
- `library/trail.js` (new): `libGo(change, {reopen})`, `libBack()`, `libClear()`, `libBackLabel()`, `trailLabel()`. Imports only state and the nav stack; `view.js` hands over `renderTracks()` with `setTrailRender()`, so nothing that opens a page closes an import cycle.
- Pages open through `libGo()`: the Artists list's rows and its "Songs without an artist" row, playlist tiles, search's goto/openPlaylist, the crate's loose songs, and `openPersonOrArtist()`, which now closes the gatefold, player or credits sheet first and opens the page once that close has left history.
- Back buttons (the crumb, the artist page header, the playlist header) call `libBack()` and name `libBackLabel()`, falling back to the old fixed parent.
- `player/track-by.js` (new): `setTrackBy(t)` writes `#trackBy` with the artist as a link once `wiring/transport.js` hands it `onTrackByArtist()`; plain text until then, same as before. Synchronous, no `await`.
- `crate/view.js`: the catalog card's artist is a `.crate-artist-link`, wired by `wiring/library-view.js` (`onCrateArtist()`); `crate/view.js` no longer imports `library/view.js`.
- `library/artist-shelves.js`: `markShelfOverflow()` for the shelf's fade. CSS: `.artist-shelf.shelf-more`, `.pressings-row` wraps, `.crate-artist-link`/`.by-artist`, `.p-back-link`/`.crumb-back` end with "…".

**Tests (Claude runs):** `tests/unit/library-trail.test.js` with a browser-like fake history: labels; crate → artist → artist and back by button and by the phone's Back; no step for the page already on screen; reopening the player; a tab clearing the trail and its entries; a layer over a page; `afterLayersClosed()` ordering; route entries keeping the depth. Lint, unit, cycles, doc links, build.

**Preview focus (Ken runs, on iPhone and desktop):** crate → tap the artist → the page says "‹ Crate" → tap a Connected artist → "‹ {first artist}" → Back twice lands on the same record. Same with a swipe back / Android Back / the browser's Back. Gatefold credits → artist page → Back. Player → artist name → Back reopens the player. A tab tap from deep in, then Back. An artist with many records: only the shelf moves sideways, with a fade; pressings wrap.

**Removes:** the artist page's and playlist page's fixed "‹ Artists"/"‹ Playlists" as the only way back, and the pressings row's sideways scroll.

**Not in this step:** credit names written as legal names (planned next: MusicBrainz aliases); a new playlist opening as a page (its name sheet's close races a new history entry, so it stays as before).

## AP1: the artist page holds still (added Dec 30)

Ken, with a recording: "Fix the artist menu so that it doesn't move like this." The whole page slid left and right while it scrolled up and down. Approved from the mockup "Miziki artist page, holding still".

- **Why it moved:** `updateLibBodyInset()` gave `#libBody` `overflow-y:auto` alone, which makes a browser treat `overflow-x` as auto too. The "You & [artist]" card is tilted .8 degrees, so its corners pass the list's edges by under a pixel. That made the list one pixel wider than its box, enough for an iPhone to drag and bounce it both ways.
- **The fix:** `overflow-x:hidden` beside it, cleared with it in the crate. It clips where the list already clipped, so nothing looks different. The records shelf is its own scroller and still swipes.
- **Every list in `#libBody` gets it:** Songs, Artists, Playlists, a person's page and search. A person's page could slide too, when an album title held one word wider than the screen, so that title and the card's heading now break a word that long.
