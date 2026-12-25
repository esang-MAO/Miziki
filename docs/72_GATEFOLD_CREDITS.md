# 72 · The gatefold's credits

From Ken (Dec 25), with a screenshot of a record's Inside page: "Mockup a more organized way the credits can show in the gatefold in line with the recent work done". Then, on Claude's mockup of two layouts (artifact "Miziki gatefold credits"): "Build rows and also skip download adverts". One PR.

Written Dec 25 from a clone after #659.

---

## Why

The tag readers split a credit only at a null, a `;` or ` / `, never at "&", so "Earth, Wind & Fire" survives. That left "Bebe & Felipe Salvego" as one person: eight people showed as eleven overlapping links in the screenshot, "author/" printed in front of each performer, and the same person had several pages and counts across the app.

## Decisions

From Ken (Dec 25):

1. **Rows,** the same as the credits page's, rather than two columns.
2. **Skip download adverts** in the liner notes.

From the mockup he approved:

3. **Each person once,** under Made it, Played on it and Behind the board, with everything they did under their name. The record's own artist comes first in their group. (Changed by GC7 below: once in each group they have a job in.)
4. **A group of more than eight** shows its first six and a "Show all N" pill (a pill, after his Dec 25 note on buttons). The credits page, one song at a time, never folds.
5. **When a combined name is split:** see GC1. When nothing shows it's separate people, it stays whole, as before.

## GC1: the names in a credit

`library/credit-names.js` (new, pure over `S`): `creditReader()` reads a credited text into its names.

- **Split** when every part has the tag's own label ("author/A & author/B"), or when one part is credited by itself somewhere in the library or is an artist in it. With commas alone and two parts, both must be known, so "Bach, Johann Sebastian" stays whole. (GC5 below splits more.)
- **Whole** when it's an artist in the library, alone or inside a longer credit; when what follows the "&" is a backing band ("& The Wailers") not credited by itself; or when nothing says otherwise.
- **Spelling:** a name that is a library artist's is spelled as the Artists list spells it. Labels such as "author/" come off.
- Used by the threads index, the credits page, the gatefold, the artist page's credits, the people index and search's People. Nothing is saved and no file changes. The `credit:` and `composer:` search fields still match the text as the file has it.

## GC2: the gatefold

`library/credit-rows.js` (new) holds the credits page's rows, and the gatefold, its short-phone layout and the picture sleeve draw them through `threads.js`'s `albumCreditPeople()`. Roles read as a sentence ("Keys, backing vocals") on both.

## GC3: download adverts

`library/comment-adverts.js` (new, pure): a line that plainly advertises a downloader is skipped wherever a file's comment is read (liner notes, their edit sheet's "From the files", the credits page's Notes). It takes a bot's handle, a bot with a music service and a sales pitch or two services, Telegram with music downloads, or a line that is only "Downloaded from" a site. The words alone are never enough, stores such as Bandcamp are left alone, anything over 400 characters is left alone, and only the advert's own line goes. Liner notes you wrote yourself are never checked.

**Tests (Claude runs):** `credit-names.test.js`, `comment-adverts.test.js`, plus additions to `credits.test.js` and `threads-ui.test.js`.

**Preview focus (Ken runs):** the record from the screenshot: its Inside page, a name's page and count, and that the advert is gone; a record with a band name that has "&"; a record with real liner notes; one with a long list of players and its Show all pill; a single's picture sleeve; the credits page; light theme.

**Removes:** the gatefold's Composer and Performer lists with their commas and centred links (`gatefoldCreditLink()`, `.gf-credit-row`).

**Not in this step:** editing credits; asking MusicBrainz who a combined name is.

## GC4 and GC5: roles, and lists with commas

From Ken (Dec 25), after GC1-GC3 merged, with four screenshots of one record: "In a lot of records names separated by commas are not being recognized as being multiple people. And people who had other roles on records are not being categorized under the right role. Instead just being sorted under 'Performer'". A second PR.

**GC4, roles.** Those files put everyone in PERFORMER with their job run together in front of the name ("backgroundvocalist/Valentine Coker", "coproducer/Baby Keem"). GC1 knew only seven such labels and threw the job away. `library/credit-roles.js` (new, pure) reads any of them into a role ("Background vocalist", "Co-producer", "A&R coordinator") and puts it in the right group; a job written after a name ("Kojo Mensah (producer)") goes the same way. "author" is a lyricist, so a record whose performers were all labelled "author" now shows them under Made it. The tags that already name a job (COMPOSER, PRODUCER) keep it.

**GC5, commas.** GC1 split a list only when a name in it was credited alone somewhere. Now it also splits when every part is a full name; when there are three or more and one is a full name, or there's no "&"; and when there are two and the first is a full name. Names found that way count for the rest of the library. Still whole: single words with "&" ("Earth, Wind & Fire"), "Last, First", backing bands, a shared surname ("Angus & Julia Stone") and any artist in the library.

