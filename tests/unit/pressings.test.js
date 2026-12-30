import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
// ui/to-top.js reads util/motion.js, which asks window.matchMedia at load
globalThis.window = { matchMedia(){ return { matches: false, addEventListener(){} }; } };

/* ================= CR11: pressings between friends (docs/13_CRATE.md) =================
   renderPressingCard() lives in profile/storefront.js (shared with a
   friend's own chart, social/screens/friend-store.js — see that module's
   own comment on why). Its own chain reaches state.js, util/dom.js,
   record-art/tiers.js (real here, since this file is testing exactly
   that), record-art/metals.js, library/model.js, storage/idb.js,
   profile/screens.js, profile/settings.js, shell/pull-refresh.js,
   shell/routes.js and library/view.js — the last five mocked the same
   "stop the chain at the door" way every other mock-heavy file in this
   suite already does, since none of them are this file's own subject. */

function fakeEl(){
  const kids = [];
  const classes = new Set();
  const attrs = {};
  const listeners = {};
  return {
    tag: null, className: '', textContent: '', style: {},
    kids, attrs,
    classList: {
      add(...cs){ cs.forEach(c => classes.add(c)); },
      remove(...cs){ cs.forEach(c => classes.delete(c)); },
      contains(c){ return classes.has(c); },
    },
    setAttribute(k, v){ attrs[k] = v; },
    getAttribute(k){ return attrs[k] ?? null; },
    removeAttribute(k){ delete attrs[k]; },
    addEventListener(type, fn){ (listeners[type] = listeners[type] || []).push(fn); },
    appendChild(child){ kids.push(child); return child; },
    click(){ (listeners.click || []).forEach(fn => fn()); },
  };
}
function el(tag, cls, text){
  const e = fakeEl();
  e.tag = tag;
  if(cls) e.className = cls;
  if(text !== undefined) e.textContent = text;
  return e;
}
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: { $(){ return null; }, el },
});
// BD14c (docs/38_BEFORE_THE_DOMAIN.md): storeLedge() now builds a house
// sleeve for an own-pin cell with no art -- mocked away, same `?raw`
// SVG-import reason as every other such test file.
mock.module(new URL('../../src/ui/house-sleeve.js', import.meta.url).href, {
  namedExports: {
    buildHouseSleeve(){ return fakeEl(); },
    houseSleeveKind(){ return 'wordmark'; },
    plainSleeveKind(){ return 'wordmark'; },
  },
});

// FR2 (docs/51_FREE.md): storefront.js saves a colour picked from the
// room note through queueSave(); the real meta.js pulls in the boot chain.
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, {
  namedExports: { queueSave(){} },
});
mock.module(new URL('../../src/storage/idb.js', import.meta.url).href, {
  namedExports: { DB: { ok: false, open: async () => false } },
});
mock.module(new URL('../../src/profile/screens.js', import.meta.url).href, {
  namedExports: { persistProfile: async () => {}, formatDisplayName(){ return ''; }, renderProfile(){} },
});
mock.module(new URL('../../src/profile/settings.js', import.meta.url).href, {
  namedExports: { beginSocialSignIn(){} },
});
const triggerProfileRefreshMock = mock.fn();
mock.module(new URL('../../src/shell/pull-refresh.js', import.meta.url).href, {
  namedExports: { triggerProfileRefresh: triggerProfileRefreshMock },
});
const showRouteMock = mock.fn();
mock.module(new URL('../../src/shell/routes.js', import.meta.url).href, {
  namedExports: { showRoute: showRouteMock },
});
const renderTracksMock = mock.fn();
mock.module(new URL('../../src/library/view.js', import.meta.url).href, {
  namedExports: { renderTracks: renderTracksMock, songRow(){}, groupRow(){} },
});
// history/achievements.js's own real chain (via library/thumbs.js) reaches
// library/edit.js and far beyond it — mocked here the exact same way
// sealed.test.js already does, since ownedPressingIds()'s own dependencies
// stop well short of any of that.
mock.module(new URL('../../src/library/thumbs.js', import.meta.url).href, {
  namedExports: { restoreThumbs: async () => {}, thumbURL: {}, persistable(rec){ return rec; }, pruneThumbs: async () => {}, persistAlbumLookPref: async () => {} },
});
// SH1 (docs/18_SHARE.md): storefront.js's own pre-existing import of
// records.js (storePressingsTeaserRow) now reaches records.js's own
// openShareSheet import (share/sheet.js), which would otherwise pull in
// the real share composer chain -- stopped at the door here too.
mock.module(new URL('../../src/share/sheet.js', import.meta.url).href, {
  namedExports: { openShareSheet(){} },
});
// FS7 (docs/25_FROM_SCRATCH.md): storefront.js's new storeLastSpunRow()
// imports crate/model.js, whose own real chain (storage/meta.js) reaches
// launch/intro.js and from there a raw .svg import Vite handles but this
// runner can't -- stopped at the door the same way as everything above.
mock.module(new URL('../../src/crate/model.js', import.meta.url).href, {
  namedExports: { mostRecentlySpunAlbum(){ return null; }, crateFlatAlbumOrder(){ return []; }, crateLetterFor(){ return 'A'; }, decadeKeyFor(){ return 'undated'; } },
});

