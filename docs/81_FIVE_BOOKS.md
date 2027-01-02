# 81 · Five books: Shuffle, the dead wax, the label, and two inks

Ken sent five books on music, pattern and design (Jan 2) and asked what in them could lift Miziki. From two mockups, "Miziki Shuffle and dead wax" and "Miziki dropped ideas, drawn", Ken chose what to build: "Shuffle", "The dead wax", "The company on the center label, around the cover", "Golden Angle splatter (as well as a more authentic bleed of colors in the two/tri-toned pressings)", and large portraits on artist pages (`docs/82_ARTIST_PORTRAITS.md`). Drops and limited runs wait until the social side or artist pages for artists come back.

Written Jan 2 from a clone at `adbce0f`. One PR each. They can merge in any order.

## FB1: Shuffle that feels shuffled

**Read first:** `src/player/queue.js` (`buildOrder()`), `src/library/view.js`, `src/library/thread-page.js`.

**Why:** a fair shuffle clumps. Three songs from one record in a row is ordinary chance, and it reads as broken.

**Changes:** `src/player/shuffle.js` (new). `spreadShuffle()` picks at random, and each pick leaves out the record and the artist that just played, so neighbours come from different records wherever the list allows it. Used by the player's Shuffle, and by Shuffle on a playlist, an artist page and a thread.

**Decisions:**
1. Still random: no song is favoured, and every shuffle is new.
2. Repeat's next time round doesn't open with the song that just ended.
3. A list that is mostly one record is a plain shuffle, since there's nothing to spread. On an artist page, that artist's records are kept apart.

**Tests:** `shuffle.test.js`. **Preview focus:** shuffle a playlist with one big record in it. **Removes:** three separate copies of the plain shuffle.

## FB2: more in the dead wax

**Read first:** `src/record-art/etchings.js`, `miziki.html` (the etching's arc), `src/styles/02-stage-platter.css`.

**Changes:** 39 lines where there were eight, some kept for a first side, a second side or side B. A record still shows the same line every time, and a line added later moves only the few records that draw it. The writing follows a full circle and is fitted to each record size, so no line is cut on a 7-inch or under a loupe.

**Tests:** `etchings.test.js`. **Preview focus:** let a 12-inch and a 7-inch run out, then press and hold the writing. **Removes:** the old half-circle arc.

## FB3: the company around the cover on the label

**Read first:** `src/player/transport.js` (`load()`), `src/gatefold/view.js`, `src/ui/art-color.js`.

**Changes:** `src/record-art/company-ring.js` (new). When a song's tags name its record company, the label carries a ring in the cover's own colour with the company's name round the top and the catalog number and side round the bottom, and the cover sits inside it. In the player and the gatefold's pockets. The gatefold's back cover now prints the company too: it read a field nothing filled in.

**Decisions:**
1. No company in the tags, no ring: the label is the full cover, as before.
2. A name too long for the ring is set smaller, then shortened with an ellipsis.

**Tests:** `company-ring.test.js`. **Preview focus:** a record with a company in its tags beside one without. **Removes:** nothing.

## FB4: golden angle splatter

**Read first:** `src/record-art/pressing-paint.js` (`paintSplatter()`).

**Changes:** each streak turns about 137.5 degrees from the last, the angle a sunflower sets its seeds by, in place of a random direction. No splatter is left with a bare wedge, and every record still starts from its own angle.

**Tests:** `pressing-paint.test.js`. **Preview focus:** a few splatters in Pressings. **Removes:** nothing.

## FB5: how two colours meet

Drawn for Ken to look at before its PR: on split, tri-split, pinwheel and quad pressings the colours run into each other along the press, tight by the label and frayed at the rim.
