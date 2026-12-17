# 49 · Pressings: repaint the 60 that still look flat

After plan 48, the splatters and marbles are painted, but 60 other pressings are still drawn with plain CSS: straight stripes, colour wheels, fixed dots and perfect circles. Beside the painted ones they look unfinished. This plan paints them too, in their own colours, each album with its own pattern, as the Dec 17 pressings mockup shows. The other 56 pressings stay as they are.

Written Dec 17 from a clone at `6545682`. Line numbers are from that commit, so re-find them before editing.

RP1 adds the effect-to-marble mapping that RP4 and RP5 reuse, so it goes first. RP2 and RP3 add their own painters and can follow in any order, but run as listed. The steps run in order, one PR each.

---

## Decisions

From Ken (Dec 17), on Claude's Dec 17 mockup, "Miziki pressings, today and repainted":

1. **The 25 effects get repainted** ("these look good", then "Write the plan"): the 8 swirls, 4 smokes, 4 clouds, 4 galaxies and 4 bursts, and the rare Aurora, each in its own colours.
2. **The rest of the shelf got a second look, and 35 more get repainted** ("Give all the other pressings get another look/once over as well", then "Write the plan"): the 6 splits, 3 tri-splits and 4 pinwheels; the 3 rings, 2 cores and the target; the 12 see-through solids; and the rares Glow, Liquid filled, Black ice and Nychthemeron.
3. **The other 56 stay as they are:** the 28 opaque solids and Jet, the 9 zoetropes, Picture disc and Ultra clear (both show the cover art), and the 16 splatters and marbles from plan 48.

Proposed by Claude (Dec 17); Ken confirms them by merging this plan:

4. **Each look is the mockup's.**
   - Swirl: the second ink folded through the first as clouds and veins, on the marble painter.
   - Smoke: a see-through haze of the smoke's tones and its drift colour.
   - Cloud: soft islands of the ink on a see-through body.
   - Galaxy: a deep cloudy swirl of its two tones with a field of small stars in its speck colours, a few of them brighter.
   - Burst: streaks of ink pushed out from the label, tapering and fading toward the rim.
   - Aurora: its two colours drifting through a clear body.
   - Split, tri-split and pinwheel: the colours meet on a line that wanders a little and blends slightly; pinwheel blades curve.
   - Ring, core and target: the edge between the colours is slightly uneven and soft. The target shows all three of its bands (today the third falls outside the disc).
   - See-through solids: a clear body, lighter where light comes through and with gentle changes in depth.
   - Glow: a soft phosphor bloom. Liquid filled: a band of liquid with a wavy waterline and a few bubbles. Black ice: the jet core's edge turns to smoke where it meets the clear band. Nychthemeron: the see-through look, in powder blue by day and indigo after sundown.
5. **Same rules as plan 48.** The pattern is seeded from `pressingKey()` on the platter, the album key for rares, and the pressing's own name where no album is known (chips, badges, the storefront). It is painted once per pressing, seed and size and cached. With no canvas, today's CSS is the fallback. Only the colour is painted; the label, grooves and sheen stay on top.
6. **See-through pressings are really see-through.** Smoke, cloud, Aurora, the see-through solids, Glow, Liquid filled, Black ice and Nychthemeron are painted to a PNG with a clear or partly clear body, as Moonstone is, so the platter shows through. Everything else stays a JPEG.
7. **Nychthemeron caches day and night apart.** Its cache key includes the phase, so the platter shows the right one whenever the disc is drawn. When the disc redraws stays as it is today.
8. **Only the see-through solids among the solids get painted.** `paints()` is true for a solid only when its finish is translucent; the opaque solids and Jet keep their CSS.
9. **No pressing ids change,** so nothing in anyone's collection, chart or found log moves, and `CHART_VERSION` stays 6.
10. **The share card follows.** Its chip and disc use the painted pressing for every pattern that paints. In the half disc, a split, tri-split or pinwheel is painted with its seams turned to run across, so both colours show on the visible left side, as today's half split does.
11. **The splatter notes match the streaks.** Four still say "spots" and the fifth reads oddly. New notes:
    - Mauve Measles: "Purple streaks fanning out across a pale field."
    - Soot: "Black streaks fanning out across chalk."
    - Verdigris on Jet: "Sea-glass green streaks fanning out across jet."
    - Coral on Teal: "Warm coral streaks fanning out across blue-green."
    - Ember: "Gold streaks fanning out across deep red, like sparks from coal."
12. **Sizes stay plan 48's.** A per-pixel painter uses the marble sizes (512 large, 160 small); the streak painters (burst) use the splatter sizes (768 and 192).

---

## What's there today

