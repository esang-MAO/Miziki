import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { contrastRatio } from '../../src/ui/art-color.js';

// docs/77_SEASON_GROOVE.md. A small stand-in for the DOM: enough to build
// the groove, fire its pointer and key handlers and read back what it shows.
function fakeNode(tag){
  const attrs = {}, handlers = {}, kids = [], classes = new Set();
  const node = {
    tag, attrs, handlers, style: {}, textContent: '', src: '', alt: '', parent: null,
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    get className(){ return [...classes].join(' '); },
    set className(v){ classes.clear(); String(v).split(' ').filter(Boolean).forEach(c => classes.add(c)); },
    get childNodes(){ return kids; },
    appendChild(child){ child.parent = node; kids.push(child); return child; },
    remove(){ if(node.parent) node.parent.childNodes.splice(node.parent.childNodes.indexOf(node), 1); },
    setAttribute(k, v){ attrs[k] = String(v); if(k === 'class') node.className = v; },
    addEventListener(type, fn){ handlers[type] = fn; },
    setPointerCapture(){}, getBoundingClientRect(){ return { left: 10, top: 20, width: 179, height: 179 }; },   // half size
  };
  let text = '';
  Object.defineProperty(node, 'textContent', { get: () => text, set: v => { text = v; kids.length = 0; } });
  return node;
}
globalThis.document = { createElement: fakeNode, createElementNS: (_ns, tag) => fakeNode(tag) };

// its wordmark is an .svg import, which only Vite understands
mock.module(new URL('../../src/ui/house-sleeve.js', import.meta.url).href, {
  namedExports: { houseSleeveKind(){ return 'house'; }, buildHouseSleeve(){ return fakeNode('div'); } },
});

const { S } = await import('../../src/state.js');
const { grooveEntries, grooveLayout, stretchAt, pointAt, seasonGroove, VIEW } = await import('../../src/profile/season-groove.js');
const { PHASE_COLOR, PHASE_COLOR_LIGHT } = await import('../../src/profile/rhythm-card.js');
const { PHASES } = await import('../../src/sundown/rhythm.js');

const entry = (albumId, side, whole, at, phase = 'golden') => ({ id: albumId + at, albumId, side, whole, at, phase });
const season = n => Array.from({ length: n }, (_, i) => entry('a' + i, 'A', i % 3 === 0, i, PHASES[i % 7]));
const middle = g => pointAt((g.start + g.end) / 2);
const find = (root, cls) => { for(const c of root.childNodes){ if(c.classList.contains(cls)) return c; const f = find(c, cls); if(f) return f; } return null; };

test('grooveEntries: oldest first, and a record played through is one stretch, not one per side', () => {
  const out = grooveEntries([entry('x', 'B', true, 20), entry('y', 'A', false, 30), entry('x', 'A', false, 10)]);
  assert.deepEqual(out.map(e => [e.albumId, e.whole, e.at]), [['x', true, 20], ['y', false, 30]]);
});

test('grooveEntries: a side from an earlier, unfinished play keeps its own stretch', () => {
  const out = grooveEntries([entry('x', 'A', false, 10), entry('x', 'A', false, 50), entry('x', 'B', true, 60), entry('x', 'A', false, 90)]);
  assert.deepEqual(out.map(e => e.at), [10, 60, 90]);
});

test('grooveEntries: another record played between the sides does not split it, and a one-sided record stands alone', () => {
  const out = grooveEntries([entry('x', 'A', false, 1), entry('z', '', true, 2), entry('x', 'B', true, 3)]);
  assert.deepEqual(out.map(e => e.at), [2, 3]);
  assert.deepEqual(grooveEntries(undefined), []);
});

test('grooveLayout: stretches run on from each other, a whole record longer than a side, and the season grows outward', () => {
  const layout = grooveLayout([entry('a', '', true, 1), entry('b', 'A', false, 2), entry('c', 'A', false, 3)]);
  assert.equal(layout[0].start, 0);
  assert.equal(layout[1].start, layout[0].end);
  assert.ok(layout[0].end - layout[0].start > layout[1].end - layout[1].start);
  const outer = n => { const l = grooveLayout(season(n)), [x, y] = pointAt(l[n - 1].end); return Math.hypot(x - VIEW / 2, y - VIEW / 2); };
  assert.ok(outer(10) < outer(40) && outer(40) < outer(70));
  assert.ok(outer(900) < VIEW / 2, 'a very full season still fits');
});

