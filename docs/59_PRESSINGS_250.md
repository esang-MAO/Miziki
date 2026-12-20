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
| Signs | 0 | 26 | twelve play-throughs, picked by the release date (PS2) |
| Kongo cosmology | 0 | 24 | twelve play-throughs of an album in a genre made mostly by Black artists, one per album (PS3) |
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

## PS2: the 26 signs

Ken, Dec 20: an album earns its signs at twelve full play-throughs, and the release date picks which.

**Decisions:**
1. **Twelve full, in-order play-throughs** (`SIGN_PLAYS_TO_EARN`), the same session count the metals and the rare climb, read from the merged cross-device count when there is one. Signs have their own rung, so the rare pool and every rare already earned stay as they are.
2. **The release date picks the signs,** so the same record earns the same signs in every crate:
   - **The Chinese animal** from the release year. The year turns at the start of spring (Lichun, February 4), the boundary Chinese astrology uses, since the lunar new year moves; a date before February 4 takes the year before's animal, and a year alone is read as that year's. A January or February release tagged with only its year can land on the wrong animal.
   - **The constellation** as well, when the tags carry the month and day, by the tropical zodiac's dates (Aries from March 21, and so on).
   - **Yin Yang or the Bagua** instead, half and half by the album's hash, when there's no date at all.
3. **Nothing new is saved.** The signs are worked out from the session count and the tags each time, the way an album's metal is, so there's no new saved key, a history clear takes them away with the counts, and a backup brings them back.
4. **The full release date is read from the tags** (`details.releaseDate`, `'YYYY-MM-DD'` or `''`): ID3 `TDRC`, or `TYER` with `TDAT` (ID3v2.3), MP4 `©day`, Vorbis `DATE` and WAV `ICRD`. Until now only the year was kept. A library imported before this gets the date read from each stored file once, in the idle heal pass (`healReleaseDates()`), which waits while music plays. A date whose year disagrees with the track's year is left out, since the year was edited by hand.
5. **Each sign is its own look,** listed in the look picker under Signs: `constellation`, `animal` or `tao`. A sign shows ahead of a metal and behind a rare or zoetrope, the constellation first where an album has both, and the picker can switch to any of them. The share card paints the sign the platter shows.
6. **A Signs row on the pressing chart,** after Zoetropes, on the profile and on its share card.
7. **The characters are drawn as outlines,** not typed in a font, so they look the same on every device: traced from Noto Sans TC Bold (SIL Open Font License 1.1, `src/fonts/OFL-notosanstc.txt`) into `record-art/sign-glyphs.js`.

**Changes:**
- `record-art/signs.js` (new): `SIGN_PLAYS_TO_EARN`, `constellationFor()`, `animalFor()`, `albumReleaseDate()`, `signsForDate()`, `signsEarned()`, `albumSigns()`.
- `record-art/tiers.js`: the 26 sign definitions (family `sign`, no band), `SIGN_IDS`, `selectTaoVariant()` (its own hash salt), CSS fallbacks for the four sign patterns; signs are kept out of `SOLID_IDS`.
- `record-art/pressing-paint.js`: `paintConstellation()`, `paintSeal()`, `paintTaijitu()`, `paintBagua()`, painted per pixel at the marble sizes, all opaque.
- `record-art/sign-figures.js` and `record-art/sign-glyphs.js` (new, data only).
- `record-art/looks.js`: the sign looks in `availableLooks()`, `resolveLook()`, the picker and `discLook()` (`signId`).
- `library/tags/*`: `parseReleaseDate()` and `releaseDate`; `library/thumbs.js`: `healReleaseDates()`.
- `history/achievements.js`: `ownedSignPressingIds()`; `profile/records.js`, `profile/storefront.js`, `share/pressings-card.js`: the Signs row; `share/now-playing-card.js`, `library/artist-shelves.js`: a sign's disc and name.
- Tests: `signs.test.js` (new), and sign cases in `looks.test.js`, `pressing-paint.test.js`, `tags.test.js`, `heal-analysis.test.js`, `pressings.test.js` and `tiers.test.js`.

## PS3: the 24 Kongo pressings

