# 68 · Six crate ideas

From Ken (Dec 23): "What improvements/features/enhancements can be brought to the crate view?", then "Any more ideas?", "Mock up all 6", and "Build all 6 ideas". Mockup approved first (artifact `4a406d5f`). One PR each, in this order: CL1 label bins, CL2 double LPs, CL3 Lately, CL4 Flip to, CL5 shuffle a bin, CL6 colour order.

Written Dec 23 from a clone after #637.

---

## CL1: Label bins

- **Label** joins A–Z, Genre and Decade in the crate's Sort list (`CRATE_GROUP_LABELS.label`), offered once any file in the library has a label tag (`libraryHasLabels()`). The label is `details.label`, the tag the catalog line already shows.
- One section per label with at least `LABEL_BIN_MIN` (3) records, labels A–Z, each record by artist, then year, then album. Everything else, smaller labels and records with no label, sits in **Other labels**, last. Like Genre and Decade, the sections get the chip row and the rail (first three letters; "…" for Other labels).
- **One label, many spellings:** `labelKeyFor()` ignores case, spacing, dots and commas and a trailing "Records", "Recordings", "Music", "Entertainment", "Label", "Ltd", "Inc" or "LLC", so "Blue Note" and "Blue Note Records" are one label. The divider shows the spelling most of its records use.
- Dividers use the genre divider's manila stock. Their line reads the album count and year span.
- `crateGroup` takes the new value `'label'` (prefs and backup already carry the key). If a library later has no labels, the crate goes back to A–Z, as Genre does. The profile shelf's bay plaques follow the label too.

## CL2: Double LPs look double

- A record on two or more LPs shows a second sleeve's edge behind its cover's top-right corner (`.crate-card-multi`, drawn once however many discs), and its catalog line opens with "2 LP" (or "3 LP", and so on).
- The count is `crateLpCountFor()`: the gatefold's own disc pockets (`discGroupsFor()`), so a tagged two-disc album and a long single disc the gatefold splits over two LPs both count. A record the format rules make a 45 stays 1 and keeps its "7″ single" wording, and so does a pile of loose tracks.

## CL3: Lately bin

- In A–Z, a **Lately** bin is the first bin after the letter run: every record played through in the last 14 days (`S.albumLastPlayed`, the stamp "LAST SPUN" already reads), most recent first. Its divider is manila stock with the album count and no dates, and its catalog card reads "Played in the last two weeks". With nothing played in that time, there's no Lately bin.
- The crate model is built once and kept, so `renderCrate()` asks `crateLatelyStale()` on the way in and rebuilds when the Lately list has changed since. It never rebuilds mid-scroll.

## CL4: Flip to

- A round magnifier button at the right end of the crate's sort row (`#crateFindBtn`) opens a search box over the crate (`crate/flip-to.js`). Typing shows up to `FLIP_TO_LIMIT` (8) matches, artists first, then albums, each A–Z (`crateFlipMatches()`).
- A match is the start of any word in an artist or album name, in any alphabet and ignoring accents, so "sor" finds Tyshawn Sorey and Sorcery but not Missorted. Only a record's place in the current sort counts, never its copy in a bin.
- Tapping an artist flips the crate to their first record in the current order; tapping an album flips to that record (`flipCrateTo()`, the same move "Pull one for me" makes, without the pulled tag). Enter picks the first match. The letter rail is unchanged.

## CL5: Shuffle a bin

- Every divider's catalog card has **Shuffle** beside Play all once it heads two or more records. It plays the records that divider heads (`crateDividerRecords()`: every record after it, up to the next divider or the end of its section) in a random order, each record's tracks still in their own play order (`shuffledRecordsIdx()`).
- The two buttons sit together in `.crate-divider-actions`; Shuffle is the outline one. The player's own shuffle setting, if it's on, still applies to the queue, as it does to Play all.

## CL6: Colour order

- **Colour** is the last choice in the crate's Sort list, always offered. Records sit in bands, red → orange → yellow → green → blue → violet, then **Black & white** (a cover with no real colour, or none at all). Inside a band they go by hue, then light to dark. Each band is a section; its chip leads with a dot of its colour, so the chip row reads as a colour strip, and its divider shows the colour along its top edge.
- **The colour pass** (`crate/colour.js`): when the crate is drawn in Colour and any record hasn't been sampled, one background pass reads each of those covers once (the small crate tier, through `crateArtSampleURL()`, outside the art cache), finds its main colour with `shareDominantColor()`, and saves the answers in the device-only `crateColours` meta key every 25 records and at the end. While it runs, the sort row's count reads "Sorting by colour · 40 of 300"; when it ends, the crate is drawn once more with every record in its band. Records it hasn't reached yet wait in a last section, **Not sorted yet**.
- New records get their colour the next time the crate is drawn in Colour. A cover changed by an edit keeps the colour it was first given.