test('stretchAt: a tap on the middle of any stretch finds that stretch, in a small, full and overfull season', () => {
  [1, 6, 68, 118, 250].forEach(n => {
    const layout = grooveLayout(season(n));
    layout.forEach((g, i) => assert.equal(stretchAt(layout, ...middle(g)), i, `stretch ${i} of ${n}`));
  });
});

test('stretchAt: past the latest is the latest, and nothing played is -1', () => {
  assert.equal(stretchAt(grooveLayout(season(6)), VIEW, VIEW / 2), 5);
  assert.equal(stretchAt([], 10, 10), -1);
});

function build(entries, opened = []){
  S.albumDisplay = Object.fromEntries(entries.map(e => [e.albumId, { name: 'Name ' + e.albumId, artist: 'Artist', art: 'x.jpg' }]));
  const host = seasonGroove(entries, { colors: PHASE_COLOR, caption: e => 'at ' + e.at, opens: (node, e) => { opened.push(e.albumId); return node; } });
  return { host, ring: find(host, 'season-groove-ring'), shown: () => find(host, 'season-groove-now').childNodes[0].textContent, opened };
}
const under = (g, more) => { const [x, y] = middle(g); return { pointerId: 1, button: 0, clientX: 10 + x / 2, clientY: 20 + y / 2, ...more }; };

test('seasonGroove: opens on the latest, and a tap shows the record under it', () => {
  const entries = season(20), layout = grooveLayout(entries);
  const { host, ring, shown, opened } = build(entries);
  assert.equal(shown(), 'Name a19');
  ring.handlers.pointerdown(under(layout[4]));
  ring.handlers.pointerup(under(layout[4]));
  assert.equal(shown(), 'Name a4');
  assert.deepEqual(opened, ['a19', 'a4'], 'the label in the middle opens the record it shows');
  assert.equal(host.childNodes[0].childNodes.filter(c => c.classList.contains('season-groove-label')).length, 1, 'one label at a time');
});

test('seasonGroove: a slide follows the finger; a scroll that starts on the groove changes nothing', () => {
  const entries = season(20), layout = grooveLayout(entries);
  const { host, ring, shown } = build(entries);
  ring.handlers.pointerdown(under(layout[2]));
  ring.handlers.pointermove(under(layout[2], { clientY: under(layout[2]).clientY + 30 }));
  ring.handlers.pointercancel({ pointerId: 1 });
  assert.equal(shown(), 'Name a19');
  ring.handlers.pointerdown(under(layout[2], { clientX: under(layout[2]).clientX - 40 }));
  ring.handlers.pointermove(under(layout[2]));
  assert.equal(shown(), 'Name a2');
  assert.ok(host.classList.contains('sliding'));
  ring.handlers.pointerup(under(layout[3]));
  assert.equal(shown(), 'Name a3');
  assert.ok(!host.classList.contains('sliding'));
});

test('seasonGroove: arrow keys step along it, and VoiceOver hears the record', () => {
  const { ring, shown } = build(season(5));
  const key = k => ring.handlers.keydown({ key: k, preventDefault(){} });
  key('ArrowLeft'); assert.equal(shown(), 'Name a3');
  key('Home'); key('ArrowLeft'); assert.equal(shown(), 'Name a0');
  assert.equal(ring.attrs['aria-valuenow'], '1');
  assert.equal(ring.attrs['aria-valuetext'], 'Name a0, Artist, at 0');
  key('End'); assert.equal(shown(), 'Name a4');
});

test('the groove has seven different colours in each theme, light\'s clearing 3:1 on its darkest sky', () => {
  [PHASE_COLOR, PHASE_COLOR_LIGHT].forEach(set => assert.equal(new Set(PHASES.map(p => set[p])).size, 7));
  PHASES.forEach(p => assert.ok(contrastRatio(PHASE_COLOR_LIGHT[p], '#E0D8C7') >= 3, p));
});
