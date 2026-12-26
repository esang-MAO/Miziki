# 74 · Sundown, easier to use

From Ken (Dec 26): "Taking a look at how sundown functions and looks in Miziki. Mock up some suggestions enhances of what works well, where improvements can be made". Then, on Claude's eight numbered suggestions, each a working mockup (artifact "Miziki Sundown review"): "All but number 1". Three PRs.

Written Dec 26 from a clone after #664.

---

## Why

On a 390 by 844 phone the Day side ran to 984px in a 701px window, so how deep the night goes, the setting people come for, was cut off at the bottom. The way back from a preview was a small button under the dial and then a second one lower down. The sky behind the dial was a card with its own edges, and while the dial turned it could be three minutes and a whole colour behind. Location was asked for in a note at the very bottom.

## Decisions

From Ken (Dec 26):

1. **The record keeps the look it has now.** The night isn't drawn on the grooves, the ring keeps its hard edges, and the marker stays on the ring.
2. The other seven, as mocked up.

From the mockup he approved:

3. **The label is the way back.** Amber says "Now". Cream says "Back to now", and a tap turns the record back.
4. **The whole Day side fits on one screen,** and the sky is the sheet's own backdrop, from its top edge to just under the sunset time.
5. **A setting with two answers is a switch:** "Keep the pitch at night", in place of Slowed | Keep pitch.
6. **Location is asked for beside the time it would correct,** which reads "about" until then.
7. Player and sheet will use one set of names, the player's, with Dusk in place of Twilight (SD6).

## SD1: back to now from the record

**Changes:** `#dayDialNow`, a button laid over the dial's label (it can't be inside the dial, which is a slider). `resetPreview()` turns the record back in 0.6s by the short way round, or at once with Reduce Motion. A drag can start on the label, since nothing is a drag until the finger has moved 6px. A touch, a key or another turn stops one under way. While live the label does nothing, so VoiceOver skips it.

## SD2: the Day side on one screen

**Changes:** one dial size for every screen, from its width and height (196 to 300px). The sky is one layer whose colours come from the minute (`skyStopsAt()`), easing over the twenty minutes around each phase, so it keeps up with a finger. `wireSundownSky()` measures where it ends. The switcher and Close read light on it in both themes. More room above a label than under it on the Sound side.

**Fixed on the way:** the amber arc for the climb after midnight was drawn over the afternoon, half a turn out. In Pure at night the word beside the rate said "Full speed", and is now "Pure", and Day's depth and pitch are dimmed as Sound's already were. The player's Queue button was an empty circle, its icon having no size.

## SD3: location by the sunset

**Changes:** the row under the dial is the two times, the next one bold. With no location it is "Sunset about 4:41 PM" and **Use my location**. After a no it says "Location is off", and the button is back the next time the sheet opens. A phone that said yes before is asked again quietly, with no button meanwhile.

**Tests (Claude runs):** `sundown-day-side.test.js` (new): the arc's angles, the short way back, a turn landing and being caught, every answer to the location question, the Queue icon. `dial`, `arc` (the sky never jumps, minute by minute, over a day) and `contrast` (the label, amber and cream). In a browser at 320, 360, 375, 390, 430 and desktop width, Light and Dark, Larger text: only 320 by 568 scrolls, and Larger text at 360 by 640, by 8px. Drag, tap on the label, drag from the label, keys, and location refused then allowed.

**Preview focus (Ken runs):** the Day side on the iPhone, all in view; turn the dial through sunset and watch the sky; tap the label to come back, and drag starting on it; Use my location if it shows; the Queue button in the player.

**Removes:** the Now button and the hint beside it, the "Previewing" line over the dial, the sunset countdown, the night card, the "Through the night" heading, the Slowed | Keep pitch switcher, the location note, the second sky layer and its crossfade, `24-sundown-arc.css`.

**Not in this step:** SD4 to SD7.

## Next, one PR each

- **SD4, hear a depth when you pick it,** and **SD5, the player's Sundown button says when a preview is on.**
- **SD6, one set of names and icons,** and **SD7, the player's bottom row rests after dark.**

## After

(Filled in once the plan is done.)
