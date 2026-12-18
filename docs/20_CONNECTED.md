# 20 · Connected crate

The artist page's **Connected** shelf: records by artists related to the one you're looking at — its members' own records, bands this artist was in, named collaborations, bandmates, artists featured on its tracks, and labelmates — with a link out to buy from that artist. It sits under the artist's own shelf, after Play all / Shuffle / Credits. Design: the "Miziki Artist View" canvas.

**Status: built and switched off.** Everything ships now; nothing talks to MusicBrainz until the steps under *Switching it on* are done. Until then the shelf never appears (`?social=demo` shows it with invented fixture data). Dec 18: Ken's MusicBrainz account is active (step 1) and the privacy text (step 5) is in; steps 2 to 4 are on the Supabase side. Bandmates, featured artists and labelmates (migration 033) need step 2b and a redeploy of the function.

## How it fits together

```
artist page ──► MizikiSocial.artistConnections(name, normKey(name))
                   │
                   ├─► rpc artist_connections(p_name_norm)      (migration 023, anyone can read)
                   │      status: fresh | stale | nomatch | missing
                   │
                   └─► only when missing/stale AND signed in:
                       functions.invoke('mb-connections', {name})
                          │  MB_ENABLED != "true" → { status: "disabled" } (today)
                          ▼
                       musicbrainz.org (server-side only, ≤1 req/s, up to ~25 calls)
                          ▼
                       writes mb_artists + artist_connections (service role)
```

- **Phones never call MusicBrainz.** The client reads one Supabase RPC and, at most, calls one Supabase edge function — both on the project's own origin, already in the CSP. No CSP change, no new third-party host on the device.
- **One shared cache for everyone.** The first person to open an artist pays the MusicBrainz calls (up to about 25, so around half a minute; the shelf fills in when done); everyone after reads the cache. Rows refresh after 30 days. A miss (`nomatch`) is cached too, so an obscure artist doesn't re-query on every open.
- **Signed out:** reads whatever's cached, never triggers a fetch.
- **Public catalog data only.** `mb_artists`/`artist_connections` have no `user_id`; nothing about who asked is stored or sent to MusicBrainz.

## What MusicBrainz is asked

Per artist (`supabase/functions/mb-connections/index.ts`):

1. `GET /ws/2/artist?query=artist:"<name>"` — accept only an exact name/alias match (after `normName`) with score ≥ 95. Anything less is `nomatch`: a wrong shelf is worse than none.
2. `GET /ws/2/artist/<mbid>?inc=artist-rels+url-rels+genres` — relationships: *member of band* (backward = a **member**, forward = a **band** this artist was in), *collaboration* (**collab**), deduped, members first, capped at 4; and the artist's top three genres.
3. For up to 2 of those bands, `GET /ws/2/artist/<band>?inc=artist-rels` — the band's other members are **bandmates**.
4. `GET /ws/2/recording?artist=<mbid>&inc=artist-credits&limit=100` — who is credited alongside this artist, on how many recordings ("tracks together"). It ranks the bandmates, and anyone on two or more of them who isn't a closer link is **featured**. The shelf keeps at most 4 close links (member, band, collab, bandmate) and fills up to 6 related artists with featured ones.
5. `GET /ws/2/release?track_artist=<mbid>&type=album|ep&status=official&inc=recordings+artist-credits+release-groups` — other artists' albums this artist appears on, so each record can say "Ab-Soul on 2 tracks" (the most any edition has).
6. For each related artist, `GET /ws/2/artist/<mbid>?inc=release-groups+url-rels` — their own Album/EP release groups with no secondary type (no live, compilations, soundtracks), oldest first, 3 each; plus their Bandcamp (preferred) or official site as the buy link.
7. **Labelmates.** `GET /ws/2/release?artist=<mbid>&type=album&status=official&inc=labels+release-groups` finds the label on most of this artist's albums, and for a joint deal a second label on at least half of them. Each album counts once per label; "[no label]", distributors and parent companies (MusicBrainz label types Distributor and Holding) don't count. For each label, `GET /ws/2/release?label=<label>&type=album&status=official&inc=artist-credits` lists its artists, most albums first. A label with albums from more than 20 different artists is a **big** label: there, only artists sharing one of this artist's top genres are kept (checked from their own lookup, step 6 with `+genres`), up to 3, trying at most 6. A smaller label lists up to 4, with no genre check. Labelmate lookups stop at 8 in all. Anyone already on the shelf isn't repeated, and an artist on both labels shows once, under the smaller label.

