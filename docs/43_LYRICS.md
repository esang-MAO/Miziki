# 43 · Lyrics

A Lyrics button in the full player turns the screen over to the words of the song that's playing. Timed lyrics follow along with the music; untimed lyrics show as a plain sheet; a song with none can be looked up on LRCLIB.

Written Dec 15 from a clone at `6e7c49e`. Line numbers are from that commit, so re-find them before editing.

The steps run in order: LY2 needs LY1's reader, LY3 adds the store LY4 saves into.

---

## Decisions

From Ken (Dec 15):

1. **Read-along for timed lyrics only.** A song whose lyrics carry no timing shows them as a plain sheet that doesn't follow along. Nothing pretends to be in time.
2. **No AI-made lyrics.** Transcribing a song on the phone means a large model download and slow, unreliable results over music; doing it in the cloud costs per song and sends audio off the device. Revisit only alongside an instrumental mode, since both need the vocals separated first.
3. **Lyrics go full screen, the way Focus does.** The platter, the side kicker, the overflow button, the spec lines and the bottom row go away; the top row becomes a "Lyrics" kicker and a Done button; the words fill the screen; the title, progress bar and play controls stay as a dimmed strip at the bottom. This is the look in Claude's Dec 15 mockup (four phone screens: the player with the pill, timed, untimed, none).
4. **LRCLIB lookup is in.** LRCLIB is a free, community-run library of timed lyrics.

Proposed by Claude (Dec 15); Ken confirms them by merging this plan:

5. ~~**LRCLIB is asked only when you tap "Look up on LRCLIB"**~~ Superseded by LY5 (Dec 19, 2026, Ken's ask): LRCLIB is asked as soon as the Lyrics screen opens on a song that has no lyrics, or whose only lyrics are untimed words inside the file. One song at a time, never in the background, never with Lyrics closed. What's sent: artist, title, album and length.
6. **The Lyrics pill shows whenever a track is loaded,** with or without lyrics, so a song with none can still reach the lookup.
7. **Lyrics and Focus are one or the other.** Each hides the other's pill while it's on (Focus already hides the whole bottom row). Lyrics stays on across track changes and shows the next song's words, until Done or a swipe down.
8. **Where lyrics come from, best first:** a `.lrc` file you imported beside the song, then timed lyrics inside the file, then a lookup you saved from LRCLIB, then untimed lyrics inside the file. Timed always beats untimed from the same source.
9. **Lyrics from `.lrc` files and LRCLIB stay on this device.** They live in a new `lyrics` store, are deleted with the track, and are not part of the account backup. Lyrics inside a file are read from the file each time and never copied.
10. **Desktop:** Lyrics mode replaces the platter in the stage column. The side panel (Up next, Liner notes, Credits) stays as it is.
11. **The evening glance doesn't fade the words.** While Lyrics is on, the idle fade after dark may dim the bottom strip but never the lyrics themselves.
12. **The lines follow the music's own position,** so with Sundown slowing a record, the words slow with it.

---

## What's there today

| Format | Where lyrics live | What Miziki keeps now |
|---|---|---|
| MP3 (ID3) | `USLT` (untimed), `SYLT` (timed) | `id3.js` sets `hasLyrics` from `USLT` and drops the text; `SYLT` isn't read |
| FLAC / Ogg | `LYRICS` / `UNSYNCEDLYRICS` comments, often LRC text | `flac.js` sets `hasLyrics` only |
| M4A / ALAC | `©lyr` atom, sometimes LRC text | `mp4.js` sets `hasLyrics` only |
| WAV | a bolted-on ID3 chunk, as above | same as MP3 |
| Beside the file | `Song.lrc` | ignored, and listed under "Could not decode" on a folder import |

The only place `hasLyrics` shows is the "Lyrics: Embedded" row in Credits (`src/library/credits.js:155`). The original file is kept in the `tracks` store, so the words can be read from it later through `tracks.audio(id)` (`src/storage/repo.js`) without changing the import.

---

## LY1: read the words

**Read first:** `src/library/tags/id3.js` (the `COMM`/`USLT` branch), `flac.js`, `mp4.js`, `wav.js`, `bytes.js`; `src/storage/repo.js` `tracks.audio()`.

**Changes:** a new `src/lyrics/` folder.
- `lrc.js`: `parseLrc(text)` → `{timed, lines:[{t, text}]}`. Handles `[mm:ss]`, `[mm:ss.xx]` and `[mm:ss.xxx]`, several stamps on one line, `[offset:±ms]`, and skips the `[ar:]`/`[ti:]`/`[al:]`/`[length:]` header tags and word-level `<mm:ss.xx>` stamps. Text with no time stamps comes back untimed, split into lines.
- `sylt.js`: an ID3 `SYLT` frame (millisecond timestamps) to the same shape.
- `read.js`: `readEmbeddedLyrics(trackId)` reads the stored file and returns the best of what it carries (decision 8), or null. It reads only the bytes the tag parsers already read for that format, never the whole file into a string.
- `lineAt(lines, sec)`: the index of the line playing at `sec`.

Nothing calls these from the UI yet.

**Tests (Claude runs):** `tests/unit/lyrics-lrc.test.js` (stamps, offsets, header tags, untimed text, blank lines), `tests/unit/lyrics-read.test.js` (an MP3 with `USLT`, one with `SYLT`, a FLAC with LRC text in `LYRICS`, an M4A with `©lyr`, a file with none), `lineAt()` at, between and past the lines.

**Preview focus (Ken runs):** none; nothing on screen changes.

**Removes:** nothing yet. This step only reads; LY2 is the one that adds a control and retires the Credits row.

**Not in this step:** any UI, `.lrc` files, LRCLIB.

## LY2: Lyrics mode in the full player

**Read first:** `miziki.html` `#nowBottomRow` and `.now-top-row`; `src/player/queue.js` `toggleFocus()`/`updateFocusUI()`; `src/styles/03-sleeve-pull.css` `.focus-on` rules; `src/player/clock.js` `drawTime()`; `src/player/transport.js` `seek()` and `load()`; `src/shell/player-overlay.js` evening glance; `src/styles/23-desktop.css` stage layout; `src/wiring/swipe-close.js`.

**Changes:**
- A Lyrics pill left of Focus in `#nowBottomRow`, the same outlined pill look; it fills (paper background, dark text) while on, with `aria-pressed`.
- `S.lyricsOpen` (not saved, so the player always opens on the record) and a `toggleLyrics()` beside `toggleFocus()`, setting `.lyrics-on` on `#playerOverlay`. `.lyrics-on` hides what `.focus-on` hides plus the platter, and shows `#lyricsView` in the stage and the "Lyrics" kicker and Done in the top row.
- `#lyricsView` (new `src/lyrics/view.js`): timed lyrics as a column of buttons, the current line larger and brighter, the rest muted, scrolled so the current line sits a third of the way down, with a soft fade at the top and bottom edges. `drawTime()`'s tick calls `lineAt()` and moves the highlight; tapping a line calls `seek(t)`. Untimed lyrics: a plain scrolling sheet with the line "These lyrics aren't timed, so they don't follow along." None: "No lyrics in this file" and "Add a .lrc file next to the song when you import it."
- The bottom strip: title · artist and where the lyrics came from (mono, muted), the progress bar, times, and previous / play / next, at 75% opacity.
- Entering and leaving crossfades (`prefers-reduced-motion`: no fade). Done and a swipe down both leave. Focus and Lyrics hide each other's pill (decision 7). The evening glance leaves `#lyricsView` alone (decision 11).
- Desktop: the same mode, the words in the stage column, side panel unchanged.
- Line text from a file is set with `textContent` only.

**Tests (Claude runs):** `tests/unit/lyrics-mode.test.js` — the pill toggles `.lyrics-on`; Lyrics and Focus never both on; the highlight follows `S.pos`; a tap seeks to the line's time; the Credits row is gone.

**Preview focus (Ken runs):** a FLAC or M4A with timed lyrics, an MP3 with plain lyrics, a song with none. Check the follow-along with Sundown slowing the record, a tap on a line, a track change with Lyrics on, Done and swipe down, after dark with the phone idle, and the desktop width.

**Removes:** the "Lyrics: Embedded" row in Credits; the Lyrics screen itself now says whether a song has lyrics.

**Not in this step:** `.lrc` files, LRCLIB, editing lyrics.

## LY3: `.lrc` files on import

**Read first:** `src/library/import.js` `addFiles()` and the back- and front-cover sidecar handling; `src/library/sidecar.js`; `src/storage/idb.js` `open()`; `src/library/delete.js`.

**Changes:** a folder import (and Add songs with several files picked) pairs `Name.lrc` with the audio file of the same name in the same folder, parses it with `parseLrc()` and saves it to a new `lyrics` store (`{id, text, timed, source:'lrc'}`), opened by bumping the database from version 4 to 5. `lyrics.get/put/del` go in `src/storage/repo.js`; deleting a track deletes its row. The store gets a device-only row in CLAUDE.md's backup key-inventory table. `read.js` checks the store first (decision 8). The Lyrics screen's source line reads "Timed · .lrc file".

**Tests (Claude runs):** `tests/unit/sidecar.test.js` (pairing by name, case and extension), `tests/unit/import-lrc.test.js` (saved on import, not listed as undecodable, deleted with the track), the version-5 upgrade on a version-4 database with `fake-indexeddb`.

**Preview focus (Ken runs):** add a folder with `.lrc` files beside the songs, open Lyrics; remove one of those songs and add it again without its `.lrc`. Existing library still there after the update.

**Removes:** the "Could not decode: Song.lrc" note on a folder import.

**Not in this step:** going back over songs already in the library; LRCLIB.

## LY4: look up on LRCLIB

**Read first:** LRCLIB's API docs; the CSP `<meta>` in `miziki.html`; `docs/PRIVACY_POLICY.md` "What's never collected"; `src/profile/legal.js`; CLAUDE.md "Security". **Before writing anything:** confirm from a page served on miziki.app that `https://lrclib.net/api/get` answers a browser `fetch` (CORS), and how LRCLIB wants a browser client to identify itself, since a page can't set `User-Agent`. If either fails, stop and ask Ken; no proxy without his say.

**Changes:**
- The "none" screen gains an amber "Look up on LRCLIB" button and the line "Sends the artist, title, album and length to LRCLIB, a free lyrics library. Nothing is sent until you tap the button."
- `src/lyrics/lrclib.js`: one `GET https://lrclib.net/api/get` with `artist_name`, `track_name`, `album_name` and `duration` (whole seconds), an 8-second timeout, nothing else. `syncedLyrics` is saved as timed, else `plainLyrics` as untimed, to the `lyrics` store with `source:'lrclib'` (decision 9), and the screen redraws. Not found, marked instrumental, offline and errors each get one plain line, and nothing is saved for them.
- The source line reads "Timed · LRCLIB".
- CSP `connect-src` gains `https://lrclib.net`, and nothing else.
- `docs/PRIVACY_POLICY.md` and `src/profile/legal.js`: the "no requests to any third party" line now names LRCLIB, what it receives and that it's only on that tap. CLAUDE.md's Security section gets the same note, as its own rule requires for a new host.

**Tests (Claude runs):** `tests/unit/lyrics-lrclib.test.js` with a stubbed `fetch`: the exact URL and parameters, nothing sent without the tap, synced over plain, 404, instrumental, timeout, the saved row; a test that the CSP lists exactly the Supabase origin and LRCLIB.

**Preview focus (Ken runs):** look up a well-known song and an obscure one; try it in aeroplane mode; check the privacy policy screen.

**Removes:** nothing; the button lives inside the Lyrics screen LY2 added, so no new control reaches the player.

**Not in this step:** automatic lookups, contributing lyrics back to LRCLIB, refreshing a saved lookup.

## LY5: look up automatically, and find timing (Dec 19, 2026)

Ken: "When clicking the lyrics button, if the file does not inherently have lyrics pull them automatically from LRCLIB" and "is it possible to time the lyrics to the song if they are not timed?"

**Changes:**
- `view.js`: when Lyrics opens (or the song changes while it's open) and `readLyrics` finds nothing, the LRCLIB lookup runs straight away. The screen reads "Looking up lyrics on LRCLIB…" while it runs, then shows the lyrics or one plain line. A "Try again" button appears only after offline or an error. The note under it says songs without lyrics are looked up on LRCLIB and what's sent.
- When the only lyrics are untimed words inside the file, `lookUpLyrics(t, fetch, {timedOnly:true})` asks LRCLIB for a timed version. A synced answer is saved (`source:'lrclib'`) and, by decision 8's order, shows ahead of the file's untimed words. A plain-only answer returns `'untimed'`, saves nothing, and the file's words stay. The untimed note reads "Looking for a timed version on LRCLIB…" while it runs.
- Untimed lyrics from a `.lrc` file are never looked up, because the store holds one row per song and a save would overwrite the user's own file.
- A settled answer (not found, instrumental, missing tags, no timed version) is remembered for the session, so reopening Lyrics on that song doesn't ask again. Offline and errors aren't remembered.
- Privacy text (`docs/PRIVACY_POLICY.md`, `src/profile/legal.js`, CLAUDE.md Security) now says the lookup happens when Lyrics opens on such a song, not on a tap.

**Not in this step:** timing words to the audio on the device (too heavy for a phone), a "tap along" timing mode, a Settings switch to turn the lookup off.

## LY6: centered words, a playing line that leads, moving through the song (Dec 19, 2026)

Ken: "Mockup a better formatting of how the lyrics are presented and function: centered text, time lyrics scroll with current line more prominent, etc. also allow user to effectively navigate through the song (forward/back) with the text". He saw an interactive mockup and said yes.

**Changes:**
- `33-lyrics.css`: one centered column (24ch, balanced wrap) for timed and untimed words. The playing line grows with `transform: scale(1.09)` in place of today's font-size jump, so nothing reflows. Brightness by opacity (`--muted` is the same cream as `--paper`): playing 1, next line .62, the one after .5, further ahead .42, sung .3.
- The playing line fills in as it's sung: `--fill` from `view.js`'s `fill()`, the share of the time to the next stamped line (counted against 85% of it, so the fill finishes as the singing does).
- A stamped blank 6 seconds or longer, and a first line 6 seconds or more in, show three dots that fill through the break, and a tap on them jumps to its start. A shorter blank keeps the line before it lit.
- Browsing: a hand scrolling the words (`touchstart`/`touchend`/`wheel`, then `scroll`) stops them following. The line at the aim point (38% down, where the playing line sits) shows its time on the left and a jump button on the right; "Back to now" returns to the playing line. It ends after 6 quiet seconds, on a jump, a line tap, a track change or closing Lyrics. Today's 4-second follow pause on any touch is gone.
- The progress bar: a tick where each sung line starts, and while it's dragged the words move with it and a bubble shows the time and the line it would land on (`previewLyricsAt()`). The seek still happens on `change`, as before.
- The jump button and a line tap move the song only; they don't start a paused song, same as a tap on a line today.

**Not in this step:** word-by-word timing (LRC files and LRCLIB time whole lines), line-back/line-forward buttons.

---

## After

LY1–LY4 are all merged: LY1 #527, LY2 #528, LY3 #529, LY4 #530 (Dec 15, 2026), after the plan itself in #526.

Differences from the plan:
- LY3's source label reads "Lyrics from the .lrc file" rather than "Timed · .lrc file", to match LY2's wording; its import tests went into `import-duplicates.test.js` rather than a new file.
- LY4's label reads "Lyrics from LRCLIB", and its button is a plain `.p-btn`, not amber, so the amber-scope test still keeps amber to the label and the Sundown dial.
- LRCLIB's own docs say its API allows browser requests from any site, but the live lookup from miziki.app couldn't be tried from the build machine. Ken's on-device lookup is the check; if it fails, dropping the `Lrclib-Client` header is the first thing to try.

**What reached the iPhone broken:** nothing was reported in the chat by Dec 17, 2026. Each PR's description lists the iPhone check for that step; anything found there goes here, with the CLAUDE.md rule it leads to.

## LY7: no seek bar with timed words (Ken, Dec 23)

Ken: "it's enough to be able to skip to a specific location in the track from scrolling through the text itself. No need for the track seek down at the bottom." Mockup approved the same day. With timed words, Lyrics hides `#scrub`, `#markFlags` and `.lyrics-scrub-aid` (33-lyrics.css, a `:has(#lyricsView[data-state="timed"])` rule): a tap on a line, or the jump button while browsing, moves through the song. The times and controls stay. Plain words keep the bar, since they can't take you to a spot. Outside Lyrics nothing changes.

## LY8: the words stop at the song line (Ken, Dec 23)

On iPhone the words showed below the strip's song line, over the times and controls. The likely cause is Safari drawing the scaled playing line and its neighbours on layers that escape the masked scroller's clip. `.lyrics-frame` now clips to its own box (`overflow:hidden`, `contain:paint`, `clip-path:inset(0)`), which holds every layer inside it.
