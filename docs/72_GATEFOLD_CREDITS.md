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

3. **Each person once,** under Made it, Played on it and Behind the board, with everything they did under their name. The record's own artist comes first in their group.
4. **A group of more than eight** shows its first six and a "Show all N" pill (a pill, after his Dec 25 note on buttons). The credits page, one song at a time, never folds.
5. **When a combined name is split:** see GC1. When nothing shows it's separate people, it stays whole, as before.

## GC1: the names in a credit

`library/credit-names.js` (new, pure over `S`): `creditReader()` reads a credited text into its names.

- **Split** when every part has the tag's own label ("author/A & author/B"), or when one part is credited by itself somewhere in the library or is an artist in it. With commas alone and two parts, both must be known, so "Bach, Johann Sebastian" stays whole.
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

---

## After

(Filled in once the plan is done.)
