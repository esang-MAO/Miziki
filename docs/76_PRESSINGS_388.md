# 76 · Pressings to 388

**Goal:** more Colors and Effects to find, without reshuffling the records people already have. Colors (the solids) grow from 40 to 120 and Effects from 142 to 200.

Ken, Dec 29, 2026, after two mockups drawn with the app's own painters: the 80 new Colors ("These look good") and the 58 new Effects. He asked for Effects to come to 200.

## The chart

| Set | Before | After | How it's had |
|---|---|---|---|
| Jet | 1 | 1 | every lossy record, and some others |
| Solids | 40 | 120 | drawn by format |
| Effects | 142 | 200 | drawn by format |
| Rares, zoetropes, signs, Kongo | 67 | 67 | earned by listening |
| **Total** | **250** | **388** | |

## Decisions

1. **The nine color families stay.** Each family's new Colors come after its older ones, so the chart on the Pressings screen still reads in family order. Of the 80, 40 are common, 28 uncommon and 12 scarce, and 19 are see-through.
2. **New Colors sit apart from each other and from the older ones.** Compared as they show on the dark and the light background, the 14 closest pairs on the shelf are all among the first 40. None could pass for Jet or for the amber label.
3. **The Effects go to the techniques with the fewest.** Target +7, Core, Spiral and Speckle split +6 each, Ring +5, Quad, Butterfly, Haze and Corona +4 each, and two each for Smoke, Galaxy, Burst, Cloud, Tri-split and Pinwheel. Every technique now has at least nine. Most use the new Colors as inks. No new painter.
4. **The odds don't change.** `TIER_MIX` and `BAND_WEIGHT` are as PS1 left them (docs/59_PRESSINGS_250.md), and lossy is still always Jet.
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

**Not in this step:** a chance of a Color for lossy albums. That's its own PR.
