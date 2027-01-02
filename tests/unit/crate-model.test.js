import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// crate/constants.js's CRATE_DPR reads window.devicePixelRatio at module
// load (step 2c) -- stubbed here the same way shell.test.js stubs
// window.matchMedia for util/motion.js, since there's no browser `window`
// in Node and crate/model.js imports CRATE_ALPHABET from that same file.
globalThis.window = { devicePixelRatio: 1 };

// crate/model.js's own queueSave import (for persistCrateAnchor's debounced
// save) is mocked to a no-op, the same "stop the chain at the door"
// reasoning as every other mock-heavy file in this suite, since the real
// storage/meta.js real-chains into audio/mode.js/engine.js/sundown/
// location.js/player/controls.js/player/background.js for applyPrefs().
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, {
  namedExports: { queueSave(){} },
});

const {
  ensureCrateModel, invalidateCrateModel, isNowPlayingAlbum, onPlatterLabel,
  persistCrateAnchor, crateRailJumpTarget, libraryHasGenres, crateGroupOptions, CRATE_GROUP_LABELS,
  stickerFor, stickerAriaLabel, catalogLineFor, recordPlayIdx, playedLineFor, eraTintFor, crate45ChipFor,
  classifyCratePointerTrace, CRATE_SWIPE_MS, cratePullProgress, cratePendingTraceMoved,
  CRATE_PULL_UP_PX, CRATE_PULL_REVERSAL_PX, CRATE_PULL_HOLD_MS, CRATE_PULL_COMMIT_FRACTION, CRATE_PENDING_RELEASE_MOVE_PX,
  sectionIndexAt, clampToSection, isHorizontalCrateDrag, crateSectionDragCommits,
  CRATE_HORIZONTAL_MIN_PX, CRATE_HORIZONTAL_RATIO,
  CRATE_SECTION_COMMIT_PX, CRATE_SECTION_FLICK_PX, CRATE_SECTION_FLICK_MS,
  cratePeekRise, CRATE_PEEK_RISE_RATE, CRATE_PEEK_MAX_FRACTION,
  crateAlbumJumpTarget, crateFlatAlbumOrder, crateLetterFor,
  libraryHasLabels, labelKeyFor, LABEL_BIN_MIN, OTHER_LABELS, crateLpCountFor,
  crateLatelyIds, crateLatelyStale, LATELY_WINDOW_MS, crateFlipMatches, FLIP_TO_LIMIT,
  crateDividerRecords, shuffledRecordsIdx, colourBandFor, colourHueRank, COLOUR_BW, COLOUR_PENDING, crateHidden,
} = await import('../../src/crate/model.js');
const { S } = await import('../../src/state.js');

function fakeTrack(id, overrides){
  return Object.assign({
    id, addedAt: 0, index: 0,
    tags: { title: id, artist: 'Artist', album: 'Album', albumArtist: 'Artist', track: 1, disc: 1 },
    details: { genre: '', year: 0 },
  }, overrides);
}

function resetState(overrides){
  Object.assign(S, {
    tracks: [], index: -1,
    crate: {pos: null, model: null, modelGroup: null, modelDirty: true, coldStartDone: false,
      pendingJumpKey: null, pendingJumpVariant: null, pendingJumpAlbum: null, sectionPos: {}},
    crateGroup: 'az', crateAnchor: null, albumLastPlayed: {}, crateColours: null, crateHidden: [],
  }, overrides);
}

test('libraryHasGenres: false for an empty library or one with no genre tags, true once any track has one', () => {
  resetState({ tracks: [fakeTrack('t1')] });
  assert.equal(libraryHasGenres(), false);
  resetState({ tracks: [fakeTrack('t1', { details: { genre: 'Rock', year: 0 } })] });
  assert.equal(libraryHasGenres(), true);
});

test('ensureCrateModel: one record per album, alphabetically by artist, each untagged track goes in a "loose" record', () => {
  resetState({
    tracks: [
      fakeTrack('b1', { tags: { title:'B1', artist:'Bravo', album:'Album B', albumArtist:'Bravo', track:1, disc:1 } }),
      fakeTrack('a1', { tags: { title:'A1', artist:'Alpha', album:'Album A', albumArtist:'Alpha', track:1, disc:1 } }),
      fakeTrack('u1', { tags: { title:'U1', artist:'Zed', album:'Unknown Album', albumArtist:'Zed', track:1, disc:1 } }),
    ],
  });
  const model = ensureCrateModel();
  const records = model.items.filter(it => it.type === 'rec');
  assert.equal(records.length, 3);
  // Alpha before Bravo before the loose "Zed" pseudo-record's own letter
  // group -- all three are single-letter groups here (no dividers, since
  // there are far fewer than 20 albums), so plain artist order holds
  assert.deepEqual(records.map(r => r.artist), ['Alpha', 'Bravo', 'Zed']);
  assert.equal(records[2].kind, 'loose');
});

// LB8 (docs/36A_LIBRARY_AND_LAUNCH.md decision 9): "no album tag *and*
// no artist tag" never builds a pretend record -- a loose track with a
// real artist tag still does (the 'Zed' case just above, unchanged).
test('ensureCrateModel: a file with neither an album nor an artist tag never becomes a record', () => {
  resetState({
    tracks: [
      fakeTrack('a1', { tags: { title:'A1', artist:'Alpha', album:'Album A', albumArtist:'Alpha', track:1, disc:1 } }),
      fakeTrack('u1', { tags: { title:'U1', artist:'Unknown Artist', album:'Unknown Album', albumArtist:'Unknown Artist', track:1, disc:1 } }),
      fakeTrack('u2', { tags: { title:'U2', artist:'Unknown Artist', album:'Unknown Album', albumArtist:'Unknown Artist', track:1, disc:1 } }),
    ],
  });
  const model = ensureCrateModel();
  const records = model.items.filter(it => it.type === 'rec');
  assert.equal(records.length, 1, 'only the one real album -- the two untagged tracks form no record at all');
  assert.equal(records[0].artist, 'Alpha');
});

// A file with a real album tag but no artist tag is a different case --
// decision 9's exclusion is specifically "album AND artist" both
// missing, so this one still becomes a real album record (with 'Unknown
// Artist' as its own artist, same as today).
test('ensureCrateModel: a file with an album tag but no artist tag still becomes a record', () => {
  resetState({
    tracks: [
      fakeTrack('n1', { tags: { title:'N1', artist:'Unknown Artist', album:'No Artist Album', albumArtist:'Unknown Artist', track:1, disc:1 } }),
    ],
  });
  const model = ensureCrateModel();
  const records = model.items.filter(it => it.type === 'rec');
  assert.equal(records.length, 1);
  assert.equal(records[0].kind, 'album');
  assert.equal(records[0].artist, 'Unknown Artist');
});

test('ensureCrateModel: rebuilds only when the group changes or invalidateCrateModel() was called, and re-resolves S.crate.pos from the anchor afterward', () => {
  resetState({ tracks: [fakeTrack('a1')] });
  const first = ensureCrateModel();
  S.crate.pos = 5;   // pretend the user scrolled
  const second = ensureCrateModel();
  assert.equal(second, first, 'same model instance, no dirty flag and same group -- no rebuild');
  assert.equal(S.crate.pos, 5, 'pos is untouched when nothing rebuilds');
  invalidateCrateModel();
  ensureCrateModel();
  assert.equal(S.crate.pos, null, 'a real rebuild resets pos for the caller to re-resolve from the anchor');
});

test('isNowPlayingAlbum: true only for the record containing S.index, never for a divider', () => {
  resetState({ tracks: [fakeTrack('a1'), fakeTrack('a2')], index: 1 });
  const rec = { type: 'rec', idx: [0, 1] };
  const div = { type: 'div', idx: [0, 1] };
  assert.equal(isNowPlayingAlbum(rec), true);
  assert.equal(isNowPlayingAlbum(div), false);
  S.index = -1;
  assert.equal(isNowPlayingAlbum(rec), false);
});

test('crateRailJumpTarget: lands on the first record after a divider, falling back to the divider itself if none follows', () => {
  const model = {
    items: [
      { type: 'div', label: 'A' },
      { type: 'rec', album: 'First A album' },
      { type: 'div', label: 'B' },   // nothing after this one
    ],
    jumpIndex: new Map([['key:A', 0], ['key:B', 2]]),
  };
  assert.equal(crateRailJumpTarget(model, 'A'), 1);
  assert.equal(crateRailJumpTarget(model, 'B'), 2);
  assert.equal(crateRailJumpTarget(model, 'Z'), null);
});

