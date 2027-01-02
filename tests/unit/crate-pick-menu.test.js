// PK2 (docs/45_PICK_A_RECORD.md): "Pull one for me" in the crate's Sort
// list. crate/sort-menu.js's imports are each stopped at the door, so the
// test sees exactly what the list hands listMenu() and what a tap calls.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = p => readFileSync(path.join(ROOT, p), 'utf8');
const src = p => new URL('../../src/' + p, import.meta.url).href;

function fakeEl(){
  const classes = new Set(), attrs = {};
  return {
    style: {}, innerHTML: '', children: [],
    classList: {
      add(...cs){ cs.forEach(c => classes.add(c)); },
      remove(...cs){ cs.forEach(c => classes.delete(c)); },
      contains(c){ return classes.has(c); },
    },
    setAttribute(k, v){ attrs[k] = v; }, getAttribute(k){ return attrs[k] ?? null; },
    addEventListener(){}, appendChild(c){ this.children.push(c); return c; },
    getBoundingClientRect(){ return {bottom: 40, left: 16}; },
    querySelector(){ return null; }, focus(){},
  };
}
const els = new Map();
globalThis.window = { scrollY: 0, addEventListener(){} };

let lastGroups = null, lastItems = [];
const calls = {closeLayer: 0, pull: 0, bins: 0};
let canPull = true, afterClose = null;

mock.module(src('util/dom.js'), { namedExports: {
  $(sel){ if(!els.has(sel)) els.set(sel, fakeEl()); return els.get(sel); },
}});
mock.module(src('ui/parts.js'), { namedExports: {
  listMenu(groups){
    lastGroups = groups;
    lastItems = groups.flat().map(g => { const e = fakeEl(); e.label = g.label; e.onClick = g.onClick; return e; });
    const menu = fakeEl();
    menu.querySelectorAll = () => lastItems;
    menu.querySelector = () => lastItems[0];
    return menu;
  },
}});
mock.module(src('shell/nav-stack.js'), { namedExports: {
  openLayer(){}, closeLayer(){ calls.closeLayer++; },
  closeLayerThen(_id, after){ calls.closeLayer++; afterClose = after; },
}});
mock.module(src('storage/meta.js'), { namedExports: { queueSave(){} } });
mock.module(src('library/view.js'), { namedExports: { renderTracks(){} } });
mock.module(src('crate/model.js'), { namedExports: {
  invalidateCrateModel(){}, crateGroupOptions(){ return ['az', 'genre', 'decade']; }, libraryHasGenres(){ return true; },
  CRATE_GROUP_LABELS: {az: 'A–Z', genre: 'Genre', decade: 'Decade'},
}});
mock.module(src('crate/ticker.js'), { namedExports: { updateTicker(){} } });
mock.module(src('crate/bins.js'), { namedExports: { openBinsSheet(){ calls.bins++; }, BINS_LABEL: 'Bins' } });
mock.module(src('crate/view.js'), { namedExports: {
  crateCanPull(){ return canPull; }, pullRecordFromCrate(){ calls.pull++; return 'a'; },
}});

const { openCrateSortMenu, PULL_LABEL } = await import('../../src/crate/sort-menu.js');
const { S } = await import('../../src/state.js');

beforeEach(() => { calls.closeLayer = 0; calls.pull = 0; calls.bins = 0; canPull = true; S.crateGroup = 'genre'; });

test('PK2: Pull one for me comes first, in its own group above the orders', () => {
  openCrateSortMenu(fakeEl());
  assert.equal(lastGroups.length, 3);
  assert.deepEqual(lastGroups[0].map(g => g.label), [PULL_LABEL]);
  assert.deepEqual(lastGroups[1].map(g => g.label), ['A–Z', 'Genre', 'Decade']);
  assert.deepEqual(lastGroups[2].map(g => g.label), ['Bins…'], 'TH5: the Bins sheet, last');
  assert.equal(PULL_LABEL, 'Pull one for me');
});

test('PK2: the pull row is a plain menuitem, never checked; the order in use is', () => {
  openCrateSortMenu(fakeEl());
  const [pull, az, genre] = lastItems;
  assert.ok(pull.classList.contains('crate-sort-pull'));
  assert.equal(pull.getAttribute('role'), null);
  assert.equal(pull.getAttribute('aria-checked'), null);
  assert.equal(az.getAttribute('aria-checked'), 'false');
  assert.equal(genre.getAttribute('aria-checked'), 'true');
  assert.ok(genre.classList.contains('is-current'));
});

