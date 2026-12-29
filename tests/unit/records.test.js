// src/profile/records.js — the profile's Records section (ten records, a
// disc peeking out of any sleeve with an unlocked pressing or metal) and
// the Records screen (All / Pressings). The DOM is a tiny stub; the rest of
// the profile cluster (storefront.js, screens.js) and the modules that
// would pull in a browser (thumbs, peek, achievements) are stopped at the
// door, the same way tests/unit/profile.test.js does it.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

function fakeEl(){
  const children = [];
  const attrs = {};
  const listeners = {};
  const node = {
    style: {}, dataset: {}, className: '', textContent: '',
    // renderRecordsScreen's own tab-switcher clears the body this way
    // before re-rendering in place (BD19) -- matches real DOM semantics
    // for that one case.
    set innerHTML(v){ if(v === '') children.length = 0; },
    get innerHTML(){ return ''; },
    appendChild(child){ children.push(child); return child; },
    // UN12 (docs/36_UNIFORMITY.md point 14): storePressingsTeaserRow()
    // splices its disc-dots chip row in before navRow()'s own label via a
    // real insertBefore() -- `ref === null` (insert at the end) is never
    // used by that call site, so it's not implemented here.
    insertBefore(child, ref){ children.splice(children.indexOf(ref), 0, child); return child; },
    get firstChild(){ return children[0]; },
    get childNodes(){ return children; },
    get children(){ return children; },
    setAttribute(k, v){ attrs[k] = String(v); },
    getAttribute(k){ return k in attrs ? attrs[k] : null; },
    addEventListener(type, fn){ listeners[type] = fn; },
    click(){ if(listeners.click) listeners.click(); },
  };
  return node;
}
function el(tag, cls, text){ const e = fakeEl(); e.tag = tag; if(cls) e.className = cls; if(text !== undefined) e.textContent = text; return e; }
globalThis.document = { createElement(tag){ const e = fakeEl(); e.tag = tag; return e; } };

mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: { el, $(){ return fakeEl(); } },
});
// BD14c (docs/38_BEFORE_THE_DOMAIN.md): recordCell() now builds a house
// sleeve for a no-art cell -- mocked away for the same `?raw` SVG-import
// reason as every other such test file; nothing here reads a built
// sleeve's actual markup.
mock.module(new URL('../../src/ui/house-sleeve.js', import.meta.url).href, {
  namedExports: {
    buildHouseSleeve(){ return fakeEl(); },
    houseSleeveKind(){ return 'wordmark'; },
    plainSleeveKind(){ return 'wordmark'; },
  },
});
let mockAchievements = [], mockOwned = [];
mock.module(new URL('../../src/history/achievements.js', import.meta.url).href, {
  namedExports: {
    achievementsList(){ return mockAchievements; },
    ownedPressingIds(){ return new Set(mockOwned); },
    ownedRarePressingIds(){ return new Set(); },
    ownedZoetropePressingIds(){ return new Set(); },
    ownedSignPressingIds(){ return new Set(); },
    ownedKongoPressingIds(){ return new Set(); },
  },
});
const thumbURL = {};
mock.module(new URL('../../src/library/thumbs.js', import.meta.url).href, {
  namedExports: { thumbURL },
});
mock.module(new URL('../../src/record-art/peek.js', import.meta.url).href, {
  namedExports: { peekBackgroundFor(){ return 'RARE-LOOK'; } },
});
const pressingCardCalls = [];
const openedInCrate = [];
mock.module(new URL('../../src/profile/storefront.js', import.meta.url).href, {
  namedExports: {
    renderPressingCard(owned, opts){ pressingCardCalls.push(opts); return el('div','pressing-card'); },
    openAlbumInCrate(albumId){ openedInCrate.push(albumId); },
  },
});
// SH1 (docs/18_SHARE.md): records.js's own new Pressings-screen Share
// button imports openShareSheet from share/sheet.js, which would otherwise
// reach the real share composer chain — stopped at the door here too.
const openShareSheetCalls = [];
mock.module(new URL('../../src/share/sheet.js', import.meta.url).href, {
  namedExports: { openShareSheet(opts){ openShareSheetCalls.push(opts); } },
});
// the card's own drawing needs a canvas; the Share button only borrows its
// sort (tests/unit/share.test.js covers that)
mock.module(new URL('../../src/share/pressings-card.js', import.meta.url).href, {
  namedExports: { sortPressingsNewestFirst(records){ return [...records]; } },
});