test('persistCrateAnchor: records the album id (or clears it for null) and debounces a save', async () => {
  resetState({});
  persistCrateAnchor({ albumId: 'album:alpha' });
  assert.equal(S.crateAnchor, 'album:alpha');
  persistCrateAnchor(null);
  assert.equal(S.crateAnchor, null);
});

// CR2 (docs/13_CRATE.md) point 6: "model tests for both bins (membership,
// order, hidden when empty), artist-divider thresholds, and the
// double-listing of a new record."

const DAY_MS = 24 * 3600 * 1000;

test('ensureCrateModel: New arrivals bin holds records added within 14 days, newest first, and is absent when nothing qualifies', () => {
  const now = Date.now();
  resetState({
    tracks: [
      fakeTrack('old1', { addedAt: now - 30 * DAY_MS,
        tags: { title:'Old1', artist:'Oldie', album:'Old Album', albumArtist:'Oldie', track:1, disc:1 } }),
      fakeTrack('new1', { addedAt: now - 10 * DAY_MS,
        tags: { title:'New1', artist:'Newish', album:'Newer Album', albumArtist:'Newish', track:1, disc:1 } }),
      fakeTrack('new2', { addedAt: now - 1 * DAY_MS,
        tags: { title:'New2', artist:'Newest', album:'Newest Album', albumArtist:'Newest', track:1, disc:1 } }),
    ],
  });
  const model = ensureCrateModel();
  const bin = model.items.find(it => it.type === 'div' && it.kind === 'bin' && it.key === 'new');
  assert.ok(bin, 'New arrivals bin exists when something qualifies');
  const binIdx = model.items.indexOf(bin);
  // the two records right after the bin divider are the qualifying ones,
  // newest added first
  assert.equal(model.items[binIdx + 1].album, 'Newest Album');
  assert.equal(model.items[binIdx + 2].album, 'Newer Album');
  // CR14 (docs/14_CRATE_SECTIONS.md PR 2): the bin is its own trailing
  // section, after the whole az letter run -- not at the very front any more.
  const azSection = model.sections.find(s => s.key === 'az');
  assert.ok(azSection, 'az section exists');
  assert.equal(binIdx, azSection.end, 'the bin sits right after the az letter run ends');
  const binSection = model.sections.find(s => s.key === 'new');
  assert.ok(binSection, 'the bin has its own section');
  assert.equal(binSection.start, binIdx);

  // nothing within the window -> no bin at all
  resetState({
    tracks: [fakeTrack('old1', { addedAt: now - 30 * DAY_MS })],
  });
  const empty = ensureCrateModel();
  assert.equal(empty.items.some(it => it.type === 'div' && it.key === 'new'), false);
});

test('ensureCrateModel: Staff picks bin holds MizikiSocial\'s pins in pin-rank order, and is absent with no pins', () => {
  resetState({
    tracks: [
      fakeTrack('p1', { tags: { title:'P1', artist:'PicksArtist', album:'Picked Second', albumArtist:'PicksArtist', track:1, disc:1 } }),
      fakeTrack('p2', { tags: { title:'P2', artist:'PicksArtist', album:'Picked First', albumArtist:'PicksArtist', track:1, disc:1 } }),
      fakeTrack('p3', { tags: { title:'P3', artist:'PicksArtist', album:'Not Picked', albumArtist:'PicksArtist', track:1, disc:1 } }),
    ],
  });
  const firstPass = ensureCrateModel();
  const pickedSecondId = firstPass.items.find(it => it.type === 'rec' && it.album === 'Picked Second').albumId;
  const pickedFirstId = firstPass.items.find(it => it.type === 'rec' && it.album === 'Picked First').albumId;

  globalThis.MizikiSocial = { getPins: () => [pickedFirstId, pickedSecondId] };
  try{
    invalidateCrateModel();
    const model = ensureCrateModel();
    const bin = model.items.find(it => it.type === 'div' && it.kind === 'bin' && it.key === 'picks');
    assert.ok(bin, 'Staff picks bin exists once there are pins');
    const binIdx = model.items.indexOf(bin);
    // CR14 (docs/14_CRATE_SECTIONS.md PR 2): bins are their own trailing
    // sections after the az letter run, in order new/sealed/picks -- none of
    // the earlier bins qualify here, so Staff picks is the first bin section,
    // right after az ends.
    const azSection = model.sections.find(s => s.key === 'az');
    assert.ok(azSection, 'az section exists');
    assert.equal(binIdx, azSection.end, 'Staff picks sits right after the az letter run ends (no earlier bins qualify)');
    assert.equal(model.items[binIdx + 1].album, 'Picked First', 'pin-rank order, not library order');
    assert.equal(model.items[binIdx + 2].album, 'Picked Second');
  } finally {
    delete globalThis.MizikiSocial;
  }

  invalidateCrateModel();
  const noPins = ensureCrateModel();
  assert.equal(noPins.items.some(it => it.type === 'div' && it.key === 'picks'), false, 'hidden with no pins');
});

test('ensureCrateModel: a record inside a bin is double-listed -- it also appears under its own letter, and byAlbumId resolves there, not inside the bin', () => {
  const now = Date.now();
  resetState({
    tracks: [
      fakeTrack('n1', { addedAt: now - 1 * DAY_MS,
        tags: { title:'N1', artist:'Newbie', album:'Fresh Pressing', albumArtist:'Newbie', track:1, disc:1 } }),
    ],
  });
  const model = ensureCrateModel();
  const recIndices = model.items
    .map((it, i) => (it.type === 'rec' && it.album === 'Fresh Pressing') ? i : -1)
    .filter(i => i >= 0);
  assert.equal(recIndices.length, 2, 'the same record appears once in the New arrivals bin and once under its letter');
  const albumId = model.items[recIndices[0]].albumId;
  const binDividerIdx = model.items.findIndex(it => it.type === 'div' && it.kind === 'bin' && it.key === 'new');
  const binCopyIdx = binDividerIdx + 1;   // the bin has exactly one record here
  assert.ok(recIndices.includes(binCopyIdx), 'one copy sits right after the bin divider');
  const alphabeticalIdx = recIndices.find(i => i !== binCopyIdx);
  // byAlbumId must resolve to the alphabetical copy, never the bin's own
  assert.equal(model.byAlbumId.get(albumId), alphabeticalIdx, 'not the bin copy');
  assert.notEqual(model.byAlbumId.get(albumId), binCopyIdx);
});

// LB5 (docs/36A_LIBRARY_AND_LAUNCH.md decision 12): "the artist-divider
// card that pokes up behind the record like a tab... goes" — an artist
// with several records no longer gets its own type:'div' item at all; the
// current letter/artist instead lives in crate/view.js's own line under
// the sort chip (crateLetterFor(), below), read straight off each record.
test('ensureCrateModel: an artist with several records gets no divider of its own (LB5 removed the artist-divider card)', () => {
  resetState({
    tracks: [
      fakeTrack('m1', { tags: { title:'M1', artist:'Many Albums', album:'Many A', albumArtist:'Many Albums', track:1, disc:1 } }),
      fakeTrack('m2', { tags: { title:'M2', artist:'Many Albums', album:'Many B', albumArtist:'Many Albums', track:1, disc:1 } }),
      fakeTrack('m3', { tags: { title:'M3', artist:'Many Albums', album:'Many C', albumArtist:'Many Albums', track:1, disc:1 } }),
      fakeTrack('f1', { tags: { title:'F1', artist:'Few Albums', album:'Few A', albumArtist:'Few Albums', track:1, disc:1 } }),
      fakeTrack('f2', { tags: { title:'F2', artist:'Few Albums', album:'Few B', albumArtist:'Few Albums', track:1, disc:1 } }),
    ],
  });
  const model = ensureCrateModel();
  const artistDividers = model.items.filter(it => it.type === 'div' && it.kind === 'artist');
  assert.equal(artistDividers.length, 0, 'no artist-kind divider is ever created any more');
  // the records themselves are untouched -- still every album, in order.
  assert.deepEqual(model.items.filter(it => it.type === 'rec').map(it => it.album),
    ['Few A', 'Few B', 'Many A', 'Many B', 'Many C']);
});

test('crateLetterFor: the A-Z letter a given artist files under', () => {
  assert.equal(crateLetterFor('Many Albums'), 'M');
  assert.equal(crateLetterFor('the Few'), 'F', 'a leading article is stripped before taking the first letter');
  assert.equal(crateLetterFor('Unknown Artist'), '?');
  assert.equal(crateLetterFor('123 Band'), '#', 'a non-letter first character files under #');
});

// CR3 (docs/13_CRATE.md) point 4: "stickerFor priority (a sealed hi-res new
// record shows only SEALED; a played hi-res record shows 24/96; a plain
// lossless record shows nothing); the catalog line's fallback."

