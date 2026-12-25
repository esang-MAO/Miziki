/* ================= the names in a credit (docs/72_GATEFOLD_CREDITS.md, GC1) =================
   Files often credit several people in one text ("Bebe & Felipe Salvego",
   "author/Bebe & author/Brisa Flow"), and the tag readers keep it whole, so
   the same person turned up as many different ones. Every reader of a
   credit goes through here instead. The files and what was read from them
   never change.

   A text with "&" or a comma is split only when the library shows it's
   separate people:
   - every part carries the tag's own label ("author/A & author/B");
   - or one part is credited by itself somewhere, or is an artist here.
     With commas alone ("Bach, Johann Sebastian") that isn't enough: with
     two parts, both have to be known.
   It stays whole when it's an artist in the library ("TiRon & Ayomari"),
   when what follows the "&" is a backing band ("Bob Marley & The
   Wailers"), or when nothing says otherwise ("Earth, Wind & Fire"). An
   artist's name is spelled the way the Artists list spells it. */
import { S } from '../state.js';
import { nameKey } from '../util/text.js';
import { leadArtists } from './lead-artist.js';

const LISTS = ['composers', 'lyricists', 'producers', 'conductors', 'arrangers', 'engineers', 'mixers', 'remixers'];
const LABEL = /^(?:author|artist|composer|lyricist|performer|producer|writer)\//i;
const BAND = /^(?:the|his|her|their|os|as|los|las|les|la|el)\s/i;
// "Sammy Davis, Jr." is one name
const SUFFIX = /^(?:jr|sr|ii|iii|iv|esq|ph\.?d|m\.?d)\.?$/i;

const unlabel = s => s.trim().replace(LABEL, '').trim();

// The parts of a text and the "&" or "," before each.
function cut(text){
  const out = [];
  String(text || '').split(/(\s*[&,]\s*)/).forEach((bit, i, all) => {
    if(i % 2 || !bit.trim()) return;
    const sep = i ? all[i - 1] : '';
    if(out.length && sep.includes(',') && SUFFIX.test(bit.trim())) out[out.length - 1].text += sep + bit;
    else out.push({text: bit, sep: out.length ? sep : ''});
  });
  return out;
}
const allLabelled = parts => parts.every(p => LABEL.test(p.text.trim()));
const joined = parts => parts.map((p, i) => (i ? p.sep : '') + p.text).join('');

// known: {artists: Map(nameKey -> the name as the Artists list spells it),
// solo: Set(nameKey credited by itself)}.
export function namesIn(raw, known){
  const {artists, solo} = known;
  const spell = s => { const n = unlabel(s); return artists.get(nameKey(n)) || n; };
  let parts = cut(raw);
  if(parts.length < 2) return parts.map(p => spell(p.text)).filter(Boolean);
  if(allLabelled(parts)) return parts.map(p => spell(p.text)).filter(Boolean);
  const isKnown = s => { const k = nameKey(unlabel(s)); return !!k && (solo.has(k) || artists.has(k)); };
  if(artists.has(nameKey(unlabel(raw)))) return [spell(raw)];
  // a backing band stays with the name before it, unless it's known by itself
  parts = parts.reduce((out, p) => {
    if(out.length && p.sep.includes('&') && BAND.test(p.text.trim()) && !isKnown(p.text)) out[out.length - 1].text += p.sep + p.text;
    else out.push({...p});
    return out;
  }, []);
  // a run of parts that is an artist here is one name
  const names = [];
  for(let i = 0; i < parts.length;){
    let j = parts.length;
    while(j > i + 1 && !artists.has(nameKey(unlabel(joined(parts.slice(i, j)))))) j--;
    names.push({text: joined(parts.slice(i, j)), known: j > i + 1 || isKnown(parts[i].text)});
    i = j;
  }
  const knownCount = names.filter(n => n.known).length;
  const commasOnly = parts.every((p, i) => !i || !p.sep.includes('&'));
  const enough = commasOnly && names.length === 2 ? 2 : 1;
  if(names.length < 2 || knownCount < enough) return [spell(raw)];
  return names.map(n => spell(n.text)).filter(Boolean);
}

function eachCredit(tracks, fn){
  for(const t of tracks){
    const d = t && t.details;
    if(!d) continue;
    for(const k of LISTS) (d[k] || []).forEach(fn);
    (d.performers || []).forEach(p => fn(p.name));
  }
}

let memo = null;
// Reads any credited text into its names, by what the whole library shows.
// Ask for it once and use it for a whole pass: each call checks whether the
// library's credits or artists have changed since the last.
export function creditReader(){
  const tracks = S.tracks || [];
  const leads = leadArtists();   // the same array until an artist changes
  let h = 2166136261 >>> 0;
  eachCredit(tracks, s => { const str = String(s || ''); for(let k = 0; k < str.length; k++){ h ^= str.charCodeAt(k); h = Math.imul(h, 16777619) >>> 0; } h ^= 31; h = Math.imul(h, 16777619) >>> 0; });
  if(memo && memo.leads === leads && memo.hash === h) return memo.read;
  const artists = new Map(), solo = new Set();
  leads.forEach(l => { const k = nameKey(l); if(k && l !== 'Unknown Artist' && !artists.has(k)) artists.set(k, l); });
  const seen = new Map();   // each text is read once
  eachCredit(tracks, raw => {
    if(seen.has(raw)) return;
    seen.set(raw, null);
    const parts = cut(raw);
    if(parts.length === 1 || allLabelled(parts)) parts.forEach(p => { const k = nameKey(unlabel(p.text)); if(k) solo.add(k); });
  });
  const known = {artists, solo};
  const read = raw => {
    let names = seen.get(raw);
    if(!names) seen.set(raw, names = namesIn(raw, known));
    return names;
  };
  memo = {leads, hash: h, read};
  return read;
}

// tests only
export function _resetCreditNames(){ memo = null; }