// storefront.js's shelf turntable opens the full player on a tap; the
// real overlay pulls in the player's whole module graph (its .svg
// imports included), which node:test can't load
mock.module(new URL('../../src/shell/player-overlay.js', import.meta.url).href, {
  namedExports: { openPlayer(){}, openPlayerViaSheet(){}, closePlayer(){} },
});
const { renderPressingCard, storeWallSection, storeStat, wallFoundList, wallFoundCaption, shelfSpineWear } = await import('../../src/profile/storefront.js');

// friend-store.js's own pressingLineFor() — point 1's "Both Verdigris" /
// "Yours: X · Friend's: Y" line, exercised against the real
// selectVariantForAlbum via the module's real, exported function rather
// than a re-derivation here. Its own real chain (feedEventText/
// renderSharedRhythmCard/spinPhaseWording/openLayer/closeLayer) is mocked
// the same "stop the chain at the door" way as everything above.
mock.module(new URL('../../src/social/screens/home.js', import.meta.url).href, {
  namedExports: { feedEventText(){ return ''; } },
});
mock.module(new URL('../../src/profile/rhythm-card.js', import.meta.url).href, {
  namedExports: { renderSharedRhythmCard(){} },
});
mock.module(new URL('../../src/sundown/spin-wording.js', import.meta.url).href, {
  namedExports: { PHASE_NAME: {}, spinPhaseWording(){ return null; } },
});
mock.module(new URL('../../src/shell/nav-stack.js', import.meta.url).href, {
  namedExports: { openLayer(){}, closeLayer(){} },
});
const { pressingLineFor } = await import('../../src/social/screens/friend-store.js');
const {
  albumKey, selectVariant, selectVariantForAlbum, selectRareVariant, selectZoetropeVariant, getVariantDef,
  SOLID_IDS, EFFECT_IDS, RARE_IDS, ZOETROPE_IDS, VARIANT_DEFS,
} = await import('../../src/record-art/tiers.js');
const { ownedPressingIds, ownedRarePressingIds, ownedZoetropePressingIds, ownedSignPressingIds, ownedKongoPressingIds } = await import('../../src/history/achievements.js');
const { S } = await import('../../src/state.js');

function albumTrack(name, meta){ return { meta, tags: { album: name } }; }

/* ---- point 5: "the chart's owned/missing set from a synthetic library" ---- */

