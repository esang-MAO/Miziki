/* ================= the Miziki record format, MZF-1 =================
   docs/70_MIZIKI_FORMAT.md. One pure function, planRecord(), turns an
   album's tracks into the record Miziki would press: the main LP's sides,
   an extras record and a versions record. The same tracks always give the
   same plan. No DOM, no S: every input is passed in, so the test set in
   tests/fixtures/format-corpus.json can pin each rule down.

   Not wired into the app yet (PR 1 of the plan): the gatefold, player and
   crate still read shell/ceremony-timing.js. Later PRs move them over one
   at a time. The helpers at the bottom (edition and single titles) are for
   the New editions and Singles pocket rules, which match across albums
   and so live with the library, not here. */
import { albumRecordFormat, DOUBLE_LP_SIDE_CAP_SEC } from '../record-art/format.js';
import { normKey } from '../util/text.js';

export const FORMAT_VERSION = 'MZF-1';

// Rules 1 and 2 only apply once the main LP keeps at least this many tracks.
export const MIN_MAIN_TRACKS = 4;
// Rule 4: a track this short (seconds), or with one of these titles, is an
// interlude and stays with the song after it; an outro stays with the song
// before it.
export const INTERLUDE_MAX_SEC = 90;

// Rule 8, the store rule (Ken, Dec 23: "some albums are LPs being
// categorized as EPs"): the way labels and stores tell an EP from an
// album. A main record of STORE_LP_MIN_TRACKS songs or more, or
// STORE_LP_MIN_SEC or more in all, is an LP, a 12″ at 33⅓, however short
// its sides. When MusicBrainz lists the album (`releaseType`), its answer
// decides instead: 'album' is an LP, 'ep' goes by the 45 table alone.
export const STORE_LP_MIN_TRACKS = 7;
export const STORE_LP_MIN_SEC = 30 * 60;
export function storeSaysLp(trackCount, totalSec, releaseType){
  if(releaseType === 'album') return true;
  if(releaseType === 'ep') return false;
  return (trackCount || 0) >= STORE_LP_MIN_TRACKS || (totalSec || 0) >= STORE_LP_MIN_SEC;
}
const INTERLUDE_TITLE = /^(intro|interlude|skit|prelude)\b|[\s(:-](interlude|skit)\b/i;
const OUTRO_TITLE = /^outro\b|[\s(:-]outro\b/i;
// Rule 5: both ends under this much silence (seconds) means the two songs
// run into each other.
export const RUN_ON_MAX_SILENCE_SEC = 0.25;
// Rule 1: titles that mark a track as bonus material.
const BONUS_TITLE = /\b(bonus|demo|voice ?memo|commentary|interview|outtake|rehearsal|alternate take|alt\.? take|live|instrumental|a ?cappella|session)\b/i;
// Rule 2: words that make a title another version of a song.
const VERSION_WORD = /\b(remix|mix|edit|version|extended|acoustic|instrumental|a ?cappella|demo|live|dub|reprise|remaster(ed)?|stripped|piano|orchestral|radio)\b/i;

// The title with any (…) or […] part, and any " - …" tail that names a
// version, taken off, so "Lagos Rain (Club Mix)" and "Lagos Rain - Radio
// Edit" both come back as "lagos rain".
export function baseSongTitle(title){
  let s = String(title || '');
  s = s.replace(/\s*[([][^)\]]*[)\]]/g, '');
  s = s.replace(/\s+[-–—]\s+(.*)$/, (m, tail) => VERSION_WORD.test(tail) ? '' : m);
  return normKey(s);
}

function isInterlude(t){
  return (t.duration || 0) < INTERLUDE_MAX_SEC || INTERLUDE_TITLE.test(t.title || '');
}
function isOutro(t){ return OUTRO_TITLE.test(t.title || ''); }
function isBonus(t){ return BONUS_TITLE.test(t.title || ''); }
function runsInto(a, b){
  return a.tailSilenceSec != null && b.headSilenceSec != null
    && a.tailSilenceSec < RUN_ON_MAX_SILENCE_SEC && b.headSilenceSec < RUN_ON_MAX_SILENCE_SEC;
}

