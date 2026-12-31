import { test } from 'node:test';
import assert from 'node:assert/strict';

// BK1 (docs/62_RECORDS_LISTENING.md): Back between a Profile screen and the
// library, in shell/nav-stack.js. Ken: a record tapped on Listening or
// Records opens the library; back on the profile, Back went to the library
// again. The same fake history as library-trail.test.js: an entry list, a
// position, and a popstate fired synchronously on every go()/back().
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

let route = 'library';
const show = name => { route = name; nav.recordRoute(name); };
nav.initNavStack(globalThis.document.body);
nav.onRouteRestore(show);

let screens = [];
const screen = () => route === 'profile' ? (screens[screens.length - 1] || 'home') : route;
function open(name){ screens.push(name); nav.pushProfilePage(() => { screens.pop(); }); }
// the Profile tab, as shell/routes.js's routeFromTab() has it
function profileTab(){ nav.afterLayersClosed(['gatefold'], () => { if(!nav.returnToProfile()) show('profile'); }); }
function reset(){
  while(nav.popPage());
  nav.clearProfilePages();
  screens = [];
  if(route !== 'library') show('library');
  entries.length = pos + 1;
}
const back = () => globalThis.history.back();

for(const name of ['listening', 'records']){
  test('BK1: Back from the library returns to ' + name + ', then to Profile', () => {
    reset(); show('profile'); open(name); show('library');
    back(); assert.equal(screen(), name);
    back(); assert.equal(screen(), 'home');
    back(); assert.equal(screen(), 'library');
  });

  test('BK1: the Profile tab returns to ' + name + ', and Back then goes to Profile, not the library', () => {
    reset(); show('profile'); open(name); show('library');
    profileTab(); assert.equal(screen(), name);
    assert.equal(nav.popProfilePage(), true); // the Back button
    assert.equal(screen(), 'home');
  });
}

test('BK1: two screens deep, Back takes each in turn', () => {
  reset(); show('profile'); open('listening'); open('topAlbums'); show('library');
  profileTab(); assert.equal(screen(), 'topAlbums');
  back(); assert.equal(screen(), 'listening');
  back(); assert.equal(screen(), 'home');
});

test('BK1: with the record open, the Profile tab closes it and Back still goes to Profile', () => {
  reset(); show('profile'); open('records'); show('library');
  let closed = 0;
  nav.openLayer('gatefold', () => { closed++; });
  profileTab();
  assert.equal(closed, 1);
  assert.equal(screen(), 'records');
  back(); assert.equal(screen(), 'home');
});

test('BK1: from a page deeper in the library, Back goes to Profile and the library keeps its page', () => {
  reset(); show('profile'); open('listening'); show('library');
  let left = 0;
  nav.pushPage(() => { left++; });
  profileTab(); assert.equal(screen(), 'listening');
  back(); assert.equal(screen(), 'home');
  back(); assert.equal(screen(), 'library');
  assert.equal(left, 0);
  assert.equal(nav.pageDepth(), 1);
});

test('BK1: drawing the library again keeps the way back to the Profile screen', () => {
  reset(); show('profile'); open('listening'); show('library'); show('library');
  assert.equal(nav.returnToProfile(), true);
  assert.equal(screen(), 'listening');
});

test('BK1: after a trip to the library, the Profile tab tapped on a screen lands on Profile', () => {
  reset(); show('profile'); open('listening'); show('library'); profileTab();
  screens = [];
  nav.clearProfilePages();
  assert.equal(screen(), 'home');
  open('records');
  back(); assert.equal(screen(), 'home');
});

test('BK1: with no Profile screen open, the tabs work as before', () => {
  reset(); show('profile');
  const depth = pos;
  show('library');
  assert.equal(pos, depth, 'to the library: no new entry');
  assert.equal(nav.returnToProfile(), false);
  show('profile');
  assert.equal(pos, depth + 1, 'from the library: one entry');
  back(); assert.equal(screen(), 'library');
});