test('CR11: ownedPressingIds() reads exactly the owned set from a synthetic library, one per album, Jet excluded', () => {
  S.tracks = [];
  const titles = ['Aurora Fade','Night Terminal','Open Water','Low Tide Radio','Field Recordings','Blue Hour','Static Kin','Paper Moon'];
  // tier 3 (24-bit) draws effect/solid/jet by the documented 25/70/5 mix —
  // enough titles to almost certainly land at least one non-jet pressing,
  // same probabilistic-but-deterministic shape CR7's own "band shares
  // converge" test already uses.
  const expected = new Set();
  titles.forEach(name => {
    const meta = { lossless: true, bits: 24, rate: 96000 };
    S.tracks.push(albumTrack(name, meta));
    S.tracks.push(albumTrack(name, meta)); // a second track in the same album — still one representative draw
    const { variant } = selectVariant(albumTrack(name, meta));
    if(variant !== 'jet') expected.add(variant);
  });
  const owned = ownedPressingIds();
  assert.deepEqual(owned, expected);
  // every id not drawn by any album in the library reads as missing —
  // renderPressingCard's own "owned" check is just ownedIds.has(id)
  for(const id of [...SOLID_IDS, ...EFFECT_IDS]){
    assert.equal(owned.has(id), expected.has(id));
  }
});

test('CR11: ownedPressingIds() is empty for an all-lossy library (every track is Jet)', () => {
  S.tracks = [albumTrack('Lossy One', { lossless: false, bits: 16, rate: 44100 }),
    albumTrack('Lossy Two', { lossless: false, bits: 16, rate: 44100 })];
  assert.deepEqual(ownedPressingIds(), new Set());
});

/* ---- PRESSINGS_110 PR8 (§7): ownedRarePressingIds()/ownedZoetropePressingIds(),
   the chart's own RARE/ZOETROPES columns, gated on the earned flag rather
   than drawn unconditionally ---- */

test('PRESSINGS_110 PR8: ownedRarePressingIds() is empty with nothing unlocked, and draws the real variant once unlocked', () => {
  S.tracks = [albumTrack('Rare Album', { lossless: true, bits: 24, rate: 96000 })];
  S.rareUnlocked = {};
  assert.deepEqual(ownedRarePressingIds(), new Set());
  const id = albumKey(S.tracks[0]);
  S.rareUnlocked = { [id]: true };
  const expected = new Set([selectRareVariant(S.tracks[0])]);
  assert.deepEqual(ownedRarePressingIds(), expected);
});

test('PRESSINGS_110 PR8: ownedZoetropePressingIds() needs both the per-album unlock and the Settings toggle on', () => {
  S.tracks = [albumTrack('Zoetrope Album', { lossless: true, bits: 24, rate: 96000 })];
  const id = albumKey(S.tracks[0]);
  S.zoetropeUnlocked = { [id]: true };
  S.zoetropesEnabled = false;
  assert.deepEqual(ownedZoetropePressingIds(), new Set(), 'hidden while the Settings toggle is off, even though it was earned');
  S.zoetropesEnabled = true;
  const expected = new Set([selectZoetropeVariant(S.tracks[0])]);
  assert.deepEqual(ownedZoetropePressingIds(), expected);
});

test('PS2: ownedSignPressingIds() holds an album\'s signs once it has twelve play-throughs', () => {
  const t = albumTrack('Sign Album', { lossless: true, bits: 24, rate: 96000 });
  t.details = { year: 1977, releaseDate: '1977-10-28' };
  S.tracks = [t];
  S.mergedStats = null;
  S.sessionCounts = { [albumKey(t)]: 11 };
  assert.deepEqual(ownedSignPressingIds(), new Set());
  S.sessionCounts = { [albumKey(t)]: 12 };
  assert.deepEqual(ownedSignPressingIds(), new Set(['sign-scorpius', 'year-snake']));
  S.sessionCounts = {};
});

/* ---- renderPressingCard (QC1, docs/24_QUIET_COUNTS.md): owned-only chips,
   grouped by family, interactive vs. chips-only ---- */

function familyRows(card){ return card.kids.filter(k => k.className === 'pressing-family-row'); }
function familyLabel(row){ return row.kids.find(k => k.className === 'pressing-family-label').textContent; }
function familyStrip(row){ return row.kids.find(k => k.className === 'pressing-chip-strip'); }