test('PK2: with nothing to pull, the list is just the orders', () => {
  canPull = false;
  openCrateSortMenu(fakeEl());
  assert.equal(lastGroups.length, 2);
  assert.ok(!lastItems.some(i => i.label === PULL_LABEL));
  assert.equal(lastItems[1].getAttribute('aria-checked'), 'true');
});

test('PK2: tapping it closes the list and pulls', () => {
  openCrateSortMenu(fakeEl());
  lastItems[0].onClick();
  assert.equal(calls.closeLayer, 1);
  assert.equal(calls.pull, 1);
  assert.equal(S.crateGroup, 'genre', 'the order is untouched');
});

test('PK2: pulling never starts playback or touches the queue (decision 5)', () => {
  const view = read('src/crate/view.js');
  const a = view.indexOf('export function pullRecordFromCrate');
  const pull = view.slice(a, view.indexOf('\n}\n', a));
  assert.ok(!/setQueue|play\(|playNext|addToQueue|playHookPreview/.test(pull));
  const r = view.indexOf('function riffleTo(');
  const riffle = view.slice(r, view.indexOf('crateHandle = {model, sectionIdx: () => activeSectionIdx', r));
  assert.ok(riffle.length > 0);
  assert.ok(!/setQueue|play\(|playNext|addToQueue|playHookPreview/.test(riffle));
});

test('PK2: the flip-through uses the pick timing and ends settled', () => {
  const view = read('src/crate/view.js');
  const r = view.indexOf('function riffleWithin(');
  const body = view.slice(r, view.indexOf('crateHandle = {model, sectionIdx: () => activeSectionIdx', r));
  assert.match(body, /riffleDurationMs\(/);
  assert.match(body, /rifflePosAt\(/);
  assert.match(body, /onSettled\(\)/);
  assert.match(body, /if\(REDUCED \|\| start === idx\)\{ land\(\); return; \}/, 'no flip-through under Reduce Motion');
  assert.match(body, /token !== animToken/, 'a touch (cancelAnim) stops it');
});

test('PK2: a record in another section moves there first, then flips', () => {
  const view = read('src/crate/view.js');
  assert.match(view, /switchToSectionIndex\(target\.sectionIdx, !REDUCED, \(\) => riffleWithin\(target\.idx, target\.albumId\)\)/);
  assert.match(view, /function switchToSectionIndex\(toIdx, animate, then\)/);
  assert.match(view, /onSettled\(\);\n      if\(then\) then\(\);/);
});

test('PK2: Reduce Motion crossfades the flat list to the record and focuses it', () => {
  const view = read('src/crate/view.js');
  const f = view.indexOf('function renderCrateFlat(');
  const flat = view.slice(f, view.indexOf('function renderFlatList(', f));
  assert.match(flat, /opacity 150ms ease/);
  assert.match(flat, /scrollIntoView\(\{block:'center'\}\)/);
  assert.match(flat, /focus\(\{preventScroll:true\}\)/);
  assert.match(view, /row\.dataset\.crateIdx = String\(section\.start \+ j\)/);
});

test('PK2: an empty crate clears the handle, so the row hides', () => {
  const view = read('src/crate/view.js');
  // CL3 puts the Lately freshness check ahead of the model read
  assert.match(view, /export function renderCrate\(host\)\{\n(?:  \/\/[^\n]*\n  if\(crateLatelyStale[^\n]*\n)?  const model = ensureCrateModel\(\);\n  crateHandle = null;/);
});

test('TH5: Bins… is a plain row, never checked, and opens the Bins sheet', () => {
  openCrateSortMenu(fakeEl());
  const bins = lastItems[lastItems.length - 1];
  assert.ok(bins.classList.contains('crate-sort-bins'));
  assert.equal(bins.getAttribute('aria-checked'), null);
  bins.onClick();
  assert.equal(calls.closeLayer, 1);
  // opened in the same moment, the sheet was shut again by the menu's own
  // step back in history
  assert.equal(calls.bins, 0, 'waits for the menu to have closed');
  afterClose();
  assert.equal(calls.bins, 1);
});

test('TH5: Library tools opens the Bins sheet the same way, after its own sheet has closed', () => {
  assert.match(read('src/wiring/library-view.js'), /\$\('#crateBinsRow'\)\.addEventListener\('click', \(\)=> closeLayerThen\('lib-tools-sheet', openBinsSheet\)\);/);
});
