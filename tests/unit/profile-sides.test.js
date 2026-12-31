// PS3 (docs/50_PROFILE_SIDES.md): side B and the flip on your own
// profile. Covers src/profile/sides.js (the switch and the swipe),
// src/profile/record-side.js (the record) and storefront.js's own profile
// building both sides, signed out and signed in. The mocks stop the same
// module chains at the door as tests/unit/pressings.test.js does.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
// ui/to-top.js reads util/motion.js, which asks window.matchMedia at load
globalThis.window = { matchMedia(){ return { matches: false, addEventListener(){} }; } };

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
    querySelector(){ return null; }, querySelectorAll(){ return []; },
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

// $() finds only the few fixed elements these tests read: the social
// nav overlay a friend's crate draws into (PS4) and the record sheet a
// pick opens. Everything else isn't on this fake page.
const page = {};
['#socialNavOverlay', '#socialNavBody', '#socialNavTitle', '#socialNavSides',
  '#recordSheetOverlay', '#recordSheetKicker', '#recordSheetBody'].forEach(id => { page[id] = fakeEl('div'); });
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: { $(sel){ return page[sel] || null; }, el },
});
mock.module(new URL('../../src/ui/house-sleeve.js', import.meta.url).href, {
  namedExports: { buildHouseSleeve(){ return el('div', 'house-sleeve'); }, houseSleeveKind(){ return 'wordmark'; }, plainSleeveKind(){ return 'wordmark'; } },
});
// FR2 (docs/51_FREE.md): storefront.js saves a colour picked from the
// room note through queueSave(); the real meta.js pulls in the boot chain.
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, {
  namedExports: { queueSave(){} },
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
  namedExports: { mostRecentlySpunAlbum(){ return null; }, crateFlatAlbumOrder(){ return []; }, crateLetterFor(){ return 'A'; }, decadeKeyFor(){ return 'undated'; } },
});
mock.module(new URL('../../src/shell/player-overlay.js', import.meta.url).href, {
  namedExports: { openPlayer(){}, openPlayerViaSheet(){}, closePlayer(){} },
});

mock.module(new URL('../../src/shell/nav-stack.js', import.meta.url).href, {
  namedExports: { openLayer(){}, closeLayer(){}, pushPage(){}, popPage(){ return false; }, clearPages(){}, afterLayersClosed(_ids, fn){ fn(); }, pageDepth(){ return 0; }, },
});
mock.module(new URL('../../src/profile/rhythm-card.js', import.meta.url).href, {
  namedExports: { renderSharedRhythmCard(host){ host.appendChild(el('div', 'rhythm-card')); } },
});
// WX2 (docs/53_WEATHER.md): which holders start the weather, without
// starting the real timers.
const weatherStarted = [];
const skyStarted = [];
mock.module(new URL('../../src/profile/weather-room.js', import.meta.url).href, {
  namedExports: { startWeatherRoom(h){ weatherStarted.push(h); return () => {}; } },
});
mock.module(new URL('../../src/profile/night-sky.js', import.meta.url).href, {
  namedExports: { startNightSky(h){ skyStarted.push(h); }, paintNightSky(){} },
});

const sides = await import('../../src/profile/sides.js');
const { renderRecordSide } = await import('../../src/profile/record-side.js');
const { renderStorefrontSection, recordCoverAlbums } = await import('../../src/profile/storefront.js');
const { S } = await import('../../src/state.js');
const { openFriendStore, friendPressingItems } = await import('../../src/social/screens/friend-store.js');
const { friendRoomColour } = await import('../../src/profile/shelf-finish.js');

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

