# 51 · Miziki free, with everything found by listening

Miziki has no paid tier. Everything Deluxe was going to unlock turns up from *how* someone listens, the way the turntables already do, and a tip jar on the website unlocks nothing. Claude's Dec 18 mockup "Miziki: free, with everything found by listening" shows it.

Written Dec 18 from a clone at `c19a3a3`. Line numbers are from that commit, so re-find them before editing.

The steps run in order, one PR each. FR1 takes Deluxe out and lets room colours be found. FR2 adds the quiet note when one turns up. FR3 adds the tip jar on the website only.

---

## Decisions

From Ken (Dec 18):

1. **No paywall.** "not having deluxe features locked behind a payment/paywall and instead making the app free outright where all the additional pieces are unlocked by different listening behaviors/statistics instead."
2. **A tip jar.** "Add a tip jar too", one that unlocks nothing.
3. **The tip jar is on the website only.** "have the tip jar only on the desktop/web and not in the app build itself", then "Fold it in": the iPhone app leaves it out entirely and never links or points to it, since Apple's rules on links to outside payments vary by country. It lives on miziki.app in a browser and on Ken's own pages.

Proposed by Claude (Dec 18) on the mockup; Ken confirms them by merging this plan:

4. **How each Deluxe piece turns up.** Each room colour comes from one moment, not a total, and nothing shows what is left to find or counts toward it:
   - **Ember:** a whole record that finishes within an hour of sunset.
   - **Sea glass:** a whole record that finishes within an hour of sunrise.
   - **Night sky:** a whole record that is still playing at solar midnight (it started before and finished after).
   - **Ink:** a whole record played in Focus, Focus on for every track.
   "Whole record" is the same in-order, no-skip play-through the pressings and turntables already count.
