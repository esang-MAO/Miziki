/* ================= a song's family (TH7, docs/71_THREADS.md) =================
   What a song samples or covers, and what later sampled or covered it,
   from MusicBrainz through the shared cache (migration 037, read through
   MizikiSocial.recordingFamily()). Phones never call MusicBrainz
   themselves: what the server sends it is the song's artist and title.
   With the cache empty, social not configured or MusicBrainz switched off,
   nothing is known and the credits page shows no Family tab. Kept for the
   session only. */
import { S } from '../state.js';
import { el } from '../util/dom.js';
import { normKey } from '../util/text.js';
import { stripFeatured } from './lead-artist.js';

const known = new Map();     // songKey -> items
const asking = new Map();    // songKey -> promise

export function songKey(artist, title){
  const a = normKey(artist), t = normKey(title);
  return a && t ? a + '|' + t : '';
}
// The artist a track is looked up by: its own artist tag, or its album
// artist when it has none.
export function familyArtist(t){
  const tags = (t && t.tags) || {};
  return tags.artist || tags.albumArtist || '';
}
export function familyFor(t){
  return known.get(songKey(familyArtist(t), t && t.tags && t.tags.title)) || null;
}
export function rememberFamily(artist, title, items){
  const k = songKey(artist, title);
  if(k && Array.isArray(items)) known.set(k, items);
}

// Asks the shared cache once per song per session. Resolves to the items
// (an empty list when MusicBrainz lists none, or the song isn't found), or
// null when nothing could be asked.
export function loadFamily(t){
  const artist = familyArtist(t), title = t && t.tags && t.tags.title;
  const key = songKey(artist, title);
  if(!key) return Promise.resolve(null);
  if(known.has(key)) return Promise.resolve(known.get(key));
  if(asking.has(key)) return asking.get(key);
  if(typeof MizikiSocial === 'undefined' || !MizikiSocial.recordingFamily || !MizikiSocial.status || !MizikiSocial.status().enabled) return Promise.resolve(null);
  const p = (async () => {
    try{
      const res = await MizikiSocial.recordingFamily(artist, title, key);
      if(res && res.ok && (res.status === 'fresh' || res.status === 'stale' || res.status === 'nomatch')){
        const items = res.status === 'nomatch' ? [] : (Array.isArray(res.items) ? res.items : []);
        known.set(key, items);
        return items;
      }
    }catch(_e){ /* offline or not deployed: no Family tab */ }
    return null;
  })();
  asking.set(key, p);
  p.finally(() => asking.delete(key));
  return p;
}

// The index of a track of yours that is this relative: the same title, by
// the same artist (its own artist tag, album artist, or the lead artist
// with any "feat." part left off, on either side). -1 when none.
export function crateIndexFor(item, tracks = S.tracks){
  const title = normKey(item && item.title);
  const who = new Set([normKey(item && item.artist), normKey(stripFeatured(item && item.artist))].filter(Boolean));
  if(!title || !who.size) return -1;
  return (tracks || []).findIndex(t => {
    const tags = (t && t.tags) || {};
    if(normKey(tags.title) !== title) return false;
    return [tags.artist, tags.albumArtist, stripFeatured(tags.artist)].some(n => who.has(normKey(n)));
  });
}

// Earlier relatives (what the song samples or covers) above it, later ones
// (what sampled or covered it) below, each with the words on the arrow
// that joins it to the song.
const EARLIER = { samples: 'sampled in', cover_of: 'covered by' };
const LATER = { sampled_by: 'sampled in', covered_by: 'covered by' };
export function familyLine(items){
  const list = Array.isArray(items) ? items.filter(it => it && it.title && (EARLIER[it.rel] || LATER[it.rel])) : [];
  const byYear = (a, b) => (a.year || '9999').localeCompare(b.year || '9999') || String(a.title).localeCompare(String(b.title));
  return {
    earlier: list.filter(it => EARLIER[it.rel]).sort(byYear).map(it => ({ ...it, arrow: EARLIER[it.rel] })),
    later: list.filter(it => LATER[it.rel]).sort(byYear).map(it => ({ ...it, arrow: LATER[it.rel] })),
  };
}

function node(cls, title, sub){
  const n = el('div', 'family-node' + (cls ? ' ' + cls : ''));
  n.appendChild(el('span', 'family-dot'));
  const text = el('span', 'family-text');
  text.appendChild(el('b', null, title));
  if(sub) text.appendChild(el('em', null, sub));
  n.appendChild(text);
  return n;
}
const subOf = it => [it.artist, it.year].filter(Boolean).join(' \u00b7 ');

// The Family tab's body for track `t`, or null when it has no relatives.
// deps.play(trackIdx) plays a relative that's in your crate; deps.find(item)
// looks one up elsewhere.
export function familyPane(t, items, deps){
  const { earlier, later } = familyLine(items);
  if(!earlier.length && !later.length) return null;
  const section = el('div', 'credit-section family-line');
  const relative = it => {
    const n = node(null, it.title, subOf(it));
    const idx = crateIndexFor(it);
    if(idx >= 0){
      const b = el('button', 'family-act family-own', 'In your crate \u00b7 Play');
      b.type = 'button';
      b.setAttribute('aria-label', 'Play ' + it.title + ' from your crate');
      b.addEventListener('click', () => deps.play(idx));
      n.appendChild(b);
    } else {
      const b = el('button', 'family-act', 'Find it \u2197');
      b.type = 'button';
      b.setAttribute('aria-label', 'Look for ' + it.title + ' elsewhere (opens a web search)');
      b.addEventListener('click', () => deps.find(it));
      n.appendChild(b);
    }
    return n;
  };
  earlier.forEach(it => { section.appendChild(relative(it)); section.appendChild(el('span', 'family-arrow', it.arrow)); });
  const tags = t.tags || {};
  section.appendChild(node('family-me', tags.title, [tags.artist || tags.albumArtist, t.details && t.details.year].filter(Boolean).join(' \u00b7 ')));
  later.forEach(it => { section.appendChild(el('span', 'family-arrow', it.arrow)); section.appendChild(relative(it)); });
  return section;
}

// A web search for a relative that isn't in your crate, the same way a
// friend's record's "Listen elsewhere" does: only its artist and title, and
// only when you tap.
export function findElsewhere(it){
  const q = encodeURIComponent([it.artist, it.title].filter(Boolean).join(' '));
  window.open('https://www.google.com/search?q=' + q, '_blank', 'noopener');
}