- `variantBackground(def, format, seed, size)` (`src/record-art/tiers.js` 594) returns a CSS background per pattern. The cases are `split` 610, `swirl` 616, `ring` 649, `smoke` 653, `glow` 668, `liquid` 670, `tri-split` 684, `pinwheel` 689, `target` 696, `core` 705, `galaxy` 711, `burst` 727, `cloud` 735, `aurora` 750, `black-ice` 759, `nychthemeron` 768, and `default` (solid). Only `splatter` (624) and `marble` (636) ask `pressingImage()` first.
- CSS radial stops in these cases are percentages of the distance to the box's corner, so anything past about 70% falls outside the round disc. That is why the target shows two of its three bands and the solids' rim colour never shows.
- `src/record-art/pressing-paint.js` holds `mulberry32`, `seedFrom`, `mixHex`, `softDab` (private), `paintSplatter`, `makeNoise`, `fbm`, `parseColor`, `marbleInks`, `marbleIsClear`, `paintMarble`, `PRESSING_SIZES`, `MARBLE_SIZES` (283), `PAINTERS` (287, splatter and marble), `paintedCanvas`, `paints` (316) and `pressingImage` (cache key at 326).
- Callers: `src/record-art/looks.js` (276 rares with the album key, 322 every file-drawn pressing with `pressingKey()`), `src/ui/house-sleeve.js` 79, `src/profile/records.js` 63, `src/profile/badges.js` 9, `src/profile/storefront.js` 1238, `src/record-art/peek.js` 19–21. Ultra clear and Picture disc are drawn from the cover art in `looks.js` (270) and never reach the painter.
- The share card: `fillVariantSwatch()` (`src/share/styles.js` 102) asks `paints()` first; `fillShareDisc()` (253) checks `split` (275, 281) and `swirl` (284) before it asks `paints()` (288), so those two would never reach the painter without a change.
- The pressings: swirls 241–244 and 257–260, splits 245–247 and 261–263, smokes 254–255 and 269–270, rings 256 and 271–272, tri-splits 282–284, pinwheels 285–288, target 289, cores 290–291, galaxies 292–295, bursts 296–299, clouds 300–303, Jet at 191, the solids 199–238, and the rares 323–354. Splatter notes are at 251–253 and 267–268.

---

## RP1: swirl, smoke, cloud, galaxy and Aurora

**Read first:** `src/record-art/pressing-paint.js` whole; `tiers.js` `variantBackground()`; `src/share/styles.js` `fillShareDisc()`.

**Changes:**
- In `pressing-paint.js`, `effectMarble(def)`: turns a swirl, smoke, cloud, galaxy or Aurora def into the marble def `paintMarble()` already takes (body, rim and `swirlInks`), with the mockup's inks (decision 4). Smoke, cloud and Aurora get a partly clear body (decision 6).
- `paintStars(ctx, def, size, seed)` for the galaxy's stars, drawn over its swirl from the same seed: about 190 small dots in its speck colours, a few larger with a soft glow.
- `PAINTERS` gains `swirl`, `smoke`, `cloud`, `galaxy` and `aurora`. `pressingImage()` uses the marble sizes for them and a PNG wherever the body is clear.
- The five `variantBackground()` cases ask `pressingImage()` first, as `marble` does, and keep their CSS as the fallback.
- `fillShareDisc()` asks `paints()` before its `swirl` case, which stays only as the no-canvas fallback.

**Tests (Claude runs):** every pressing of the five kinds paints without error; the same seed gives the same pixels and two seeds differ; smoke, cloud and Aurora keep clear pixels and swirl and galaxy have none; with no canvas `variantBackground()` returns today's CSS; the cache key and size are as for a marble.

**Preview focus (Ken runs):** on iPhone, open the profile's pressing chart and look at the swirl, smoke, cloud and galaxy chips, then play a swirl record and a galaxy record and compare them with the mockup. Check that the crate scrolls as smoothly as before.

**Removes:** the striped swirl and smoke, the four-blob cloud, the galaxy's colour wheel and seven dots, and Aurora's wedges, except as the no-canvas fallback.

**Not in this step:** burst, the seams, the solids and the other rares.

- Built: `effectMarble(def)` in `pressing-paint.js` turns each of the five kinds into a marble def with the mockup's inks, and the `PAINTERS` entries paint it with `paintMarble()`; a galaxy then gets `paintStars()`, seeded from the album seed plus 99 so the stars don't follow the swirl. `perPixel()` puts all six per-pixel kinds on the marble sizes and the share card's 640 cap, and `isClear()` sends smoke, cloud and Aurora to a PNG. In `fillShareDisc()` the painter branch now comes before the swirl's colour wheel, which only draws when there is no canvas. Aurora is a rare, so its share card still shows the cover art, as before.