test('QC1: renderPressingCard draws only owned chips, one row per family that has one, no counts', () => {
  const soloId = SOLID_IDS[0];
  const owned = new Set([soloId]);
  const card = renderPressingCard(owned, { interactive: true });
  assert.equal(card.kids.find(k => k.className === 'pressing-card-count'), undefined);
  assert.equal(card.kids.find(k => k.className === 'pressing-card-missing'), undefined);
  const head = card.kids.find(k => k.className === 'pressing-card-head-row');
  assert.ok(head.kids.some(k => k.className === 'pressing-card-found' && k.textContent === 'found while listening'));
  const rows = familyRows(card);
  assert.deepEqual(rows.map(familyLabel), ['Colors'], 'families with nothing found are omitted entirely');
  const strip = familyStrip(rows[0]);
  assert.equal(strip.kids.length, 1, 'only the owned chip is drawn, never the missing ones');
  const ownedChip = strip.kids[0];
  assert.equal(ownedChip.tag, 'button', 'an owned chip is a real button when interactive');
  assert.ok(ownedChip.className.includes('owned'));
  // tapping it sets the one-shot jump signal and routes to the crate
  S.view = { mode: null, group: 'x', artistAlbum: 'x', playlist: 'x', person: 'x', crateLooseIdx: 1, picking: true };
  S.crate = { pendingJumpVariant: null };
  ownedChip.click();
  assert.equal(S.view.mode, 'crate');
  assert.equal(S.view.group, null);
  assert.equal(S.crate.pendingJumpVariant, soloId);
  assert.equal(showRouteMock.mock.calls.length, 1);
  assert.equal(showRouteMock.mock.calls[0].arguments[0], 'library');
  assert.equal(renderTracksMock.mock.calls.length, 1);
});

test('QC1: renderPressingCard with nothing owned draws no family rows at all', () => {
  const card = renderPressingCard(new Set(), { interactive: true });
  assert.deepEqual(familyRows(card), []);
});

test('QC1: renderPressingCard draws a family row per found family, in family order', () => {
  const owned = new Set([SOLID_IDS[0], EFFECT_IDS[0], RARE_IDS[0]]);
  const card = renderPressingCard(owned, { interactive: true });
  assert.deepEqual(familyRows(card).map(familyLabel), ['Colors', 'Effects', 'Rare']);
});

test('CR11 point 4, QC1: a friend\'s pressing card (interactive:false) renders found chips only — no tap, their unfound pressings never drawn', () => {
  showRouteMock.mock.resetCalls();
  renderTracksMock.mock.resetCalls();
  const soloId = SOLID_IDS[0];
  const card = renderPressingCard(new Set([soloId]), { interactive: false });
  const rows = familyRows(card);
  assert.deepEqual(rows.map(familyLabel), ['Colors']);
  const strip = familyStrip(rows[0]);
  assert.equal(strip.kids.length, 1);
  const ownedChip = strip.kids[0];
  assert.equal(ownedChip.tag, 'div', 'never a button on a friend\'s card, since nothing is tappable');
  ownedChip.click ? ownedChip.click() : null; // no-op either way: no click handler was ever attached
  assert.equal(showRouteMock.mock.calls.length, 0);
  assert.equal(renderTracksMock.mock.calls.length, 0);
});

test('CR11 point 3: a scarce-band chip carries the dot marker', () => {
  const allIds = [...SOLID_IDS, ...EFFECT_IDS, ...RARE_IDS, ...ZOETROPE_IDS];
  const scarceId = allIds.find(id => VARIANT_DEFS[id].band === 'scarce');
  const card = renderPressingCard(new Set([scarceId]), { interactive: false });
  const strip = familyStrip(familyRows(card)[0]);
  assert.ok(strip.kids[0].kids.some(k => k.className === 'pressing-chip-dot'));
});

