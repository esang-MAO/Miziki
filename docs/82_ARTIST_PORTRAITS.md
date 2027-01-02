# 82 · A portrait opens the artist page, and covers under Connected

Ken asked (Jan 2), from the mockup "Miziki dropped ideas, drawn": "Large portraits opening an artists page (could portraits be pulled from MusicBrainz, if so album covers also need to be pulled accordingly for the connected section on artist pages)", then "Should be able to get covers through the MusicBrainz cover art archive. Artist photos may be a bit more challenging to get". AP1 is the portraits and AP2 the covers, in one PR, since they share the way pictures get to the phone.

Written Jan 2 from a clone at `adbce0f`.

## Where the pictures come from

- **MusicBrainz holds no photos of artists.** Its artist page can link to one: an `image` link to a file on Wikimedia Commons, or the artist's Wikidata page, which names one (property P18). Commons only keeps pictures that are free to reuse, most of them on condition that the photographer and licence are named.
- **Covers** are in the Cover Art Archive, which MusicBrainz runs with the Internet Archive, under the same release group IDs the Connected shelf already has. It gives no reuse licence: the covers belong to their labels, and its own terms say to use them at your own risk. Ken chose it, for 44px sleeves beside a link to buy the record.

Plenty of artists have no free photo, above all newer and smaller ones. Their pages stay as they are.

## Decisions

1. **Phones still talk to Miziki's server only.** The `mb-connections` function fetches the picture and passes it straight through. No new host in the CSP, and neither site learns who is looking.
2. **Nothing is copied.** The server keeps where a photo is and who to credit (`mb_portraits`, migration 039), never the picture. The phone may keep one for 30 days in its ordinary browser cache.
3. **No open door.** `GET ?portrait=` and `?cover=` take an MBID, and only one the cache already names: an artist in `mb_portraits`, or a record in `artist_connections`. What comes back has to be a JPEG, PNG or WebP of at most 4 MB from Wikimedia's or the Internet Archive's own host. Signed in only, like every other call here.
4. **Always with its credit.** "Photo: Jane Doe, CC BY-SA 4.0, Wikimedia Commons" under the title, a link to the photo's own page. No licence or no page to link to, no photo.
5. **A wrong face is worse than none.** MusicBrainz is asked by name, and artists share names. The photo shows only when MusicBrainz lists one of the records you have under that artist (`artistDiscography()`, already on the phone's side of MZF-1, so nothing new is sent).
6. **Nothing moves under your finger.** The first time, the photo fades up when it arrives, and only if you haven't scrolled. After that it's there at once.
7. **Lettered sleeves stay underneath.** A record with no cover, or one still on its way, looks as it does today.

## AP1: the portrait

**Read first:** `src/library/view.js` (`isArtistPage`), `src/library/discography.js`, `supabase/functions/mb-connections/index.ts`.

**Changes:**
- `039_artist_portraits.sql` and its undo; `{ portrait: name }` and the two `GET`s in `mb-connections`; `portraitSources()`, `wikidataImage()`, `commonsPortrait()` and `plainCredit()` in `_shared/mb-connections.js`.
- `MizikiSocial.artistPortrait()` and `catalogPicture()`. The function sends pictures as plain bytes, because the Supabase client reads an `image/*` answer as text.
- `src/library/catalog-pictures.js` and `src/library/artist-portrait.js` (new). The photo fills the top of the page to the screen's edges, with the header and the name on it. On a computer it stands at the right and fades toward the name.

## AP2: the covers

**Changes:** `sleeve()` in `src/library/connected.js` puts the cover over the lettering. Three are fetched at a time, and rows you've left are skipped.

**Tests:** `artist-portraits.test.js` (new) covers the parsing, the two hosts, the credit, the same-name check, and the queue. `client.test.js` runs migration 039 on a real Postgres. Not tried against the real sites from where this was written, which can't reach them.

**Switching it on (Ken):**
1. Apply 038 if it isn't yet, then `039_artist_portraits.sql`, staging first, then live.
2. `supabase functions deploy mb-connections`.
3. Open an artist page signed in. The first look at an artist takes a few seconds.

Until then artist pages are exactly as they are today.

**Preview focus (Ken):** add `?social=demo` to the address to see the layout with drawn stand-in pictures, in Dark and Light, with a long artist name too. After switching it on: a well-known artist, one who shares a name with another, one with no photo, and the covers under Connected after **See all**.

**Removes:** nothing on screen; "Cover art" leaves the later list in `docs/20_CONNECTED.md`.

## Not in this step

- Faces for the related artists in Connected's Artists view. Each needs its own lookup.
- Choosing your own photo of an artist.