// RL5: the button itself is tests/unit/to-top.test.js's; here, only that
// the screen has one.
mock.module(new URL('../../src/ui/to-top.js', import.meta.url).href, {
  namedExports: { addToTop(host){ host.appendChild(el('button', 'to-top')); } },
});

// RL2 (docs/62_RECORDS_LISTENING.md): which records have earned a sign or
// a Kongo pressing, set per test.
let mockSigns = {}, mockKongo = {};
mock.module(new URL('../../src/record-art/signs.js', import.meta.url).href, {
  namedExports: {
    albumSigns(t){ return mockSigns[t.tags.album] || []; },
    albumKongo(t){ return mockKongo[t.tags.album] || null; },
  },
});
const { S } = await import('../../src/state.js');
const { albumKey, getVariantDef, variantBackground } = await import('../../src/record-art/tiers.js');
const { metalBackground } = await import('../../src/record-art/metals.js');
const R = await import('../../src/profile/records.js');

function track(album, artist, extra = {}){
  return {id: album + '|' + artist, art: null, tags: {title: 't', artist, album, albumArtist: artist, track: 1, disc: 1}, ...extra};
}
function reset(){
  S.tracks = []; S.achievements = {}; S.collection = {}; mockAchievements = []; mockOwned = [];
  Object.keys(thumbURL).forEach(k => delete thumbURL[k]);
  S.profileView = {screen: 'home', recordsFilter: 'all'};
}
function walk(node, out = []){ out.push(node); (node.childNodes || []).forEach(c => walk(c, out)); return out; }
const byClass = (root, cls) => walk(root).filter(n => (' ' + n.className + ' ').includes(' ' + cls + ' '));

test('earnedFor: nothing unlocked is null', () => {
  reset();
  assert.equal(R.earnedFor('x'), null);
});

test('earnedFor: an unlocked pressing gives its own disc and catalogue name', () => {
  reset();
  S.collection.a = {albumId: 'a', variant: 'oxblood', pattern: 'solid', name: 'Album A'};
  const e = R.earnedFor('a');
  assert.equal(e.kind, 'pressing');
  assert.equal(e.label, 'Oxblood');
  assert.equal(e.bg, variantBackground(getVariantDef('oxblood')));
});

test('earnedFor: a metal outranks the pressing (rare > metal > pressing, like the platter)', () => {
  reset();
  S.collection.a = {albumId: 'a', variant: 'oxblood', pattern: 'solid', name: 'Album A'};
  S.achievements.a = {albumId: 'a', tier: 'gold'};
  const e = R.earnedFor('a');
  assert.equal(e.kind, 'metal');
  assert.equal(e.label, 'Gold');
  assert.equal(e.bg, metalBackground('gold'));
});

test('metalDisc: a rare uses the album\'s own look when its track is in the library, a fallback when not', () => {
  reset();
  const t = track('Rare One', 'X');
  S.tracks = [t];
  assert.equal(R.metalDisc({albumId: albumKey(t), tier: 'rare'}), 'RARE-LOOK');
  assert.match(R.metalDisc({albumId: 'gone', tier: 'rare'}), /gradient/);
});

test('recordLetter: plain letters, accents folded, everything else is #', () => {
  assert.equal(R.recordLetter('abbey road'), 'A');
  assert.equal(R.recordLetter('Élan'), 'E');
  assert.equal(R.recordLetter('"Heroes"'), 'H');
  assert.equal(R.recordLetter('1989'), '#');
  assert.equal(R.recordLetter(''), '#');
});

test('recordsCountLine (QC1): just the record count, singular/plural — no pressing/metal totals', () => {
  assert.equal(R.recordsCountLine(1), '1 record');
  assert.equal(R.recordsCountLine(212), '212 records');
});

test('reachedMetals (QC1): one entry per tier reached, highest tier last, nothing for tiers not reached', () => {
  mockAchievements = [
    {albumId: 'a', tier: 'silver', name: 'A', artist: '', updatedAt: 1},
    {albumId: 'b', tier: 'bronze', name: 'B', artist: '', updatedAt: 2},
    {albumId: 'c', tier: 'silver', name: 'C', artist: '', updatedAt: 3},
  ];
  const metals = R.reachedMetals();
  assert.deepEqual(metals.map(m => m.tier), ['bronze', 'silver']);
  assert.deepEqual(metals.map(m => m.label), ['Bronze', 'Silver']);
  mockAchievements = [];
  assert.deepEqual(R.reachedMetals(), []);
});

