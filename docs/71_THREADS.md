# 71 · Threads: how your records connect

From Ken (Dec 23): "Really want to improve on the connectivity of artists across credits (genre, label, collaborators, etc) and across a user's library. Urging discovery by highlighting the serendipitous and synchronous/cyclical nature of music as a shared human element, experience and emotion." Then, on Claude's Dec 24 mockup of nine screens (artifact "Miziki threads: how your records connect"): "wouldn't want to have too many crates a user has to cycle through. They should be able to select which crates are visible/available. Credits page should be cleaned up to be a better interactive interface as well", and "Build them all except 3 & 8", "In as few PRs as needed".

So: screens 1, 2, 4, 5, 6 and 9 in one PR (everything that works from the files alone), and screen 7 in a second PR (it needs MusicBrainz). Screens 3 (Years ago this week) and 8 (A year ago this week) are not built.

Written Dec 24 from a clone after #657.

---

## Decisions

From Ken (Dec 24):

1. **Build** gatefold threads (1), a person's crate (2), follow a thread (4), choose your bins (5), a cleaner credits page (6), a song's family (7) and how they're linked (9). Leave out years ago this week (3) and a year ago this week (8).
2. **As few PRs as needed:** one for 1, 2, 4, 5, 6 and 9, one for 7.
3. **Edits carry through** (Ken asked how edits work): every screen reads the edited title, artist, album, genre and year; credited names and the label come from the file, since they can't be edited.

Proposed by Claude (Dec 24); Ken confirms them by merging:

