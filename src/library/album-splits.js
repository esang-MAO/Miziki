/* ================= albums that share a title =================
   Two artists' "Greatest Hits" are two records. A file doesn't say which
   record it is on, and one with no album artist tag reads as if its track
   artist were one, so different artists alone prove nothing: a compilation
   would fall apart into a record per song. What two records on one title
   can't avoid is repeating track numbers with different songs, so that is
   what splits them (planAlbumSplit(), pure).

   A split is worked out once and saved in S.albumSplits (read by
   library/album-key.js). The group whose songs have been played most keeps
   the title's own key, and with it everything saved so far; the others get
   keys of their own. Later runs only place artists the saved answer doesn't
   know yet, so a record never changes key once it has one. */
import { S, touchBackupKey } from '../state.js';
import { normKey, nameKey } from '../util/text.js';
import { meta } from '../storage/repo.js';
import { trackIdentityKey } from '../record-art/tiers.js';
import { albumKey, albumTitleKey, albumArtistKey, SHARED_BLANK } from './album-key.js';

// Two shared numbers, not one: a single mistyped track number must never
// break a record in two.
const MIN_CLASHES = 2;
const VARIOUS = 'various artists';

const slotOf = t => (t.tags.track > 0 ? (t.tags.disc || 1) + '.' + t.tags.track : null);

// How many track numbers two sets of songs both use for different songs.
// Mostly the same songs at the same numbers is one record added twice
// under two spellings of its artist, which never splits.
function clashes(a, b){
  let same = 0, different = 0;
  a.slots.forEach((titles, slot) => {
    const other = b.slots.get(slot);
    if(!other) return;
    if([...titles].some(x => other.has(x))) same++; else different++;
  });
  return different >= MIN_CLASHES && different > same;
}
function unitOf(artists, tracks){
  const slots = new Map();
  tracks.forEach(t => {
    const slot = slotOf(t);
    if(!slot) return;
    if(!slots.has(slot)) slots.set(slot, new Set());
    slots.get(slot).add(nameKey(t.tags.title));
  });
  return { artists: artists.slice(), tracks, slots };
}
const join = (a, b) => unitOf(a.artists.concat(b.artists), a.tracks.concat(b.tracks));
const totalPlays = (unit, playsOf) => unit.tracks.reduce((n, t) => n + playsOf(t), 0);
const firstAdded = unit => Math.min(...unit.tracks.map(t => t.addedAt || 0));

// The groups for one title's tracks, as {artistKey: group}, or null when
// they are one record. `saved` is an earlier answer, kept as it is.
export function planAlbumSplit(tracks, playsOf, saved){
  const byArtist = new Map();
  tracks.forEach(t => {
    const key = albumArtistKey(t);
    if(!byArtist.has(key)) byArtist.set(key, []);
    byArtist.get(key).push(t);
  });
  if(byArtist.size < 2 && !saved) return null;

  // "Queen feat. Someone" is Queen
  const units = [];
  [...byArtist.keys()].sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).forEach(key => {
    const own = unitOf([key], byArtist.get(key));
    const at = units.findIndex(u => key.startsWith(u.artists[0] + ' '));
    if(at < 0) units.push(own); else units[at] = join(units[at], own);
  });

  const groups = [];
  const add = (group, unit) => { groups.push({ key: group, unit }); };
  let loose = units;
  if(saved){
    loose = [];
    units.forEach(u => {
      const known = u.artists.find(a => Object.prototype.hasOwnProperty.call(saved, a));
      if(known === undefined){ loose.push(u); return; }
      const g = groups.find(x => x.key === saved[known]);
      if(g) g.unit = join(g.unit, u); else add(saved[known], u);
    });
  }
  // An artist with one song here says little, so those are placed together,
  // last: they are a compilation's songs far more often than records.
  const several = loose.filter(u => u.slots.size >= MIN_CLASHES)
    .sort((a, b) => totalPlays(b, playsOf) - totalPlays(a, playsOf) || firstAdded(a) - firstAdded(b));
  const single = loose.filter(u => u.slots.size < MIN_CLASHES);
  const place = (unit, lead) => {
    const g = groups.find(x => !clashes(x.unit, unit));
    if(g) g.unit = join(g.unit, unit); else add(lead, unit);
  };
  several.forEach(u => place(u, u.artists[0]));
  if(single.length) place(single.reduce(join), VARIOUS);

  if(!saved){
    if(groups.length < 2) return null;
    const keeper = groups.slice().sort((a, b) => totalPlays(b.unit, playsOf) - totalPlays(a.unit, playsOf)
      || firstAdded(a.unit) - firstAdded(b.unit))[0];
    keeper.key = '';
  }
  const out = Object.assign({}, saved);
  groups.forEach(g => g.unit.artists.forEach(a => { if(!Object.prototype.hasOwnProperty.call(out, a)) out[a] = g.key; }));
  return out;
}