test('QC1: renderPressingCard draws a Metals row only for tiers reached, none when opts.metals is empty/omitted', () => {
  const owned = new Set([SOLID_IDS[0]]);
  const noMetals = renderPressingCard(owned, { interactive: true });
  assert.equal(noMetals.kids.find(k => k.className === 'pressing-metals'), undefined, 'no Metals row at all with nothing reached');

  const metals = [{ tier: 'bronze', label: 'Bronze', bg: 'BRONZE-BG' }, { tier: 'gold', label: 'Gold', bg: 'GOLD-BG' }];
  const withMetals = renderPressingCard(owned, { interactive: true, metals });
  const block = withMetals.kids.find(k => k.className === 'pressing-metals');
  assert.ok(block);
  const row = block.kids.find(k => k.className === 'pressing-metals-row');
  assert.equal(row.kids.length, 2);
  assert.deepEqual(row.kids.map(cell => cell.kids.find(k => k.className === 'pressing-metal-name').textContent), ['Bronze', 'Gold']);
});

/* ---- point 1: "Both Verdigris" / "Yours: X · Friend's: Y" — same shared
   derivation friend-store.js's own pressingLineFor() uses, exercised here
   directly against selectVariantForAlbum since that function has no DOM
   of its own to mock around. ---- */

test('CR11 point 1: same tier on both sides always draws the same pressing', () => {
  const a = selectVariantForAlbum('Shared Artist', 'Shared Album Title', 2);
  const b = selectVariantForAlbum('Shared Artist', 'Shared Album Title', 2);
  assert.deepEqual(a, b);
});

test('CC6: two albums with the same title but different artists draw independently', () => {
  // same shape as the point-2 "guaranteed real difference" test below --
  // walk fixed candidate artists until one actually draws a different
  // pressing than the first, rather than asserting on a pair that might
  // coincidentally match.
  const first = selectVariantForAlbum('Artist Alpha', 'Same Title', 3);
  let found = null;
  for(const artist of ['Artist Bravo', 'Artist Charlie', 'Artist Delta', 'Artist Echo']){
    const other = selectVariantForAlbum(artist, 'Same Title', 3);
    if(!deepEqualVariant(other, first)){ found = other; break; }
  }
  assert.ok(found, 'at least one candidate artist draws a different pressing than Artist Alpha');
});

function deepEqualVariant(a, b){ return a.tier === b.tier && a.variant === b.variant; }

test('CR11 point 1: selectVariantForAlbum agrees with selectVariant for a real track of the same artist+album+tier', () => {
  const t = albumTrack('Agreement Check', { lossless: true, bits: 24, rate: 96000 });
  assert.deepEqual(selectVariantForAlbum(t.tags.artist, 'Agreement Check', 3), selectVariant(t));
});

test('CR11 point 1: a lossy-tier copy named by its key alone draws Jet regardless of artist/album', () => {
  assert.equal(selectVariantForAlbum('Any Artist', 'Any Album At All', 1).variant, 'jet');
});

/* ---- point 2: the in-common line, same-tier vs. different-tier ---- */

test('CR11 point 2: same tier on both sides reads "Both <name>"', () => {
  const item = { artist: 'Common Artist', title: 'Common Ground', my_quality_tier: 2, their_quality_tier: 2 };
  const line = pressingLineFor(item, 'ken');
  const def = getVariantDef(selectVariantForAlbum('Common Artist', 'Common Ground', 2).variant);
  assert.equal(line, 'Both ' + def.name);
});

test('CR11 point 2: different tiers that happen to draw different pressings read "Yours: X · <handle>’s: Y"', () => {
  const drawn = (title, tier) => selectVariantForAlbum('Diff Artist', title, tier).variant;
  const title = Array.from({length: 50}, (_, i) => 'Pressing ' + i).find(x => drawn(x, 3) !== drawn(x, 2));
  assert.ok(title, 'at least one of the candidates draws differently at tier 2 and tier 3');
  const item = { artist: 'Diff Artist', title, my_quality_tier: 3, their_quality_tier: 2 };
  const line = pressingLineFor(item, 'ken');
  const mine = getVariantDef(selectVariantForAlbum('Diff Artist', title, 3).variant);
  const theirs = getVariantDef(selectVariantForAlbum('Diff Artist', title, 2).variant);
  assert.equal(line, 'Yours: ' + mine.name + ' · ken’s: ' + theirs.name);
});

