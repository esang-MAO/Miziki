# 85 · Motion: the crate, the sleeve pull and the launch (MO1–MO3)

Ken asked what could be better in the sleeve launch, the sleeve pull and the crate (Jan 2), saw today's and proposed motion side by side on the page "Miziki motion", and said "Build all three". On the launch: it "should land on the record a user was last playing/paused. Or the last record they finished".

Every fault below was seen on film first, in Chromium at phone size (the record change in WebKit too), with made-up libraries.

**Read first:** `src/crate/view.js` `renderCrate()`, `docs/13_CRATE.md` (CR5, the pull), `docs/14_CRATE_SECTIONS.md`, `docs/57_RECORD_CHANGE.md`, `docs/36A_LIBRARY_AND_LAUNCH.md`.

## MO1: the crate

| What | Before | After |
|---|---|---|
| Covers | Every card past the second, and every card in a flick, is a plain palette color | Every card wears a 200px cover from the start; the sharp tiers still go over it at the front |
| A flick's end | Coasts, slows to a creep, then slides back to a record | One ease into a record chosen at release; never passes it, never turns back |
| A quick swipe up on the front record | Nothing, or the gatefold opens | Flips on, at the finger's speed |
| A pull | The record drops back into the crate, then the gatefold opens | The record stays out until the gatefold covers it |
| Changing section | The crate leaves, the stage is empty, the next crate appears | The two crates slide across side by side |
| The row under the crate | 63px for a record, 84px for a divider | 63px for both |
| The line over the crate, on a divider | Names the artist before it | Names the artist it heads |

### Decisions

1. **A swipe is a pull that gets there fast:** 24px up within `CRATE_SWIPE_MS` (90 ms, about 270px a second) flips; anything slower pulls. Timed by the touch's own clock (`timeStamp`), so a busy moment can't turn one into the other. The number needs Ken's thumb: it's one constant in `crate/model.js`.
2. **Small covers are never stored.** They're cut from the stored 720px tier, kept in memory for the 60 records nearest the front (and the front of each neighboring section), 300 at most. A change of artwork drops its copy (`deleteCrateArtTiers()`).
3. **A record with no art has its house sleeve from the start,** in a flick too.
4. **Past the first or last record the crate gives a little** (under half a record) and comes back, where it used to stop dead.
5. **The stage runs to both screen edges on phones,** so a section leaves by the edge of the screen.
6. **Reduce Motion is untouched:** it has the flat list, with none of this.

**Tests:** `crate-settle.test.js` (a flick goes one way only, ends exactly on a record, starts at the finger's speed), `crate-model.test.js` (swipe or pull), `crate-tiers.test.js` (small covers: made once, told again, dropped with the art).

**Preview focus (Ken):** flicking hard through the whole crate; a quick swipe up against a slow pull on the front record; swiping between genres; past the first and last record.

**Removes:** `momentumThenSnap()`'s coast and slide back; the empty stage between sections.

**Not in this step:** the sleeve pull (MO2), the launch (MO3).

## MO2: the sleeve pull

To come: on a change the new record goes into its own sleeve and not the old one; the first play slides out of its sleeve in place of fading; putting a record away ends with the sleeve at rest on the platter.

## MO3: the launch

To come: the launch lands exactly on the crate's own front record, which is the one playing or paused, or else the last one finished; the crate opens there too; the library's room shows behind it from the start.