const HIRES_META = {lossless:true, bits:24, rate:96000};
const LOSSLESS_META = {lossless:true, bits:16, rate:44100};

test('stickerFor: a sealed hi-res new record shows only SEALED', () => {
  resetState({ tracks: [fakeTrack('h1', { meta: HIRES_META })] });
  const record = {type:'rec', idx:[0], albumId:'alb1', addedAt: Date.now() - 1 * DAY_MS};
  assert.deepEqual(stickerFor(record, true), {kind:'sealed', addedAt: record.addedAt});
});

test('stickerFor: a played (not new, not sealed) hi-res record shows 24/96', () => {
  resetState({ tracks: [fakeTrack('h1', { meta: HIRES_META })] });
  const record = {type:'rec', idx:[0], albumId:'alb1', addedAt: Date.now() - 60 * DAY_MS};
  assert.deepEqual(stickerFor(record, false), {kind:'hires', bits:24, rate:96000});
});

test('stickerFor: a plain lossless record (not new, no metal earned) shows nothing', () => {
  resetState({ tracks: [fakeTrack('l1', { meta: LOSSLESS_META })], metalEligibleSessions: {} });
  const record = {type:'rec', idx:[0], albumId:'alb1', addedAt: Date.now() - 60 * DAY_MS};
  assert.equal(stickerFor(record, false), null);
});

test('stickerFor: an earned metal shows once nothing higher-priority applies', () => {
  resetState({ tracks: [fakeTrack('l1', { meta: LOSSLESS_META })],
    metalEligibleSessions: { alb1: 25 } });   // crosses the gold threshold (25 sessions)
  const record = {type:'rec', idx:[0], albumId:'alb1', addedAt: Date.now() - 60 * DAY_MS};
  assert.deepEqual(stickerFor(record, false), {kind:'metal', metal:'gold'});
});

// AC6 (docs/39_ACCESSIBILITY.md, finding 10): the 8px sticker's own bare
// text ("New", a count, "24/96") reads out of context on a VoiceOver
// swipe -- stickerAriaLabel() is what crate/view.js's buildStickerEl()
// sets as the element's own aria-label instead (the metal kind keeps its
// own aria-label, a colour name, set directly in view.js).
test('stickerAriaLabel: new reads as a full phrase', () => {
  assert.equal(stickerAriaLabel({kind:'new'}), 'New arrival');
});

test('stickerAriaLabel: friends pluralizes correctly at the edges', () => {
  assert.equal(stickerAriaLabel({kind:'friends', count:1}), '1 friend has this');
  assert.equal(stickerAriaLabel({kind:'friends', count:3}), '3 friends have this');
  assert.equal(stickerAriaLabel({kind:'friends'}), '1 friend has this');
});

test('stickerAriaLabel: hires spells out bit depth and sample rate', () => {
  assert.equal(stickerAriaLabel({kind:'hires', bits:24, rate:96000}), 'Hi-res, 24-bit, 96 kHz');
});

test('stickerAriaLabel: metal and sealed (handled elsewhere) and null get no label', () => {
  assert.equal(stickerAriaLabel({kind:'metal', metal:'gold'}), null);
  assert.equal(stickerAriaLabel({kind:'sealed'}), null);
  assert.equal(stickerAriaLabel(null), null);
});

// LB5 (docs/36A_LIBRARY_AND_LAUNCH.md decision 12): sentence case, not
// caps — "7″ single · Rock · 1964 · 2 tracks".
test('catalogLineFor: label + catalog number present, with the duration', () => {
  const record = {label:'ABC Records', catalog:'ABC-123', year:1999, trackCount:10, durationSec: 41*60 + 12};
  assert.equal(catalogLineFor(record), 'ABC Records · ABC-123 · 1999 · 10 tracks · 41:12');
});

test('catalogLineFor: falls back to genre/year/track-count, with no duration, once label and catalog are both empty', () => {
  const record = {label:'', catalog:'', genre:'Rock', year:1998, trackCount:10, durationSec: 2472};
  assert.equal(catalogLineFor(record), 'Rock · 1998 · 10 tracks');
});

// CL2 (docs/68_CRATE_IDEAS.md): double LPs say so on the catalog line
function lpRecord(id, tracks){
  resetState({ tracks: tracks.map((t, k) => fakeTrack(id + k, Object.assign({ duration: t.dur,
    tags: { title: id + k, artist: 'A', album: id, albumArtist: 'A', track: k + 1, disc: t.disc || 1 } }, {}))) });
  return {type:'rec', kind:'album', albumId: id, idx: tracks.map((_, k) => k), label:'Warp', catalog:'',
    year:2001, trackCount: tracks.length, durationSec: tracks.reduce((s, t) => s + t.dur, 0)};
}

test('CL2: a tagged two-disc album counts as 2 LP and its catalog line says so first', () => {
  const r = lpRecord('two', [1,1,1,1,2,2,2,2].map(disc => ({dur: 8 * 60, disc})));
  assert.equal(crateLpCountFor(r), 2);
  assert.match(catalogLineFor(r), /^2 LP · Warp · 2001/);
});

test('CL2: a long single disc the gatefold splits over two LPs counts as 2 LP too', () => {
  const r = lpRecord('long', Array.from({length: 12}, () => ({dur: 6 * 60})));
  assert.equal(crateLpCountFor(r), 2);
});

test('CL2: an ordinary LP, a 45 and loose tracks stay at 1', () => {
  const lp = lpRecord('one', Array.from({length: 8}, () => ({dur: 4 * 60})));
  assert.equal(crateLpCountFor(lp), 1);
  assert.doesNotMatch(catalogLineFor(lp), /LP/);
  const single = lpRecord('single', [{dur:180},{dur:170}]);
  assert.equal(crateLpCountFor(single), 1);
  assert.match(catalogLineFor(single), /^7″ single/);
  assert.equal(crateLpCountFor({kind:'loose', idx:[0, 1]}), 1);
  assert.equal(crateLpCountFor(null), 1);
});

// CR4 (docs/13_CRATE.md): "a third crate order, DECADE... sorted by year,
// with a divider per decade... Pre-1950 shares the 1950s row; undated
// records sit last under 'Undated'."

test('ensureCrateModel (decade): groups by decade in chronological order, pre-1950 under 1950s, undated last', () => {
  resetState({
    crateGroup: 'decade',
    tracks: [
      fakeTrack('d1', { tags: { title:'D1', artist:'Nineties Band', album:'Nineties Album', albumArtist:'Nineties Band', track:1, disc:1 }, details: { genre:'', year: 1995 } }),
      fakeTrack('d2', { tags: { title:'D2', artist:'Old Timer', album:'Old Album', albumArtist:'Old Timer', track:1, disc:1 }, details: { genre:'', year: 1932 } }),
      fakeTrack('d3', { tags: { title:'D3', artist:'No Year', album:'Mystery Album', albumArtist:'No Year', track:1, disc:1 }, details: { genre:'', year: 0 } }),
      fakeTrack('d4', { tags: { title:'D4', artist:'Fifties Act', album:'Fifties Album', albumArtist:'Fifties Act', track:1, disc:1 }, details: { genre:'', year: 1955 } }),
    ],
  });
  const model = ensureCrateModel();
  const dividers = model.items.filter(it => it.type === 'div' && it.kind === 'decade');
  assert.deepEqual(dividers.map(d => d.label), ['1950s', '1990s', 'Undated']);
  // the 1932 and 1955 records share the one 1950s divider, in real-year order
  const d1950 = dividers[0];
  const d1950Idx = model.items.indexOf(d1950);
  assert.equal(model.items[d1950Idx + 1].album, 'Old Album');
  assert.equal(model.items[d1950Idx + 2].album, 'Fifties Album');
  assert.equal(model.group, 'decade');
});

test('eraTintFor: three tints for a decade the README\'s table covers, null for undated or an unlisted decade', () => {
  assert.deepEqual(eraTintFor('1970s'), ['#676232', '#B68A3A', '#754734']);
  assert.equal(eraTintFor('undated'), null);
  assert.equal(eraTintFor('1940s'), null);
});

test('playedLineFor: empty until the album has at least one qualifying session, then names the count and last-spun day', () => {
  resetState({ sessionCounts: {}, albumLastPlayed: {} });
  const record = {albumId:'alb1'};
  assert.equal(playedLineFor(record), '');
  S.sessionCounts.alb1 = 12;
  S.albumLastPlayed.alb1 = Date.now() - 2 * DAY_MS;
  const line = playedLineFor(record);
  assert.ok(line.startsWith('PLAYED 12 TIMES · LAST SPUN '), line);
});