---

## RP2: streaked bursts, and the splatter notes

**Read first:** `paintSplatter()` and `softDab()`; `tiers.js` `case 'burst'` and the splatter defs.

**Changes:**
- `paintBurst(ctx, def, size, seed)` in `pressing-paint.js`: rays of soft dabs from just outside the label, longer than a splatter's streaks and with fewer gaps, each narrowing toward the rim, in three passes (wide soft, main, fine), then a soft fade into the base and the rim (decision 4). It reuses `softDab()`.
- `PAINTERS.burst`, with the splatter sizes and a JPEG (decision 12). `case 'burst'` asks `pressingImage()` first.
- The five splatter notes as in decision 11.

**Tests (Claude runs):** every burst paints without error; seeds give the same and different pictures as for splatters; no-canvas fallback; the five notes no longer say "spots".

**Preview focus (Ken runs):** on iPhone, play a burst record (Vermilion or Cobalt Burst) and read a splatter's note in its sleeve or chip.

**Removes:** the hard-spoked burst, except as the no-canvas fallback.

**Not in this step:** the seams.

- Built: `paintBurst()` in `pressing-paint.js`, the mockup's rays on `softDab()`: 40 wide soft rays, 150 main and 60 fine, each starting just outside the label, narrowing and fading as it goes, with a gap in about one dab in fourteen, then a fade back into the base from 62% out and the rim colour at the edge. Bursts use the splatter sizes and a JPEG. The share card already asked the painter before its fallbacks for a burst, so it needed no change. The five splatter notes are decision 11's.

---

## RP3: splits, pinwheels, rings and the target

**Read first:** `paintMarble()`'s per-pixel loop and soft rim; `tiers.js` cases `split`, `tri-split`, `pinwheel`, `ring`, `core` and `target`; `styles.js` `fillShareDisc()`'s split cases.

**Changes:**
- `paintZones(ctx, def, size, seed, opts)` in `pressing-paint.js`, per pixel, with the same soft rim as `paintMarble()`:
  - Split: two seams across the disc, at a seeded angle, each wandering a little with the radius.
  - Tri-split: two seams across, three bands, wandering along their length.
  - Pinwheel: six seams, each curving out from the label and wandering a little.
  - Ring (inner colour to about half the radius) and core (to about 0.8): one round seam whose radius wanders gently around the disc.
  - Target: three ink bands at about 0.42–0.50, 0.60–0.68 and 0.79–0.87 of the radius on the base, wandering together.
  - Every seam blends over about 3% of the radius, with a little noise near the line so the inks bleed slightly.
- `opts.across` turns a split, tri-split or pinwheel's seams to run across rather than at the seeded angle, for the share card's half disc (decision 10). `paintedCanvas()` passes it through.
- `PAINTERS` gains the six patterns at the marble sizes; all are JPEGs. Their `variantBackground()` cases ask `pressingImage()` first.
- `fillShareDisc()` asks `paints()` before its split cases, passing `across` for the half disc, and `fillVariantSwatch()` already asks first.

**Tests (Claude runs):** every pressing of the six kinds paints without error; seeds as before; a split painted with `across` has both inks in its left half; a target has three ink bands along any radius; no-canvas fallback.

**Preview focus (Ken runs):** on iPhone, play a split (Jet & Bone), a pinwheel and a ring, and make a share card for the split to check both colours show.

**Removes:** the ruler-straight seams and perfect circles, except as the no-canvas fallback.

**Not in this step:** the solids.

- Built: `paintZones()` in `pressing-paint.js` paints all six kinds pixel by pixel. Splits and pinwheels follow seams that wander with the noise field (pinwheels also curl outward), tri-splits have two wobbling boundaries, and rings, cores and the target have wobbling edges; `TARGET_BANDS` holds the target's three bands. `seamMix()` softens every seam with a little grain, and a pixel takes the ink of the zone whose seam it last passed going round, so no stray line shows where a seam crosses the zero angle. The six kinds use the marble sizes and a JPEG. `paintedCanvas()` passes an `across` option through, and the share card's half disc uses it so a split, tri-split or pinwheel shows every ink. The painter branch now comes first in `fillShareDisc()`.

---

## RP4: see-through solids and Nychthemeron

**Read first:** `tiers.js` solids (199–238) and `default:` and `case 'nychthemeron'`; `paints()` and the cache key in `pressingImage()`.

