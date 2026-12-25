import { test } from 'node:test';
import assert from 'node:assert/strict';

// LN1 (docs/55_LIBRARY_NAV.md): library pages in shell/nav-stack.js and the
// trail in library/trail.js. A fake history that behaves like a browser's
// (an entry list, a position, `state`, and a popstate fired on every go()/
// back()), fired synchronously so each test reads in order.
const entries = [null];
let pos = 0;
const listeners = {};
function firePop(){ (listeners.popstate || []).forEach(fn => fn({ state: entries[pos] })); }
globalThis.history = {
  get state(){ return entries[pos]; },
  replaceState(st){ entries[pos] = st; },
  pushState(st){ entries.length = pos + 1; entries.push(st); pos++; },
  go(n){ pos = Math.max(0, Math.min(entries.length - 1, pos + n)); firePop(); },
  back(){ this.go(-1); },
};
globalThis.window = {
  addEventListener(type, fn, opts){
    const list = (listeners[type] = listeners[type] || []);
    if(opts && opts.once){ const once = ev => { list.splice(list.indexOf(once), 1); fn(ev); }; list.push(once); }
    else list.push(fn);
  },
  removeEventListener(){},
};
globalThis.document = {
  getElementById(){ return null; },
  body: { setAttribute(){}, removeAttribute(){}, contains(){ return false; } },
  activeElement: { focus(){} },
};

const nav = await import('../../src/shell/nav-stack.js');
const { S } = await import('../../src/state.js');
const trail = await import('../../src/library/trail.js');

nav.initNavStack(globalThis.document.body);
let renders = 0;
trail.setTrailRender(() => { renders++; });

function reset(){
  trail.libClear();
  Object.assign(S.view, { mode: 'crate', group: null, artistAlbum: null, playlist: null, person: null, personReturn: null, crateLooseIdx: null, crateLooseArtist: null, picking: false });
  S.playlists = [{ name: 'Sunday morning', items: [] }];
}
function openArtist(name){ trail.libGo(v => { v.mode = 'artists'; v.group = name; }); }

test('trailLabel names the page Back returns to', () => {
  const L = s => trail.trailLabel(Object.assign({ mode: 'songs', group: null, playlist: null }, s), [{ name: 'Sunday morning' }]);
  assert.equal(L({ mode: 'crate' }), 'Crate');
  assert.equal(L({ mode: 'artists' }), 'Artists');
  assert.equal(L({ mode: 'artists', group: 'Ab-Soul' }), 'Ab-Soul');
  assert.equal(L({ mode: 'playlists', playlist: 0 }), 'Sunday morning');
  assert.equal(L({ mode: 'playlists', playlist: 4 }), 'Playlists', 'a deleted playlist falls back to the tab');
  assert.equal(L({ mode: 'person', person: 'Madlib' }), 'Madlib');
  assert.equal(L({ mode: 'crateLoose', crateLooseArtist: 'Ama Mensah' }), 'Ama Mensah');
  assert.equal(L({ mode: 'untaggedSongs' }), 'Songs without an artist');
  assert.equal(L({ mode: 'crate', reopen: () => {} }), 'Now playing');
});

test('Back retraces crate, artist, connected artist, one step at a time', () => {
  reset();
  openArtist('Ab-Soul');
  assert.equal(trail.libBackLabel(), 'Crate');
  openArtist('Kendrick Lamar');
  assert.equal(trail.libBackLabel(), 'Ab-Soul');
  assert.equal(nav.pageDepth(), 2);

  assert.equal(trail.libBack(), true);
  assert.equal(S.view.group, 'Ab-Soul');
  assert.equal(trail.libBackLabel(), 'Crate');
  assert.equal(trail.libBack(), true);
  assert.equal(S.view.mode, 'crate');
  assert.equal(S.view.group, null);
  assert.equal(trail.libBackLabel(), null);
  assert.equal(trail.libBack(), false, 'nothing left: the caller uses its fixed parent');
  assert.equal(nav.pageDepth(), 0);
});