// Another device's answer is only trusted as far as its shape.
export function cleanAlbumSplits(map){
  const out = {};
  Object.keys(map || {}).forEach(title => {
    const groups = map[title];
    if(!groups || typeof groups !== 'object' || Array.isArray(groups)) return;
    const kept = Object.entries(groups).filter(([, g]) => typeof g === 'string' && !g.includes('|'));
    if(kept.length) out[title] = Object.fromEntries(kept);
  });
  return out;
}

// Titles with no Latin letters or digits all used to be saved under ''.
// The one played last is the one whose name was saved with that history,
// so it goes on using ''; the rest get their own keys. A seal is the one
// thing every one of them had, so each keeps its own.
function settleBlankKey(){
  const shown = S.albumDisplay && S.albumDisplay[''];
  const title = shown ? nameKey(shown.name) : '';
  let changed = false;
  if(title && !normKey(shown.name) && !S.albumSplits[SHARED_BLANK]){
    S.albumSplits[SHARED_BLANK] = { [title]: '' };
    touchBackupKey('albumSplits', SHARED_BLANK);
    changed = true;
  }
  if(S.sealed && S.sealed.has('') && !S.albumSplits[SHARED_BLANK]){
    S.sealed.delete('');
    S.tracks.forEach(t => { if(!normKey(t.tags.album)) S.sealed.add(albumKey(t)); });
    meta.put('sealedAlbums', { init: true, ids: [...S.sealed] }).catch(() => {});
  }
  return changed;
}

// Brings S.albumSplits up to date with the library. Returns the album keys
// whose set of songs changed, for the caller to redraw their covers.
export async function refreshAlbumSplits(){
  let changed = settleBlankKey();
  const plays = (S.mergedStats && S.mergedStats.trackPlayCounts) || S.trackPlayCounts || {};
  const playsOf = t => plays[trackIdentityKey(t)] || 0;
  const byTitle = new Map();
  S.tracks.forEach(t => {
    if(t.tags.album === 'Unknown Album') return;
    const title = albumTitleKey(t);
    if(!byTitle.has(title)) byTitle.set(title, []);
    byTitle.get(title).push(t);
  });
  const touched = new Set();
  byTitle.forEach((tracks, title) => {
    const saved = Object.prototype.hasOwnProperty.call(S.albumSplits, title) ? S.albumSplits[title] : null;
    const next = planAlbumSplit(tracks, playsOf, saved);
    if(!next || (saved && Object.keys(next).length === Object.keys(saved).length)) return;
    const before = new Map(tracks.map(t => [t, albumKey(t)]));
    S.albumSplits[title] = next;
    touchBackupKey('albumSplits', title);
    changed = true;
    tracks.forEach(t => {
      const now = albumKey(t);
      if(now === before.get(t)) return;
      touched.add(before.get(t)); touched.add(now);
      // the same songs, unplayed, are still sealed under their new key
      if(S.sealed && S.sealed.has(before.get(t))) S.sealed.add(now);
    });
  });
  if(changed) await meta.put('albumSplits', S.albumSplits);
  return [...touched];
}

// Correcting a split record's album artist keeps it the same record: the
// new spelling joins the old one's group, unless it already has one.
export function carryAlbumSplit(title, oldArtist, newArtist){
  if(oldArtist === newArtist || !Object.prototype.hasOwnProperty.call(S.albumSplits, title)) return;
  const groups = S.albumSplits[title];
  if(!Object.prototype.hasOwnProperty.call(groups, oldArtist) || Object.prototype.hasOwnProperty.call(groups, newArtist)) return;
  groups[newArtist] = groups[oldArtist];
  touchBackupKey('albumSplits', title);
  meta.put('albumSplits', S.albumSplits).catch(() => {});
}
