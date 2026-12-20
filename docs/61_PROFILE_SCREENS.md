# 61 · Profile screens open at the top; pressings open in the library

Two small fixes from Ken (Dec 20): "Opening the "pressings & metals/records" and "listening" menus should snap to the top. Clicking a record in the pressing menu should take you to its location in the library."

Written Dec 20 from a clone at `9a5265c5`. One PR. No mockup: neither changes how anything looks.

---

## RT1: sub-screens open at the top

The Profile route scrolls with the page, and `renderProfile()` swapped the screen without touching the scroll. Listening sits at the bottom of side B, so it opened part way down, and so did Records from far down Profile home.

- `screens.js`'s `renderProfile()` scrolls the page to the top whenever it opens a sub-screen that isn't already showing. That covers Listening, Records (both tabs) and the rest.
- Re-rendering the screen already showing (a Records tab, a Listening season step) keeps its place. Coming back to Profile home is left as it was.

## RT2: a pressing's record opens in the library

- `storefront.js`: the shelf's "open this record in the crate" (`pendingJumpAlbum`, then the Library route) becomes `openAlbumInCrate(albumId)`, which the shelf tap still uses.
- `records.js`: on the Pressings tab (Colors, Effects, Metals), a record still in the library is a button (tap, Enter or Space) that calls it. A record whose files are gone stays a picture.
