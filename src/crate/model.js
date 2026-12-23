/* ================= crate data model =================
   Grouping/sorting albums for the crate view (CRATE spec §2). One crate
   record per album id; loose ("Unknown Album") tracks collapse into one
   pseudo-record per artist instead of one per track. */
import { S } from '../state.js';
import { normKey, nameKey, fmtCount, searchKey } from '../util/text.js';
import { clamp } from '../util/math.js';
import { albumKey, trackTier, selectVariant } from '../record-art/tiers.js';
import { albumMetalFor } from '../record-art/metals.js';
import { queueSave } from '../storage/meta.js';
import { CRATE_ALPHABET } from './constants.js';
import { isPulledAlbum, PULLED_TAG_TEXT } from './pick.js';
import { albumFormatFor, discGroupsFor, albumRecordParts, companionRecordsFor } from '../shell/ceremony-timing.js';
import { RPM_45, formatRecordName, formatChipText, formatSizeText } from '../record-art/format.js';
import { albumPlayOrder, trackSort } from '../library/model.js';
import { isNewEditionRecord } from '../library/editions.js';

// AU10 (docs/16_AUDIO.md §5): the one place a crate record's own format is
// resolved -- the personal override (S.albumFormat) first, same as every
// other reader of it (player/transport.js's load(), library/edit.js's
// setAlbumFormatOverride()).
function formatOf(record){
  return albumFormatFor(record.idx, S.tracks, (S.albumFormat && S.albumFormat[record.albumId]) || 'auto');
}

// A record with no measured duration at all (every track reads 0) has
// nothing real for the format table to size itself from -- treated as
// "unknown," never shown as a 45, rather than reading formatForLongestSide's
// own shortest-cell default (0 seconds -> 7" @45) as if it meant something.
function hasKnownFormat(record){
  return !!(record.idx && record.idx.length && record.idx.some(i => (S.tracks[i] && S.tracks[i].duration) > 0));
}

// CR2 (docs/13_CRATE.md): "New arrivals" is the same 14-day window
// library/search.js's own `is:new` field filter already uses for a single
// track's `addedAt` — duplicated here rather than imported, the same
// "duplicate a small shared formula rather than wire two independent
// systems together" call CLAUDE.md documents for player/clock.js's
// PHASE_COLOR table.
const NEW_ARRIVAL_WINDOW_MS = 14 * 24 * 3600 * 1000;

// CR2: staff picks are MizikiSocial's own local pin state (X.state.pins,
// already in pin-rank order — getPins()'s own doc comment), reached as
// the real global per the established "never import MizikiSocial, check
// typeof first" pattern (library/credits.js's appendCreditFriendsLine(),
// src/sync/backup.js's getSocial()/getClient()) — crate/model.js stays a
// pure, DOM-free, main.js-free module importable by its own unit tests
// with nothing to mock for this. Pins work locally (and are available)
// whether or not the user has ever signed in — see miziki-social.js's own
// freshState()/pin()/getPins().
function localStaffPickIds(){
  if(typeof MizikiSocial === 'undefined' || !MizikiSocial.getPins) return [];
  // getPins() reads X.state.pins directly with no null guard of its own
  // (miziki-social.js) -- X.state stays null until init()'s own async
  // loadState() resolves, and the crate can render (and call this) before
  // that ever happens, e.g. the very first "switch to crate" tap on a cold
  // launch. A real bug this PR's own Playwright pass caught; try/catch
  // rather than a status() check, since pins are deliberately available
  // whether or not the user has ever signed in (this file's own comment
  // just above), so there's no "not ready yet" auth state to gate on.
  try{ return MizikiSocial.getPins(); }catch(_e){ return []; }
}

function titleCaseGenre(s){
  return s.split(/\s+/).filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}
function firstGenreValue(raw){ return raw ? raw.split(/[;,]/)[0].trim() : ''; }
// normKey() already lowercases/strips diacritics/collapses to [a-z0-9 ]+;
// stripping a leading article on top of that gives the brief's sort key
function crateSortKey(name){ return normKey(name).replace(/^(the|a|an)\s+/, ''); }
function crateCompareNames(a, b){
  return crateSortKey(a).localeCompare(crateSortKey(b), undefined, {numeric:true, sensitivity:'base'});
}
function crateArtistPriority(artist){ return artist === 'Unknown Artist' ? 1 : 0; }
function compareCrateArtists(a, b){
  const pa = crateArtistPriority(a), pb = crateArtistPriority(b);
  return pa !== pb ? pa - pb : crateCompareNames(a, b);
}
// LB5 (docs/36A_LIBRARY_AND_LAUNCH.md decision 12): exported so crate/
// view.js's own A-Z "current letter · artist" line (replacing the artist-
// divider card below) can resolve a letter straight from an artist name,
// the same rule the grouping pass itself uses, rather than scanning for a
// divider item's own label.
export function crateLetterFor(artist){
  if(artist === 'Unknown Artist') return '?';
  const c = crateSortKey(artist).charAt(0);
  return /[a-z]/.test(c) ? c.toUpperCase() : '#';
}
function crateLooseArtistId(artist){ return 'loose:' + nameKey(artist); }
// oldest first, the way a record store files an artist's albums; 0 (no
// year) sorts after every dated album, alphabetically among themselves —
// so an untagged library just behaves like the plain alphabetical order
function compareCrateYear(a, b){
  const ay = a.year || 0, by = b.year || 0;
  if(!ay && !by) return 0;
  if(!ay) return 1;
  if(!by) return -1;
  return ay - by;
}
export function libraryHasGenres(){ return S.tracks.some(t => t.details && firstGenreValue(t.details.genre)); }

// Crate Sort list (#crateGroupToggleTab, FT3 docs/41_FIT.md): the orders
// it offers, in order, and the label each shows. Genre is left out when
// the library has no genre tags — pass hasGenres explicitly from tests.
export const CRATE_GROUP_LABELS = { az: 'A–Z', genre: 'Genre', decade: 'Decade', label: 'Label', colour: 'Colour' };
export function crateGroupOptions(hasGenres = libraryHasGenres(), hasLabels = libraryHasLabels()){
  const out = hasGenres ? ['az', 'genre', 'decade'] : ['az', 'decade'];
  if(hasLabels) out.push('label');
  out.push('colour');   // CL6: always offered, every record has a sleeve
  return out;
}

// CL6 (docs/68_CRATE_IDEAS.md): Colour order. A cover's colour is the one
// crate/colour.js samples once and keeps in S.crateColours ({h,s,l}, or 0
// for a cover with no real colour). Bands run red to violet round the hue
// circle, then black & white; a record not sampled yet waits at the end.
export const COLOUR_BANDS = [
  {label:'Red', from:345, swatch:'#C43B2E'}, {label:'Orange', from:15, swatch:'#D9772B'},
  {label:'Yellow', from:45, swatch:'#E8C547'}, {label:'Green', from:70, swatch:'#5B8C5A'},
  {label:'Blue', from:170, swatch:'#3E6E9E'}, {label:'Violet', from:255, swatch:'#7E5BA6'},
];
export const COLOUR_BW = 'Black & white';
export const COLOUR_PENDING = 'Not sorted yet';
const COLOUR_GREY_FLOOR = 0.14;   // the same "true grey" line as ui/art-color.js
// hue measured from red's start, so the order reads red → violet
export function colourHueRank(h){ return ((h - 345) % 360 + 360) % 360; }
export function colourBandFor(c){
  if(c === undefined) return COLOUR_PENDING;
  if(!c || !(c.s >= COLOUR_GREY_FLOOR)) return COLOUR_BW;
  const rank = colourHueRank(c.h);
  let band = COLOUR_BANDS[0].label;
  COLOUR_BANDS.forEach(b => { if(rank >= colourHueRank(b.from)) band = b.label; });
  return band;
}
const COLOUR_ORDER = [...COLOUR_BANDS.map(b => b.label), COLOUR_BW, COLOUR_PENDING];
export function colourSwatchFor(band){
  const b = COLOUR_BANDS.find(x => x.label === band);
  return b ? b.swatch : (band === COLOUR_BW ? '#8A8580' : '');
}

