/* ================= ceremony timing (docs/CEREMONY.md §2-§4) =================
   The numbers and small decisions behind the run-out groove, the side flip
   and the overlapped record change, kept pure (no DOM, no S) so they can
   be unit-tested without a browser. The orchestration that uses them lives
   in shell/runout.js and shell/start-sequence.js.

   splitSides(), discGroupsFor() and sideLengthsFor() press an album with
   the Miziki record format's side rules (src/format/plan.js's
   pressTrackSides(), docs/70_MIZIKI_FORMAT.md rules 3 to 5): the fewest
   LPs that keep every side under 22:00, interludes kept with their song,
   songs that run into each other kept together, a tagged disc split on
   its own. albumFormatFor() reads the same side lengths, independent of
   whether Album sides itself is on -- the format is always computed, so
   turning Sides off just means there are no flips. A playlist's test
   pressing still splits by time alone (splitSingleDiscGroups()). */
import { bestSideCut, bestSideCuts, albumRecordFormat, DOUBLE_LP_SIDE_CAP_SEC } from '../record-art/format.js';
import { pressTrackSides, planRecord, editionBaseTitle, storeSaysLp } from '../format/plan.js';
import { discographyFor, releaseTypeOf } from '../library/discography.js';
import { nameKey, normKey } from '../util/text.js';

// CC5 (docs/34_CARE_AND_CONTROL.md) + box-set follow-up (Ken, 2026-11-09):
// a single real disc's own track list, split into its normal 2
// time-balanced sides, or, when that 2-way split would put either side
// over DOUBLE_LP_SIDE_CAP_SEC, escalated two sides at a time -- 4 sides
// ("a single-disc album whose two-side split puts either side over 22
// min becomes a double LP," CC5's own, unchanged first tier), then 6,
// then 8 -- stopping as soon as a tier gets every side under the cap, or
// at 8 sides regardless (Ken: "cap the number of discs to 4," and 8
// sides is 4 discs of 2 sides each). Each tier needs at least that many
// tracks to actually produce that many groups (can't split further than
// one track per side); short of the tracks (or the tracks) needed for
// the next tier, the best tier reached so far stands -- "with no side
// over 22 min where avoidable," and a handful of very long tracks isn't
// avoidable this way. Returns an array of 1, 2, 4, 6 or 8 index groups,
// never empty for a non-empty discIdx.
export function splitSingleDiscGroups(discIdx, durOf){
  if(discIdx.length < 2) return [discIdx];
  const durations = discIdx.map(durOf);
  const sideSum = g => g.reduce((s, i) => s + durOf(i), 0);
  const maxSide = groups => Math.max(...groups.map(sideSum));
  const cut = bestSideCut(durations);
  const twoWay = [discIdx.slice(0, cut), discIdx.slice(cut)];
  if(discIdx.length < 4 || maxSide(twoWay) <= DOUBLE_LP_SIDE_CAP_SEC) return twoWay;
  let best = null;
  for(const sides of [4, 6, 8]){
    if(discIdx.length < sides) break;
    const cuts = bestSideCuts(durations, sides);
    const groups = [];
    let prev = 0;
    for(const c of cuts){ groups.push(discIdx.slice(prev, c)); prev = c; }
    groups.push(discIdx.slice(prev));
    best = groups;
    if(maxSide(groups) <= DOUBLE_LP_SIDE_CAP_SEC) break;
  }
  return best || twoWay;
}

// §4, change records. Milliseconds from the moment the next record is asked
// for. The outgoing sleeve's own exit and the incoming sleeve's arrival
// overlap by 300 ms (1200 to 1500).
// RC1 (docs/57_RECORD_CHANGE.md): the old record lifts and slides behind
// its sleeve's edge (no fade), the sleeve leaves with it inside, and the
// new sleeve parks beside the platter. Once the new record is decoded it
// slides out of that sleeve over the platter (slideOutMs), the sleeve
// leaves to the right (sleeveLeaveMs) as the record drops onto the
// spindle (dropMs), and the platter comes up to speed (spinUpMs) before
// the music starts.
export const CHANGE_TIMELINE = {
  spinDown: [0, 450],
  lift: [150, 450],
  slideIn: [450, 1050],
  sleeveExit: [1050, 1500],
  arriveStart: 1200,
  arriveMs: 600,
  slideOutMs: 700,
  sleeveLeaveMs: 500,
  dropMs: 260,
  spinUpMs: 600
};

