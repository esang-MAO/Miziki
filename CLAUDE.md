# Miziki

A local-first music player for iPhone (installed from Safari to the home screen), served from Cloudflare Workers at
https://miziki.app/miziki.html. It plays FLAC, WAV, ALAC and MP3 files the user picks from their device. Nothing is uploaded. An optional social layer (Supabase) sits on top, and the player must work fully without it.

Long-term plan: finish modularizing the codebase, build out the Supabase social layer, then wrap the app with Capacitor for the App Store.

**This file documents current state only.** For the history of how any of this came to be — which PR introduced a field, why a design changed, what a past bug was — read `git log`/`git blame` and `docs/CHANGELOG.md`, not this file. When you extend a module, update this file's description of it to match the new current state; don't append "since step N" narration here.

## Repo layout

- `miziki.html` — the markup shell: CSP/referrer meta tags, `theme-boot.js` (pre-paint theme), stylesheet links in cascade order, the tab bar/sidebar, mini-player, crate/library/profile routes, full-player overlay with desktop side panel, gatefold, sealed-record/picture-sleeve sheets, Sundown sheet, EQ/queue/share/credits/edit sheets, then `<script type="module" src="src/main.js">`, which imports `src/miziki-social.js` for its side effect as its very first import (so `MizikiSocial` is global before the rest of `main.js` runs).
- `src/main.js` — the boot file: imports what it needs, calls each `wireX()` from `src/wiring/` once, runs the startup sequence, then `restoreLibrary()` (opens storage, loads tracks, restores state, rebuilds indexes, heals thumbnails/details/crate-art/loudness/hooks, inits `MizikiSocial`, runs the launch intro) and wires backup-sync's `onBackup('applied', ...)` listener. The one module allowed to import `renderTracks`/`applyDiscVariant`/`renderProfile`/`isProfileRouteVisible` together — a module, not a classic script.
- `src/wiring/` — one file per UI area, each exporting a single `wireX()` that only attaches listeners: lifecycle, transport, library-view, search, import, library-management, gatefold, sundown, character, edit, account, share, overlays, routes, pull-refresh.
- `src/state.js` — exports `S`, the one app-state object (audio graph, tracks/queue/mode, character/EQ/loudness/mono-balance, sessions, Sundown/day-arc fields, sync bookkeeping, theme, privacy flags, assorted runtime-only fields) and `current()`. Also the two social config constants. No imports — every other module can safely depend on it.
- `src/storage/` — `idb.js` (raw IndexedDB wrapper for database `miziki`; closes on `onversionchange`, degrades on `onblocked`); `prefs.js` (`serializePrefs`/`parsePrefs`, plus forward-compatible round-tripping of unknown keys); `repo.js` (named storage interface over the IndexedDB stores; `tracks.audio(id)` is the one door outside this folder a track's stored audio bytes come through — BD18, docs/38_BEFORE_THE_DOMAIN.md — so the native build's eventual swap to files-on-device only has one place to change, guarded by `tests/unit/tracks-audio-door.test.js`); `meta.js` (`queueSave`/`restoreMeta`/`applyPrefs` — debounced persistence that re-applies every setting on load).
- `src/shell/` — the navigation shell: `nav-stack.js` (the one history-based layer stack every overlay/sheet registers with; also the global Escape-key handler); `mini-player.js`; `sidebar.js`; `routes.js` (route switching, Sundown-sheet redirect, library scroll lock); `header.js`; `player-overlay.js`/`start-sequence.js`/`handoff.js`/`put-away.js` (the open/close/hand-off/put-away ceremonies — iOS-gesture-sensitive, rule 9); `player-side-panel.js`; `sundown-sheet.js`; `pull-refresh.js`.
- `src/util/` — small leaves: dom, async, text, math, `motion.js` (`REDUCED`), `viewport.js` (desktop breakpoint); `debug-log.js` (LI5/BD13 — a tiny in-memory ring buffer of caught errors, `logError()`/`debugLogEntries()`, never stored/synced/uploaded; `formatDebugLog()` is the pure formatter `profile/debug-log-sheet.js`'s "Copy error log" row shows and copies; `BUILD_ID` is a short git SHA substituted at build time by `vite.config.js`, `'dev'` otherwise).
- `src/record-art/` — `tiers.js` (quality tiers, key helpers, variants); `metals.js`; `looks.js` (`applyDiscVariant`, look picker); `peek.js` (shared pressing-peek drawing); `etchings.js` (dead-wax); `format.js` (pure: side-split, the 7″/10″/12″ format table, speed override, rotation Hz, naming/encoding).
- `src/pressing/test-pressing.js` (TP1, docs/44_TEST_PRESSINGS.md) — a playlist started from its own page plays as one record, a test pressing: `testPressingFor()` (what the playlist page passes `setQueue()` as `opts.testPressing`; any other start passes none, which ends it), and `recordTracks()`/`recordSides()`/`sameRecord()`/`recordKey()`, the record a song is on (the test pressing, or its album as before). Since TP2 the player asks these, never `albumTracks()`/`splitSides()`/`albumKey()` directly, wherever a record's sides, boundaries or seeds are concerned (transport, clock, queue, runout, mini-player); the white label is `.label.test-label`. `src/pressing/test-jacket.js` (TP3) is the playlist page's white jacket: `buildHouseSleeve('test', …)` on the front, the back's sides from `pressingSides()` (the same split the player plays). Since TP4 the player's sleeve is that jacket too: `sleeveArtFor()` and the outgoing sleeve ask `playingJacket()` first, and the resting card's turn-over line and Flip come from `recordSides()` for a test pressing. `S.testPressing` is runtime only, never saved.
- `src/sundown/` — `day.js` (seven-phase day model, pure); `sun-math.js` (BD19, docs/38_BEFORE_THE_DOMAIN.md — `solarEvent`/`solarNoon`/`solarAltitudeAtNoon`, split out of `solar.js` so `day.js` could import them without importing `solar.js` itself, which otherwise imported back from `day.js`); `arc.js` (Day Arc v2 dial model, maintained independently of `day.js`); `solar.js` (sun-position math, `computeRate` — the one place Pure's rate-always-1 rule lives); `location.js` (geolocation, fallback sun times, midnight recompute); `rhythm.js` (listening-rhythm pure logic).
- `src/crate/` — `constants.js`, `geometry.js` (shared with launch intro), `tiers.js` (art cache), `model.js` (grouping/sections/virtual bins), `view.js` (rendering, gesture; `openCrateAlbum()` is the one sealed → single → gatefold routing every album entry point — the crate, the Albums tab, an artist's album drill-down — opens through; GF12, docs/29_GATEFOLD.md, retired the separate desktop detail panel, so tapping a record opens the gatefold's wide spread on desktop too). `pick.js` (PK1, docs/45_PICK_A_RECORD.md) chooses the record "Pull one for me" pulls: `pickRecord()` over `pickCandidates()` (album records quiet 30+ days, never the playing one or the last 5 pulls in `S.crate.recentPicks`, runtime only) weighted by `pickWeight()` (the share of its plays in the current phase); `pickTarget()` finds which copy to land on.
- `src/launch/intro.js` — the launch-intro sequence: card-stack animation, last-played-album resolution, its setting.
- `src/player/` — `sleep-timer.js`; `eq-sheet.js`; `transport.js` (`load`/`play`/`pause`/`seek`/`startSource` — the iOS-gesture-critical path, rule 9); `clock.js` (the render loop, sky/phase/label mirrors); `background.js`; `controls.js`; `scrub.js` (spin-to-scrub and real scratch audio); `buffers.js` (decoded-audio LRU cache); `queue.js`.
- `src/audio/` — `engine.js` (the Web Audio graph: Pure/Vinyl routing, character chain, output stage — see "How the app is put together"); `mode.js`; `scratch-processor.js`/`limiter-processor.js` (AudioWorkletProcessors, classic scripts); `level-match.js`; `loudness.js` (BS.1770 loudness/true-peak, pure); `eq.js` (EQ's pure half); `hook.js`/`hook-preview.js` (hook detection, pure).
- `src/ui/` — `path-note.js`, `haptic.js`, `theme.js` (Auto/Light/Dark/Nychthemeron); `house-sleeve.js` (BD14b, docs/38_BEFORE_THE_DOMAIN.md — the four house sleeves a record with no art draws in: `houseSleeveKind()`/`plainSleeveKind()` pick which, `buildHouseSleeve()` builds the element).
- `src/theme-boot.js` — anti-flash head script: sets `data-theme` from a `localStorage` mirror before CSS applies.
- `src/sw-template.js` (BD14, docs/38_BEFORE_THE_DOMAIN.md) — the offline service worker's source: a pure `shouldServeFromCache()` (same-origin GET for a precached file → cache; everything else — cross-origin, non-GET, Range — through to the network untouched) plus the worker's own `install`/`activate`/`fetch` listeners, guarded so the file is also safely importable under plain Node for `tests/unit/sw-template.test.js`. `vite.config.js`'s `serviceWorkerPlugin()` substitutes in the real precache list and build id at `closeBundle`, writing the result to `dist/sw.js`; `src/main.js` registers it (production builds only) after the launch sequence starts.
- `public/` (BD14) — static files Vite copies verbatim to `dist/`: `manifest.webmanifest` and `icons/icon-{180,192,512}.png` (rendered by hand via `scripts/render-icons.mjs`, checked in rather than regenerated on every build).
- `src/library/` — `model.js`; `tags/` (byte-level format parsers, pure); `import.js` (import loop, dup detection, loudness/hook measurement); `duplicates-ui.js`; `edit.js` (overlay edits, undo, format override); `delete.js` (deletion, Forget Library — clears only `tracks`/crate-art/thumbnails, never stats/settings); `duplicate-scan.js`; `credits.js`; `sidecar.js` (BD9, docs/38_BEFORE_THE_DOMAIN.md — pure sidecar-image detection: `isPageImageName()`, `isBackCoverName()` (BD10) and by-album-folder grouping, moved out of the removed booklet feature for BD10's back-cover auto-detection, which now reuses it); `artist-shelves.js` (the artist page's local shelves — Your most spun, You & [artist], Your pressings — read-only over on-device stats, docs/21_ARTIST_PAGE.md); `connected.js` (the artist page's Connected shelf — related artists' records from the shared MusicBrainz cache, docs/20_CONNECTED.md); `favorites.js` (system playlist); `search.js`; `view.js` (library screen render/select, `renderTracks`; GF12's `openAlbumFromLibrary()` is the Albums tab's and an artist's album drill-down's entry into the gatefold — see `src/gatefold/`); `sealed.js`; `thumbs.js` (thumbnail gen/healing).
- `src/lyrics/` (docs/43_LYRICS.md) — `lrc.js` (`parseLrc` → `{timed, lines:[{t, text}]}`, `lineAt`, `hasWords`; pure); `sylt.js` (ID3 `SYLT` frames, milliseconds only); `read.js` (`readEmbeddedLyrics(trackId)`: the best lyrics a stored file carries, timed before untimed, walked from each format's own headers with `Blob.slice()` so only the tag bytes are read; `readLyrics(trackId)`: what the Lyrics screen shows, a saved `.lrc` file first, then the file's own timed lyrics, then a saved LRCLIB lookup, then the file's untimed ones — decision 8); `lrclib.js` (`lookUpLyrics(track)`: the one LRCLIB GET, on a tap only — see Security); `view.js` (Lyrics mode in the full player: `toggleLyrics`/`exitLyrics`, `syncLyrics()` from `drawTime()`, never in the playback path; `S.lyricsOpen` is per session, never saved).
- `src/gatefold/` — `view.js` (open/close, tracklist, side splits, hand-off, the back-cover turn-over); `back-cover.js` (the Miziki default back's data/DOM builder, plus GF6's own back-cover photo storage/sync hooks; BD10, docs/38_BEFORE_THE_DOMAIN.md, added `albumBackCoverIsUnset()` and a `setAlbumBackCoverImage(albumId, blob, opts)` opts param — `{autoDetected:true}` skips the sync claim entirely, so an import-time sidecar match stays device-only); `sealed-front.js` (the sealed-record pre-play screen — cover under shrink wrap, peeled from the top-right corner to break the seal and open the real gatefold; "Turn it over first" previews the back cover without committing); `picture-sleeve.js` (single-track singles). GF11: after sunset (`isAfterSunset()`, `src/sundown/day.js`, read once when the gatefold opens), `view.js` hides the format line/the wear line and dims the sleeve paper and label (GF14 moved Pin, and BD11, docs/38_BEFORE_THE_DOMAIN.md, removed Share record outright, so neither is part of this rule any more). GF12: the gatefold is the one album view everywhere — the Albums tab's and an artist's own album drill-downs open it too (`library/view.js`'s `openAlbumFromLibrary()`), through the same `openCrateAlbum()` routing the crate uses; the "···" menu (day or night) now also carries Track order (an in-place reorder mode over `S.albumOrder`/`S.albumSort`, replacing the old sort bar), Remove album, Select, and a "Record look…" row (shown only once an album has earned more than one look; opens the same look picker as the full player's own `#lookBtn`, for this album rather than whatever's on the platter — docs/31_PRESSINGS_AND_LOOKS.md). This plan is complete (GF0-GF12 done): docs/29_GATEFOLD.md.
- `src/history/` — the only place writing listening counters: `played.js`, `sessions.js`, `clear.js`, `achievements.js`.
- `src/profile/` — `badges.js`; `records.js` (pressings & metals screen); `rhythm-card.js`; `storefront.js` (shared by the profile's own storefront and a friend's); `shelf-unit.js` (ST2, docs/32_SHELF_AND_TURNTABLES.md — the rendered wood shelf unit storeShelfUnitSection() in storefront.js draws on the profile home, replacing GS8's flat cube grid for that one spot; `storeShelvesSection()` in storefront.js is still the unbounded grid friend-store.js's own crate browsing uses); `turntable.js` (ST2 + ST4 — all 11 turntable models, their CSS drawings, and `displayTurntable()`'s own Deluxe-gating/fallback rule, same posture as `shelf-finish.js` below); `turntable-sheet.js` (ST4 — the Edit crate › Turntable sheet, opened from a Settings row — a grid of only the turntables you have, every tap saving immediately, no preview-without-saving step since an unavailable model is never shown); `shelf-finish.js` (ST3 — the five finishes' data and `displayShelfFinish()`'s Deluxe-gating rule); `shelf-finish-sheet.js` (ST3 — the Edit crate › Shelf finish sheet, opened from a Settings row); `settings.js` (sign-in, Account screen, device list); `privacy.js`; `legal.js` (synced with `docs/PRIVACY_POLICY.md`/`docs/TERMS_OF_USE.md`); `screens.js` (`renderProfile`, Settings screen); `debug-log-sheet.js` (BD13, docs/38_BEFORE_THE_DOMAIN.md — the Settings screen's "Copy error log" row, opened from `screens.js` via dynamic import; shows the exact text a tap on Copy will put on the clipboard before copying it, reusing the generic edit-overlay sheet pattern `shelf-finish-sheet.js` above already follows).
- `src/social/screens/` — `friend-store.js` (social nav stack, a friend's storefront, the record sheet); `home.js`. `src/social/demo.js` — `?social=demo` fixtures, dynamically imported so they never ship to users.
- `src/share/` — `styles.js` (shared primitives); `sticker-text.js` (`friendsStickerText()`, shared by a share card and `src/social/sticker.js`'s own badge); one composer per card type (`now-playing-card.js`, `pressings-card.js` — BD11, docs/38_BEFORE_THE_DOMAIN.md, removed the other three, `record-card.js`/`crate-card.js`/`season-card.js`, and their entry points); `sheet.js` (the one share sheet each remaining card opens through).
- `src/sync/` — `images.js` (re-encode/hash before upload); `backup.js` (the sync engine — never imports `library/view.js`/`record-art/looks.js`/`storage/meta.js`, to avoid their wide circular-import webs); `merge.js` (pure merge primitives); `backup-doc.js` (doc schema, conversion, versioning, checksum).
- `scripts/derive-makeup-table.mjs` — re-run if the Vinyl chain's topology changes; derives `level-match.js`'s makeup-gain table from a real render.
- `src/styles/` — numbered CSS files, cascade order matters; `fonts.css` self-hosts `@font-face`. `00-base.css` holds the token scale; `22-theme.css` holds light/Nychthemeron overrides.
- `src/fonts/` — self-hosted Antonio/Archivo/IBM Plex Mono, Latin subset, OFL licensed.
- `data/` — `wordmark.svg` (TY4, docs/22_TYPE.md — Antonio Bold outlines, drawn once; used as-is it's the "A" cut, rotated -12deg by the caller it's the "F" display cut, `.wordmark-mini` gets the filled-dot "C" cut, which holds at sizes below 16px down to favicon scale, where an open ring's stroke would disappear); `fermata-icon.svg` (BD14a, docs/38_BEFORE_THE_DOMAIN.md — the app icon: one drawing at every size, a white fermata on `#C47F1E`, never placed inside the app UI); `sleeve-fermata.svg` (BD14b — the fermata as placed on a sleeve, higher and smaller than the icon's own drawing to leave room for a title sticker; one drawing serves as the house sleeve's die-cut mask, house print and emboss).
- `src/miziki-social.js` — the social client (`MizikiSocial`). A real ES module (bundled and minified like any other), but still assigns to `window.MizikiSocial` rather than exporting, since most callers reach it as a global rather than importing it (`main.js` imports it only for that side effect, as its first import); wired via `env`-passed accessor functions, not imports, so it stays decoupled from the rest of the app.
- `supabase/functions/` — edge functions: `mb-connections/` (the only code that calls MusicBrainz — fills the connected-crate cache, off unless the `MB_ENABLED` secret is `true`) and `_shared/mb-connections.js` (its pure parsing, plain JS so `tests/unit/connected.test.js` runs it under Node).
- `supabase/migrations/` — schema/RPCs/RLS, applied in numeric order. **Never edit an applied migration** — add a new one. From `012_migrations_log.sql` on, each asserts the prior version is logged and logs its own. **Every new migration is applied to the staging project first** (`docs/SUPABASE_SETUP.md`'s staging section) **and ships with an undo file**, `supabase/migrations/undo/NNN_name.undo.sql`, holding the statements that reverse it. An undo file is never applied by routine; it exists so a bad migration can be backed out by hand.
- `tests/unit/` — `node:test` tests for extracted pure functions (`npm run test:unit`); several mock modules that would otherwise need a browser or a wide unrelated dependency web — expected here, not a smell.
- `tests/client.test.js` — social-client tests against a local Postgres (see its own header for connection defaults). BD12 (docs/38_BEFORE_THE_DOMAIN.md) made this CI-gating: `pr-checks.yml`'s `client-tests` job stands up a Postgres service container, loads `tests/supabase_stub.sql` then every `supabase/migrations/*.sql` file in order, and runs it. `tests/perf/` — `nav.perf.js` (`npm run perf`, not CI) plus fixtures.
- `moved/` (DM3, docs/40_THE_DOMAIN.md) — plain, hand-written static files, not built by Vite: the moved-notice page GitHub Pages now serves at the app's old address (`miziki.html` and `index.html`, identical content, so both the direct app URL and the bare `/Miziki/` path show it), its own small `moved.css`/`moved.js`, and a retiring `sw.js` whose only job is to replace the old app's installed service worker — delete every cache, unregister itself, reload any open client — so a home-screen icon there stops showing the cached app.
- `tests/e2e/smoke.spec.js` (BD12) — the one end-to-end check: imports two real files through the built app, plays one, confirms the position advances past Vinyl's needle-drop lead-in, reloads, and confirms both tracks and the last-played-track resume state survived. Plain Node + `@playwright/test`'s `chromium` launcher against the real built `dist/` (miziki.app's own root `/` base), same posture as `tests/perf/nav.perf.js`/`tests/audio-render/run.js` — no new test-framework config. `npm run test:e2e`; CI-gating via `pr-checks.yml`'s `e2e` job.
- `tests/audio-render/` — the offline-render harness for audio PRs: serves the repo unbuilt (native relative imports, no bundler) and drives Chromium/WebKit against real `OfflineAudioContext` specs. Not CI; run by hand, paste results into the PR.
- `docs/` — plan docs for multi-PR efforts, `docs/PRIVACY_POLICY.md`/`docs/TERMS_OF_USE.md` (canonical legal-screen source), `docs/MODERATION.md`, `docs/design/`, `docs/perf/BASELINE.md`, `docs/CHANGELOG.md` (full history — read for *why*, not current state).

## How the app is put together

- **Global state** lives in `S` (`src/state.js`) plus whatever top-level state each module still owns. Expect coupling through `S`.
- **Audio:** a Web Audio graph. Two paths: **Pure** (reference — character chain fully disconnected, rate always exactly 1.0) and **Vinyl** (wow & flutter → saturation → top-end softening → bus compression, plus Sundown's rate change). Sundown only ever reaches the recording in Vinyl — `computeRate()` (`src/sundown/solar.js`) returns `1` outright in Pure, the one place that rule lives. **Pure means untouched by Vinyl, not untouched altogether:** the output stage (normalization, EQ, mono/balance, limiter, desktop volume) applies in both modes, downstream of the rejoin point. The sleep-timer fade and user volume apply in Pure too — level changes in the shared output stage, not changes to the recording.
- **Scratch:** in Vinyl with the Scratch toggle on (default), spinning the disc by hand plays the real track forward/backward via an `AudioWorkletNode` (`src/audio/scratch-processor.js`). Off, or in Pure, spin-to-scrub is silent fast-navigation only. Saved in `S.char.scratch`; missing means On.
- **Background playback** is optional, via a media element plus `navigator.mediaSession`. Works on iPhone — don't regress it.
- **Persistence:** IndexedDB database `miziki` (see `src/storage/idb.js` for the version), stores `tracks`/`meta`/`sessions`/`overlays`/`artwork`/`profile`/`achievements`/`collection`/`lyrics` (`lyrics` added in version 5, LY3, docs/43_LYRICS.md). If storage is unavailable, every call no-ops and the app runs session-only.
  - **Never rename the database or drop/rename a store.** Schema changes go through a version bump with a non-destructive `onupgradeneeded`, plus a matching upgrade test in `tests/unit/idb.test.js` proving old data survives.
  - **Never load a whole object store with `getAll()`/`tracks.all()` when walking every row just to read or drop fields off each one** — `getAll()` materializes every row's audio/art blobs into one in-memory array before any per-row code can drop the reference, and a large FLAC library crashed a real iPhone home-screen PWA this way (plan 38, docs/38_BEFORE_THE_DOMAIN.md, 2026-11-15). Walk via `DB.eachCursor()`/`tracks.each()` instead, so only one row's blobs are live at a time.
  - `DB.open()` flags `DB.staleVersion`/`DB.ok=false` on `onversionchange` and `DB.blocked` on `onblocked`, both surfaced via `DB.onNotice(fn)` — never a silent fork.
  - **Every new saved setting goes into both `serializePrefs` and `parsePrefs`**, **gets a default in `S`**, **and gets a round-trip test in `tests/unit/prefs.test.js`.**
  - **`src/history/` is the only place that writes listening counters.** Go through `played.js`/`sessions.js`/`clear.js`'s exports, never `S.trackPlayCounts`/etc. directly.
  - **"Forget library" removes your songs and keeps your listening stats** — it clears only `tracks`/crate-art/thumbnails; `meta`/`sessions`/`overlays`/`achievements`/`collection`/`lyrics` are untouched, so playlists/edits/custom covers/order/sealed state reconnect once a matching file is re-added. "Clear listening history" is the one place that resets stats.
  - IndexedDB and saved prefs are origin-scoped — a new domain/shell starts with an empty library and every toggle at its default.
  - BD9 (docs/38_BEFORE_THE_DOMAIN.md) removed the booklet viewer, but left any `artwork` rows a device already stored under `booklet:<albumId>:<NNNN>` exactly where they are — unread, no migration, no version bump.
- **Account backup (Supabase):** signed in, a device debounce-uploads changed fields (`src/sync/backup.js`, ~30s), flushes on backgrounding, pulls-and-merges on launch/foreground. Signed out, nothing uploads. Audio, embedded art, crate tiers/thumbnails, and anything already synced via the social layer are never backed up. A custom cover and profile picture are the exception: real image bytes, uploaded to Supabase Storage, never inside the sync doc — see the table below.

  | Data | Class | Merge rule |
  |---|---|---|
  | Per-device play/session/metal/eligibility counters, `phasePlayCounts`/`albumPhaseCounts` | backed up | sum across devices (nested sum for the per-album map) |
  | `phasePlayCountsByDay`, `albumPlayCountsByDay` (GS1, docs/30_GROOVES_AND_SHELF.md) | backed up | sum per day bucket across devices; the sum lands in `S.mergedStats`, never folded back into these per-device fields themselves |
  | `S.seasonSummaries` (GS1) — day buckets older than the keep window, folded by season before they're pruned | backed up | sum per season across devices, same `S.mergedStats`-only rule |
  | `trackLastPlayed`, `albumLastPlayed` | backed up | max |
  | `albumFirstPlayed` | backed up | min |
  | `rareUnlocked`, `achievements`, `collection` | backed up | union; earliest earned date wins on overlap |
  | `S.playedThrough` (GS2, docs/30_GROOVES_AND_SHELF.md) — one entry per completed side | backed up | union by the entry's own id; collisions are effectively impossible, so there's no tiebreak to make |
  | `S.turntablesFound` (ST4, docs/32_SHELF_AND_TURNTABLES.md) — `{id: {foundAt, phase}}` | backed up | union; earliest `foundAt` wins on overlap, same rule as `rareUnlocked`/`achievements` |
  | `S.turntableProgress` (ST4) — each earning rule's own `{key: [item,...]}` progress set | backed up | union of sets per key, same rule as `zoetropeDayProgress` |
  | `S.firstEverPlayedAt` (ST4) — a single account-wide timestamp, the Slate turntable's own milestone | backed up | min, the scalar twin of `albumFirstPlayed`'s per-album min |
  | `S.sealed` | backed up | broken anywhere stays broken everywhere |
  | `sessions` store (in-progress play-through) | device-only, excluded | merging two devices' in-progress sessions could corrupt the completion rule; nothing durable is lost since a session only affects anything persistent once it completes |
  | `overlays` (track edits, text only) | backed up | last write wins by timestamp; a revert is a tombstone that also wins by timestamp |
  | `playlists`/Favorites, `albumOrder`, `albumSort`, `albumDisplay`, `trackDisplay`, `albumEdge`, `albumLookPref`, `albumFormat` override, `albumBackCover` claim (GF6, docs/29_GATEFOLD.md), `albumLinerNote` override (GF7, docs/29_GATEFOLD.md), `albumKeptFor` "Keep for…" claim (GS10, docs/30_GROOVES_AND_SHELF.md) | backed up | last write wins **per key** (not per whole field); `albumBackCover`'s `hash: null` tombstone ("Use Miziki default"), `albumLinerNote`'s `null` tombstone ("Use the notes from the files") and `albumKeptFor`'s `null` tombstone ("Not kept") win by timestamp the same way |
  | playlist membership | backed up | add-wins CRDT per `(playlist, track identity)` pair |
  | `prefs` (includes `S.deluxe`, ST1, `S.shelfFinish`, ST3, and `S.turntable`, ST4, docs/32_SHELF_AND_TURNTABLES.md), profile display name, profile picture claim | backed up | last write wins per field |
  | a custom cover's/the profile picture's/a back cover's (GF6) own image bytes | backed up (Supabase Storage, not the sync doc) | last write wins per track identity/album/account; a revert is a `hash: null` tombstone |
  | listening-rhythm shared snapshot (`{verdict, shares}` only) | opt-in, default off, needs ≥20 counted plays | single-writer; a separate `profiles.listening_rhythm` column, read via a visibility-gated RPC, not the sync doc |
  | `tracks` (audio, embedded art), crate-tier/thumbnail blobs, `t.details.replayGain`/`.loudness`/`.hookStart`/`.hookEnd` | excluded | re-derived locally from whatever's on the device |
  | social meta (ratings/notes/pins/follows) | excluded | already syncs through the social layer |
  | `lyrics` store (LY3/LY4, docs/43_LYRICS.md) — the text of a `.lrc` file imported beside a song, or of a LRCLIB lookup (`source:'lrclib'`) | device-only, excluded | decision 9: lyrics stay on the device that has the song; deleted with the track, left alone by "Forget library" like `overlays` so a re-add reconnects them |
  | `deviceId`, `theme`, `S.deviceVolume`, `S.lastLaunchAt` (LA1, docs/36A_LIBRARY_AND_LAUNCH.md), the custom-slipmat flags/image, the sun-times cache, the home-feed cache, `S.rhythmPushedAt` | device-only | stripped from the uploaded copy (or never read from it) — each follows the device, not the account, for a stated reason (appearance/volume/slipmat are device preferences; the launch intro's last-played time is a fact about this device's own cold starts; the caches and rhythm-push bookkeeping are pure local plumbing) |

  **Rule: every new saved key goes into this table** (backed up, device-only, or excluded) when it's added. A key that rides inside `prefs`/an existing per-device counter with no special handling needs no new row — only a key that gets its *own* carve-out (like `theme`) does.

  `library_backup` is one row per `(user_id, device_id)`, owner-only RLS on every op, no view/feed/RPC reads another user's row — the server never parses `doc` itself; every merge rule above is enforced client-side in `src/sync/merge.js`/`backup-doc.js`.

  A clear on one device stays cleared everywhere: `fromDocs()`'s `ownReset` flag means this device must zero and persist every per-device history counter, via an awaited `'reset'` event `main.js` answers with `resetLocalHistory()`. Accepted gap: offline plays on this device, after another device's clear but before this device's next sync, get reset too — a play carries no timestamp of its own to separate before/after.

## What's stored server-side, and who can see it

(For the privacy policy/App Store label, not for extending the sync engine.) Every table lives in the user's own Supabase project; the app makes no other third-party requests, apart from the LRCLIB lookup (Security, below), which sends a song's tags and nothing about the user. The one server-side exception is the `mb-connections` edge function, which (once `MB_ENABLED` is on) sends an artist's name to musicbrainz.org to fill the shared cache — never who asked. **Audio, embedded art, and location (used only for Sundown's sun times) never leave the device, signed in or not.** A custom cover and the profile picture are the one exception, uploaded re-encoded/EXIF-stripped.

| Server-side table/column | What it holds | Who can see it |
|---|---|---|
| `library_backup.doc` | Listening stats, achievements/Collection/rare-unlock/sealed state, track-edit text, playlists/ordering/display prefs, app settings, display name, a cover/picture/back-cover (GF6) *claim* (pointer only) | Only the owning account — owner-only RLS, no grant to `anon` |
| Storage bucket `covers` | Re-encoded custom-cover and back-cover (GF6) image bytes | Only the owning account (private bucket, owner-only RLS) |
| Storage bucket `avatars` | Re-encoded profile-picture image bytes | **Anyone**, including signed out (it doubles as the public account avatar); only the owner can write |
| `profiles` (handle, display name, avatar, bio, shelf finish, turntable) | The social-layer profile. `shelf_finish`/`turntable` (ST6, docs/32_SHELF_AND_TURNTABLES.md) are the owner's own cosmetic shelf-unit picks, published so a friend's crate screen renders the same unit in their wood/model — the server never checks Deluxe eligibility or an earned-turntable rule, same posture as every other client-chosen cosmetic value | Anyone the visibility setting (private/friends/public) and blocks allow |
| `profiles.listening_rhythm` | Opt-in `{verdict, shares}` snapshot, never raw plays | Gated by its own visibility-checking RPC, not the blanket profile-select policy |
| `now_spinning`, `crate_items`, `digging_list`, `verified_stats`, `release_credits` | The social layer's opt-in sharing surface, including per-record credits | Same visibility rule as `profiles`, enforced by RLS |
| `follows`, `blocks` | Who follows/blocks whom | Visible only to the owner, via RLS; follow counts are exposed more broadly through an RPC |
| `feed_events` | The home-feed event log (never a milestone/metal unlock); rows expire 45 days after creation | Only where the underlying event is already visible |
| `reports` | Filed reports against other accounts/content | Moderation-only |
| `mb_artists`, `artist_connections` | Shared MusicBrainz cache for the Connected shelf: artist names/MBIDs, related artists, their release groups and buy links — public catalog data, no `user_id` | Anyone, signed in or out (read-only; only the `mb-connections` edge function writes, with the service role) |
| `auth.users` (Supabase Auth) | Email, used only for the emailed one-time sign-in code | Supabase's own auth infrastructure — no password is ever stored |

**Download my data** (Privacy screen): a `miziki-data-YYYY-MM-DD.json` export of local stats/settings/playlists/track-edit text always, plus the account/social/backup snapshot when signed in.

## CSS token scale

`src/styles/00-base.css`'s `:root` defines the app's whole type/spacing/elevation/radius scale. **No font-size or spacing value outside these tokens without a comment saying why.**

**Type** (`--fs-*` font-size, `--lh-*` its own paired line-height). TY1 (docs/22_TYPE.md) collapsed the old ten-step scale to six plus one hero numeral step:

| Token | Size/line-height | Role |
|---|---|---|
| `--fs-caption`/`--lh-caption` | 12px / 1.45 | the smallest readable text: captions, caps kickers — the floor for anything read |
| `--fs-body`/`--lh-body` | 14px / 1.45 | secondary lines, paragraphs, tab-bar labels, chips, counts |
| `--fs-row`/`--lh-row` | 16px / 1.35 | list titles, tabs, buttons, inputs, setting names |
| `--fs-title`/`--lh-title` | 20px / 1.2 | sheet titles, section titles |
| `--fs-hero`/`--lh-hero` | 28px / 1.05 | crate album name, headings, stats (Antonio) |
| `--fs-giant`/`--lh-giant` | 44px / 1 | player title, profile name, dial time (Antonio) |
| `--fs-numeral`/`--lh-numeral` | 64px / 1 | the one hero numeral: dial hour, the desktop glance view |

11px survives only on physical-object detail (label rim, dead wax, the pressing peek's tiny stamp) where the same information is legibly repeated nearby — never on anything read as its only source.

Three voices, one hand: every text rule in `src/styles` is `var(--body)` (Archivo — read or tapped), `var(--display)` (Antonio — looked at), `var(--data)` (Plex Mono — the mono whitelist only: format chips, sample-rate/bit-depth, catalogue numbers/dead-wax, the paper label's rim text, typed bin labels, share-card timestamps/format lines, EQ readouts, duplicate-scan/import-log readouts), or `var(--hand)` (Caveat — paper, tape, stickers only). A rule that can't say which it is, is wrong.

Tracking is one of three tokens, never a literal: `--track-caps` (`.08em`, caps, ~130% word space), `--track-display` (`-.01em`, Antonio ≥28px), `--track-numeral` (`-.015em`, Antonio ≥44px) — lowercase is never tracked, and reversed (dark-theme) text takes `+.01em` over its light-theme value. The one hand-tuned exception is the launch wordmark lockup. Antonio stays to no more than two sizes per screen.

Hierarchy by tone before size: in any list, title at `--paper`, secondary at `rgba(paper,.85)`, tertiary at `--muted`; `--muted-2` only at `--fs-body` (14px) and up.

**Spacing:** `--sp-1` 4px · `--sp-2` 8px · `--sp-3` 12px · `--sp-4` 16px · `--sp-5` 24px · `--sp-6` 32px · `--sp-7` 48px · `--sp-8` 64px. A heading sits closer to what it heads than to what's above it. **Radii:** `--radius-control` 4px, `--radius-card` 12px; circles stay plain `50%`.

**Elevation:** `--sh-1` (mini-player/buttons), `--sh-2` (cards/crate-neighbour cards/the dial), `--sh-3` (the current crate card, platter/sleeve, sheets/popovers) — each a tight contact shadow plus a soft cast shadow, routed through `--shadow` so light theme lifts every one of these at once.

**Buttons:** solid accent for the one primary action per screen; accent outline only for the selected option in a segmented control; real switches for on/off settings; borderless mono text for everything else; slider tracks fill at 45% accent.

**Borders:** no per-row hairline in a song/artist list (an `:active` tint marks a row instead); no border-top on both `.mini-player` and `.tabbar` where they meet (they read as one piece of bottom chrome); exactly one hairline under a sticky header.

## Design rules

**Superseded by docs/25_FROM_SCRATCH.md:** the accent is now `#E9A24A` and never signals state.

- **Amber never signals state.** `--amber`/`--amber-tint`/`--amber-shade` are Miziki's one accent color, not a status color — never pressed/success/error. A pressed or selected state uses a ring, a filled background, or a weight change, never "turns amber" where it wasn't already amber.
- **Every on/off control is a switch** (`.switch`, `role="switch"`).
- **One amber:** `--amber` is the label, the sun and the wordmark's rings. Nothing else is amber.
- **No second warm in the chrome.** The app's chrome (panels, chips, cards, dividers) gets exactly one warm color family at a time — amber in dark theme's existing surfaces, the stock/bin/plinth family in the crate.
- **No mauve neutral, and no amber tricolour.** A neutral surface stays on the muted/warm-grey family, never drifts toward a mauve/purple read. No single screen uses amber for three distinct meanings at once (accent, a phase color, and a status) — a phase/status color comes from the secondaries (`--prussian`/`--verdigris`/`--puce`/`--olive`/`--olive-deep`), never a second use of amber.
- **A record with no art always draws its own house sleeve** (BD14b, docs/38_BEFORE_THE_DOMAIN.md — `src/ui/house-sleeve.js`), never a flat colour, except as the brief loading placeholder while its real art (or its sleeve kind) is still being resolved.

### How Miziki behaves

These shape behavior, not copy: the reasons behind them are never surfaced to the user. On-screen wording stays plain and standard.

- **Miziki never asks for attention.** No push notifications, badges on the app or tabs, streaks, reminders, "you haven't listened in a while" copy, or prompts to come back. Nothing announces a time of day. An unlock (a metal, a rare pressing, a zoetrope) is found where it lives — on the record, the sleeve, the profile — never pushed as a toast or popup. The app waits like a turntable in the corner.
- **Endings are part of the music.** Never trim a run-out, a fade or the silence between sides, and never fill it with a suggestion. When playback stops, the screen holds the record or its sleeve — never an empty state, and never a "what to play next" prompt. A resting screen should look warm, not blank.
- **One in, one out.** Every feature PR's description names what it removes, absorbs or simplifies. A feature that adds a control retires one where it can; if nothing goes, the description says why.
- **Motion flows.** Prefer a continuous gesture (drag, spin, swipe) over a new button. Animations ease evenly with no bursts, and visible changes over time (sky, light, speed, tone) move in small steps — crossfade, never hard-cut.
- **Less after dark.** As the evening goes on, the app shows less, never more: no new content is pushed after sunset, and an idle player sheds controls rather than adding them. The single first-night Sundown line (BD6, `docs/38_BEFORE_THE_DOMAIN.md`) is the one exception, shown once per account.
- **Miziki keeps no engagement numbers.** No analytics, telemetry, dwell time, daily-active or retention tracking, on the device or the server. Listening stats exist only for the listener's own screens and for what they choose to share.
- **Deluxe is a fair trade.**
  - One price, the same for everyone.
  - Never an offer, discount or prompt triggered by what someone did or didn't do (no "you're close", no lapsed-listener deals).
  - Deluxe grants only what it lists. It never speeds up earning anything else, and earning thresholds are never tightened after release.
  - The purchase lives in one fixed place (Settings) and is never shown at a moment of frustration.
  - Every turntable stays earnable without Deluxe.
- **No mood features and no health claims.** No mood tagging, "music for when you're down", or anything that responds to a listener's mood. App, App Store and share-card text never claim relaxation, sleep or health benefits; Sundown is described as a feel, not a treatment.
- **Earning never needs the screen.** Metals, turntables, rare pressings and zoetropes count plays made in the background or with the screen off. No rule may require "attentive" listening.

## Security

- **Miziki makes no third-party requests at runtime, other than the user's own Supabase project, when one is configured, and LRCLIB on a tap.** LY4 (docs/43_LYRICS.md): `src/lyrics/lrclib.js` sends one GET to `https://lrclib.net/api/get` only when "Look up on LRCLIB" on the Lyrics screen's no-lyrics state is tapped — never automatically. It carries that one song's `artist_name`, `track_name`, `album_name` and `duration` (whole seconds), plus a `Lrclib-Client: Miziki (https://miziki.app)` header (LRCLIB's documented way for a browser client to identify itself); no cookies, no referrer, nothing about the user. What comes back is saved to the device-only `lyrics` store. CSP `connect-src` carries `https://lrclib.net` for this and nothing else. Fonts, the social client library, and the app's own code are all bundled or self-hosted. **A future change that adds a new external host needs both a CSP update and a privacy note here saying what that host receives and when.**
- **Content Security Policy** (`miziki.html`'s `<meta http-equiv="Content-Security-Policy">` — a second line of defense, since GitHub Pages can't set a real response header): see the live tag for the exact policy. `style-src` needs `'unsafe-inline'` for the app's inline `style="..."` writes (crate/gatefold pose math, disc backgrounds) — no inline `<script>` anywhere. `worker-src 'self' blob:` lets the scratch/limiter AudioWorklets register. `connect-src`/`img-src` carry the Supabase project's own origins for sign-in and REST/auth; `connect-src` also carries `https://lrclib.net` (LY4), and `tests/unit/csp.test.js` pins both lists.
- **Supabase client is bundled, not CDN-loaded** (`@supabase/supabase-js`, exact-pinned in `package.json`). `main.js` only `await import()`s it when both social config keys are non-empty; with keys empty, the bundler proves the import unreachable and strips it entirely, so it costs nothing for a user who never configures social.
- **Tag text (song title/artist/album — untrusted, from a file's own embedded metadata) must never reach `innerHTML`/`outerHTML`/`insertAdjacentHTML` with anything but a plain string literal.** Build the DOM with `textContent`/`createElement`/`createTextNode` instead. Enforced by an ESLint `no-restricted-syntax` rule (`eslint.config.js`) that only objects to a non-literal right-hand side/argument — static markup literals are unaffected.
- **Server-side RLS-helper functions never belong in a schema the Data API exposes.** `is_blocked_between`, `item_visibility`, `effective_visibility`, `can_view` live in a `private` schema never added to Supabase's exposed Data API schema list, with execute revoked from `public`/`anon` and kept for `authenticated` (which the RLS policies calling them still need).
- **The service worker (`src/sw-template.js`, BD14) caches only the app's own files.** It answers a same-origin GET for a file from that build's own precache list from the cache; a cross-origin request (Supabase), a non-GET, and a Range request all pass through to the network untouched — nothing it ever stores or serves comes from outside the app's own build.

## Refactor rules

1. **No behavior changes in refactor PRs.** A move is a move. Fixes and features go in separate PRs.
2. **One extraction per branch and PR**, small enough to review as a diff.
3. **Deployed URL must not change:** it stays `https://miziki.app/miziki.html`, because the home-screen app is saved to that URL. The build must keep base path `/` and output a file named `miziki.html`.
4. Prefer ES modules with explicit imports and exports over new globals. When a module needs `S`, import `state.js` rather than reaching for `window`.
5. Keep section comments and spec references (e.g. "CREDITS spec §2") when moving code — they're the project's design history.
6. After every extraction, run the build, then the device checklist below.
7. **An importing module cannot reassign an exported `let`.** Live bindings are read-only on the import side. `const` exports are fine to mutate *properties* of (e.g. `S.tracks = …`). If one module needs to reassign another's top-level `let`, fold the value into `S` or export a setter — never work around this with `window`.
8. **An extracted module may import from `main.js` only as a temporary step, and only inside functions, never at module top level.** Zero modules currently import from `main.js` anywhere in `src/` — treat any that reappear as a backlog to clear, not a pattern to extend.
9. **The iOS audio-gesture rules are load-bearing and must survive every move untouched.** `play()`'s first call is `bgPrime()`, before any `await` — iOS only allows audio to start inside the original tap. When touching playback code: never add, remove, or reorder an `await`; never make a synchronous function `async` or the reverse; keep the `S.gen` generation counter and `onended` handler logic exactly as-is; keep `startSource`'s encoder delay/padding handling unchanged.
10. **Every PR must pass `npm run lint` with zero warnings.** The rule set is small on purpose (`no-undef` and a handful of core-ESLint safety checks, no style rules) — it catches a dropped-import-while-still-used bug before merge. A deliberately-unused catch-clause binding/var/argument gets a leading underscore (`_e`, …) rather than being left bare; a genuinely dead import/declaration gets removed.
11. **Audio PRs add an offline-render test** (`tests/audio-render/specs/*.js`, `npm run test:audio-render`) proving the property the PR claims against a real `OfflineAudioContext`, in both Chromium and WebKit where WebKit is installed — iOS runs WebKit, so a Chromium-only pass doesn't prove the fix holds there.
12. **A bug-fix PR fixes one bug** and, where the code is testable, adds the failing test first.
13. **No new function over ~80 lines and no file past ~1,000 lines without a comment saying why.** Extract first, then extend.

## Plan docs

A plan doc (`docs/NN_NAME.md`) covers one or more PR-sized steps. Each step states: **Read first**, **Changes**, **Tests (Claude runs)**, **Preview focus (Ken runs)**, **Removes** (one in, one out — rule 3 above), and **Not in this step**. A plan's own **Decisions** section holds no open questions before its first step runs — resolve every open question with Ken first. A plan ends with a short **After** section, filled in once the plan is done: what reached the iPhone broken, and which rule went into this file because of it.

## Device checklist (run on iPhone, from the home-screen app, after each change)

Run on iPhone, and on an Android phone in Chrome (`docs/38_BEFORE_THE_DOMAIN.md`, K3), and once at desktop width.

- [ ] App opens; the launch intro plays (and is skipped when turned off)
- [ ] Existing library is still there after the update (IndexedDB intact)
- [ ] Add songs and add a folder; FLAC, WAV, ALAC and MP3 play
- [ ] Pure and Vinyl switch works; character sliders audibly change Vinyl
- [ ] Album A playing, surface noise on → pick album B from the crate. Music audible after the lead-in. Repeat with A paused.
- [ ] Sundown auto rate and the preview slider; manual rate
- [ ] Sleeve pull, mini-player to full-player morph, spin-to-scrub, scratching with Scratch on/off
- [ ] Crate view, gatefold, sealed records
- [ ] Queue: play next, add, reorder, shuffle and repeat
- [ ] Edit track info and revert; remove from library
- [ ] Tap the player's spec line: shows Untouched/Converted/Shaped and matches what's actually on (EQ, normalization, Vinyl, a resampled rate)
- [ ] Background playback plus lock-screen controls with the screen locked
- [ ] Lock the screen with the background toggle on, across a track boundary inside an album: no gap. Across an album boundary: next album starts within a second or two.
- [ ] Take a phone call (or ask Siri something) while a track is playing: music pauses, no crash, no second source. Lock-screen Play and in-app Play both resume from exactly where it stopped.
- [ ] Lock-screen/Control Center Play-Pause reflects actual playback state with Background playback both on and off, not just the one route.
- [ ] Lock-screen artwork shows (not blank) and survives the app being backgrounded a while. Lock-screen scrubber/position stays in step with the music through a Sundown slowdown, same as the in-app scrubber.
- [ ] Background playback off: background the app (don't lock the phone) with a track playing, then return. Playback stays paused (never auto-resumes) and the scrubber/platter show the real position.
- [ ] Sleep timer
- [ ] Share image: each style and format saves
- [ ] With social config empty, social screens show the calm "not set up" state
- [ ] Aeroplane mode, cold start: the app opens and a record plays
- [ ] After a deploy, the new version shows on the second launch

## Commands

- `npm install` — Vite, `fake-indexeddb`, `eslint`/`globals`, `@playwright/test` — dev-only, not part of the built app.
- `npm run dev` — Vite dev server at `http://localhost:5173/`.
- `npm run build` — builds to `dist/miziki.html` plus `dist/assets/` and `dist/src/theme-boot.js` (the one remaining file Vite copies verbatim, since it's a plain classic script, not `type="module"`). `dist/` is gitignored.
- `npm run preview` — serves built `dist/` at `http://localhost:4173/`, closest to real miziki.app.
- `npm run lint` — ESLint over the whole repo, zero errors/warnings required. Both CI pipelines run this before `npm run test:unit`.
- `npm test` — `tests/client.test.js` against a local Postgres (see its header for connection defaults). BD12: CI-gating via `pr-checks.yml`'s `client-tests` job (its own Postgres service container, schema loaded fresh per run).
- `npm run test:unit` — `node:test` under `--experimental-test-module-mocks` (Node 22). No Postgres needed. Both CI pipelines run this before building.
- `npm run test:e2e` — `tests/e2e/smoke.spec.js`: imports two real files through the built app in Chromium, plays one, reloads, confirms the library and the last-played-track resume state survived. BD12: CI-gating via `pr-checks.yml`'s `e2e` job, which builds `dist/` first.
- `npm run test:moved-notice` — `tests/e2e/moved-notice.spec.js` (DM3, docs/40_THE_DOMAIN.md): builds the old app (`MIZIKI_BASE=/Miziki/`), serves it, installs its service worker, then swaps the same server over to the hand-written `moved/` folder and confirms the retiring worker clears every cache, unregisters, and the notice shows. Chromium always, WebKit too if installed — same skip-if-missing posture as `test:audio-render`. **Not run in CI** — run by hand after touching `moved/`.
- `npm run perf` — `tests/perf/nav.perf.js`: builds `dist/`, seeds a synthetic 2,000-track library, drives Chromium under 4x CPU throttling to measure nav timing and reload time (median/p95 over 15 reps) plus backup-doc byte size. Writes `docs/perf/BASELINE.md`. **Not run in CI** — pass `--out <path>` to avoid overwriting the checked-in baseline.
- `npm run test:audio-render` — `tests/audio-render/run.js`: serves the repo unbuilt, drives Chromium/WebKit against each spec under `tests/audio-render/specs/` with a real `OfflineAudioContext`. Skips an engine with no installed browser. **Not run in CI** — run by hand on an audio PR, paste numbers into the description.

## Hosting (Cloudflare)

The app is served from a Cloudflare Workers project named `miziki` (connected to this GitHub repo, build command `npm run build`, deploy command `npx wrangler deploy`), with DNS for `miziki.app` also on Cloudflare and Gandi staying as registrar. Two build variables make the Workers build produce the real app: `MIZIKI_BASE=/` and `NODE_VERSION=22`.

- `wrangler.jsonc` tells `wrangler deploy` to serve `dist/` as static assets.
- `public/_redirects` (copied into `dist/` by Vite) sends `/` to `/miziki.html`, since the entry point is `miziki.html`, not `index.html`.
- The service worker's precache list (built by `vite.config.js`'s `serviceWorkerPlugin`) skips `_redirects`/`_headers` at `dist/`'s root — Cloudflare consumes those as host control files and never serves them over HTTP, so a `cache.addAll()` entry for either would always fail and the worker would never install.

The old address, `https://esang-mao.github.io/Miziki/`, no longer serves the app (`docs/40_THE_DOMAIN.md` DM3). `.github/workflows/deploy.yml` publishes the plain, hand-written `moved/` folder there instead of a built `dist/` — a notice page (`miziki.html` and `index.html`, same content) pointing to miziki.app, plus a retiring `sw.js` that deletes every cache, unregisters itself and reloads any open client so an installed home-screen icon stops showing the cached app. Not run through Vite; `moved/` has no build step and `deploy.yml`'s `build` job no longer runs `npm ci`/lint/tests/the app build — those stay gated by `pr-checks.yml` only. `tests/e2e/moved-notice.spec.js` (`npm run test:moved-notice`, not CI-gated) proves the hand-off: serves `moved/` under `/Miziki/`, installs the old built app's service worker first, then loads the new one, and confirms caches end up empty, the registration is gone, and the notice shows.

## Deploy previews (Cloudflare)

Every PR gets a Cloudflare Workers Builds preview, from the same `miziki` Workers project that serves production — the same build/deploy commands and build variables (`MIZIKI_BASE=/`, `NODE_VERSION=22`) apply to both, so there's nothing PR-specific to configure.

- A preview is a different origin from miziki.app, so its IndexedDB starts empty and prefs default off — not a code regression.
- Locally: `npm run build && npm run preview`, then open `http://localhost:4173/miziki.html`.
- Cloudflare posts the preview link as a PR comment once the build finishes.

### Node version

Node **22**. Set in `.github/workflows/deploy.yml` and `package.json`'s `engines` field — needed by `npm run test:unit` for `--experimental-test-module-mocks` — and as the `NODE_VERSION` build variable in the Cloudflare Workers project (see "Hosting (Cloudflare)" above).

## Changelog

The full step-by-step history of every refactor and feature PR in this project — what changed, why, and how each step was verified — lives in `docs/CHANGELOG.md`, not here. Read it when you need the reasoning behind a past decision or a detailed account of what a specific step actually did; don't read it whole as a map of current state — this file is that map.
