// BM2 (docs/46_BOOKMARKS.md): the ⋯ menu's bookmark rows, the numbered
// tags above the bar and the caption's held message
// (src/player/marks-ui.js, src/player/caption-hold.js). The DOM is a tiny
// stub keyed by selector; the haptic is counted rather than fired.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function fakeEl(tag){
  const attrs = {};
  let children = [];
  const e = {
    tag, style: {}, dataset: {}, textContent: '', hidden: false, className: '', replaceCount: 0,
    setAttribute(k, v){ attrs[k] = String(v); },
    getAttribute(k){ return k in attrs ? attrs[k] : null; },
    append(...c){ children.push(...c); },
    replaceChildren(...c){ children = c; e.replaceCount++; },
    get children(){ return children; },
  };
  return e;
}
let els = {};
function freshDom(){
  els = {};
  for(const id of ['#markSpotBtn', '#markSpotPos', '#marksBtn', '#marksCount', '#markRowsDivider', '#markFlags']) els[id] = fakeEl('x');
  els['#markSpotBtn'].style.display = 'none';
  els['#marksBtn'].style.display = 'none';
  els['#markRowsDivider'].style.display = 'none';
  els['#markFlags'].hidden = true;
}
globalThis.document = { querySelector(sel){ return els[sel] || null; }, createElement: fakeEl };

let hapticCalls = 0;
mock.module(new URL('../../src/ui/haptic.js', import.meta.url).href, {
  namedExports: { hapticTick(){ hapticCalls++; } },
});

const { S } = await import('../../src/state.js');
const { addMark, MAX_MARKS } = await import('../../src/player/marks.js');
const {
  renderMarks, renderMarkRows, markThisSpot, jumpToMark, flagLeftPct, _resetMarksUi,
} = await import('../../src/player/marks-ui.js');
const { heldCaption, clearHeldCaption, CAPTION_HOLD_MS } = await import('../../src/player/caption-hold.js');

const long = { id: 'mix', duration: 1800, tags: { artist: 'Ama Sefa', album: 'Low Tide Sessions', title: 'Harbour Night' } };
const short = { id: 'song', duration: 240, tags: { artist: 'Ama Sefa', album: 'Low Tide Sessions', title: 'Short One' } };

beforeEach(() => {
  S.trackMarks = {};
  S.pos = 0;
  S.playing = false;
  hapticCalls = 0;
  clearHeldCaption();
  _resetMarksUi();
  freshDom();
});

const shown = sel => els[sel].style.display !== 'none';

test('a short track shows no bookmark rows and no tags', () => {
  renderMarks(short);
  assert.equal(shown('#markSpotBtn'), false);
  assert.equal(shown('#marksBtn'), false);
  assert.equal(shown('#markRowsDivider'), false);
  assert.equal(els['#markFlags'].hidden, true);
  assert.equal(els['#markFlags'].children.length, 0);
});

test('a long track shows "Mark this spot" with the position, and no Marks row yet', () => {
  S.pos = 1421.6;
  renderMarks(long);
  assert.equal(shown('#markSpotBtn'), true);
  assert.equal(shown('#markRowsDivider'), true);
  assert.equal(els['#markSpotPos'].textContent, '23:41');
  assert.equal(els['#markSpotBtn'].getAttribute('aria-label'), 'Mark this spot, 23:41');
  assert.equal(shown('#marksBtn'), false);
});

test('the position beside "Mark this spot" is refreshed when the menu opens', () => {
  renderMarks(long);
  S.pos = 65;
  renderMarkRows();
  assert.equal(els['#markSpotPos'].textContent, '1:05');
});

test('"Marks" appears once the track has marks, with the count', () => {
  addMark(long, 100); addMark(long, 900);
  renderMarks(long);
  assert.equal(shown('#marksBtn'), true);
  assert.equal(els['#marksCount'].textContent, '2');
  assert.equal(els['#marksBtn'].getAttribute('aria-label'), 'Marks, 2');
});

