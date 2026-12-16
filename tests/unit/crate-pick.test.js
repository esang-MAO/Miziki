// PK1 (docs/45_PICK_A_RECORD.md): which record "Pull one for me" chooses.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const {
  pickCandidates, pickWeight, pickRecord, rememberPick, pickTarget,
  PICK_STALE_MS, PICK_RECENT_MAX,
} = await import('../../src/crate/pick.js');
const { S } = await import('../../src/state.js');

const NOW = Date.UTC(2026, 11, 16, 18, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

function rec(albumId){ return {type:'rec', kind:'album', albumId, idx:[0]}; }
function model(ids, extra){
  const items = ids.map(rec).concat(extra || []);
  return {items, sections:[{start:0, end:items.length}]};
}
function seq(values){ let i = 0; return () => values[i++ % values.length]; }

beforeEach(() => {
  S.albumLastPlayed = {};
  S.albumPhaseCounts = {};
  S.crate.recentPicks = [];
});

test('a record played 10 days ago is not picked while 3+ older ones exist', () => {
  S.albumLastPlayed = {a: NOW - 10 * DAY, b: NOW - 40 * DAY, c: NOW - 90 * DAY};
  const ids = pickCandidates(model(['a', 'b', 'c', 'd']), {nowMs: NOW});
  assert.deepEqual(ids.sort(), ['b', 'c', 'd']);
});

test('a never-played record counts as quiet for 30+ days', () => {
  S.albumLastPlayed = {a: NOW - DAY};
  const ids = pickCandidates(model(['a', 'n1', 'n2', 'n3']), {nowMs: NOW});
  assert.ok(ids.includes('n1') && !ids.includes('a'));
});

test('exactly 30 days quiet counts', () => {
  S.albumLastPlayed = {a: NOW - PICK_STALE_MS, b: NOW - PICK_STALE_MS, c: NOW - PICK_STALE_MS};
  assert.equal(pickCandidates(model(['a', 'b', 'c']), {nowMs: NOW}).length, 3);
});

test('the playing record and the recent picks never come up', () => {
  const m = model(['p', 'r1', 'r2', 'x', 'y', 'z']);
  const ids = pickCandidates(m, {nowMs: NOW, playingAlbumId: 'p', recent: ['r1', 'r2']});
  assert.deepEqual(ids.sort(), ['x', 'y', 'z']);
  for(let i = 0; i < 50; i++){
    const got = pickRecord(m, {nowMs: NOW, playingAlbumId: 'p', recent: ['r1', 'r2'], rng: Math.random});
    assert.ok(!['p', 'r1', 'r2'].includes(got));
  }
});

test('under 3 quiet records widens the pool to every open record', () => {
  S.albumLastPlayed = {a: NOW - DAY, b: NOW - 2 * DAY, c: NOW - 40 * DAY};
  const ids = pickCandidates(model(['a', 'b', 'c', 'p']), {nowMs: NOW, playingAlbumId: 'p'});
  assert.deepEqual(ids.sort(), ['a', 'b', 'c']);
});

test('under 2 album records gives nothing to pull', () => {
  assert.equal(pickRecord(model(['solo']), {nowMs: NOW, rng: () => 0}), null);
  assert.equal(pickRecord(model([]), {nowMs: NOW, rng: () => 0}), null);
});

test('loose tracks, dividers and duplicate copies are never extra candidates', () => {
  const extra = [
    {type:'rec', kind:'loose', albumId:'loose:x', idx:[1]},
    {type:'div', kind:'letter', label:'A'},
    rec('a'),
  ];
  const ids = pickCandidates(model(['a', 'b', 'c'], extra), {nowMs: NOW});
  assert.deepEqual(ids.sort(), ['a', 'b', 'c']);
});

test('pickWeight leans by the share of plays in the phase', () => {
  S.albumPhaseCounts = {night: {night: 9, midday: 1}, day: {midday: 10}};
  assert.equal(pickWeight('never', 'night'), 1);
  assert.equal(pickWeight('night', 'night'), 1 + 3 * 0.9);
  assert.equal(pickWeight('day', 'night'), 1);
  assert.equal(pickWeight('day', 'midday'), 4);
});

test('a record mostly played at night comes up more at night than at midday', () => {
  S.albumPhaseCounts = {owl: {night: 20}, lark: {midday: 20}, plain: {}};
  const m = model(['owl', 'lark', 'plain']);
  const draws = Array.from({length: 300}, (_, i) => (i + 0.5) / 300);
  const count = phase => {
    const rng = seq(draws);
    let n = 0;
    for(let i = 0; i < draws.length; i++) if(pickRecord(m, {nowMs: NOW, phase, rng}) === 'owl') n++;
    return n;
  };
  assert.ok(count('night') > count('midday') * 2);
});

test('rememberPick keeps the last few, newest last, without repeats', () => {
  for(let i = 0; i < PICK_RECENT_MAX + 2; i++) rememberPick('a' + i);
  assert.equal(S.crate.recentPicks.length, PICK_RECENT_MAX);
  assert.equal(S.crate.recentPicks.at(-1), 'a' + (PICK_RECENT_MAX + 1));
  rememberPick('a3');
  assert.equal(S.crate.recentPicks.filter(id => id === 'a3').length, 1);
  assert.equal(S.crate.recentPicks.at(-1), 'a3');
});

test('pickTarget prefers the copy in the section showing', () => {
  const items = [rec('x'), rec('a'), rec('y'), rec('a'), rec('z')];
  const m = {items, sections:[{start:0, end:2}, {start:2, end:5}]};
  assert.deepEqual(pickTarget(m, 'a', 1), {idx:3, sectionIdx:1});
  assert.deepEqual(pickTarget(m, 'a', 0), {idx:1, sectionIdx:0});
});

test('pickTarget falls back to the first section that holds the record', () => {
  const items = [rec('x'), rec('y'), rec('a'), rec('z')];
  const m = {items, sections:[{start:0, end:2}, {start:2, end:4}]};
  assert.deepEqual(pickTarget(m, 'a', 0), {idx:2, sectionIdx:1});
  assert.equal(pickTarget(m, 'missing', 0), null);
});

// PK2: the flip-through's timing.
const { riffleDurationMs, rifflePosAt, riffleSpeed, RIFFLE_MIN_MS, RIFFLE_MAX_MS } = await import('../../src/crate/pick.js');

test('riffleDurationMs stays within 0.6 to 1.6 seconds and grows with distance', () => {
  assert.equal(riffleDurationMs(0), RIFFLE_MIN_MS);
  assert.equal(RIFFLE_MIN_MS, 600);
  assert.equal(RIFFLE_MAX_MS, 1600);
  assert.ok(riffleDurationMs(10) > riffleDurationMs(2));
  assert.equal(riffleDurationMs(-10), riffleDurationMs(10));
  assert.equal(riffleDurationMs(500), RIFFLE_MAX_MS);
});

test('rifflePosAt eases out from start to the target', () => {
  assert.equal(rifflePosAt(4, 20, 0), 4);
  assert.equal(rifflePosAt(4, 20, 1), 20);
  assert.equal(rifflePosAt(4, 20, 2), 20);
  const half = rifflePosAt(0, 10, 0.5);
  assert.ok(half > 5 && half < 10, 'more than half way at half time');
  assert.ok(rifflePosAt(20, 4, 0.5) < 12, 'works backwards too');
});

test('riffleSpeed is fastest at the start and zero on landing', () => {
  const d = riffleDurationMs(16);
  assert.ok(riffleSpeed(0, 16, 0, d) > riffleSpeed(0, 16, 0.5, d));
  assert.equal(riffleSpeed(0, 16, 1, d), 0);
});