// PC2 (docs/76_PRESSINGS_388.md): only its owner's device knows whether a
// lossy copy pressed in a Color, so the line never guesses.
test('PC2: a lossy copy on either side shows no line', () => {
  assert.equal(pressingLineFor({ artist: 'A', title: 'T', my_quality_tier: 1, their_quality_tier: 2 }, 'ken'), null);
  assert.equal(pressingLineFor({ artist: 'A', title: 'T', my_quality_tier: 2, their_quality_tier: 1 }, 'ken'), null);
});

test('CR11 point 2: a missing tier on either side (an old, unmigrated row) shows no line at all', () => {
  assert.equal(pressingLineFor({ title: 'No Tiers Yet', my_quality_tier: null, their_quality_tier: 2 }, 'ken'), null);
  assert.equal(pressingLineFor({ title: 'No Tiers Yet', my_quality_tier: 2, their_quality_tier: null }, 'ken'), null);
});

/* ---- QC3 (docs/24_QUIET_COUNTS.md), GS8 (docs/30_GROOVES_AND_SHELF.md
   point 1-2): staff picks ("in rotation" now, caps at 5) and stat rows
   without counts-as-progress -- storeWallSection's own no-count heading/
   empty-slot removal, and storeStat's accent flag, the one mechanism that
   put "Followers"/"In common" in amber on the stats row above both
   crates. ---- */

test('QC3 point 3-4: storeStat never carries the accent class unless explicitly asked -- the mechanism every stats row above now relies on', () => {
  assert.equal(storeStat('Records', 12).className, 'store-stat');
  assert.equal(storeStat('Staff picks', 3, false).className, 'store-stat');
  assert.equal(storeStat('In common', 5, true).className, 'store-stat accent', 'the flag itself still works -- nothing left in storefront.js/friend-store.js passes it anymore');
});

test('WS1 point 1: storeWallSection heading has no "of 5", and real picks stand on the ledge with no empty pin', () => {
  const pick = { title: 'A Real Pick', artist: 'Someone', release_id: 'a1' };
  const section = storeWallSection([pick]);
  const head = section.kids.find(k => k.className === 'store-section-head');
  assert.equal(head.kids[0].textContent, 'On the wall');
  assert.equal(section.kids.find(k => k.className === 'store-wall-caption'), undefined, 'PS2: no "in rotation" caption');
  const ledge = section.kids.find(k => k.className === 'store-wall-ledge');
  const pins = ledge.kids.find(k => k.className === 'store-ledge-pins');
  assert.equal(pins.kids.length, 1, 'no empty pin alongside the one real pick');
  assert.deepEqual(ledge.kids.map(k => k.className), ['store-ledge-pins', 'store-wall-rail', 'store-ledge-names'],
    'PS2: one flat rail under the pins, no wooden top or lip');
});

// The wall lamp (profile room, idea 4): since PS6 the sketch's pendant at
// the end of the heading and its glow laid over the whole wall, both
// hidden from screen readers; how full the glow is by time of day is
// CSS's call from <html>'s data-day-phase.
test('wall lamp: the heading ends with the pendant and the glow covers the wall last', () => {
  const section = storeWallSection([{ title: 'Album', artist: 'Artist', release_id: 'a1' }]);
  const head = section.kids.find(k => k.className === 'store-section-head');
  const lamp = head.kids[head.kids.length - 1];
  assert.equal(lamp.className, 'store-wall-lamp');
  assert.equal(lamp.attrs['aria-hidden'], 'true');
  assert.deepEqual(lamp.kids.map(k => k.className),
    ['store-wall-lamp-cord', 'store-wall-lamp-shade', 'store-wall-lamp-bulb']);
  const light = section.kids[section.kids.length - 1];
  assert.equal(light.className, 'store-wall-light');
  assert.equal(light.attrs['aria-hidden'], 'true');
  assert.deepEqual(light.kids.map(k => k.className),
    ['store-wall-light-glow']);
});

