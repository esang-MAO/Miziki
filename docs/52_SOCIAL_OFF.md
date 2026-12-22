# 52 · The social side, off for launch

Miziki launches as the player first. The social side (friends, the Home tab, friend stickers, the digging list, visiting a friend's crate) is switched off but kept, so it can come back later as it was. Sign-in and account backup stay on. Claude's Dec 18 mockup "Miziki: the social side off for launch" shows the screens that change.

Written Dec 18 from a clone at `1f963c3`. Line numbers are from that commit, so re-find them before editing.

---

## Decisions

From Ken (Dec 18):

1. **Switch it off for launch.** Asked "would it be worth it not have the social element of the app just yet?", then "Plan the switch-off".
2. **Account backup stays on.** "Keep backup on": sign-in with the emailed code and a handle stays, so moving from the browser to the iPhone app keeps your library details, settings, covers and profile picture.
3. **The screens, as mocked up.** "Build it", after the Dec 18 mockup.

Proposed by Claude (Dec 18) in the plan "Miziki: social side off for launch"; Ken confirms them by merging this:

4. **Off, not deleted.** One switch, `SOCIAL_ON` in `src/state.js`, turns the social side off. The code, the Supabase tables and everything already in them stay as they are.
5. **What stays the same:** the player, library, Sundown, pressings, share cards and the free-Miziki finds (docs/51_FREE.md). Your profile stays your own room: shelf, wood, turntable, room colour, records in rotation, sleeve notes and ratings.
6. **Nothing is published while it's off.** Your crate, ratings and notes, room colour and turntable, now spinning, listening rhythm, rare-pressing milestones and your picture's public address stop going to the server. What's already there is left untouched.
7. **The connected crate on the artist view stays.** It comes from MusicBrainz data, not from friends.
8. **No Supabase migration.**

---

## SO1: the switch

- `SOCIAL_ON = false` in `src/state.js`, passed to `MizikiSocial.init({socialOn})` from `src/main.js`. `MizikiSocial.status().socialOn` carries it, and `src/social/social-on.js`'s `socialFeaturesOn()` is the one check every screen uses.
- `src/miziki-social.js`, while off:
  - `scheduleSync()` and `syncNow()` never publish the crate (`syncNow()` answers `social_off`), and `nowSpinning()` publishes nothing.
  - `setListeningRhythm()` answers `social_off`. `updateProfile()` writes only the handle and display name; any other field (visibility, shelf choices, digging list, listening rhythm, bio) is dropped, and a patch with nothing left answers `{ok:true, skipped:true}` without a call.
  - Every people and friend read or write (search, follow, requests, followers, blocks, reports, a friend's crate, credits friends, Home feed, digging, friends' now spinning, stickers, sticker privacy, someone's listening rhythm) answers `social_off` without calling the server.
  - Sign-in, `createProfile()`, `checkHandle()`, sign-out, delete account and `getClient()` (which `src/sync/backup.js` uses) work as before.
- `src/sync/backup.js` still uploads the profile picture for backup, but only writes its public `avatar_url` onto the profile while social is on.
- Screens:
  - The Home tab stays hidden even when signed in (`social/screens/home.js`), and `showRoute('home')` lands on Library (`shell/routes.js`).
  - Profile: a signed-in profile draws the same local room as a signed-out one, without the sign-in card, since the server has no crate to show (`profile/storefront.js`). So there's no follow requests card and no digging list. The sign-in card reads "Back up your crate" (`signInCardCopy()`), and room choices aren't pushed to the profile.
  - Friend stickers never draw (`social/sticker.js`), and a person's credits page has no "N friends have records …" line (`library/credits.js`).
  - Sign-in keeps the email code and handle steps. The handle step reads "Pick a handle" with a Finish button, and the "Who can see your crate?" step is skipped (`profile/settings.js`).
  - Settings › Account drops the crate sync line, its skipped-album notes and Followers/Following. Backup, devices, sign-out and delete account stay.
  - Privacy keeps Backup and Download my data. The visibility picker, the four sharing switches, follow requests and blocked accounts give way to one "Friends" note (`profile/privacy.js`).
  - The privacy policy gets a paragraph saying social features are off and what's kept (`profile/legal.js`).
  - The player menu's Private session switch, "Friends still see Auto." in Edit info and the friends line in the Room colour sheet are hidden. Markup that is only about friends carries `data-social-only`, and whatever opens it calls `showSocialOnly()` (`src/social/social-on.js`).
- Tests: `tests/unit/social-off.test.js` (nothing published, friend reads answer off without a call, the account and backup client still work, stickers hidden), `tests/unit/home.test.js` (Home stays hidden when signed in), `tests/unit/routes.test.js` (Home lands on Library).

Dev-only `?social=demo` (src/social/demo.js) replaces MizikiSocial's methods with fixtures, so it still shows the social screens for design work.

---

## SO2: ratings, sleeve notes and pins in the backup

From Ken (Dec 18), asked whether they should go into the backup: "Add them to backup."

- What's carried: your star rating, sleeve note and the place on the record a note is pinned to, per album, and the records in rotation in their order. Sharing visibility is social-only and isn't.
- The values stay where they were, in MizikiSocial's own state (`src/miziki-social.js`), and keep working signed out. That module stays import-free, so:
  - `setRating()`, `setNote()`, `setNoteAnchor()`, `pin()`, `unpin()` and `movePin()` emit `localEdit` with the field and album.
  - `src/sync/backup.js`'s `noteSocialEdit()` answers it by stamping `albumRating`/`albumSleeveNote`/`albumNoteAnchor` per albumKey, or `pins` for the whole list, then saves the stamps and schedules a backup push.
  - `buildLocalState()` reads the values through `MizikiSocial.backupItems()`, and `applyMerged()` hands the merged result back through `MizikiSocial.adoptFromBackup()`.
- Merge rules (`src/sync/merge.js`): rating, note and anchor are last write wins per album, like `albumKeptFor`, so a rating on one phone and a note on another both survive. Pins are one last-write-wins list. Values saved before SO2 have no stamp and lose to any real edit; an unstamped empty pin list isn't sent at all, so a phone that never pinned anything can't clear another phone's pins.
- `adoptFromBackup()` checks each incoming value with the same rules the setters use, and marks what it changes dirty, so the crate's first push after the social side comes back carries the backed-up value rather than the stale server copy.
- Download my data includes them. The privacy policy lists them in the backup and, while social is off, says they go only into it.
- No Supabase migration: they ride inside the existing `library_backup` doc.
- Tests: `tests/unit/backup-social-items.test.js`.

---

## What changes for someone already signed in

- Their account, handle and backup carry on.
- Their crate, follows and everything they shared stay on the server as they were, just no longer updated or shown.
- Ratings, sleeve notes and pins used to travel between devices with the published crate, which is off. Since SO2 they travel in the private backup instead (below).

---

## Bringing it back

When three things are true, rather than on a date:

- **Matching works:** MusicBrainz is in and most albums match, so friends' crates line up.
- **People are listening:** a handful of friends use Miziki most days, so there are crates worth visiting.
- **Costs are covered:** tips or a steady free tier can carry the Supabase bill.

Then, smallest piece first, each with its own mockup and pull request:

1. **Visiting a friend's crate:** following, friends-only crates, the visibility step in sign-in, and Followers, Following and the Privacy rows.
2. **Friend stickers and the digging list.**
3. **Home:** the feed, people search and now spinning.

Before step 1, the privacy policy, terms and the reporting and blocking flow (docs/MODERATION.md) get a fresh read, since they describe the social side. The first sync after switching back on catches the published crate up with everything that changed while it was off.