test('libraryRecords: one entry per album, A-Z, preferring the album thumbnail over embedded art', () => {
  reset();
  const b = track('Bravo', 'Y', {art: 'blob:bravo'});
  const a1 = track('Alpha', 'X'), a2 = {...track('Alpha', 'X'), id: 'second'};
  S.tracks = [b, a1, a2];
  thumbURL['album:' + albumKey(b)] = 'blob:thumb-bravo';
  const recs = R.libraryRecords();
  assert.deepEqual(recs.map(r => r.name), ['Alpha', 'Bravo']);
  assert.equal(recs[1].art, 'blob:thumb-bravo');
  assert.equal(recs[0].art, null);
});

// GS11 (docs/30_GROOVES_AND_SHELF.md, Ken: "'the shelves' should replace
// the 'records' menu on the profile"): storeRecordsSection()'s own
// records-preview grid is gone -- storeShelvesSection() (storefront.js,
// covered in profile.test.js) is the one crate-browsing entry point on
// the profile home now, with its own "Browse all" opening into this same
// screen via storefront.js's own openRecords() (BD19 moved it there from
// this file, since only storefront.js still needs renderProfile() for the
// cross-screen jump; not covered here, this file no longer imports it).
// storePressingsTeaserRow() is the one piece of the old section still
// drawn on the profile home.

// UN12 (docs/36_UNIFORMITY.md point 14, decision 14): the row is a plain
// navRow() now (shared parts, src/ui/parts.js) -- a fixed label/value
// ("Pressings & metals" / "Everything you've found, newest first") rather
// than a count-dependent caption ("No counts"). The disc-dots chip row is
// the one thing still count-dependent, so that's what these two tests
// cover now instead of the old small-caption text.
test('storePressingsTeaserRow: a disc dot per pressing/metal found, and calls its onOpenPressings on click', () => {
  reset();
  S.collection.a = {albumId: 'a', variant: 'woad-madder', pattern: 'swirl', name: 'A album'};
  mockAchievements = [{albumId: 'b', tier: 'gold', name: 'B', artist: '', updatedAt: 1}];
  let opened = 0;
  const row = R.storePressingsTeaserRow(()=> opened++);
  const label = byClass(row, 'p-nav-label')[0];
  const value = byClass(row, 'p-nav-value')[0];
  assert.equal(label.textContent, 'Pressings & metals');
  assert.equal(value, undefined, 'PS1: no second line');
  const chips = byClass(row, 'store-records-chips')[0];
  assert.equal(chips.childNodes.length, 2, 'one dot for the pressing, one for the metal');
  row.click();
  assert.equal(opened, 1, 'the caller\'s own cross-screen nav runs on click (BD19 -- this file no longer knows about profileView navigation itself)');
});

test('storePressingsTeaserRow: no chips when nothing is unlocked yet, label unchanged, no second line', () => {
  reset();
  const row = R.storePressingsTeaserRow();
  const label = byClass(row, 'p-nav-label')[0];
  const value = byClass(row, 'p-nav-value')[0];
  assert.equal(label.textContent, 'Pressings & metals');
  assert.equal(value, undefined, 'PS1: no second line');
  assert.equal(byClass(row, 'store-records-chips').length, 0, 'the empty chip row is never appended');
});

test('renderRecordsScreen(all): letter heads group the records', () => {
  reset();
  S.tracks = [track('Alpha', 'X'), track('Apple', 'X'), track('Bravo', 'Y')];
  const body = fakeEl();
  R.renderRecordsScreen(body);
  const letters = byClass(body, 'records-letter').map(n => n.textContent);
  assert.deepEqual(letters, ['A', 'B']);
  assert.equal(byClass(body, 'rec-cell').length, 3);
});

test('renderRecordsScreen(pressings): the chart, then Colors, Effects and Metals groups', () => {
  reset();
  pressingCardCalls.length = 0;
  S.profileView.recordsFilter = 'pressings';
  S.collection.a = {albumId: 'a', variant: 'oxblood', pattern: 'solid', name: 'A', artist: ''};
  S.collection.b = {albumId: 'b', variant: 'woad-madder', pattern: 'swirl', name: 'B', artist: ''};
  mockAchievements = [{albumId: 'c', tier: 'silver', name: 'C', artist: ''}];
  const body = fakeEl();
  R.renderRecordsScreen(body);
  assert.equal(pressingCardCalls.length, 1);
  assert.equal(pressingCardCalls[0].interactive, true);
  assert.deepEqual(pressingCardCalls[0].metals.map(m => m.tier), ['silver']);
  const heads = byClass(body, 'records-group-head').map(h => h.childNodes[0].textContent);
  assert.deepEqual(heads, ['Colors', 'Effects', 'Metals']);
  assert.equal(byClass(body, 'pulled').length, 3);
});

