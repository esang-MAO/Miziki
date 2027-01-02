# 83 · How two colours meet (FB5)

Ken asked (Jan 2), in the set of `docs/81_FIVE_BOOKS.md`, for "a more authentic bleed of colors in the two/tri-toned pressings". From the page "Miziki color bleed", which shows ten pressings now and after, Ken said "Open it".

**Read first:** `src/record-art/pressing-paint.js` (`inkBleed()`, `paintZones()`, `paintQuad()`).

**Why:** on a real record the lumps of vinyl sit side by side and are squeezed out from the middle. The line between two colours is tight by the label and frays on its way to the rim. Miziki drew it as a soft line of one width.

**Changes:** `inkBleed()` runs long tongues of each colour into the other along the press, never across it, with thin veils past them. Split, tri-split, pinwheel, quad and speckled split pressings use it. In a tri-split the seams lie partly across the flow, so the middle band is drawn outward too (`flowBack()`) and widens to the rim. Five pressing notes that promised a clean split say otherwise now.

**Decisions:**
1. Same pressings, same colours, same seams. Each record keeps its own seam, and only the meeting of the colours changes. Records already owned are redrawn.
2. Rings, cores, targets, butterflies and spirals keep their soft line, since those colours aren't poured side by side.

**Tests:** `pressing-paint.test.js`: more mixing at the rim than by the label, pure colour away from the seam.

**Preview focus (Ken):** a split and a three colour pressing in the player and in Pressings, and scrolling Pressings quickly for the first time after the update. Painting one takes a little longer than before, once per record.

**Removes:** the one-width seam on those five patterns.
