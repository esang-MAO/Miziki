// PS3 (docs/50_PROFILE_SIDES.md): side B and the flip on your own
// profile. Covers src/profile/sides.js (the switch and the swipe),
// src/profile/record-side.js (the record) and storefront.js's own profile
// building both sides, signed out and signed in. The mocks stop the same
// module chains at the door as tests/unit/pressings.test.js does.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

function fakeEl(tag){
  let kids = [];
  const attrs = {};
  const listeners = {};
  const e = {
    tag, className: '', textContent: '', style: {}, dataset: {}, attrs, listeners,
    get kids(){ return kids; },
    get children(){ return kids; },
    get childNodes(){ return kids; },
    get firstChild(){ return kids[0] || null; },
    set innerHTML(_v){ kids = []; },
    get innerHTML(){ return ''; },
    classList: { add(c){ e.className += ' ' + c; }, remove(){}, contains(c){ return e.className.split(' ').includes(c); } },
    setAttribute(k, v){ attrs[k] = String(v); },
    getAttribute(k){ return attrs[k] ?? null; },
    removeAttribute(k){ delete attrs[k]; },
    addEventListener(type, fn){ (listeners[type] = listeners[type] || []).push(fn); },
    appendChild(child){ kids.push(child); return child; },
    insertBefore(child){ kids.unshift(child); return child; },
    click(){ (listeners.click || []).forEach(fn => fn()); },
    focus(){}, blur(){},
    offsetWidth: 0,
  };
  return e;
}
function el(tag, cls, text){
  const e = fakeEl(tag);
  if(cls) e.className = cls;
  if(text !== undefined) e.textContent = text;
  return e;
}
globalThis.document = { createElement: tag => fakeEl(tag), documentElement: { scrollHeight: 0 }, addEventListener(){}, removeEventListener(){}, querySelector(){ return null; }, querySelectorAll(){ return []; } };

mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: { $(){ return null; }, el },
});
mock.module(new URL('../../src/ui/house-sleeve.js', import.meta.url).href, {
  namedExports: { buildHouseSleeve(){ return el('div', 'house-sleeve'); }, houseSleeveKind(){ return 'wordmark'; }, plainSleeveKind(){ return 'wordmark'; } },
});
mock.module(new URL('../../src/storage/idb.js', import.meta.url).href, {
  namedExports: { DB: { ok: false, open: async () => false } },
});
const renderProfileMock = mock.fn();
mock.module(new URL('../../src/profile/screens.js', import.meta.url).href, {
  namedExports: { persistProfile: async () => {}, formatDisplayName(n){ return n || ''; }, renderProfile: renderProfileMock },
});
mock.module(new URL('../../src/profile/settings.js', import.meta.url).href, {
  namedExports: { beginSocialSignIn(){} },
});
mock.module(new URL('../../src/shell/pull-refresh.js', import.meta.url).href, {
  namedExports: { triggerProfileRefresh(){} },
});
mock.module(new URL('../../src/shell/routes.js', import.meta.url).href, {
  namedExports: { showRoute(){} },
});
mock.module(new URL('../../src/library/view.js', import.meta.url).href, {
  namedExports: { renderTracks(){}, songRow(){}, groupRow(){} },
});
mock.module(new URL('../../src/library/thumbs.js', import.meta.url).href, {
  namedExports: { restoreThumbs: async () => {}, thumbURL: {}, persistable(rec){ return rec; }, pruneThumbs: async () => {}, persistAlbumLookPref: async () => {} },
});
mock.module(new URL('../../src/share/sheet.js', import.meta.url).href, {
  namedExports: { openShareSheet(){} },
});
mock.module(new URL('../../src/crate/model.js', import.meta.url).href, {
  namedExports: { mostRecentlySpunAlbum(){ return null; }, lastSpunPhrase(){ return ''; }, crateFlatAlbumOrder(){ return []; }, crateLetterFor(){ return 'A'; }, decadeKeyFor(){ return 'undated'; } },
});
mock.module(new URL('../../src/shell/player-overlay.js', import.meta.url).href, {
  namedExports: { openPlayer(){}, openPlayerViaSheet(){}, closePlayer(){} },
});

const sides = await import('../../src/profile/sides.js');
const { renderRecordSide } = await import('../../src/profile/record-side.js');
const { renderStorefrontSection, recordCoverAlbums } = await import('../../src/profile/storefront.js');
const { S } = await import('../../src/state.js');

// depth-first search by class name
function find(node, cls){
  if(!node) return null;
  if(typeof node.className === 'string' && node.className.split(' ').includes(cls)) return node;
  for(const k of node.kids || []){ const f = find(k, cls); if(f) return f; }
  return null;
}
function findAll(node, cls, out = []){
  if(!node) return out;
  if(typeof node.className === 'string' && node.className.split(' ').includes(cls)) out.push(node);
  (node.kids || []).forEach(k => findAll(k, cls, out));
  return out;
}
function texts(node, out = []){
  if(!node) return out;
  if(node.textContent) out.push(node.textContent);
  (node.kids || []).forEach(k => texts(k, out));
  return out;
}

