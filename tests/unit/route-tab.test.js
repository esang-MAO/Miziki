// GX1 (docs/47_GATEFOLD_EXITS.md decision 7): with a record open, the tab
// bar is live, and every tab tap closes the record -- Library included. A
// showRoute('library') that isn't a tab tap (a Back restoring the route,
// an internal call) leaves the record open. Same mocks as routes.test.js,
// with GF set to an open record.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// src/shell/routes.js imports renderProfile (profile/screens.js) and
// renderHome (social/screens/home.js) for real, plus a real circular pair
// with shell/header.js — each of those reaches a wide chain (profile's
// own storefront/settings/share chain; the social screens; and, via
// header.js, nothing back here that matters for this file) for no benefit
// to what's actually being tested: showRoute()'s own route switching and
// the Day/Sound view-switch state it now owns. Mocked directly, the usual
// "stop the chain at the door" reasoning every other mock-heavy file in
// this suite already uses. gatefold/view.js's GF/closeGatefoldInstant are
// also mocked, same reasoning — GF is read-only here per refactor rule 7.
let profileDeep = false, wentHome = 0;
mock.module(new URL('../../src/profile/screens.js', import.meta.url).href, {
  namedExports: { renderProfile(){}, goProfileHome(){ if(!profileDeep) return false; wentHome++; profileDeep = false; return true; } },
});
mock.module(new URL('../../src/social/screens/home.js', import.meta.url).href, {
  namedExports: { renderHome(){} },
});
// SO1 (docs/52_SOCIAL_OFF.md): routes.js asks social-on.js whether Home
// is a route at all. These tests are about routing, so social reads as on.
mock.module(new URL('../../src/social/social-on.js', import.meta.url).href, {
  namedExports: { socialFeaturesOn(){ return true; } },
});
mock.module(new URL('../../src/shell/header.js', import.meta.url).href, {
  namedExports: { updateHeaderActionsAvailability(){}, isSearchFieldOpen(){ return false; } },
});
mock.module(new URL('../../src/gatefold/view.js', import.meta.url).href, {
  namedExports: { GF: { item: {} } },
});
// NV2 (docs/11_SMOOTH_NAVIGATION.md): showRoute() now force-closes the
// gatefold/search-field/add-menu nav-stack layers instead of calling each
// overlay's own close function directly, and records the route for the
// tab-switch Back exception — both stubbed to no-ops, same "stop the chain
// at the door" reasoning as every other mock in this file.
let forceClosed = [], depth = 0, stepsBack = false, layersAsked = null;
mock.module(new URL('../../src/shell/nav-stack.js', import.meta.url).href, {
  namedExports: {
    forceCloseLayer(id){ forceClosed.push(id); }, recordRoute(){}, profileDepth(){ return depth; },
    afterLayersClosed(ids, fn){ layersAsked = ids; fn(); }, returnToProfile(){ return stepsBack; },
  },
});
// RF26 (docs/12_REFINE.md): "sundown"/"character" no longer switch to a
// .route element at all — showRoute() hands both off to
// openSundownSheet() instead (src/shell/sundown-sheet.js, a real circular
// pair with this file — see routes.js's own comment). Mocked here so this
// file tests only what showRoute() itself does: which argument it hands
// off with, and that it touches nothing else about the current route.
let openSundownSheetCalls = [];
mock.module(new URL('../../src/shell/sundown-sheet.js', import.meta.url).href, {
  namedExports: { openSundownSheet(view){ openSundownSheetCalls.push(view); } },
});
// Ken, 2026-10-22: the Library scroll lock -- showRoute() now calls
// updateLibBodyInset() (src/library/view.js) once the Library route is
// confirmed on screen. library/view.js is this suite's own biggest real-
// import hub (seven circular pairs, per CLAUDE.md's refactor rule 8) --
// mocked here for the usual "stop the chain at the door" reasoning,
// same as every other module in this file.
mock.module(new URL('../../src/library/view.js', import.meta.url).href, {
  namedExports: { updateLibBodyInset(){} },
});

// A tiny, DOM-free fake document — just enough for showRoute() to run
// without throwing: getElementById for the per-route '.route' sections
// (keyed by id, library/home/profile only now — RF26 removed Sundown's),
// querySelectorAll for '.tabbar-btn', and $()'s own single-element lookups.
function fakeEl(id){
  const classes = new Set();
  return {
    id, dataset: {}, style: {},
    classList: {
      contains(c){ return classes.has(c); },
      add(c){ classes.add(c); },
      remove(c){ classes.delete(c); },
      toggle(c, on){ on ? classes.add(c) : classes.delete(c); },
    },
    setAttribute(){}, getAttribute(){ return null; },
  };
}