Drawn from Kimbwandende Kia Bunseki Fu-Kiau's *African Cosmology of the Bantu-Kongo: Tying the Spiritual Knot, Principles of Life and Living*, under the book's own Kikongo names, and grouped as the book lays them out:

- **The cosmogram and its four suns:** Dikenga dia Kongo, with the Kalunga line between the living world and the spiritual world, and one pressing for each moment of the sun: Musoni (yellow, midnight, at the bottom), Kala (black, rising, on the right), Tukula (red, noon, at the top) and Luvemba (white, setting, on the left).
- **How the world began:** Mbungi (the emptiness), Kalunga (the fire-force), Kimbwandende (the storm of projectiles), Luku lwalamba Nzambi (the mass in fusion) and Nza (the world floating in the Kalunga waters).
- **Mapping the universe:** the green breathing planet, the gray cooling one and the red burning one.
- **The four Vees:** Vangama, Vaika, Vanga and Vunda, each a ring of seven Vs opening outward in its sun's colour, with its own mark.
- **Life and living:** Makuku Matatu (the three firestones), N'kisi, Nkata (the spiral coil), Didi (the seventh direction), the Meeting Vees, Ndozi (dreams) and N'kangi-dikanda (the clan's pattern of rings).

Each pressing's note puts the book's idea in a sentence.

**Decisions:**
1. **Only albums in genres made mostly by Black artists** earn one (Ken, Dec 20). It goes by the genre tag alone, never by who the artist is, read from any track's genre, subgenres included ("Gangsta Rap", "Neo-Soul", "Roots Reggae", "Jazz Fusion"), and ID3's old numbered genres for the same. The list (`isKongoGenre()`, `record-art/signs.js`): rap, hip-hop, trap, drill, crunk, bounce, R&B, soul, new jack swing, doo-wop, Motown, quiet storm, funk, go-go, gospel, spirituals, blues, boogie-woogie, ragtime, zydeco, jazz and bop, house (Ken asked for it), Jersey club, footwork and juke; reggae, dancehall, ska, rocksteady, dub, calypso, soca, zouk and kompa; anything Afro-, highlife, juju, fuji, soukous, Congolese rumba, ndombolo, makossa, bikutsi, mbalax, coupé-décalé, kwaito, amapiano, gqom, kizomba, semba, bongo flava, gengetone and "African"; and grime. Techno and disco began in Black communities but are mixed today, so they're left out.
2. **The same twelve play-throughs** that earn an album its signs earn such an album one Kongo pressing as well. A date can't pick a Kongo pressing, so the album's own hash does (its own salt byte), and the same record earns the same one in every crate. Like the signs, nothing is saved, so a corrected genre tag takes effect at once.
3. **One look, under Kongo** in the picker. It comes after the signs on the platter by default, ahead of a metal, and the picker can switch to it.
4. **A Kongo row on the pressing chart,** after Signs. With it the chart holds 250: Jet, 40 Colors, 142 Effects, 8 Rare, 9 Zoetropes, 26 Signs and 24 Kongo.
5. **One painter,** `paintKongo()`, draws each by its def's `kongo` name, ported from the mockup's drawing, with every fixed size scaled to the disc so each size draws the same picture. Painted at the marble sizes, all opaque. Ndozi's dream cloud is see-through, so it's laid over its own violet.

**Changes:**
- `record-art/tiers.js`: the 24 definitions (family `kongo`, no band), `KONGO_IDS`, `selectKongoVariant()`, a CSS fallback; Kongo kept out of `SOLID_IDS`.
- `record-art/pressing-paint.js`: `paintKongo()`, `KONGO_SUNS`, `KONGO_NAMES`.
- `record-art/signs.js`: `isKongoGenre()`, `albumIsKongoGenre()`, `albumKongo()`; `record-art/looks.js`: the `kongo` look.
- `history/achievements.js`: `ownedKongoPressingIds()`; `profile/records.js`, `profile/storefront.js`, `share/pressings-card.js`: the Kongo row; `share/now-playing-card.js`: the Kongo disc on the card.
- Tests: Kongo cases in `signs.test.js`, `looks.test.js`, `pressing-paint.test.js`, `pressings.test.js` and `tiers.test.js` (the chart of 250).