// Rules 1 and 2: the trailing run of tracks that are bonus material or
// another version of an earlier song leaves the main LP. Of those, a
// version of a main-LP song goes to the versions record, the rest to the
// extras.
function splitProgramme(tracks){
  const n = tracks.length;
  if(!n) return { main: [], extras: [], versions: [] };
  let start = n;
  while(start > 1){
    const t = tracks[start - 1];
    const base = baseSongTitle(t.title);
    const earlier = tracks.slice(0, start - 1).some(o => baseSongTitle(o.title) === base && o.title !== t.title);
    if(!(isBonus(t) || (earlier && VERSION_WORD.test(t.title || '')))) break;
    start--;
  }
  // A live album, or an album of demos, says so on every track: when most
  // of what would stay on the main LP carries the same words, they describe
  // the album, not its bonus tracks, and nothing leaves.
  const head = tracks.slice(0, start);
  if(start < n && head.filter(isBonus).length * 2 >= head.length) start = n;
  // A single or a short EP is its B-sides and mixes: only an album of at
  // least MIN_MAIN_TRACKS songs sends anything to an extras or versions record.
  if(start < MIN_MAIN_TRACKS) start = n;
  const main = [], extras = [], versions = [];
  // Rule 7: the songs a new edition added (`edition`) never join the main
  // LP you already had, so its sides don't move.
  for(let i = 0; i < start; i++) if(!tracks[i].edition) main.push(i);
  const mainBases = new Set(main.map(i => baseSongTitle(tracks[i].title)));
  for(let i = 0; i < n; i++){
    if(i < start && !tracks[i].edition) continue;
    if(mainBases.has(baseSongTitle(tracks[i].title))) versions.push(i);
    else extras.push(i);
  }
  return { main, extras, versions };
}

// How bad it is to cut between list[k-1] and list[k] (rules 4 and 5).
const BAD_CUT = 1e8;
function cutCost(tracks, list, k){
  const a = tracks[list[k - 1]], b = tracks[list[k]];
  let cost = 0;
  if(isInterlude(a) && !isOutro(a) && k - 1 !== list.length - 1) cost += BAD_CUT;
  if(isOutro(b)) cost += BAD_CUT;
  if(runsInto(a, b)) cost += BAD_CUT;
  return cost;
}

// Split `list` (indexes into tracks, in order) into exactly `sides` groups:
// least time over 22:00 first, then fewest bad cuts, then the most even
// sides (sum of squares).
const OVER_CAP = 1e10;
function bestSplit(tracks, list, sides){
  const n = list.length, k = Math.min(sides, n);
  const dur = list.map(i => tracks[i].duration || 0);
  const prefix = [0];
  dur.forEach((d, i) => prefix.push(prefix[i] + d));
  const seg = (j, i) => {
    const sum = prefix[i] - prefix[j];
    return sum * sum + OVER_CAP * Math.max(0, sum - DOUBLE_LP_SIDE_CAP_SEC);
  };
  const dp = Array.from({length: k + 1}, () => new Array(n + 1).fill(Infinity));
  const from = Array.from({length: k + 1}, () => new Array(n + 1).fill(-1));
  dp[0][0] = 0;
  for(let s = 1; s <= k; s++){
    for(let i = s; i <= n; i++){
      for(let j = s - 1; j < i; j++){
        if(dp[s - 1][j] === Infinity) continue;
        const cost = dp[s - 1][j] + seg(j, i) + (j > 0 ? cutCost(tracks, list, j) : 0);
        if(cost < dp[s][i]){ dp[s][i] = cost; from[s][i] = j; }
      }
    }
  }
  const groups = [];
  let i = n;
  for(let s = k; s >= 1; s--){ const j = from[s][i]; groups.unshift(list.slice(j, i)); i = j; }
  return groups;
}

const sideSec = (tracks, g) => g.reduce((s, i) => s + (tracks[i].duration || 0), 0);

// Rule 3: the fewest LPs (an even number of sides) that keep every side
// under 22:00, with the songs shared over every side. One track is one
// side. A disc the tags name is always split on its own.
function sidesFor(tracks, list){
  if(list.length <= 1) return [list];
  // Fewer sides than this always leave one over 22:00, so the search
  // starts here: the same answer, without trying splits that can't work.
  const fewest = 2 * Math.ceil(sideSec(tracks, list) / DOUBLE_LP_SIDE_CAP_SEC / 2);
  let sides = Math.max(2, Math.min(fewest, list.length - list.length % 2));
  let groups = bestSplit(tracks, list, sides);
  while(sides + 2 <= list.length && groups.some(g => sideSec(tracks, g) > DOUBLE_LP_SIDE_CAP_SEC)){
    sides += 2;
    groups = bestSplit(tracks, list, sides);
  }
  return groups;
}

function taggedDiscs(tracks, list){
  const discs = [...new Set(list.map(i => tracks[i].disc).filter(d => d > 0))];
  return discs.length >= 2 ? discs : null;
}