5. **Console and Linear stay as they are earned today** (a season's three months; ten sides played through with no skip or seek). Deluxe simply stops handing them out.
6. **Planned Deluxe pieces open to everyone:** instrumental mode, the customizable full player and the yearly pressing book. None is built yet; when each is, it has no gate.
7. **Shelf woods stay free.**
8. **The room colour picker shows only the colours you have,** like the turntable picker: no DELUXE tag, no locked swatch, no empty space. Under the name, one line says when you found it ("Found Dec 18, at sundown"). Sundown and Midnight are everyone's from the start and get no line.
9. **Nobody loses anything.** A room colour or turntable that is saved but not yet found (only possible through the old Deluxe switch) counts as found the next time the app opens.

---

## What's there today

- `src/deluxe.js`: `hasDeluxe()` reads `S.deluxe`, which only a dev-only `?deluxe=` URL switch can set (`applyDeluxeUrlSwitch()`, main.js). It rides in prefs (`storage/prefs.js`, `storage/meta.js`).
- `src/profile/shelf-finish.js`: six room colours, `deluxe: true` on teak (Ember), ash (Sea glass), black (Ink) and sky (Night sky). `displayShelfFinish(saved, hasDeluxe)` falls back to Sundown.
- `src/profile/shelf-finish-sheet.js`: shows all six with a DELUXE tag; a Deluxe colour without Deluxe previews without saving.
- `src/profile/turntable.js`: `deluxe: true` on Console and Linear; `turntablesHad(found, hasDeluxe)` adds both for Deluxe. Both already have earning rules in `src/history/sessions.js`.
- `profiles.shelf_finish` (migrations 027 and 031) already accepts all six colours, so the server needs no change.

---

## FR1: no Deluxe, room colours found by listening

- Delete `src/deluxe.js`, `S.deluxe`, the URL switch in main.js and `deluxe` in prefs. Keep `'deluxe'` in `KNOWN_PREF_KEYS` as a retired key, so an old saved value is dropped rather than echoed back.
- New `src/profile/room-finds.js` (pure): `roomFindsFor({startedAt, endedAt, sun, focusWhole})` returns the colours one whole record finds, `roomsHad(found)` returns Sundown, Midnight and every found id, and `foundLine(entry)` gives the picker's line.
- `S.roomsFound` = `{id: {foundAt, how, album?}}` (`album` from FR2), `how` one of `sunset`, `sunrise`, `midnight`, `focus`, `kept`. Saved in meta, backed up and merged exactly like `turntablesFound` (union by id, earliest `foundAt` wins).
- `sessionTrackComplete()` notes on the session when a track finishes with Focus off; when the whole record finishes, it calls `roomFindsFor()` and records each new find.
- `displayShelfFinish(saved, found)` and `displayTurntable(saved, found)` lose the Deluxe argument. `SHELF_FINISHES` and `TURNTABLE_LINEUP` lose their `deluxe` flags.
- The room colour sheet shows only `roomsHad()`, saves every pick at once, and shows the found line under the current colour. The DELUXE tag and its CSS go from both sheets.
- `restoreSessions()` keeps a saved-but-unfound colour or turntable (decision 9), marked `how: 'kept'`, which shows no line.
- Tests: the four rules and their edges, `roomsHad`, the found line, the display fallbacks, the merge, and the old-prefs path.

## FR2: the note when a colour turns up

The next time your own profile opens after a colour is found, one quiet note sits above side A: "A new room colour: Ember", with the record and moment it came from ("It turned up as Kind of Blue finished, just as the sun went down."), and **Try it** (switches the room) and **Not now** (leaves it in the picker). It shows once per colour on each device (a device-only list of colours already noted). No note for `kept` colours, or for finds older than the first time this device showed the profile with FR2 (a device-only stamp), so colours found before FR2 or carried in from another device's older backup stay quiet.

- `checkRoomFinds()` keeps the album's title with a new find (`album` on the `roomsFound` entry), so the note can name it.
- New `src/profile/room-note.js` (renamed `find-note.js` in FR2b): the oldest unnoted find, its text, the element, and marking a find noted. The two device-only keys are `miziki.roomsNoted` and `miziki.roomNotesSince` in localStorage, never in prefs or backup.
- `renderStorefrontSection()` puts the note above the room on side A. **Try it** saves the colour the way the Room colour sheet does.

## FR2b: the same note for turntables and record metals

Ken (2026-12-18): "A quiet note should also pop up when a user unlocks a turntable or when a record goes bronze, silver, gold, etc". The same note, in the same place, now also covers:

- **A turntable:** "A new turntable: Console", with how it was found ("It turned up after a season of listening, with records played in all three of its months."), and **Try it** (puts it on the shelf, as the Turntable sheet does) or **Not now**. Standard, `kept` turntables, and Upright and Horn (which can't be found yet) get no note.
- **A record's metal:** "Kind of Blue went gold", with a small disc in that metal and "It reached 18 whole plays, and its record now spins in gold." **Play it** starts the record from the top; **Not now** closes the note. A record no longer in the library gets a plain **OK** instead. Bronze, silver, gold and platinum each get one note; a record that jumps a step gets the note for where it landed only (achievements keep the current metal). A rare pressing isn't a metal and gets none.

All three kinds share one queue, oldest find first, and the same device-only stamp, so anything found before the note existed stays quiet. Once a note is answered, the next one waits for the next visit to Profile, so a long night never stacks them up.

- `src/profile/room-note.js` becomes `src/profile/find-note.js`: `findCandidates()` and `pendingFindNote()` (pure), `findNoteText()`, `findNote()` (the element), `markFindNoted()` and `startFindNoteVisit()`. Room colours are still noted by their bare id, so FR2's device list carries over; turntables are `turntable:<id>` and metals `metal:<albumId>:<tier>`. The `.room-note` CSS becomes `.find-note`, with `.find-note-head` and `.find-note-disc` for the metal note.
- `renderStorefrontSection()` passes the found rooms, turntables and achievements, and the Try it, Play it and disc callbacks (the disc is `records.js`'s `metalDisc()`).
- `showRoute('profile')` calls `startFindNoteVisit()` on each new visit, beside `resetProfileSide()`.
- No Supabase change.

## FR3: the tip jar, website only

- A **Leave a tip** row under Settings › Support, above Copy error log, opening a sheet with three amounts and one button, and the line "A tip doesn't unlock anything." After a tip, a short thank-you with no badge.
- The row exists only in the web build. The Capacitor build leaves it out at build time (an `import.meta.env` flag the Capacitor build sets), so the iPhone app has no row, no sheet and no link to the website's tip page anywhere.
- The payment itself is a hosted tip page that Ken sets up (Stripe Payment Link, Ko-fi or similar); the button opens it in a new tab. Nothing about the tip is saved in Miziki.
- Before this step: Ken picks the tip service and creates the page. Claude doesn't set up any account or payment.

---

## After

Nothing in Miziki can be bought. If a paid tier is ever wanted again, it starts from a new plan.