// CL1 (docs/68_CRATE_IDEAS.md): the Label sort. A label tag read from the
// file (details.label, the same one the catalog line shows) is the only
// source. Only offered once a library has one.
export function libraryHasLabels(){ return S.tracks.some(t => t.details && t.details.label); }
// A label with at least this many records gets its own divider; the rest
// share "Other labels", the way Genre folds its small groups into Other.
export const LABEL_BIN_MIN = 3;
export const OTHER_LABELS = 'Other labels';
// "Blue Note" and "Blue Note Records" are one label: case, spacing,
// punctuation and a trailing company word don't split it.
const LABEL_SUFFIX = /\s+(records|recordings|music|entertainment|label|ltd\.?|inc\.?|llc)\s*$/i;
export function labelKeyFor(name){
  let s = String(name || '').trim();
  for(let i = 0; i < 2; i++) s = s.replace(LABEL_SUFFIX, '');
  return normKey(s.replace(/[.,]/g, '').replace(/\s+/g, ' ').trim());
}

function albumGenreFor(idx){
  const counts = new Map();
  idx.forEach((i, pos) => {
    const g = firstGenreValue(S.tracks[i].details && S.tracks[i].details.genre);
    if(!g) return;
    const key = g.toLowerCase();
    if(!counts.has(key)) counts.set(key, {count:0, display:titleCaseGenre(g), firstPos:pos});
    counts.get(key).count++;
  });
  if(!counts.size) return '';
  let best = null;
  counts.forEach(v => { if(!best || v.count > best.count || (v.count === best.count && v.firstPos < best.firstPos)) best = v; });
  return best.display;
}

// GF12 (docs/29_GATEFOLD.md): extracted out of buildCrateRecords() below so
// library/view.js's own album entry points (the Albums tab and an artist's
// album drill-down) resolve an album's artist the same way the crate
// already does, rather than a second, looser guess — the two need to agree
// since they can open the exact same gatefold for the exact same album.
export function albumArtistFor(idx){
  const tracks = idx.map(i => S.tracks[i]);
  const artistSet = new Set(tracks.map(t => t.tags.artist));
  const albumArtistSet = new Set(tracks.map(t => t.tags.albumArtist));
  // Trap: when no track in the album carries an albumArtist tag at all (a
  // common real-world case -- it's an optional tag many rippers never
  // write), every track's tags.albumArtist is the same `undefined`, so the
  // set still has size 1. Trusting that blindly picks undefined as the
  // record's own artist, which reaches buildGatefoldTracklist()'s
  // `item.artist.toUpperCase()` and throws. Guard: only trust the set's one
  // value when it's a real, non-empty tag.
  const [onlyAlbumArtist] = albumArtistSet;
  if(albumArtistSet.size === 1 && onlyAlbumArtist) return onlyAlbumArtist;
  if(artistSet.size > 1) return 'Various Artists';   // different artists, no consistent albumArtist
  return tracks[0].tags.artist || 'Unknown Artist';
}

// an album's year is the most common non-zero t.details.year among its
// tracks, ties going to the earliest (CRATE spec §2) — 0 means unknown
export function albumYearFor(idx){
  const counts = new Map();
  idx.forEach(i => {
    const y = S.tracks[i].details && S.tracks[i].details.year;
    if(!y) return;
    counts.set(y, (counts.get(y) || 0) + 1);
  });
  if(!counts.size) return 0;
  let best = 0, bestCount = -1;
  counts.forEach((count, year) => {
    if(count > bestCount || (count === bestCount && year < best)) { best = year; bestCount = count; }
  });
  return best;
}

// CR2: "New arrivals" needs one addedAt per record, same "most recent
// track wins" rule launch/intro.js's own resolveLastPlayedAlbum() helper
// (addedByAlbum) already uses for the launch stack's own most-recent-first
// ordering — a record is "new" from the moment any of its tracks were
// added, so the latest one decides.
function albumAddedFor(idx){
  let best = 0;
  idx.forEach(i => { const a = S.tracks[i].addedAt || 0; if(a > best) best = a; });
  return best;
}

// CR3 (docs/13_CRATE.md) point 3: the catalog card's own meta line needs
// the album's label/catalog number (from library/tags/'s already-parsed
// details.label/details.catalog) and its total runtime — "most common
// non-empty value" would overreach for two fields that are supposed to be
// consistent across an album anyway; the first non-empty one found is
// enough, same spirit as albumGenreFor()'s own tie-break but simpler since
// there's no real "most common" question here.
function firstNonEmpty(idx, field){
  for(const i of idx){
    const v = S.tracks[i].details && S.tracks[i].details[field];
    if(v) return v;
  }
  return '';
}
function albumDurationFor(idx){ return idx.reduce((sum, i) => sum + (S.tracks[i].duration || 0), 0); }

// CR4 (docs/13_CRATE.md): "a divider per decade... pre-1950 shares the
// 1950s row; undated records sit last under 'Undated'" — 0 (no year) is
// the same "unknown" sentinel compareCrateYear()/albumYearFor() already
// use, so 'undated' just needs its own key rather than a new convention.
export function decadeKeyFor(year){
  if(!year) return 'undated';
  if(year < 1950) return '1950s';
  return (Math.floor(year / 10) * 10) + 's';
}
// CR4: "the README's era table" (docs/design/crate/README.md, "Era tints")
// — three tints per decade, 20-25% over divider stock plus a 6px edge
// stripe. 2000s onward are the README's own "extrapolated, flagged as
// such" rows; CR4's own instructions in 13_CRATE.md don't ask for that
// flag to surface in the UI (only the README explains where the colours
// came from), so it isn't rendered here — a decade with no row at all
// (hypothetically, anything past the 2020s) just renders untinted, the
// same plain-cream look 'undated' already has.
const ERA_TINTS = {
  '1950s': ['#99C5C4', '#BF6464', '#4E6E68'],
  '1960s': ['#5A77A8', '#702F3B', '#784384'],
  '1970s': ['#676232', '#B68A3A', '#754734'],
  '1980s': ['#384883', '#AD5E99', '#798EA4'],
  '1990s': ['#807396', '#739072', '#40312F'],
  '2000s': ['#9BB7D4', '#5A5B9F', '#9B1B30'],
  '2010s': ['#009473', '#955251', '#5F4B8B'],
  '2020s': ['#0F4C81', '#6667AB', '#A47864'],
};
export function eraTintFor(decadeKey){ return ERA_TINTS[decadeKey] || null; }
// CR4: the rail's own compact decade label ("50s", not "1950s" — the rail
// already keeps letter/genre labels short, a single char or a 3-letter
// abbreviation); Undated gets a dash rather than its own word.
function decadeRailLabel(key){ return key === 'undated' ? '—' : key.slice(2); }

// CR3: the one place a run time gets formatted for the crate — a plain
// M:SS, no hours digit (an LP-length record never needs one); duplicated
// rather than importing fmt() from player/clock.js, which real-chains into
// sleep-timer.js/solar.js/history/played.js/player/background.js — this
// file stays the "pure, DOM-free, importable with nothing to mock" module
// its own header comment and unit tests already rely on.
function formatDuration(totalSec){
  const s = Math.max(0, Math.round(totalSec || 0));
  const m = Math.floor(s / 60), r = s % 60;
  return m + ':' + String(r).padStart(2, '0');
}