// CR5 ("pull a record out"): the pull/flip/hold state machine, as a pure
// function over a pointer trace, per docs/design/crate/README.md's own
// thresholds and docs/13_CRATE.md's "Tests" requirement for CR5.
test('classifyCratePointerTrace: no movement yet, or only the pointerdown sample, is pending', () => {
  assert.equal(classifyCratePointerTrace([]), 'pending');
  assert.equal(classifyCratePointerTrace([{dy:0, t:0}]), 'pending');
  assert.equal(classifyCratePointerTrace([{dy:0, t:0}, {dy:-3, t:20}]), 'pending');
});

test('classifyCratePointerTrace: sustained upward movement past the threshold, with no reversal, commits to pull', () => {
  const trace = [{dy:0, t:0}, {dy:-8, t:60}, {dy:-16, t:120}, {dy:-(CRATE_PULL_UP_PX), t:180}];
  assert.equal(classifyCratePointerTrace(trace), 'pull');
});

// MO1 (docs/85_MOTION.md): the same 24px up, quick or slow
test('classifyCratePointerTrace: 24px up within CRATE_SWIPE_MS is a swipe that flips on; slower is a pull', () => {
  const up = ms => [{dy:0, t:0}, {dy:-10, t:ms / 2}, {dy:-26, t:ms}];
  assert.equal(classifyCratePointerTrace(up(60)), 'flip');
  assert.equal(classifyCratePointerTrace(up(CRATE_SWIPE_MS)), 'flip');
  assert.equal(classifyCratePointerTrace(up(CRATE_SWIPE_MS + 1)), 'pull');
  assert.equal(classifyCratePointerTrace(up(300)), 'pull');
});

test('classifyCratePointerTrace: a pull that speeds up after it has begun stays a pull', () => {
  assert.equal(classifyCratePointerTrace([{dy:0, t:0}, {dy:-4, t:120}, {dy:-60, t:180}]), 'pull');
});

test('classifyCratePointerTrace: a flick up that reverses back down past the threshold is a flip, never a pull', () => {
  const peakUp = CRATE_PULL_UP_PX - 1; // never actually reaches the pull threshold
  const trace = [
    {dy:0, t:0}, {dy:-peakUp, t:30},
    {dy:-(peakUp - CRATE_PULL_REVERSAL_PX), t:60}, // reversed by exactly the threshold
  ];
  assert.equal(classifyCratePointerTrace(trace), 'flip');
});

test('classifyCratePointerTrace: a flick up near the pull threshold that then drops back commits to flip, not pull', () => {
  // peaks at one px short of the pull threshold, then falls back by the
  // reversal threshold -- this must read as flip even though it got close
  // to a pull, since it never actually crossed 24px up.
  const peakUp = CRATE_PULL_UP_PX - 1;
  const trace = [{dy:0, t:0}, {dy:-peakUp, t:20}, {dy:-(peakUp - CRATE_PULL_REVERSAL_PX), t:40}];
  assert.equal(classifyCratePointerTrace(trace), 'flip');
});

test('classifyCratePointerTrace: a plain downward drag past the reversal threshold is a flip', () => {
  const trace = [{dy:0, t:0}, {dy:6, t:20}, {dy:CRATE_PULL_REVERSAL_PX, t:40}];
  assert.equal(classifyCratePointerTrace(trace), 'flip');
});

test('classifyCratePointerTrace: small jitter under every threshold stays pending until the hold deadline, then reads as hold', () => {
  const jitter = [{dy:0, t:0}, {dy:-2, t:100}, {dy:1, t:200}, {dy:-3, t:300}];
  assert.equal(classifyCratePointerTrace(jitter), 'pending');
  const held = jitter.concat([{dy:-2, t: CRATE_PULL_HOLD_MS + 1}]);
  assert.equal(classifyCratePointerTrace(held), 'hold');
});

test('classifyCratePointerTrace: pull wins the instant the trace crosses 24px up, even if a later sample in the same array moves back down', () => {
  // classify scans in order and returns as soon as a threshold is crossed,
  // so a trace that keeps going after the pull commits (as the real one
  // would, mid-lift) must not retroactively read as a flip.
  const trace = [
    {dy:0, t:0}, {dy:-CRATE_PULL_UP_PX, t:160}, {dy:-(CRATE_PULL_UP_PX + 20), t:200}, {dy:-(CRATE_PULL_UP_PX - 5), t:240},
  ];
  assert.equal(classifyCratePointerTrace(trace), 'pull');
});

test('cratePendingTraceMoved: a steadily-rising drag under every threshold (the "pops open the record" bug) reads as real movement', () => {
  // The exact shape that used to fall through to a tap-opens-the-record
  // read: a quick, modest upward flick that never reaches CRATE_PULL_UP_PX
  // and never reverses, so classifyCratePointerTrace() is still (correctly)
  // 'pending' when the pointer lets go.
  const trace = [{dy:0, t:0}, {dy:-8, t:20}, {dy:-16, t:40}];
  assert.equal(classifyCratePointerTrace(trace), 'pending');
  assert.equal(cratePendingTraceMoved(trace), true);
});

test('cratePendingTraceMoved: a plain tap (no movement, or movement at/under the threshold) reads as no real movement', () => {
  assert.equal(cratePendingTraceMoved([]), false);
  assert.equal(cratePendingTraceMoved([{dy:0, t:0}]), false);
  assert.equal(cratePendingTraceMoved([{dy:0, t:0}, {dy:CRATE_PENDING_RELEASE_MOVE_PX, t:50}]), false);
  assert.equal(cratePendingTraceMoved([{dy:0, t:0}, {dy:-CRATE_PENDING_RELEASE_MOVE_PX, t:50}]), false);
  assert.equal(cratePendingTraceMoved([{dy:0, t:0}, {dy:CRATE_PENDING_RELEASE_MOVE_PX + 1, t:50}]), true);
});

test('cratePullProgress: 0 with no card height or no lift, 1 once the lift reaches the card\'s own height', () => {
  assert.equal(cratePullProgress(50, 0), 0);
  assert.equal(cratePullProgress(0, 278), 0);
  assert.equal(cratePullProgress(278, 278), 1);
  assert.equal(cratePullProgress(278 * CRATE_PULL_COMMIT_FRACTION, 278), CRATE_PULL_COMMIT_FRACTION);
  // never goes negative or past 1 for an out-of-range input
  assert.equal(cratePullProgress(-10, 278), 0);
  assert.equal(cratePullProgress(1000, 278), 1);
});

test('crateGroupOptions offers A–Z, Genre and Decade when genres exist (FT3)', () => {
  assert.deepEqual(crateGroupOptions(true, false), ['az', 'genre', 'decade', 'colour']);
});

test('crateGroupOptions leaves Genre out when the library has no genre tags (FT3)', () => {
  assert.deepEqual(crateGroupOptions(false, false), ['az', 'decade', 'colour']);
});

test('CL1: crateGroupOptions adds Label once any file has a label', () => {
  assert.deepEqual(crateGroupOptions(true, true), ['az', 'genre', 'decade', 'label', 'colour']);
  assert.deepEqual(crateGroupOptions(false, true), ['az', 'decade', 'label', 'colour']);
});

test('CRATE_GROUP_LABELS covers every crate grouping', () => {
  assert.deepEqual(Object.keys(CRATE_GROUP_LABELS).sort(), ['az', 'colour', 'decade', 'genre', 'label']);
  assert.equal(CRATE_GROUP_LABELS.label, 'Label');
});

test('CL1: labelKeyFor treats one label\'s spellings as one', () => {
  assert.equal(labelKeyFor('Blue Note'), labelKeyFor('Blue Note Records'));
  assert.equal(labelKeyFor('blue note'), labelKeyFor('BLUE  NOTE'));
  assert.equal(labelKeyFor('Warp Records Ltd.'), labelKeyFor('Warp'));
  assert.equal(labelKeyFor('Def Jam Recordings'), labelKeyFor('Def Jam'));
  assert.notEqual(labelKeyFor('Blue Note'), labelKeyFor('Blue Notes'));
  assert.equal(labelKeyFor(''), '');
  assert.equal(labelKeyFor(null), '');
});

test('CL1: libraryHasLabels', () => {
  resetState({ tracks: [fakeTrack('t1')] });
  assert.equal(libraryHasLabels(), false);
  resetState({ tracks: [fakeTrack('t1', { details: { genre: '', year: 0, label: 'Warp' } })] });
  assert.equal(libraryHasLabels(), true);
});

