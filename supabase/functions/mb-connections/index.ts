// =====================================================================
// mb-connections: fills the connected-crate cache (docs/20_CONNECTED.md)
//
// POST { name: "A Tribe Called Quest" }  (signed-in users only)
// POST { discography: "Ade Okonkwo" }  (MZF-1, docs/70_MIZIKI_FORMAT.md)
//   → the artist_discography() row (migration 036): the artist's own
//     albums, singles and EPs with their first release dates, for the
//     record format's standard editions and singles in release order. One
//     search (skipped when mb_artists already knows the artist) and one
//     release-group browse, two at most.
// POST { legal: ["Kendrick Duckworth", ...] }  (LC1, docs/64_CREDIT_LINKS.md)
//   → the legal_names() rows (migration 035) for up to LEGAL_BATCH credited
//     names: which artist, if any, MusicBrainz lists each as the legal name
//     of. One alias search per name not already cached.
// POST { family: { artist, title } }  (TH7, docs/71_THREADS.md)
//   → the recording_family() row (migration 037): what the song samples or
//     covers, and what later sampled or covered it. One recording search,
//     the recording's own page and, when it performs a work, that work's
//     page: three calls at most.
//
// POST { portrait: "Ines Okafor-Vale" }  (AP1, docs/82_ARTIST_PORTRAITS.md)
//   → the artist_portrait() row (migration 039): where a free photo of the
//     artist is, and its credit. One search (skipped when mb_artists
//     already knows the artist), the artist's own page, then Wikidata and
//     Wikimedia Commons, one call each.
// GET ?portrait=<artist mbid>, GET ?cover=<release group mbid>  (AP1, AP2)
//   → that picture's bytes, passed straight through and never kept here: a
//     photo the cache names, or the Cover Art Archive's cover of a record
//     on the Connected shelf. Nothing else can be asked for.
//
// One lookup makes up to about 25 MusicBrainz calls, a little over a
// second apart (search, the artist, their bands, their recordings, the
// albums they guest on, their labels, then each related artist), so the
// first open of an artist takes around half a minute. After that the
// cache answers for 30 days.
//
// When MusicBrainz is busy (503), a call waits and tries again, up to 3
// times. If the search or the artist's own page still can't be read, the
// lookup fails and the app keeps what it had. Any later step that can't be
// read is skipped: the rest is saved and the artist is looked up again
// the next day.
//   → { status, artist, items }  — the same shape artist_connections()
//     (migration 023) returns, so the client treats both alike.
//
// The only place Miziki talks to MusicBrainz. Phones never do: they read
// the shared cache through artist_connections(), and call this only when
// that comes back 'missing' or 'stale'. What MusicBrainz receives: the
// artist name being looked up, and this function's User-Agent. Nothing
// about the user who asked. The same goes for Wikimedia and the Cover Art
// Archive, which are asked for one picture each.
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
  stageNameFrom, legalNameQuery, LEGAL_BATCH, discographyFrom,
  songKey, pickRecording, recordingQuery, familyFrom, performedWork,
  BUSY_RETRIES, busyWaitMs, FRESH_DAYS, fetchedAtFor,
  isMbid, portraitSources, wikidataImage, commonsPortrait, isWikimediaPicture,
  PORTRAIT_WIDTH, coverUrl, isArchiveHost, PICTURE_MAX_BYTES,
} from "../_shared/mb-connections.js";

const MB = "https://musicbrainz.org/ws/2";
const FRESH_MS = FRESH_DAYS * 24 * 60 * 60 * 1000;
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
// Past this long, the optional steps (bandmates, featured artists, albums,
// labelmates) are skipped and what's been found so far is saved, well
// inside the platform's own time limit for a request.
const TIME_BUDGET_MS = 90000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;
// One MusicBrainz call, one per GAP_MS at most. A busy answer (503) is
// retried up to BUSY_RETRIES times, waiting as MusicBrainz asks, but never
// past `deadline`.
async function mb(path: string, ua: string, deadline: number) {
  for (let attempt = 0; ; attempt++) {
    const wait = lastCall + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const res = await fetch(MB + path + (path.includes("?") ? "&" : "?") + "fmt=json", {
      headers: { "User-Agent": ua, Accept: "application/json" },
    });
    if (res.status === 503) {
      await res.body?.cancel();
      const pause = busyWaitMs(res.headers.get("Retry-After"), attempt);
      if (attempt < BUSY_RETRIES && Date.now() + pause < deadline) {
        await sleep(pause);
        continue;
      }
      throw new Error("musicbrainz busy");
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error("musicbrainz " + res.status);
    }
    return await res.json();
  }
}

