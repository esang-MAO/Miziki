/* ================= TP1 (docs/44_TEST_PRESSINGS.md): the record behind the song
   A playlist started from its own page plays as one test pressing: one
   record, split into sides by time in the order it was started (decision
   3), instead of a new record for every song's album. S.testPressing is
   runtime only, never saved (decision 10): {name, idx}, idx being the
   track indices in pressed order. setQueue() sets it from its own fourth
   argument, so any other start clears it (decision 9).

   recordTracks()/recordSides()/sameRecord() are the album-or-test-pressing
   answers the player asks (TP2); a song that isn't on the playing test
   pressing (a Play next song, say) is on its own album's record as
   before. Pure apart from reading S. */
import { S } from '../state.js';
import { albumTracks } from '../library/model.js';
import { albumKey } from '../record-art/tiers.js';
import { splitSides, splitSingleDiscGroups, albumRecordParts, companionSides } from '../shell/ceremony-timing.js';

// Decision 15: fewer than two present songs plays as today (no record of
// its own), so there's nothing to press.
export const MIN_TEST_PRESSING_TRACKS = 2;

// The value the playlist page hands setQueue(): the playlist's name and
// the order it's being started in (decision 11: Shuffle presses the
// shuffled order), or null when the playlist is too short to press.
export function testPressingFor(pl, order){
  if(!pl || !Array.isArray(order) || order.length < MIN_TEST_PRESSING_TRACKS) return null;
  return { name: String(pl.name || ''), idx: order.slice() };
}

// True when the song at track index i is on the test pressing playing now.
export function isTestPressing(i){
  const tp = S.testPressing;
  return !!(tp && tp.idx.includes(i));
}

// The record the song at index i is on: the test pressing's own order when
// it's on one, otherwise its album's tracks (albumTracks()), or null for a
// song with no album.
// MZF-1 rules 1 and 2 (docs/70_MIZIKI_FORMAT.md): an album's extras and
// versions are records of their own, so a song on one is on that record,
// not the main LP.
export function recordTracks(t, i){
  if(isTestPressing(i)) return S.testPressing.idx;
  if(!(t && t.tags && t.tags.album)) return null;
  const parts = albumRecordParts(albumTracks(albumKey(t)), S.tracks);
  const kind = companionKindIn(parts, i);
  return kind ? parts[kind] : parts.main;
}

// 'extras' or 'versions' when the song at index i is on that record of its
// album, null when it's on the main LP (or a test pressing).
export function companionOf(t, i){
  if(isTestPressing(i) || !(t && t.tags && t.tags.album)) return null;
  return companionKindIn(albumRecordParts(albumTracks(albumKey(t)), S.tracks), i);
}
function companionKindIn(parts, i){
  return parts.extras.includes(i) ? 'extras' : parts.versions.includes(i) ? 'versions' : null;
}

// splitSides()'s answer for whichever record that is. A test pressing
// splits by time over its pressed order with the same time-balanced split
// a single-disc album gets, ignoring the songs' own disc-number tags,
// which belong to other records (decision 3). null, as with splitSides(),
// when Sides is off or there's nothing to split (decision 8).
export function recordSides(t, i, enabled){
  if(isTestPressing(i)) return pressingSides(S.testPressing.idx, enabled);
  if(companionOf(t, i)) return companionSides(recordTracks(t, i), S.tracks, enabled);
  return splitSides(recordTracks(t, i), S.tracks, enabled);
}

// TP3: the sides a playlist would press to, in the order given -- what
// recordSides() answers while it plays, and what the playlist page's white
// jacket writes on its back before it's ever played. null with Sides off or
// fewer than two songs, as recordSides() is.
export function pressingSides(idx, enabled){
  if(!enabled || !Array.isArray(idx) || idx.length < 2) return null;
  const durOf = k => (S.tracks[k] && S.tracks[k].duration) || 0;
  return splitSingleDiscGroups(idx, durOf).map((g, k) => ({label: 'SIDE ' + String.fromCharCode(65 + k), idx: g}));
}

// isAlbumBoundary()'s question for either kind of record: are the songs
// at i and j on the same one? A missing next song is never the same
// record.
export function sameRecord(a, i, b, j){
  if(!a || !b) return false;
  const ai = isTestPressing(i), bj = isTestPressing(j);
  if(ai || bj) return ai && bj;
  return albumKey(a) === albumKey(b) && companionOf(a, i) === companionOf(b, j);
}

// TP2: the name the record goes by wherever a seed or an identity is keyed
// off the release -- the lead-in and run-out noise, the dead-wax etching,
// the shell's "still the same record" check (decision 14). An album keeps
// albumKey(); a test pressing is keyed by its playlist's name, so every
// song on it shares one.
export function recordKey(t, i){
  if(isTestPressing(i)) return 'test:' + S.testPressing.name;
  if(!t) return '';
  const kind = companionOf(t, i);
  return kind ? albumKey(t) + ':' + kind : albumKey(t);
}

// TP3/TP4: the words the white jacket uses. "one side", "2 sides".
export function sidesWord(n){ return n === 1 ? 'one side' : n + ' sides'; }

// The total length in seconds of the songs at these track indices.
export function pressingLength(idx){ return idx.reduce((sum, i) => sum + ((S.tracks[i] && S.tracks[i].duration) || 0), 0); }

// The words on the jacket's front: the playlist's name and how many sides
// it plays to, as the playlist page shows it (TP3) and the player's sleeve
// shows it while it plays (TP4).
export function jacketFront(name, idx){
  const sides = pressingSides(idx, S.albumSides);
  return { title: String(name || ''), sub: sidesWord(sides ? sides.length : 1) + ' · 33⅓' };
}

// TP4: the jacket the record on the platter came out of and goes back
// into, when it's a test pressing -- t being the song at S.index, which
// every sleeve caller passes. null for a song on its own album's record.
export function playingJacket(t){
  if(!t || S.tracks[S.index] !== t || !isTestPressing(S.index)) return null;
  return jacketFront(S.testPressing.name, S.testPressing.idx);
}

const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

// TP4: the end-of-side card's line about the side to come, from its songs
// in pressed order: "Seven more songs, 25 minutes, starting with Copper
// Light by Ana Silvo."
export function nextSideLine(idx){
  const n = idx.length;
  const count = (COUNT_WORDS[n] || String(n)) + (n === 1 ? ' more song' : ' more songs');
  const mins = Math.max(1, Math.round(pressingLength(idx) / 60));
  const t = S.tracks[idx[0]] || {};
  const tags = t.tags || {};
  const title = tags.title || t.name || '';
  const by = tags.artist ? ' by ' + tags.artist : '';
  return count + ', ' + mins + (mins === 1 ? ' minute' : ' minutes') + ', starting with ' + title + by + '.';
}

