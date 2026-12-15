# 42 · Sharp

Cover art, the crate and a few drawn pieces show at the full resolution of the screen they're on. This plan comes from a code audit of visual quality on a 3x iPhone (Dec 15) and Ken's answer: all six fixes, each its own PR.

Written Dec 15 from a clone at `fd9eb0f`. Line numbers are from that commit, so re-find them before editing.

The steps are independent PRs and can merge in any order. HD3 cuts its folder covers with `cropSquareImage()`, so it gets HD2's cleaner shrink once HD2 is in.

---

## Decisions (Ken, Dec 15)

1. **All six fixes**, one PR each.
2. **Feature work waits** until these are merged.

---

## What the audit found

| # | Finding | Step |
|---|---|---|
| 1 | A cover you pick yourself, and a back cover, is saved at 800px. The gatefold shows it in a 350pt panel, about 1050px on a 3x iPhone, so it looks softer than embedded art (the L crate tier never upscales). | HD1 |
| 2 | `cropSquareImage()` shrinks in one `drawImage` step with default smoothing, which aliases fine detail and text in cover art. It cuts the 800px album and 300px track thumbnails and every picked cover. The crate tiers and the sync upload already shrink in halving steps. | HD2 |
| 3 | A folder import only looks for a back-cover image. A `cover.jpg`/`folder.jpg`/`front.jpg` beside the audio is ignored and listed under "Could not decode" after the import, even when it's larger than the art inside the files, or the files have none. | HD3 |
| 4 | The crate's small tier is 640px. The centre card is 278 × .86 ≈ 239pt, about 717px on a 3x iPhone, so it's a little soft while flicking until the 1200px swap 200ms after rest. | HD4 |
| 5 | The EQ curve and the slipmat preview cap their canvas at 2x, so on a 3x iPhone they're drawn at two-thirds resolution. | HD5 |
| 6 | Two mono rules ask for weight 600; IBM Plex Mono ships 400 and 500 only, so iOS fakes the bold. | HD6 |

Already fine, no step: the SVG wordmark, icon, sleeve fermata and crate dividers (no rasters inside), the PNG home-screen icons, share cards (1080×1920, stepped scaling), lock-screen art (256/512/1024), the sky's grain overlay (it dithers gradient banding), the self-hosted variable fonts.

---

## HD1: picked covers saved at 1200px

**Read first:** `src/wiring/edit.js` cover and back-cover pickers; `src/wiring/gatefold.js` `handleGfBackCoverFile()`; `src/sync/images.js` `COVER_MAX_PX`.

**Changes:** `CUSTOM_COVER_PX = 1200` in `src/library/edit.js`, used by all three pickers in place of `800`. 1200 matches the sync upload's own cap, so the copy on the device and the backed-up copy are the same size.

**Tests (Claude runs):** `tests/unit/sharp-custom-cover.test.js` — no picker passes a literal size, and the constant covers the gatefold panel at 3x.

**Preview focus (Ken runs):** pick a large image as a record's cover and as its back cover; open the gatefold. A cover set before this change stays at 800px until it's picked again.

**Removes:** the three literal `800`s.

**Not in this step:** how the shrink is done (HD2).

## HD2: thumbnails and covers shrink in clean steps

**Read first:** `src/library/edit.js` `cropSquareImage()`; `src/crate/tiers.js` `cropSquareImageStepped()`.

**Changes:** `cropSquareImage()` halves the image until it's within 2x of the target, then draws the last step, all with `imageSmoothingQuality = 'high'`. The step sizes come from a new pure `downscaleSteps(side, out)` in `src/util/image-scale.js`. Existing album thumbnails are re-cut from the original art the next time each album plays (`snapshotAlbumDisplay()` → `ensureThumb()`), with no migration.

**Tests:** `tests/unit/image-scale.test.js`.

**Preview focus:** an album whose cover has small text; check the Records screen, the profile's framed records and the row menu after playing it.

**Removes:** the single-step draw.

**Not in this step:** folding the crate's and sync's own stepped copies into the new helper (a refactor PR of its own).

## HD3: folder cover art

**Read first:** `src/library/import.js` `addFiles()` and `storeBackCoverCandidates()`; `src/library/sidecar.js`.

**Changes:** a folder import pulls out front-cover images (`cover`, `front`, `front cover`, `folder`, `albumart`, `album art`, any leading number ignored), the same way BD10 pulls out back covers. For each track in that folder, the folder cover replaces the art inside the file when its shorter side is larger, or the file has none. It's cut square at 1200px with `cropSquareImage()` before it's stored, so a large scan isn't copied whole into every track. A cover you picked yourself still wins (the overlay applies after). Several candidates in one folder: the largest file.

**Tests:** `tests/unit/sidecar.test.js` (names), `tests/unit/folder-cover.test.js` (the keep/replace rule).

**Preview focus:** add a folder whose files carry small art (or none) beside a larger `cover.jpg`; check the platter label, crate and gatefold. Albums already in the library keep their art; only new imports pick this up.

**Removes:** the "Could not decode: cover.jpg" note a folder import showed for these images.

**Not in this step:** going back over albums already in the library.

## HD4: sharper crate cards while flicking

**Read first:** `src/crate/tiers.js`.

**Changes:** the small tier becomes 720px. Each stored tier record now carries its `px`; a record without one is treated as its old size (640 small, 1200 large), and `buildCrateTier()` rebuilds a smaller-than-current record in place under the same key. `healCrateArt()`'s existing background pass does the rebuild, so the stored keys (`crate640:`) don't change and nothing is orphaned.

**Tests:** `tests/unit/crate-tiers.test.js`.

**Preview focus:** flick through the crate on the phone; cards should look as sharp moving as at rest. The first launch after the update rebuilds the small tier in the background.

**Removes:** nothing; the key name stays as stored data.

**Not in this step:** the L tier.

## HD5: canvases at full screen resolution

**Read first:** `src/player/eq-sheet.js` `drawCurve()`; `src/profile/slipmat-editor.js` preview.

**Changes:** both read a shared `canvasDpr()` (`src/util/viewport.js`), capped at 3 instead of 2.

**Tests:** `tests/unit/canvas-dpr.test.js`.

**Preview focus:** the EQ curve and the slipmat preview look as crisp as the text around them.

**Removes:** the two separate `Math.min(2, …)` caps.

## HD6: no faked bold in mono

**Read first:** `src/styles/fonts.css` Plex Mono faces.

**Changes:** `.crate-hold-preview-btn` and `.sd-trend-rate b` use 500, the heaviest Plex Mono face shipped.

**Tests:** `tests/unit/mono-weights.test.js` — no rule that sets the mono family asks for more than 500.

**Preview focus:** hold a crate card (preview button) and open Sundown's Day view (the speed figure).

**Removes:** the two 600 weights.

---

## After

(Filled in once the plan is done.)