// Each track's disc for splitting: its own tag, or, untagged on an album
// whose other tracks are, the disc of the track before it (the first
// tagged disc at the very start).
function discRuns(tracks, list, discs){
  let cur = discs[0];
  const runs = [];
  for(const i of list){
    const d = tracks[i].disc > 0 ? tracks[i].disc : cur;
    cur = d;
    let run = runs.find(r => r.disc === d);
    if(!run){ run = { disc: d, list: [] }; runs.push(run); }
    run.list.push(i);
  }
  return runs;
}

function pressSides(tracks, list){
  const discs = taggedDiscs(tracks, list);
  const groups = discs
    ? discRuns(tracks, list, discs).flatMap(r => sidesFor(tracks, r.list).map(idx => ({ disc: r.disc, idx })))
    : sidesFor(tracks, list).map(idx => ({ disc: 0, idx }));
  return groups.filter(g => g.idx.length).map((g, k) => ({
    label: String.fromCharCode(65 + k), idx: g.idx, sec: sideSec(tracks, g.idx), disc: g.disc,
  }));
}

// Rules 3 to 5 alone, over every track given (no extras or versions
// record): the sides shell/ceremony-timing.js presses an album to until
// the extras and versions records arrive (PRs 4 and 5). Each side also
// carries `disc`, the tagged disc it came from, or 0.
export function pressTrackSides(tracks){
  const list = (tracks || []).map((_t, i) => i);
  return list.length ? pressSides(tracks, list) : [];
}

function recordOf(tracks, list, multiDisc, store){
  if(!list.length) return null;
  const sides = pressSides(tracks, list);
  const lp = store && storeSaysLp(list.length, sides.reduce((a, s) => a + s.sec, 0), store.releaseType);
  const format = multiDisc || sides.length > 2 || lp
    ? albumRecordFormat([0], '33')
    : albumRecordFormat(sides.map(s => s.sec), 'auto');
  return { sides, format, discs: Math.max(1, Math.ceil(sides.length / 2)) };
}

// tracks: the album's tracks in play order, each
// {title, duration (s), disc, headSilenceSec?, tailSilenceSec?, edition?}
// (edition: added by a new edition of the record, rule 7).
// Returns {version, main, extras, versions}: each record is
// {sides: [{label, idx, sec}], format: {size, speed}, discs}, or null for
// an empty extras or versions record. idx values index into `tracks`.
// options.releaseType: what MusicBrainz lists the album as ('album', 'ep'
// or null when it doesn't know), for rule 8.
export function planRecord(tracks, options){
  const list = tracks || [];
  const { main, extras, versions } = splitProgramme(list);
  return {
    version: FORMAT_VERSION,
    main: recordOf(list, main, !!taggedDiscs(list, main), { releaseType: (options && options.releaseType) || null }),
    extras: recordOf(list, extras, false),
    versions: recordOf(list, versions, false),
  };
}

/* ---- across albums (rules 6 and 7) ---- */

const EDITION_WORDS = /\b(deluxe|expanded|anniversary|remaster(ed)?|special|collector'?s|bonus tracks?|super|complete|definitive|platinum|tour|extended)\b/i;
// "Golden Hour (Deluxe Edition)", "Golden Hour - 10th Anniversary" and
// "Golden Hour [Remastered]" all come back as "golden hour"; a title with
// no edition words comes back unchanged (normalized).
export function editionBaseTitle(album){
  let s = String(album || '');
  s = s.replace(/\s*[([]([^)\]]*)[)\]]/g, (m, inner) => EDITION_WORDS.test(inner) ? '' : m);
  s = s.replace(/\s+[-–—:]\s+(.*)$/, (m, tail) => EDITION_WORDS.test(tail) ? '' : m);
  return normKey(s);
}
// Rule 7: is `album` a new edition of `base`, by the same album artist?
export function isNewEditionOf(album, artist, baseAlbum, baseArtist){
  if(normKey(artist) !== normKey(baseArtist)) return false;
  if(normKey(album) === normKey(baseAlbum)) return false;
  const a = editionBaseTitle(album);
  return !!a && a === editionBaseTitle(baseAlbum);
}
// Rule 6: the song a single's record is named for ("Ocean Floor - Single",
// "Ocean Floor (Radio Edit) - EP" → "ocean floor").
export function singleBaseTitle(album){
  return baseSongTitle(String(album || '').replace(/\s+[-–—]\s+(single|ep)\s*$/i, ''));
}
