/* ================= lyrics: looking a song up on LRCLIB (docs/43_LYRICS.md, LY4) =================
   lookUpLyrics(track) asks LRCLIB (lrclib.net, a free, community-run
   library of lyrics) for one song's words, and saves what comes back to
   the `lyrics` store with source:'lrclib' (decision 9: device-only, never
   in the backup). LY5 (docs/43_LYRICS.md): it runs when the Lyrics screen
   opens on a song with no lyrics, or with only untimed lyrics inside the
   file (then `timedOnly`, so only a timed version is kept), one song at a
   time and only while Lyrics is open; "Try again" re-asks after an error.

   What leaves the device is one GET to https://lrclib.net/api/get with
   four query parameters -- artist_name, track_name, album_name (when the
   song has one) and duration in whole seconds -- plus a Lrclib-Client
   header naming the app, which is how LRCLIB's docs ask a browser client
   to identify itself (a page can't set User-Agent). No cookies, no
   referrer, nothing about who is asking. LRCLIB's docs say the API is
   CORS-enabled (Access-Control-Allow-Origin: *), so no proxy.

   It resolves to {status} and never throws:
     'found'        saved; the Lyrics screen re-reads it
     'missing'      the song has no title or artist to look up by; nothing sent
     'notfound'     LRCLIB has no match (404)
     'instrumental' LRCLIB marks the song as having no words
     'offline'      the device is offline; nothing sent
     'error'        no answer within 8 seconds, a refusal, or a reply we can't read
     'untimed'      with timedOnly: LRCLIB has only untimed words; nothing saved
   Only 'found' saves anything. */
import { lyrics } from '../storage/repo.js';
import { parseLrc, hasWords } from './lrc.js';

export const LRCLIB_GET = 'https://lrclib.net/api/get';
export const LRCLIB_CLIENT = 'Miziki (https://miziki.app)';
const TIMEOUT_MS = 8000;

function clean(v){ return typeof v === 'string' ? v.trim() : ''; }

// The request URL for a track, or null when it can't be looked up.
export function lrclibUrl(t){
  const tags = (t && t.tags) || {};
  const title = clean(tags.title), artist = clean(tags.artist);
  if(!title || !artist) return null;
  const q = new URLSearchParams({ artist_name: artist, track_name: title });
  const album = clean(tags.album);
  if(album) q.set('album_name', album);
  const secs = Math.round(Number(t.duration));
  if(secs >= 1 && secs <= 3600) q.set('duration', String(secs));
  return LRCLIB_GET + '?' + q.toString();
}

function offline(){ return typeof navigator !== 'undefined' && navigator.onLine === false; }

async function ask(url, fetchImpl){
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
  try{
    return await fetchImpl(url, {
      method: 'GET',
      headers: { 'Lrclib-Client': LRCLIB_CLIENT },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: ctl ? ctl.signal : undefined,
    });
  }finally{ if(timer) clearTimeout(timer); }
}

// The words worth keeping from a 200 reply: synced beats plain.
export function pickLyrics(body){
  if(!body || typeof body !== 'object') return null;
  for(const text of [body.syncedLyrics, body.plainLyrics]){
    if(typeof text !== 'string') continue;
    const parsed = parseLrc(text);
    if(hasWords(parsed)) return { text, timed: !!parsed.timed };
  }
  return null;
}

export async function lookUpLyrics(t, fetchImpl = globalThis.fetch, { timedOnly = false } = {}){
  const url = lrclibUrl(t);
  if(!url) return { status: 'missing' };
  if(offline()) return { status: 'offline' };
  let res, body;
  try{
    res = await ask(url, fetchImpl);
    if(res.status === 404) return { status: 'notfound' };
    if(!res.ok) return { status: 'error' };
    body = await res.json();
  }catch(_e){
    return { status: offline() ? 'offline' : 'error' };
  }
  if(body && body.instrumental === true) return { status: 'instrumental' };
  const found = pickLyrics(body);
  if(!found) return { status: 'notfound' };
  if(timedOnly && !found.timed) return { status: 'untimed' };
  try{
    await lyrics.put({ id: t.id, text: found.text, timed: found.timed, source: 'lrclib' });
  }catch(_e){ return { status: 'error' }; }
  return { status: 'found', timed: found.timed };
}
