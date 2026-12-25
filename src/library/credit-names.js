/* ================= the names in a credit (docs/72_GATEFOLD_CREDITS.md, GC1, GC4, GC5) =================
   Files often credit several people in one text ("Bebe & Felipe Salvego",
   "Daniel Tannenbaum, Jason Pounds", "author/Bebe & author/Brisa Flow"), and
   the tag readers keep it whole, so the same person turned up as many
   different ones. Every reader of a credit goes through here instead. The
   files and what was read from them never change.

   A text with "&" or a comma is split where a part carries its own job
   ("producer/A & mixer/B", credit-roles.js). Otherwise it's separate people
   when:
   - every part is a full name (two words or more);
   - there are three parts or more and one is a full name, or there's no "&"
     at all;
   - there are two and the first is a full name ("Duval Timothy & Sounwave");
   - or a part is credited by itself somewhere, or is an artist here.
   "Last, First" is one person, so "Bach, Johann Sebastian" stays whole, and
   reads as "Johann Sebastian Bach" when that name is known here.

   It also stays whole when it's an artist in the library ("TiRon &
   Ayomari"), when what follows the "&" is a backing band ("Bob Marley & The
   Wailers"), or when it's single words with nothing to go on ("Earth, Wind &
   Fire"). An artist's name is spelled the way the Artists list spells it.

   GC6: one person written several ways reads as their full name everywhere
   (one-spelling.js); fullName(), keyOf() and artistFor() say so for a name
   that didn't come from a credit. */
import { S } from '../state.js';
import { nameKey } from '../util/text.js';
import { leadArtists, stripFeatured } from './lead-artist.js';
import { albumKey } from './album-key.js';
import { labelled, rolesNamed } from './credit-roles.js';
import { fullerNames, bestSpelling } from './one-spelling.js';

const LISTS = [['composers', 'Composer'], ['lyricists', 'Lyricist'], ['producers', 'Producer'], ['conductors', 'Conductor'],
  ['arrangers', 'Arranger'], ['engineers', 'Engineer'], ['mixers', 'Mixer'], ['remixers', 'Remixer']];
const BAND = /^(?:the|his|her|their|os|as|los|las|les|la|el)\s|\b(?:band|friends|company|co|sons|crew|gang)\.?$/i;
// "Sammy Davis, Jr." is one name
const SUFFIX = /^(?:jr|sr|ii|iii|iv|esq|ph\.?d|m\.?d)\.?$/i;
// "van Beethoven, Ludwig"
const PARTICLE = /^(?:van|von|de|da|do|di|del|della|du|le|la|ter|ten)\s/i;

// The parts of a text and the "&" or "," before each.
function cut(text){
  const out = [];
  String(text || '').split(/(\s*[&,]\s*)/).forEach((bit, i, all) => {
    if(i % 2 || !bit.trim()) return;
    const sep = i ? all[i - 1] : '', last = out[out.length - 1];
    if(last && sep.includes(',') && (SUFFIX.test(bit.trim())
      || (/^tyler$/i.test(last.text.trim()) && /^the creator$/i.test(bit.trim())))) last.text += sep + bit;
    else out.push({text: bit, sep: last ? sep : ''});
  });
  return out;
}
const joined = parts => parts.map((p, i) => (i ? p.sep : '') + p.text).join('').trim();
const isFull = s => /\S\s+\S/.test(s.trim());

// A text's stretches, each with the job its label names (null for none): a
// new one starts at every label.
function stretches(raw){
  const out = [];
  cut(raw).forEach(p => {
    const l = labelled(p.text);
    if(l || !out.length) out.push({roles: l ? l.roles : null, parts: [{text: l ? l.name : p.text, sep: ''}]});
    else out[out.length - 1].parts.push(p);
  });
  return out;
}

// Whether the parts of one stretch are different people.
function separate(units, isKnown){
  const n = units.length;
  if(n < 2) return false;
  const full = units.map(u => isFull(u.text)), known = units.map(u => u.act || isKnown(u.text));
  const amp = units.some(u => u.sep.includes('&'));
  if(n > 2) return full.some(Boolean) || known.some(Boolean) || !amp;
  if(amp) return full[0] || known.some(Boolean);
  // two names and a comma: could be "Last, First"
  if(isKnown(units[1].text + ' ' + units[0].text)) return false;
  if(known[0] && known[1]) return true;
  if(PARTICLE.test(units[0].text.trim())) return false;
  return full[0] || (full[1] && known[1]);
}

// known: {artists: Map(nameKey -> the name as the Artists list spells it),
// solo: Set(nameKey credited by itself)}. Answers [{name, roles}], roles null
// where the text names none.
export function peopleIn(raw, known){
  const {artists, solo} = known;
  const spell = s => artists.get(nameKey(s)) || s.trim();
  const isKnown = s => { const k = nameKey(s); return !!k && (solo.has(k) || artists.has(k)); };
  // "Pounds, Jason" when Jason Pounds is credited too
  const turned = s => { const m = /^([^,&]+),\s*([^,&]+)$/.exec(s), t = m && m[2].trim() + ' ' + m[1].trim(); return t && isKnown(t) ? t : s; };
  const whole = nameKey(raw);
  if(artists.has(whole)) return [{name: artists.get(whole), roles: null}];
  const out = [];
  stretches(raw).forEach(({roles, parts}) => {
    const all = joined(parts);
    // a backing band stays with the name before it, unless it's known by itself
    const held = artists.has(nameKey(all)) ? [{text: all, sep: ''}] : parts.reduce((list, p) => {
      if(list.length && p.sep.includes('&') && BAND.test(p.text.trim()) && !isKnown(p.text)) list[list.length - 1].text += p.sep + p.text;
      else list.push({...p});
      return list;
    }, []);
    // a run of parts that is an artist here is one name
    const units = [];
    for(let i = 0; i < held.length;){
      let j = held.length;
      while(j > i + 1 && !artists.has(nameKey(joined(held.slice(i, j))))) j--;
      units.push({text: joined(held.slice(i, j)), sep: held[i].sep, act: j > i + 1});
      i = j;
    }
    (separate(units, isKnown) ? units.map(u => u.text) : [all]).forEach(t => { const name = spell(turned(t)); if(name) out.push({name, roles}); });
  });
  return out;
}