// WS2 (docs/33_WALL_AND_LABELS.md): every pressing/metal disc on this
// screen gets the shared paper label (18-storefront.css's .paper-label-
// sm) -- except a zoetrope, which keeps its own disc artwork (variant
// Background()'s only `url(...)` case).
test('renderRecordsScreen(pressings): an ordinary pressing disc carries the paper label', () => {
  reset();
  S.profileView.recordsFilter = 'pressings';
  S.collection.a = {albumId: 'a', variant: 'oxblood', pattern: 'solid', name: 'A', artist: ''};
  const body = fakeEl();
  R.renderRecordsScreen(body);
  const disc = byClass(body, 'rec-disc')[0];
  assert.ok(byClass(disc, 'paper-label-sm').length, 'an ordinary pressing disc gets the label');
});

// LH1 (docs/62_RECORDS_LISTENING.md, Ken: "records throughout the app
// should have a paper label and a hole in the center"): zoetropes too.
test('renderRecordsScreen(pressings): a zoetrope disc keeps its artwork and gets the paper label too', () => {
  reset();
  S.profileView.recordsFilter = 'pressings';
  S.collection.a = {albumId: 'a', variant: 'lotus', pattern: 'zoetrope', name: 'A', artist: ''};
  const body = fakeEl();
  R.renderRecordsScreen(body);
  const disc = byClass(body, 'rec-disc')[0];
  assert.ok(disc.style.background.includes('url('), 'sanity: this variant really does resolve to an image background');
  assert.equal(byClass(disc, 'paper-label-sm').length, 1, 'the paper label and its hole sit over the middle of its art');
});

test('renderRecordsScreen(pressings): empty state when nothing is unlocked', () => {
  reset();
  S.profileView.recordsFilter = 'pressings';
  const body = fakeEl();
  R.renderRecordsScreen(body);
  const empty = byClass(body, 'profile-empty')[0];
  assert.ok(empty);
  assert.equal(empty.childNodes[0].textContent, 'Pressings and metals show up here as you listen.');
  assert.equal(byClass(body, 'records-group-head').length, 0);
});

test('renderRecordsScreen: tapping the other tab switches the filter and re-renders in place', () => {
  reset();
  const body = fakeEl();
  R.renderRecordsScreen(body);
  // UN13 point 4: a plain segmented() (shared parts) now, in place of
  // the old hand-built .records-tabs row -- its buttons carry
  // aria-pressed, not aria-selected.
  const tabs = byClass(body, 'p-seg')[0].childNodes;
  assert.equal(tabs[0].getAttribute('aria-pressed'), 'true');
  tabs[1].click();
  assert.equal(S.profileView.recordsFilter, 'pressings');
  // BD19: the tab switch re-renders this same screen in place
  // (body.innerHTML = ''; renderRecordsScreen(body)) rather than
  // round-tripping through screens.js's renderProfile() -- this file no
  // longer imports that back.
  const newTabs = byClass(body, 'p-seg')[0].childNodes;
  assert.equal(newTabs[1].getAttribute('aria-pressed'), 'true', 'the re-rendered screen now shows Pressings as active');
});

// RT2 (docs/61_PROFILE_SCREENS.md): a record on the Pressings tab opens the
// crate at its place in the library; one whose files are gone doesn't.
test('renderRecordsScreen(pressings): a record still in the library opens in the crate, by tap or key', () => {
  reset();
  openedInCrate.length = 0;
  S.profileView.recordsFilter = 'pressings';
  const t = track('Kind of Blue', 'Miles Davis');
  S.tracks = [t];
  const id = albumKey(t);
  S.collection[id] = {albumId: id, variant: 'oxblood', pattern: 'solid', name: 'Kind of Blue', artist: 'Miles Davis'};
  S.collection.gone = {albumId: 'gone', variant: 'oxblood', pattern: 'solid', name: 'Gone', artist: ''};
  const body = fakeEl();
  R.renderRecordsScreen(body);
  const cells = byClass(body, 'rec-cell');
  assert.equal(cells.length, 2);
  const live = cells.find(c => c.getAttribute('role') === 'button');
  const still = cells.find(c => c.getAttribute('role') !== 'button');
  assert.ok(live && still, 'one opens, one stays a picture');
  assert.equal(live.getAttribute('tabindex'), '0');
  assert.equal(live.getAttribute('aria-label'), 'Open Kind of Blue, Miles Davis in the library');
  live.click();
  assert.deepEqual(openedInCrate, [id]);
  still.click();
  assert.deepEqual(openedInCrate, [id]);
});