// one crate record per album id; loose ("Unknown Album") tracks collapse
// into one pseudo-record per artist instead of one per track (CRATE spec §2)
//
// LB8 (docs/36A_LIBRARY_AND_LAUNCH.md decision 9): "the crate model no
// longer builds a record from untagged files (no album tag *and* no
// artist tag)". Read literally -- a loose file with a real artist tag
// still becomes that artist's own loose pseudo-record (today's
// behavior, unchanged); only a file with *neither* tag (parseTags' own
// 'Unknown Artist'/'Unknown Album' fallbacks both firing, src/library/
// tags/index.js) is skipped here, so it never appears anywhere in the
// crate (A–Z, genre or decade) -- only in Songs (library/view.js). A
// file with a real album tag but no artist tag is untouched by this at
// all: it never reaches this branch, since the `t.tags.album ===
// 'Unknown Album'` check above it already routes it to byAlbum instead.
function buildCrateRecords(){
  const byAlbum = new Map(), looseByArtist = new Map();
  S.tracks.forEach((t, i) => {
    if(t.tags.album === 'Unknown Album'){
      if(t.tags.artist === 'Unknown Artist') return;
      const artistName = t.tags.artist || 'Unknown Artist';
      const key = nameKey(artistName) || 'unknown';
      if(!looseByArtist.has(key)) looseByArtist.set(key, {artist:artistName, idx:[]});
      looseByArtist.get(key).idx.push(i);
      return;
    }
    const id = albumKey(t);
    if(!byAlbum.has(id)) byAlbum.set(id, []);
    byAlbum.get(id).push(i);
  });

  const records = [];
  byAlbum.forEach((idx, albumId) => {
    // S.tracks is in import order, which needn't be track order (files
    // land in whatever order the folder or the picker hands them over),
    // so a record's own list is sorted by disc and track number here --
    // what its cover, its Play and a divider's Play all start from.
    idx.sort(trackSort);
    const tracks = idx.map(i => S.tracks[i]);
    const artist = albumArtistFor(idx);
    records.push({type:'rec', kind:'album', albumId, idx, artist, album: tracks[0].tags.album,
      year: albumYearFor(idx), trackCount: idx.length, genre: albumGenreFor(idx), addedAt: albumAddedFor(idx),
      label: firstNonEmpty(idx, 'label'), catalog: firstNonEmpty(idx, 'catalog'), durationSec: albumDurationFor(idx)});
  });
  looseByArtist.forEach(({artist, idx}) => {
    records.push({type:'rec', kind:'loose', albumId: crateLooseArtistId(artist), idx, artist,
      album:'Singles & loose tracks', year:0, trackCount: idx.length, genre:'', addedAt: albumAddedFor(idx),
      label:'', catalog:'', durationSec: albumDurationFor(idx)});
  });
  return records;
}

function groupSortedRecords(records, keyFn){
  const groups = [];
  let cur = null;
  records.forEach(r => {
    const k = keyFn(r);
    if(!cur || cur.key !== k){ cur = {key:k, records:[]}; groups.push(cur); }
    cur.records.push(r);
  });
  return groups;
}

// a divider's own "play the bin/artist/letter in order" idx list (CR2
// point 4, the catalog card's PLAY ALL button) — the records' own track
// indices, concatenated in the same order the records themselves appear.
function flatIdx(recs){ return recs.reduce((acc, r) => acc.concat(r.idx), []); }

// CR2 point 3: "the count and year span on the card" — the divider's own
// meta line names the earliest/latest dated record among its group (0/no
// year is excluded, same convention compareCrateYear() already uses for
// "unknown sorts last" rather than reading as a real year). A single year
// prints once, not as a redundant "1998–1998" span.
function yearSpanLabel(recs){
  const years = recs.map(r => r.year).filter(Boolean);
  if(!years.length) return '';
  const lo = Math.min(...years), hi = Math.max(...years);
  return lo === hi ? String(lo) : lo + '–' + hi;
}

// FS6 (docs/25_FROM_SCRATCH.md point 4): "its range in Caveat 500
// ('Kelp → Kuti')" -- the first and last artist name inside this letter's
// own bin, in the same order compareCrateArtists already sorted them, so
// it always matches what the letter actually spans.
function artistRangeLabel(recs){
  if(!recs.length) return '';
  const first = recs[0].artist, last = recs[recs.length - 1].artist;
  return first === last ? first : first + ' → ' + last;
}

// CR2: new arrivals (addedAt within NEW_ARRIVAL_WINDOW_MS, newest first)
// and staff picks (MizikiSocial's own pins, already in pin-rank order) —
// virtual bins, one per crate section. CR14 (docs/14_CRATE_SECTIONS.md
// PR 2) moved these from "pushed first, every sort" to "only in A–Z,
// after the letter run, in the order new/sealed/picks (always last)" —
// see buildCrateModel() below for where they're actually placed; this
// function only decides which bins exist and in what order. Records
// inside a bin also appear a second time under their own letter/genre
// (the "double listing" CR2 asks for): this function never touches
// byAlbumId, only the main az/genre loop in buildCrateModel() does, so the
// alphabetical position is always the one callers resolve to by album id,
// per CR2 point 1 ("byAlbumId points at the alphabetical one").
// CL3 (docs/68_CRATE_IDEAS.md): the Lately bin -- records played through
// (S.albumLastPlayed, the same stamp "LAST SPUN" reads) in the last two
// weeks, most recent first. Its divider names no dates.
export const LATELY_WINDOW_MS = 14 * 24 * 3600 * 1000;
export function crateLatelyIds(now = Date.now()){
  const last = S.albumLastPlayed || {};
  return Object.keys(last).filter(id => last[id] && now - last[id] < LATELY_WINDOW_MS)
    .sort((a, b) => last[b] - last[a]);
}
// The crate model is built once and kept, so a record finished since then
// would be missing from Lately (or one that's aged out still in it):
// renderCrate() asks this on the way in and rebuilds when it's changed.
export function crateLatelyStale(model){
  return !!model && model.group === 'az' && model.latelyKey !== crateLatelyIds().join('|');
}

