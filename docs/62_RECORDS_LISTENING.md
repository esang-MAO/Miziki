# 62 · Records and Listening: four improvements, then labels and holes

Ken asked (Dec 20) "Any other improvements suggested these menus?" about the Records and Listening screens. Claude suggested four; Ken asked to see them, then added "records throughout the app should have a paper label and a hole in the center. Paper label remains the cover art on the player but there should still be the hole in the center like a real record." Claude's mockup "Miziki: Records and Listening improvements" shows all five. Ken said yes to building them as two PRs.

Written Dec 20 from a clone at `ae62c8e3`.

---

## PR 1: the four screen changes

### RL1: newest first

The Profile row says "Everything you've found, newest first", but the Pressings tab sorted each group A to Z. Colors and Effects now sort by `discoveredAt`, newest first, with "Found Dec 20" (a year added when it isn't this year) under the record's name. Metals sort by when they were reached. Records with no date go last, A to Z.

### RL2: Signs and Kongo rows

Sign and Kongo pressings are worked out from each record (`record-art/signs.js`), never saved, so they lit up a chip on the chart but never showed as records under it. `records.js`'s `signAndKongoItems()` reads them from the library: a Signs row (one entry per sign a record has earned, so a record can show under its constellation and its animal) and a Kongo row, between Effects and Metals, A to Z by record.

### RL3: tap opens in the library

`profile/opens-in-crate.js` (a leaf: no route or library imports) makes a record's node a button that calls `storefront.js`'s `openAlbumInCrate()`, when the record is still in the library. Used by every cell on Records (both tabs) and every record row on Listening: Most spun, Top albums, Top songs (by the song's own key), Played through and Kept for. A pressed record dims (`.opens-crate:active`).

### RL4: letter strip

All records gets a strip of A to Z and # down the right edge, with two or more letters to jump between. Tap a letter, or slide along the strip, to jump to its heading; a letter with no records jumps to the next one that has some. The letter shows large while a finger is on the strip.

### RL5: back to top (added Dec 29)

Ken: "Also want to add a 'scroll to the top' arrow/button on the pressings/records menu." Both tabs get the app's round button with an up arrow (`ui/to-top.js`), just above the mini player, in line with the last column of covers and clear of the letter strip. It fades in as soon as the list starts to move down and out again at the top (it first waited for a full screen; Ken, Dec 29: "should appear as soon as a user starts to scroll down"). A tap glides up, or jumps with Reduce Motion on. Approved from the mockup "Miziki back to top".

---

## PR 2: paper label and centre hole (LH1)

- **Player platter and gatefold record:** the cover art stays the label. A new `.label-hole` sits over it, 7.2% of the label (the same 7.2mm hole on a 12" and a 10"), with the steel spindle showing through, shaded from the centre so it looks the same while the record turns. The old faint `.label-spindle` dot stays only as a spacer that keeps the label's own text clear of the hole. The 7" keeps its large hole and 45 adapter.
- **Mini player and its record change:** a small hole over the art.
- **Crate pull, launch intro and a picture sleeve's peek** (`record-art/peek.js`): the shared `.paper-label-sm` paper label, which has its hole.
- **Records screen, wall, inner sleeve, friend crates, artist shelves:** the label on every disc. Zoetropes and painted pressings no longer skip it; on a zoetrope it sits over the middle of its art. The artist shelf's separate hole goes, since the label has one.
- **Small discs:** find notes, the chart's Metals, the edit sheet's format disc and Now spinning get the label. The smallest (Now spinning, the gatefold's look row) get a plain cream dot with the hole. The Look sheet's swatches keep their own label and get a hole.
- `.paper-label-sm`'s hole is darker, with a thin light rim, so it reads at small sizes.

---

## PR 3: Pressings sort and Profile navigation

Ken (Dec 20): "Remove the line for pressings stating 'everything you've found, newest first' then within the pressing menu allow users to sort either alphabetically or by newest", then "Also improve navigation across the various menus in the profile". Claude's mockup "Miziki: Pressings sort and Profile navigation"; Ken said yes to one PR.

### PS1: the sort

- The Profile row is just "Pressings & metals", with no second line.
- The Pressings tab has "Sort: Newest | A to Z" under the chart. Newest is the default (RL1's order). A to Z sorts Colors, Effects and Metals by record name. Signs and Kongo have no found date, so they're A to Z either way. The found date stays under each record.
- The choice is kept on this device only (`miziki.pressingsSort` in localStorage), like the Sundown view: a viewing choice, not part of prefs or the backup.

### PN1: getting around Profile

- **Back follows the way you came.** Opening a Profile screen from another is a step (`nav-stack.js`'s `pushProfilePage()`, one history entry with `navProfile`, its depth). Back and the phone's back swipe go back one screen at a time, and Back is named after the screen it returns to: Top albums opened from Listening says "‹ Listening". Every history entry now carries `navProfile`, so closing a sheet never pops a screen. `screens.js` keeps the matching trail; every existing "set the screen, then renderProfile()" call site becomes a step without changing.
- **Listening and Records chips** under the back header on both screens hop between the two without a new step (Records keeps its All records and Pressings tabs).
- **The Profile tab, tapped on any Profile screen,** goes straight back to your Profile (`goProfileHome()`), forgetting the steps. A sign-out that lands on Profile home does the same.

### BK1: Back after a trip to the library (added Dec 30)

Ken: a record on Listening or Records opens in the library, but "when a user goes back to the profile view, then back button in the record or listening doesn't go back to the profile correctly, instead going to the album in the library again". The library used to take over that screen's own history entry, so the screen came back with the library behind it, and Back from the record skipped the screen.

- **To the library with a Profile screen open** is now a step of its own (`recordRoute()`), so Back from the record returns to the screen it was opened from.
- **The Profile tab** goes back to that screen (`returnToProfile()`), closing an open record first. From deeper in the library, which keeps its place, Profile's entries are laid down again, home first.
- Back on the screen then goes to the one before it, by the button or the swipe. The visit carries on, so Profile comes back on the side you left.
- With no Profile screen open, the tabs' history is as it was.

### OB1: one button on Profile (added Dec 30)

Ken: "Since the listening button and the 'pressings & metals' button lead to the same menu, mockup combining them to 1 button." The two rows at the end of the record side are one pill, "Listening & records", the same words as the chips on the screens it opens. Approved from the mockup "Miziki one Listening button".

- It opens Listening. Records, from the chips, opens on its Pressings tab, so what Pressings & metals led to is one tap further on.
- The same finds the old row showed as dots (up to four pressings and the top metal) are small records with a paper label and a thin edge, so a black pressing shows on a dark sky. With nothing found, only the name shows.