4. **Where threads come from:** the producers, writers, players, engineers and mixers in each file's tags, the label, the year, and any featured artist who has records of their own here (rule 9's lead artist). No network, nothing saved, rebuilt only when what it reads changes (`library/threads.js`).
5. **Which ties come first:** producer, then players and featured artists, then writers, arrangers and conductors, then engineers and mixers, then label, then year. A record's own artist is never a thread on that record.
6. **The gatefold shows four threads at most,** keeping room for the label and the year when they tie too. Its heading is THREADS IN YOUR CRATE, in the style of THE SINGLES and THE RECORD, under the credits.
7. **A thread's page** (person, label, genre, year) is the same page: the records on a line oldest first, Play all and Shuffle, Worked with (a person) or Artists (the rest), and for a person the songs that credit them under each record, with role chips when they have more than one role. Label, genre and year pages replace the bins the mockup's credits page pointed to, since a label with fewer than three records has no bin of its own.
8. **Follow a thread** appears only when a queue plays through to its end, where the mini player sits (the player closes at a record's end on a phone; on a desktop it sits at the bottom right). Up to three records, one per tie, never the record that just ended or one played in the last three days. A tap opens the record; nothing plays from the card. The next play, the × or a tap hides it.
9. **Bins:** Lately, New arrivals, Sealed, 45s and In rotation, and the Genre, Decade, Label and Colour orders, can each be switched off. A–Z can't. Switching off the order in use moves the crate to A–Z. Saved in prefs, so it follows the account.
10. **The credits page:** People, Notes and Details tabs; a tab with nothing in it isn't shown, and one tab shows no tab row. People groups names as Made it, Played on it and Behind the board, each a row with a paper tag counting your other records they're on. Details shows the label, genre and year as chips that open their pages when two or more of your records share them, then the catalog number and ISRC.
11. **Linked to** counts only people credited on records in your crate, offers up to three artists it reaches in four records or fewer, farthest first, and Play the path plays each record along the way in order.
12. **After sunset** these stay as they are: they're part of a record's credits, which GF11 keeps.

---

## TH1, TH2, TH4, TH5, TH6, TH9: one PR

**Read first:** `library/credits.js`, `library/lead-artist.js`, `gatefold/view.js`'s `buildGatefoldLeftPanel()`, `crate/model.js`'s `buildVirtualBins()`, `shell/runout.js`'s `clearToRest()`.

**Changes:**
- `library/threads.js` (new, pure over `S`): the index and its readers, `threadsForAlbum()`, `threadPage()`, `creditPeople()`, `followPicks()`, `linkPaths()`.
- `library/record-facts.js` (new): `labelKeyFor()`, `albumArtistFor()`, `albumYearFor()`, `albumGenreFor()` moved unchanged out of `crate/model.js`, which re-exports the first three, so the new modules stay outside the large import cycle (`scripts/cycles.mjs`). The screens get what lives inside that cycle handed in.
- `library/thread-page.js` (new): the page (a person's is `person-page.js` since GC8, docs/72_GATEFOLD_CREDITS.md); `credits.js`'s `renderPersonView()` draws it, and `openThread()` opens a label's, genre's or year's page through the same `'person'` library mode, with `S.view.threadKind` saying which.
- `gatefold/threads.js` (new): the gatefold's rows.
- `library/linked.js` (new): Linked to, on the artist page after Your pressings.
- `shell/follow-thread.js` (new) and `#followThread` in `miziki.html`: From here, shown by `showEmptyPlatter({followFrom})`.
- `crate/bins.js` (new) and `#binsOverlay`: the Bins sheet, from the Sort list's last row and Library tools' Crate bins row. `S.crateHidden` in prefs.
  Both open it with `closeLayerThen()` (Jan 2, 2027): opened in the same moment their own menu closed, it was shut again by that menu's step back in history.
- `credits.js`'s `renderCreditsSheet()`: the three tabs.
- `src/styles/37-threads.css`.

**Tests (Claude runs):** `threads.test.js`, `threads-ui.test.js`, plus additions to `credits.test.js`, `crate-model.test.js`, `crate-pick-menu.test.js` and `prefs.test.js`.

**Preview focus (Ken runs):** a record whose files carry producers and players (Picard-tagged if you have one) and one with writers only; open the gatefold's threads; a person, a label and a year page, Play all and the role chips; let a record play to its end with nothing queued and use From here; switch Lately and Colour off in Bins and see the crate and Sort; the credits page's tabs and chips; an artist page's Linked to and Play the path; after dark; desktop width.

**Removes:** the person page's plain list of songs by role (its songs now sit under each record), and the credits sheet's plain role rows and Details text (replaced by the People and Details tabs).

**Not in this step:** a song's family; any network call.

## TH7: a song's family (second PR)

**Read first:** `docs/20_CONNECTED.md`, `supabase/functions/mb-connections/`.

**Changes:** a shared MusicBrainz cache of each recording's samples, sampled-by, covers and covered-by relationships, read through `MizikiSocial`, and a Family tab on the credits page for a song that has any, each relative linked to its record when it's in your crate and to buy otherwise.

**Not in this step:** anything that reaches MusicBrainz from the phone.

**How it works:**
- Migration 037 adds `mb_recording_family`, keyed `normName(artist)|normName(title)`, and `recording_family()`, the same missing / nomatch / fresh / stale answer as `artist_discography()` (migration 036). Public catalog data, no user anywhere.
- `mb-connections` takes `{ family: { artist, title } }`: one recording search (an exact title, the artist among its credits, score 95 or more, or it's a miss), the recording's page (its "samples material" relationships, both ways) and, when it performs a work, the work's page (covers: a cover's originals are the work's recordings that aren't covers; an original's covers are those that are). Three calls at most, up to 8 relatives of each kind, cached 30 days.
- `src/library/family.js` asks once per song per session, only through `MizikiSocial.recordingFamily()`. The credits page adds the Family tab when the answer has any relatives, and draws itself again when the answer comes while that song's credits are still showing.
- The tab is a line: what the song samples or covers above it, the song itself in manila, what sampled or covered it below, with "sampled in" or "covered by" between. A relative in your crate (same title, same artist with any "feat." part left off) plays from it; one that isn't has Find it, a web search for its artist and title on tap, the same as a friend's record's Listen elsewhere. MusicBrainz lists no shop for a recording, so there's no Buy.
- The privacy policy says the server sends MusicBrainz a song's artist and title for this.

**Supabase, after merge:** run `037_recording_family.sql`, then redeploy `mb-connections`. Until both are done there's no Family tab, and nothing else changes.

---

## After

(Filled in once the plan is done.)