test('the phone\'s Back walks the same path as the button', () => {
  reset();
  openArtist('Ab-Soul');
  trail.libGo(v => { v.mode = 'person'; v.person = 'Madlib'; v.group = null; });
  globalThis.history.back();
  assert.equal(S.view.mode, 'artists');
  assert.equal(S.view.group, 'Ab-Soul');
  globalThis.history.back();
  assert.equal(S.view.mode, 'crate');
  assert.equal(nav.pageDepth(), 0);
  assert.equal(trail._trailLength(), 0);
});

test('opening the page already on screen adds no step', () => {
  reset();
  openArtist('Ab-Soul');
  openArtist('Ab-Soul');
  assert.equal(nav.pageDepth(), 1);
  assert.equal(trail._trailLength(), 1);
});

test('a page opened from the player reopens it on the way back', () => {
  reset();
  let reopened = 0;
  trail.libGo(v => { v.mode = 'artists'; v.group = 'Ab-Soul'; }, { reopen: () => reopened++ });
  assert.equal(trail.libBackLabel(), 'Now playing');
  trail.libBack();
  assert.equal(reopened, 1);
  assert.equal(S.view.mode, 'crate');
});

test('GC9: a page opened inside a record is named after it, and Back reopens it over the page it was on', () => {
  reset();
  const seen = [];
  trail.libGo(v => { v.mode = 'person'; v.person = 'Madlib'; }, { label: 'Harbour Lights', reopen: () => seen.push(S.view.mode) });
  assert.equal(trail.libBackLabel(), 'Harbour Lights');
  openArtist('Ab-Soul');
  assert.equal(trail.libBackLabel(), 'Madlib');
  trail.libBack();
  assert.equal(trail.libBackLabel(), 'Harbour Lights', 'still there after going further');
  assert.deepEqual(seen, []);
  trail.libBack();
  assert.deepEqual(seen, ['crate']);
});

test('a library tab starts over: pages and their history entries go', () => {
  reset();
  const before = pos;
  openArtist('Ab-Soul');
  openArtist('Kendrick Lamar');
  const rendersBefore = renders;
  trail.libClear();
  assert.equal(nav.pageDepth(), 0);
  assert.equal(pos, before, 'Back from the tab behaves as it always did');
  assert.equal(renders, rendersBefore, 'starting over restores nothing');
});

test('a layer over a page closes first on Back, and the page stays', () => {
  reset();
  openArtist('Ab-Soul');
  let closed = 0;
  nav.openLayer('row-menu', () => closed++);
  globalThis.history.back();
  assert.equal(closed, 1);
  assert.equal(nav.pageDepth(), 1, 'landing on the page\'s own entry pops nothing');
  assert.equal(S.view.group, 'Ab-Soul');
  globalThis.history.back();
  assert.equal(S.view.mode, 'crate');
});

test('afterLayersClosed opens the page only once the layer has left history', () => {
  reset();
  let closed = 0;
  nav.openLayer('gatefold', () => closed++);
  const depthAtLayer = pos;
  nav.afterLayersClosed(['gatefold', 'player'], () => openArtist('Ab-Soul'));
  assert.equal(closed, 1);
  assert.equal(nav.pageDepth(), 1);
  assert.equal(pos, depthAtLayer, 'the page took the gatefold\'s place in history, not a spot above it');
  globalThis.history.back();
  assert.equal(S.view.mode, 'crate');
  assert.equal(nav.pageDepth(), 0);
});

test('route entries carry the page depth, so Back from another tab lands on the page', () => {
  reset();
  openArtist('Ab-Soul');
  nav.recordRoute('profile');
  assert.equal(globalThis.history.state.navPage, 1);
  globalThis.history.back();
  assert.equal(nav.pageDepth(), 1, 'back on Ab-Soul, not past it');
  assert.equal(S.view.group, 'Ab-Soul');
  nav.recordRoute('library');
  trail.libBack();
  assert.equal(S.view.mode, 'crate');
});
