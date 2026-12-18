# 50 · The profile, side A and side B

The profile is the only screen in Miziki drawn in wood and realistic materials. It mixes three drawing angles and four bits of hand lettering, and it ends in plain list rows. This plan redraws it as two sides of one record. Side A is your room, drawn as flat shapes that take the sky's colour. Side B is your record: a gatefold with your wall picks on the cover, your most played tracks, and your pressings in the inner sleeve. You flip between them like turning a record over. The Dec 17 sketch "Miziki profile redesign directions" (directions F and D, "F and D together") shows it.

It applies everywhere the profile shows: your own profile signed in, your own profile signed out or with no account, and a friend's crate.

Written Dec 17 from a clone at `59a594d`. Line numbers are from that commit, so re-find them before editing.

The steps run in order, one PR each. PS1 and PS2 redraw side A. PS3 adds side B and the flip on your own profile. PS4 gives friends' crates both sides. PS5 lays the two sides side by side on desktop.

---

## Decisions

From Ken (Dec 17), on Claude's Dec 17 sketch "Miziki profile redesign directions":

1. **Combine F and D as two sides you switch between** ("what if we took a combination of or users could switch between F & D", then "Sketch it", then "write the plan").
2. **It changes the profile everywhere, signed in or not** ("This should update the way the profile looks across the app, both when signed in or not").

Proposed by Claude (Dec 17); Ken confirms them by merging this plan:

