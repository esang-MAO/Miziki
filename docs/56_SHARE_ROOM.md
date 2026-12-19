# 56 · Share cards in your room colour, and a spinning Now Playing video

**Goal:** the two share cards should look like Miziki at full size and feel like they came from your own room. The record stands on your room's shelf under your room's sky, the type is the design's size, and the Now Playing card can go out as a short video with the record turning.

Mockup Ken approved on Dec 19, 2026, after five rounds of changes on the same page: every card in all seven room colours, story and square, today beside proposed, and real 5, 10 and 15 second MP4s of the spinning card.

## What was wrong

1. **Everything was half size.** The composers used FS8's design values as pixels, but the frames in `docs/design/from-scratch` are drawn at half the 1080 export. Titles were 56 px on a 1080 card, the Pressings card's names 18 to 24 px, the footer's "from the crate of" 14 px.
2. **Flat and centred.** No shadows, centred text, and frame 05's size-and-speed sticker never made it in.
3. **The cards didn't know your room.** The Night style tinted the sky by time of day; your room colour, the one thing that makes your profile and library yours, never reached a card.
4. **The Pressings card** was a dense grid of small tiles with tiny chips above.

## Decisions

1. **Room is the default style, in place of Night.** Cover and Paper stay in More options. A saved `'night'` reads as Room (`shareStyleFrom()`, `storage/prefs.js`), so nobody's choice is lost.
2. **The room colour** is the one the profile shows (`displayShelfFinish(S.shelfFinish, S.roomsFound)`), so a colour you haven't found yet shows as Sundown here too. The sky fills the top of the card; a full-width shelf in the room's shape colour, with its lit top edge, crosses the card; the words sit on the dark room below it (`shape2` fading to `#0E1418`), which keeps them readable on the light skies (Sea glass, a sunny Weather).
3. **Night sky** paints the real sky over you at the moment you share (`skySvg()` for your place, kept to the bottom so its horizon meets the shelf). **Weather** paints the sky the Weather room shows for the weather now (`lastWeather()` → `WEATHER_SKIES`, the same gradients as `34-weather.css`), or the room's stand-in before any answer.
4. **The room's lit edge is the card's one coloured line**: the "Spun at" words, a scarce pressing's name and the wordmark's rings. Ink's lit edge is near white, so Ink keeps Miziki's amber.
5. **Now Playing:** the jacket stands on the shelf with the record in front of it, over its right third (Ken: "have the record be on top of the cover similar to the pressing cards"). The record keeps the app's own paper label (a fermata label was tried and taken back). A sticker on the jacket gives the record's real size and speed from `S.recordFormat` ("12″ · 33⅓", "7″ · 45"). Below the shelf, left-aligned: title (Antonio 112, two lines on a story, one on a square), artist, album · year, **the pressing** with a small chip of it ("WOAD & MADDER PRESSING"; none for plain black Jet, every record's starting pressing), then the spin line with "Spun at golden hour" in the room's colour. A rare pressing, whose own art is its label, still stands alone without a jacket.
6. **Pressings:** a large "PRESSINGS" title on the sky with "+ N MORE · NEWEST FIRST" beside it, one row of found chips per family with the family's name at its left, then the records three to a shelf, cover leaning behind and pressing in front, names under each shelf. Three shelves on a story (9 records, was 12) and two on a square (6). QC2's rules hold: only found pressings, no counts.
7. **Footer** on both: a hairline, the wordmark at the left, and "from ken's crate" at the right with the name brighter (Ken: "from [user]'s crate ... instead of from the crate of [user]").
8. **The spinning video** (Now Playing only): Picture or Video under the format, and 5, 10 or 15 seconds. The preview turns while Video is picked (still under Reduce Motion). The record turns at its real speed, 200° a second at 33⅓ and 270° at 45, with a still band of light across the grooves so a plain black record reads as turning. The video is silent.
9. **Two taps for a video.** "Make a 10-second video" records it, then Share and Save hand over the file. A phone only lets a page open its share sheet straight after a tap, and making the video takes as long as the video, so one tap can't do both.
10. **No new dependency.** The browser records the canvas itself (`canvas.captureStream()` + `MediaRecorder`), as MP4 where it can (Safari, recent Chrome) and WebM elsewhere. Browsers that can't record a canvas don't show Video at all.

## SR1: the room style and the two cards

**Changes:**
- `share/room-kit.js` (new, pure): `roomShareKit(room, loadImage)`, the Room kit with `paintBg(ctx, w, h, horizon)` and `ledge()`; `WEATHER_SKIES`/`weatherSky()`; `skyStops()`; `roomAccent()`.
- `share/styles.js`: `resolveShareStyle(style, artURL, room)` returns Room for `'room'`, `'night'`, anything unknown and Cover without art; Cover and Paper gain `ledge` and `hairline`. `nightSkyKit()`/`SHARE_BG` are gone. `drawShareFooter(ctx, kit, {left, right, lineY, format, ownerName})` and `crateLineParts()`.
- `share/now-playing-card.js`: redrawn per decision 5. Pure helpers `nowPlayingLayout()`, `pressingLineText()`, `spinSummaryParts()`, `formatStickerText()`; `composePlayerShareImage({withDisc, scene})` for the video.
- `share/pressings-card.js`: redrawn per decision 6. `PRESSINGS_SIZES`, `pressingsShelves()`, `ownedFamilies()`; `GRID_ROWS.story` is 3.
- `share/sheet.js`: `gatherRoom()` for both cards, the sticker text, the Room chip's swatch in the user's own sky.
- `storage/prefs.js`: `shareStyleFrom()`; `storage/meta.js`, `sync/backup.js` read through it; `S.shareStyle` defaults to `'room'`. Markup: the Night chip is now Room (`.style-room`).

## SR2: the spinning video

**Changes:**
- `share/spin-video.js` (new): `canRecordSpinVideo()`, `pickVideoType()`, `discAngleAt()`, `drawSpinFrame()`, `recordSpinVideo()`, `startSpinPreview()`, `spinVideoFilename()`.
- `share/now-playing-card.js`: `composeSpinScene()` (the card without its record, the record on its own canvas, where it sits) and `drawDiscShadow()`.
- `share/sheet.js`: Picture/Video (`setShareMedia()`), the length (`setShareVideoSeconds()`), `shareMakeVideo()`, and `shareActionShare()`/`shareActionSave()` that hand over the picture or the made video. Any change to the card (style, format, length, Include) drops a made video; closing the sheet stops a recording.
- Markup: `#shareMediaSeg`, `#shareLengthSeg`, `#shareMakeVideo`, `#shareVideoNote`; `wiring/share.js` wires them.

**Tests (Claude runs):** `tests/unit/share-room.test.js`: `WEATHER_SKIES` against `34-weather.css`, sky stops for every room, accents, the footer's words, `shareStyleFrom()`, the sticker, the pressing line (none for Jet), the spin line's two parts, the Now Playing layout (the record on the shelf, in front of the jacket, inside the card, clear of the sticker), three and two shelves, owned families, the video type order, `canRecordSpinVideo()`, the record's angle at 33⅓ and 45, file names. `tests/unit/share.test.js` updated for Room and three shelves. Lint, unit, cycles, doc links, build.

**Preview focus (Ken runs, on iPhone and desktop):** Share from the player and from Profile › Records › Pressings in two or three room colours, Night sky after dark and Weather. Check the record stands in front of the jacket, the sticker reads 12″ · 33⅓ (and 7″ · 45 on a single), the pressing's name shows, and "from ken's crate". Video: pick it, watch the preview turn, make a 5-second video, then Share it to Instagram Stories or Messages and Save one. Change the length or format after making one: Make shows again. Close the sheet while one is being made.
