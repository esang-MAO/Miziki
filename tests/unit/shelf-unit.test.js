import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shelfUnitCubes, shelfUnitRows, dedupeCrateItems, shelfBays, shelfBayLabel, shelfBayAspect, SHELF_UNIT_CUBES, CUBE_CAPACITY } from '../../src/profile/shelf-unit.js';

function item(id){ return {id, name: id, artist: 'A'}; }

// Shelf spines (docs/37_COLOUR.md, Ken 2026-12-18: "Nine to a cube"): was
// 7 (CO5), and 10 before that.
test('shelfUnitCubes: packs plain spines nine to a cube', () => {
  const items = Array.from({length: 23}, (_, i) => item('t' + i));
  const cubes = shelfUnitCubes(items, []);
  assert.deepEqual(cubes.map(c => c.length), [9, 9, 5]);
  assert.equal(CUBE_CAPACITY, 9);
});

// The fixed spine width in 18-storefront.css divides the cube by
// --cube-spines, so it has to match the JS capacity.
test('18-storefront.css: --cube-spines matches CUBE_CAPACITY', () => {
  const css = readFileSync(new URL('../../src/styles/18-storefront.css', import.meta.url), 'utf8');
  const m = css.match(/\.shelf-cell\{[^}]*--cube-spines:(\d+)[;}]/);
  assert.ok(m, '--cube-spines is set on .shelf-cell');
  assert.equal(Number(m[1]), CUBE_CAPACITY);
  assert.match(css, /\.shelf-cell \.sp\{[^}]*flex:0 0 calc\(\(100% - \(var\(--cube-spines\) - 1\) \* 1px\) \/ var\(--cube-spines\)\)/);
});

// Wall & Labels follow-up (Ken, 2026-11-08): "each record being put in its
// own square" -- a face-out item gets a whole cube to itself, never
// shared with spines, so it fills the cell instead of sitting squeezed
// alongside other covers.
test('shelfUnitCubes: a face-out item gets a whole cube to itself, breaking the spine run around it', () => {
  const items = [item('a'), item('face'), item('b'), item('c')];
  const cubes = shelfUnitCubes(items, ['face']);
  assert.deepEqual(cubes.map(c => c.map(e => e.item.id)), [['face'], ['a', 'b', 'c']]);
  assert.equal(cubes[0][0].isFace, true);
});

test('shelfUnitCubes: two face-out items each get their own cube, never share one', () => {
  const items = [item('face1'), item('face2'), item('a')];
  const cubes = shelfUnitCubes(items, ['face1', 'face2']);
  assert.deepEqual(cubes.map(c => c.map(e => e.item.id)), [['face1'], ['face2'], ['a']]);
});

test('shelfUnitCubes: an empty crate returns no cubes', () => {
  assert.deepEqual(shelfUnitCubes([], []), []);
});

// Wall & Labels follow-up (Ken, 2026-11-08): renderShelfUnit() only keeps
// the first SHELF_UNIT_CUBES cubes -- a pinned face-out item sitting deep
// in a large crate's natural order must not get truncated away, so it's
// floated to the front instead of staying wherever the crate order put it.
test('shelfUnitCubes: a face-out item floats to the front, even deep in a large crate', () => {
  const items = [...Array.from({length: 70}, (_, i) => item('t' + i)), item('pinned')];
  const cubes = shelfUnitCubes(items, ['pinned']);
  assert.equal(cubes[0].some(e => e.item.id === 'pinned'), true);
});

test('shelfUnitCubes: several face-out items float to the front cubes in rank order, plain spines keep their relative order after', () => {
  const items = [item('a'), item('rank4'), item('b'), item('rank5'), item('c')];
  const cubes = shelfUnitCubes(items, ['rank4', 'rank5']);
  assert.deepEqual(cubes.map(c => c.map(e => e.item.id)), [['rank4'], ['rank5'], ['a', 'b', 'c']]);
});

// UN15 point 3 ("rows that grow"): rows = clamp(ceil(cubesNeeded/2), 1, 3).
test('shelfUnitRows: one or two cubes need one row', () => {
  assert.equal(shelfUnitRows(0), 1);
  assert.equal(shelfUnitRows(1), 1);
  assert.equal(shelfUnitRows(2), 1);
});