test('CL1: label sort gives a section per label with 3+ records, then Other labels last', () => {
  const rec = (id, artist, label) => fakeTrack(id, {
    tags: { title: id, artist, album: 'Album ' + id, albumArtist: artist, track: 1, disc: 1 },
    details: { genre: '', year: 2000, label } });
  resetState({
    tracks: [
      rec('w1', 'Aphex', 'Warp Records'), rec('w2', 'Boards', 'Warp'), rec('w3', 'Squarepusher', 'Warp'),
      rec('b1', 'Coltrane', 'Blue Note'), rec('b2', 'Monk', 'Blue Note Records'), rec('b3', 'Shorter', 'Blue Note'),
      rec('e1', 'Jarrett', 'ECM'), rec('e2', 'Garbarek', 'ECM'),
      rec('n1', 'Nobody', ''),
    ],
    crateGroup: 'label',
  });
  const model = ensureCrateModel();
  assertSectionsCoverEveryItem(model);
  assert.deepEqual(model.sections.map(s => s.label), ['Blue Note', 'Warp', OTHER_LABELS]);
  assert.ok(model.sections.every(s => s.key.startsWith('label:')));
  const divs = model.items.filter(it => it.type === 'div');
  assert.ok(divs.every(d => d.kind === 'label'));
  assert.match(divs[0].meta, /^3 ALBUMS/);
  // ECM has 2 (< LABEL_BIN_MIN) and the unlabelled one joins it under Other labels
  const other = model.sections[2];
  const otherArtists = model.items.slice(other.start, other.end).filter(it => it.type === 'rec').map(r => r.artist);
  assert.deepEqual(otherArtists, ['Garbarek', 'Jarrett', 'Nobody']);
  assert.equal(LABEL_BIN_MIN, 3);
  assert.equal(model.railEntries[model.railEntries.length - 1].label, '…');
});

// CR14 (docs/14_CRATE_SECTIONS.md PR 2): `model.sections` -- one side-by-side
// crate per span over `items`, covering every item exactly once with no gaps.

function assertSectionsCoverEveryItem(model){
  assert.ok(model.sections.length > 0, 'at least one section');
  assert.equal(model.sections[0].start, 0, 'the first section starts at item 0');
  assert.equal(model.sections[model.sections.length - 1].end, model.items.length,
    'the last section ends exactly at the end of items');
  for(let i = 1; i < model.sections.length; i++){
    assert.equal(model.sections[i].start, model.sections[i - 1].end,
      'section ' + i + ' starts exactly where the previous one ends -- no gap, no overlap');
  }
}

