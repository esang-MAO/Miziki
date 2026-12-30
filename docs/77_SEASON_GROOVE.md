# 77 · The season as one groove, and light after midnight

Ken asked (Dec 29) what else the Taoist and Kongo cosmology texts could give Miziki. Claude's write-up ranked three ideas; Ken asked to see all three, and after the mockup "Miziki groove, ripple and light" said to build "The groove and light after midnight" (Dec 30). SG1 is the groove and SG2 the light, one PR each.

Written Dec 30 from a clone at `99fabe5`.

## Where it comes from

Fu-Kiau's *African Cosmology of the Bantu-Kongo* draws time as a coil: the past is wound up, and the present rises from its outer edge (figure 19, p. 43). A life is a roll that keeps a record of what was done and can be read like a book (p. 36). On Dec 3 Ken had also said the charts and dials felt "very business".

Only the coil is borrowed. The groove carries no horizon line, no cross, no four suns and no Kikongo words, because together those are the Kongo cosmogram, which isn't a chart style. As with every idea here, the reason is never shown on screen.

## SG1: the groove

**Read first:** `src/profile/screens.js` (`renderListeningScreen`), `src/profile/rhythm-card.js`, `src/history/sessions.js` (`sessionTrackComplete()`, the played-through log).

**Changes:**
- `src/profile/season-groove.js` (new): the season as one groove. The oldest record is nearest the middle and the latest at the edge; colour is the time of day it finished. Slide sideways along it, or tap a stretch: that record's cover, name and played-through line show, and a tap on the cover opens the record.
- `src/profile/screens.js`: the season's verdict in one line, then the groove, then "All of [season] ›". ‹ › change the season as before.
- `src/profile/rhythm-card.js`: `seasonVerdict()` is what's left of the season card. The ring stays only for a friend's shared snapshot, which has no records to draw.
- Light theme gets seven colours for the seven times of day. It had four, so night and morning would have been the same groove.

**Decisions:**
1. **A record played from start to finish is one stretch,** though the log keeps an entry for each side. A side played alone is a shorter one.
2. **Scattered songs leave no mark.** A stretch is a side or a record played through in order, as the log has always counted it. The verdict still counts every play, over 20.
3. **The groove grows.** Its turns keep one spacing, so a season starts small around the cover and winds outward. A season too full for the space has every stretch shortened alike. There's no outline of a full season to fill.
4. **It grows outward, though a record plays inward,** as the book's coil does.
5. **Up and down scroll the page; sideways slides.** VoiceOver and the keyboard step along it one record at a time.
6. **Nothing new is counted or saved.** The log already keeps 400 days (460 since SV1, docs/78_SEASON_VIDEOS.md), so a season older than that says nothing was played through, as the list did.

**Tests:** `season-groove.test.js` (new: the sides that make a record, the layout, every stretch found by a tap at five sizes of season, tap, slide, scroll, keys, the colours), `rhythm-card.test.js`, `profile.test.js`.

**Preview focus (Ken):** Profile › Listening on the iPhone, in light and dark. Slide along the groove, then scroll the page with a finger that starts on it. Tap the cover. Step back a season.

**Removes:** the season's ring, its percentages and its play count, and the four-row Played through list. The full list is still one tap away.

**Not in this step:** the light after midnight (SG2 below), and the last ripple, which Ken left out.

## SG2: light after midnight

The two traditions meet here. In Fu-Kiau, Musoni, the sun at the bottom of the circle, gives the "go order" to all beginnings (p. 136), and his essay on time puts it at midnight. In Taoist inner practice the first yang returns when yin is fullest, in the midnight hours. The platter already starts back toward full speed at solar midnight (RW1, docs/23_RHYTHM_AND_WEAR.md), but the player's sky held one colour from an hour after sunset to dawn, about 13 hours in December.

**Read first:** `src/player/clock.js` (`drawSun()`, `SKY_ANCHORS`), `src/sundown/arc.js` (`recoveryStartAt()`), `src/styles/13-player-overlay.css`.

**Changes:**
- `src/sundown/arc.js`: `firstLightAt()`, 0 to 1. It starts at the same solar midnight as the platter's return, gathers slowly to first light, and gives way to the dawn sky by sunrise.
- `src/player/clock.js`: `drawSun()` writes it on the player as `--first-light` and `--first-light-mid`.
- `src/styles/13-player-overlay.css`: the foot of the player's sky mixes toward the sky's own dawn colour by that much, and the middle by three tenths of it.

**Decisions:**
1. **Faint, and low on the screen.** Hard to see before about 4 AM, and the top of the sky never changes.
2. **Dark theme only.** Light's night is already pale.
3. **The player only.** The other screens share `--sky2` as their flat ground, so nothing there moves.
4. **It isn't tied to the speed settings.** The sky turns in Pure, and with Sundown's speed by hand.
5. **Nothing announces it,** and it isn't the night drawn on the dial, which Ken turned down.

**Tests:** `arc.test.js` (when it starts, peaks and ends, minute by minute; nights with no dark left), `clock.test.js` (dark only, the player only, contrast at its lightest).

**Preview focus (Ken):** in dark mode, open Sundown, turn the dial to about 6 AM, close the sheet and look at the foot of the player. Then 11 PM, where nothing has changed.

**Removes:** the flat night. No control, word or setting is added.