test('shelfUnitRows: three or four cubes need two rows', () => {
  assert.equal(shelfUnitRows(3), 2);
  assert.equal(shelfUnitRows(4), 2);
});

test('shelfUnitRows: five or six cubes need three rows, and it never grows past three', () => {
  assert.equal(shelfUnitRows(5), 3);
  assert.equal(shelfUnitRows(6), 3);
  assert.equal(shelfUnitRows(7), 3);
});

// UN15 point 1 (bug): crateFlatAlbumOrder() walks the crate's sections in a
// row, so an album in more than one section arrived once per section.
test('dedupeCrateItems: an album in three sections yields one item', () => {
  const crateItems = [
    {albumId: 'alpha', idx: [0], album: 'Alpha', artist: 'A'},
    {albumId: 'alpha', idx: [0], album: 'Alpha', artist: 'A'},
    {albumId: 'alpha', idx: [0], album: 'Alpha', artist: 'A'},
  ];
  const out = dedupeCrateItems(crateItems);
  assert.equal(out.length, 1);
  assert.equal(out[0].albumId, 'alpha');
});

test('dedupeCrateItems: keeps the first appearance, drops later repeats', () => {
  const crateItems = [
    {albumId: 'alpha', idx: [0], album: 'Alpha', artist: 'A'},
    {albumId: 'beta', idx: [1], album: 'Beta', artist: 'B'},
    {albumId: 'alpha', idx: [2], album: 'Alpha', artist: 'A'},
  ];
  const out = dedupeCrateItems(crateItems);
  assert.deepEqual(out.map(it => it.albumId), ['alpha', 'beta']);
  assert.deepEqual(out[0].idx, [0]);
});

test('dedupeCrateItems: distinct albums each keep their own item', () => {
  const crateItems = [
    {albumId: 'alpha', idx: [0], album: 'Alpha', artist: 'A'},
    {albumId: 'beta', idx: [0], album: 'Beta', artist: 'B'},
  ];
  assert.deepEqual(dedupeCrateItems(crateItems).map(it => it.albumId), ['alpha', 'beta']);
});

// The whole library on the shelves: bays of SHELF_UNIT_CUBES cubes each.
function keyed(id, bayKey){ return {id, name: id, artist: 'A', bayKey}; }

test('shelfBays: splits every cube into bays of six, the last one short', () => {
  // 130 records at nine a cube are 15 cubes: two full bays and three over.
  const items = Array.from({length: 130}, (_, i) => item('t' + i));
  const bays = shelfBays(shelfUnitCubes(items, []));
  assert.deepEqual(bays.map(b => b.length), [SHELF_UNIT_CUBES, SHELF_UNIT_CUBES, 3]);
});

test('shelfBays: a small crate is one bay, an empty one none', () => {
  assert.equal(shelfBays(shelfUnitCubes([item('a')], [])).length, 1);
  assert.deepEqual(shelfBays([]), []);
});

test('shelfBayLabel: the first and last letter on the bay\'s spines', () => {
  const bay = shelfUnitCubes([keyed('a', 'A'), keyed('b', 'B'), keyed('c', 'D')], []);
  assert.equal(shelfBayLabel(bay), 'A – D');
});

test('shelfBayLabel: one letter when the whole bay shares it', () => {
  assert.equal(shelfBayLabel(shelfUnitCubes([keyed('a', 'M'), keyed('b', 'M')], [])), 'M');
});

test('shelfBayLabel: a face-out cover floated to the front does not count', () => {
  const bay = shelfUnitCubes([keyed('a', 'C'), keyed('pin', 'X'), keyed('b', 'F')], ['pin']);
  assert.equal(shelfBayLabel(bay), 'C – F');
});

test('shelfBayLabel: works for decades and genres the same way', () => {
  assert.equal(shelfBayLabel(shelfUnitCubes([keyed('a', '1970s'), keyed('b', '1990s')], [])), '1970s – 1990s');
  assert.equal(shelfBayLabel(shelfUnitCubes([keyed('a', 'Jazz')], [])), 'Jazz');
});

test('shelfBayAspect: a full bay is the full 3-row unit, a short one shorter', () => {
  assert.equal(shelfBayAspect(6), '342 / 640');
  const one = Number(shelfBayAspect(1).split(' / ')[1]);
  assert.ok(one < 640);
});
