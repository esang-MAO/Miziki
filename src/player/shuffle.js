/* ================= the order Shuffle plays in (docs/81_FIVE_BOOKS.md, FB1) =================
   Pure chance puts songs from one record next to each other more often
   than people expect, and it reads as a fault. spreadShuffle() is still
   random, but each pick leaves out the record and the artist that just
   played, so neighbours come from different records whenever the list
   allows it. Every Shuffle of songs goes through shuffledSongs(); a crate
   bin's Shuffle moves whole records (crate/model.js's
   shuffledRecordsIdx()) and doesn't. */
import { S } from '../state.js';
import { nameKey } from '../util/text.js';
import { albumKey } from '../library/album-key.js';
import { stripFeatured } from '../library/lead-artist.js';

// Fisher-Yates, a new array.
export function plainShuffle(list, rand = Math.random){
  const out = list.slice();
  for(let i = out.length - 1; i > 0; i--){
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const NONE = Symbol('none');
// How many random tries before looking through every song that's left.
const TRIES = 12;

// The songs left of each record (or artist), and the one that has to go
// next because it holds more than half of what's left. `most` only ever
// falls, so the full look happens near the end of a list, not per song.
function counter(items, keyOf){
  const n = new Map();
  items.forEach(x => { const k = keyOf(x); n.set(k, (n.get(k) || 0) + 1); });
  let most = Math.max(0, ...n.values());
  return {
    most: () => most,
    take: x => { const k = keyOf(x); n.set(k, n.get(k) - 1); },
    due: left => {
      if(most * 2 <= left) return NONE;
      let top = NONE; most = 0;
      n.forEach((c, k) => { if(c > most){ most = c; top = k; } });
      return most * 2 > left ? top : NONE;
    }
  };
}

// `items` in a new order. `after` is the song that plays just before the
// first of them, when there is one; if it's among the items it isn't put
// first. recordOf/artistOf answer a key for an item. A list that is mostly
// one record has nothing to spread and gets a plain shuffle; one that is
// mostly one artist (an artist page) spreads that artist's records only.
export function spreadShuffle(items, { recordOf, artistOf, after = null, rand = Math.random } = {}){
  const half = Math.ceil(items.length / 2);
  const records = counter(items, recordOf);
  if(items.length < 3 || records.most() > half){
    const out = plainShuffle(items, rand);
    if(out.length > 1 && out[0] === after) out.push(out.shift());
    return out;
  }
  const artists = artistOf ? counter(items, artistOf) : null;
  const byArtist = !!artists && artists.most() <= half;

  const left = items.slice(), out = [];
  let last = after;
  const otherRecord = x => last === null || recordOf(x) !== recordOf(last);
  const otherArtist = x => last === null || artistOf(x) !== artistOf(last);
  // the index of a random song that passes, or -1
  const pick = ok => {
    for(let t = 0; t < TRIES; t++){
      const i = Math.floor(rand() * left.length);
      if(ok(left[i])) return i;
    }
    const fits = [];
    left.forEach((x, i) => { if(ok(x)) fits.push(i); });
    return fits.length ? fits[Math.floor(rand() * fits.length)] : -1;
  };

  while(left.length){
    const dueArtist = byArtist ? artists.due(left.length) : NONE;
    const dueRecord = records.due(left.length);
    // strictest first; the last one always finds a song
    const rules = [];
    if(dueArtist !== NONE) rules.push(x => artistOf(x) === dueArtist && otherArtist(x) && otherRecord(x));
    if(dueRecord !== NONE) rules.push(x => recordOf(x) === dueRecord && otherRecord(x));
    if(byArtist) rules.push(x => otherArtist(x) && otherRecord(x));
    rules.push(otherRecord, x => x !== last, () => true);
    let i = -1;
    for(const ok of rules){ i = pick(ok); if(i >= 0) break; }
    const x = left[i];
    left[i] = left[left.length - 1]; left.pop();
    records.take(x);
    if(artists) artists.take(x);
    out.push(x);
    last = x;
  }
  return out;
}

// Song indices (into S.tracks) in the order Shuffle plays them. `after` is
// the index of the song that plays just before, when there is one.
export function shuffledSongs(idxs, after = null, rand = Math.random){
  const keys = new Map();
  const at = i => {
    const t = S.tracks[i], tags = t && t.tags;
    if(!keys.has(i)) keys.set(i, tags ? { record: albumKey(t), artist: nameKey(stripFeatured(tags.artist || '')) } : { record: i, artist: i });
    return keys.get(i);
  };
  return spreadShuffle(idxs, {
    recordOf: i => at(i).record, artistOf: i => at(i).artist,
    after, rand
  });
}
