# 48 · Pressings: streaked splatters, swirled marbles, livelier zoetropes, easier unlocks

Splatter pressings today are 16 round dots on a flat colour, and marble pressings are straight diagonal stripes. This plan redraws both from Ken's photos: soft streaks of colour fanning out from the label, and marble that swirls in clouds and veins, each album with its own pattern. It adds four new marbles, redraws four zoetropes whose motion is hard to see, puts the record's grooves and light back over every zoetrope, and makes the metals, rare pressings and zoetropes about a third easier to earn.

Written Dec 16 from a clone at `2768b33`. Line numbers are from that commit, so re-find them before editing.

PX1 stands alone and is the smallest, so it goes first. PX2 adds the painter that PX3 reuses, so PX2 comes before PX3. PX4 and PX5 are independent of the rest. The steps run in order, one PR each.

---

## Decisions

From Ken (Dec 16), on Claude's Dec 16 pressings mockup:

1. **Splatters look like Ken's photo** ("Want to redesign aspects of the pressings. Would like the splatters to look similar to this", with a photo of a white record with pink and red streaks fanning out from the label). All five splatter pressings (Mauve Measles, Soot, Verdigris on Jet, Coral on Teal, Ember) keep their own colours and take the new look.
2. **Four new marbled pressings from Ken's photos** ("And introduce Marbled designs such as these:", with four photos): Lavender Marble (lavender with white veins), Creamsicle (cream with orange and teal wisps), Oxblood Smoke (dusky red-grey with dark streaks and red flecks) and Storm Grey (smoky grey with black clouds).
3. **All seven existing marbles swirl too** ("Swirl all seven"): Lapis, Malachite, Serpentine, Rhodonite, Jasper, Sodalite and the rare Moonstone, each in its own colours.
4. **All the zoetrope changes go in** ("Add them to the plan"): Lotus, Lantern, Starseed and Ember are redrawn, and all nine get the record's grooves and light.
5. **Unlocks get about a third easier** ("I'd like to make it a little easier to unlock these, as well as the bronze, silver, gold, platinum, and rare picture pressings", then "About a third less"): Bronze 5 play-throughs (from 8), Silver 10 (15), Gold 18 (25), Platinum 28 (40), Rare 35 (50), and a zoetrope after full play-throughs on 7 different days (10).

Proposed by Claude (Dec 16); Ken confirms them by merging this plan:

6. **What counts as a play-through doesn't change:** the whole album, in order, with no skips, shuffle off, as today. Only the numbers move. A zoetrope still counts one play-through per day, so it still can't be earned in a single sitting and stays the slower kind, as Ken asked on Oct 26.
7. **Records already past a new number move up straight away.** A metal is worked out from the play count every time, so it changes as soon as PX1 lands. Rare and zoetrope unlocks are only checked when a play-through finishes, so PX1 also checks every album once at launch and unlocks the ones already past 35 play-throughs or 7 days. The reveal stays silent, as it is today.
8. **Every album gets its own splatter and marble,** the same on every device. The pattern is seeded from the same artist-and-album key that already picks the pressing (`pressingKey()`), and from the album key for the rare Moonstone (`variantHashKey()`, as rares use today). Where no album is known (the pressing chart's chips, badges, the storefront), the seed is the pressing's own id, so each kind has one fixed picture there.
9. **Drawn once, then cached.** The splatter and marble are drawn to a canvas per album and size, kept as an image in memory and used as the CSS background, as the zoetropes' SVGs are. Two sizes: large (the platter, the gatefold sleeve, the share card) and small (the crate, chips, badges). Where there's no canvas (the unit tests), today's CSS gradient is used.
10. **The colour starts just outside the label,** like a real pressing, and the rim, grooves and sheen stay as they are, layered on top by `.disc::before`.
11. **The new marbles are ordinary effect pressings,** found in the file-drawn effects shelf like today's marbles, not rares. Lavender Marble and Creamsicle are uncommon, and Oxblood Smoke and Storm Grey are scarce, the same mix as today's six (three uncommon, three scarce).
12. **Adding four marbles re-draws some records' pressings.** A pressing is picked by its place in its band's list, so a longer list moves some uncommon and scarce effect records to a different pressing. As when the effects shelf grew before, `CHART_VERSION` goes up (5 to 6) and `migrateChartVersion()` re-draws them once at launch. Lossy (Jet) and solid records don't change.
13. **The zoetrope redraws keep each design's idea and colours.** Lotus's buds close almost shut and open into full bloom; Lantern's scattered dots become paper lanterns that float out from the label, sway and fade at the rim; Starseed's star reaches further, with a field of small fixed stars behind it and sparks flaring between its points; Ember's flames are taller and its sparks are big enough to follow. The LP, 45 and 7″ versions all change. The other five designs stay byte-for-byte the same.
14. **The zoetrope's grooves and light stay still while the art steps.** They sit over the stepping ring, so they don't stutter with it, the way light on a real turntable stays put. They show only while a zoetrope's ring is on.

---

## What's there today

- `variantBackground(def, format)` (`src/record-art/tiers.js` 563) returns a CSS background per pattern. `case 'splatter'` (593) is 16 round radial-gradient dots over a flat base; `case 'marble'` (603) is a 62deg repeating stripe over the body with an optional two flecks. Moonstone (315) reuses the marble case with a translucent body.
- Its callers: `src/record-art/looks.js` (254, 270, 312, 359, the platter), `src/record-art/peek.js` (19–21), `src/ui/house-sleeve.js` 79, `src/profile/records.js` 63, `src/profile/badges.js` 9, `src/profile/storefront.js` 1020. Only `looks.js` knows the album; the others pass a pressing alone.
- The share card draws its own canvas versions: `fillVariantSwatch()` (`src/share/styles.js` ~102, splatter at 115) for the small chips and the full share disc (~268, splatter at 277). Marble falls through to `shareSwatchGradient()`.
- The splatter pressings are at `tiers.js` 243–245 and 259–260, the marbles at 240–242, 256–258 and 315. `CHART_VERSION` is 5 (179); `migrateChartVersion()` is in `src/history/sessions.js` 464.
- Metals: `ALBUM_METAL_THRESHOLDS` (`src/record-art/metals.js` 12) is 40/25/15/8, read by `albumMetalFor()` (54) from the lossy-only counter, or from the merged cross-device counter when there is one. A friend's view works out the metal in their own app from the same counts.
- Rare: `checkRareUnlock()` (`sessions.js` 306) unlocks at `sessionCounts >= 50`, only after a play-through. Zoetrope: `checkZoetropeUnlock()` (323) at `ZOETROPE_DAYS_TO_EARN` (55, now 10) different days, also only after a play-through, and only while the Settings switch is on. `restoreSessions()` (513) loads both maps.
- `tests/unit/earning-thresholds.snap.json` freezes `ZOETROPE_DAYS_TO_EARN` (CI fails until the snapshot is updated on purpose); `tests/unit/metals.test.js` covers the metal ladder.
- Zoetropes: nine designs, each as `src/record-art/zoetropes/<name>_disc_{lp,45,7in}.svg`, generated by `docs/design/sizes-zoetropes/zoetropes/gen.py` (which writes `<name>_lp.svg`, `<name>_45.svg`, `<name>_7in_45.svg`). Ember's id is `'ember-zoetrope'`.
- On the platter, `#discZoetropeRing` (`miziki.html` 964, `.disc-zoetrope-ring` in `src/styles/02-stage-platter.css` 178) shows the same SVG a second time, masked to the band outside the label, and steps it one frame at a time (`player/clock.js`, `record-art/zoetrope-motion.js`). It sits above `#disc` (915), so it covers `.disc::before`'s grooves and sheen (52). `.disc-metal-light` (965) and the still `.disc-light-band` (973) sit above it.

---

## PX1: unlocks a third easier

**Read first:** `src/record-art/metals.js` top block and `albumMetalFor()`; `src/history/sessions.js` `ZOETROPE_DAYS_TO_EARN`, `checkRareUnlock()`, `checkZoetropeUnlock()`, `restoreSessions()`; `tests/unit/earning-thresholds.test.js`; `tests/unit/metals.test.js`.

**Changes:**
- `ALBUM_METAL_THRESHOLDS` becomes platinum 28, gold 18, silver 10, bronze 5 (decision 5).
- A named `RARE_SESSIONS_TO_EARN = 35` replaces the bare 50 in `checkRareUnlock()`, beside `ZOETROPE_DAYS_TO_EARN`, which becomes 7. Add `RARE_SESSIONS_TO_EARN` to the snapshot and update both values there.
- A one-time catch-up after `restoreSessions()` loads the maps: every album with `sessionCounts >= 35` and no rare yet unlocks one, and, while zoetropes are on, every album with 7 or more recorded days and no zoetrope unlocks one (decision 7). No toast or badge.
- Update the comments that quote the old numbers (`sessions.js` 305, `state.js` 179, `metals.js`).
- Built: the catch-up is `catchUpUnlocks()`, run at every launch rather than once, since a second run changes nothing and a later launch with the zoetrope switch back on then catches up too. The Settings description for zoetropes said "on 10 different days" and now says 7, with a unit test that keeps it equal to `ZOETROPE_DAYS_TO_EARN`.

**Tests (Claude runs):** each metal at its new number and one below it; rare at 34 and 35 play-throughs; zoetrope at 6 and 7 days; the catch-up unlocks an album already past each bar, leaves one below it alone, and gives no zoetrope while the Settings switch is off; the snapshot test passes with the new values.

**Preview focus (Ken runs):** on iPhone, open the crate and the profile's pressing chart and check that albums you've played 5 or more times show at least Bronze. Play a record through and check it still counts.

**Removes:** nothing; only the numbers change.

**Not in this step:** any pressing's look.

---

## PX2: streaked splatters

**Read first:** `src/record-art/tiers.js` `variantBackground()` and its callers listed above; `src/record-art/looks.js` around 254–320; `src/share/styles.js` `fillVariantSwatch()` and the share disc; `src/library/thumbs.js` (an existing canvas-to-image cache).

**Changes:**
- A new `src/record-art/pressing-paint.js`: a seeded random source (mulberry32), `paintSplatter(ctx, def, size, seed)`, and `pressingImage(def, seed, size)` that draws to a canvas once and returns a cached image URL, keyed by pressing, seed and size (decision 9). A small cache limit (about 80 entries) so a long crate scroll can't grow it without end.
- The splatter is the mockup's: chains of soft ellipse dabs along rays from the label to the rim, in three passes (wide soft, main, fine), in shades of the ink, with gaps where the base shows through (decisions 1 and 10).
- `variantBackground(def, format, seed)`: a new optional third argument. For `'splatter'`, when a canvas is available, it returns `url(...) center/cover` from `pressingImage()`; with no canvas it returns today's dots. The seed defaults to the pressing's id (decision 8).
- `looks.js` passes `pressingKey(t)` as the seed for the platter and the gatefold sleeve. The crate's records pass their album's key too. Chips, badges and the storefront pass nothing.
- The share card draws the splatter with the same `paintSplatter()` in place of its dots, in both the chip and the full disc.

**Tests (Claude runs):** the same album and size give the same image twice, and two albums give different ones; with no canvas, `variantBackground()` returns today's gradient; the cache stops at its limit; every splatter pressing paints without error.

**Preview focus (Ken runs):** on iPhone, find a splatter record in the crate (Soot or Coral on Teal), play it, and compare the platter with your photo. Check that the crate scrolls as smoothly as before, and make a share card for it.

- Built: soft dabs use the canvas shadow (the shape drawn off to one side, only its blurred shadow landing on the disc), since a canvas `filter` is newer on Safari. The image is a JPEG data URL: every splatter is opaque and the disc is round. Large is 768 px and small 192 px. `discLook(t, forceLook, size)` takes the size; the artist page's and the storefront's small discs pass `'small'`, everything else is large.

**Removes:** the 16-dot splatter, except as the no-canvas fallback.

**Not in this step:** marble.

---

## PX3: swirled marbles, and four new ones

**Read first:** `src/record-art/pressing-paint.js` from PX2; `tiers.js` marble entries and `case 'marble'`; `CHART_VERSION` and its comment; `src/history/sessions.js` `migrateChartVersion()`.

**Changes:**
- `paintMarble(ctx, def, size, seed)` in `pressing-paint.js`: the mockup's swirl, 3D value noise with the angle wrapped so the swirl follows the turn, a domain warp, and the vein colour inked as soft clouds and thin veins. Optional flecks as small scattered dots (Lapis keeps its gold, Oxblood Smoke gets red). A soft rim, not a dark ring. `case 'marble'` uses it as PX2's splatter does, keeping the stripes as the no-canvas fallback.
- Moonstone keeps its clear body: the painter leaves the body translucent and inks only the veins, so the art behind still shows.
- Each marble's def gets a `swirl` setting (`'cloud'` or `'vein'`) so each stone can lean one way, set from the mockup.
- Four new entries in `VARIANT_DEFS` with names, notes, colours from the photos, and bands per decision 11. Ids: `'lavender-marble'`, `creamsicle`, `'oxblood-smoke'`, `'storm-grey'`.
- `CHART_VERSION` 5 to 6, with a comment entry (decision 12).
- The share card's marble uses `paintMarble()`.
- Built: `paintMarble()` and its noise in `pressing-paint.js`, with `marbleInks()` building each stone's inks from its body, veins, rim, flecks and `swirl` (Serpentine leans to clouds, the other six to veins), and the four new marbles listing their mockup inks in `swirlInks`. A marble is painted per pixel, so it is cached at 512 (large) and 160 (small) rather than the splatter's 768 and 192; at 512 one took about 0.15 s in the test engine. Moonstone is painted to a PNG so its body stays clear; the others are JPEGs. The rare Moonstone is seeded from the album key in `discLook()`. The share card's chips and disc paint marbles through `paintedCanvas()`, capped at 640. Snapshot tests for the fixed draws moved only uncommon and scarce effect entries, as decision 12 expected.

**Tests (Claude runs):** every marble, old and new, paints without error and Moonstone keeps transparent pixels; the four new ids are in the effects shelf at their bands and nowhere else; a collection record stamped version 5 is re-drawn once and a version 6 record isn't; the found log follows a changed pressing, as it does today.

**Preview focus (Ken runs):** on iPhone, open the profile's pressing chart and look at the marble chips, then play a marble record (Lapis or Jasper) and watch the swirl turn. Check whether any record you know changed pressing.

**Removes:** the striped marble, except as the no-canvas fallback.

**Not in this step:** zoetropes.

---

## PX4: four zoetropes redrawn

**Read first:** `docs/design/sizes-zoetropes/zoetropes/gen.py`; `src/record-art/zoetropes/`; `src/record-art/zoetrope-motion.js`.

**Changes:**
- In `gen.py`, new `lotus()`, `lantern()` (with a `lantern_shape()` helper), `starseed()` and `ember()` as in the mockup (decision 13). Each still follows the file's own rule: an element's frame comes from `frames()`, and fixed decoration only uses counts that are whole multiples of the frame count, so stepping never shows on it.
- Run it for LP (12 frames), 45 (16) and 7″ and write the twelve changed files over `src/record-art/zoetropes/{lotus,lantern,starseed,ember}_disc_{lp,45,7in}.svg`.

**Tests (Claude runs):** a script run of `gen.py` reproduces the other five designs' committed files exactly; each redrawn design's frame-to-frame change is at least that of Moonwheel's, measured the same way as in the review; every new file is a valid SVG under 40 KB.

**Preview focus (Ken runs):** on iPhone, play an album that has earned one of the four at 33⅓ and at 45, and watch the motion, and try a 7″ if you have one. If no album has earned one of them yet, the pressings mockup shows the same LP drawings turning.

**Removes:** the old drawings of the four designs.

**Not in this step:** the grooves and light.

- Built: the four functions are replaced in `gen.py`, and its run reproduces the other five designs' 15 files byte for byte. Motion was measured as the average colour change across the art band when the disc steps one slot, the same view the strobe gives. The mockup's drawings came in under Moonwheel's on that measure, so the four were pushed further (wider blooms, taller flames, larger lanterns and sparks) until each is at or above Moonwheel's in every size. LP, with Moonwheel at 6.1: Lotus 6.6, Lantern 7.0, Starseed 6.2, Ember 6.6 (before: 2.2, 4.7, 2.7, 2.2). The largest new file is Lotus 7″ at 39.9 KB. `tests/unit/zoetrope-art.test.js` checks every file is a well-formed SVG and the redraws stay under 40 KB.

---

## PX5: grooves and light over the zoetropes

**Read first:** `miziki.html` 915–973; `src/styles/02-stage-platter.css` `.disc::before` and `.disc-zoetrope-ring`; `src/record-art/looks.js` where the ring is turned on.

**Changes:**
- A new still layer, `.disc-zoetrope-finish`, between `#discZoetropeRing` and `#discMetalLight`: the same fine groove rings `.disc::before` draws, masked to the ring's band (using the same per-size masks), and a faint still sheen (decision 14).
- Shown with the ring and hidden with it, through the same `on` class and the same fade.

**Tests (Claude runs):** the layer is on whenever the ring is on, for LP, 45 and 7″, and off for every other pressing; it never moves.

**Preview focus (Ken runs):** on iPhone, play a record that has a zoetrope (PX1's lower bar may have unlocked one) and check it now reads as vinyl, with the grooves visible on light designs (Lotus, Kaleido) and dark ones (Ember, Lantern).

**Removes:** nothing; one decorative layer, no new control.

**Not in this step:** anything else.

- Built: `#discZoetropeFinish` in `miziki.html`, right after the ring, and `.disc-zoetrope-finish` in `02-stage-platter.css` with the ring's three masks. The groove rings keep `.disc::before`'s 5px pitch, and each light line has a faint dark line beside it, because a light line alone vanished on the pale designs (Lotus, Kaleido). The sheen is two soft, still peaks. `setZoetropeRing()` in `looks.js` turns the ring and the finish on and off together. Nothing in the player loop writes to the finish, so it never moves; the tests check that, the masks per size, and on and off for LP, 45, 7″, a plain pressing, the Settings switch and a test pressing.

---

## After

PX1–PX5 are all merged: PX1 #553, PX2 #554, PX3 #555, PX4 #556, PX5 #557 (Dec 17, 2026), after the plan itself in #552. Each step's own "Built" note above says how it differs from the plan; in short:
- PX3 paints marbles at 512 and 160 px rather than the splatter's 768 and 192, because a marble is painted pixel by pixel.
- PX4's four drawings move more than the Dec 16 mockup's did, so that each matches or beats Moonwheel's motion at every size.
- PX5's grooves have a faint dark line beside each light one, so they still show on the pale designs.

**What reached the iPhone broken:** nothing was reported in the chat by Dec 17, 2026. Each PR's description lists the iPhone check for that step; anything found there goes here, with the CLAUDE.md rule it leads to.
