# 84 · Poured and tie dye pressings (DP1)

Ken sent a photo of a record poured in two colors (Jan 2) and asked whether some pressings could look like it, "multi toned pressings". Ken then asked that none follow the photo's own pattern, asked for 15 more pours and 25 tie dyes, and from the page "Miziki tie dye and poured pressings" said "Build all 50".

**Read first:** `src/record-art/pressing-dye.js`, `drawFromShelf()` in `src/record-art/tiers.js`, `docs/76_PRESSINGS_388.md` (how the shelf grows).

## The chart

| Set | Before | After |
|---|---|---|
| Effects | 200 (86 common, 80 uncommon, 34 scarce) | 250 (108, 100, 42) |
| Everything else | 188 | 188 |
| **Total** | **388** | **438** |

## Decisions

1. **Two new techniques, both opaque.** A `pour` is a base color with one or two others lying in it. A `dye` is a cloth folded one way (`fold`: spiral, rings, rays, star, rows, knots or scrunch), dyed in its colors in order and opened out.
2. **No two records press alike,** as with every painted pressing: the album's own key seeds it. A pour also picks one of seven layouts (`POUR_LAYOUTS`). None is the photo's: one long bend round the label with an island across from it.
3. **A record only changes if it moves to one of the 50.** They carry `since: 9`, and `CHART_VERSION` goes 8 to 9. `shelfOf()` now takes a batch for each version that added some, newest first, each with its own slice of the album's hash (`BATCH_SALT`). Every pressing's chance is still what one draw over the whole shelf would give.
4. **The next time the chart grows,** give the new pressings their version in `since` and add a line to `BATCH_SALT` with a salt byte no other draw uses. Never change or reuse one.
5. **Painted from coarse grids.** These two need about a dozen layers of noise. The slow ones are worked out on a grid once and read between its points (`field()`, `polar()`), which brings a pour from about 400 ms to about 150 on the test machine, where a marble takes about 135.
6. **The shared painting parts moved** to `paint-kit.js`, so the new painters and `pressing-paint.js` don't import each other.

## What changes in a library

Over 50,000 made-up albums for each format, drawn by version 8 and by version 9:

| Format | Records that change once | Swap one older pressing for another |
|---|---|---|
| Lossy | 0% | 0 |
| Lossless | 7% | 0 |
| Hi-res | 15.5% | 0 |

That's one in five of the records in an Effect. Colors, metals, rares, zoetropes, signs and Kongo pressings don't change.

**Tests:** `pressing-dye.test.js` (every one paints, opaque, the same twice; a pour shows its base and every color in it on any record; a dye shows every dye), `pressing-draw.test.js` (each batch's odds), `chart-version.test.js` (a version 8 record keeps its pressing unless it draws a new one), and the two draw snapshots re-pinned.

**Preview focus (Ken):** Profile › Records › Pressings, the Effects row, in light and dark, and a few records that changed, in the player. Scrolling Pressings quickly for the first time after the update, since each is painted once.

**Removes:** nothing. The pressings are found where they already live, with no new control or screen.