function stubSocial({ enabled = false, auth = null, profile = null, full = null, requests = [] } = {}){
  globalThis.MizikiSocial = {
    status(){ return { enabled, auth }; },
    getPins(){ return []; },
    mizikiAdapter(){ return { albumInfo(){ return null; } }; },
    getAlbumSocial(){ return {}; },
    labelColor(){ return '#000'; },
    async getMyProfile(){ return { ok: true, profile }; },
    async loadProfile(){ return full; },
    async listRequests(){ return { ok: true, requests }; },
    updateProfile(){},
  };
}
const tick = () => new Promise(r => setTimeout(r, 0));

/* ---- the swipe ---- */

test('decideFlip: up past the end of side A turns to B, down at the top of B turns back', () => {
  const { decideFlip, FLIP_SWIPE_PX } = sides;
  assert.equal(decideFlip({ side: 'a', dx: 0, dy: -FLIP_SWIPE_PX, atTop: false, atBottom: true }), 'b');
  assert.equal(decideFlip({ side: 'b', dx: 0, dy: FLIP_SWIPE_PX, atTop: true, atBottom: false }), 'a');
});

test('decideFlip: nothing happens mid-page, for a short swipe, sideways, or the wrong way', () => {
  const { decideFlip } = sides;
  assert.equal(decideFlip({ side: 'a', dx: 0, dy: -200, atTop: false, atBottom: false }), null, 'not at the end of side A');
  assert.equal(decideFlip({ side: 'a', dx: 0, dy: -30, atTop: false, atBottom: true }), null, 'too short');
  assert.equal(decideFlip({ side: 'a', dx: -200, dy: -100, atTop: false, atBottom: true }), null, 'sideways, the shelf swipe');
  assert.equal(decideFlip({ side: 'a', dx: 0, dy: 200, atTop: true, atBottom: true }), null, 'down on side A');
  assert.equal(decideFlip({ side: 'b', dx: 0, dy: 200, atTop: false, atBottom: false }), null, 'not at the top of side B');
  assert.equal(decideFlip({ side: 'b', dx: 0, dy: -200, atTop: true, atBottom: true }), null, 'up on side B');
});

/* ---- the control and the holder ---- */

test('the Room/Record control flips the holder both ways and keeps its pressed button in step', () => {
  sides.resetProfileSide();
  const holder = sides.profileSides(el('div'), el('div'), 'oak');
  const control = sides.sideControl();
  assert.equal(holder.getAttribute('data-side'), 'a');
  assert.equal(holder.getAttribute('data-finish'), 'oak');
  const [room, record] = control.kids;
  assert.equal(room.textContent, 'Room');
  assert.equal(record.textContent, 'Record');
  assert.equal(room.getAttribute('aria-pressed'), 'true');
  record.click();
  assert.equal(holder.getAttribute('data-side'), 'b');
  assert.equal(record.getAttribute('aria-pressed'), 'true');
  assert.equal(room.getAttribute('aria-pressed'), 'false');
  assert.notEqual(holder.getAttribute('data-turn'), null, 'the turn plays');
  room.click();
  assert.equal(holder.getAttribute('data-side'), 'a');
  assert.equal(sides.profileSide(), 'a');
});

test('the swipe on the holder flips to side B and back', () => {
  sides.resetProfileSide();
  const holder = sides.profileSides(el('div'), el('div'), 'walnut');
  const swipe = (y0, y1) => {
    holder.listeners.touchstart.forEach(fn => fn({ touches: [{ clientX: 100, clientY: y0 }] }));
    holder.listeners.touchend.forEach(fn => fn({ changedTouches: [{ clientX: 100, clientY: y1 }] }));
  };
  // no window here: the page counts as both at its top and at its end
  swipe(500, 300);
  assert.equal(holder.getAttribute('data-side'), 'b');
  swipe(300, 500);
  assert.equal(holder.getAttribute('data-side'), 'a');
});

test('a new holder opens on whatever side is current, and resetProfileSide() makes that side A', () => {
  sides.setProfileSide('b');
  assert.equal(sides.profileSides(el('div'), el('div')).getAttribute('data-side'), 'b', 'a re-render keeps side B');
  sides.resetProfileSide();
  assert.equal(sides.profileSides(el('div'), el('div')).getAttribute('data-side'), 'a', 'a new visit opens on side A');
});

/* ---- the record ---- */