// RL1 (docs/62_RECORDS_LISTENING.md): newest first, with the day found.
test('renderRecordsScreen(pressings): each group is newest first, with the day it was found', () => {
  reset();
  S.profileView.recordsFilter = 'pressings';
  const now = new Date();
  const day = d => new Date(now.getFullYear(), 0, d).getTime();
  S.collection.a = {albumId: 'a', variant: 'oxblood', pattern: 'solid', name: 'Older', artist: '', discoveredAt: day(2)};
  S.collection.b = {albumId: 'b', variant: 'oxblood', pattern: 'solid', name: 'Newer', artist: '', discoveredAt: day(9)};
  S.collection.c = {albumId: 'c', variant: 'oxblood', pattern: 'solid', name: 'Undated', artist: ''};
  const body = fakeEl();
  R.renderRecordsScreen(body);
  const names = byClass(body, 'rec-artist').map(n => n.textContent);
  assert.deepEqual(names, ['Newer', 'Older', 'Undated']);
  const found = byClass(body, 'rec-found').map(n => n.textContent);
  assert.deepEqual(found, ['Found Jan 9', 'Found Jan 2']);
  assert.equal(R.foundOn(new Date(2025, 2, 4).getTime(), new Date(2026, 0, 1).getTime()), 'Found Mar 4, 2025');
  assert.equal(R.foundOn(undefined), '');
});

// RL2: Signs and Kongo rows, between Effects and Metals.
test('renderRecordsScreen(pressings): records that earned a sign or a Kongo pressing get their own rows', () => {
  reset();
  S.profileView.recordsFilter = 'pressings';
  S.tracks = [track('Thriller', 'Michael Jackson'), track('Illmatic', 'Nas'), track('Plain', 'Someone')];
  mockSigns = {Thriller: ['sign-virgo', 'year-rat']};
  mockKongo = {Illmatic: 'kongo-dikenga'};
  mockAchievements = [{albumId: 'x', tier: 'gold', name: 'X', artist: ''}];
  try{
    const body = fakeEl();
    R.renderRecordsScreen(body);
    const heads = byClass(body, 'records-group-head').map(h => h.childNodes[0].textContent);
    assert.deepEqual(heads, ['Signs', 'Kongo', 'Metals']);
    const labels = byClass(body, 'rec-label').map(l => l.childNodes[l.childNodes.length - 1].textContent);
    assert.deepEqual(labels.slice(0, 3), ['Virgo', 'Rat', 'Dikenga dia Kongo']);
    const items = R.signAndKongoItems();
    assert.deepEqual(items.signs.map(i => i.name), ['Thriller', 'Thriller']);
    assert.equal(items.kongo[0].albumId, albumKey(S.tracks[1]));
  } finally { mockSigns = {}; mockKongo = {}; }
});

// RL4: the letter strip on All records.
test('renderRecordsScreen(all): a letter strip jumps to each letter, or the next one with records', () => {
  reset();
  S.tracks = [track('Aja', 'Steely Dan'), track('Mezzanine', 'Massive Attack')];
  const body = fakeEl();
  R.renderRecordsScreen(body);
  const strip = byClass(body, 'records-strip')[0];
  assert.ok(strip, 'a strip with two letters');
  const letters = byClass(strip, 'records-strip-letter');
  assert.equal(letters.length, 27);
  assert.equal(byClass(strip, 'empty').length, 25);
  const heads = byClass(body, 'records-letter');
  const scrolled = [];
  heads.forEach(h => { h.scrollIntoView = () => scrolled.push(h.textContent); });
  letters[12].click(); // M
  letters[1].click();  // B has none: the next letter with records is M
  letters[0].click();  // A
  assert.deepEqual(scrolled, ['M', 'M', 'A']);
});

test('renderRecordsScreen(all): no strip with a single letter', () => {
  reset();
  S.tracks = [track('Aja', 'Steely Dan'), track('Abbey Road', 'The Beatles')];
  const body = fakeEl();
  R.renderRecordsScreen(body);
  assert.equal(byClass(body, 'records-strip').length, 0);
});

