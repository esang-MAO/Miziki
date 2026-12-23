# 67 · Gatefold: less crowded

From Ken (Dec 22), after #633 (docs/65_GATEFOLD_SELECT_LIST.md): "The changes to the gatefold edits screen have left it looking a little bit crowded and with overlapping texts", with two screenshots. Mockup approved first (artifact `fdf9d82b`, his screenshots beside the fix).

Written Dec 22 from a clone after #635.

---

## Why

On a phone the panel's top edge is drawn at `--gf-cover-top` (58px) times the canvas scale, which is just under the status bar, so the top bar (Back, the new Tracks | Inside switch, ⋯; 44px tall, 8px under the safe area) sits over the panel's first lines. #633's one-line header put the album title right under the centred switch.

## GS4

- **Room for the top bar:** in the phone layout, `.gf-tracklist` and `.gf-left` start at `(safe area + 60px) / --gf-page-scale - --gf-cover-top` (never below 0), so both sides' lists begin under the bar and rows scrolling up stop there. About 60 canvas pixels on a phone with a 59pt safe area, less with a smaller notch. Wide and short layouts are unchanged.
- **"All N tracks":** a solid pill (the cover's tint mixed with cream, with a thin edge), so the rows under it don't show through.
- **Select's mode bar:** the label is the body face at 16px semibold, not the 22px display face.
- **Select's bottom bar:** while Select is on the list is a column (`.gf-selecting`), so Edit and Remove sit at the panel's foot even with a few rows. Its fade is the panel's own colour (`--gf-select-fill`: the album's tint, or #1C1226 in the short layout's list), and it no longer adds the safe-area inset, which drew a dark band under the buttons.

## GS5: Fold up works

From Ken (Dec 23): "Gatefold doesn't fold back up." Unfolded, the panel runs down over where the sleeves sit. GS2 hid the sleeves with `pointer-events:none` on `.gf-sleeve`, but each disc (`.gf-sleeve-disc-wrap`) sets `pointer-events:auto` for CG3's tap-to-play, and the sleeves come after the stage, so the invisible discs sat over the panel's foot and took the tap on Fold up (and on the last rows). While unfolded, everything inside the sleeves and the info lines now takes no taps.