// Wikidata's and Commons' own APIs: one plain read.
async function wiki(url: string, ua: string) {
  const res = await fetch(url, { headers: { "User-Agent": ua, Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) { await res.body?.cancel(); throw new Error("wikimedia " + res.status); }
  return await res.json();
}

// A picture passed straight through. It goes out as plain bytes because the
// app's Supabase client hands those back as a Blob (an image/* answer it
// would read as text), and the phone may keep it for `days`.
const noPicture = (status = 404) =>
  new Response(null, { status, headers: { ...CORS, "Cache-Control": status === 404 ? "private, max-age=86400" : "no-store" } });
async function passPicture(url: string, ua: string, hostOk: (u: string) => boolean, days: number) {
  const res = await fetch(url, { headers: { "User-Agent": ua, Accept: "image/*" }, signal: AbortSignal.timeout(20000) });
  const type = (res.headers.get("Content-Type") || "").split(";")[0].trim();
  const size = Number(res.headers.get("Content-Length") || 0);
  if (!res.ok || !hostOk(res.url) || !/^image\/(jpeg|png|webp)$/.test(type) || size > PICTURE_MAX_BYTES) {
    await res.body?.cancel();
    return noPicture(res.ok || res.status === 404 ? 404 : 502);
  }
  return new Response(res.body, { headers: {
    ...CORS, "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff",
    "Cache-Control": `private, max-age=${days * 86400}`,
  } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "GET or POST only" }, 405);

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

  // AP1/AP2: a picture. Only one the cache already names, so this can't be
  // used to fetch anything else.
  if (req.method === "GET") {
    const ask = new URL(req.url).searchParams;
    const face = ask.get("portrait"), cover = ask.get("cover");
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    try {
      if (isMbid(face)) {
        const { data: row } = await db.from("mb_portraits").select("picture_url").eq("artist_mbid", face).not("picture_url", "is", null).limit(1).maybeSingle();
        if (!row || !isWikimediaPicture(row.picture_url)) return noPicture();
        return await passPicture(row.picture_url, ua, isWikimediaPicture, 30);
      }
      if (isMbid(cover)) {
        const { data: row } = await db.from("artist_connections").select("release_group_mbid").eq("release_group_mbid", cover).limit(1).maybeSingle();
        if (!row) return noPicture();
        return await passPicture(coverUrl(cover)!, ua, isArchiveHost, 30);
      }
    } catch (e) {
      console.warn("mb-connections picture skipped", face || cover, String(e));
      return noPicture(502);
    }
    return json({ error: "portrait or cover required" }, 400);
  }

  let body: Record<string, unknown> = {};
  try { body = (await req.json()) || {}; } catch (_e) { /* bad body */ }
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });

  // LC1: credited names to their artists' stage names.
  if (Array.isArray(body.legal)) {
    const names = new Map<string, string>();
    for (const raw of body.legal) {
      const n = String(raw || "").slice(0, 200);
      const k = normName(n);
      if (k && !names.has(k) && names.size < LEGAL_BATCH) names.set(k, n);
    }
    if (!names.size) return json({ error: "names required" }, 400);
    const keys = [...names.keys()];
    const { data: have } = await db.from("mb_legal_names").select("name_norm, fetched_at").in("name_norm", keys);
    const fresh = new Set((have || []).filter((r) => Date.now() - Date.parse(r.fetched_at) < FRESH_MS).map((r) => r.name_norm));
    const deadline = Date.now() + TIME_BUDGET_MS;
    for (const [k, n] of names) {
      if (fresh.has(k) || Date.now() >= deadline) continue;
      try {
        const hit = stageNameFrom(await mb(`/artist?query=${encodeURIComponent(legalNameQuery(n))}&limit=10`, ua, deadline), n);
        const up = await db.from("mb_legal_names").upsert({
          name_norm: k, artist_mbid: hit ? hit.mbid : null, artist_name: hit ? hit.name : null, fetched_at: new Date().toISOString(),
        });
        if (up.error) throw up.error;
      } catch (e) {
        // Left uncached, so it's asked again next time.
        console.warn("mb-connections legal name skipped", k, String(e));
      }
    }
    const { data } = await db.rpc("legal_names", { p_names: keys });
    return json({ status: "ok", items: data || [] });
  }

  // TH7: a song's family -- samples and covers, both ways.
  if (body.family && typeof body.family === "object") {
    const fam = body.family as Record<string, unknown>;
    const fartist = String(fam.artist || "").slice(0, 200);
    const ftitle = String(fam.title || "").slice(0, 200);
    const fkey = songKey(fartist, ftitle);
    if (!fkey) return json({ error: "artist and title required" }, 400);
    const { data: had } = await db.from("mb_recording_family").select("fetched_at").eq("song_key", fkey).maybeSingle();
    if (had && Date.now() - Date.parse(had.fetched_at) < FRESH_MS) {
      const { data } = await db.rpc("recording_family", { p_song_key: fkey });
      return json(data);
    }
    const deadline = Date.now() + TIME_BUDGET_MS;
    try {
      const hit = pickRecording(await mb(`/recording?query=${encodeURIComponent(recordingQuery(fartist, ftitle))}&limit=10`, ua, deadline), fartist, ftitle);
      let items: unknown[] = [];
      if (hit) {
        const rec = await mb(`/recording/${hit.mbid}?inc=recording-rels+work-rels+artist-credits`, ua, deadline);
        const workId = performedWork(rec);
        let work = null;
        if (workId) {
          try { work = await mb(`/work/${workId}?inc=recording-rels+artist-credits`, ua, deadline); }
          catch (e) { console.warn("mb-connections family work skipped", fkey, String(e)); }
        }
        items = familyFrom(rec, work);
      }
      const up = await db.from("mb_recording_family").upsert({ song_key: fkey, recording_mbid: hit ? hit.mbid : null, items, fetched_at: new Date().toISOString() });
      if (up.error) throw up.error;
      const { data } = await db.rpc("recording_family", { p_song_key: fkey });
      return json(data);
    } catch (e) {
      console.error("mb-connections family failed for", fkey, e);
      return json({ status: "error", items: [] }, 502);
    }
  }

  // AP1: where a free photo of an artist is, and who to credit.
  if (typeof body.portrait === "string") {
    const pname = body.portrait.slice(0, 200);
    const pkey = normName(pname);
    if (!pkey) return json({ error: "name required" }, 400);
    const { data: had } = await db.from("mb_portraits").select("fetched_at").eq("name_norm", pkey).maybeSingle();
    if (had && Date.now() - Date.parse(had.fetched_at) < FRESH_MS) {
      const { data } = await db.rpc("artist_portrait", { p_name_norm: pkey });
      return json(data);
    }
    const deadline = Date.now() + TIME_BUDGET_MS;
    try {
      const { data: known } = await db.from("mb_artists").select("mbid").eq("name_norm", pkey).maybeSingle();
      let mbid = known && known.mbid;
      if (!mbid) {
        const hit = pickArtist(await mb(`/artist?query=${encodeURIComponent('artist:"' + pname.replace(/"/g, "") + '"')}&limit=5`, ua, deadline), pname);
        mbid = hit ? hit.mbid : null;
      }
      let photo = null;
      if (mbid) {
        const from = portraitSources(await mb(`/artist/${mbid}?inc=url-rels`, ua, deadline));
        let file = from.file;
        if (!file && from.wikidata) {
          file = wikidataImage(await wiki(`https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${from.wikidata}&property=P18&format=json`, ua));
        }
        if (file) {
          photo = commonsPortrait(await wiki("https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|mime|size|extmetadata" +
            `&iiurlwidth=${PORTRAIT_WIDTH}&format=json&formatversion=2&titles=${encodeURIComponent("File:" + file)}`, ua));
        }
      }
      const up = await db.from("mb_portraits").upsert({
        name_norm: pkey, artist_mbid: mbid, picture_url: null, page_url: null, author: null, licence: null, ...(photo || {}), fetched_at: new Date().toISOString(),
      });
      if (up.error) throw up.error;
      const { data } = await db.rpc("artist_portrait", { p_name_norm: pkey });
      return json(data);
    } catch (e) {
      console.error("mb-connections portrait failed for", pkey, e);
      return json({ status: "error", portrait: null }, 502);
    }
  }

  // MZF-1: an artist's albums, singles and EPs with their release dates.
  if (typeof body.discography === "string") {
    const dname = body.discography.slice(0, 200);
    const dkey = normName(dname);
    if (!dkey) return json({ error: "name required" }, 400);
    const { data: had } = await db.from("mb_discography").select("fetched_at").eq("name_norm", dkey).maybeSingle();
    if (had && Date.now() - Date.parse(had.fetched_at) < FRESH_MS) {
      const { data } = await db.rpc("artist_discography", { p_name_norm: dkey });
      return json(data);
    }
    const deadline = Date.now() + TIME_BUDGET_MS;
    try {
      const { data: known } = await db.from("mb_artists").select("mbid").eq("name_norm", dkey).maybeSingle();
      let mbid = known && known.mbid;
      if (!mbid) {
        const hit = pickArtist(await mb(`/artist?query=${encodeURIComponent('artist:"' + dname.replace(/"/g, "") + '"')}&limit=5`, ua, deadline), dname);
        mbid = hit ? hit.mbid : null;
      }
      const items = mbid ? discographyFrom(await mb(`/release-group?artist=${mbid}&type=album|single|ep&limit=100`, ua, deadline)) : [];
      const up = await db.from("mb_discography").upsert({ name_norm: dkey, artist_mbid: mbid, items, fetched_at: new Date().toISOString() });
      if (up.error) throw up.error;
      const { data } = await db.rpc("artist_discography", { p_name_norm: dkey });
      return json(data);
    } catch (e) {
      console.error("mb-connections discography failed for", dkey, e);
      return json({ status: "error", items: [] }, 502);
    }
  }

  const name = String(body.name || "").slice(0, 200);
  const key = normName(name);
  if (!key) return json({ error: "name required" }, 400);

  // Someone else may have filled it a moment ago.
  const { data: cached } = await db.from("mb_artists").select("fetched_at").eq("name_norm", key).maybeSingle();
  if (cached && Date.now() - Date.parse(cached.fetched_at) < FRESH_MS) {
    const { data } = await db.rpc("artist_connections", { p_name_norm: key });
    return json(data);
  }

  // The search and the artist's own page are needed for anything at all;
  // every later step is optional, and a step MusicBrainz won't answer (or
  // one past the time budget) is skipped, the rest is saved, and the
  // artist is marked to be looked up again the next day.
  const deadline = Date.now() + TIME_BUDGET_MS;
  let partial = false;
  const need = (path: string) => mb(path, ua, deadline);
  const opt = async (path: string) => {
    if (Date.now() >= deadline) { partial = true; return null; }
    try { return await mb(path, ua, deadline); } catch (e) {
      partial = true;
      console.warn("mb-connections skipped a step for", key, String(e));
      return null;
    }
  };

  try {
    const search = await need(`/artist?query=${encodeURIComponent('artist:"' + name.replace(/"/g, "") + '"')}&limit=5`, ua);
    const hit = pickArtist(search, name);
    if (!hit) {
      await db.from("mb_artists").upsert({ name_norm: key, mbid: null, name: null, urls: [], fetched_at: new Date().toISOString() });
      return json({ status: "nomatch", artist: null, items: [] });
    }

    const self = hit.mbid;
    const main = await need(`/artist/${self}?inc=artist-rels+url-rels+genres`);
    const close = relatedFrom(main, RELATED_CAP);
    const genres = genresOf(main, 3);

    // Bandmates: the other members of the bands this artist was in.
    const bandmates = [];
    for (const band of close.filter((r) => r.role === "band").slice(0, BAND_CAP)) {
      bandmates.push(...bandmatesFrom(await opt(`/artist/${band.mbid}?inc=artist-rels`), self));
    }
    // Who's credited alongside them on their tracks: ranks the bandmates
    // and finds the featured artists.
    const recordings = await opt(`/recording?artist=${self}&inc=artist-credits&limit=100`);
    const related = pickRelated(close, bandmates, coCreditsFrom(recordings, self), { max: SHOWN_CAP, closeCap: CLOSE_CAP });
    // Other artists' albums this artist is on, and on how many tracks.
    const guestOn = await opt(`/release?track_artist=${self}&type=album|ep&status=official&inc=recordings+artist-credits+release-groups&limit=100`);
    const onTracks = onTracksByReleaseGroup(guestOn, self);

    const rows = [];
    const seen = new Set([self, ...related.map((r) => r.mbid)]);
    for (const via of related) {
      const viaLookup = await opt(`/artist/${via.mbid}?inc=release-groups+url-rels`);
      rows.push(...connectionRows(self, via, viaLookup, PER_ARTIST_CAP, onTracks));
    }

    // Labelmates: the label on most of their albums (and a joint-deal
    // partner), smaller label first. On a big label, only artists who
    // share one of this artist's genres.
    const own = await opt(`/release?artist=${self}&type=album&status=official&inc=labels+release-groups&limit=100`);
    const labels = [];
    for (const l of mainLabelsFrom(own, 2)) {
      const info = labelArtistsFrom(await opt(`/release?label=${l.mbid}&type=album&status=official&inc=artist-credits&limit=100`), seen);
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
        const viaLookup = await opt(`/artist/${c.mbid}?inc=release-groups+url-rels+genres`);
        if (!viaLookup) continue;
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
    // A partial lookup doesn't replace a fuller set saved earlier; it only
    // marks the artist to be tried again tomorrow.
    let replace = true;
    if (partial) {
      const { count } = await db.from("artist_connections").select("artist_mbid", { count: "exact", head: true }).eq("artist_mbid", self);
      replace = rows.length >= (count || 0);
    }
    if (replace) {
      const del = await db.from("artist_connections").delete().eq("artist_mbid", self);
      if (del.error) throw del.error;
      if (rows.length) {
        const ins = await db.from("artist_connections").upsert(rows);
        if (ins.error) throw ins.error;
      }
    }
    const up = await db.from("mb_artists").upsert({
      name_norm: key, mbid: self, name: hit.name, urls: urlsFrom(main), fetched_at: fetchedAtFor(partial, Date.now()),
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
