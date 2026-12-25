# 73 · Pills and lettering

From Ken (Dec 25): "Mockup a more uniform aesthetic across the scripts and buttons across the app in general as well. Like the look of the oval/pill buttons instead of the squares/rectangles w/ rounded corners". Then, on Claude's mockup of eight screens, today and new (artifact "Miziki pills and lettering"), asked whether to build the set with handwriting kept on paper things: "Build it, keep handwriting". One PR.

Written Dec 25 from a clone after #660.

---

## Why

Ten corner sizes on things you tap (2, 3, 4, 6, 8, 10, 11, 12, 14 and 22px, beside the true pills), five edge colours, and buttons between 26 and 48px tall. Section labels came in four styles (Antonio caps, Plex Mono caps, Archivo 500 and 600), Plex Mono was on times and counts all over the app, Antonio was drawn at 400, 600 and 700, and Caveat at eleven sizes, three of them straight on the page rather than on paper.

## Decisions

From Ken (Dec 25):

1. **Pills** in place of rounded rectangles.
2. **Handwriting stays, on paper things.** Where it was on the page itself it becomes Archivo.

From the mockup he approved:

3. **Five shapes, one edge, one fill:** the 44px pill, the 36px small pill, the switcher, the round button and the field. The edge is `--ring`, the fill `--pill-fill`. What's on, and the one main button on a screen, is filled.
4. **Panels share one corner, 22px,** half a 44px pill, so a pill sits evenly inside.
5. **One label, one set of figures, one printed line.** Plex Mono is only what a record has printed on it. Antonio is names and titles, one weight, untracked. Caveat is one weight at 16, 20 and 28; the big signs keep their size.
6. **Left alone:** sleeves, covers and the back of the jacket, paper tags, crate dividers, the record, turntables and shelves, the Library's four text tabs, track rows, the tab bar and the play buttons' sizes.

## PL1: the shapes

All in `src/styles/05-parts.css`, as selector lists; a screen's own file keeps only where the control sits.

- **Pill** (`.p-btn`, `.cta`): 44 tall, Archivo 16. `--primary` filled, `--danger` a red edge.
- **Small pill:** 36 drawn, 44 to tap (`::after`), Archivo 14: Sort, Now playing, the crate's sections, Play all and Shuffle, a side's Play, Lyrics, Focus and Sundown under the player, role and genre chips, EQ presets, Hear it alone, the shelf's jumps.
- **Switcher** (`.p-seg` and the older classes with the same job, now with the gatefold's Tracks | Inside): 44 tall, a pill in a pill. Each choice is as wide as its word plus an equal share of the rest, in place of equal columns, so every one fits on a line at 360px with Larger text. At 350px and under with Larger text the words stay at 14px.
- **Round button:** drawn 36, 44 to tap: Close, Search, ⋯, Flip to, Queue. The gatefold's ⋯ is 44, level with Back and the switcher.
- **Field:** the 44px pill; notes and liner notes take the panel's corner.
- **Player's bottom row:** at 389px and under, Lyrics and Focus drop their icons, and at 350px Sundown does too, so "Golden hour" stays on the line.

The gatefold's dark panels, the picture sleeve, the empty note and the hold card set `--paper`, `--on-paper`, `--ring` and `--pill-fill` on themselves, and the shared shapes follow. The gatefold's top bar is a solid piece of the record's own tint with cream words.

## PL2: panels

Menus, sheets, toasts, the hold card, Fine-tune's cards, the EQ curve, a song's family, the profile's cards and the pickers take `--radius-panel`. A menu's rows sit 6px in, each a pill while pressed or chosen.

## PL3: the lettering

The label, figures and printed line are three lists at the top of `05-parts.css`. Setting names (`.row .k` and the rest) are one size, 16.

## Fixed on the way (Light)

- The gatefold's Back, Tracks | Inside and ⋯ were ink on whatever was behind them.
- The Undo message was near-black with ink words.
- A chosen role chip had near-black words on ink, and those chips' edges, a family's Play and the Linked to lines were cream on cream.

In both themes: the look a record is wearing is marked again in the look picker, and the hold card's Preview steps aside while a preview plays.

**Tests (Claude runs):** `pills.test.js` (new): the shapes' sizes, one edge and fill, no screen redrawing a shape it shares, handwriting only on paper, one label style, the gatefold top bar's contrast on any tint. `readability`, `crate-gatefold-polish`, `gatefold-select-list` and `gatefold-side-play` now read the shared shapes. The mockup's screens were redrawn with the built stylesheets and compared with it, in a page-to-PDF tool rather than a browser, so spacing on a real phone is Ken's to check.

**Preview focus (Ken runs):** the player's bottom row, and the record's size there; the crate's Sort row, sections and docked Play; the gatefold's top bar in Light and Dark and a side's Play; Sundown's Sound side with Fine-tune open; Edit track with the keyboard up; the song menu and the Sort list; Undo after removing a song, in Light; the record sheet and a friend's crate; Larger text on; the desktop layout.

**Removes:** `--radius-control`, `--pill-edge`, `--track-display`; each screen's own button, chip, switcher, close button, field and label rules (about 250 lines of CSS net); the equal-column grids under Sundown's switchers; the mono label shared by Library tools, Settings and Profile; handwriting on Linked to, From here and a song's family; the unused `.gf-tl-head` and `.overflow-menu-row`.

**Not in this step:** the Library's text tabs as pills; the share cards' own drawing (`src/share/`); renaming `.cta` to `.p-btn` in the markup (UN18).

---

## After

(Filled in once the plan is done.)
