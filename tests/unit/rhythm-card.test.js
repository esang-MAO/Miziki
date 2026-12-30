import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// src/profile/rhythm-card.js builds small DOM trees (el()/
// document.createElement) around the pure src/sundown/rhythm.js helpers,
// read against S.phasePlayCountsByDay (windowed to a rolling season,
// RF22)/S.albumPhaseCounts (still lifetime)/S.albumDisplay — the same
// "tiny stub element, no real document" shape tests/unit/profile.test.js
// already uses for screens.js.
function fakeEl(){
  const children = [];
  return {
    className: '', textContent: '', style: {}, src: '', alt: '',
    appendChild(child){ children.push(child); return child; },
    get childNodes(){ return children; },
  };
}
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: {
    el(tag, cls, text){ const e = fakeEl(); if(cls) e.className = cls; if(text !== undefined) e.textContent = text; return e; },
    $(){ return fakeEl(); },
  },
});
globalThis.document = { createElement(){ return fakeEl(); } };

const { S } = await import('../../src/state.js');
const { seasonVerdict, renderSharedRhythmCard, renderBestPerPhaseList } = await import('../../src/profile/rhythm-card.js');
const { dayKeyFor, seasonAtOffset } = await import('../../src/sundown/rhythm.js');

// Every verdict test seeds "today's" bucket: the rolling window itself is
// covered in tests/unit/rhythm.test.js.
const TODAY = dayKeyFor(Date.now());
function seedToday(counts){ S.phasePlayCountsByDay = { [TODAY]: counts }; }

// find every descendant (DFS) whose className contains `cls`
function findAll(root, cls){
  const out = [];
  (function walk(node){
    if(!node || !node.childNodes) return;
    node.childNodes.forEach(c => {
      if(c.className && c.className.split(' ').includes(cls)) out.push(c);
      walk(c);
    });
  })(root);
  return out;
}

function reset(){
  S.phasePlayCounts = {};
  S.phasePlayCountsByDay = {};
  S.albumPhaseCounts = {};
  S.albumDisplay = {};
  S.seasonSummaries = {};
}

// QC3 (docs/24_QUIET_COUNTS.md): below the gate, nothing is said at all.
test('seasonVerdict: nothing below 20 counted plays, a sentence from 20 on', () => {
  reset();
  seedToday({ night: 19 });
  assert.equal(seasonVerdict(), '');
  seedToday({ night: 20 });
  assert.equal(seasonVerdict(), 'Lately, mostly after dark');
});

test('seasonVerdict: names the time of day that leads', () => {
  reset();
  seedToday({ golden: 30, morning: 4 });
  assert.equal(seasonVerdict(), 'Lately, leaning golden hour');
});

test('seasonVerdict: a play outside the 90-day window is not counted', () => {
  reset();
  S.phasePlayCountsByDay = { [dayKeyFor(new Date(Date.now() - 200 * 24 * 60 * 60 * 1000))]: { night: 30 } };
  assert.equal(seasonVerdict(), '');
});

// GS9 (docs/30_GROOVES_AND_SHELF.md point 3): the per-phase "best record"
// list is its own function,
// shown separately ("below a divider, not season-scoped") on the
// Listening screen -- these two tests now target that function directly.
test('renderBestPerPhaseList: a record row renders only for phases with a resolvable best album, using S.albumDisplay', () => {
  reset();
  // bestAlbumPerPhase() still reads lifetime S.albumPhaseCounts, never
  // windowed/season-scoped -- see this file's own header comment for why.
  S.albumPhaseCounts = { alb1: { night: 5 }, alb2: { dawn: 3 } };
  S.albumDisplay = { alb1: { name: 'Night Album', artist: 'Band A', art: null }, alb2: { name: 'Dawn Album', artist: '', art: null } };
  const host = fakeEl();
  const shown = renderBestPerPhaseList(host);
  assert.equal(shown, true);
  const rows = findAll(host, 'rhythm-record-row');
  assert.equal(rows.length, 2);   // one per phase that actually has a best album
  const texts = rows.map(r => r.childNodes[1].childNodes[1].textContent).sort();
  assert.deepEqual(texts, ['Dawn Album', 'Night Album — Band A']);
});

test('renderBestPerPhaseList: no plays at all for any album returns false and renders nothing -- not a crash', () => {
  reset();
  // S.albumPhaseCounts left empty
  const host = fakeEl();
  const shown = renderBestPerPhaseList(host);
  assert.equal(shown, false);
  assert.equal(findAll(host, 'rhythm-record-row').length, 0);
  assert.equal(findAll(host, 'rhythm-records').length, 0);
});

// ================= seasonVerdict with an offset (GS9, docs/30_GROOVES_AND_SHELF.md point 1-2) =================
test('seasonVerdict: an offset reads that calendar season, day buckets and folded summary together', () => {
  reset();
  const season = seasonAtOffset(Date.now(), 1);   // the one calendar season before this one
  const midSeason = dayKeyFor(season.startMs + 24 * 60 * 60 * 1000);
  S.phasePlayCountsByDay = { [midSeason]: { night: 4 } };
  assert.equal(seasonVerdict(-1), '', 'four plays on their own are under the gate');
  S.seasonSummaries = { [season.key]: { phases: { night: 18 } } };   // 18 + 4 = 22
  assert.equal(seasonVerdict(-1), 'Lately, mostly after dark');
});

test('seasonVerdict: another season\'s plays never leak in', () => {
  reset();
  const season = seasonAtOffset(Date.now(), 1);
  S.phasePlayCountsByDay = { [dayKeyFor(new Date(season.startMs - 40 * 24 * 60 * 60 * 1000))]: { night: 99 } };
  assert.equal(seasonVerdict(-1), '');
});

// ================= renderSharedRhythmCard (a friend's own shared snapshot) =================
test('renders the ring, legend and verdict straight from the given payload -- no gate, no play count, no record rows', () => {
  const host = fakeEl();
  renderSharedRhythmCard(host, { verdict: 'A morning listener', shares: { morning: 0.75, night: 0.25 } });
  assert.equal(findAll(host, 'rhythm-ring').length, 1);
  assert.equal(findAll(host, 'rhythm-legend-row').length, 2);
  assert.equal(findAll(host, 'rhythm-verdict')[0].textContent, 'A morning listener');
  // no raw play count anywhere -- the shared payload never carries one
  assert.equal(findAll(host, 'rhythm-ring-center')[0].childNodes[0].textContent, '♪');
  assert.equal(findAll(host, 'rhythm-locked').length, 0);
  assert.equal(findAll(host, 'rhythm-records').length, 0, 'the shared payload never carries a per-phase record list');
});

test('never reads S.phasePlayCounts/S.phasePlayCountsByDay/S.albumPhaseCounts -- it only uses what it was handed', () => {
  reset();
  seedToday({ night: 999 });   // this device's own data, irrelevant here
  const host = fakeEl();
  renderSharedRhythmCard(host, { verdict: 'Golden-hour leaning', shares: { golden: 1 } });
  assert.equal(findAll(host, 'rhythm-verdict')[0].textContent, 'Golden-hour leaning');
  assert.equal(findAll(host, 'rhythm-legend-row').length, 1);
});