// WX2 (docs/53_WEATHER.md): Live sky lays the weather over Night sky on
// your own profile only when it's on; the Weather room always draws it.
test('WX2: Live sky starts the weather on the Night sky holder only when on', async () => {
  weatherStarted.length = 0;
  skyStarted.length = 0;
  const live = sides.profileSides(el('div'), el('div'), 'sky', 'oak', { liveSky: true });
  const plain = sides.profileSides(el('div'), el('div'), 'sky', 'oak');
  const other = sides.profileSides(el('div'), el('div'), 'teak', 'oak', { liveSky: true });
  const weather = sides.profileSides(el('div'), el('div'), 'weather', 'oak', { liveSky: false });
  // the dynamic imports: wait until both have landed (a fixed five ticks
  // was too few on a slow CI runner), giving up after about a second
  for(let i = 0; i < 200 && (weatherStarted.length < 2 || skyStarted.length < 2); i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(live.getAttribute('data-live-sky'), '');
  assert.equal(plain.getAttribute('data-live-sky'), null);
  assert.equal(other.getAttribute('data-live-sky'), null);
  assert.equal(weather.getAttribute('data-live-sky'), null);
  assert.deepEqual(new Set(weatherStarted), new Set([live, weather]));
  assert.deepEqual(new Set(skyStarted), new Set([live, plain]));
});

/* ---- the record ---- */

test('renderRecordSide: four sleeves fill the 2 by 2 cover, with the name and counts across it', () => {
  const side = renderRecordSide({ name: 'ken', counts: '14 records', covers: [1, 2, 3, 4].map(() => el('div', 'sleeve')) });
  const cover = find(side, 'record-front');
  assert.ok(!cover.className.includes('record-front--plain'));
  assert.equal(findAll(cover, 'record-front-cell').length, 4);
  assert.equal(findAll(cover, 'record-front-cell--blank').length, 0);
  assert.equal(find(cover, 'record-front-name').textContent, 'ken');
  assert.equal(find(cover, 'record-front-counts').textContent, '14 records');
});

test('renderRecordSide: no sleeves is a plain sleeve with just the name', () => {
  const side = renderRecordSide({ name: 'ken', covers: [] });
  const cover = find(side, 'record-front');
  assert.ok(cover.className.includes('record-front--plain'));
  assert.equal(find(cover, 'record-front-grid'), null);
  assert.equal(find(cover, 'record-front-name').textContent, 'ken');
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
  const artOf = item => 'art:' + item.albumId;
  const picks = [{ release_id: 'p1', title: 'Pick 1', artist: 'A' }, { release_id: 'p2', title: 'Pick 2', artist: 'B' }];
  const played = ['p1', 'm1', 'm2', 'm3'].map(id => ({ albumId: id, display: { name: 'Album ' + id, artist: 'X', art: null } }));
  assert.deepEqual(recordCoverAlbums(picks, played, artOf).map(a => a.albumId), ['p1', 'p2', 'm1', 'm2']);
  assert.equal(recordCoverAlbums(picks, played, artOf)[0].art, 'art:p1');
  assert.deepEqual(recordCoverAlbums([], [], artOf), [], 'nothing pinned or played: the plain sleeve');
  const many = [1, 2, 3, 4, 5].map(n => ({ release_id: 'p' + n, title: 'P' + n, artist: 'A' }));
  assert.equal(recordCoverAlbums(many, played, artOf).length, 4);
});

// PS7: a record with no art stays off the cover (a house sleeve read as an
// orange tile there); the next record with art takes its place.
test('recordCoverAlbums: only records with art go on the cover', () => {
  const picks = [{ release_id: 'p1', title: 'Pick 1', artist: 'A' }, { release_id: 'p2', title: 'Pick 2', artist: 'B' }];
  const played = [
    { albumId: 'p2', display: { name: 'Pick 2', artist: 'B', art: 'blob:p2' } },
    { albumId: 'm1', display: { name: 'M1', artist: 'X', art: null } },
    { albumId: 'm2', display: { name: 'M2', artist: 'X', art: 'blob:m2' } },
  ];
  const got = recordCoverAlbums(picks, played, item => item.art);
  assert.deepEqual(got.map(a => a.albumId), ['p2', 'm2'], 'a pick with no art lets its played copy with art through');
  assert.deepEqual(got.map(a => a.art), ['blob:p2', 'blob:m2']);
  assert.deepEqual(recordCoverAlbums(picks, [], () => null), [], 'no art anywhere: the plain sleeve');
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
  assert.equal(find(a, 'p-btn store-listening-btn'), null, 'the Listening & records button is not on the room');
  assert.ok(find(b, 'record-front'));
  assert.ok(find(b, 'record-list'));
  assert.ok(find(b, 'record-sleeve'));
  assert.equal(find(b, 'store-section-digging'), null, 'no digging signed out');
  const kids = find(b, 'record-side').kids;
  assert.equal(kids[kids.length - 1].className, 'p-btn store-listening-btn', 'the one button is last on side B');
  S.profileView.recordsFilter = 'all';
  kids[kids.length - 1].click();
  assert.equal(S.profileView.screen, 'listening', 'OB1: it opens Listening');
  assert.equal(S.profileView.recordsFilter, 'pressings', 'and Records from there opens on Pressings');
  S.profileView.screen = 'home'; S.profileView.recordsFilter = 'all';
});

test('no account at all draws the same two sides, with no sign-in card', () => {
  resetLibrary();
  stubSocial({ enabled: false });
  sides.resetProfileSide();
  const body = el('div');
  renderStorefrontSection(body);
  const holder = find(body, 'profile-sides');
  assert.equal(find(find(holder, 'profile-side--a'), 'store-open-card'), null);
  assert.ok(find(find(holder, 'profile-side--b'), 'record-front'));
});

test('side B: a plain sleeve with your name when nothing is pinned or played, and four tracks once played', () => {
  resetLibrary();
  stubSocial({ enabled: false });
  sides.resetProfileSide();
  let body = el('div');
  renderStorefrontSection(body);
  let b = find(body, 'profile-side--b');
  assert.ok(find(b, 'record-front').className.includes('record-front--plain'));
  assert.equal(find(b, 'record-front-name').textContent, 'ken');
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

// LH1 (docs/62_RECORDS_LISTENING.md): a zoetrope gets the label too now.
test('the inner sleeve holds the last three found, every disc labelled, a zoetrope too', () => {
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
  assert.ok(find(byName('Zoetrope One'), 'paper-label-sm'), 'a zoetrope gets the paper label and its hole too');
  assert.equal(findAll(find(body, 'profile-side--a'), 'store-pressing-disc').length, 0, 'none left on the wall');
  assert.ok(find(find(body, 'profile-side--b'), 'record-front-counts').textContent.includes('4 pressings'));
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
  assert.equal(kids[kids.length - 1], 'p-btn store-listening-btn');
  assert.equal(find(b, 'record-front-name').textContent, 'Ken');
  assert.equal(find(body, 'profile-sides').getAttribute('data-side'), 'a');
});

/* ---- PS4: a friend's crate, both sides ---- */

const tiers = [3, 3, 2, 2, 1, 1, 3, 2];
function friendFull(overrides = {}){
  return {
    ok: true,
    canView: true,
    profile: { id: 'june-id', handle: 'june', display_name: 'June Okafor', bio: 'Jazz on Sundays.', shelf_finish: 'oak', turntable: 'standard' },
    relationship: { following: 'accepted' },
    summary: { records: 120, pins: 5, in_common: 2 },
    labelColor: '#123',
    nowSpinning: null,
    listeningRhythm: null,
    inCommon: [{ release_id: 'c1', title: 'Kind of Blue', artist: 'Miles Davis' }],
    staffPicks: [
      { release_id: 'p1', title: 'Blue Train', artist: 'John Coltrane', quality_tier: 3, rating: 5, sleeve_note: 'Side A on repeat.', note_anchor: { side: 'A', track: 1 }, pin_rank: 1 },
      { release_id: 'p2', title: 'Head Hunters', artist: 'Herbie Hancock', quality_tier: 2, rating: 4, sleeve_note: null, pin_rank: 2 },
      { release_id: 'p3', title: 'Moon Rock', artist: 'Com Truise', quality_tier: 2, rating: null, sleeve_note: null, pin_rank: 3 },
      { release_id: 'p4', title: 'Maiden Voyage', artist: 'Herbie Hancock', quality_tier: 1, rating: 3, sleeve_note: null, pin_rank: 4 },
      { release_id: 'p5', title: 'Mingus Ah Um', artist: 'Charles Mingus', quality_tier: 3, rating: 5, sleeve_note: null, pin_rank: 5 },
    ],
    fresh: [],
    digging: [],
    diggingShared: false,
    ...overrides,
  };
}
const crateItems = tiers.map((t, i) => ({ release_id: 'r' + i, title: 'Album ' + i, artist: 'Artist ' + i, quality_tier: t }));

function stubFriendSocial(full){
  globalThis.MizikiSocial = {
    status(){ return { enabled: true, auth: 'ready' }; },
    async loadProfile(){ return full; },
    // the shelf unit asks for its first 60; the inner sleeve for the
    // whole crate (up to 200). An empty shelf keeps the real shelf unit
    // out of this fake page; the sleeve gets the records.
    async crate(_id, { limit }){ return { ok: true, items: limit === 60 ? [] : crateItems }; },
    async friendsStickerCounts(){ return { ok: true, counts: {} }; },
    async homeFeed(){ return { ok: true, events: [] }; },
    async follow(){ return { ok: true }; },
    async unfollow(){ return { ok: true }; },
    async addToDigging(){ return { ok: true }; },
  };
}
async function openCrate(full){
  stubFriendSocial(full);
  openFriendStore('@june');
  for(let i = 0; i < 6; i++) await tick();
  return page['#socialNavBody'];
}

test("a friend's crate opens on side A in their room colour, with the room's parts in order", async () => {
  const body = await openCrate(friendFull());
  const holder = find(body, 'profile-sides');
  assert.equal(holder.getAttribute('data-side'), 'a');
  assert.equal(holder.getAttribute('data-finish'), friendRoomColour('oak'));
  const a = find(holder, 'profile-side--a');
  const order = a.kids.map(k => k.className);
  assert.deepEqual(order, [
    'hdr-profile-plate-card', 'store-header', 'store-bio', 'store-follow-row', 'store-stats',
    'store-card', 'store-section store-wall', 'store-shelves-holder', 'store-section',
  ]);
  const wall = find(a, 'store-wall');
  assert.equal(wall.getAttribute('data-finish'), friendRoomColour('oak'), "the wall is in their colour, not yours");
  assert.equal(findAll(wall, 'store-ledge-pin').length, 3, 'three picks stand on the wall');
  assert.equal(find(a, 'record-side'), null);
});

test("tapping a friend's wall pin opens the record sheet for that pick", async () => {
  const body = await openCrate(friendFull());
  const pins = findAll(find(body, 'store-wall'), 'store-ledge-pin');
  assert.equal(pins[1].getAttribute('role'), 'button');
  pins[1].click();
  assert.equal(page['#recordSheetKicker'].textContent, 'JUNE · IN ROTATION 2 OF 5');
});

test("side B: their picks on the cover, their picks as liner notes, and a tap opens the sheet", async () => {
  const body = await openCrate(friendFull());
  const b = find(body, 'profile-side--b');
  const front = find(b, 'record-front');
  assert.equal(findAll(front, 'record-front-sleeve').length, 4, 'the first four picks');
  assert.equal(find(front, 'record-front-name').textContent, 'June Okafor');
  assert.equal(find(front, 'record-front-counts').textContent, '120 records');
  const list = find(b, 'record-list');
  assert.equal(list.kids[0].kids[0].textContent, 'Liner notes');
  assert.equal(find(list, 'store-chev-link'), null, 'no All on liner notes');
  const rows = findAll(list, 'record-track');
  assert.equal(rows.length, 5);
  assert.equal(find(rows[0], 'record-track-count').textContent, '★★★★★');
  assert.equal(find(rows[0], 'record-track-note').textContent, 'Side A on repeat.');
  assert.equal(find(rows[0], 'record-track-anchor').textContent, 'SIDE A · 1');
  assert.equal(find(rows[2], 'record-track-count'), null, 'no rating, no stars');
  find(rows[3], 'record-track-row').click();
  assert.equal(page['#recordSheetKicker'].textContent, 'JUNE · IN ROTATION 4 OF 5');
});

test("side B's inner sleeve fills with their pressings, rarest first, then the pressings chart", async () => {
  const body = await openCrate(friendFull());
  const sleeve = find(find(body, 'profile-side--b'), 'record-sleeve');
  const discs = findAll(sleeve, 'store-pressing-disc');
  const found = friendPressingItems(crateItems);
  assert.ok(found.length >= 3);
  assert.equal(discs.length, 3);
  assert.deepEqual(found.map(p => p.tier), [...found.map(p => p.tier)].sort((x, y) => y - x), 'rarest tier first');
  const { getVariantDef } = await import('../../src/record-art/tiers.js');
  assert.deepEqual(discs.map(d => d.attrs['aria-label']), found.slice(0, 3).map(p => getVariantDef(p.variant).name));
  assert.ok(find(sleeve, 'pressing-card'), 'the pressings chart follows the discs');
  assert.equal(findAll(find(body, 'profile-side--a'), 'store-pressing-disc').length, 0);
});

test('friendPressingItems: one disc per pressing, never jet, never twice', () => {
  const twice = [...crateItems, ...crateItems];
  const found = friendPressingItems(twice);
  assert.equal(new Set(found.map(p => p.variant)).size, found.length);
  assert.ok(found.every(p => p.variant !== 'jet'));
  assert.deepEqual(friendPressingItems([{ title: 'x', artist: 'y', quality_tier: null }]), []);
});

test("side B closes with Fresh, digging, rhythm and activity, in that order, when they're there", async () => {
  const full = friendFull({
    fresh: [{ release_id: 'f1', title: 'Fresh One', artist: 'F', quality_tier: 2, in_digging: false }],
    digging: [{ release_id: 'd1', title: 'Dig One', artist: 'D' }],
    diggingShared: true,
    listeningRhythm: { buckets: [] },
  });
  const body = await openCrate(full);
  const kids = find(find(body, 'profile-side--b'), 'record-side').kids;
  const tail = kids.slice(3).map(k => (k.kids[0] && k.kids[0].kids && k.kids[0].kids[0] && k.kids[0].kids[0].textContent) || (k.kids[0] && k.kids[0].className));
  assert.deepEqual(tail, ['Fresh for you', 'Digging list', 'rhythm-card', 'Lately']);
});

test("with none of those, side B ends on their activity", async () => {
  const body = await openCrate(friendFull());
  const kids = find(find(body, 'profile-side--b'), 'record-side').kids;
  assert.equal(kids.length, 4, 'cover, liner notes, inner sleeve, activity');
  assert.equal(kids[3].kids[0].kids[0].textContent, 'Lately');
});

test("the crate's own switch sits in the social nav's header and flips only this crate", async () => {
  sides.resetProfileSide();
  const body = await openCrate(friendFull());
  const control = page['#socialNavSides'].kids[0];
  assert.ok(control.className.includes('hdr-sides-seg'));
  const holder = find(body, 'profile-sides');
  control.kids[1].click();
  assert.equal(holder.getAttribute('data-side'), 'b');
  assert.equal(sides.profileSide(), 'a', 'your own profile stays on the room');
  control.kids[0].click();
  assert.equal(holder.getAttribute('data-side'), 'a');
});

test("opening a crate again starts on side A", async () => {
  let body = await openCrate(friendFull());
  page['#socialNavSides'].kids[0].kids[1].click();
  assert.equal(find(body, 'profile-sides').getAttribute('data-side'), 'b');
  body = await openCrate(friendFull());
  assert.equal(find(body, 'profile-sides').getAttribute('data-side'), 'a');
});

test("a friends-only crate you can't open shows the locked card, with no switch and no sides", async () => {
  await openCrate(friendFull());
  assert.equal(page['#socialNavSides'].kids.length, 1);
  const body = await openCrate(friendFull({ canView: false, relationship: { following: 'none' } }));
  assert.ok(find(body, 'store-locked-card'));
  assert.equal(find(body, 'profile-sides'), null);
  assert.equal(page['#socialNavSides'].kids.length, 0);
});

test('the side B cover never takes the record sheet\'s .record-cover rules', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../src/styles/18-storefront.css', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.record-cover\b/.test(css), '.record-cover belongs to the record sheet (20-friend-store.css)');
});

/* ---- PS5: desktop ---- */

test('at desktop width the swipe turns nothing, since both sides already show', () => {
  sides.resetProfileSide();
  const holder = sides.profileSides(el('div'), el('div'), 'walnut');
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const before = globalThis.window;
  globalThis.window = { matchMedia: q => ({ matches: /min-width: 1024px/.test(q) }) };
  try {
    holder.listeners.touchstart.forEach(fn => fn({ touches: [{ clientX: 100, clientY: 500 }] }));
    holder.listeners.touchend.forEach(fn => fn({ changedTouches: [{ clientX: 100, clientY: 300 }] }));
    assert.equal(holder.getAttribute('data-side'), 'a');
  } finally {
    if(had) globalThis.window = before; else delete globalThis.window;
  }
});

async function desktopBlock(){
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../src/styles/23-desktop.css', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const re = /@media\s*\(min-width:\s*1024px\)\s*\{/g;
  while(re.exec(css)){
    let depth = 1, i = re.lastIndex;
    for(; i < css.length && depth; i++){ if(css[i] === '{') depth++; else if(css[i] === '}') depth--; }
    rules.push(css.slice(re.lastIndex, i - 1));
  }
  return { css, desktop: rules.join('\n') };
}

test('at 1024px and up the two sides stand side by side and both show', async () => {
  const { desktop } = await desktopBlock();
  assert.match(desktop, /\.profile-sides\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/);
  assert.match(desktop, /\.profile-sides\[data-side\]\s*>\s*\.profile-side\s*\{[^}]*display:\s*block/);
  assert.match(desktop, /\.profile-sides\[data-turn\]\s*>\s*\.profile-side\s*\{[^}]*animation:\s*none/);
});

test('at 1024px and up both Room/Record switches are hidden', async () => {
  const { desktop } = await desktopBlock();
  const hidden = desktop.match(/([^{}]+)\{\s*display:\s*none\s*\}/g) || [];
  const sel = hidden.join(' ');
  assert.ok(/\.hdr-profile-sides/.test(sel), 'your own switch in the app header');
  assert.ok(/\.social-nav-sides/.test(sel), "a friend's crate's switch");
});

test('the old wall-left, shelf-right desktop grid is gone', async () => {
  const { css } = await desktopBlock();
  assert.ok(!/profile-desktop-grid/.test(css), 'no desktop grid rules');
  resetLibrary();
  stubSocial({ enabled: true, auth: 'signIn' });
  sides.resetProfileSide();
  const body = el('div');
  renderStorefrontSection(body);
  const a = find(find(body, 'profile-sides'), 'profile-side--a');
  assert.equal(find(a, 'profile-desktop-grid'), null, 'no wrapper in the room');
  assert.equal(a.kids[0].className, 'store-host', 'side A holds the room directly');
});