**When MusicBrainz is busy.** MusicBrainz answers 503 when too many requests reach it from one address, and edge function servers are shared with other apps that call it. A busy call waits (the `Retry-After` MusicBrainz sends, or 2, 4, then 8 seconds, never more than 10) and tries again, up to 3 times. Steps 1 and 2 are required: if either still can't be read, the lookup returns `error` and the app keeps what it had. Steps 3 to 7 are optional: one that can't be read, or that would start more than 90 seconds into the lookup, is skipped. What was found is saved with `fetched_at` set 29 days back, so the artist goes stale and is looked up again the next day. A partial lookup never replaces a fuller set saved earlier.

All parsing is pure (`supabase/functions/_shared/mb-connections.js`) and unit-tested against fixture JSON (`tests/unit/connected.test.js`), including that `normName` stays identical to the client's `normKey` — the cache key both sides use.

## The shelf (`src/library/connected.js`)

- Hidden until the cache returns at least one record; no spinner, no empty state.
- A switch under the heading: **Artists / Albums / Labelmates** (Labelmates only when there are any). Albums is the default; `S.connectedView` remembers the choice.
- **Albums:** a preview of 4, round-robin across related artists (one record per person before a second); **See all N** expands in place. Each row: a plain manila sleeve with the title lettered on, title, "related artist · year", "· Ab-Soul on N tracks" when the page artist is on that record, a role chip (Member / Band / Collab / Bandmate / Featured), and **Buy ↗** when MusicBrainz has an https Bandcamp/official link.
- **Artists:** one row per related artist (round placeholder face, name, "N tracks together · M records", chip, Buy). Tapping one shows just their records, with **All artists** to go back.
- **Labelmates:** grouped by label, the smaller label first, each under its name ("everyone on the label", or "hip hop artists only, a big label"). Rows as in Artists, chip **Label**; tapping one shows their records, with **All labelmates** to go back. Labelmates' records stay out of Albums.
- The related artist's name links to their artist page when they're already in your library.
- All MusicBrainz text goes in through `textContent` only.

## Switching it on

1. **MetaBrainz:** register Miziki for non-commercial use (the plan of record). Reads of the MusicBrainz web service need no key, but the User-Agent must carry real contact info.
2. **Apply `023_artist_connections.sql`** — staging first, then production (SUPABASE_SETUP.md §2/§8).
   2b. **Apply `033_connected_bandmates.sql`** for bandmates, featured artists and labelmates, then redeploy the function (step 3). 033 marks every cached artist stale, so each refills with the new relationships the next time someone signed in opens it.
3. **Deploy the function:** `supabase functions deploy mb-connections` (needs the Supabase CLI linked to the project).
4. **Set its secrets:** `supabase secrets set MB_CONTACT=<email or URL> MB_ENABLED=true`. `MB_ENABLED` is the on/off switch; unset it to stop all MusicBrainz traffic without a deploy.
5. **Privacy text, same PR as flipping it on:** `docs/PRIVACY_POLICY.md` and `src/profile/legal.js` should say that artist names you open may be looked up on MusicBrainz by Miziki's server (never your identity or listening data). CLAUDE.md's "What's stored server-side" table already lists the two cache tables.
6. Open an artist page signed in; the shelf fills within about ten seconds. In Table Editor, `mb_artists` gains a row.

## Not in this step (later, in order)

- **Album matching (RF24, docs/12_REFINE.md):** today the lookup goes by artist *name*. Once local albums are pinned to release-group MBIDs, look the artist up by MBID instead and skip the name search.
- **Producer / engineer credits** — release-level relationships; heavier on MusicBrainz calls, so they come after the cache has proven itself. (Featured artists came in with 033.)
- **You may also like** — similar artists from ListenBrainz, fetched by the same server, with a privacy line naming it.
- **Cover art** from the Cover Art Archive — a new third-party image host on the device (CSP + privacy note), or proxied through Supabase Storage. Sleeves stay lettered until then.
- **Friend stickers** on connected records — `release_credits`/`crate_items` already hold what's needed once releases carry MBIDs.
- **Throttling across simultaneous users** — each function call spaces its own requests ≥1.1 s apart; two people opening two uncached artists at the same moment could briefly exceed MusicBrainz's rate. Fine at friends-and-family scale; a shared queue table if it ever isn't.
