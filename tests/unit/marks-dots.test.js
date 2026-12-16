// BM3 (docs/46_BOOKMARKS.md decision 11): the dots on the record
// (src/player/marks-dots.js), drawn through player/marks-ui.js's
// renderMarks(). The DOM is a tiny stub keyed by selector.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function fakeEl(tag){
  let children = [];
  const e = {
    tag, style: {}, dataset: {}, textContent: '', className: '', hidden: false, replaceCount: 0,
    setAttribute(){}, append(...c){ children.push(...c); },
    replaceChildren(...c){ children = c; e.replaceCount++; },
    get children(){ return children; },
  };
  return e;
}
let els = {};
globalThis.document = { querySelector(sel){ return els[sel] || null; }, createElement: fakeEl };
mock.module(new URL('../../src/ui/haptic.js', import.meta.url).href, { namedExports: { hapticTick(){} } });

const { S } = await import('../../src/state.js');
const { addMark } = await import('../../src/player/marks.js');
const { renderMarks, _resetMarksUi } = await import('../../src/player/marks-ui.js');
const { markDotTopPct, _resetMarkDots } = await import('../../src/player/marks-dots.js');
const { needleRadiusPct } = await import('../../src/record-art/grooves.js');

const long = { id: 'mix', duration: 1800, tags: { artist: 'Ama Sefa', album: 'Low Tide Sessions', title: 'Harbour Night' } };
const short = { id: 'song', duration: 240, tags: { artist: 'Ama Sefa', album: 'Low Tide Sessions', title: 'Short One' } };
const BANDS = [{ startPct: 96, endPct: 70 }, { startPct: 69, endPct: 40 }];

beforeEach(() => {
  els = {};
  for(const id of ['#markSpotBtn', '#markSpotPos', '#marksBtn', '#marksCount', '#markRowsDivider', '#markFlags', '#markDots']) els[id] = fakeEl('x');
  S.trackMarks = {};
  S.sideBands = BANDS; S.sideTrackIdx = [4, 7]; S.index = 7;
  _resetMarksUi(); _resetMarkDots();
});

const dots = () => els['#markDots'].children;

test('one dot per mark, placed where the needle ring will be', () => {
  addMark(long, 450); addMark(long, 1350);
  renderMarks(long);
  assert.equal(dots().length, 2);
  assert.equal(dots()[0].className, 'mark-dot');
  // the playing track is the side's second band
  const r = needleRadiusPct(BANDS, 1, 0.25);
  assert.equal(dots()[0].style.top, ((100 - r) / 2) + '%');
});

test('a later mark sits nearer the centre', () => {
  addMark(long, 100); addMark(long, 1700);
  renderMarks(long);
  assert.ok(parseFloat(dots()[1].style.top) > parseFloat(dots()[0].style.top));
  assert.ok(markDotTopPct(BANDS, 0, 1800, 1800) > markDotTopPct(BANDS, 0, 0, 1800));
});

test('dots clear on a short track, and when nothing is loaded', () => {
  addMark(long, 450);
  renderMarks(long);
  assert.equal(dots().length, 1);
  renderMarks(short);
  assert.equal(dots().length, 0);
  renderMarks(long);
  renderMarks(null);
  assert.equal(dots().length, 0);
});

test('dots are redrawn only when the track, its band or its marks change', () => {
  addMark(long, 450);
  renderMarks(long);
  const layer = els['#markDots'];
  assert.equal(layer.replaceCount, 1);
  renderMarks(long);
  assert.equal(layer.replaceCount, 1);
  S.sideBands = [{ startPct: 90, endPct: 60 }, { startPct: 59, endPct: 30 }];
  renderMarks(long);
  assert.equal(layer.replaceCount, 2);
  addMark(long, 900); renderMarks(long);
  assert.equal(layer.replaceCount, 3);
});

test('the dots layer is a sibling of the record, not inside it, so it never spins', () => {
  const html = readFileSync(new URL('../../miziki.html', import.meta.url), 'utf8');
  const ring = html.indexOf('id="needleRing"'), dotsAt = html.indexOf('id="markDots"'), tag = html.indexOf('id="needleDropTag"');
  assert.ok(ring > 0 && dotsAt > ring && dotsAt < tag, 'expected #markDots between #needleRing and #needleDropTag');
  assert.match(html, /<div class="mark-dots" id="markDots" aria-hidden="true"><\/div>/);
});