function buildVirtualBins(records){
  const bins = [];
  const now = Date.now();
  const byIdAll = new Map(records.map(r => [r.albumId, r]));
  const lately = crateLatelyIds(now).map(id => byIdAll.get(id)).filter(Boolean);
  if(lately.length){
    bins.push({key:'lately', label:'LATELY', panelSub:'Lately',
      meta: fmtCount(lately.length, 'ALBUM', 'ALBUMS'), records: lately});
  }
  const newArrivals = records.filter(r => now - r.addedAt < NEW_ARRIVAL_WINDOW_MS)
    .sort((a, b) => b.addedAt - a.addedAt);
  if(newArrivals.length){
    bins.push({key:'new', label:'NEW ARRIVALS', panelSub:'New arrivals',
      meta: fmtCount(newArrivals.length, 'ALBUM', 'ALBUMS'), records: newArrivals});
  }
  // CR10 point 3: a third virtual bin, Sealed, for the desktop sidebar's
  // BINS list. Reads S.sealed/S.sealedRecords directly rather than calling
  // isAlbumSealed() (library/sealed.js) -- same "every caller already has
  // the answer, don't widen the import surface" reasoning stickerFor()'s
  // own comment above gives, but here there's nothing to widen at all: the
  // two fields isAlbumSealed() itself reads are plain S state, not
  // anything that module computes, so reading them here needs no import
  // of library/sealed.js, circular or otherwise.
  const sealed = S.sealedRecords ? records.filter(r => S.sealed.has(r.albumId)) : [];
  if(sealed.length){
    bins.push({key:'sealed', label:'SEALED', panelSub:'Sealed',
      meta: fmtCount(sealed.length, 'ALBUM', 'ALBUMS'), records: sealed});
  }
  // AU10 (docs/16_AUDIO.md §5): "a 45s section (7″ and 12″ 45s) joins the
  // A–Z section list, before Staff picks." Same priority slot as Sealed
  // above it — always present once any 45 exists, az sort only (the
  // caller below never asks for virtual bins outside az, same as every
  // other bin here).
  const fortyFives = records.filter(r => hasKnownFormat(r) && formatOf(r).speed === RPM_45);
  if(fortyFives.length){
    bins.push({key:'45s', label:'45s · 7″ & 12″', panelSub:'45s',
      meta: fortyFives.length + ' RECORDS · 45 RPM', records: fortyFives});
  }
  const byId = new Map(records.map(r => [r.albumId, r]));
  const staffPicks = localStaffPickIds().map(id => byId.get(id)).filter(Boolean);
  if(staffPicks.length){
    // CR14: Staff picks is always last, whatever else is present.
    // GS8 (docs/30_GROOVES_AND_SHELF.md point 1): renamed "in rotation"
    // everywhere it's shown as plain text -- the data/dividers/staff-
    // picks.svg art this bin's own divider tab draws when art exists
    // (crate/divider-art.js, crate/view.js) still spells out "Staff picks"
    // as pre-drawn glyph outlines; regenerating it needs a font-outline
    // toolchain (fontTools) not present in this repo, so it's left as a
    // known, flagged visual gap -- every text label here (including the
    // art's own aria-label) still reads "in rotation".
    bins.push({key:'picks', label:'IN ROTATION', panelSub:'In rotation',
      meta: fmtCount(staffPicks.length, 'ALBUM', 'ALBUMS'), records: staffPicks});
  }
  return bins;
}

// LB5 (docs/36A_LIBRARY_AND_LAUNCH.md decision 12): CR2 point 2 used to
// give "an artist with three or more records" its own type:'div' item
// (kind:'artist') ahead of their records — "the artist-divider card that
// pokes up behind the record like a tab." That card goes: the current
// letter and artist now live in a line under the sort chip instead
// (crate/view.js's own per-frame read of model.items, via crateLetterFor()
// above), so this just hands the letter group's records straight through,
// already in their existing artist-then-year-then-album order.