// RC1: the platter's share of full speed `p` (0..1) into a spin-up --
// smoothstep, so it eases off the stop and into full speed
export function spinUpShare(p){
  const x = Math.max(0, Math.min(1, p));
  return x * x * (3 - 2 * x);
}

// §2, end of queue: the run-out groove before the put-away.
// One thump per revolution at 33⅓ rpm is 60 / 33.333 = 1.8 s.
export const GROOVE = { ms: 2500, fadeInMs: 150, thumpEverySec: 1.8, spinDownMs: 400 };

// §3, side flip: a shorter groove, then about 700 ms of lift and turn.
export const FLIP = { grooveMs: 2000, liftMs: 350, turnMs: 350 };

// Thump times (seconds) inside a groove of durSec: one per revolution,
// starting half a revolution in so the first one isn't masked by the fade-in.
export function grooveThumpTimes(durSec, period = GROOVE.thumpEverySec){
  if(!(durSec > 0) || !(period > 0)) return [];
  const out = [];
  for(let t = period / 2; t < durSec; t += period) out.push(Math.round(t * 1000) / 1000);
  return out;
}

// The format engine's view of S.tracks entries: title, length, tagged
// disc and the edge silence the heal pass measured (unknown until then).
// MZF-1 rule 7: on a record a new edition joined, the album title its
// own songs carry -- the one without edition words, else the most common.
function recordTitleOf(trackIdx, tracks){
  const counts = new Map(), raw = new Map();
  trackIdx.forEach(i => {
    const album = (tracks[i] && tracks[i].tags && tracks[i].tags.album) || '';
    const k = nameKey(album);
    counts.set(k, (counts.get(k) || 0) + 1);
    if(!raw.has(k)) raw.set(k, album);
  });
  if(counts.size < 2) return null;
  const plain = [...raw].find(([, album]) => editionBaseTitle(album) === normKey(album));
  if(plain) return plain[0];
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

function formatInput(trackIdx, tracks){
  const recordTitle = recordTitleOf(trackIdx, tracks);
  return trackIdx.map(i => {
    const t = tracks[i] || {}, d = t.details || {};
    return {
      edition: recordTitle !== null && nameKey((t.tags && t.tags.album) || '') !== recordTitle,
      title: (t.tags && t.tags.title) || '',
      duration: t.duration || 0,
      disc: (t.tags && t.tags.disc) || 0,
      headSilenceSec: typeof d.headSilenceSec === 'number' ? d.headSilenceSec : null,
      tailSilenceSec: typeof d.tailSilenceSec === 'number' ? d.tailSilenceSec : null,
    };
  });
}

// MZF-1 rules 1 and 2 (docs/70_MIZIKI_FORMAT.md): an album's tracks split
// into the main LP, the extras record (bonus material) and the versions
// record (other versions of its songs), each in play order.
const NO_COMPANIONS = list => ({ main: list, extras: [], versions: [] });
export function albumRecordParts(trackIdx, tracks){
  const list = trackIdx || [];
  if(list.length < 2) return NO_COMPANIONS(list);
  const plan = planRecord(formatInput(list, tracks));
  if(!plan.extras && !plan.versions) return NO_COMPANIONS(list);
  const pos = rec => new Set(rec ? rec.sides.flatMap(s => s.idx) : []);
  const ex = pos(plan.extras), ve = pos(plan.versions);
  return {
    main: list.filter((_i, k) => !ex.has(k) && !ve.has(k)),
    extras: list.filter((_i, k) => ex.has(k)),
    versions: list.filter((_i, k) => ve.has(k)),
  };
}

// The record a track on an album is on: its extras or versions record when
// it's on one, the main LP otherwise. What a tap on a track queues.
export function recordOfTrack(trackIdx, i, tracks){
  const parts = albumRecordParts(trackIdx, tracks);
  return parts.extras.includes(i) ? parts.extras : parts.versions.includes(i) ? parts.versions : parts.main;
}

// The album's companion records, extras first then versions, each with its
// own sides and size, pressed as they are (rule 3, its size from the 45
// table): [{kind: 'extras'|'versions', idx, sides: [{label, idx, sec}],
// format}], empty when the album has none. idx values index `tracks`.
export const COMPANION_KINDS = ['extras', 'versions'];
export function companionRecordsFor(trackIdx, tracks){
  const parts = albumRecordParts(trackIdx, tracks);
  return COMPANION_KINDS.filter(kind => parts[kind].length).map(kind => {
    const idx = parts[kind];
    const sides = pressTrackSides(formatInput(idx, tracks)).map((s, k) => ({
      label: 'SIDE ' + String.fromCharCode(65 + k), idx: s.idx.map(j => idx[j]), sec: s.sec,
    }));
    return { kind, idx, sides, format: companionFormatOf(sides) };
  });
}
function companionFormatOf(sides){
  return sides.length > 2 ? albumRecordFormat([0], '33') : albumRecordFormat(sides.map(s => s.sec), 'auto');
}

// The sides of a companion record's tracks pressed exactly as given, with
// nothing sent on to another record: what the player plays while an extras
// or versions record is on the platter.
export function companionSides(recordIdx, tracks, enabled){
  if(!enabled || !recordIdx || recordIdx.length < 2) return null;
  return pressTrackSides(formatInput(recordIdx, tracks)).map((s, k) => ({
    label: 'SIDE ' + String.fromCharCode(65 + k), idx: s.idx.map(j => recordIdx[j]),
  }));
}
export function companionFormatFor(recordIdx, tracks){
  return companionFormatOf(pressTrackSides(formatInput(recordIdx, tracks)));
}

// MZF-1 rules 3 to 5 for one album's main LP: its sides as {disc, idx,
// sec}, idx being indices into `tracks` (S.tracks) in play order. The
// extras and versions records' tracks are left out (albumRecordParts()).
function albumSidesOf(trackIdx, tracks){
  const main = albumRecordParts(trackIdx, tracks).main;
  return pressTrackSides(formatInput(main, tracks))
    .map(s => ({ disc: s.disc, idx: s.idx.map(k => main[k]), sec: s.sec }));
}

// The album's sides, as the gatefold, player and crate show them. Null
// when sides are turned off or there's only one track to show.
// trackIdx: the album's track indices in play order; tracks: S.tracks.
export function splitSides(trackIdx, tracks, enabled){
  if(!enabled || !trackIdx || trackIdx.length < 2) return null;
  return albumSidesOf(trackIdx, tracks).map((s, k) => ({label: 'SIDE ' + String.fromCharCode(65 + k), idx: s.idx}));
}

// GS2 (docs/30_GROOVES_AND_SHELF.md): "the played-through log" needs to
// know, after the Nth track of an album's expected play order completes,
// whether that N lands exactly on one of splitSides()'s own side
// boundaries -- sides partition trackIdx contiguously in order, so this
// is just a running total over each group's own length. Returns the
// letter ('A', 'B', ...) of the side that just finished, or null when N
// falls strictly inside a side (nothing finished yet) or past every
// side (N larger than the album itself). `sides` is splitSides()'s own
// return value (null is a valid input -- always returns null for it, the
// caller's own cue to fall back to "one-sided release" instead).
export function sideBoundaryAt(sides, n){
  if(!sides) return null;
  let cum = 0;
  for(const s of sides){
    cum += s.idx.length;
    if(cum === n) return s.label.slice(-1);
    if(cum > n) return null;
  }
  return null;
}

// GF4 (docs/29_GATEFOLD.md point 1/2): the discs a record spans, each
// with its own full set of track indices (every side of that disc
// together), for the gatefold's sleeve pockets and its "Disc N" eyebrows.
// A tagged disc keeps its own number; a record pressed to more than one LP
// from one disc's songs (MZF-1 rule 3) is one disc per pair of sides,
// numbered 1, 2, 3 in order. A plain A/B record is one disc.
export function discGroupsFor(trackIdx, tracks){
  if(!trackIdx || !trackIdx.length) return [];
  const sides = albumSidesOf(trackIdx, tracks);
  const runs = [];
  for(const side of sides){
    const last = runs[runs.length - 1];
    if(last && last.disc === side.disc) last.sides.push(side); else runs.push({ disc: side.disc, sides: [side] });
  }
  // No tagged disc ran past two sides: one pocket per tagged disc, under
  // its own number, or one for the whole record.
  if(runs.every(r => r.sides.length <= 2)){
    if(runs.length === 1){
      const first = tracks[trackIdx[0]];
      return [{ disc: (first && first.tags && first.tags.disc) || 0, idx: sides.flatMap(s => s.idx) }];
    }
    return runs.map(r => ({ disc: r.disc, idx: r.sides.flatMap(s => s.idx) }));
  }
  // Otherwise one LP per pair of sides, numbered in order.
  const out = [];
  for(const r of runs){
    for(let i = 0; i < r.sides.length; i += 2){
      out.push({ disc: out.length + 1, idx: [...r.sides[i].idx, ...(r.sides[i + 1] ? r.sides[i + 1].idx : [])] });
    }
  }
  return out;
}

// The record's own side lengths (seconds), independent of S.albumSides --
// the same sides splitSides() presses. The one input albumFormatFor()
// needs to find "the longest side" from.
export function sideLengthsFor(trackIdx, tracks){
  if(!trackIdx || !trackIdx.length) return [0];
  return albumSidesOf(trackIdx, tracks).map(s => s.sec);
}

// The record's own format (size/speed) -- §5's table applied to the
// longest of sideLengthsFor()'s own side lengths, or the personal
// Auto/33⅓/45 override when one's set for this album.
// FL1 (docs/69_SHORTER_45_LIMITS.md): a record whose tags number two or
// more discs is a set of LPs, however short its sides, so it's a 12″ LP at
// 33⅓ unless the listener has chosen 45 for it themselves.
// MZF-1 rule 8 (docs/70_MIZIKI_FORMAT.md), the store rule: on Auto, a main
// record of 7 songs or more, or 30 minutes or more, is a 12″ LP at 33⅓
// too, unless MusicBrainz lists the album as an EP; listed as an album,
// it's an LP whatever its length.
export function albumFormatFor(trackIdx, tracks, override){
  if(override !== '45' && taggedDiscCount(trackIdx, tracks) >= 2) return albumRecordFormat([0], '33');
  const sides = sideLengthsFor(trackIdx, tracks);
  if((!override || override === 'auto') && trackIdx && trackIdx.length){
    const main = albumRecordParts(trackIdx, tracks).main;
    if(storeSaysLp(main.length, sides.reduce((a, b) => a + b, 0), albumReleaseType(trackIdx, tracks))) return albumRecordFormat([0], '33');
  }
  return albumRecordFormat(sides, override);
}
// What MusicBrainz lists this album as, when the artist's discography has
// been looked up this session (library/discography.js), else null.
export function albumReleaseType(trackIdx, tracks){
  const t = trackIdx && tracks[trackIdx[0]];
  if(!t || !t.tags || !t.tags.album) return null;
  return releaseTypeOf(discographyFor(t.tags.albumArtist || t.tags.artist), t.tags.album);
}
function taggedDiscCount(trackIdx, tracks){
  if(!trackIdx) return 0;
  return new Set(trackIdx.map(i => tracks[i] && tracks[i].tags && tracks[i].tags.disc).filter(d => d > 0)).size;
}

// A flip happens only when the record moves from the last track of one side
// straight onto the first track of the next side. Returns the two side
// letters ({from:'A', to:'B'}) or null for any other move.
export function sideTurn(splits, curIdx, nextIdx){
  if(!splits) return null;
  for(let k = 0; k + 1 < splits.length; k++){
    const a = splits[k].idx, b = splits[k + 1].idx;
    if(a[a.length - 1] === curIdx && b[0] === nextIdx){
      return {from: String.fromCharCode(65 + k), to: String.fromCharCode(66 + k)};
    }
  }
  return null;
}

// GS5 (docs/30_GROOVES_AND_SHELF.md): true when curIdx is the very last
// track of the album's own last side (splitSides()'s final group) -- the
// record itself is done, not just one side of it. Unlike sideTurn(),
// this doesn't care what (if anything) the queue holds next: with
// auto-flip off, the last side ending is its own stopping point.
export function isLastSideEnd(splits, curIdx){
  if(!splits || !splits.length) return false;
  const last = splits[splits.length - 1].idx;
  return last[last.length - 1] === curIdx;
}
