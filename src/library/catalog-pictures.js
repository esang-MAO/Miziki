/* ================= pictures from the open catalogs (docs/82_ARTIST_PORTRAITS.md) =================
   AP1: a photo of an artist, for the top of their page. AP2: covers for the
   records on the Connected shelf. Both come through Miziki's own server
   (MizikiSocial.catalogPicture(), the mb-connections edge function): the
   phone never contacts Wikimedia or the Cover Art Archive, and neither is
   told who asked.

   Kept for the session as object URLs, the oldest let go past a cap. With
   social not configured, signed out, offline or the function not deployed,
   every answer here is null and the screens look as they always have. */
import { normKey } from '../util/text.js';
import { loadDiscography, releaseTypeOf } from './discography.js';

export const FACES_KEPT = 8, COVERS_KEPT = 60, AT_ONCE = 3;

const faces = new Map();    // artist normKey -> { src, author, licence, page } | null
const covers = new Map();   // release group MBID -> object URL | null

function keep(map, key, value, cap, srcOf){
  map.set(key, value);
  while(map.size > cap){
    const [old, was] = map.entries().next().value;
    map.delete(old);
    const src = was && srcOf(was);
    if(src) URL.revokeObjectURL(src);
  }
  return value;
}

const social = () => (typeof MizikiSocial !== 'undefined' && MizikiSocial.catalogPicture
  && MizikiSocial.status && MizikiSocial.status().enabled) ? MizikiSocial : null;

// What the photo's credit links to. Only ever its own page on Commons.
export function creditPage(u){
  return typeof u === 'string' && /^https:\/\/commons\.wikimedia\.org\/[^\s"'<>]+$/.test(u) ? u : null;
}

// Two artists can share a name, and MusicBrainz is asked by name alone. So a
// photo is shown only when it lists one of the records you have under that
// artist: a wrong face is worse than none. Pure, tested.
export function isSameArtist(items, yourTitles){
  return (yourTitles || []).some(t => !!releaseTypeOf(items, t));
}

// The photo already here for this artist, or null.
export function portraitNow(artist){ return faces.get(normKey(artist)) || null; }

// Looks once per artist per session. `titles`: the records you have by them.
export async function loadPortrait(artist, titles){
  const key = normKey(artist), m = social();
  if(!key || !m || !m.artistPortrait) return null;
  if(faces.has(key)) return faces.get(key);
  try{
    const res = await m.artistPortrait(artist, key), p = res && res.ok && res.portrait;
    if(!p){ if(res && res.status === 'none') keep(faces, key, null, FACES_KEPT, f => f.src); return null; }
    const page = creditPage(p.page_url);
    if(!page || !p.licence) return null;   // no credit, no photo
    if(!p.sure && !isSameArtist(await loadDiscography(artist), titles)) return null;
    const pic = await m.catalogPicture('portrait', p.mbid);
    if(!pic || !pic.ok || !pic.blob) return null;
    if(faces.get(key)) return faces.get(key);
    return keep(faces, key, { src: URL.createObjectURL(pic.blob), author: p.author || '', licence: p.licence, page }, FACES_KEPT, f => f.src);
  }catch(_e){ return null; }
}

// "Photo: Jane Doe, CC BY-SA 4.0, Wikimedia Commons". Pure, tested.
export function creditLine(p){
  return 'Photo: ' + [p.author, p.licence, 'Wikimedia Commons'].filter(Boolean).join(', ');
}

// A few at a time: a shelf opened in full can ask for two dozen.
const waiting = [];
let busy = 0;
function next(){
  while(busy < AT_ONCE && waiting.length){
    busy++;
    waiting.shift()().finally(() => { busy--; next(); });
  }
}

export function coverNow(mbid){ return covers.get(mbid) || null; }

// `wanted()` is asked again when its turn comes, so rows you've since left
// cost nothing.
export function loadCover(mbid, wanted = () => true){
  const m = social();
  if(!m || !mbid) return Promise.resolve(null);
  if(covers.has(mbid)) return Promise.resolve(covers.get(mbid));
  return new Promise(resolve => {
    waiting.push(async () => {
      try{
        if(covers.has(mbid)) return resolve(covers.get(mbid));
        if(!wanted()) return resolve(null);
        const pic = await m.catalogPicture('cover', mbid);
        if(!pic || !pic.ok) return resolve(null);
        if(covers.has(mbid)) return resolve(covers.get(mbid));
        resolve(keep(covers, mbid, pic.blob ? URL.createObjectURL(pic.blob) : null, COVERS_KEPT, u => u));
      }catch(_e){ resolve(null); }
    });
    Promise.resolve().then(next);   // after the row asking is on the page
  });
}
