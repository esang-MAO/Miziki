# 62 · Records and Listening: four improvements, then labels and holes

Ken asked (Dec 20) "Any other improvements suggested these menus?" about the Records and Listening screens. Claude suggested four; Ken asked to see them, then added "records throughout the app should have a paper label and a hole in the center. Paper label remains the cover art on the player but there should still be the hole in the center like a real record." Claude's mockup "Miziki: Records and Listening improvements" shows all five. Ken said yes to building them as two PRs.

Written Dec 20 from a clone at `ae62c8e3`.

---

## PR 1: the four screen changes

### RL1: newest first

The Profile row says "Everything you've found, newest first", but the Pressings tab sorted each group A to Z. Colors and Effects now sort by `discoveredAt`, newest first, with "Found Dec 20" (a year added when it isn't this year) under the record's name. Metals sort by when they were reached. Records with no date go last, A to Z.

### RL2: Signs and Kongo rows

Sign and Kongo pressings are worked out from each record (`record-art/signs.js`), never saved, so they lit up a chip on the chart but never showed as records under it. `records.js`'s `signAndKongoItems()` reads them from the library: a Signs row (one entry per sign a record has earned, so a record can show under its constellation and its animal) and a Kongo row, between Effects and Metals, A to Z by record.

### RL3: tap opens in the library

`profile/opens-in-crate.js` (a leaf: no route or library imports) makes a record's node a button that calls `storefront.js`'s `openAlbumInCrate()`, when the record is still in the library. Used by every cell on Records (both tabs) and every record row on Listening: Most spun, Top albums, Top songs (by the song's own key), Played through and Kept for. A pressed record dims (`.opens-crate:active`).

### RL4: letter strip

All records gets a strip of A to Z and # down the right edge, with two or more letters to jump between. Tap a letter, or slide along the strip, to jump to its heading; a letter with no records jumps to the next one that has some. The letter shows large while a finger is on the strip.

---

## PR 2: paper label and centre hole

To follow once PR 1 is merged.
