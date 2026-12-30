# 54 · Room colour in the library, and white or black text

Your room colour's sky behind the library, a switch to turn it off, and secondary text that is the same white (Dark) or black (Light) as the main text everywhere in the app. Claude's Dec 18 mockup "Miziki: room colour in the library" shows all three.

Written Dec 18 from a clone at `aac4ca93`. One PR.

---

## Decisions

From Ken (Dec 18):

1. **The room colour comes into the library.** "What would it look like if the room colour was also visible from the library?", then, on the first mockup, that it didn't show the colours enough.
2. **White text in Dark, black text in Light, all over the app**, in place of the grey secondary text: "instead of gray text there, wouldn't it be better for it to change how text is throughout the app (black text in light, white text in dark)?"
3. **A switch to keep the colours out of the library**: "give users the option to not have the colours come over to the library as well (this could be an option in the library settings or something)". Then "Build it" on the mockup.

Proposed by Claude on the mockup, which Ken OK'd:

4. **The switch is "Room colour" in Library tools, under View**, on by default.
5. **Dark shows the room at full strength at the top, falling into the page's own blue-black**, the fall the profile's side B already uses, with the phase dim on top as on side A.
6. **Light shows the room as a wash** over the light page.

Changed from the mockup while building, for contrast:

7. **A daytime Weather sky is deepened by .45 of the page's blue-black in Dark** (the mockup used .3), and **Light's wash is .35** (the mockup used .45). With these, white text stays at 5.4:1 or better over every room in Dark, and black text at 5.4:1 or better in Light, Night sky and a clear night's Weather sky included. At the mockup's values a bright daytime sky and the darkest rooms in Light came in under 4.5:1.

---

## LR1: the room behind the library

- `src/library/room-colour.js`: one `.lib-room` layer at the top of `<body>`, right after `.sky-bg`. It sits outside `#route-library` because the route's entry animation moves the route, and a fixed layer inside it would move too. It carries `data-finish` from `displayShelfFinish(S.shelfFinish, S.roomsFound)`, so `[data-finish]`'s `--room-sky` (`18-storefront.css`) paints it. Night sky and Weather start `night-sky.js` / `weather-room.js` on it, the same as the profile; a change of room builds a fresh layer, which stops the old one's timers.
- `shell/routes.js`'s `showRoute()` shows the layer only while the Library route is on screen (`setLibraryRoomOnScreen()`), and picks up a room changed on the profile on the way back. `main.js` draws it once after `restoreMeta()`.
- `35-library-room.css`: the dark and light rules above. The Weather room's moving layers stay off in the library. `34-weather.css`'s twelve skies take `.lib-room` beside `.profile-sides`.

## LR2: white or black secondary text

- `--muted` and `--muted-2` are `--paper`'s own colour now: `#EFE9DF` in Dark (`00-base.css`, `22-theme.css`'s dark block), `#26202C` in Light (`22-theme.css`'s two light blocks). `player/clock.js`'s per-phase pairs, which `drawSun()` writes inline, are the same white or ink in every phase. The always-dark surfaces that set their own `--muted` (gatefold, picture sleeve, sealed record) take the white too.
- Placeholders in the search field and the gatefold's note field fade to .65, so a hint still reads differently from typed text (the username field already had .7).
- Share cards (`src/share/styles.js`) keep their own colours: they are pictures, not the app.

## LR3: the switch

- `S.libraryRoomColour` (on by default), saved in prefs and the backup like the other Library tools switches. `#libRoomToggle` in Library tools, under View: "Room colour · Your room's sky behind the library". Off, the library keeps the plain page sky.

## LR4: the room was there, but painted over

From Ken (Dec 30): "The room colors are not visible in the background of the library view."

- **Cause:** FT8 (`docs/41_FIT.md`, Dec 15) gave `html` its own background so the strip under the tab bar matches the bar. A browser only paints `body`'s background on the page itself while `html` has none. From then on `body`'s flat `--sky2` was painted on `body`'s own box, over the fixed `z-index:-1` layers at the top of `<body>`. That hid `.sky-bg` (the page sky, its grain and the seasonal tint) on every screen, and `.lib-room` from the day LR1 shipped. The room colour was being drawn, in the right colour, underneath. The switch, the saved setting and the colours themselves were fine.
- **Why the profile still showed its room:** `.profile-sides` is its own stacking group (PS6), so its sky was never under `body`.
- **Fix:** `body{isolation:isolate}` in `00-base.css`. The layers now paint over `body`'s colour and under the content. `html` keeps `--chrome-solid`, so the strip on the iPhone stays as FT8 left it.
- **Also comes back:** the page's own sky behind Listening, Records, Settings and the profile in Light, where `body`'s flat colour had covered it since Dec 15.
- **Tests:** `tests/unit/library-room.test.js` holds that `body` is isolated whenever `html` paints a background and a layer under `<body>` sits at `z-index:-1`.
