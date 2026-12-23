# 69 · Shorter 45 limits

From Ken (Dec 23), after reading Disc Makers' page on side lengths: the LP rule held up, but Miziki's 45 limits let sides run longer than a real 45 holds. The plan (artifact `b877bd66`) offered the middle figures where pressing plants disagree, or Disc Makers' tighter ones; Ken chose "Middle figures".

## FL1: the new table

The format still comes from a record's longest side (`record-art/format.js`):

| Format | Before | FL1 |
|---|---|---|
| 7″ single · 45 | up to 7:00 | up to 5:00 |
| 10″ EP · 45 | 7:00 to 12:00 | 5:00 to 9:00 |
| 12″ single / EP · 45 | 12:00 to 15:00 | 9:00 to 13:00 |
| 12″ LP · 33⅓ | over 15:00 | over 13:00 |

What the plants say per side: Disc Makers, 7″ 45 about 3:30 best and 4:30 at most, 12″ 45 about 9 best and 12 at most, LP 15 to 18 best and 22 at most; URP at most 6 (7″ 45), 8 (10″ 45), 13 (12″ 45) and 22 (LP); Diggers Factory about 5, 10, 14 and 21.

- `sideCapacitySec()` reads the same band tops, so the dead wax measures a side against 5, 9, 13 or 22 minutes.
- A personal 45 still sizes itself from the new table; a personal 33⅓ is still a 12″ LP.
- How tracks split across sides, and the 22-minute side that makes a double LP, don't change.

## FL1: records tagged as two or more discs are LPs

`albumFormatFor()` (`shell/ceremony-timing.js`) returns a 12″ LP at 33⅓ for a record whose tags number two or more discs, however short its sides, unless the listener chose 45 for it. Before, a short-sided two-disc album could come out as a 45, which also kept it from the crate's "2 LP" mark (CL2, docs/68_CRATE_IDEAS.md).

Every reader of the format (the player, the gatefold's liner notes, crate stickers and catalog lines, the 45s bin, the published format friends see) follows both changes at once.