**Known limits:** a band named with two full names that isn't an artist in the library is read as two people.

**Tests (Claude runs):** `credit-roles.test.js` (new), plus additions to `credit-names.test.js` and `threads-ui.test.js` with the names and labels from the screenshots.

**Preview focus (Ken runs):** the same record: Made it, Played on it and Behind the board, and no names with commas left; a person's page and its role chips; a band with "&".

**Removes:** GC1's fixed list of seven labels; three separate loops over a song's credit tags, now `eachPersonCredited()`.

## GC6 and GC7: one spelling, and every group

From Ken (Dec 25), on the same PR: "A person spelled two ways should just show one spelling (full name). If they have multiple roles they can be listed in each section as is warranted".

**GC6, one spelling.** `library/one-spelling.js` (new, pure) works out which names are one person, and `creditReader()` answers their fullest name everywhere a credit is read: the gatefold, the credits page, a person's page and counts, threads, search.

- **One person** when both names are on one record, every word of the shorter is in the longer in order, and they share a first or last name: "Jason Pounds" and "Jason Kevin Pounds", "Kendrick Lamar" and "Kendrick Lamar Duckworth". An initial stands for a name when the last names match ("D. Natche"). A single word ("Sampha", "Sampha Sisay") needs both on one song and nobody else in the library starting with it. Once one record shows it, every record reads that way.
- **Still two** when they never share a record ("John Adams", "John Luther Adams"), both have records of their own here, the shorter could be two people, only one is a Jr., or either is a band or an orchestra.
- **The record's artist too:** their rows show the full name, and a tap still opens their artist page, which keeps the name on the sleeve. The Artists list doesn't change.
- The same letters written two ways ("SAM DEW") show one way, and "Pounds, Jason" reads as Jason Pounds when that name is credited too. Search finds a person by either spelling.

**GC7, every group.** Someone with jobs in two groups is in both, each with that group's jobs under their name. This replaces "once" in decision 3.

**Known limits:** a stage name and a legal name with no word in common ("Sounwave", "Mark Spears") are still two people, since the files don't say they're one.

**Also fixed:** the threads index checked every song's artist again for each song, so its time grew with the square of the library. On a made-up 8,400 songs it went from 75 seconds to under half of one.

**Tests (Claude runs):** additions to `credit-names.test.js`, `threads.test.js` and `threads-ui.test.js`.

**Preview focus (Ken runs):** the same record: one row per person in each group, the full names; a tap on the record's own artist; a person's page and its count; two people with alike names who should have stayed apart.

## GC8: the page a name opens

From Ken (Dec 25): "Tapping a name should open a page showing the albums and specific songs the person is credited on. Give me a mock up before building". Then, on the mockup (artifact "Miziki person page"): "Build it". Its own PR.

- `library/person-page.js` (new) replaces the person half of `thread-page.js`: their full name, how many songs and albums credit them, job pills, Play and Shuffle, then each album (oldest first) with its cover, "2 of 11 songs" and what they did, and right under it the songs that credit them, with the album's own track numbers. Songs say which job when it varies on that album. Worked with comes last.
- The job pills filter songs too. Before, they filtered only the albums.
- An album with more than six credited songs shows five and a "Show all N songs" pill.
- `openPerson()` opens it from every credit: the gatefold, the credits page, a song's threads, search's People, and Worked with. An artist of yours gets it too, with an Artist page pill at the top; before, their name in the credits skipped to the artist page. The player's artist line, the crate and the artist shelves still open the artist page.
- A label's, genre's or year's page is unchanged.

**Tests (Claude runs):** `threads-ui.test.js`, `threads.test.js`, `credits.test.js`.

**Preview focus (Ken runs):** a producer on several albums, an artist's name in their own credits and its Artist page pill, Back from each, a job pill then Play, light theme.

**Removes:** the person page's strip of covers and its separate song lists, `threadPageSub()`'s person line, and a second copy of the Show all pill.

## GC9: Back goes to the record

From Ken (Dec 25), with GC8 live: "The page should lead back to the specific album gatefold not just the crate".

- A page opened inside a record (a name, a thread, a song's credits sheet) reads "‹ Harbour Lights" and Back, the phone's own too, reopens that record as it was left: the same side, scroll and unfolded groups, with no opening swing. Its own back button still goes where the record was first opened from.
- A single's picture sleeve does the same. It also closes when a name in it is tapped; before, the page opened underneath it.
- A name in the player's credits sheet goes back to the player, as its artist line already did.
- `library/trail.js`'s `libGo()` takes a `label` beside `reopen`; `gatefold/view.js`'s `gatefoldReturn()` gives both.

**Tests (Claude runs):** `library-trail.test.js`, `credits.test.js`.

**Preview focus (Ken runs):** Inside, Show all, a name far down, then Back; go further (an album or Worked with) and come back a step at a time; a single; the swipe-back gesture.

---

## After

(Filled in once the plan is done.)