test('wall lamp: an empty wall still has its lamp and light', () => {
  const section = storeWallSection([]);
  const head = section.kids.find(k => k.className === 'store-section-head');
  assert.ok(head.kids.some(k => k.className === 'store-wall-lamp'));
  assert.equal(section.kids[section.kids.length - 1].className, 'store-wall-light');
});

test('PS2: three picks stand flat on the wall over one rail, with a name each', () => {
  const picks = [1, 2, 3].map(n => ({ title: 'Pick ' + n, artist: 'A', release_id: 'a' + n }));
  const ledge = storeWallSection(picks).kids.find(k => k.className === 'store-wall-ledge');
  assert.equal(ledge.kids.find(k => k.className === 'store-ledge-pins').kids.length, 3);
  assert.equal(ledge.kids.filter(k => k.className === 'store-wall-rail').length, 1);
  assert.equal(ledge.kids.find(k => k.className === 'store-ledge-names').kids.length, 3);
});

test('WS1 point 1: only the first pin keeps the "must hear" sticker', () => {
  const picks = [
    { title: 'First', artist: 'A', release_id: 'a1' },
    { title: 'Second', artist: 'B', release_id: 'a2' },
  ];
  const section = storeWallSection(picks);
  const pins = section.kids.find(k => k.className === 'store-wall-ledge')
    .kids.find(k => k.className === 'store-ledge-pins').kids;
  assert.ok(pins[0].kids.some(k => k.className === 'store-ledge-sticker'));
  assert.ok(!pins[1].kids.some(k => k.className === 'store-ledge-sticker'));
});

// WS2 (docs/33_WALL_AND_LABELS.md): the found discs' paper labels (a
// zoetrope keeps its own artwork) moved with the discs to side B's inner
// sleeve in PS3 (docs/50_PROFILE_SIDES.md); tests/unit/profile-sides.test.js
// covers them there.

test('WS1 point 4: zero picks shows one plain line, no ledge at all', () => {
  const section = storeWallSection([]);
  assert.equal(section.kids.find(k => k.className === 'store-wall-ledge'), undefined);
  assert.equal(section.kids.find(k => k.className === 'store-wall-caption'), undefined);
  const line = section.kids.find(k => k.className === 'store-loading');
  assert.equal(line.textContent, 'Pin a record to put it on the wall.');
});

/* ---- UN14 (docs/36_UNIFORMITY.md point 2/3/5): the wall cubby's own
   found-list cap (0/1/2/3/5 -> 0/1/2/3/3) and its caption text, both
   extracted as pure functions (wallFoundList/wallFoundCaption) so they're
   testable with no DOM or achievements.js involved. ---- */

test('UN14 point 2: wallFoundList caps at 3 regardless of how many are found', () => {
  for(const n of [0, 1, 2, 3, 5]){
    const collection = {};
    for(let i = 0; i < n; i++) collection['p' + i] = {id: 'p' + i, discoveredAt: i};
    assert.equal(wallFoundList(collection, []).length, Math.min(n, 3), `${n} found -> ${Math.min(n, 3)} sections`);
  }
});

test('UN14 point 2: wallFoundList sorts newest-first across pressings and metals together', () => {
  const collection = {old: {id:'old', discoveredAt: 100}, new: {id:'new', discoveredAt: 300}};
  const achievements = [{id:'mid', updatedAt: 200}];
  const found = wallFoundList(collection, achievements);
  assert.deepEqual(found.map(f => f.rec.id), ['new', 'mid', 'old']);
});

test('UN14 point 3: wallFoundCaption with a saved phase reads "PHASE · DATE"', () => {
  const caption = wallFoundCaption('pressing', 'twilight', new Date('2026-11-09T12:00:00Z').getTime());
  assert.equal(caption, 'DUSK · 9 NOV');
});

test('UN14 point 3: wallFoundCaption with no saved phase is just the date, never a leading "· "', () => {
  const caption = wallFoundCaption('pressing', undefined, new Date('2026-11-09T12:00:00Z').getTime());
  assert.equal(caption, '9 NOV');
  assert.ok(!caption.startsWith('·'));
});