// PS1 (docs/62_RECORDS_LISTENING.md): the sort switch and the shorter row.
test('PS1: the Pressings tab sorts newest first or A to Z, and remembers the choice', () => {
  const store = {};
  globalThis.localStorage = { getItem(k){ return k in store ? store[k] : null; }, setItem(k, v){ store[k] = String(v); } };
  try{
    reset();
    S.profileView.recordsFilter = 'pressings';
    S.collection.a = {albumId: 'a', variant: 'oxblood', pattern: 'solid', name: 'Zebra', artist: '', discoveredAt: 9};
    S.collection.b = {albumId: 'b', variant: 'oxblood', pattern: 'solid', name: 'Apple', artist: '', discoveredAt: 2};
    const body = fakeEl();
    R.renderRecordsScreen(body);
    assert.deepEqual(byClass(body, 'rec-artist').map(n => n.textContent), ['Zebra', 'Apple'], 'newest first by default');
    const chips = byClass(body, 'pressings-sort-chip');
    assert.deepEqual(chips.map(c => c.textContent), ['Newest', 'A to Z']);
    assert.equal(chips[0].getAttribute('aria-checked'), 'true');
    chips[1].click();
    assert.equal(R.pressingsSort(), 'az');
    assert.deepEqual(byClass(body, 'rec-artist').map(n => n.textContent), ['Apple', 'Zebra'], 'A to Z after the switch');
    assert.equal(byClass(body, 'pressings-sort-chip')[1].getAttribute('aria-checked'), 'true');
  } finally { delete globalThis.localStorage; }
});

test('PS1: the Profile row is just "Pressings & metals", with no second line', () => {
  reset();
  const row = R.storePressingsTeaserRow(() => {});
  assert.equal(byClass(row, 'p-nav-value').length, 0);
});

test('pressingDisc: painted at the small size, since every disc it draws is a little one', async () => {
  const paint = await import('../../src/record-art/pressing-paint.js');
  const widths = [];
  paint.clearPressingCache();
  paint.setCanvasMaker(() => ({ set width(w){ widths.push(w); }, height: 0, getContext(){ return {}; } }));
  try{ R.pressingDisc({variant: 'soot'}); }
  finally{ paint.setCanvasMaker(() => null); }
  assert.deepEqual(widths, [paint.PRESSING_SIZES.small]);
});

// Ken, 2026-12-29: "The cover art doesn't show on the pressing share cards."
// A record that came through an account backup has no art of its own (it's
// a runtime-only URL). The list found the cover anyway and the card didn't.
test('Share on Pressings hands the card the same covers the list shows', async () => {
  reset();
  S.profileView.recordsFilter = 'pressings';
  openShareSheetCalls.length = 0;
  mockOwned = ['oxblood'];
  const t = track('Kind of Blue', 'Miles Davis', {art: 'blob:song-art'});
  S.tracks = [t];
  const inLibrary = albumKey(t);
  const add = (id, extra) => { S.collection[id] = {albumId: id, variant: 'oxblood', pattern: 'solid', name: id, artist: '', ...extra}; };
  add('thumb'); thumbURL['album:thumb'] = 'blob:thumb-art';
  add(inLibrary);
  add('own', {art: 'blob:own-art'});
  add('none');
  const body = fakeEl();
  R.renderRecordsScreen(body);
  byClass(body, 'store-records-share')[0].click();
  for(let i = 0; i < 200 && !openShareSheetCalls.length; i++) await new Promise(r => setTimeout(r, 5));
  const {card, data} = openShareSheetCalls[0];
  assert.equal(card, 'pressings');
  assert.deepEqual(Object.fromEntries(data.records.map(r => [r.albumId, r.art])),
    {thumb: 'blob:thumb-art', [inLibrary]: 'blob:song-art', own: 'blob:own-art', none: null});
  assert.equal('art' in S.collection.thumb, false, 'the saved record itself is left alone');
});

test('RL5: both tabs have one Back to top button, and switching tabs never leaves two', () => {
  reset();
  S.tracks = [track('Kind of Blue', 'Miles Davis')];
  const body = fakeEl();
  R.renderRecordsScreen(body);
  assert.equal(byClass(body, 'to-top').length, 1);
  byClass(body, 'p-seg')[0].childNodes[1].click();
  assert.equal(S.profileView.recordsFilter, 'pressings');
  assert.equal(byClass(body, 'to-top').length, 1);
});