test('"Mark this spot" hides at 20 marks', () => {
  for(let i = 0; i < MAX_MARKS; i++) addMark(long, 10 + i * 60);
  renderMarks(long);
  assert.equal(shown('#markSpotBtn'), false);
  assert.equal(shown('#marksBtn'), true);
  assert.equal(els['#marksCount'].textContent, '20');
});

test('marking writes "Marked at" in the caption, and it clears after 3 seconds', () => {
  const result = markThisSpot(long, 100.4);
  assert.equal(result.added, true);
  const now = Date.now();
  assert.equal(heldCaption(now), 'Marked at 1:40');
  assert.equal(heldCaption(now + CAPTION_HOLD_MS + 10), '');
  assert.equal(heldCaption(now), '');
});

test('marking within 2 seconds of a mark names that mark instead of adding one', () => {
  markThisSpot(long, 100);
  const result = markThisSpot(long, 101);
  assert.equal(result.added, false);
  assert.equal(heldCaption(), 'Mark 1 · 1:40');
  assert.equal(els['#markFlags'].children.length, 1);
});

test('one tag per mark, in time order, at its place along the bar', () => {
  addMark(long, 1421); addMark(long, 450);
  renderMarks(long);
  const flags = els['#markFlags'].children;
  assert.equal(els['#markFlags'].hidden, false);
  assert.equal(flags.length, 2);
  assert.deepEqual(flags.map(f => f.children[0].textContent), ['1', '2']);
  assert.equal(flags[0].style.left, '25%');
  assert.equal(flags[1].getAttribute('aria-label'), 'Jump to mark 2, 23:41');
  assert.equal(flags[0].getAttribute('aria-label'), 'Jump to mark 1, 7:30');
  assert.equal(flags[0].tag, 'button');
  assert.equal(flags[0].type, 'button');
});

test('the strip is redrawn only when the track or its marks change', () => {
  addMark(long, 450);
  renderMarks(long);
  const strip = els['#markFlags'];
  assert.equal(strip.replaceCount, 1);
  S.pos = 500; renderMarks(long); renderMarkRows();
  assert.equal(strip.replaceCount, 1);
  markThisSpot(long, 900);
  assert.equal(strip.replaceCount, 2);
});

test('a tag tap seeks to the mark, gives one haptic tick and names it', () => {
  addMark(long, 450); addMark(long, 1421);
  renderMarks(long);
  const seeks = [];
  for(const playing of [true, false]){
    S.playing = playing;
    const mark = jumpToMark(long, 2, sec => seeks.push(sec));
    assert.deepEqual(mark, { n: 2, at: 1421 });
    assert.equal(S.playing, playing);
  }
  assert.deepEqual(seeks, [1421, 1421]);
  assert.equal(hapticCalls, 2);
  assert.equal(heldCaption(), 'Mark 2 · 23:41');
});

test('a tap on a mark that no longer exists does nothing', () => {
  const seeks = [];
  assert.equal(jumpToMark(long, 3, sec => seeks.push(sec)), null);
  assert.deepEqual(seeks, []);
  assert.equal(hapticCalls, 0);
});

test('renderMarks(null) hides the rows and empties the strip', () => {
  addMark(long, 450);
  renderMarks(long);
  renderMarks(null);
  assert.equal(shown('#markSpotBtn'), false);
  assert.equal(shown('#marksBtn'), false);
  assert.equal(shown('#markRowsDivider'), false);
  assert.equal(els['#markFlags'].hidden, true);
  assert.equal(els['#markFlags'].children.length, 0);
});

test('a tag sits within the bar', () => {
  assert.equal(flagLeftPct(0, 1800), 0);
  assert.equal(flagLeftPct(900, 1800), 50);
  assert.equal(flagLeftPct(2000, 1800), 100);
  assert.equal(flagLeftPct(10, 0), 0);
});

test('marks-ui puts text in by textContent only', () => {
  const src = readFileSync(new URL('../../src/player/marks-ui.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /innerHTML|insertAdjacentHTML|outerHTML/);
});