// builds the ordered {type:'div'|'rec', ...} array once, plus lookup maps
// for jumping by album id or by letter/genre (CRATE spec §2), plus (CR14,
// docs/14_CRATE_SECTIONS.md PR 2) a `sections` array: one side-by-side
// crate per {key, label, start, end} span over `items` (end exclusive).
// In A–Z, the whole letter run is one section, followed by one section per
// present virtual bin (new/sealed/picks, always last) — genre/decade have
// no bins at all; each genre/decade group is its own section instead, so
// switching sort there now means swiping between sections, not scrolling a
// single dividered list.
function buildCrateModel(group){
  const records = buildCrateRecords();
  let latelyKey = '';
  const items = [], byAlbumId = new Map(), jumpIndex = new Map();
  const sections = [];
  let railEntries = [];

  if(group === 'genre'){
    records.forEach(r => { r.genreGroup = r.genre || 'Unsorted'; });
    const counts = new Map();
    records.forEach(r => { if(r.genreGroup !== 'Unsorted') counts.set(r.genreGroup, (counts.get(r.genreGroup)||0) + 1); });
    if(counts.size > 25) records.forEach(r => { if(r.genreGroup !== 'Unsorted' && counts.get(r.genreGroup) < 3) r.genreGroup = 'Other'; });
    records.sort((a,b) => {
      const pa = a.genreGroup === 'Unsorted' ? 1 : 0, pb = b.genreGroup === 'Unsorted' ? 1 : 0;
      if(pa !== pb) return pa - pb;
      return crateCompareNames(a.genreGroup, b.genreGroup) || compareCrateArtists(a.artist, b.artist)
        || compareCrateYear(a, b) || crateCompareNames(a.album, b.album);
    });
    const groups = groupSortedRecords(records, r => r.genreGroup);
    // CR14: a single-genre library (or a library with "no genre dividers
    // today" per CR2) still gets exactly one section — just with no
    // divider item inside it, the same as before this PR.
    const showDividers = groups.length >= 2;
    groups.forEach(g => {
      const secStart = items.length;
      if(showDividers){
        const artistCount = new Set(g.records.map(r => r.artist)).size;
        const span = yearSpanLabel(g.records);
        jumpIndex.set('key:' + g.key, items.length);
        railEntries.push({key:g.key, label: g.key.slice(0,3).toUpperCase(), itemIndex: items.length, present:true});
        items.push({type:'div', kind:'genre', label:g.key,
          meta: fmtCount(artistCount, 'ARTIST', 'ARTISTS') + ' · ' + fmtCount(g.records.length, 'ALBUM', 'ALBUMS') + (span ? ' · ' + span : ''),
          panelSub:'Genre', key:g.key, idx: flatIdx(g.records)});
      }
      g.records.forEach(r => { byAlbumId.set(r.albumId, items.length); items.push(r); });
      sections.push({key:'genre:' + g.key, label:g.key, start:secStart, end: items.length});
    });
  } else if(group === 'colour'){
    // CL6: one section per colour band, red → violet, then black & white,
    // then any record still waiting for its cover to be sampled. Inside a
    // band, by hue, then light to dark.
    const colours = S.crateColours || {};
    records.forEach(r => {
      const c = colours[r.albumId];
      r.colourBand = colourBandFor(c);
      r.colourHue = c ? colourHueRank(c.h) : 0;
      r.colourL = c ? c.l : 0;
    });
    records.sort((a, b) => COLOUR_ORDER.indexOf(a.colourBand) - COLOUR_ORDER.indexOf(b.colourBand)
      || (a.colourBand === COLOUR_BW ? 0 : a.colourHue - b.colourHue) || b.colourL - a.colourL
      || compareCrateArtists(a.artist, b.artist) || crateCompareNames(a.album, b.album));
    const groups = groupSortedRecords(records, r => r.colourBand);
    const showDividers = groups.length >= 2;
    groups.forEach(g => {
      const secStart = items.length;
      if(showDividers){
        jumpIndex.set('key:' + g.key, items.length);
        items.push({type:'div', kind:'colour', label:g.key, swatch: colourSwatchFor(g.key),
          meta: fmtCount(g.records.length, 'ALBUM', 'ALBUMS'), panelSub:'Colour', key:g.key, idx: flatIdx(g.records)});
      }
      g.records.forEach(r => { byAlbumId.set(r.albumId, items.length); items.push(r); });
      sections.push({key:'colour:' + g.key, label:g.key, swatch: colourSwatchFor(g.key), start:secStart, end: items.length});
    });
  } else if(group === 'label'){
    // CL1: one section per label with LABEL_BIN_MIN+ records, labels A–Z,
    // then Other labels (fewer records, or no label in the file) last.
    // Each label shows as the spelling most of its records use.
    const spellings = new Map();
    records.forEach(r => {
      const key = labelKeyFor(r.label);
      r.labelKey = key;
      if(!key) return;
      const m = spellings.get(key) || new Map();
      m.set(r.label, (m.get(r.label) || 0) + 1);
      spellings.set(key, m);
    });
    const counts = new Map();
    records.forEach(r => { if(r.labelKey) counts.set(r.labelKey, (counts.get(r.labelKey) || 0) + 1); });
    const nameOf = key => [...spellings.get(key).entries()].sort((a, b) => b[1] - a[1] || crateCompareNames(a[0], b[0]))[0][0];
    records.forEach(r => {
      r.labelGroup = r.labelKey && counts.get(r.labelKey) >= LABEL_BIN_MIN ? nameOf(r.labelKey) : OTHER_LABELS;
    });
    records.sort((a, b) => {
      const pa = a.labelGroup === OTHER_LABELS ? 1 : 0, pb = b.labelGroup === OTHER_LABELS ? 1 : 0;
      if(pa !== pb) return pa - pb;
      return crateCompareNames(a.labelGroup, b.labelGroup) || compareCrateArtists(a.artist, b.artist)
        || compareCrateYear(a, b) || crateCompareNames(a.album, b.album);
    });
    const groups = groupSortedRecords(records, r => r.labelGroup);
    const showDividers = groups.length >= 2;
    groups.forEach(g => {
      const secStart = items.length;
      if(showDividers){
        const span = yearSpanLabel(g.records);
        jumpIndex.set('key:' + g.key, items.length);
        railEntries.push({key:g.key, label: g.key === OTHER_LABELS ? '…' : g.key.slice(0,3).toUpperCase(), itemIndex: items.length, present:true});
        items.push({type:'div', kind:'label', label:g.key,
          meta: fmtCount(g.records.length, 'ALBUM', 'ALBUMS') + (span ? ' · ' + span : ''),
          panelSub:'Label', key:g.key, idx: flatIdx(g.records)});
      }
      g.records.forEach(r => { byAlbumId.set(r.albumId, items.length); items.push(r); });
      sections.push({key:'label:' + g.key, label:g.key, start:secStart, end: items.length});
    });
  } else if(group === 'decade'){
    // CR4: "records sorted by year" — ascending, oldest first, the same
    // compareCrateYear() unknown-sorts-last convention az/genre already
    // use for a missing value; artist/album only ever break a same-year
    // tie, same ordering spirit as the az branch below.
    records.sort((a,b) => compareCrateYear(a, b) || compareCrateArtists(a.artist, b.artist) || crateCompareNames(a.album, b.album));
    const groups = groupSortedRecords(records, r => decadeKeyFor(r.year));
    groups.forEach(g => {
      const secStart = items.length;
      const artistCount = new Set(g.records.map(r => r.artist)).size;
      const label = g.key === 'undated' ? 'Undated' : g.key;
      jumpIndex.set('key:' + g.key, items.length);
      railEntries.push({key:g.key, label: decadeRailLabel(g.key), itemIndex: items.length, present:true});
      items.push({type:'div', kind:'decade', label, decadeKey:g.key,
        meta: fmtCount(artistCount, 'ARTIST', 'ARTISTS') + ' · ' + fmtCount(g.records.length, 'ALBUM', 'ALBUMS'), panelSub:'Decade', key:g.key,
        idx: flatIdx(g.records)});
      g.records.forEach(r => { byAlbumId.set(r.albumId, items.length); items.push(r); });
      sections.push({key:'decade:' + g.key, label, start:secStart, end: items.length});
    });
  } else {
    const azStart = items.length;
    records.sort((a,b) => compareCrateArtists(a.artist, b.artist) || compareCrateYear(a, b) || crateCompareNames(a.album, b.album));
    const groups = groupSortedRecords(records, r => crateLetterFor(r.artist));
    const showDividers = records.length >= 20;
    const present = new Set(groups.map(g => g.key));
    groups.forEach(g => {
      if(showDividers){
        const artistCount = new Set(g.records.map(r => r.artist)).size;
        const span = yearSpanLabel(g.records);
        jumpIndex.set('key:' + g.key, items.length);
        items.push({type:'div', kind:'letter', label:g.key,
          meta: fmtCount(artistCount, 'ARTIST', 'ARTISTS') + ' · ' + fmtCount(g.records.length, 'ALBUM', 'ALBUMS') + (span ? ' · ' + span : ''),
          range: artistRangeLabel(g.records),
          panelSub: g.key === '?' ? 'Unknown artist' : 'Artists beginning with ' + g.key, key:g.key,
          idx: flatIdx(g.records)});
      }
      g.records.forEach(r => { byAlbumId.set(r.albumId, items.length); items.push(r); });
    });
    if(showDividers){
      railEntries = CRATE_ALPHABET.concat(present.has('?') ? ['?'] : [])
        .map(letter => ({key:letter, label:letter, itemIndex: jumpIndex.get('key:'+letter), present: present.has(letter)}));
    }
    sections.push({key:'az', label:'A–Z', start:azStart, end: items.length});

    // CR14 (docs/14_CRATE_SECTIONS.md PR 2): the virtual bins — az-only,
    // after the whole letter run, each its own trailing section, in the
    // order lately/new/sealed/45s/picks (buildVirtualBins() itself enforces that
    // order; picks is always last).
    latelyKey = crateLatelyIds().join('|');
    buildVirtualBins(records).forEach(bin => {
      const secStart = items.length;
      jumpIndex.set('key:' + bin.key, items.length);
      items.push({type:'div', kind:'bin', label:bin.label, meta:bin.meta, panelSub:bin.panelSub, key:bin.key,
        idx: flatIdx(bin.records)});
      bin.records.forEach(r => items.push(r));
      sections.push({key:bin.key, label:bin.label, start:secStart, end: items.length});
    });
  }
  return {items, byAlbumId, jumpIndex, railEntries, group, sections, latelyKey};
}

