# 77 · The season as one groove

Ken asked (Dec 29) what else the Taoist and Kongo cosmology texts could give Miziki. Claude's write-up ranked three ideas; Ken asked to see all three, and after the mockup "Miziki groove, ripple and light" said to build "The groove and light after midnight" (Dec 30). This is the first. The light is its own PR after it.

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
6. **Nothing new is counted or saved.** The log already keeps 400 days, so a season older than that says nothing was played through, as the list did.

**Tests:** `season-groove.test.js` (new: the sides that make a record, the layout, every stretch found by a tap at five sizes of season, tap, slide, scroll, keys, the colours), `rhythm-card.test.js`, `profile.test.js`.

**Preview focus (Ken):** Profile › Listening on the iPhone, in light and dark. Slide along the groove, then scroll the page with a finger that starts on it. Tap the cover. Step back a season.

**Removes:** the season's ring, its percentages and its play count, and the four-row Played through list. The full list is still one tap away.

**Not in this step:** the light after midnight, and the last ripple, which Ken left out.