test('UN14 point 3: wallFoundCaption for a metal is unaffected (always has a phase-equivalent word)', () => {
  const caption = wallFoundCaption('metal', undefined, new Date('2026-11-09T12:00:00Z').getTime());
  assert.equal(caption, 'METAL · NOV');
});

// UN14 point 5's three discs and empty line moved to side B's inner sleeve
// in PS3 (docs/50_PROFILE_SIDES.md); tests/unit/profile-sides.test.js covers
// them there. The wall itself now holds only the pins and the light.
test('PS3: the wall holds no found pressings, even when some are found', () => {
  S.collection.a = {albumId:'a', variant:'oxblood', pattern:'solid', name:'A', discoveredAt: 500};
  const section = storeWallSection([]);
  assert.equal(section.kids.find(k => k.className === 'store-wall-found-wrap'), undefined);
  assert.ok(!section.kids.some(k => k.textContent === 'Play an album start to finish…'));
  delete S.collection.a;
});

// Worn spines (profile room, idea 5): a spine's wear is its album's RW7
// stage, from full plays (S.sessionCounts) and age since first play
// (S.albumFirstPlayed) -- the same stage its sleeve shows in the crate --
// and Show wear off keeps every spine new.
test('shelfSpineWear: follows full plays the way the crate does, and Show wear off keeps it new', () => {
  const was = { counts: S.sessionCounts, first: S.albumFirstPlayed, show: S.showWear };
  S.sessionCounts = { fresh: 2, light: 25, worn: 120, loved: 320 };
  S.albumFirstPlayed = {};
  S.showWear = true;
  assert.equal(shelfSpineWear('never-played'), 'new');
  assert.equal(shelfSpineWear('fresh'), 'new');
  assert.equal(shelfSpineWear('light'), 'light');
  assert.equal(shelfSpineWear('worn'), 'worn');
  assert.equal(shelfSpineWear('loved'), 'loved');
  S.showWear = false;
  assert.equal(shelfSpineWear('loved'), 'new');
  S.sessionCounts = was.counts; S.albumFirstPlayed = was.first; S.showWear = was.show;
});

test('PS2: the chart card gets a Signs row for an earned sign, after Zoetropes', () => {
  const card = renderPressingCard(new Set(['bagua', 'year-rat']));
  const rows = familyRows(card);
  assert.deepEqual(rows.map(familyLabel), ['Signs']);
  assert.equal(familyStrip(rows[0]).kids.length, 2);
});

test('PS3: ownedKongoPressingIds() holds an album\'s Kongo pressing at twelve, and the chart gets a Kongo row after Signs', () => {
  const t = albumTrack('Kongo Chart Album', { lossless: true, bits: 24, rate: 96000 });
  t.details = { genre: 'Hip-Hop' };
  S.tracks = [t];
  S.mergedStats = null;
  S.sessionCounts = { [albumKey(t)]: 11 };
  assert.deepEqual(ownedKongoPressingIds(), new Set());
  S.sessionCounts = { [albumKey(t)]: 12 };
  assert.equal(ownedKongoPressingIds().size, 1);
  S.sessionCounts = {};
  const rows = familyRows(renderPressingCard(new Set(['bagua', 'kongo-dikenga'])));
  assert.deepEqual(rows.map(familyLabel), ['Signs', 'Kongo']);
});

test('renderPressingCard: a chip is painted at the small size, not the platter\'s', async () => {
  const paint = await import('../../src/record-art/pressing-paint.js');
  const widths = [];
  paint.clearPressingCache();
  paint.setCanvasMaker(() => ({ set width(w){ widths.push(w); }, height: 0, getContext(){ return {}; } }));
  try{ renderPressingCard(new Set(['lapis', 'soot']), {interactive: true}); }
  finally{ paint.setCanvasMaker(() => null); }
  assert.deepEqual(widths.sort((a, b) => a - b), [paint.MARBLE_SIZES.small, paint.PRESSING_SIZES.small]);
});
