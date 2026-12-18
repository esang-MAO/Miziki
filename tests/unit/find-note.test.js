// docs/51_FREE.md, FR2 and FR2b: the note when a room colour, a turntable
// or a record's metal turns up.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// A small DOM stand-in: just what util/dom.js's el() and the note use.
function fakeEl(tag){
  return {
    tag, className: '', textContent: '', children: [], attrs: {}, listeners: {}, removed: false, style: {},
    appendChild(c){ this.children.push(c); return c; },
    setAttribute(k, v){ this.attrs[k] = v; },
    addEventListener(t, fn){ this.listeners[t] = fn; },
    remove(){ this.removed = true; },
  };
}
globalThis.document = { createElement: fakeEl };

const { findCandidates, pendingFindNote, findNoteText, findNote, markFindNoted, startFindNoteVisit } =
  await import('../../src/profile/find-note.js');

function fakeStore(init = {}){
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}
const words = note => note.children[0].tag === 'div' && note.children[0].className === 'find-note-head'
  ? note.children[0].children[1] : note.children[0];
const title = note => words(note).children[0].textContent;
const buttons = note => note.children[note.children.length - 1].children;

const T0 = 1_000_000;

test('no note for kept picks, starting colours, Standard, rare, or finds older than this device started noting', () => {
  const finds = {
    rooms: {
      teak: { foundAt: T0 - 1, how: 'sunset' },
      ash: { foundAt: T0 + 5, how: 'kept' },
      walnut: { foundAt: T0 + 5, how: 'sunset' },
    },
    turntables: {
      standard: { foundAt: T0 + 5, phase: 'night' },
      console: { foundAt: T0 + 5, phase: 'kept' },
      linear: { foundAt: T0 - 1, phase: 'night' },
      upright: { foundAt: T0 + 5, phase: 'night' },
    },
    achievements: {
      a1: { tier: 'rare', updatedAt: T0 + 5, name: 'One' },
      a2: { tier: 'gold', updatedAt: T0 - 1, name: 'Two' },
    },
  };
  assert.deepEqual(findCandidates(finds, T0), []);
  assert.equal(pendingFindNote(finds, new Set(), T0), null);
});

test('the oldest unnoted find comes first, across rooms, turntables and metals', () => {
  const finds = {
    rooms: { black: { foundAt: T0 + 30, how: 'focus' } },
    turntables: { deck: { foundAt: T0 + 10, phase: 'day' } },
    achievements: { kob: { tier: 'gold', updatedAt: T0 + 20, name: 'Kind of Blue' } },
  };
  assert.equal(pendingFindNote(finds, new Set(), T0).key, 'turntable:deck');
  assert.equal(pendingFindNote(finds, new Set(['turntable:deck']), T0).key, 'metal:kob:gold');
  assert.equal(pendingFindNote(finds, new Set(['turntable:deck', 'metal:kob:gold']), T0).key, 'black');
  assert.equal(pendingFindNote(finds, new Set(['turntable:deck', 'metal:kob:gold', 'black']), T0), null);
});

test('each metal is its own note: gold after a noted silver still shows', () => {
  const finds = { achievements: { kob: { tier: 'gold', updatedAt: T0 + 20, name: 'Kind of Blue' } } };
  assert.equal(pendingFindNote(finds, new Set(['metal:kob:silver']), T0).key, 'metal:kob:gold');
});

test('the room note names the colour, the record and the moment', () => {
  const room = (id, entry) => findNoteText({ kind: 'room', id, entry });
  assert.deepEqual(room('teak', { how: 'sunset', album: 'Kind of Blue' }), {
    title: 'A new room colour: Ember',
    body: 'It turned up as Kind of Blue finished, just as the sun went down.',
  });
  assert.equal(room('ash', { how: 'sunrise', album: 'Nocturnes' }).body,
    'It turned up as Nocturnes finished, just as the sun came up.');
  assert.equal(room('sky', { how: 'midnight', album: 'Night Lights' }).body,
    'It turned up as Night Lights played through solar midnight.');
  assert.equal(room('black', { how: 'focus' }).body,
    'It turned up as a record played through in Focus.');
  // WX1 (docs/53_WEATHER.md)
  assert.deepEqual(room('weather', { how: 'rain', album: 'Kind of Blue' }), {
    title: 'A new room colour: Weather',
    body: 'It turned up as Kind of Blue finished in the rain.',
  });
  assert.equal(room('weather', { how: 'snow', album: 'Nocturnes' }).body,
    'It turned up as Nocturnes finished in the snow.');
});

test('the turntable and metal notes say what was found and how', () => {
  assert.deepEqual(findNoteText({ kind: 'turntable', id: 'console', entry: {} }), {
    title: 'A new turntable: Console',
    body: 'It turned up after a season of listening, with records played in all three of its months.',
  });
  assert.equal(findNoteText({ kind: 'turntable', id: 'lathe', entry: {} }).body,
    'It turned up with your first rare pressing.');
  assert.deepEqual(findNoteText({ kind: 'metal', id: 'kob', entry: { tier: 'gold', name: 'Kind of Blue' } }), {
    title: 'Kind of Blue went gold',
    body: 'It reached 18 whole plays, and its record now spins in gold.',
  });
  assert.equal(findNoteText({ kind: 'metal', id: 'nl', entry: { tier: 'bronze', name: 'Night Lights' } }).body,
    'It reached 5 whole plays, and its record now spins in bronze.');
  // an achievement saved with no display name keeps its key as the name
  assert.equal(findNoteText({ kind: 'metal', id: 'x|y', entry: { tier: 'silver', name: 'x|y' } }).title,
    'A record went silver');
});

