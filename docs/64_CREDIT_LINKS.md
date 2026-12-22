# 64 · Credits that link to stage names

From Ken (Dec 18): gatefold credits use legal names, so tapping one opens a credits-only person page even when the library has that artist under their stage name. Built Dec 21 ("Built now", after the Monday reminder).

Written Dec 21 from a clone at `f86bbdc8`. One PR. No mockup: names in the credits look the same; only where a tap goes changes.

---

## LC1: a legal name opens the stage-name artist page

MusicBrainz keeps an artist's legal name as an alias typed "Legal name" (Kendrick Lamar's is Kendrick Lamar Duckworth).

- **Cache:** migration 035 adds `mb_legal_names` (credited name → the artist's MBID and stage name, or no match) and `legal_names(p_names)`, read-only to clients, readable signed in or out, the same shape and rules as `mb_artists` (023). Answers stay 30 days; a miss is asked again after 30 days.
- **Lookup:** the `mb-connections` edge function takes `{ legal: [names] }` (up to 10), and for each name not cached runs one alias search (`alias:"name"`), one second apart. `_shared/mb-connections.js`'s `stageNameFrom()` keeps a hit only when exactly one artist has that exact legal name; a shared legal name, another alias type, or a name that already is the artist's own name is a miss. Signed in only, like the shelf.
- **App:** `src/library/stage-names.js` asks about every credited name that isn't a library artist when credits are drawn (gatefold, credits sheet), once a session, through `MizikiSocial.stageNames()` (cache first, then the function for what's missing). `credits.js`'s `openPersonOrArtist()` opens the stage-name artist's page when that artist is in the library, waiting up to 1.5 s for a lookup still on its way; otherwise the person page, as before.
- **Privacy:** the policy (docs and `legal.js`, dated December 21) says a credited name can go to MusicBrainz, and nothing else.

Unverified from here (MusicBrainz is blocked from this sandbox): that the search's aliases carry `type` as the API documents. With no type, every lookup is a miss and the credits behave as before.

## After merging

1. Supabase SQL Editor: run `supabase/migrations/035_legal_names.sql`.
2. Redeploy the `mb-connections` function (the dashboard copy, or `supabase functions deploy mb-connections`). No new secrets.
