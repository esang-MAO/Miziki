# 60 · City rooms

Twenty-four room colours, one for each of 24 cities, each in that city's own light and colours (no logos or landmarks). A whole record that finishes while you're nearest a city finds that city's room, the same way the other room colours are found by listening (docs/51_FREE.md). Claude's Dec 20 mockup "Miziki: city rooms" shows all of them.

Written Dec 20 from a clone at `d110b80f`. One PR.

---

## Decisions

From Ken (Dec 20):

1. **City rooms in place of the five moment rooms** (full moon, new moon, solstice, equinox, blue hour), which were dropped: "No scrap these. What about location based room colours based on the major metropolitan city nearest to users?"
2. **More American cities.** "Add more American cities": 14 of the 24 are in the United States.
3. **One PR**, built from the mockup ("Yes").

Proposed by Claude on the mockup, which Ken OK'd:

4. **The nearest city always wins**, however far away it is, so everyone with location on can find one. Columbia, MD is nearest Washington; Honolulu is nearest San Francisco.
5. **Found by finishing a whole record** (in order, nothing skipped) with location on. It stays found after you leave, so travelling finds more. With location off no city room is found.
6. **Nothing new leaves the device.** The nearest city is worked out on the device from `S.sun.lat/lon`. Only the find is kept, in `S.roomsFound` like every other room colour (so it rides in the backup). The room's name does show a city you've been near; the privacy policy says so.
7. **Each room is the usual four values** (shape, darker shape, edge light, sky), plus one still touch of weather or light over the sky (city lights, haze, blossom, drizzle, rain, a lamp in fog, mist, the river, storm cloud, wet street light or the sun) on the profile's side A and the library's room. The swatch and the share card keep the plain sky. Nothing moves.

---

## CR1: the city rooms

| City | Room | Touch |
|---|---|---|
| New York | Hudson dusk | city lights |
| Los Angeles | Smog gold | haze |
| Washington | Cherry blossom | blossom |
| Philadelphia | Brick dusk | city lights |
| Chicago | Lake wind | none |
| Detroit | Night shift | city lights |
| Atlanta | Peach haze | haze |
| Miami | Deco night | none |
| New Orleans | Gaslight | lamp in fog |
| Houston | Gulf heat | haze |
| Denver | Mountain light | sun |
| Phoenix | Desert dusk | none |
| San Francisco | Fog bay | mist |
| Seattle | Cedar rain | drizzle |
| Mexico City | Jacaranda | petals |
| São Paulo | Garoa | drizzle |
| London | Lamplight fog | lamp in fog |
| Lagos | Harmattan | haze |
| Kinshasa | River dusk | river |
| Cairo | Nile evening | none |
| Johannesburg | Highveld storm | storm cloud |
| Mumbai | Monsoon | rain |
| Tokyo | After rain | wet street light |
| Sydney | Harbour noon | sun |

- `src/profile/city-rooms.js`: `CITY_ROOMS` (id, city label, city-centre lat/lon, `detail`, note, the four values) and `nearestCityRoom(lat, lon)` (haversine; null with no real location). Pure.
- `shelf-finish.js`: the 24 follow the seven in `SHELF_FINISHES`, labelled by city, so the Room colour sheet, the library room and the share card take them as they are. `18-storefront.css` holds the same four values under `[data-finish]` (the room-colours test keeps the two in step).
- `36-city-rooms.css`: each touch, laid over that room's sky for `.profile-sides` and `.lib-room` only. (Painted by `room-air.js` since RP1, docs/80_ROOMS_REPAINTED.md.)
- `room-finds.js`: `roomFindsFor()` adds `{id, how: 'city'}` when `sun.lat/lon` are real; `foundLine(entry, now, place)` reads "Found Dec 20, near Lagos." `find-note.js`: "It turned up as Kind of Blue finished near Lagos." `history/sessions.js` needs no change (`checkRoomFinds()` already keeps the first find of each).
- Migration 034 widens `profiles.shelf_finish` to every id, with an undo. Nothing reads it while the social side is off.
- Privacy policy (doc and in-app): one added sentence on the city rooms.