// CL6 (docs/68_CRATE_IDEAS.md): Colour order
test('CL6: colour bands run red to violet round the hue circle, greys are black & white', () => {
  const at = h => colourBandFor({h, s: 0.6, l: 0.5});
  assert.deepEqual([350, 10, 20, 50, 100, 200, 300, 340].map(at),
    ['Red', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Violet', 'Violet']);
  assert.equal(colourBandFor(0), COLOUR_BW, 'no real colour');
  assert.equal(colourBandFor({h: 200, s: 0.05, l: 0.5}), COLOUR_BW);
  assert.equal(colourBandFor(undefined), COLOUR_PENDING, 'not sampled yet');
  assert.ok(colourHueRank(350) < colourHueRank(10) && colourHueRank(10) < colourHueRank(300));
});

test('CL6: the colour crate has a section per band in order, light to dark inside one', () => {
  const rec = (id, artist) => fakeTrack(id, { tags: { title: id, artist, album: 'Album ' + artist, albumArtist: artist, track: 1, disc: 1 } });
  resetState({ crateGroup: 'colour', tracks: [rec('b', 'Blu'), rec('r1', 'Rosa'), rec('r2', 'Rubi'), rec('g', 'Grey'), rec('n', 'New')] });
  let model = ensureCrateModel();
  assert.deepEqual(model.sections.map(x => x.label), [COLOUR_PENDING], 'nothing sampled: one waiting section');
  const idOf = artist => model.items.find(it => it.type === 'rec' && it.artist === artist).albumId;
  S.crateColours = { [idOf('Blu')]: {h: 210, s: 0.5, l: 0.4}, [idOf('Rosa')]: {h: 0, s: 0.7, l: 0.3},
    [idOf('Rubi')]: {h: 0, s: 0.7, l: 0.6}, [idOf('Grey')]: 0 };
  S.crate.modelDirty = true;
  model = ensureCrateModel();
  assertSectionsCoverEveryItem(model);
  assert.deepEqual(model.sections.map(x => x.label), ['Red', 'Blue', COLOUR_BW, COLOUR_PENDING]);
  assert.ok(model.sections.every(x => x.key.startsWith('colour:')));
  const red = model.sections[0];
  assert.deepEqual(model.items.slice(red.start + 1, red.end).map(r => r.artist), ['Rubi', 'Rosa'], 'lighter first');
  assert.equal(model.items[red.start].kind, 'colour');
  assert.equal(model.items[red.start].swatch, model.sections[0].swatch);
  assert.ok(model.sections[0].swatch);
});

// CL5 (docs/68_CRATE_IDEAS.md): Shuffle a bin
test('CL5: a divider heads the records up to the next divider, and Shuffle keeps each record whole', () => {
  const rec = (id, artist, genre, track) => fakeTrack(id, { details: { genre, year: 0 },
    tags: { title: id, artist, album: 'Album ' + artist, albumArtist: artist, track, disc: 1 } });
  resetState({ crateGroup: 'genre', tracks: [
    rec('a1', 'Ann', 'Jazz', 1), rec('a2', 'Ann', 'Jazz', 2), rec('b1', 'Ben', 'Jazz', 1),
    rec('c1', 'Cy', 'Jazz', 1), rec('r1', 'Rox', 'Rock', 1),
  ] });
  const model = ensureCrateModel();
  const jazzDiv = model.items.findIndex(it => it.type === 'div' && it.label === 'Jazz');
  const recs = crateDividerRecords(model, jazzDiv);
  assert.deepEqual(recs.map(r => r.artist), ['Ann', 'Ben', 'Cy']);
  assert.deepEqual(crateDividerRecords(model, model.items.findIndex(it => it.type === 'rec')), [], 'only a divider heads records');
  // rand() = 0 every time turns [Ann, Ben, Cy] into [Ben, Cy, Ann]
  const order = shuffledRecordsIdx(recs, () => 0).map(i => S.tracks[i].id);
  assert.deepEqual(order, ['b1', 'c1', 'a1', 'a2'], "Ann's two tracks stay together, in order");
  const again = shuffledRecordsIdx(recs).map(i => S.tracks[i].id);
  assert.deepEqual([...again].sort(), ['a1', 'a2', 'b1', 'c1']);
  assert.ok(again.indexOf('a2') === again.indexOf('a1') + 1);
});

// CL4 (docs/68_CRATE_IDEAS.md): Flip to
function flipLibrary(){
  const rec = (id, artist, album) => fakeTrack(id, {
    tags: { title: id, artist, album, albumArtist: artist, track: 1, disc: 1 } });
  resetState({ tracks: [
    rec('s1', 'Tyshawn Sorey', 'Pillars'), rec('s2', 'Tyshawn Sorey', 'Alloy'), rec('s3', 'Tyshawn Sorey', 'Continuing'),
    rec('o1', 'Ade Okonkwo', 'Sorrow Songs'), rec('m1', 'Mara Ellis', 'Sorcery'),
    rec('b1', 'Björk', 'Homogenic'), rec('x1', 'Resort Club', 'Missorted'),
  ] });
  return ensureCrateModel();
}

test('CL4: Flip to matches the start of any word, artists first, then albums', () => {
  const model = flipLibrary();
  const m = crateFlipMatches(model, 'sor');
  assert.deepEqual(m.map(x => x.type === 'artist' ? 'artist:' + x.artist : 'album:' + x.album),
    ['artist:Tyshawn Sorey', 'album:Sorcery', 'album:Sorrow Songs']);
  assert.equal(m[0].count, 3);
  // the artist lands on their first record in the crate's order
  const first = model.items.findIndex(it => it.type === 'rec' && it.artist === 'Tyshawn Sorey');
  assert.equal(m[0].itemIdx, first);
  assert.equal(model.items[m[1].itemIdx].album, 'Sorcery');
  // "Resort" and "Missorted" only contain it, so they don't count
  assert.ok(!m.some(x => x.artist === 'Resort Club'));
});

test('CL4: Flip to ignores case and accents, and gives nothing for an empty query', () => {
  const model = flipLibrary();
  assert.equal(crateFlipMatches(model, 'BJO')[0].artist, 'Björk');
  assert.deepEqual(crateFlipMatches(model, '   '), []);
  assert.deepEqual(crateFlipMatches(null, 'sor'), []);
});

test('CL4: Flip to stops at eight results', () => {
  resetState({ tracks: Array.from({length: 12}, (_, k) => fakeTrack('t' + k, {
    tags: { title: 't' + k, artist: 'Band ' + k, album: 'Blue ' + k, albumArtist: 'Band ' + k, track: 1, disc: 1 } })) });
  const m = crateFlipMatches(ensureCrateModel(), 'b');
  assert.equal(FLIP_TO_LIMIT, 8);
  assert.equal(m.length, 8);
  assert.ok(m.every(x => x.type === 'artist'), 'artists fill the list first');
});

// CL3 (docs/68_CRATE_IDEAS.md): the Lately bin
test('CL3: Lately is the first bin, most recently played first, two weeks back, gone when empty', () => {
  const now = Date.now();
  const rec = (id, artist) => fakeTrack(id, { addedAt: now - 60 * DAY_MS,
    tags: { title: id, artist, album: 'Album ' + id, albumArtist: artist, track: 1, disc: 1 } });
  resetState({ tracks: [rec('a', 'Ayo'), rec('b', 'Bix'), rec('c', 'Cleo')], albumLastPlayed: {} });
  let model = ensureCrateModel();
  assert.deepEqual(model.sections.map(s => s.key), ['az'], 'nothing played: no Lately');
  const idOf = artist => model.items.find(it => it.type === 'rec' && it.artist === artist).albumId;
  S.albumLastPlayed = { [idOf('Ayo')]: now - 3 * DAY_MS, [idOf('Bix')]: now - DAY_MS, [idOf('Cleo')]: now - 20 * DAY_MS };
  assert.equal(crateLatelyStale(model), true, 'the kept model no longer matches');
  S.crate.modelDirty = true;
  model = ensureCrateModel();
  assertSectionsCoverEveryItem(model);
  assert.deepEqual(model.sections.map(s => s.key), ['az', 'lately']);
  const lately = model.sections[1];
  const div = model.items[lately.start];
  assert.equal(div.label, 'LATELY');
  assert.equal(div.meta, '2 ALBUMS');
  assert.deepEqual(model.items.slice(lately.start + 1, lately.end).map(r => r.artist), ['Bix', 'Ayo']);
  assert.equal(crateLatelyStale(model), false);
  assert.deepEqual(crateLatelyIds(now), [idOf('Bix'), idOf('Ayo')]);
  assert.equal(LATELY_WINDOW_MS, 14 * DAY_MS);
});

test('CL3: crateLatelyStale only cares in A–Z, where the bins are', () => {
  assert.equal(crateLatelyStale(null), false);
  assert.equal(crateLatelyStale({group: 'genre'}), false);
});

test('ensureCrateModel: sections cover every item exactly once with no gaps, in A-Z with bins', () => {
  const now = Date.now();
  resetState({
    tracks: [
      fakeTrack('old1', { addedAt: now - 30 * DAY_MS,
        tags: { title:'Old1', artist:'Oldie', album:'Old Album', albumArtist:'Oldie', track:1, disc:1 } }),
      fakeTrack('new1', { addedAt: now - 1 * DAY_MS,
        tags: { title:'New1', artist:'Newish', album:'Newer Album', albumArtist:'Newish', track:1, disc:1 } }),
    ],
  });
  const model = ensureCrateModel();
  assertSectionsCoverEveryItem(model);
  // az section, then the one qualifying bin -- two sections total
  assert.deepEqual(model.sections.map(s => s.key), ['az', 'new']);
});

test('ensureCrateModel: genre sort has one section per genre group, no bin sections at all', () => {
  resetState({
    tracks: [
      fakeTrack('a1', { tags: { title:'A1', artist:'Art1', album:'Alb1', albumArtist:'Art1', track:1, disc:1 }, details:{genre:'Jazz', year:0} }),
      fakeTrack('a2', { tags: { title:'A2', artist:'Art2', album:'Alb2', albumArtist:'Art2', track:1, disc:1 }, details:{genre:'Rock', year:0} }),
    ],
    crateGroup: 'genre',
  });
  const model = ensureCrateModel();
  assertSectionsCoverEveryItem(model);
  assert.ok(model.sections.every(s => s.key.startsWith('genre:')), 'every section is a genre group');
  assert.equal(model.sections.some(s => s.key === 'new' || s.key === 'sealed' || s.key === 'picks'), false,
    'no virtual-bin sections in genre sort');
});

test('ensureCrateModel: decade sort has one section per decade group, no bin sections at all', () => {
  resetState({
    tracks: [
      fakeTrack('a1', { tags: { title:'A1', artist:'Art1', album:'Alb1', albumArtist:'Art1', track:1, disc:1 }, details:{genre:'', year:1975} }),
      fakeTrack('a2', { tags: { title:'A2', artist:'Art2', album:'Alb2', albumArtist:'Art2', track:1, disc:1 }, details:{genre:'', year:2001} }),
    ],
    crateGroup: 'decade',
  });
  const model = ensureCrateModel();
  assertSectionsCoverEveryItem(model);
  assert.ok(model.sections.every(s => s.key.startsWith('decade:')), 'every section is a decade group');
  assert.equal(model.sections.some(s => s.key === 'new' || s.key === 'sealed' || s.key === 'picks'), false,
    'no virtual-bin sections in decade sort');
});

// LB6 (docs/36A_LIBRARY_AND_LAUNCH.md decision 13): the genre/decade chip
// row (crate/view.js's buildSectionChips()) renders one chip per
// model.sections entry, in that array's own order, with no reordering of
// its own -- so "chip list order matches the crate model's section order"
// reduces to model.sections itself being in the order genre/decade names
// sort in, which this asserts directly against a real ensureCrateModel()
// run rather than a hand-built sections array.
test('ensureCrateModel: genre sections sort by name, in the order the chip row would render them', () => {
  resetState({
    tracks: [
      fakeTrack('a1', { tags: { title:'A1', artist:'Art1', album:'Alb1', albumArtist:'Art1', track:1, disc:1 }, details:{genre:'Rock', year:0} }),
      fakeTrack('a2', { tags: { title:'A2', artist:'Art2', album:'Alb2', albumArtist:'Art2', track:1, disc:1 }, details:{genre:'Jazz', year:0} }),
      fakeTrack('a3', { tags: { title:'A3', artist:'Art3', album:'Alb3', albumArtist:'Art3', track:1, disc:1 }, details:{genre:'Ambient', year:0} }),
    ],
    crateGroup: 'genre',
  });
  const model = ensureCrateModel();
  assert.deepEqual(model.sections.map(s => s.label), ['Ambient', 'Jazz', 'Rock'],
    'chips would read Ambient, Jazz, Rock left to right, not file/insertion order');
});

test('ensureCrateModel: decade sections sort oldest first, in the order the chip row would render them', () => {
  resetState({
    tracks: [
      fakeTrack('a1', { tags: { title:'A1', artist:'Art1', album:'Alb1', albumArtist:'Art1', track:1, disc:1 }, details:{genre:'', year:2001} }),
      fakeTrack('a2', { tags: { title:'A2', artist:'Art2', album:'Alb2', albumArtist:'Art2', track:1, disc:1 }, details:{genre:'', year:1975} }),
      fakeTrack('a3', { tags: { title:'A3', artist:'Art3', album:'Alb3', albumArtist:'Art3', track:1, disc:1 }, details:{genre:'', year:1962} }),
    ],
    crateGroup: 'decade',
  });
  const model = ensureCrateModel();
  assert.deepEqual(model.sections.map(s => s.label), ['1960s', '1970s', '2000s'],
    'chips would read 1960s, 1970s, 2000s left to right, oldest first');
});

// LB6: "the selected chip follows swipes" -- a horizontal swipe commits to
// a new model.sections index via sectionIndexAt() (crate/view.js's
// switchToSectionIndex() resolves the landed-on section this same way,
// then refreshSectionHeaderUI() rebuilds the chip row off that index), so
// asserting sectionIndexAt() picks the right chip for a position anywhere
// inside each real genre section is this behaviour's own pure core.
test('ensureCrateModel + sectionIndexAt: a swipe landing anywhere inside a genre section selects that section\'s own chip', () => {
  resetState({
    tracks: [
      fakeTrack('a1', { tags: { title:'A1', artist:'Art1', album:'Alb1', albumArtist:'Art1', track:1, disc:1 }, details:{genre:'Ambient', year:0} }),
      fakeTrack('a2', { tags: { title:'A2', artist:'Art2', album:'Alb2', albumArtist:'Art2', track:1, disc:1 }, details:{genre:'Jazz', year:0} }),
      fakeTrack('a3', { tags: { title:'A3', artist:'Art3', album:'Alb3', albumArtist:'Art3', track:1, disc:1 }, details:{genre:'Rock', year:0} }),
    ],
    crateGroup: 'genre',
  });
  const model = ensureCrateModel();
  assert.equal(model.sections.length, 3, 'one chip per genre');
  model.sections.forEach((section, chipIdx) => {
    for(let pos = section.start; pos < section.end; pos++){
      assert.equal(sectionIndexAt(model.sections, pos), chipIdx,
        `position ${pos} (inside "${section.label}") should select chip ${chipIdx}, not drift to a neighbour`);
    }
  });
});

test('ensureCrateModel: a single-genre library still gets exactly one section, with no divider inside it', () => {
  resetState({
    tracks: [
      fakeTrack('a1', { tags: { title:'A1', artist:'Art1', album:'Alb1', albumArtist:'Art1', track:1, disc:1 }, details:{genre:'Jazz', year:0} }),
      fakeTrack('a2', { tags: { title:'A2', artist:'Art2', album:'Alb2', albumArtist:'Art2', track:1, disc:1 }, details:{genre:'Jazz', year:0} }),
    ],
    crateGroup: 'genre',
  });
  const model = ensureCrateModel();
  assertSectionsCoverEveryItem(model);
  assert.equal(model.sections.length, 1, 'one section for one genre');
  assert.equal(model.items.some(it => it.type === 'div'), false, 'no divider needed with only one group');
});

test('ensureCrateModel: jumpIndex still resolves key:new to the New arrivals bin divider under the new placement', () => {
  const now = Date.now();
  resetState({
    tracks: [
      fakeTrack('old1', { addedAt: now - 30 * DAY_MS,
        tags: { title:'Old1', artist:'Oldie', album:'Old Album', albumArtist:'Oldie', track:1, disc:1 } }),
      fakeTrack('new1', { addedAt: now - 1 * DAY_MS,
        tags: { title:'New1', artist:'Newish', album:'Newer Album', albumArtist:'Newish', track:1, disc:1 } }),
    ],
  });
  const model = ensureCrateModel();
  const idx = model.jumpIndex.get('key:new');
  assert.ok(idx !== undefined, 'key:new resolves');
  assert.equal(model.items[idx].type, 'div');
  assert.equal(model.items[idx].kind, 'bin');
  assert.equal(model.items[idx].key, 'new');
});

// CR14 pure helpers: sectionIndexAt, clampToSection, isHorizontalCrateDrag,
// crateSectionDragCommits.

test('sectionIndexAt: finds the last section whose start <= pos, clamped to the model\'s own bounds', () => {
  const sections = [
    {key:'az', start:0, end:10},
    {key:'new', start:10, end:13},
    {key:'picks', start:13, end:15},
  ];
  assert.equal(sectionIndexAt(sections, 0), 0);
  assert.equal(sectionIndexAt(sections, 9), 0);
  assert.equal(sectionIndexAt(sections, 10), 1);
  assert.equal(sectionIndexAt(sections, 12), 1);
  assert.equal(sectionIndexAt(sections, 13), 2);
  assert.equal(sectionIndexAt(sections, 14), 2);
  // out of range in either direction clamps into bounds rather than -1
  assert.equal(sectionIndexAt(sections, -5), 0);
  assert.equal(sectionIndexAt(sections, 999), 2);
  assert.equal(sectionIndexAt([], 0), -1, 'no sections at all');
});

test('clampToSection: clamps a position to the given section\'s own [start, end) span', () => {
  const section = {key:'new', start:10, end:13};
  assert.equal(clampToSection(section, 10), 10);
  assert.equal(clampToSection(section, 11), 11);
  assert.equal(clampToSection(section, 12), 12);
  assert.equal(clampToSection(section, 9), 10, 'clamps up to the section start');
  assert.equal(clampToSection(section, 13), 12, 'clamps down to the section\'s last valid index (end is exclusive)');
  assert.equal(clampToSection(null, 42), 42, 'no section at all is a pass-through');
});

test('isHorizontalCrateDrag: true once dx clears the minimum and dominates dy by the given ratio', () => {
  assert.equal(isHorizontalCrateDrag(5, 0), false, 'under the minimum');
  assert.equal(isHorizontalCrateDrag(CRATE_HORIZONTAL_MIN_PX, 0), false, 'exactly at the minimum does not clear it');
  assert.equal(isHorizontalCrateDrag(CRATE_HORIZONTAL_MIN_PX + 1, 0), true);
  // dx dominates dy by the ratio
  assert.equal(isHorizontalCrateDrag(20, 20 / CRATE_HORIZONTAL_RATIO), false, 'exactly at the ratio does not clear it');
  assert.equal(isHorizontalCrateDrag(20, 5), true, 'dx clearly dominates dy');
  assert.equal(isHorizontalCrateDrag(20, 18), false, 'dy too close to dx -- a vertical-leaning drag');
  // sign-independent
  assert.equal(isHorizontalCrateDrag(-20, -5), true);
});

test('crateSectionDragCommits: commits past the distance threshold, or sooner on a fast flick', () => {
  assert.equal(crateSectionDragCommits(CRATE_SECTION_COMMIT_PX, 10000), true, 'distance alone commits, however slow');
  assert.equal(crateSectionDragCommits(CRATE_SECTION_COMMIT_PX - 1, 10000), false, 'short of the distance and not a flick');
  assert.equal(crateSectionDragCommits(CRATE_SECTION_FLICK_PX, CRATE_SECTION_FLICK_MS), true, 'a flick commits sooner');
  assert.equal(crateSectionDragCommits(CRATE_SECTION_FLICK_PX, CRATE_SECTION_FLICK_MS + 1), false, 'too slow to count as a flick');
  assert.equal(crateSectionDragCommits(CRATE_SECTION_FLICK_PX - 1, 10), false, 'too short even though it\'s fast');
  assert.equal(crateSectionDragCommits(-CRATE_SECTION_COMMIT_PX, 10000), true, 'sign-independent');
});

test('cratePeekRise: nothing at rest or for a downward drag, then grows with the pull', () => {
  assert.equal(cratePeekRise(0, 278), 0);
  assert.equal(cratePeekRise(-20, 278), 0);
  assert.equal(cratePeekRise(50, 278), 50 * CRATE_PEEK_RISE_RATE);
  assert.ok(cratePeekRise(80, 278) > cratePeekRise(40, 278));
});

test('cratePeekRise: stops at a quarter of the card, so the record never fully leaves before the pull commits', () => {
  const cap = 278 * CRATE_PEEK_MAX_FRACTION;
  assert.equal(cratePeekRise(1000, 278), cap);
  // still capped well before the commit threshold's own travel (40% of the card)
  assert.equal(cratePeekRise(278 * 0.4, 278), Math.min(278 * 0.4 * CRATE_PEEK_RISE_RATE, cap));
});

// AU10 (docs/16_AUDIO.md §5): "a 45s section (7″ and 12″ 45s) joins the
// A–Z section list, before Staff picks." fakeTrack() sets no `duration` at
// all (reads 0) -- every test above this one relies on that NOT reading as
// a 45 (see hasKnownFormat() in crate/model.js), so these tests are the
// ones that actually give a track a real, nonzero duration.
test('ensureCrateModel: a short album (reads 7" @45) gets its own 45s bin section, before picks', () => {
  resetState({
    tracks: [
      fakeTrack('short1', { duration: 180,
        tags: { title:'Short1', artist:'Mono', album:'Short Album', albumArtist:'Mono', track:1, disc:1 } }),
      fakeTrack('long1', { duration: 2000,
        tags: { title:'Long1', artist:'Stereo', album:'Long Album', albumArtist:'Stereo', track:1, disc:1 } }),
    ],
  });
  const model = ensureCrateModel();
  assertSectionsCoverEveryItem(model);
  assert.deepEqual(model.sections.map(s => s.key), ['az', '45s']);
  const bin = model.sections.find(s => s.key === '45s');
  const binRecords = model.items.slice(bin.start, bin.end).filter(it => it.type === 'rec');
  assert.equal(binRecords.length, 1);
  assert.equal(binRecords[0].album, 'Short Album');
});

test('ensureCrateModel: an album with no measured duration never reads as a 45', () => {
  resetState({ tracks: [fakeTrack('a1')] }); // fakeTrack's own default -- duration 0, i.e. unknown
  const model = ensureCrateModel();
  assert.equal(model.sections.some(s => s.key === '45s'), false);
});

test('crate45ChipFor: "size · 45" for a 45, null for a 33⅓ LP or an unknown-duration record', () => {
  resetState({ tracks: [fakeTrack('t1', { duration: 180 })] });
  assert.equal(crate45ChipFor({idx:[0], albumId:'alb1'}), '7" · 45');
  resetState({ tracks: [fakeTrack('t1', { duration: 2000 })] });
  assert.equal(crate45ChipFor({idx:[0], albumId:'alb1'}), null);
  resetState({ tracks: [fakeTrack('t1')] });
  assert.equal(crate45ChipFor({idx:[0], albumId:'alb1'}), null, 'unknown duration never claims 45');
  assert.equal(crate45ChipFor({idx:[], albumId:'alb1'}), null, 'no idx at all is also unknown');
});

test('catalogLineFor: names the format up front only for a 45', () => {
  resetState({ tracks: [fakeTrack('t1', { duration: 180 })] });
  const record45 = {idx:[0], albumId:'alb1', label:'', catalog:'', genre:'Rock', year:1998, trackCount:1, durationSec: 180};
  assert.equal(catalogLineFor(record45), '7″ single · Rock · 1998 · 1 track');
  resetState({ tracks: [fakeTrack('t1', { duration: 2000 })] });
  const recordLp = {idx:[0], albumId:'alb1', label:'', catalog:'', genre:'Rock', year:1998, trackCount:1, durationSec: 2000};
  assert.equal(catalogLineFor(recordLp), 'Rock · 1998 · 1 track', 'a 33⅓ LP stays unlabeled, the unremarkable default');
});

test('catalogLineFor: a synthetic record with no idx at all (existing fixtures above) is unaffected by the format prefix', () => {
  const record = {label:'ABC Records', catalog:'ABC-123', year:1999, trackCount:10, durationSec: 41*60 + 12};
  assert.equal(catalogLineFor(record), 'ABC Records · ABC-123 · 1999 · 10 tracks · 41:12');
});

/* ---- GS8 (docs/30_GROOVES_AND_SHELF.md point 4): "the shelves" needs the
   crate's own flat album order without disturbing S.crate.model/pos --
   crateFlatAlbumOrder()/crateAlbumJumpTarget() below. ---- */

test('crateFlatAlbumOrder: the crate\'s own album-kind records, in order, with no loose-track pseudo-records', () => {
  resetState({
    tracks: [
      fakeTrack('b1', { tags: { title:'B1', artist:'Bravo', album:'Album B', albumArtist:'Bravo', track:1, disc:1 } }),
      fakeTrack('a1', { tags: { title:'A1', artist:'Alpha', album:'Album A', albumArtist:'Alpha', track:1, disc:1 } }),
      fakeTrack('u1', { tags: { title:'U1', artist:'Zed', album:'Unknown Album', albumArtist:'Zed', track:1, disc:1 } }),
    ],
  });
  const flat = crateFlatAlbumOrder(S.crateGroup);
  assert.deepEqual(flat.map(it => it.album), ['Album A', 'Album B'], 'alphabetical, no loose pseudo-record');
  assert.equal(S.crate.model, null, 'never touches S.crate.model');
  assert.equal(S.crate.pos, null, 'never touches S.crate.pos');
});

test('crateAlbumJumpTarget: resolves an album id to its index in the model, or null when absent', () => {
  resetState({
    tracks: [
      fakeTrack('b1', { tags: { title:'B1', artist:'Bravo', album:'Album B', albumArtist:'Bravo', track:1, disc:1 } }),
      fakeTrack('a1', { tags: { title:'A1', artist:'Alpha', album:'Album A', albumArtist:'Alpha', track:1, disc:1 } }),
    ],
  });
  const model = ensureCrateModel();
  const target = model.items.findIndex(it => it.type === 'rec' && it.album === 'Album B');
  const bAlbumId = model.items[target].albumId;
  assert.equal(crateAlbumJumpTarget(model, bAlbumId), target);
  assert.equal(crateAlbumJumpTarget(model, 'no-such-album'), null);
});

test('ensureCrateModel: a divider counts one artist and one album in the singular', () => {
  const tr = (id, artist, album, genre) => fakeTrack(id, {
    tags: { title: id, artist, album, albumArtist: artist, track: 1, disc: 1 }, details: { genre, year: 0 } });
  resetState({ crateGroup: 'genre',
    tracks: [tr('a', 'A', 'One', 'Jazz'), tr('b', 'B', 'Two', 'Rock'), tr('c', 'C', 'Three', 'Rock')] });
  const metas = ensureCrateModel().items.filter(it => it.type === 'div').map(it => it.meta);
  assert.deepEqual(metas, ['1 ARTIST · 1 ALBUM', '2 ARTISTS · 2 ALBUMS']);
});

test('onPlatterLabel: a paused record is not called now playing', () => {
  const was = S.playing;
  S.playing = true; assert.equal(onPlatterLabel(), 'Now playing');
  S.playing = false; assert.equal(onPlatterLabel(), 'Paused');
  S.playing = was;
});

test('MZF-1: an album with an extras record says so after its LPs, and plays its main LP only', () => {
  const r = lpRecord('gold', Array.from({length: 12}, () => ({dur: 6 * 60})));
  S.tracks.push(fakeTrack('gold12', { duration: 200, tags: { title: 'Stay (Bonus Track)', artist: 'A', album: 'gold', albumArtist: 'A', track: 13, disc: 1 } }));
  S.tracks.push(fakeTrack('gold13', { duration: 70, tags: { title: 'Voice Memo 3', artist: 'A', album: 'gold', albumArtist: 'A', track: 14, disc: 1 } }));
  r.idx = [...r.idx, 12, 13]; r.trackCount = 14;
  assert.match(catalogLineFor(r), /^2 LP \+ 7″ · Warp · 2001/);
  assert.deepEqual(recordPlayIdx(r), Array.from({length: 12}, (_, k) => k));
});

test('MZF-1: the catalog line names both companion records after the LPs', () => {
  const r = lpRecord('gold', Array.from({length: 12}, () => ({dur: 6 * 60})));
  const extra = (id, title, dur, track) => fakeTrack(id, { duration: dur, tags: { title, artist: 'A', album: 'gold', albumArtist: 'A', track, disc: 1 } });
  S.tracks.push(extra('gold12', 'Stay (Bonus Track)', 200, 13), extra('gold13', 'gold3 (Club Mix)', 370, 14));
  r.idx = [...r.idx, 12, 13]; r.trackCount = 14;
  assert.match(catalogLineFor(r), /^2 LP \+ 7″ \+ 10″ · Warp · 2001/, "a 6:10 remix is a 10″ at 45");
});

test('MZF-1 rule 7: a record a new edition joined in the last two weeks wears a New edition sticker', async () => {
  const { stickerAriaLabel } = await import('../../src/crate/model.js');
  const r = lpRecord('gold', Array.from({length: 4}, () => ({dur: 4 * 60})));
  r.addedAt = Date.now();
  S.albumEditions = { 'gold (deluxe)': { base: 'gold', at: Date.now() } };
  assert.deepEqual(stickerFor(r, false), { kind: 'edition' });
  assert.equal(stickerAriaLabel({ kind: 'edition' }), 'New edition');
  S.albumEditions = {};
  assert.deepEqual(stickerFor(r, false), { kind: 'new' });
});

// TH5 (docs/71_THREADS.md): the Bins sheet's switched-off bins and orders
test('TH5: a switched-off bin leaves the crate, a switched-off order leaves Sort, A–Z always stays', () => {
  const now = Date.now();
  const rec = (id, artist) => fakeTrack(id, { addedAt: now - 60 * DAY_MS,
    tags: { title: id, artist, album: 'Album ' + id, albumArtist: artist, track: 1, disc: 1 } });
  resetState({ tracks: [rec('a', 'Ayo'), rec('b', 'Bix')] });
  const first = ensureCrateModel();
  const id = first.items.find(it => it.type === 'rec' && it.artist === 'Ayo').albumId;
  S.albumLastPlayed = { [id]: now - DAY_MS };
  S.crate.modelDirty = true;
  assert.deepEqual(ensureCrateModel().sections.map(x => x.key), ['az', 'lately']);
  S.crateHidden = ['lately'];
  assert.equal(crateHidden('lately'), true);
  S.crate.modelDirty = true;
  assert.deepEqual(ensureCrateModel().sections.map(x => x.key), ['az'], 'Lately switched off');
  S.crateHidden = ['decade', 'colour', 'az'];
  assert.deepEqual(crateGroupOptions(true, true), ['az', 'genre', 'label'], 'A–Z stays even if asked to hide');
});