function eachCredit(t, fn){
  const d = t && t.details;
  if(!d) return;
  for(const [k, role] of LISTS) (d[k] || []).forEach(raw => fn(raw, role));
  (d.performers || []).forEach(p => fn(p.name, p.role || ''));
}

// Everyone in the library by nameKey, with where they're credited, for
// one-spelling.js to tell who is written two ways.
function everyone(tracks, records, leads, artists, people){
  const names = new Map(), spelled = new Map();
  const add = (name, i, role) => {
    const key = nameKey(name);
    if(!key) return;
    if(!names.has(key)){ names.set(key, {name, artist: artists.has(key), records: new Set(), songs: new Set(), jobs: new Set()}); spelled.set(key, new Map()); }
    const n = names.get(key), s = spelled.get(key);
    n.records.add(records[i]); n.songs.add(i);
    if(role) n.jobs.add(i + '|' + role);
    s.set(name, (s.get(name) || 0) + 1);
  };
  tracks.forEach((t, i) => {
    if(leads[i] && leads[i] !== 'Unknown Artist') add(leads[i], i);
    eachPersonCredited(t && t.details, {people}, (name, role) => add(name, i, role));
  });
  const fuller = fullerNames(names), full = new Map();
  names.forEach((n, key) => {
    const k = fuller.get(key) || key;
    full.set(key, artists.get(k) || bestSpelling(spelled.get(k)));
  });
  const artistOf = new Map();   // the full name's key -> the artist here it is
  artists.forEach((name, key) => artistOf.set(fuller.get(key) || key, name));
  return {full, artistOf};
}

let memo = null;
// Reads any credited text into its names, by what the whole library shows.
// Ask for it once and use it for a whole pass: each call checks whether the
// library's credits, records or artists have changed since the last.
// - read(raw): its people's full names; read.people(raw): [{name, roles,
//   said}], said being the name as credited
// - read.fullName(name), read.keyOf(name) and read.artistFor(name) (the
//   artist here a name belongs to, or null) take one person's name, and
//   read.artistNamed(name) is the artist here spelled just that way
export function creditReader(){
  const tracks = S.tracks || [];
  const leads = leadArtists();   // the same array until an artist changes
  let h = 2166136261 >>> 0;
  const mix = s => { const str = String(s || ''); for(let k = 0; k < str.length; k++){ h ^= str.charCodeAt(k); h = Math.imul(h, 16777619) >>> 0; } h ^= 31; h = Math.imul(h, 16777619) >>> 0; };
  const records = tracks.map((t, i) => t && t.tags && t.tags.album && t.tags.album !== 'Unknown Album' ? albumKey(t) : '\u0000' + i);
  tracks.forEach((t, i) => { mix(records[i]); eachCredit(t, (raw, role) => { mix(raw); mix(role); }); });
  if(memo && memo.leads === leads && memo.hash === h) return memo.read;
  const artists = new Map(), solo = new Set();
  leads.forEach(l => { const k = nameKey(l); if(k && l !== 'Unknown Artist' && !artists.has(k)) artists.set(k, l); });
  const texts = new Set();
  tracks.forEach(t => eachCredit(t, raw => texts.add(raw)));
  texts.forEach(raw => stretches(raw).forEach(({parts}) => { const k = parts.length === 1 && nameKey(parts[0].text); if(k) solo.add(k); }));
  const known = {artists, solo};
  // someone in a plain list of full names is known by themselves too
  const found = [];
  texts.forEach(raw => { const people = peopleIn(raw, known); if(people.length > 1) found.push(...people); });
  found.forEach(p => solo.add(nameKey(p.name)));
  const cached = fn => { const seen = new Map(); return raw => { let got = seen.get(raw); if(!got) seen.set(raw, got = fn(raw)); return got; }; };
  const asCredited = cached(raw => peopleIn(raw, known));   // each text is read once
  const {full, artistOf} = everyone(tracks, records, leads, artists, asCredited);
  const fullName = name => full.get(nameKey(name)) || name;
  const people = cached(raw => asCredited(raw).map(p => ({name: fullName(p.name), roles: p.roles, said: p.name})));
  const read = raw => people(raw).map(p => p.name);
  read.people = people;
  read.fullName = fullName;
  read.keyOf = name => nameKey(fullName(name));
  read.artistNamed = name => artists.get(nameKey(name)) || artists.get(nameKey(stripFeatured(name))) || null;
  read.artistFor = name => artistOf.get(nameKey(fullName(name))) || null;
  memo = {leads, hash: h, read};
  return read;
}

// Everyone a song's file credits, as fn(name, role), once for each role. A
// name's own label says what they did over the PERFORMER tag it sits in; the
// tags that already name a job (COMPOSER, PRODUCER) keep it.
export function eachPersonCredited(details, read, fn){
  if(!details) return;
  LISTS.forEach(([k, role]) => (details[k] || []).forEach(raw => read.people(raw).forEach(({name}) => fn(name, role))));
  (details.performers || []).forEach(p => {
    const said = rolesNamed(p.role);
    read.people(p.name).forEach(({name, roles}) => {
      (roles || (said.length ? said : ['Performer'])).forEach(role => fn(name, role));
    });
  });
}

// tests only
export function _resetCreditNames(){ memo = null; }
