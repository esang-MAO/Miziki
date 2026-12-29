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

## SD4: hear a depth when you pick it

**Changes:** picking Gentle to Deepest by day passes the evening by: the record turns on to 9:30 tonight, or to dusk where that is later (`hearOffset()`), in 1.5s, stays three seconds, and turns back (`hearDepth()`). The song slows with it, since it is the same preview the dial has always made. Another depth picked meanwhile is heard in the same evening, and Off goes straight back. A touch on the dial takes over. Nothing passes in Pure, at night, when the change is live already, or over a preview of the listener's own.

## SD5: the player says when it's a preview

**Changes:** while a preview is on, the pill under the player is filled and reads "Preview 11 PM", the nearest hour, being all that row has room for; under 350px, and with Larger text under 430px, it is "Preview". A tap opens the dial. The desktop sidebar's Sundown line says the same. Night's icon is a moon, in place of a clock face.

**Tests (Claude runs):** `dial` (`hearOffset()`: 9:30, a later dusk, nothing in Off, Pure, at night or with no sunset), `sundown-day-side` (there, held, another depth, back, Off, taken over, left alone; the pill filled), `clock` (the nearest hour). In a browser with a song playing at 1 PM: the rate reaches each depth and comes back to 1; the bottom row fits at 320, 360, 390 and 430, with and without Larger text.

**Preview focus (Ken runs):** by day with a song on, pick Deep, then Deepest while it's there, and listen to it come back. Leave a preview on, close the sheet, look at the pill and tap it.

**Removes:** the clock-face night icon. SD4 adds no control: it plays through the depth buttons that were there.

**Not in this step:** SD6 and SD7.

## SD6: one set of names, and an icon that follows the sun

**Changes:** the seven phases' names live in one place, `PHASE_NAME` (`src/sundown/spin-wording.js`): Dawn, Morning, Midday, Afternoon, Golden hour, Dusk, Night. The sheet takes them, so it says "Golden hour" when the player that opened it does; it had a four-word set of its own. "Dusk" is in place of "Twilight" everywhere, the listening rhythm and a person's page included. The pill's icon is where the sun is: high by day, on the line at golden hour, half under it at dusk, a moon at night, rays coming up at dawn.

**Fixed on the way:** turning the dial forward past midnight read as Night at the slowest speed for the whole of the next day. `nowClock()` now keeps a preview within the day the sun's times are for.

## SD7: the bottom row rests after dark

**Changes:** when a record is left playing in the evening, Lyrics, Focus and Queue fade with the other controls after ten seconds, and the Sundown pill dims to its word. At night the word goes too, after twenty-five. A touch brings it all back, as before.

**Tests (Claude runs):** `dial` (the sheet's name is the player's at every ten minutes of a day), `clock` (a name and an icon for every phase), `solar` (previews past midnight both ways, and by whole days), `evening-glance` (what fades in which layer). In a browser: the player left alone at 10:30 PM, at dusk in Light, and while previewing, then touched; the dial turned from 10:30 PM through the whole next day.

**Preview focus (Ken runs):** after sunset, leave a record playing for half a minute and watch the bottom row go; touch it. Open Sundown from the pill and compare the two names. At night, turn the dial forward to the morning.

**Removes:** the sheet's own four phase names, `phaseText()` and its unused second lines, the rhythm card's copy of the names, one of the pill's two icons.

## After

**Reached the iPhone broken** (Ken, Dec 28: "Can't interact with any options. Doing anything seems to trigger the 'hear it without vinyl' button. It lights it up but doesn't actual work either"):

- **The Sound side took no touches.** "Hear it without Vinyl" was given the small pill's tap area (`::after`) by PL1 (docs/73) without being a small pill, so nothing held that area to the button and it spread over the whole side. The Sound side was looked at in SD2 and never tapped.
- **The button did nothing with a tap.** It was built as press and hold, where Ken's decision of Oct 30 was tap to toggle. It and the four "Hear it alone" buttons are now a tap on and a tap off. They light only when there is a sound to change, and end when any other control on the side is used, on Day, and when the sheet closes. The song stays at the speed the hour gives it: only what Vinyl adds to the sound is taken away.
- **After dark, the first tap in the sheet was lost** if it had been open over the player for ten seconds: the evening's fade swallows the tap that wakes it, and did so for a sheet on top too. Only a tap on the player itself is swallowed now.

**Rules from it:** `pills.test.js` checks that only a pill gets a pill's tap area, `smoke.spec.js` taps every control on the Sound side, and the device checklist asks for it.