const routeEls = { 'route-library': fakeEl('route-library'), 'route-home': fakeEl('route-home'), 'route-profile': fakeEl('route-profile') };
const appHeader = fakeEl('appHeader');
const tabbarBtns = [
  { dataset: { route: 'library' }, setAttribute(){} },
  { dataset: { route: 'home' }, setAttribute(){} },
  { dataset: { route: 'profile' }, setAttribute(){} },
];

globalThis.localStorage = (() => {
  let store = {};
  return {
    getItem(k){ return k in store ? store[k] : null; },
    setItem(k, v){ store[k] = String(v); },
    removeItem(k){ delete store[k]; },
    _reset(){ store = {}; },
  };
})();

const bodyEl = fakeEl('body');
// FT5 (docs/41_FIT.md): the Sundown sheet's own scroller.
const sundownSheetBody = { scrollTop: 0 };
globalThis.document = {
  body: bodyEl,
  getElementById(id){ return routeEls[id] || null; },
  querySelectorAll(sel){
    if(sel === '.tabbar-btn') return tabbarBtns;
    if(sel === '.route') return Object.values(routeEls);
    return [];
  },
  querySelector(sel){
    if(sel === '#appHeader') return appHeader;
    if(sel === '.sundown-sheet-body') return sundownSheetBody;
    return null;
  },
};

// NV3 (docs/11_SMOOTH_NAVIGATION.md): routes.js's own scroll-memory calls
// are real (src/shell/scroll-memory.js, which has no imports of its own),
// so a real window stand-in is enough -- no mock.module needed for it.
globalThis.window = { scrollY: 0, scrollTo(x, y){ globalThis.window.scrollY = y; } };

const { profileSide, setProfileSide } = await import('../../src/profile/sides.js');
const { showRoute, routeFromTab } = await import('../../src/shell/routes.js');

test('routeFromTab: a Library tap with a record open closes it, then shows Library', () => {
  forceClosed = [];
  routeFromTab('library');
  assert.deepEqual(forceClosed, ['gatefold']);
  assert.equal(routeEls['route-library'].classList.contains('on'), true);
});

test('routeFromTab: Home and Profile taps close the record too (inside showRoute)', () => {
  for(const name of ['home', 'profile']){
    forceClosed = [];
    routeFromTab(name);
    assert.ok(forceClosed.includes('gatefold'), name + ' closes the record');
    assert.equal(routeEls['route-' + name].classList.contains('on'), true);
  }
});

test('showRoute("library") on its own (a Back, an internal call) leaves the record open', () => {
  showRoute('profile');
  forceClosed = [];
  showRoute('library');
  assert.ok(!forceClosed.includes('gatefold'));
});

// PN1 (docs/62_RECORDS_LISTENING.md): the Profile tab, tapped on a Profile
// screen, goes back to your Profile; from another tab it just opens Profile.
test('routeFromTab: a Profile tap on a Profile screen goes back to your Profile', () => {
  routeFromTab('library');
  profileDeep = true; wentHome = 0;
  routeFromTab('profile');
  assert.equal(wentHome, 0, 'from another tab, Profile opens as it was');
  routeFromTab('profile');
  assert.equal(wentHome, 1, 'tapped again on a Profile screen: home');
  profileDeep = false;
});

// BK1 (docs/62_RECORDS_LISTENING.md): from the library, with a Profile
// screen still open, the tab goes back to that screen.
test('routeFromTab: a Profile tap from the library steps back to the screen it left, closing the record first', () => {
  routeFromTab('library');
  depth = 1; stepsBack = true; layersAsked = null;
  routeFromTab('profile');
  assert.ok(layersAsked.includes('gatefold'));
  assert.equal(routeEls['route-library'].classList.contains('on'), true, 'the step back itself shows Profile');
  stepsBack = false; // deeper in the library
  routeFromTab('profile');
  assert.equal(routeEls['route-profile'].classList.contains('on'), true);
  depth = 0;
});

test('showRoute("profile"): a visit opens on the room, but coming back to a Profile screen keeps the side', () => {
  showRoute('library'); setProfileSide('b'); depth = 1;
  showRoute('profile');
  assert.equal(profileSide(), 'b');
  showRoute('library'); depth = 0;
  showRoute('profile');
  assert.equal(profileSide(), 'a');
});