test('renderRecordSide: four sleeves fill the 2 by 2 cover, with the name and counts across it', () => {
  const side = renderRecordSide({ name: 'ken', counts: '14 records', covers: [1, 2, 3, 4].map(() => el('div', 'sleeve')) });
  const cover = find(side, 'record-cover');
  assert.ok(!cover.className.includes('record-cover--plain'));
  assert.equal(findAll(cover, 'record-cover-cell').length, 4);
  assert.equal(findAll(cover, 'record-cover-cell--blank').length, 0);
  assert.equal(find(cover, 'record-cover-name').textContent, 'ken');
  assert.equal(find(cover, 'record-cover-counts').textContent, '14 records');
});

test('renderRecordSide: no sleeves is a plain sleeve with just the name', () => {
  const side = renderRecordSide({ name: 'ken', covers: [] });
  const cover = find(side, 'record-cover');
  assert.ok(cover.className.includes('record-cover--plain'));
  assert.equal(find(cover, 'record-cover-grid'), null);
  assert.equal(find(cover, 'record-cover-name').textContent, 'ken');
});

test('renderRecordSide: the list numbers its rows B1 to B4 with their counts, and All opens', () => {
  let opened = 0;
  const rows = [1, 2, 3, 4].map(n => ({ title: 'Song ' + n, sub: 'Artist', count: n + ' plays' }));
  const side = renderRecordSide({ name: 'ken', list: { title: 'Side B', rows, onAll: () => opened++ } });
  const tracks = findAll(side, 'record-track');
  assert.equal(tracks.length, 4);
  assert.deepEqual(tracks.map(t => find(t, 'record-track-pos').textContent), ['B1', 'B2', 'B3', 'B4']);
  assert.equal(find(tracks[2], 'record-track-count').textContent, '3 plays');
  find(find(side, 'record-list'), 'store-chev-link').click();
  assert.equal(opened, 1);
});

/* ---- the cover's records ---- */

test('recordCoverAlbums: wall picks first, most played albums fill the gaps, never twice', () => {
  const picks = [{ release_id: 'p1', title: 'Pick 1', artist: 'A' }, { release_id: 'p2', title: 'Pick 2', artist: 'B' }];
  const played = ['p1', 'm1', 'm2', 'm3'].map(id => ({ albumId: id, display: { name: 'Album ' + id, artist: 'X', art: null } }));
  assert.deepEqual(recordCoverAlbums(picks, played).map(a => a.albumId), ['p1', 'p2', 'm1', 'm2']);
  assert.deepEqual(recordCoverAlbums([], []), [], 'nothing pinned or played: the plain sleeve');
  const many = [1, 2, 3, 4, 5].map(n => ({ release_id: 'p' + n, title: 'P' + n, artist: 'A' }));
  assert.equal(recordCoverAlbums(many, played).length, 4);
});

/* ---- your own profile, both sides ---- */

function resetLibrary(){
  S.collection = {};
  S.achievements = {};
  S.trackPlayCounts = {};
  S.sessionCounts = {};
  S.mergedStats = null;
  S.profile.username = 'ken';
}

test('signed out: the profile opens on side A with the sign-in card there, and side B holds the record and Listening', () => {
  resetLibrary();
  stubSocial({ enabled: true, auth: 'signIn' });
  sides.resetProfileSide();
  const body = el('div');
  renderStorefrontSection(body);
  const holder = find(body, 'profile-sides');
  assert.equal(holder.getAttribute('data-side'), 'a');
  const a = find(holder, 'profile-side--a');
  const b = find(holder, 'profile-side--b');
  assert.ok(find(a, 'store-open-card'), 'the sign-in card stays at the end of side A');
  assert.ok(find(a, 'store-wall'));
  assert.equal(find(a, 'store-listening-row'), null, 'Listening moved off the room');
  assert.equal(find(a, 'store-records-pressings'), null, 'the pressings row moved off the room');
  assert.ok(find(b, 'record-cover'));
  assert.ok(find(b, 'record-list'));
  assert.ok(find(b, 'record-sleeve'));
  assert.ok(find(b, 'store-records-pressings'), 'the pressings row sits under the inner sleeve');
  assert.equal(find(b, 'store-section-digging'), null, 'no digging signed out');
  const kids = find(b, 'record-side').kids;
  assert.equal(kids[kids.length - 1].className, 'store-listening-row', 'Listening is last on side B');
});

test('no account at all draws the same two sides, with no sign-in card', () => {
  resetLibrary();
  stubSocial({ enabled: false });
  sides.resetProfileSide();
  const body = el('div');
  renderStorefrontSection(body);
  const holder = find(body, 'profile-sides');
  assert.equal(find(find(holder, 'profile-side--a'), 'store-open-card'), null);
  assert.ok(find(find(holder, 'profile-side--b'), 'record-cover'));
});

