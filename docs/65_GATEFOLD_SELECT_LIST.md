# 65 · Gatefold: Select, a taller track list, and Tracks | Inside

From Ken (Dec 22): "Take a look at how the select and edit buttons appear in the gatefold menu. Mockup what improvements could look like", then "What does and doesn't work with the gatefold layout?", then yes to a taller track list and a clearer Inside, and yes to building all three as one PR. Mockup approved first (artifact `151a4e9d`).

Written Dec 22 from a clone at `ee6768e7`.

---

## GS1: Select

- The ⋯ menu row reads **Select tracks**.
- Mode bar: **Select all** / **Select none** as a text button on the left, the label in the middle (**Select tracks** until something is picked, then **N selected**), **Done** on the right.
- Every row shows an empty round check before its number while Select is on; a picked row fills it cream with a dark tick. The old tick after the number is gone.
- Bottom bar: only **Edit N** (pencil) and **Remove N** (bin). With nothing picked both stay in place, dimmed to 40% and disabled, so the bar doesn't jump.
- The panel is dark in both themes, but `--ring` and `--danger` came from the theme, so in light theme the outlines (1.07:1) and Remove's red (2.70:1) nearly vanished. `.gf-right, .gf-face, .gf-flat-tracks` now holds them to the dark set (`--ring` .55 cream, `--danger` #E8A196, `--danger-line` #D9877C). `tests/unit/readability.test.js` checks both.

## GS2: a taller track list

- The header is one line: the album title (16px semibold) with the artist after it, smaller and muted. The old artist eyebrow over a 28px title took about two rows.
- When the list runs past the square jacket, **All N tracks** sits at the panel's foot. It unfolds the panel down to 12px above the mini player (or the tab bar, with nothing loaded), measured at the canvas's current scale (`select-list.js`'s `gatefoldTallHeight()`), and hides the info lines, the sleeves, the flip and next/previous buttons and the Inside edge strip until **Fold up**.
- A record always opens folded. Turning it over, switching to Inside, stepping to the next record and closing all fold it.
- Phone layout only (`gatefoldCanUnfold()`): wide mode already shows the whole list; short mode is already a flat list.
- Not in the mockup: Select and Track order open the list out themselves, so the whole album is in reach, and Done puts it back as it was. The button hides while either is on, since their own bottom bar sits there.
- A pull down from the top of the list still closes the record, folded or not.

## GS3: Tracks | Inside

- `#gfPanelToggle` was screen-reader only. It now shows in the top bar, centred between Back and ⋯, on the phone layout while the cover isn't turned over: the Back pill's quiet fill, the side that's showing filled like a primary button. It follows swipes (`gatefoldSwitchPanel()` already kept its `aria-pressed` in step).
- The sideways "‹ Inside" / "Tracks ›" chips on the edge strips are gone. The strips stay, with their cover art and labels, as tap and swipe edges.
- Back is cut sooner on a phone (`max-width: calc(50% - 86px)`), so a long artist name ends in an ellipsis before the switch.
