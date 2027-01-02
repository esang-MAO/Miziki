# Miziki privacy policy

**Last updated: January 2, 2027**

This is the canonical source for the Privacy Policy shown inside the app
(`src/profile/legal.js`'s `renderPrivacyPolicyScreen`). The two must say the
same thing — review them together in any PR that changes either, the same
way CLAUDE.md's own facts stay in sync with the code they describe.

Miziki is a local-first music player. Your music never leaves your device.
This page explains what the app does collect, once you turn on the
optional account features (sign-in, backup, social).

## What's collected

- **Email** — only to send you a 6-digit sign-in code. It's never shown to
  other users and never used for anything else.
- **Handle, display name, bio and avatar** — the profile you choose to
  show once signed in.
- **Your shelf finish and turntable** — the cosmetic wood finish and
  turntable model you've picked for your shelf, published so a friend
  sees your crate's shelf in the same wood and turntable you see it in.
- **Social activity you choose to share** — your crate (the records
  you've picked to show), ratings and notes, what you're currently
  spinning, and your listening rhythm (a one-line verdict — "Mostly a
  night listener" — and the percentage of your plays in each part of the
  day; never your individual plays or the times you played them). Sharing
  "now spinning" and listening rhythm is **off by default** — you turn
  each on yourself in the Privacy screen. Listening rhythm also needs at
  least 20 counted plays before there's anything to show. A "Don't share
  this session" switch in the player lets you skip sharing "now spinning"
  for one listening session without changing the setting itself; it turns
  itself back off once that session's queue ends. A shared "now spinning"
  tag like "at golden hour" says roughly what time of day it is where you
  are, which implies an approximate time zone; a shared listening rhythm
  says which part of the day you tend to listen in, which implies
  something about your daily routine. Neither ever reveals exact times, a
  location, or individual plays.
- **Milestones** (hitting a rare pressing) show on your own disc and
  share card, and on your crate for whoever your visibility setting lets
  see it ("Share milestones" in the Privacy screen, off by default) — but
  they're never posted to a friend's feed. Anything that *is* posted to
  the feed (a record added, pinned, or reviewed) is automatically removed
  after 45 days.
- **Your private listening backup** — play counts, session counts,
  achievements and your Collection, sealed/broken-record state, the
  text of any track edits you've made (title/artist/album — never the
  audio itself), playlists, and your app settings. This is private to
  your account; nobody else can see it.
- **Uploaded custom covers and your profile picture** — if you set a
  custom cover for an album, or a profile picture, a resized copy (with
  photo metadata like location stripped out) is stored so it can appear
  on your other devices. Custom covers are private to your account; your
  profile picture is public, since it doubles as your account's avatar
  once you're signed in.

## What's never collected

- **Your music files.** Audio stays on your device. Nothing is uploaded,
  ever — not even when signed in.
- **Embedded cover art** inside your music files — it stays with the
  file and is never uploaded.
- **Your location.** Used on your own device for Sundown's sunset
  calculation, and never sent to Miziki. The one exception is the weather
  for the Weather room: with location on, Miziki sends your location
  rounded to about 10 km to Open-Meteo (open-meteo.com, a free weather
  service), once when a whole record finishes until you find the Weather
  room, and at most once an hour while that room, or Live sky on the
  Night sky room, is showing. Nothing else
  about you goes with it, and nothing is sent with location off. If you
  choose the
  Nychthemeron appearance (light by day, dark by night), the only thing
  kept from this is today's sunrise and sunset *times* — never your
  coordinates — so the app can pick the right look before the page even
  finishes loading. Your device also uses your location to tell which
  of 24 cities you're nearest, for the city room colours. Only the city
  rooms you find are kept, with your other room colours (and in your
  account backup if you're signed in), never your location. A city
  room's name does show a city you've been near.
- **Contacts, analytics, advertising identifiers, or tracking of any
  kind.** Miziki makes no requests to any third party at all, other than
  your own Supabase project (the service that stores the account data
  above) when you've signed in, LRCLIB (lrclib.net, a free lyrics
  library) when you open Lyrics on a song with no lyrics or with
  untimed ones, and Open-Meteo for the weather, as above. That LRCLIB
  lookup sends that one song's artist, title, album and length, and
  nothing about you; the lyrics that come back stay on your device.
  When you open an artist's page while signed in, and that artist isn't
  already in Miziki's shared cache, Miziki's server looks the artist's
  name up on MusicBrainz (musicbrainz.org, a free music encyclopedia) to
  find related artists' records. Your phone doesn't contact MusicBrainz,
  and only the artist's name is sent: never who you are or what you
  listen to. In the same way, when a record's credits name someone who
  isn't an artist in your library and isn't in that cache yet, the
  server asks MusicBrainz whether the name is an artist's legal name, so
  the credit can open that artist's page. Only the name is sent. And
  when you open a song's credits, the server may ask MusicBrainz which
  songs it samples or covers, and which sampled or covered it. Only that
  song's artist and title are sent. To open an artist's page with a photo,
  the server follows MusicBrainz's link to Wikidata and Wikimedia Commons
  (wikimedia.org, a free picture library), and for related artists' records
  it asks the Cover Art Archive (coverartarchive.org) for their covers. The
  pictures reach your phone through Miziki's server, so neither learns who
  is looking, and Miziki's server keeps no copy of them.

## Who can see what

- Your listening backup and your custom covers are **private to your
  account** — nobody else, including Miziki's operator, ever reads them
  in the ordinary course of running the app.
- Your handle, display name and avatar are visible to other signed-in
  users, except anyone you've blocked.
- Your shelf finish and turntable are visible to whoever can already
  see your crate (the same private/friends/public setting), never to
  anyone your crate itself is closed to.
- Anything you choose to share — your crate, notes, now-spinning status,
  milestones, listening rhythm — follows your visibility setting
  (private, friends, or everyone; **friends by default**), found in the
  Privacy screen.

## Where your data lives, and for how long

Your account data is stored in Miziki's own Supabase project, hosted in
the US (East region), which acts as a data processor on Miziki's behalf —
it doesn't use your data for its own purposes. Your data is kept until you
delete it or delete your account.

- **To get a copy:** use **Download my data** (Privacy screen) at any
  time, signed in or not. It produces one JSON file with everything
  described above — no audio, no images.
- **To delete it:** use **Delete account** (Account screen). This
  permanently removes your account, handle, backup, custom covers,
  profile picture, and all social data from the server. It's
  irreversible. Your music and listening history on your own device are
  never touched by this — they stay exactly as they are.

## Who can use Miziki

You must be at least **16 years old** to create an account. You must own,
or otherwise have the right to play, any music you add to your library.

## Community rules

If you use the social features, don't impersonate anyone, harass other
users, or post illegal content in your profile, bio, or notes. Reports
against other accounts are reviewed, and violations can lead to content
being removed, an account being restricted, or an account being deleted.

## Changes to this policy

If this policy changes, the date at the top will be updated and the new
version will be shown the same way — as a screen inside the app.

## Contact

Questions about this policy, or about your data: `sckhitokiri@gmail.com`
*(Temporary contact address. Update to an admin@ address on Miziki's own domain once one is purchased.)*