3. **Side A, the room, is what opens.** Every visit to the profile starts on side A. Nothing remembers the last side.
4. **The room is flat.** The shelf unit, the turntable, the wall rail and the lamp become flat tinted shapes with one lit edge, as in sketch F. The wood grain, the wooden frames and the tilted ledge go. The 11 turntable styles keep their own outlines, drawn flat.
5. **Wood finishes become room colours, with the same saved ids.** `walnut` → Sundown (the default), `oak` → Midnight, `teak` → Ember, `ash` → Sea glass, `black` → Ink. Sundown and Midnight are free; Ember, Sea glass and Ink need Deluxe, as Teak, Ash and Black ash do today. Because the ids stay, `S.shelfFinish`, the saved prefs and the `profiles.shelf_finish` column (migration 027) don't change, and no migration is needed.
6. **A room colour tints the room, not the app.** The sky behind the room is still the live Sundown sky. The colour sets the shapes, their lit edge and a soft wash over the sky behind the room. Sundown takes its shapes from the live sky, so it changes through the day.
7. **The lamp keeps its light.** The four light layers keyed to `data-day-phase` stay. Only the lamp's own drawing goes flat.
8. **Hand lettering stays only on the header plate.** "in rotation" and "pressings, found while listening" go. The plate keeps "{name}'s crate" in Caveat on both sides.
9. **Side B, the record, has three parts.**
   - **Cover:** your first four wall picks in a 2 by 2 grid, with your name and record and pressing counts across the bottom. With fewer than four picks, your most played albums fill the gaps. With none, a plain sleeve shows your name.
   - **Side B list:** your four most played tracks (`topTracks(4)`) with play counts. "All" opens today's Top songs screen.
   - **Inner sleeve:** your found pressings as discs half out of their sleeves (today's found list). "Pressings" opens today's Records screen on Pressings.
   The Listening row moves to the bottom of side B. On your own profile signed in, the digging list goes there too.
10. **The switch is a Room/Record control at the top right, plus a swipe up.** It sits in the profile's header between the name plate and the Settings gear (`#appHeader`), and in the same spot on a friend's crate. Swiping up past the end of side A flips to side B; swiping down at the top of side B flips back. The turn is a 3D turn of about 400 ms; with reduced motion it is a crossfade.
11. **Tapping the turntable does what it does today.** It opens the player, or the record on the platter. The sketch's "tap the record to open the sleeve" is left out, because the turntable already has that job, and because Ken said the app should not explain itself, so there is no hint either.
12. **Signed in or not, your own profile is the same two sides.** Signed in only adds what it adds today: the visibility chip and friend requests under your name on side A, and digging on side B. Signed out, the sign-in card stays at the end of side A.
13. **A friend's crate gets both sides, in their room colour and turntable.**
    - **Side A:** their header, follow button and stats; their turntable with what they're spinning; their wall picks; their shelf with "Browse all"; then In common.
    - **Side B:** their wall picks on the cover; their picks as "Liner notes" with rating and sleeve note (replacing today's picks section), since their most played tracks aren't shared; their pressings in the inner sleeve (replacing today's pressings section); then Fresh for you, their digging list, their listening rhythm and their activity.
    Only signed-in people can open a friend's crate today, and that stays.
14. **On desktop both sides show at once,** room on the left and record on the right, with no Room/Record control. This replaces today's wall-left, shelf-right grid.
15. **Nothing amber is added.** The control is cream on the dark panel, like the app's other segmented controls, so the amber-scope test still passes.

---

## What's there today

- Your profile is built by `renderStorefrontSection()` (`src/profile/storefront.js` 333). Signed out or with no account, it calls `renderLocalStorefront()` (391); signed in, `loadAndRenderStorefront()` (458), which calls `renderStorefront()` (1155). Both draw the same order: header, wall (`storeWallSection()` 527), shelf unit (`storeShelfUnitSection()` 796), `storeListeningRow()` (146), `storePressingsTeaserRow()` (`src/profile/records.js` 223). Signed in adds the visibility row, the requests card (1193) and digging (1197); signed out adds the sign-in card.
- The wall is `storeWallSection()`, with `wallLamp()` (552), `wallLight()` (563), `wallFoundList()` (619) and `wallFoundCaption()` (629). Its wood comes from `--wood-*` tokens keyed off `.store-wall[data-finish]` (`src/styles/18-storefront.css` 296–301), and its light layers from `:root[data-day-phase]` (314–344).
- The shelf unit is `renderShelfUnit()` (`src/profile/shelf-unit.js` 355). It sets `data-finish` (357), and the turntable inside it is `renderTurntable()` (`src/profile/turntable.js` 105), drawn side-on. `--wood` appears 57 times in `18-storefront.css`.
- Tapping the turntable is `shelfTurntableTap()` (`storefront.js` 927): it opens the player, or the record on the platter. `hintTurntableTap()` (938) glows it once per launch.
- Finishes are `SHELF_FINISHES` (`src/profile/shelf-finish.js` 7) with `displayShelfFinish()` (26) gating Deluxe. The picker is `src/profile/shelf-finish-sheet.js` (`finishSwatch()` 19, `pickFinish()` 41). The saved value is `S.shelfFinish` (`src/state.js` 557), pushed to `profiles.shelf_finish` through `pushShelfChoice()` (`storefront.js` 497) and `src/miziki-social.js` 437. Migration 027 checks the five ids.
- Most played tracks come from `topTracks()` (`src/history/achievements.js` 141), used by `renderTopSongsScreen()` (`src/profile/screens.js` 689).
- A friend's crate is `renderFriendStoreContent()` (`src/social/screens/friend-store.js` 497): plate, header, bio, follow, stats, now spinning, rhythm, In common, picks (`friendPicksSection()`, 173), Fresh, digging, the shelf unit (`loadFriendShelfUnit()`, 385), pressings (`friendPressingSection()`, 458) and activity.
- Desktop is `.profile-desktop-grid` (`src/styles/23-desktop.css` 446 onward), wall left and shelf right at 1024px and up.
- Tests that touch these parts: `tests/unit/shelf-unit.test.js`, `turntable.test.js`, `turntable-tap.test.js`, `profile.test.js`, `records.test.js`, `cube-spine.test.js`, `amber-scope.test.js`, and `tests/client.test.js`.

---

## PS1: room colours, and a flat shelf and turntable

**Read first:** `src/profile/shelf-finish.js`, `shelf-finish-sheet.js`, `shelf-unit.js`, `turntable.js`; the shelf and turntable parts of `18-storefront.css`.

**Changes:**
- `SHELF_FINISHES` becomes the room colours of decision 5: same ids, new labels and notes, and for each a shape colour, a darker shape colour, an edge light and a sky wash. `displayShelfFinish()` keeps its Deluxe rule.
- `18-storefront.css` gets `--room-shape`, `--room-shape-2`, `--room-edge` and `--room-wash` (since PS6 `--room-sky`) keyed off `[data-finish]`, in place of the `--wood-*` tokens. Sundown's shapes are mixed from `--sky3` so they follow the live sky (decision 6).
- The shelf unit and its cubes are drawn flat in those colours, with the one lit top edge. The turntable styles keep their outlines, filled flat with the shape colours and the edge light.
- The picker sheet is titled "Room colour", and each swatch is a small flat room in that colour.

**Tests (Claude runs):** every saved id maps to one room colour; a Deluxe colour falls back to Sundown without Deluxe and the saved value stays; no `--wood-` token is left in the shelf or turntable rules; all 11 turntables still render; a friend's published `shelf_finish` still picks their colour.

**Preview focus (Ken runs):** on iPhone, open the profile at a few times of day and try each room colour. The shelf and turntable should read as flat shapes in the room's colour, with the Sundown colour changing with the sky.

**Removes:** the wood grain on the shelf and turntable, and the wood names Walnut, Oak, Teak, Ash and Black ash.

**Not in this step:** the wall, the lamp and side B.

---

## PS2: the flat wall

**Read first:** `storeWallSection()`, `wallLamp()`, `wallLight()`, `wallFoundList()` and their CSS.

**Changes:**
- Wall picks sit flat on the room, with a soft shadow, above one flat rail in the room's shape colour with its lit edge. The tilt and the wooden ledge go.
- The lamp is drawn flat in the shape colour. Its light layers stay (decision 7).
- The captions "in rotation" and "pressings, found while listening" go (decision 8). The section label stays "On the wall".
- The found pressings lose their wooden frames and show as plain discs until PS3 moves them to side B.

**Tests (Claude runs):** no `--wood-` token is left anywhere; the wall renders with zero, one and three picks; the light layers still follow `data-day-phase`; Caveat is used only by the header plate in the profile.

**Preview focus (Ken runs):** on iPhone, open the profile in the morning and at night, and compare it with sketch F.

**Removes:** the tilted ledge, the wooden frames, the wood tokens and the two hand-lettered captions.

**Not in this step:** side B and friends' crates.

---

## PS3: side B and the flip on your profile

**Read first:** `renderLocalStorefront()`, `renderStorefront()`, `storeListeningRow()`, `storePressingsTeaserRow()`, `wallFoundList()`, `renderTopSongsScreen()`; `src/shell/nav-stack.js`.

**Changes:**
- New `src/profile/record-side.js`: `renderRecordSide({name, picks, coverFill, list, pressings, extras})` draws the cover, the side B list and the inner sleeve (decision 9). Your profile passes `topTracks(4)`, your found pressings, the Listening row and, signed in, digging.
- `renderStorefrontSection()` builds both sides inside one `.profile-sides` holder with `data-side="a"`. Side A is today's room, minus the found list, the Listening row and the pressings row, which move to side B. The sign-in card stays at the end of side A.
- The Room/Record control (decision 10) toggles `data-side`. Swiping up past the end of side A and down at the top of side B do the same. The turn is CSS; with `prefers-reduced-motion` it is a crossfade. Every visit opens on side A (decision 3).
- The control and side B work the same signed in, signed out and with no account (decision 12).

**Tests (Claude runs):** the profile opens on side A every time; the control flips both ways; the cover fills from most played albums when there are fewer than four picks and shows a plain sleeve with none; side B's list shows four tracks with counts; signed out shows no digging and keeps the sign-in card on side A; signed in shows the visibility chip and requests on side A and digging on side B; nothing amber is added.

**Preview focus (Ken runs):** on iPhone, signed out first and then signed in, flip to side B with the control and with a swipe, then back. Check the cover, the four tracks and the pressings, and that the flip feels like turning a record.

**Removes:** the found list, the Listening row and the pressings row from the room.

**Not in this step:** friends' crates and desktop.

---

## PS4: a friend's crate gets both sides

**Read first:** `src/social/screens/friend-store.js` whole, `src/profile/record-side.js`.

**Changes:**
- `renderFriendStoreContent()` builds the same `.profile-sides` holder and control. Side A and side B hold what decision 13 lists, in the friend's room colour and turntable.
- Side B's list is "Liner notes": the friend's picks with rating and sleeve note, built by `renderRecordSide()` with their picks as the list. Their pressings fill the inner sleeve.
- `friendPicksSection()` and `friendPressingSection()` are replaced by side B.
- A friends-only crate you can't open yet shows today's locked card, with no control.

**Tests (Claude runs):** a friend's crate opens on side A in their colour and turntable; side B shows their picks with notes and their pressings; Fresh, digging, rhythm and activity follow on side B when present; the locked card has no control.

**Preview focus (Ken runs):** on iPhone, open a friend's crate from the feed, flip it, and open a record from their liner notes.

**Removes:** the separate picks and pressings sections on a friend's crate.

**Not in this step:** desktop.

---

## PS5: both sides at once on desktop

**Read first:** `src/styles/23-desktop.css` from 440, and the `.profile-sides` markup from PS3.

**Changes:**
- At 1024px and up, `.profile-sides` is a two-column grid, side A left and side B right, for your own profile and a friend's. The control is hidden and `data-side` has no effect.
- Today's wall-left, shelf-right rules for `.profile-desktop-grid` go.

**Tests (Claude runs):** at desktop width both sides show and the control is hidden; below 1024px nothing changes from PS4.

**Preview focus (Ken runs):** on a computer, open your profile and a friend's crate at full width and at a narrow window.

**Removes:** the old two-column desktop profile grid.

**Not in this step:** anything else.

---

## After

All five steps were built and merged on Dec 17, after the plan itself in #574: PS1 in #575, PS2 in #576, PS3 in #577, PS4 in #578 and PS5 in #579. This section came in its own PR afterwards.

What changed from the plan:
- **PS3, `renderRecordSide()`:** it takes `{name, counts, covers, list, sleeve, extras}`, with the cover sleeves and list rows already built, rather than the picks and pressings the plan named. Your own profile and a friend's crate fill it the same way.
- **PS3, coming back from Top songs or Records:** going back keeps side B. Only a new visit to the profile opens on side A (decision 3).
- **PS3, pull to refresh:** it only starts on side A, so a swipe down at the top of side B turns the record back instead of refreshing.
- **PS4, class names:** side B's cover uses `record-front*`, because the record sheet (`src/styles/20-friend-store.css`) already owns `.record-cover`.
- **PS4, a friend's cover:** with fewer than four pinned picks, the gaps stay blank, because a friend's most played albums aren't shared.
- **PS4, a friend's inner sleeve:** the pressings chart stays under it, after the discs.
- **PS5, the swipe:** `src/profile/sides.js` ignores it at desktop width, so a touch laptop can't turn a side that is already showing.
- **PS5, the Listening screen:** `.profile-extras` keeps the desktop `display:contents` it had under the old grid, so that screen looks the same.

What reached the iPhone broken, reported by Ken on Dec 17:
- **Side A didn't look like the sketch.** The room colour tinted the shelf, turntable, wall and lamp instead of the room; the room stood on the plain dark page with no sky; the old sconce was still drawn; and the warm glow only came on at dusk and night. PS6 fixes this (below).
- **Side B didn't look like the sketch either.** Plain dark page, name band under the cover, orange tiles for missing art, dark inner sleeves, and raw song keys in Top songs. PS7 fixes this (below).

### PS6: the room takes the sky
- `--room-wash` became `--room-sky`: each room colour is now a fixed sky gradient behind side A, and the room's pieces stay dark shapes against it. Sundown's sky is the sketch's dusk, and its shapes no longer follow the live sky. Ink, which the sketch doesn't draw, is a near-black sky.
- `.profile-sides` is its own stacking group (`z-index:0`), so its fixed `::before` sky paints over the page's background instead of under it. That was why no colour showed behind the room.
- At dusk and dawn the sky dims a little, and at night more, through `--room-dim`.
- The lamp is the sketch's pendant (cord, dome shade, warm bulb), and its glow is always on: softer by day, full at night. The cool, gold and dim wall layers are gone.
- Text on side A has a soft shadow so it stays readable on the bright middle of the sky.
- Light theme keeps its pale page, as before.

### PS7: the record side matches the sketch
- Side B stands in the room colour's sky too, falling to near black by the bottom (`--room-back-b`), as the sketch's record side does. Desktop, which shows both sides at once, keeps side A's sky behind both.
- The cover is one sleeve with rounded corners and a deeper shadow. Your name, large and in capitals, and your counts sit across its bottom over a dark fade, instead of on a solid bar.
- Only records with artwork go on the cover. A pick with no art stays on the wall, and the next record with art takes its place; the rest of the grid stays in the room colour. With no art at all, the cover is the plain sleeve with your name. A friend's cover is unchanged, because their art never reaches this device.
- The inner sleeve holds each disc standing up out of a paper sleeve, the sleeve's lip over its lower half, alternating two paper shades.
- `topTracks()` names a song with no display snapshot (counted on another device) from the library, and failing that from its own key with each word capitalised, so Side B and Top songs never show "artist|album|title".

### PS8: the header over the sky
- Ken found on Dec 17 that after PS6 the profile header (the plate, the Room/Record switch and the gear) had disappeared. The sky is a fixed layer inside `.profile-sides`, which is positioned with `z-index:0`, so it painted over the header, which wasn't positioned. `.top.on-profile` is now `position:relative; z-index:1`, with no background, so the sky still shows behind it.

### PS9: real turntables and neutral shelving
- Ken asked on Dec 17 that the turntables still look like their real counterparts, and that the shelves be a neutral shelving colour. PS1 had filled every turntable and the shelf flat in the room colour, which made the eleven decks read as one silhouette and the shelf as part of the room.
- Each turntable is drawn in its own materials again, as before PS1: the wood console with its smoked lid, the silver linear slab, the black direct-drive deck with its strobe dots and target light, the acrylic clear deck, the grey broadcast deck, the white upright, the stone slate, the radiogram's walnut and lit dial, the green lathe and the brass horn. The outlines didn't change.
- The shelf unit, its cubes and the wall's picture rail are one oak in every room (`--shelf-*` tokens), Ken's pick from three woods in the mockup, with each cube shaded inside again. The room colour lives only in the sky now, so the Room colour sheet's preview shows the shelf in front of that colour's sky.

### PS10: Night sky room and shelf wood
- Ken asked on Dec 17 for a sixth room colour that is the real night sky over the person, with the stars, constellations, Moon and planets where they are for their location, and for a choice of shelf wood. He approved a mockup of each before this was built.
- **Night sky** (`sky`, Deluxe like Ember, Sea glass and Ink): `src/profile/night-sky.js` draws the sky as an SVG and sets it as the holder's `--room-sky`, so it stands behind side A and fades under side B like any other room colour. It repaints every 5 minutes while the profile is open. The fixed gradient in `18-storefront.css` is only the swatch and the moment before the first paint. The phase dim (`--room-dim`) stays off, because the sky is already as dark or light as it is outside.
- The positions are worked out on the phone by `src/profile/sky-math.js` (sidereal time, the Sun, the Moon with parallax, Mercury to Saturn), within about half a degree of a full ephemeris. The stars come from `src/profile/sky-data.js`: about 1,600 stars to magnitude 5.0, the constellation figures, and the names of the brightest stars and constellations. It is generated by `scripts/build-sky-data.mjs` from d3-celestial's data (BSD-3, notice in the file; positions from Hipparcos).
- The place is the one Sundown already uses (`S.sun`), so nothing new is asked for and nothing about the location leaves the phone. Without one, the sky is drawn for a rough spot taken from the time zone.
- The view faces south (north in the southern hemisphere), turned halfway toward the Moon when it is up near that side, with the horizon near the bottom. By day the sky is blue with only the brightest stars and the Sun.
- A friend's crate in Night sky shows the sky over the viewer, not over the friend.
- `night-sky.js` and its data load only when Night sky is showing.
- **Shelf wood** (free): maple, oak or walnut, oak the default, picked under the room colours in the Room colour sheet. It is saved as `S.shelfWood` in prefs and set as `data-wood` on the sides holder and the sheets' previews, where it swaps the `--shelf-*` tokens. `tests/unit/shelf-wood.test.js` holds the CSS in step with `src/profile/shelf-wood.js`.
- **Supabase:** migration 031 lets `profiles.shelf_finish` hold `sky` and adds `profiles.shelf_wood`, with the same column grant 027 used, so friends see both. Its undo moves anyone on Night sky back to Sundown first.

Not caused by this plan, but seen while it ran: "Workers Builds: miziki" fails on PR branches and passes on main. `tests/unit/day.test.js`'s "computeRate: the down-leg still honors S.pace" test failed once on a run and passed on the next, because it depends on the clock moving between two reads.