// CR14 (docs/14_CRATE_SECTIONS.md PR 2): which section a given position
// falls in — the last section whose start is <= pos, clamped to the model's
// own bounds so an out-of-range pos (e.g. a stale S.crate.pos from before a
// resort) still resolves to a real section rather than returning -1.
export function sectionIndexAt(sections, pos){
  if(!sections || !sections.length) return -1;
  let lo = 0, hi = sections.length - 1, ans = 0;
  const p = clamp(pos, sections[0].start, sections[sections.length - 1].end - 1);
  while(lo <= hi){
    const mid = (lo + hi) >> 1;
    if(sections[mid].start <= p){ ans = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  return ans;
}

// Clamps an item index (and, when given, a float position) to the given
// section's own [start, end) span — the one helper every flip/scroll/drag
// clamp in crate/view.js routes through instead of clamping to the whole
// model, so a vertical gesture can never run past its own section's edge
// into the next one.
export function clampToSection(section, value){
  if(!section) return value;
  return clamp(value, section.start, section.end - 1);
}

// CR3 point 3: "[Label] · [Cat. no.] · [Year] · N tracks · M:SS", falling
// back to "[Genre] · [Year] · N tracks" (no runtime) once label and
// catalog are both empty — the design doc's own fallback example drops
// the duration, not just the two missing fields, so this matches that
// literally rather than reusing the first branch's bits minus two.
// LB5 (docs/36A_LIBRARY_AND_LAUNCH.md decision 12): sentence case, not
// caps — "7″ single · Rock · 1964 · 2 tracks".
// AU10 (docs/16_AUDIO.md §5): "7″ single · 2 tracks" — the catalog card
// names the format up front only for a 45 (a 33⅓ LP is the unremarkable
// default, so it stays unlabeled, the same restraint stickerFor()/the
// crate's own format chip already apply).
function catalogFormatPrefix(record){
  // MZF-1: an album with extras or versions records names them after the
  // main LP: "2 LP + 7″ + 12″".
  const main = catalogMainFormat(record);
  const companions = record && record.kind === 'album' && record.idx ? companionRecordsFor(albumPlayOrder(record.albumId, record.idx), S.tracks) : [];
  if(!companions.length) return main;
  return [[main[0] || 'LP', ...companions.map(c => formatSizeText(c.format.size))].join(' + ')];
}
function catalogMainFormat(record){
  // CL2 (docs/68_CRATE_IDEAS.md): a record on two or more LPs says so first
  const lps = crateLpCountFor(record);
  if(lps >= 2) return [lps + ' LP'];
  if(!hasKnownFormat(record)) return [];
  const f = formatOf(record);
  // formatRecordName() itself stays ALL CAPS ("7″ SINGLE") — it's shared
  // with several other all-caps surfaces (the gatefold's liner notes and
  // sealed front, the edit sheet's format summary, the library's album
  // caption), none of which this step touches. Lower-cased only here, for
  // this one sentence-case line; "EP"/"LP" never contain "SINGLE" so they
  // pass through untouched.
  return f.speed === RPM_45 ? [formatRecordName(f).replace('SINGLE', 'single')] : [];
}

// CL2 (docs/68_CRATE_IDEAS.md): how many LPs a record is pressed on -- the
// gatefold's own disc pockets (discGroupsFor()), so a tagged two-disc album
// and a long single disc the gatefold splits across two LPs count the same.
// A 45 stays 1 (it keeps its "7″ single" wording), as does a pile of loose
// tracks, which is no one record.
export function crateLpCountFor(record){
  if(!record || record.kind !== 'album' || !record.idx || !record.idx.length) return 1;
  if(hasKnownFormat(record) && formatOf(record).speed === RPM_45) return 1;
  return Math.max(1, discGroupsFor(record.idx, S.tracks).length);
}

export function catalogLineFor(record){
  if(record.label || record.catalog){
    const bits = [...catalogFormatPrefix(record), record.label, record.catalog, record.year ? String(record.year) : null,
      record.trackCount + (record.trackCount === 1 ? ' track' : ' tracks'),
      formatDuration(record.durationSec)].filter(Boolean);
    return bits.join(' · ');
  }
  const bits = [...catalogFormatPrefix(record), record.genre, record.year ? String(record.year) : null,
    record.trackCount + (record.trackCount === 1 ? ' track' : ' tracks')].filter(Boolean);
  return bits.join(' · ');
}

// AU10: the small "7″ · 45" / "12″ · 45" sticker on a crate sleeve —
// independent of stickerFor()'s own achievement-priority slot (sealed/new/
// friends/hires/metal), since a format chip says what the record *is*,
// not something earned. null for a 33⅓ LP, the unremarkable default.
export function crate45ChipFor(record){
  if(!hasKnownFormat(record)) return null;
  const f = formatOf(record);
  return f.speed === RPM_45 ? formatChipText(f) : null;
}

const WEEKDAY_LABELS = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
// "LAST SPUN TUE" within the last week; a bare M/D once it's further back,
// since "LAST SPUN TUE" said eight days later would misread as "this past
// Tuesday" rather than the one before it.
export function lastSpunLabel(ts){
  if(!ts) return '';
  const diffDays = Math.floor((Date.now() - ts) / (24 * 3600 * 1000));
  if(diffDays < 7) return WEEKDAY_LABELS[new Date(ts).getDay()];
  const d = new Date(ts);
  return (d.getMonth() + 1) + '/' + d.getDate();
}

// FS7 (docs/25_FROM_SCRATCH.md point 4): "the last record you played" --
// the S.albumLastPlayed entry with the largest timestamp, restricted to
// albums still in the library. Unlike launch/intro.js's
// resolveLastPlayedAlbum() (a different job: "land on whatever's loaded,
// falling back to most-recently-added so the intro always has something
// to show"), this returns null rather than falling back, since a library
// that's never actually been played has nothing to call "last spun."
export function mostRecentlySpunAlbum(){
  const ids = Object.keys(S.albumLastPlayed).filter(id => S.tracks.some(t => albumKey(t) === id));
  if(!ids.length) return null;
  const best = ids.reduce((b, id) => S.albumLastPlayed[id] > S.albumLastPlayed[b] ? id : b, ids[0]);
  return {albumId: best, ts: S.albumLastPlayed[best]};
}

// CR3 point 3: "a second mono line... appears once the record has been
// played." Reuses the same qualifying-session counter (and its RF4
// cross-device merged total, when one exists) the metal ladder already
// tracks — one source of truth for "how many times," rather than a new
// counter just for this line.
export function playedLineFor(record){
  const counts = S.mergedStats ? S.mergedStats.sessionCounts : S.sessionCounts;
  const n = (counts && counts[record.albumId]) || 0;
  if(!n) return '';
  const bits = ['PLAYED ' + n + (n === 1 ? ' TIME' : ' TIMES')];
  const spun = lastSpunLabel(S.albumLastPlayed[record.albumId]);
  if(spun) bits.push('LAST SPUN ' + spun);
  return bits.join(' · ');
}

// the "best" (highest bit depth/rate) hi-res track among an album's own
// tracks, or null if none clears trackTier()'s tier-3 threshold — an album
// is read as hi-res the moment any one of its tracks is, the same
// "one track's own tag decides" spirit trackTier() itself already has.
function albumHiResMeta(idx){
  let best = null;
  idx.forEach(i => {
    const t = S.tracks[i];
    if(trackTier(t) !== 3 || !t.meta) return;
    if(!best || (t.meta.bits || 0) > (best.bits || 0) || (t.meta.rate || 0) > (best.rate || 0)) best = t.meta;
  });
  return best;
}

// CR3 point 1: "a single stickerFor(record) ... returning at most one of
// sealed, new, friends, hires, metal, or none, by the README's priority."
// `sealed` is passed in rather than resolved here with isAlbumSealed()
// (library/sealed.js) on purpose — that module real-chains into
// library/view.js, which already imports crate/view.js, and threading a
// new edge through crate/model.js for one boolean isn't worth tangling
// that cycle further when every caller already has the answer in hand
// (crate/view.js already calls isAlbumSealed() for the seal overlay/the
// catalog card's own SEALED chip). `friends` has no real data source yet:
// the design doc's own "(RF20 era)" note names the class of feature this
// belongs to, not a built RPC — RF20/RF23 shipped records_in_common(p_other)
// and credit_friends(), both scoped to one named friend or one named
// credit, never "how many of my own friends also have this release,"
// which a crate card needs aggregated across the whole friends graph with
// no "other" argument at all. That RPC doesn't exist yet — this is a
// renderer only, so it stays dead until a future record carries
// friendsCount.
export function stickerFor(record, sealed){
  if(!record || record.type !== 'rec') return null;
  // PK3 (docs/45_PICK_A_RECORD.md decision 3): the pulled record's tag
  // takes the sticker slot ahead of every other kind, sealed included,
  // so the card still carries one sticker.
  if(isPulledAlbum(record.albumId)) return {kind:'pulled'};
  if(sealed) return {kind:'sealed', addedAt: record.addedAt};
  // MZF-1 rule 7: a record a new edition joined in the last two weeks
  if(record.kind === 'album' && isNewEditionRecord(record.albumId)) return {kind:'edition'};
  if(Date.now() - record.addedAt < NEW_ARRIVAL_WINDOW_MS) return {kind:'new'};
  if(record.friendsCount) return {kind:'friends', count: record.friendsCount};
  const hiRes = albumHiResMeta(record.idx);
  if(hiRes) return {kind:'hires', bits: hiRes.bits, rate: hiRes.rate};
  const metal = albumMetalFor(record.albumId);
  if(metal) return {kind:'metal', metal};
  return null;
}

// AC6 (docs/39_ACCESSIBILITY.md, finding 10): the 8px .crate-sticker text
// (10-crate.css) -- "New", a bare friend count, "24/96" -- reads out of
// context on a VoiceOver swipe, and none of it is said anywhere else on
// the card. Pure so it's directly testable without crate/view.js's own
// heavy DOM/art-cache dependency chain; crate/view.js's buildStickerEl()
// is the one caller, and still owns the metal dot's own aria-label (a
// colour, not text drawn from this same {kind} shape).
export function stickerAriaLabel(sticker){
  if(!sticker) return null;
  if(sticker.kind === 'pulled') return PULLED_TAG_TEXT;
  if(sticker.kind === 'new') return 'New arrival';
  if(sticker.kind === 'edition') return 'New edition';
  if(sticker.kind === 'friends'){
    const n = sticker.count || 1;
    return n + (n === 1 ? ' friend has this' : ' friends have this');
  }
  if(sticker.kind === 'hires'){
    return 'Hi-res, ' + (sticker.bits || '') + '-bit, ' + Math.round((sticker.rate || 0) / 1000) + ' kHz';
  }
  return null;
}

// GS8 (docs/30_GROOVES_AND_SHELF.md point 4): "the shelves" draws spines
// in the crate's own current order, without touching S.crate.model/pos
// (ensureCrateModel()'s own cache is owned by the crate screen itself —
// calling it from the profile screen would re-resolve the crate's
// position out from under it the next time it's opened). buildCrateModel()
// is already a pure read of S.tracks/the group given, so this just
// flattens its album-kind 'rec' items, the same shape
// crateAlbumJumpTarget() above scans.
export function crateFlatAlbumOrder(group){
  return buildCrateModel(group).items.filter(it => it.type === 'rec' && it.kind === 'album');
}

export function ensureCrateModel(){
  if(!S.crate.model || S.crate.modelGroup !== S.crateGroup || S.crate.modelDirty){
    S.crate.model = buildCrateModel(S.crateGroup);
    S.crate.modelGroup = S.crateGroup;
    S.crate.modelDirty = false;
    // item indices just shifted under whatever S.crate.pos used to mean —
    // re-resolve from the anchor (a stable album id) rather than trust a
    // now-possibly-unrelated numeric position into the rebuilt list
    S.crate.pos = null;
  }
  return S.crate.model;
}
export function invalidateCrateModel(){ S.crate.modelDirty = true; }

// What a crate Play button queues for a record: an album in the order
// its gatefold lists it (library/model.js's albumPlayOrder()), from its
// first track; a loose-tracks pseudo-record as it stands.
// CL5 (docs/68_CRATE_IDEAS.md): Shuffle on a divider. The records it heads
// (every record after it, up to the next divider or the end of its
// section), in a random order, each record's tracks still in their own
// play order. `rand` is there for tests.
export function crateDividerRecords(model, divIdx){
  const out = [];
  if(!model || !model.items[divIdx] || model.items[divIdx].type !== 'div') return out;
  const sec = (model.sections || []).find(s => divIdx >= s.start && divIdx < s.end);
  const end = sec ? sec.end : model.items.length;
  for(let i = divIdx + 1; i < end && model.items[i].type !== 'div'; i++) out.push(model.items[i]);
  return out;
}
export function shuffledRecordsIdx(records, rand = Math.random){
  const order = records.slice();
  for(let i = order.length - 1; i > 0; i--){
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order.reduce((acc, r) => acc.concat(recordPlayIdx(r)), []);
}

// MZF-1 rules 1 and 2: an album plays its main LP; its extras and versions
// records play on their own, from the gatefold, so they never run on after
// the last side.
export function recordPlayIdx(item){
  if(!item || !item.idx || !item.idx.length) return [];
  if(item.kind !== 'album') return item.idx.slice();
  return albumRecordParts(albumPlayOrder(item.albumId, item.idx), S.tracks).main;
}

// What the crate calls the record on the platter: a paused one isn't playing.
export function onPlatterLabel(){ return S.playing ? 'Now playing' : 'Paused'; }
export function isNowPlayingAlbum(item){ return item.type === 'rec' && S.index >= 0 && item.idx.includes(S.index); }

let crateAnchorSaveTimer = null;
export function persistCrateAnchor(item){
  S.crateAnchor = item ? item.albumId : null;
  clearTimeout(crateAnchorSaveTimer);
  crateAnchorSaveTimer = setTimeout(queueSave, 500);
}

// the rail always lands on the first record after a letter/genre divider,
// not the divider itself, falling back to the divider if nothing follows
// it (CRATE spec §4, "Release to land on the first record")
export function crateRailJumpTarget(model, key){
  const di = model.jumpIndex.get('key:' + key);
  if(di == null) return null;
  const next = di + 1;
  return (next < model.items.length && model.items[next].type === 'rec') ? next : di;
}

// CR11 point 3: "tapping a chip jumps the crate to the first record in
// that pressing" — a pressing isn't a divider the model's own jumpIndex
// already tracks (letter/genre/decade/bin), so this walks the model
// directly, reading each album record's own deterministic draw the exact
// same way every crate card's sticker/sleeve already does (one
// representative track, S.tracks[item.idx[0]], the convention
// crate/view.js's stickerFor() callers already use). Loose-track pseudo-
// records are skipped: they aren't backed by a single album identity key,
// so they never draw a pressing of their own.
export function crateVariantJumpTarget(model, variantId){
  for(let i = 0; i < model.items.length; i++){
    const it = model.items[i];
    if(it.type !== 'rec' || it.kind !== 'album' || !it.idx.length) continue;
    const t = S.tracks[it.idx[0]];
    if(!t) continue;
    if(selectVariant(t).variant === variantId) return i;
  }
  return null;
}

// GS8 (docs/30_GROOVES_AND_SHELF.md point 4): "tapping a cube opens the
// library crate at that spot" — same one-shot jump shape as
// crateVariantJumpTarget() just above, keyed on the album identity
// (albumKey()) a shelf cube's spine/face-out cover was drawn for, rather
// than a pressing variant.
// CL4 (docs/68_CRATE_IDEAS.md): Flip to. A query matches the start of any
// word in an artist or album name ("sor" finds Tyshawn Sorey and Sorcery),
// in any alphabet and ignoring accents. Artists first, then albums, each
// A–Z, up to FLIP_TO_LIMIT in all. Only the place the sort itself gives a
// record counts (byAlbumId), never its copy in a bin. An artist's itemIdx
// is their first record in the crate's current order.
export const FLIP_TO_LIMIT = 8;
function startsAWord(name, q){
  const k = searchKey(name);
  return !!k && (k.startsWith(q) || k.includes(' ' + q));
}
export function crateFlipMatches(model, query, limit = FLIP_TO_LIMIT){
  const q = searchKey(query);
  if(!q || !model || !model.byAlbumId) return [];
  const artists = new Map(), albums = [];
  model.byAlbumId.forEach((itemIdx, albumId) => {
    const r = model.items[itemIdx];
    if(!r || r.type !== 'rec') return;
    if(startsAWord(r.artist, q)){
      const a = artists.get(r.artist);
      if(!a) artists.set(r.artist, {type:'artist', artist: r.artist, count: 1, itemIdx});
      else { a.count++; if(itemIdx < a.itemIdx) a.itemIdx = itemIdx; }
    }
    if(r.kind === 'album' && startsAWord(r.album, q)){
      albums.push({type:'album', album: r.album, artist: r.artist, albumId, itemIdx});
    }
  });
  return [...artists.values()].sort((a, b) => crateCompareNames(a.artist, b.artist))
    .concat(albums.sort((a, b) => crateCompareNames(a.album, b.album) || crateCompareNames(a.artist, b.artist)))
    .slice(0, limit);
}

export function crateAlbumJumpTarget(model, albumId){
  for(let i = 0; i < model.items.length; i++){
    const it = model.items[i];
    if(it.type !== 'rec' || it.kind !== 'album' || !it.idx.length) continue;
    const t = S.tracks[it.idx[0]];
    if(!t) continue;
    if(albumKey(t) === albumId) return i;
  }
  return null;
}

// CR5 ("pull a record out"): the pull/flip/hold state machine, as a pure
// function over a pointer trace, per the README's own thresholds
// (docs/design/crate/README.md, "Gestures (CR5)") and the plan's own
// "Tests" requirement (docs/13_CRATE.md). crate/view.js's existing flip
// drag is purely vertical (e.clientY only, no horizontal tracking), so
// "moves up 24px before it moves 12px in either flip direction" reads as:
// sustained upward displacement from the pointerdown point commits to a
// pull once it reaches CRATE_PULL_UP_PX, provided it hasn't first fallen
// back by CRATE_PULL_REVERSAL_PX from its own peak -- which commits to an
// ordinary flip instead (the same read a flick-up-then-back-down, or a
// plain downward drag, already gets today).
export const CRATE_PULL_UP_PX = 24;
export const CRATE_PULL_REVERSAL_PX = 12;
export const CRATE_PULL_HOLD_MS = 450;
export const CRATE_PULL_COMMIT_FRACTION = 0.4;

// Trap: a steadily-rising drag that never crosses CRATE_PULL_UP_PX and
// never reverses by CRATE_PULL_REVERSAL_PX -- e.g. a quick, modest scroll
// flick of a few px to maybe 15-20px up -- has no way to resolve to 'pull'
// or 'flip' inside classifyCratePointerTrace() above: neither threshold is
// met, and it correctly keeps waiting (it has to, so a genuine slow pull
// still has its whole 0-24px window to commit). If the pointer is released
// before CRATE_PULL_HOLD_MS, the trace is left at 'pending' forever, which
// would read, at release, as a plain tap -- opening the record the user
// was only ever trying to scroll past. CRATE_PENDING_RELEASE_MOVE_PX
// matches the ordinary (non-front-record) flip drag's own "moved"
// threshold (3px, see crate/view.js's dragState.moved check) so the two
// gestures agree on what counts as "the user was dragging, not tapping."
export const CRATE_PENDING_RELEASE_MOVE_PX = 3;

// Pure: given the trace as it stood at pointerup, was there real movement
// that classifyCratePointerTrace() never got the chance to classify (still
// 'pending')? crate/view.js's endPullGesture() uses this to decide whether
// a 'pending' release should be treated as an aborted drag -- resolve the
// net displacement the same way a flip drag would, never open the record
// -- rather than a tap.
export function cratePendingTraceMoved(trace){
  if(!trace || trace.length < 2) return false;
  const net = trace[trace.length - 1].dy;
  return Math.abs(net) > CRATE_PENDING_RELEASE_MOVE_PX;
}

// trace: an array of samples `{dy, t}` in order, dy = displacement in CSS
// px from the pointerdown point (positive = down, negative = up), t = ms
// elapsed since pointerdown; the first sample is always {dy:0, t:0}. Pure
// and DOM-free -- the real pointer handlers in crate/view.js feed it their
// own accumulated trace on every pointermove, and a hold timer feeds it
// a synthetic trailing sample purely to carry elapsed time forward.
//
// Returns 'pull', 'flip', 'hold' once committed, or 'pending' while still
// undecided (neither threshold crossed, and the hold deadline hasn't
// passed yet).
export function classifyCratePointerTrace(trace){
  if(!trace || trace.length < 2) return 'pending';
  let peakUp = 0;
  for(let i = 1; i < trace.length; i++){
    const curUp = -trace[i].dy;
    if(curUp > peakUp) peakUp = curUp;
    if(peakUp >= CRATE_PULL_UP_PX) return 'pull';
    if((peakUp - curUp) >= CRATE_PULL_REVERSAL_PX) return 'flip';
  }
  const elapsed = trace[trace.length - 1].t;
  if(elapsed >= CRATE_PULL_HOLD_MS) return 'hold';
  return 'pending';
}

// How far (0..1) a committed pull has travelled toward release, given the
// total upward displacement from the pointerdown point and the record's
// own height in px -- >= CRATE_PULL_COMMIT_FRACTION commits the pull on
// release; below it springs back.
export function cratePullProgress(upPx, cardHeightPx){
  if(!cardHeightPx) return 0;
  return clamp(upPx / cardHeightPx, 0, 1);
}

// The pressing peek's own rise (record-art/peek.js): how much further the
// record travels than its sleeve for a pull of upPx, so it slides out of
// the top as the sleeve lifts. Grows with the pull and stops at about a
// quarter of the card, so the record never comes all the way out before
// the pull commits (the gatefold is still what opens). Pure, shared with
// the launch intro's pull to camera for the same proportion.
export const CRATE_PEEK_RISE_RATE = 0.6;
export const CRATE_PEEK_MAX_FRACTION = 0.26;
export function cratePeekRise(upPx, cardSizePx){
  if(!(upPx > 0) || !(cardSizePx > 0)) return 0;
  return Math.min(upPx * CRATE_PEEK_RISE_RATE, cardSizePx * CRATE_PEEK_MAX_FRACTION);
}

// CR14 (docs/14_CRATE_SECTIONS.md PR 2): "classify a drag as horizontal
// once |dx| > 12 and |dx| > 1.2·|dy|" — a plain, point-in-time read of the
// drag's own accumulated displacement from the pointerdown point, not a
// trace walk like classifyCratePointerTrace() above (the horizontal/
// vertical read only has to flip once per gesture — crate/view.js calls
// this on every pointermove and, once it answers true for a pointer, holds
// that answer for the rest of the gesture, the same "decide once, don't
// re-litigate mid-drag" shape the pull/flip/hold state machine already has
// for its own commit thresholds).
export const CRATE_HORIZONTAL_MIN_PX = 12;
export const CRATE_HORIZONTAL_RATIO = 1.2;
export function isHorizontalCrateDrag(dx, dy){
  const adx = Math.abs(dx), ady = Math.abs(dy);
  return adx > CRATE_HORIZONTAL_MIN_PX && adx > CRATE_HORIZONTAL_RATIO * ady;
}

// A horizontal drag commits to the next/previous section at release once
// it's travelled CRATE_SECTION_COMMIT_PX, or sooner on a fast flick
// (CRATE_SECTION_FLICK_PX in under CRATE_SECTION_FLICK_MS) — "a fast flick"
// per the spec, mirrored here as a velocity threshold rather than a second
// distance one, since a flick is a speed judgment, not a distance one.
export const CRATE_SECTION_COMMIT_PX = 50;
export const CRATE_SECTION_FLICK_PX = 18;
export const CRATE_SECTION_FLICK_MS = 150;
export function crateSectionDragCommits(dx, elapsedMs){
  const adx = Math.abs(dx);
  if(adx >= CRATE_SECTION_COMMIT_PX) return true;
  return adx >= CRATE_SECTION_FLICK_PX && elapsedMs <= CRATE_SECTION_FLICK_MS;
}
