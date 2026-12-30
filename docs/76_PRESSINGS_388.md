# 76 · Pressings to 388

**Goal:** more Colors and Effects to find, without reshuffling the records people already have, and a chance of a Color for lossy albums. Colors (the solids) grow from 40 to 120 and Effects from 142 to 200.

Ken, Dec 29, 2026, after two mockups drawn with the app's own painters: the 80 new Colors ("These look good") and the 58 new Effects. He asked for Effects to come to 200.

## The chart

| Set | Before | After | How it's had |
|---|---|---|---|
| Jet | 1 | 1 | most lossy records, and some others |
| Solids | 40 | 120 | drawn by format; a lossy album has a 30% chance of one (PC2) |
| Effects | 142 | 200 | drawn by format |
| Rares, zoetropes, signs, Kongo | 67 | 67 | earned by listening |
| **Total** | **250** | **388** | |

## Decisions

1. **The nine color families stay.** Each family's new Colors come after its older ones, so the chart on the Pressings screen still reads in family order. Of the 80, 40 are common, 28 uncommon and 12 scarce, and 19 are see-through.
2. **New Colors sit apart from each other and from the older ones.** Compared as they show on the dark and the light background, the 14 closest pairs on the shelf are all among the first 40. None could pass for Jet or for the amber label.
3. **The Effects go to the techniques with the fewest.** Target +7, Core, Spiral and Speckle split +6 each, Ring +5, Quad, Butterfly, Haze and Corona +4 each, and two each for Smoke, Galaxy, Burst, Cloud, Tri-split and Pinwheel. Every technique now has at least nine. Most use the new Colors as inks. No new painter.
4. **The odds don't change.** `TIER_MIX` and `BAND_WEIGHT` are as PS1 left them (docs/59_PRESSINGS_250.md), and lossy is still always Jet until PC2.
5. **The chart version goes 7 to 8, and an album only changes if it moves to a new pressing.** Growing a list moves nearly every draw, as at every earlier chart change. This time a pressing added in version 8 carries `since: 8`, and one more independent slice of the album's hash decides whether the album moves to the new ones, as often as their share of the shelf's weight. Every other album draws from the older ones exactly as before. The chance of each pressing comes out the same as one draw over the whole shelf.
6. **Two notes changed,** since they stopped being true: Ochre is no longer the furthest the chart goes toward yellow, and Blush no longer the palest pink.

## What changes in a library

Over 200,000 made-up albums per format, drawn by version 7 and by version 8:

| Format | Records that change once | Swap one older pressing for another |
|---|---|---|
| Lossy | 0% | 0 |
| Lossless | 47% | 0 |
| Hi-res | 36% | 0 |

A Color stays a Color and an Effect stays an Effect. Metals, rares, zoetropes, signs and Kongo pressings are earned by listening and don't change. The Pressings chart shows what a library's albums draw now, so a Color or Effect can leave it when the only album that had it moves.

## PC1: the 138 new pressings

**Changes:**
- `record-art/tiers.js`: 80 solids and 58 effects in `VARIANT_DEFS`; `shelfOf()` and `drawFromShelf()`; `CHART_VERSION` 8.
- `record-art/pressing-paint.js`: `SMALL_CACHE_LIMIT` 400, so the whole chart's small paintings still fit.
- Tests: `tiers.test.js` (the new counts, names, families and techniques), `pressing-draw.test.js` (a draw stays or moves to a new pressing, and the odds match), `chart-version.test.js` (a version 7 record keeps its pressing unless it draws a new one), `pressing-paint.test.js` (every new pressing paints), and the two draw snapshots re-pinned.

**Preview focus (Ken):** Profile › Records › Pressings, in light and dark: the Colors and Effects rows, and a few records that changed.

**Removes:** nothing. The pressings are found where they already live, with no new control or screen.

**Not in this step:** a chance of a Color for lossy albums. That's PC2.

## PC2: a chance of a Color for lossy albums

Ken's idea, Dec 29: the odds rest on adding an album, not on plays; one person's copy may be Jet while another's is in a Color, but the Color itself is the same for everyone; Colors only, so better files keep an edge.

**Decisions:**
1. **Each lossy album has one 30% chance at a Color** (`LOSSY_COLOUR_CHANCE`), settled from the moment it's in the library. The rest are Jet. No Effects. The chance is never lowered after release.
2. **A private number settles it.** Each listener has one random number, `S.pressingLuck` (`{seed, at}`), made once at launch. It and the album's key decide, so nothing is saved per album, and deleting an album and adding it again gives the same answer.
3. **The Color never depends on the listener.** It's the album's own draw from the solids, the one a lossless copy shows when that copy shows a Color.
4. **Albums already in a library get the same one chance** the first time this version opens.
5. **One number per account.** It's in the backup, and the one made first wins on every device. A Color already in the Collection stays, even where the number that gave it loses. Clearing listening history keeps the number, so a clear can't be used to roll again.
6. **It's found where it lives,** like every pressing: on the record. No message. Once every track has been heard it's in the Collection, as for a lossless album. Metals, rares, zoetropes, signs and Kongo pressings still show ahead of it, and the look picker always offers it.
7. **Nobody else's screen guesses.** Only the owner's device knows whether a lossy copy is in a Color, so a friend's record sheet and the in-common line name no pressing for one.

**Changes:**
- `record-art/tiers.js`: `lossyVariant()`, `isPressingLuck()`; `selectVariant()` uses it for lossy. Jet's note no longer says a lossy file presses the same every time.
- `history/sessions.js`: `restorePressingLuck()`; a found lossy Color follows a chart change. `history/achievements.js`: a lossy album in a Color is a find.
- `sync/`: `earliestLuck()`, and the doc carries `pressingLuck`.
- `record-art/looks.js`, `social/screens/friend-store.js`: decisions 6 and 7.
- Tests: `lossy-colour.test.js` (new), `looks.test.js`, `pressings.test.js`.

**Preview focus (Ken):** open a library with MP3s: some records are in a Color, the same ones after closing and opening the app. Then add an MP3 album.

**Removes:** the rule that an MP3 is always Jet, and the picker's line that a lossless copy "would press in colour" for a record that already is.
