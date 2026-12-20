# 59 · Pressings to 250

**Goal:** a pressing chart of 250. The effects shelf grows from 58 to 142, the odds change so that a bigger shelf can still be seen in a real library, and two new sets that are earned by listening join the rares and zoetropes: 26 signs and 24 pressings drawn from Kongo cosmology.

Mockups Ken approved on Dec 20, 2026: 84 new effects (first 50, then 34 more to bring the chart to 200), the odds compared today and after, the 12 zodiac constellations, the 12 Chinese zodiac animals, Yin Yang and the Bagua, and the 24 Kongo pressings drawn from Fu-Kiau's *African Cosmology of the Bantu-Kongo*.

## The chart

| Set | Today | After | How it's had |
|---|---|---|---|
| Jet | 1 | 1 | every lossy record, and some others |
| Solids | 40 | 40 | drawn by format |
| Effects | 58 | 142 | drawn by format (PS1) |
| Rares | 8 | 8 | earned by listening |
| Zoetropes | 9 | 9 | earned by listening |
| Signs | 0 | 26 | earned by listening (PS2) |
| Kongo cosmology | 0 | 24 | earned by listening (PS3) |
| **Total** | **116** | **250** | |

One PR at a time, each waiting for Ken's merge.

## What was wrong with the odds

1. **The bands were a fixed split.** An effect's band was drawn 50% common, 35% uncommon, 15% scarce, whatever each band held. With 58 effects that was about right. With 142, the common band holds 58, so each common effect would have been drawn less often than each scarce one.
2. **Effects were rare on the two formats that can draw them.** Lossless drew an effect 10% of the time and hi-res 55%. With 142 effects, a library would need about 1,490 hi-res albums, or 8,250 lossless ones, before half the shelf had turned up.

## Decisions

1. **A band's share follows its size,** each pressing weighted by its band (`BAND_WEIGHT`: common 1, uncommon 0.85, scarce 0.7). A scarce pressing stays about 0.7 times as likely as a common one, however the shelf grows. Solids use the same rule.
2. **New mixes for the formats that can draw effects** (`TIER_MIX`):
   - Lossless: 55% solid, 35% effect, 10% Jet (was 75/10/15).
   - Hi-res: 77% effect, 20% solid, 3% Jet (was 55/40/5).
   - Lossy stays Jet only.
3. **The chart version goes 6 to 7,** so every lossless and hi-res record re-draws once, as at every earlier chart change. Records a person has re-pressed by hand keep their look.
4. **Six new techniques,** each with its own painter, painted per pixel at the marble sizes:
   - **Quad:** four quarters round the label, two inks in turn or four.
   - **Butterfly:** an ink blot mirrored across a line through the label, with a darker vein.
   - **Haze:** one colour at the label fading to another at the rim; two of the six are see-through and paint to PNG.
   - **Spiral:** two arms wound out from the label, a little under a turn.
   - **Corona:** a core inside the body, its edge sprayed with a third ink.
   - **Speckle split:** a split flecked all over with a third ink.
5. **52 new colourways of the existing techniques** (swirl, marble, splatter, smoke, cloud, galaxy, burst and the seams), in the shelf's own pigment palette. No name repeats across the chart; the new turquoise marble is Spiderweb Turquoise, since Turquoise is a solid.
6. **Signs and Kongo pressings are earned by listening,** like rares and zoetropes, and are never drawn from a file's format.

## What the odds come to

Simulated medians for half the effects shelf to have turned up:

| Library | Today, 58 effects | 142 effects, old odds | 142 effects, new odds |
|---|---|---|---|
| All hi-res | ~540 albums | ~1,490 | ~1,080 (even odds: ~1,040) |
| Half and half | ~840 | ~2,570 | ~1,400 |
| All lossless | ~2,780 | ~8,250 | ~2,300 |

## PS1: the 84 new effects and the new odds

**Changes:**
- `record-art/tiers.js`: 84 effects in `VARIANT_DEFS` (bands 58 common, 60 uncommon, 24 scarce across the shelf); `BAND_WEIGHT`, `bandShares()` and a size-weighted `pickBand()`; `TIER_MIX`, read by `selectVariantForTierKey()`; `CHART_VERSION` 7; a CSS fallback in `variantBackground()` for each new technique, used only with no canvas.
- `record-art/pressing-paint.js`: `paintQuad()`, `paintButterfly()` (`BUTTERFLY_EDGE`), `paintHaze()`, `paintSpiral()`, `paintCorona()`, `paintSpeckleSplit()` and a shared `paintFlecks()`; all six are in `PAINTERS` and painted per pixel; a see-through haze is kept clear.
- Tests: `tiers.test.js` (the chart of 199 today, weighted bands, the new mixes), `pressing-draw.test.js` and `co2-reink-pressings.test.js` (snapshots re-pinned under version 7), `cc6-pressing-key.test.js`, `chart-version.test.js` (a version 6 record re-draws), `pressing-paint.test.js` (every new painter, its sizes, its format and its fallback).

## PS2: the 26 signs (next)

The 12 zodiac constellations on a night sky tinted by the sign's element, the 12 Chinese zodiac animals as a gold seal on lacquer in the animal's fixed-element colour (the characters drawn as shapes, not from a font), Yin Yang as the taijitu, and the Bagua's Earlier Heaven trigrams in gold on red lacquer. Earned by listening.

## PS3: the 24 Kongo pressings (after)

Drawn from Fu-Kiau's *African Cosmology of the Bantu-Kongo*: the Dikenga cosmogram and its four moments (Musoni, Kala, Tukula, Luvemba), the creation pressings (Mbungi, Kalunga, Kimbwandende, Luku, Nza), the planets (Yankunzu, Yavemba, Mbengelele), the four V's (Vangama, Vaika, Vanga, Vunda) and the living world (Makuku, Nkisi, Nkata, Didi, the meeting, Ndozi, Dikanda). Earned by listening.
