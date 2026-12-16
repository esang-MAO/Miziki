// GX3 (docs/47_GATEFOLD_EXITS.md decisions 13 to 16): next and previous
// record without closing. The rules live in src/gatefold/exits.js, which
// is pure, so they're tested directly; the step itself lives in
// gatefold/view.js, whose wide real-import web (see gatefold.test.js's
// own mock list) keeps openGatefold() out of reach of a unit test, so its
// shape is checked against the real source, the same approach
// gatefold-exits.test.js and dialog-names.test.js use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  makeOrigin, snapshotOriginList, recordNeighbours, canStepRecord, stepButtonState, swipeStep,
  GF_STEP_SWIPE_DISTANCE,
} = await import('../../src/gatefold/exits.js');

const src = rel => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');
const rec = (albumId, extra) => ({ albumId, album: 'Album ' + albumId, ...extra });

test('the list is read once at open, as a copy, and a bad list reads as empty', () => {
  const live = [rec('a'), rec('b')];
  const snap = snapshotOriginList(makeOrigin('albums', 'Albums', () => live));
  live.reverse(); live.push(rec('c'));
  assert.deepEqual(snap.map(it => it.albumId), ['a', 'b']);
  assert.deepEqual(snapshotOriginList(null), []);
  assert.deepEqual(snapshotOriginList(makeOrigin('crate', 'Crate')), []);
  assert.deepEqual(snapshotOriginList({ list(){ throw new Error('gone'); } }), []);
  assert.deepEqual(snapshotOriginList({ list(){ return 'nope'; } }), []);
});

test('neighbours skip what opens elsewhere and stop at the ends', () => {
  const list = [rec('a'), rec('sealed', { sealed: true }), rec('b'), rec('single', { single: true }),
    rec('loose', { kind: 'loose' }), rec('c')];
  const opens = it => !it.sealed && !it.single && it.kind !== 'loose';
  const at = id => recordNeighbours(list, id, opens);
  assert.equal(at('b').prev.albumId, 'a');
  assert.equal(at('b').next.albumId, 'c');
  assert.equal(at('a').prev, null, 'no wrap at the start');
  assert.equal(at('a').next.albumId, 'b');
  assert.equal(at('c').next, null, 'no wrap at the end');
  assert.equal(at('c').prev.albumId, 'b');
  assert.deepEqual(at('missing'), { prev: null, next: null });
  assert.deepEqual(recordNeighbours(null, 'a', opens), { prev: null, next: null });
});

test('stepping is off in short mode, track order and select mode', () => {
  const gf = { mode: 'normal', reordering: false, selecting: false };
  assert.equal(canStepRecord(gf), true);
  assert.equal(canStepRecord({ ...gf, mode: 'wide' }), true);
  assert.equal(canStepRecord({ ...gf, mode: 'short' }), false);
  assert.equal(canStepRecord({ ...gf, reordering: true }), false);
  assert.equal(canStepRecord({ ...gf, selecting: true }), false);
  assert.equal(canStepRecord(null), false);
});

test('the buttons name their neighbour, hide at an end and go in short or select mode', () => {
  const gf = { mode: 'normal', reordering: false, selecting: false };
  assert.deepEqual(stepButtonState(gf, 'next', rec('b')),
    { shown: true, present: true, title: 'Album b', name: 'Next album, Album b' });
  assert.deepEqual(stepButtonState(gf, 'prev', rec('a')),
    { shown: true, present: true, title: 'Album a', name: 'Previous album, Album a' });
  const end = stepButtonState(gf, 'next', null);
  assert.equal(end.shown, true);
  assert.equal(end.present, false);
  assert.equal(stepButtonState({ ...gf, mode: 'short' }, 'next', rec('b')).shown, false);
  assert.equal(stepButtonState({ ...gf, selecting: true }, 'prev', rec('a')).shown, false);
});

test('a sideways swipe past 60px steps: left is next, right is previous', () => {
  assert.equal(GF_STEP_SWIPE_DISTANCE, 60);
  assert.equal(swipeStep(-61), 'next');
  assert.equal(swipeStep(75), 'prev');
  assert.equal(swipeStep(-40), null);
  assert.equal(swipeStep(59), null);
});

test('what opens in the gatefold: not loose, sealed or a single', () => {
  const view = src('src/gatefold/view.js');
  const fn = view.slice(view.indexOf('function opensInGatefold'), view.indexOf('export function gatefoldNeighbours'));
  assert.match(fn, /it\.kind !== 'loose'/);
  assert.match(fn, /!isAlbumSealed\(it\.albumId\)/);
  assert.match(fn, /gatefoldTrackIndices\(it\)\.length > 1/);
});

test('a step swaps the record in place: no layer, no history, no playback, and the Pulled tag clears', () => {
  const view = src('src/gatefold/view.js');
  const fn = view.slice(view.indexOf('export async function gatefoldStepTo'), view.indexOf('let gfSeqCounter = 0;'));
  assert.ok(fn.length > 0);
  assert.doesNotMatch(fn, /openLayer|closeLayer|history\.|pushState/);
  assert.doesNotMatch(fn, /setQueue|playNext|addToQueue|\bplay\(/);
  assert.match(fn, /if\(!isPulledAlbum\(item\.albumId\)\) clearPulledAlbum\(\);/);
  assert.match(fn, /panel: 'right', turnedOver: false/);
  assert.ok(fn.includes("setProperty('--gf-cx', g.geom.panDistance + 'px')"), 'back on the tracklist side');
  assert.ok(fn.includes("cover.style.transform = 'rotateY(-180deg)'"), 'front cover showing, swung open');
  assert.match(fn, /gatefoldBuildRecord\(item, trackIdx, format\)/);
  assert.match(fn, /if\(!REDUCED\)/, 'Reduce Motion changes the record at once');
  assert.doesNotMatch(fn, /origin/, 'the origin and its list stay, so back still goes where it came from');
});

test('the button titles are set as text, and mode changes refresh them', () => {
  const view = src('src/gatefold/view.js');
  const fn = view.slice(view.indexOf('export function updateGatefoldStepButtons'), view.indexOf('const GF_STEP_SLIDE_MS'));
  assert.match(fn, /title\.textContent = st\.title/);
  assert.match(fn, /btn\.setAttribute\('aria-label', st\.name\)/);
  assert.match(fn, /btn\.hidden = !st\.shown/);
  assert.doesNotMatch(fn, /innerHTML/);
  const refresh = view.slice(view.indexOf('function refreshGatefoldTracklist'), view.indexOf('function gatefoldInfoAndSleeveHTML'));
  assert.match(refresh, /updateGatefoldStepButtons\(\)/);
  const html = src('miziki.html');
  assert.match(html, /id="gfPrevRecord"/);
  assert.match(html, /id="gfNextRecord"/);
  const wiring = src('src/wiring/gatefold.js');
  assert.match(wiring, /#gfPrevRecord'\)\.addEventListener\('click', \(\) => gatefoldStepRecord\('prev'\)\)/);
  assert.match(wiring, /#gfNextRecord'\)\.addEventListener\('click', \(\) => gatefoldStepRecord\('next'\)\)/);
});
