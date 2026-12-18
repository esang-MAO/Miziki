// docs/51_FREE.md, FR2: the note when a room colour turns up.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// A small DOM stand-in: just what util/dom.js's el() and the note use.
function fakeEl(tag){
  return {
    tag, className: '', textContent: '', children: [], attrs: {}, listeners: {}, removed: false,
    appendChild(c){ this.children.push(c); return c; },
    setAttribute(k, v){ this.attrs[k] = v; },
    addEventListener(t, fn){ this.listeners[t] = fn; },
    remove(){ this.removed = true; },
  };
}
globalThis.document = { createElement: fakeEl };

const { pendingRoomNote, roomNoteText, roomNote, markRoomNoted } = await import('../../src/profile/room-note.js');

function fakeStore(init = {}){
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

const T0 = 1_000_000;

test('no note for kept colours, starting colours, or finds older than this device started noting', () => {
  const found = {
    teak: { foundAt: T0 - 1, how: 'sunset' },
    ash: { foundAt: T0 + 5, how: 'kept' },
    walnut: { foundAt: T0 + 5, how: 'sunset' },
  };
  assert.equal(pendingRoomNote(found, new Set(), T0), null);
});

test('the oldest unnoted find comes first, and a noted one never again', () => {
  const found = {
    black: { foundAt: T0 + 20, how: 'focus' },
    sky: { foundAt: T0 + 10, how: 'midnight' },
  };
  assert.equal(pendingRoomNote(found, new Set(), T0).id, 'sky');
  assert.equal(pendingRoomNote(found, new Set(['sky']), T0).id, 'black');
  assert.equal(pendingRoomNote(found, new Set(['sky', 'black']), T0), null);
});

test('the note names the colour, the record and the moment', () => {
  assert.deepEqual(roomNoteText('teak', { how: 'sunset', album: 'Kind of Blue' }), {
    title: 'A new room colour: Ember',
    body: 'It turned up as Kind of Blue finished, just as the sun went down.',
  });
  assert.equal(roomNoteText('ash', { how: 'sunrise', album: 'Nocturnes' }).body,
    'It turned up as Nocturnes finished, just as the sun came up.');
  assert.equal(roomNoteText('sky', { how: 'midnight', album: 'Night Lights' }).body,
    'It turned up as Night Lights played through solar midnight.');
  assert.equal(roomNoteText('black', { how: 'focus' }).body,
    'It turned up as a record played through in Focus.');
});

test('first run on a device: finds already there get no note', () => {
  const store = fakeStore();
  const found = { teak: { foundAt: T0, how: 'sunset', album: 'Kind of Blue' } };
  assert.equal(roomNote(found, { store, now: T0 + 1 }), null);
  assert.equal(store.getItem('miziki.roomNotesSince'), String(T0 + 1));
});

test('Try it switches the room and Not now leaves it; either way the note shows once', () => {
  const store = fakeStore({ 'miziki.roomNotesSince': String(T0) });
  const found = {
    teak: { foundAt: T0 + 1, how: 'sunset', album: 'Kind of Blue' },
    black: { foundAt: T0 + 2, how: 'focus', album: 'Nocturnes' },
  };
  const tried = [];
  const note = roomNote(found, { store, onTry: id => tried.push(id), now: T0 + 3 });
  assert.equal(note.children[0].textContent, 'A new room colour: Ember');
  const [tryBtn, notNow] = note.children[2].children;
  assert.equal(tryBtn.textContent, 'Try it');
  assert.equal(notNow.textContent, 'Not now');
  tryBtn.listeners.click();
  assert.deepEqual(tried, ['teak']);
  assert.equal(note.removed, true);

  const next = roomNote(found, { store, onTry: id => tried.push(id), now: T0 + 4 });
  assert.equal(next.children[0].textContent, 'A new room colour: Ink');
  next.children[2].children[1].listeners.click();
  assert.deepEqual(tried, ['teak']);
  assert.equal(roomNote(found, { store, now: T0 + 5 }), null);
});

test('markRoomNoted keeps earlier ids', () => {
  const store = fakeStore();
  markRoomNoted('teak', store);
  markRoomNoted('ash', store);
  assert.deepEqual(JSON.parse(store.getItem('miziki.roomsNoted')).sort(), ['ash', 'teak']);
});
