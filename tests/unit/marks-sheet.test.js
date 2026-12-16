// BM3 (docs/46_BOOKMARKS.md decisions 5, 9, 14): the Marks list
// (src/player/marks-sheet.js). The DOM is a tiny stub; the transport,
// clock, layers and saving are stopped at the door and recorded.
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

let registry = {};
function fakeEl(tag){
  let children = [];
  const attrs = {}, listeners = {}, classes = new Set();
  const e = {
    tag, style: {}, dataset: {}, textContent: '', className: '', hidden: false, type: '',
    set id(v){ registry['#' + v] = e; },
    setAttribute(k, v){ attrs[k] = String(v); },
    getAttribute(k){ return k in attrs ? attrs[k] : null; },
    addEventListener(type, fn){ listeners[type] = fn; },
    click(){ if(listeners.click) listeners.click({ target: e }); },
    append(...c){ children.push(...c); },
    appendChild(c){ children.push(c); return c; },
    replaceChildren(...c){ children = c; },
    get children(){ return children; },
    classList: { add(c){ classes.add(c); }, remove(c){ classes.delete(c); }, contains(c){ return classes.has(c); } },
  };
  return e;
}
globalThis.document = { querySelector(sel){ return registry[sel] || null; }, createElement: fakeEl };

let hapticCalls = 0, saves = 0;
const seeks = [], layers = [];
let closeFns = {};
mock.module(new URL('../../src/ui/haptic.js', import.meta.url).href, { namedExports: { hapticTick(){ hapticCalls++; } } });
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, { namedExports: { queueSave(){ saves++; } } });
mock.module(new URL('../../src/player/transport.js', import.meta.url).href, { namedExports: { seek(sec){ seeks.push(sec); } } });
mock.module(new URL('../../src/player/clock.js', import.meta.url).href, { namedExports: { drawTime(){} } });
mock.module(new URL('../../src/shell/nav-stack.js', import.meta.url).href, {
  namedExports: {
    openLayer(name, close){ layers.push('open ' + name); closeFns[name] = close; },
    closeLayer(name){ layers.push('close ' + name); if(closeFns[name]) closeFns[name](); delete closeFns[name]; },
  },
});
mock.timers.enable({ apis: ['setInterval'] });

const { S } = await import('../../src/state.js');
const { addMark, marksFor, MAX_MARKS } = await import('../../src/player/marks.js');
const { renderMarks, _resetMarksUi } = await import('../../src/player/marks-ui.js');
const { openMarksSheet } = await import('../../src/player/marks-sheet.js');
const { heldCaption, clearHeldCaption } = await import('../../src/player/caption-hold.js');

const long = { id: 'mix', duration: 1800, tags: { artist: 'Ama Sefa', album: 'Low Tide Sessions', title: 'Harbour Night' } };
const short = { id: 'song', duration: 240, tags: { artist: 'Ama Sefa', album: 'Low Tide Sessions', title: 'Short One' } };

beforeEach(() => {
  registry = {};
  for(const id of ['#markSpotBtn', '#markSpotPos', '#marksBtn', '#marksCount', '#markRowsDivider', '#markFlags', '#markDots',
    '#marksOverlay', '#marksHead', '#marksSheetTrack', '#marksList', '#marksFoot']) registry[id] = fakeEl('div');
  S.trackMarks = {};
  S.tracks = [long, short]; S.index = 0; S.pos = 0;
  hapticCalls = 0; saves = 0; seeks.length = 0; layers.length = 0;
  clearHeldCaption(); _resetMarksUi();
});
afterEach(() => { if(closeFns.marks) closeFns.marks(); closeFns = {}; });

const rows = () => registry['#marksList'].children;
const rowGo = r => r.children[0];
const rowX = r => r.children[1];
const foot = () => registry['#marksFoot'].children[0];

function openWith(...secs){
  secs.forEach(s => addMark(long, s));
  renderMarks(long);
  openMarksSheet();
}

test('the list shows the track and each mark in order, with its number and time', () => {
  openWith(1421, 450);
  assert.equal(registry['#marksOverlay'].classList.contains('open'), true);
  assert.deepEqual(layers, ['open marks']);
  assert.equal(registry['#marksSheetTrack'].textContent, 'Harbour Night');
  assert.equal(rows().length, 2);
  assert.deepEqual(rows().map(r => rowGo(r).children.map(c => c.textContent)), [['1', '7:30'], ['2', '23:41']]);
});

test('rows are labelled for VoiceOver', () => {
  openWith(450, 1421);
  assert.equal(rowGo(rows()[1]).getAttribute('aria-label'), 'Jump to mark 2, 23:41');
  assert.equal(rowX(rows()[1]).getAttribute('aria-label'), 'Remove mark 2');
  assert.equal(rowGo(rows()[0]).type, 'button');
});

test('a row tap seeks to the mark and closes the list', () => {
  openWith(450, 1421);
  rowGo(rows()[1]).click();
  assert.deepEqual(seeks, [1421]);
  assert.equal(hapticCalls, 1);
  assert.equal(heldCaption(), 'Mark 2 · 23:41');
  assert.deepEqual(layers, ['open marks', 'close marks']);
  assert.equal(registry['#marksOverlay'].classList.contains('open'), false);
});

test('× removes a mark at once and renumbers the list, the tags and the menu count', () => {
  openWith(100, 450, 1421);
  rowX(rows()[0]).click();
  assert.equal(saves, 1);
  assert.deepEqual(marksFor(long), [{ n: 1, at: 450 }, { n: 2, at: 1421 }]);
  assert.deepEqual(rows().map(r => rowGo(r).children[0].textContent), ['1', '2']);
  assert.equal(registry['#markFlags'].children.length, 2);
  assert.equal(registry['#marksCount'].textContent, '2');
  assert.equal(registry['#markDots'].children.length, 2);
});

test('removing the last mark leaves the empty line', () => {
  openWith(450);
  rowX(rows()[0]).click();
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].textContent, 'No marks on this track yet.');
  assert.equal(registry['#markFlags'].children.length, 0);
});

test('"Mark this spot" at the bottom adds a mark where the record is now', () => {
  S.pos = 905.2;
  openWith(450);
  assert.equal(foot().textContent, 'Mark this spot · 15:05');
  foot().click();
  assert.equal(saves, 1);
  assert.deepEqual(marksFor(long).map(m => m.at), [450, 905]);
  assert.equal(rows().length, 2);
  assert.equal(heldCaption(), 'Marked at 15:05');
});

test('the bottom button keeps its position current while the list is open', () => {
  openWith(450);
  S.pos = 61;
  mock.timers.tick(1000);
  assert.equal(foot().textContent, 'Mark this spot · 1:01');
});

test('at 20 marks the bottom button gives way to the limit line', () => {
  openWith(...Array.from({ length: MAX_MARKS }, (_, i) => 10 + i * 60));
  assert.equal(rows().length, 20);
  assert.equal(foot().tag, 'p');
  assert.equal(foot().textContent, '20 marks is the most one track can hold.');
});

test('the list does not open on a short track, and closes if the record moves on to one', () => {
  S.index = 1;
  openMarksSheet();
  assert.deepEqual(layers, []);
  S.index = 0;
  openWith(450);
  S.index = 1;
  mock.timers.tick(1000);
  assert.deepEqual(layers, ['open marks', 'close marks']);
});

test('marks-sheet puts text in by textContent only', () => {
  const src = readFileSync(new URL('../../src/player/marks-sheet.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /innerHTML|insertAdjacentHTML|outerHTML/);
});