**Changes:**
- `paintClearSolid(ctx, colors, size, seed)`: the marble painter with a partly clear body in the solid's own body colour, a soft cloud of its lighter ring colour and one of its rim colour, as in the mockup (decision 4).
- `paints()` is true for a solid only when its finish is translucent (decision 8). `PAINTERS.solid` and `PAINTERS.nychthemeron` use it, at the marble sizes, as PNGs.
- `default:` (solid) and `case 'nychthemeron'` ask `pressingImage()` first. Nychthemeron paints `def.colors` by day and `def.night` after sundown, and its cache key adds `day` or `night` (decision 7).

**Tests (Claude runs):** the 12 see-through solids paint with clear pixels; the 28 opaque solids and Jet don't paint and keep today's CSS; Nychthemeron gives different images by day and by night and each is cached apart.

**Preview focus (Ken runs):** on iPhone, play a record on Rose, Emerald or Cobalt and check the platter shows through a little. If you have Nychthemeron, look before and after sundown.

**Removes:** the flat fill for the see-through solids, except as the no-canvas fallback.

**Not in this step:** Glow, Liquid filled and Black ice.

- Built: `clearSolidMarble(def, night)` in `pressing-paint.js` turns a see-through solid, or Nychthemeron, into a marble def with a body at 80% of its own body colour, one soft cloud of its ring colour and one of its rim colour, as in the mockup, and the `PAINTERS` entries for `solid` and `nychthemeron` paint it with `paintMarble()`. `paints()` is true for a solid only when it is translucent, so the 28 opaque solids and Jet keep their flat fill. Both kinds use the marble sizes and a PNG. `pressingImage()` takes an `opts` argument and passes it to the painter; for Nychthemeron, `variantBackground()` passes `{ night }` from the same day-arc phase as before, and the cache key ends in `day` or `night`. The share card paints a see-through solid too; Nychthemeron is a rare, so its share card shows the cover art, as before.

---

## RP5: Glow, Liquid filled and Black ice

**Read first:** `tiers.js` rares (323–354) and their cases; `looks.js` 262–279.

**Changes:**
- `paintGlow()`: the marble painter with a partly clear pale-green body, its light green as a soft cloud, a faint white bloom and faint darker veins.
- `paintLiquid()`: a clear body with a sealed band from about half the radius to near the rim, a seeded waterline that wavers, the drift greens deepening below it, a bright line along the waterline and about 26 small bubbles.
- `paintBlackIce()`: the jet core to about 0.79 of the radius, its edge wandering and breaking into smoke over the clear band.
- `PAINTERS` gains `glow`, `liquid` and `black-ice`, at the marble sizes, as PNGs. Their cases ask `pressingImage()` first. They are rares, so they're seeded from the album key, as Moonstone is.

**Tests (Claude runs):** each paints with clear pixels where the mockup is clear; seeds as before; no-canvas fallback.

**Preview focus (Ken runs):** on iPhone, if a record of yours has one of these rares, play it and check how it looks on the platter. Otherwise the mockup shows the same drawings.

**Removes:** the three flat gradients, except as the no-canvas fallback.

**Not in this step:** anything else.

- Built: `glowMarble(def)` in `pressing-paint.js` gives Glow the marble painter with a body at 88% of its middle green, a soft cloud of its light green, a faint white bloom and faint veins of its rim green. `paintLiquid()` and `paintBlackIce()` are the mockup's, line for line: the sealed band is `LIQUID_BAND` (0.5 to 0.95 of the radius) and the jet edge is `BLACK_ICE_EDGE` (0.79). `paintPixels()` takes a `clearOutside` flag so both stay clear past the disc. All three use the marble sizes and a PNG, and their cases in `variantBackground()` ask `pressingImage()` first. `looks.js` already passes the album key for a rare, so they are seeded as Moonstone is. Rares show the cover art on the share card, so it needed no change.

---

## After

All five steps were built on Dec 17: RP1 in #568, RP2 in #569, RP3 in #570, RP4 in #571 and RP5 in the PR that adds this section. The 60 pressings are painted, each in its own colours and seeded by album, and the other 56 are unchanged.

What changed from the plan:
- **RP3, the seams:** the mockup chose a pixel's zone by the first seam at or after it, which left a thin stray line where a seam crossed the zero angle. A pixel now takes the zone whose seam it last passed going round the disc.
- **Share card for rares:** Aurora, Glow, Liquid filled, Black ice and Nychthemeron are rares, so their share card shows the cover art, as before. Decision 10 applies to the other 55 painted pressings.
- **RP5, Liquid filled's bubbles:** they are drawn with canvas strokes after the pixels, so a canvas without `arc()` (only the unit tests' fake) gets the liquid with no bubbles.

What reached the iPhone broken: nothing reported as of Dec 17.

Not caused by this plan, but seen while it ran: the e2e smoke test timed out on every PR from #567 on, while it waited for the import note, after the CI runner image changed. "Workers Builds: miziki" fails on PR branches and passes on main.
