# 80 · The rooms, repainted, and a room for each season

Ken asked (Dec 30): "want to enhance/improve the quality of the existing room colours. Need to also mockup room colours for the corresponding seasons to show behind each season in the listening menu." After the mockup "Miziki room and season colors" he said "Build both". RP1 is the rooms and RP2 the seasons, one PR each.

Written Dec 30 from a clone at `0ab0101`, on top of LR4 (`docs/54_LIBRARY_ROOM.md`).

## What was wrong with them

- Each room was a bright three-colour fade with a blue-black shade over it for readable text. The shade turned the colours grey.
- The brightest part of the sky sat behind the shelf, so what showed was the dullest part.
- Mixed in sRGB, two strong colours meet in a muddy middle.
- The touches of weather were hard-edged: a flat sun under the Edit button, evenly ruled rain, identical dots.
- Light theme washed the same dark sky over the page at .35, which read as a grey stain in the library. The profile showed no room at all.

## RP1: the rooms

**Read first:** `src/profile/shelf-finish.js`, `src/profile/sides.js`, `src/library/room-colour.js`, `src/profile/weather-room.js`, `tests/unit/readability.test.js`.

**Changes:**
- `src/util/oklab.js` (new): colour maths where halfway looks halfway.
- `src/profile/room-air.js` (new): what each room has in its air, as marks placed by a generator seeded from the room's name.
- `src/profile/room-paint.js` (new): `roomPicture()` builds a sky from the room's own three colours, as data; `paintRoomSky()` puts it on a holder as `--room-dark` and `--room-light`.
- The library, the profile (yours and a friend's), and the Room colour sheet's preview and swatches show it. The Weather room paints a sky for each of its twelve weathers.
- `src/styles/34-weather.css`: white cloud and fog are thinner, so white words read over them, and the fog is wider than the screen as it was meant to be, so no edge shows as it drifts.

**Decisions:**
1. **Same rooms, same colours.** `SHELF_FINISHES` is unchanged, and every sky is made from it.
2. **Set at the right depth, not shaded down.** White text clears 4.5:1 over every room and weather with nothing on top but the phase dim. `k` in `ROOMS` is how strong each room's light can be before it wouldn't.
3. **One soft light per room, above the shelf.** Midnight, Miami, Tokyo and a few more have a second, fainter one.
4. **Light theme gets its own pale sky,** on the profile too.
5. **Night sky is left alone,** since it draws the real stars. It keeps the old shade and fall.
6. **Share cards keep the plain sky.** Their words sit below the shelf, where the bright one works.
7. **Still pictures, one small SVG each.** Nothing in them moves, and nothing is fetched.

**Tests:** `room-paint.test.js` (new) reads points of every room and every weather, on a phone and a desktop, in both themes, and holds the contrast. `readability.test.js` keeps the Night sky.

**Preview focus (Ken):** on the iPhone, go through a few rooms in Edit crate, then look at the library and both sides of the profile, in Dark and Light, by day and after dark. Scroll a long song list with a rain room (Seattle, Mumbai) behind it: it should be as smooth as before.

**Removes:** `36-city-rooms.css`, the twelve weather skies in `34-weather.css`, and the shades that sat over every room but Night sky.

## RP2: a room for each season, behind Listening

**Read first:** `src/profile/screens.js`'s `renderListeningScreen()`, `src/profile/season-groove.js`, `src/library/room-colour.js`, `docs/77_SEASON_GROOVE.md`.

**Changes:**
- `src/profile/season-room.js` (new): the four seasons' skies as data, painted by RP1's `pictureCss()`, and the one fixed layer that shows them. `src/styles/38-season-room.css` picks by theme.
- `src/profile/room-air.js`: snow, fireflies and leaves; Spring uses the rooms' own blossom.
- `src/profile/screens.js` says which season Listening is on. `src/shell/routes.js` hides the layer while another tab is on screen.

**Decisions:**
1. **It changes with ‹ ›.** Last 90 days stands in the season it is now, so in December it is Winter though it runs back to October.
2. **"Sky follows the seasons" is its switch.** Off, Listening keeps the plain page sky.
3. **A record under the groove.** `.season-groove-disc` has a soft dark record behind it, pale in Light, so all seven time-of-day colours keep 3:1. It scrolls with the groove.
4. **Seasons go by the screen's own names.** South of the equator Listening already calls June to August Summer, and the room follows the name.
5. **Listening only.** The list behind "All of Winter" and a profile with nothing played keep the plain sky.
6. **Still, like the rooms.** Nothing moves; after dark it dims as the rooms do.

**Tests:** `season-room.test.js` (new) holds white text at 4.5:1, black at 7:1 and the groove's colours at 3:1 over each season. `tests/unit/sky-reader.js` is RP1's reader of a painted sky, shared by both.

**Preview focus (Ken):** on the iPhone, open Listening and step back through the seasons with ‹, in Dark and Light and once after dark. Slide along a groove, scroll down the page, then turn "Sky follows the seasons" off in Settings: the plain sky should be back.