test('side B: a plain sleeve with your name when nothing is pinned or played, and four tracks once played', () => {
  resetLibrary();
  stubSocial({ enabled: false });
  sides.resetProfileSide();
  let body = el('div');
  renderStorefrontSection(body);
  let b = find(body, 'profile-side--b');
  assert.ok(find(b, 'record-cover').className.includes('record-cover--plain'));
  assert.equal(find(b, 'record-cover-name').textContent, 'ken');
  assert.ok(texts(find(b, 'record-list')).includes('Nothing played yet.'));

  for(let i = 1; i <= 6; i++){
    S.trackPlayCounts['t' + i] = 10 * i;
    S.trackDisplay['t' + i] = { title: 'Song ' + i, artist: 'Artist', art: null };
  }
  body = el('div');
  renderStorefrontSection(body);
  b = find(body, 'profile-side--b');
  const tracks = findAll(b, 'record-track');
  assert.equal(tracks.length, 4);
  assert.equal(find(tracks[0], 'record-track-name').kids[0].textContent, 'Song 6', 'most played first');
  assert.equal(find(tracks[0], 'record-track-count').textContent, '60 plays');
  find(find(b, 'record-list'), 'store-chev-link').click();
  assert.equal(S.profileView.screen, 'topSongs', 'All opens Top songs');
  S.profileView.screen = 'home';
  for(let i = 1; i <= 6; i++){ delete S.trackPlayCounts['t' + i]; delete S.trackDisplay['t' + i]; }
});

test('the inner sleeve holds the last three found, each disc labelled except a zoetrope', () => {
  resetLibrary();
  stubSocial({ enabled: false });
  sides.resetProfileSide();
  S.collection.solid = { albumId: 'solid', variant: 'oxblood', pattern: 'solid', name: 'Solid One', discoveredAt: 400 };
  S.collection.zoe = { albumId: 'zoe', variant: 'lotus', pattern: 'zoetrope', name: 'Zoetrope One', discoveredAt: 300 };
  S.collection.c = { albumId: 'c', variant: 'oxblood', pattern: 'solid', name: 'C', discoveredAt: 200 };
  S.collection.d = { albumId: 'd', variant: 'oxblood', pattern: 'solid', name: 'D', discoveredAt: 100 };
  const body = el('div');
  renderStorefrontSection(body);
  const sleeve = find(find(body, 'profile-side--b'), 'record-sleeve');
  const discs = findAll(sleeve, 'store-pressing-disc');
  assert.equal(discs.length, 3);
  const byName = n => discs.find(d => d.attrs['aria-label'] === n);
  assert.ok(find(byName('Solid One'), 'paper-label-sm'));
  assert.ok(byName('Zoetrope One').style.background.includes('url('), 'sanity: this variant really does resolve to an image background');
  assert.equal(find(byName('Zoetrope One'), 'paper-label-sm'), null, "no label covers a zoetrope's own artwork");
  assert.equal(findAll(find(body, 'profile-side--a'), 'store-pressing-disc').length, 0, 'none left on the wall');
  assert.ok(find(find(body, 'profile-side--b'), 'record-cover-counts').textContent.includes('4 pressings'));
  S.collection = {};
});

test('nothing found yet: the inner sleeve shows the one quiet line', () => {
  resetLibrary();
  stubSocial({ enabled: false });
  const body = el('div');
  renderStorefrontSection(body);
  const sleeve = find(find(body, 'profile-side--b'), 'record-sleeve');
  assert.equal(findAll(sleeve, 'store-pressing-disc').length, 0);
  assert.ok(texts(sleeve).includes('Play an album start to finish…'));
});

test('signed in: the visibility chip and requests stay on side A, digging goes to side B above Listening', async () => {
  resetLibrary();
  const full = {
    ok: true,
    profile: { handle: 'ken', display_name: 'Ken', visibility: 'friends', show_digging_list: true },
    staffPicks: [],
    digging: [],
    diggingShared: true,
  };
  stubSocial({ enabled: true, auth: 'ready', profile: { handle: 'ken' }, full, requests: [{ id: 1 }] });
  sides.resetProfileSide();
  const body = el('div');
  renderStorefrontSection(body);
  await tick(); await tick();
  const a = find(body, 'profile-side--a');
  const b = find(body, 'profile-side--b');
  assert.ok(find(a, 'store-vis-row'));
  assert.ok(find(a, 'store-requests-wrap'));
  assert.equal(find(a, 'store-section-digging'), null);
  const kids = find(b, 'record-side').kids.map(k => k.className);
  assert.equal(kids[kids.length - 2], 'store-section store-section-digging');
  assert.equal(kids[kids.length - 1], 'store-listening-row');
  assert.equal(find(b, 'record-cover-name').textContent, 'Ken');
  assert.equal(find(body, 'profile-sides').getAttribute('data-side'), 'a');
});