test('first run on a device: finds already there get no note', () => {
  startFindNoteVisit();
  const store = fakeStore();
  const finds = { rooms: { teak: { foundAt: T0, how: 'sunset', album: 'Kind of Blue' } } };
  assert.equal(findNote(finds, { store, now: T0 + 1 }), null);
  assert.equal(store.getItem('miziki.roomNotesSince'), String(T0 + 1));
});

test('Try it switches the room and Not now leaves it; one answered note per visit', () => {
  startFindNoteVisit();
  const store = fakeStore({ 'miziki.roomNotesSince': String(T0) });
  const finds = { rooms: {
    teak: { foundAt: T0 + 1, how: 'sunset', album: 'Kind of Blue' },
    black: { foundAt: T0 + 2, how: 'focus', album: 'Nocturnes' },
  } };
  const tried = [];
  const note = findNote(finds, { store, onTryRoom: id => tried.push(id), now: T0 + 3 });
  assert.equal(title(note), 'A new room colour: Ember');
  const [tryBtn, notNow] = buttons(note);
  assert.equal(tryBtn.textContent, 'Try it');
  assert.equal(notNow.textContent, 'Not now');
  tryBtn.listeners.click();
  assert.deepEqual(tried, ['teak']);
  assert.equal(note.removed, true);
  // the next find waits for the next visit
  assert.equal(findNote(finds, { store, now: T0 + 4 }), null);
  startFindNoteVisit();
  const next = findNote(finds, { store, onTryRoom: id => tried.push(id), now: T0 + 4 });
  assert.equal(title(next), 'A new room colour: Ink');
  buttons(next)[1].listeners.click();
  assert.deepEqual(tried, ['teak']);
  startFindNoteVisit();
  assert.equal(findNote(finds, { store, now: T0 + 5 }), null);
});

test('a turntable note: Try it puts it on the shelf', () => {
  startFindNoteVisit();
  const store = fakeStore({ 'miziki.roomNotesSince': String(T0) });
  const finds = { turntables: { linear: { foundAt: T0 + 1, phase: 'day' } } };
  const tried = [];
  const note = findNote(finds, { store, onTryTurntable: id => tried.push(id), onTryRoom: () => tried.push('room'), now: T0 + 2 });
  assert.equal(title(note), 'A new turntable: Linear');
  buttons(note)[0].listeners.click();
  assert.deepEqual(tried, ['linear']);
  assert.ok(JSON.parse(store.getItem('miziki.roomsNoted')).includes('turntable:linear'));
});

test('a metal note shows its disc; Play it starts the record, or a plain OK once it has left the library', () => {
  startFindNoteVisit();
  const store = fakeStore({ 'miziki.roomNotesSince': String(T0) });
  const finds = { achievements: {
    kob: { tier: 'gold', updatedAt: T0 + 1, name: 'Kind of Blue' },
    gone: { tier: 'silver', updatedAt: T0 + 2, name: 'Gone Record' },
  } };
  const played = [];
  const opts = { store, onPlay: id => played.push(id), canPlay: id => id === 'kob', discBg: e => 'disc-' + e.tier, now: T0 + 3 };
  const note = findNote(finds, opts);
  assert.equal(title(note), 'Kind of Blue went gold');
  assert.equal(note.children[0].children[0].style.background, 'disc-gold');
  const [play, notNow] = buttons(note);
  assert.equal(play.textContent, 'Play it');
  assert.equal(notNow.textContent, 'Not now');
  play.listeners.click();
  assert.deepEqual(played, ['kob']);
  startFindNoteVisit();
  const next = findNote(finds, opts);
  assert.equal(title(next), 'Gone Record went silver');
  assert.deepEqual(buttons(next).map(b => b.textContent), ['OK']);
  buttons(next)[0].listeners.click();
  assert.deepEqual(played, ['kob']);
});

test('markFindNoted keeps earlier keys', () => {
  const store = fakeStore();
  markFindNoted('teak', store);
  markFindNoted('turntable:deck', store);
  assert.deepEqual(JSON.parse(store.getItem('miziki.roomsNoted')).sort(), ['teak', 'turntable:deck']);
});

// WX2 (docs/53_WEATHER.md): Live sky gets its own note, offering to turn
// it on; Not now leaves it off.
test('WX2: the Live sky note offers Turn it on; Not now leaves it off', () => {
  startFindNoteVisit();
  const store = fakeStore({ 'miziki.roomNotesSince': String(T0) });
  const finds = { rooms: { livesky: { foundAt: T0 + 1, how: 'days' } } };
  assert.deepEqual(findCandidates(finds, T0).map(c => [c.kind, c.key]), [['livesky', 'livesky']]);
  assert.deepEqual(findCandidates(finds, T0 + 2), [], 'not from before this device started noting');
  const calls = [];
  const note = findNote(finds, { store, onLiveSky: () => calls.push('on'), onTryRoom: () => calls.push('room'), now: T0 + 2 });
  assert.equal(title(note), 'Night sky can show the weather now');
  assert.match(words(note).children[1].textContent, /This is Live sky\.$/);
  const [on, notNow] = buttons(note);
  assert.equal(on.textContent, 'Turn it on');
  assert.equal(notNow.textContent, 'Not now');
  on.listeners.click();
  assert.deepEqual(calls, ['on']);
  assert.ok(JSON.parse(store.getItem('miziki.roomsNoted')).includes('livesky'));

  startFindNoteVisit();
  const store2 = fakeStore({ 'miziki.roomNotesSince': String(T0) });
  const again = findNote(finds, { store: store2, onLiveSky: () => calls.push('on'), now: T0 + 2 });
  buttons(again)[1].listeners.click();
  assert.deepEqual(calls, ['on'], 'Not now turns nothing on');
});
