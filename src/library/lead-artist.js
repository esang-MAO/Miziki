/* ================= the lead artist (MZF-1 rule 9, docs/70_MIZIKI_FORMAT.md) =================
   Ken, Dec 23: featured artists listed in the artist or album artist tag
   made the library's artist list long ("TiRon & Ayomari, Anderson .Paak"
   beside "TiRon & Ayomari"). Every song is filed under its record's lead
   artist instead:
   - the record's album artist, exactly as it's spelled, with a "feat.",
     "ft." or "featuring" part taken off;
   - with no album artist, the name every one of the record's songs starts
     with ("TiRon & Ayomari" from "TiRon & Ayomari" and "TiRon & Ayomari,
     Anderson .Paak");
   - a compilation (album artist Various Artists) keeps each song's own
     artist, without its "feat." part.
   Nothing is split at "&", "and", "x" or a comma, so "Earth, Wind & Fire"
   and "Simon and Garfunkel" stay whole. The tags themselves never change.
   A featured artist is still credited on the song (creditedNames()), and
   their own page lists those songs' records under "Appears on". */
import { S } from '../state.js';
import { normKey, nameKey } from '../util/text.js';
import { albumKey } from './album-key.js';

const UNKNOWN = 'Unknown Artist';
// " feat. X", " ft. X", " featuring X" to the end, or the same inside ( ) or [ ]
const FEAT_IN_BRACKETS = /\s*[([]\s*(?:feat\.?|ft\.?|featuring)\s+([^)\]]*)[)\]]/gi;
const FEAT_TAIL = /\s+(?:feat\.?|ft\.?|featuring)\s+(.*)$/i;
// what can follow the lead in a song's artist tag: a comma, a semicolon,
// a slash, "&", "+", "x", "×" or "and" before another name
const AFTER_LEAD = /^\s*(?:[,;/&+×]|\bx\b|\band\b)\s*\S/i;
const VARIOUS = /^(?:various(?: artists)?|va|v\.a\.)$/i;

export function stripFeatured(name){
  const s = String(name || '').replace(FEAT_IN_BRACKETS, '').replace(FEAT_TAIL, '').trim();
  return s || String(name || '').trim();
}

// The featured names a text carries ("feat. Jeremih & Kendrick Lamar"),
// one string each part, normalised.
function featuredParts(text){
  const out = [];
  String(text || '').replace(FEAT_IN_BRACKETS, (_m, who) => { out.push(who); return ''; });
  const tail = String(text || '').replace(FEAT_IN_BRACKETS, '').match(FEAT_TAIL);
  if(tail) out.push(tail[1]);
  return out;
}
const splitNames = s => String(s || '').split(/\s*(?:[,;/&+×]|\bx\b|\band\b)\s*/i).map(normKey).filter(Boolean);

// The lead for one record's songs (their tags), in order.
export function leadsForRecord(tagsList){
  const albumArtist = tagsList.map(t => t && t.albumArtist).find(a => a && a !== UNKNOWN);
  const own = tagsList.map(t => (t && t.artist && t.artist !== UNKNOWN) ? stripFeatured(t.artist) : UNKNOWN);
  if(albumArtist && !VARIOUS.test(albumArtist.trim())) return tagsList.map(() => stripFeatured(albumArtist));
  if(albumArtist || tagsList.length < 2) return own;
  const named = own.filter(a => a !== UNKNOWN);
  if(!named.length) return own;
  const lead = named.reduce((a, b) => (b.length < a.length ? b : a));
  const shared = named.every(a => a === lead || (a.startsWith(lead) && AFTER_LEAD.test(a.slice(lead.length))));
  return shared ? own.map(a => (a === UNKNOWN ? a : lead)) : own;
}

let memo = null;
// A fingerprint of what the leads are worked out from: every song's album,
// album artist and artist. Checked on each call, since a retag changes the
// tags in place (library/edit.js) without telling anyone, and cheap next
// to drawing a list.
function fingerprint(tracks){
  let h = 2166136261 >>> 0;
  const mix = str => { for(let k = 0; k < str.length; k++){ h ^= str.charCodeAt(k); h = Math.imul(h, 16777619) >>> 0; } h ^= 31; h = Math.imul(h, 16777619) >>> 0; };
  for(const t of tracks){ const g = t.tags || {}; mix(g.album || ''); mix(g.albumArtist || ''); mix(g.artist || ''); }
  return tracks.length + ':' + h;
}

// The lead artist of every song in S.tracks, by index.
export function leadArtists(){
  const tracks = S.tracks || [];
  const sig = fingerprint(tracks);
  if(memo && memo.tracks === tracks && memo.sig === sig) return memo.leads;
  const byRecord = new Map();
  tracks.forEach((t, i) => {
    const k = t.tags.album === 'Unknown Album' ? '\u0000' + i : albumKey(t);
    if(!byRecord.has(k)) byRecord.set(k, []);
    byRecord.get(k).push(i);
  });
  const leads = new Array(tracks.length);
  byRecord.forEach(idx => {
    const got = leadsForRecord(idx.map(i => tracks[i].tags));
    idx.forEach((i, k) => { leads[i] = got[k]; });
  });
  memo = { tracks, sig, leads };
  return leads;
}
export function leadArtistOf(i){ return leadArtists()[i]; }

// [lead, indices] for every lead artist, the Artists list's own groups.
export function groupByLeadArtist(){
  const m = new Map();
  leadArtists().forEach((a, i) => {
    if(!m.has(a)) m.set(a, []);
    m.get(a).push(i);
  });
  return [...m.entries()];
}
export function leadArtistIdx(artist){
  const out = [];
  leadArtists().forEach((a, i) => { if(a === artist) out.push(i); });
  return out;
}

// Everyone a song credits besides its lead: the other names in its artist
// tag and the "feat." names in its artist tag or title, normalised.
export function creditedNames(t, lead){
  const names = new Set();
  const artist = (t && t.tags && t.tags.artist) || '';
  const own = stripFeatured(artist);
  const rest = lead && own.startsWith(lead) ? own.slice(lead.length) : (normKey(own) === normKey(lead) ? '' : own);
  splitNames(rest).forEach(n => names.add(n));
  [...featuredParts(artist), ...featuredParts(t && t.tags && t.tags.title)].forEach(part => {
    names.add(normKey(part));
    splitNames(part).forEach(n => names.add(n));
  });
  if(lead) names.delete(normKey(lead));
  return names;
}

// Rule 9's "Appears on": the songs that credit `artist` on records whose
// lead is someone else.
export function appearsOnIdx(artist){
  const key = normKey(artist);
  if(!key) return [];
  const leads = leadArtists();
  const out = [];
  (S.tracks || []).forEach((t, i) => { if(leads[i] !== artist && creditedNames(t, leads[i]).has(key)) out.push(i); });
  return out;
}

// The lead artist a name refers to, spelled as the Artists list spells
// it, or null when no record is led by that name. "Ade feat. Bisi" finds
// Ade.
export function leadArtistNamed(name){
  const keys = new Set([nameKey(name), nameKey(stripFeatured(name))].filter(Boolean));
  if(!keys.size) return null;
  for(const lead of new Set(leadArtists())) if(lead && lead !== UNKNOWN && keys.has(nameKey(lead))) return lead;
  return null;
}

