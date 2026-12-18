// =====================================================================
// mb-connections: fills the connected-crate cache (docs/20_CONNECTED.md)
//
// POST { name: "A Tribe Called Quest" }  (signed-in users only)
//
// One lookup makes up to about 25 MusicBrainz calls, a little over a
// second apart (search, the artist, their bands, their recordings, the
// albums they guest on, their labels, then each related artist), so the
// first open of an artist takes around half a minute. After that the
// cache answers for 30 days.
//   → { status, artist, items }  — the same shape artist_connections()
//     (migration 023) returns, so the client treats both alike.
//
// The only place Miziki talks to MusicBrainz. Phones never do: they read
// the shared cache through artist_connections(), and call this only when
// that comes back 'missing' or 'stale'. What MusicBrainz receives: the
// artist name being looked up, and this function's User-Agent. Nothing
// about the user who asked.
//
// Off until Ken turns it on: with the MB_ENABLED secret unset (or anything
// but "true") every call returns { status: "disabled" } without touching
// MusicBrainz or the database. MB_CONTACT (an email or URL) goes in the
// User-Agent, which MusicBrainz requires of every client.
// =====================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  normName, pickArtist, relatedFrom, urlsFrom, connectionRows,
  genresOf, sharesGenre, bandmatesFrom, coCreditsFrom, pickRelated,
  onTracksByReleaseGroup, mainLabelsFrom, labelArtistsFrom, BIG_LABEL_ARTISTS,
} from "../_shared/mb-connections.js";

