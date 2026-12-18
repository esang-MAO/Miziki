# 53 · The Weather room, then Live sky

Two ways to bring the weather into the room, found by listening like the other room colours (docs/51_FREE.md). The Weather room comes first; Live sky turns up later, once someone has spent time with both Weather and Night sky. Claude's Dec 18 mockup "Miziki: live sky and weather rooms" shows both.

Written Dec 18 from a clone at `0e2b7da7`. One PR per step, in order.

---

## Decisions

From Ken (Dec 18):

1. **Both, Weather first.** "Both, live sky can only be unlocked after a user has gotten both the weather and night sky room and used the each for a bit or some other similar unlock condition", then "Build Weather first" on the mockup.

Proposed by Claude on the mockup (Dec 18), which Ken OK'd:

2. **The Weather room is a seventh room colour** (`'weather'`) that shows only the weather and the time of day where you are, with no star map: clear, cloudy, rain, storm, snow or fog, each by day and by night.
3. **It's found when a whole record finishes while it's raining or snowing where you are** (a thunderstorm counts as rain). Its found line reads "Found Dec 18, in the rain." (or "in the snow.") and its note "It turned up as Kind of Blue finished in the rain."
4. **Live sky is a switch on Night sky, not a colour.** It turns up once you have both Weather and Night sky and have finished whole records with each as your room on three different days. Nothing counts it in view.
5. **Open-Meteo** is the weather service: free for a free app (a tip jar is allowed by its terms), no key, CORS-enabled, CC BY 4.0. Its credit line sits under Weather in the Room colour sheet.
6. **Location leaves the device only for this, rounded to one decimal place** (about 10 km): once when a whole record finishes until the Weather room is found, and at most once an hour while the room is on screen. Nothing is sent with location off. The privacy policy says so.
7. **No new packages.**

---

## WX1: the Weather room

- `src/weather/weather.js`: `currentWeather({maxAgeMs})`, the one GET to `https://api.open-meteo.com/v1/forecast?latitude=..&longitude=..&current=weather_code,is_day`. Only with a real location (`S.sun.lat/lon`). The last answer for a rounded place is kept in localStorage (`miziki.weather`, device-only, never in prefs or the backup), so a caller that can live with an answer up to `maxAgeMs` old sends nothing. `weatherKind(code)` maps WMO codes to the six kinds. Never throws.
- `room-finds.js`: `weatherFindFor(kind)`; `foundLine()` learns `rain` and `snow`. `find-note.js` learns the two moments.
- `history/sessions.js`: `checkWeatherFind()` after each whole record, until the room is found; one check, answered from the device when under 15 minutes old.
- `shelf-finish.js` and `18-storefront.css`: the seventh colour and its four tokens (the sky there is the stand-in). `prefs.js`/`meta.js` accept `'weather'`.
- `src/profile/weather-room.js`: `startWeatherRoom(holder)` from `sides.js`, like Night sky. It sets `data-weather` and `data-wx-day` on the holder and puts the moving layers in one `.wx` element; `34-weather.css` draws the twelve skies and the layers. Side A only, not in the light theme, still with reduced motion (no flash).
- The Room colour sheet shows Open-Meteo's credit under Weather.
- CSP `connect-src` gains `https://api.open-meteo.com`; CLAUDE.md's Security section and the privacy policy (in-app and docs) say what's sent and when.
- **Supabase:** migration 032 widens `profiles.shelf_finish` to accept `'weather'`. Nothing reads it while the social side is off; it only has to be in place before social comes back.
- Tests: the URL and rounding, the code mapping, the cache, no request without location, the find rule and its check, the found line and note, the layers, and the CSP.

## WX2: Live sky

- `S.roomDays` = `{weather: [dayKey, ...], sky: [...]}`: the days a whole record finished with each of Weather and Night sky as the room (as it shows, found gating applied), up to three each. Saved in meta, backed up and merged like `turntableProgress` (union of day sets); nothing is added once Live sky is found.
- `history/sessions.js`'s `checkRoomDays()` runs after each whole record. Once both rooms are found and each has three days (`room-finds.js`'s `liveSkyReady()`), Live sky is found: `S.roomsFound.livesky = {foundAt, how: 'days'}`, beside the colours so it's saved, backed up and merged with them. `shelf-finish.js` knows no such colour, so it is never shown as one.
- A note (`find-note.js`, kind `livesky`): "Night sky can show the weather now", with **Turn it on** (switches Live sky on and the room to Night sky, so it shows at once) and **Not now**.
- `S.liveSky` (prefs, off by default): a **Live sky** switch under Night sky in the Room colour sheet, shown only once found, with the same credit line. On, `sides.js` starts `weather-room.js` on the Night sky holder too (`data-live-sky`, your own profile only). `34-weather.css`'s weather skies now apply to the Weather room only, so the real sky stays and only the clouds, rain, snow, flash and fog are drawn over it; a clear sky adds nothing.
- Weather requests: at most hourly while the Weather room or Live sky is showing; the privacy policy says so.
- No Supabase change: a visitor would see their own sky and weather, as Night sky works now.