const MB = "https://musicbrainz.org/ws/2";
const FRESH_MS = 30 * 24 * 60 * 60 * 1000;
// MusicBrainz asks for no more than one request per second per client.
const GAP_MS = 1100;
// Relationships read from the artist's own page: members, bands, collabs.
const RELATED_CAP = 4;
// Bands whose members are looked up as bandmates.
const BAND_CAP = 2;
// Related artists on the shelf in all, and how many of them can be close
// links (member, band, collab, bandmate) before featured artists get room.
const SHOWN_CAP = 6;
const CLOSE_CAP = 4;
const PER_ARTIST_CAP = 3;
// Labelmates: up to two labels, this many artists from each, and at most
// this many lookups for them in all (a big label's candidates are looked
// up to check their genres, and some don't match).
const LABELMATES_SMALL = 4;
const LABELMATES_BIG = 3;
const BIG_LABEL_TRIES = 6;
const LABEL_LOOKUP_BUDGET = 8;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;
async function mb(path: string, ua: string) {
  const wait = lastCall + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  const res = await fetch(MB + path + (path.includes("?") ? "&" : "?") + "fmt=json", {
    headers: { "User-Agent": ua, Accept: "application/json" },
  });
  if (res.status === 503) throw new Error("musicbrainz busy");
  if (!res.ok) throw new Error("musicbrainz " + res.status);
  return await res.json();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  if (Deno.env.get("MB_ENABLED") !== "true") return json({ status: "disabled", artist: null, items: [] });
  const contact = Deno.env.get("MB_CONTACT") || "";
  if (!contact) return json({ status: "disabled", artist: null, items: [] });
  const ua = `Miziki/1.0 ( ${contact} )`;

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // Signed-in users only — a signed-out reader still sees whatever's
  // cached, but can't make the server spend MusicBrainz calls.
  const auth = req.headers.get("Authorization") || "";
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: auth } } });
  const { data: who } = await asUser.auth.getUser();
  if (!who || !who.user) return json({ error: "sign in required" }, 401);

  let name = "";
  try { name = String((await req.json()).name || "").slice(0, 200); } catch (_e) { /* bad body */ }
  const key = normName(name);
  if (!key) return json({ error: "name required" }, 400);

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Someone else may have filled it a moment ago.
  const { data: cached } = await db.from("mb_artists").select("fetched_at").eq("name_norm", key).maybeSingle();
  if (cached && Date.now() - Date.parse(cached.fetched_at) < FRESH_MS) {
    const { data } = await db.rpc("artist_connections", { p_name_norm: key });
    return json(data);
  }

  try {
    const search = await mb(`/artist?query=${encodeURIComponent('artist:"' + name.replace(/"/g, "") + '"')}&limit=5`, ua);
    const hit = pickArtist(search, name);
    if (!hit) {
      await db.from("mb_artists").upsert({ name_norm: key, mbid: null, name: null, urls: [], fetched_at: new Date().toISOString() });
      return json({ status: "nomatch", artist: null, items: [] });
    }

    const self = hit.mbid;
    const main = await mb(`/artist/${self}?inc=artist-rels+url-rels+genres`, ua);
    const close = relatedFrom(main, RELATED_CAP);
    const genres = genresOf(main, 3);

    // Bandmates: the other members of the bands this artist was in.
    const bandmates = [];
    for (const band of close.filter((r) => r.role === "band").slice(0, BAND_CAP)) {
      bandmates.push(...bandmatesFrom(await mb(`/artist/${band.mbid}?inc=artist-rels`, ua), self));
    }
    // Who's credited alongside them on their tracks: ranks the bandmates
    // and finds the featured artists.
    const recordings = await mb(`/recording?artist=${self}&inc=artist-credits&limit=100`, ua);
    const related = pickRelated(close, bandmates, coCreditsFrom(recordings, self), { max: SHOWN_CAP, closeCap: CLOSE_CAP });
    // Other artists' albums this artist is on, and on how many tracks.
    const guestOn = await mb(`/release?track_artist=${self}&type=album|ep&status=official&inc=recordings+artist-credits+release-groups&limit=100`, ua);
    const onTracks = onTracksByReleaseGroup(guestOn, self);

    const rows = [];
    const seen = new Set([self, ...related.map((r) => r.mbid)]);
    for (const via of related) {
      const viaLookup = await mb(`/artist/${via.mbid}?inc=release-groups+url-rels`, ua);
      rows.push(...connectionRows(self, via, viaLookup, PER_ARTIST_CAP, onTracks));
    }

    // Labelmates: the label on most of their albums (and a joint-deal
    // partner), smaller label first. On a big label, only artists who
    // share one of this artist's genres.
    const own = await mb(`/release?artist=${self}&type=album&status=official&inc=labels+release-groups&limit=100`, ua);
    const labels = [];
    for (const l of mainLabelsFrom(own, 2)) {
      const info = labelArtistsFrom(await mb(`/release?label=${l.mbid}&type=album&status=official&inc=artist-credits&limit=100`, ua), seen);
      labels.push({ ...l, artistCount: info.artistCount, candidates: info.candidates });
    }
    labels.sort((a, b) => a.artistCount - b.artistCount);
    let budget = LABEL_LOOKUP_BUDGET;
    labels.forEach((l, rank) => { l.rank = rank; l.big = l.artistCount > BIG_LABEL_ARTISTS; l.genre = genres[0] || null; });
    for (const l of labels) {
      if (l.big && !genres.length) continue;
      let kept = 0, tries = 0;
      for (const c of l.candidates) {
        if (kept >= (l.big ? LABELMATES_BIG : LABELMATES_SMALL) || budget <= 0 || (l.big && tries >= BIG_LABEL_TRIES)) break;
        if (seen.has(c.mbid)) continue;
        budget--; tries++;
        const viaLookup = await mb(`/artist/${c.mbid}?inc=release-groups+url-rels+genres`, ua);
        if (l.big && !sharesGenre(viaLookup, genres)) continue;
        const via = { mbid: c.mbid, name: c.name, role: "labelmate", label: { name: l.name, rank: l.rank, big: l.big, genre: l.genre } };
        const theirs = connectionRows(self, via, viaLookup, PER_ARTIST_CAP, onTracks);
        if (!theirs.length) continue;
        seen.add(c.mbid);
        rows.push(...theirs);
        kept++;
      }
    }

    // Replace this artist's whole connection set, then stamp the artist row.
    const del = await db.from("artist_connections").delete().eq("artist_mbid", self);
    if (del.error) throw del.error;
    if (rows.length) {
      const ins = await db.from("artist_connections").upsert(rows);
      if (ins.error) throw ins.error;
    }
    const up = await db.from("mb_artists").upsert({
      name_norm: key, mbid: self, name: hit.name, urls: urlsFrom(main), fetched_at: new Date().toISOString(),
    });
    if (up.error) throw up.error;

    const { data } = await db.rpc("artist_connections", { p_name_norm: key });
    return json(data);
  } catch (e) {
    // MusicBrainz down or throttling: the client keeps whatever it had.
    // The detail goes to the function's own logs only, never back to the
    // caller (CodeQL: information exposure through an error message).
    console.error("mb-connections failed for", key, e);
    return json({ status: "error", artist: null, items: [] }, 502);
  }
});
