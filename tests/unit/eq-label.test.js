import { test } from 'node:test';
import assert from 'node:assert/strict';

// EQ fix (Ken, 2026-12-16): player/eq-label.js is a DOM-free leaf, loaded
// for real with no mocks.
const { wakeEq, eqHeadCaption, currentStateLabel } = await import('../../src/player/eq-label.js');
const { defaultEqState, EQ_PRESETS } = await import('../../src/audio/eq.js');

test('wakeEq: an edit while the EQ is off turns it on, and says so once', () => {
  const eq = defaultEqState();
  assert.equal(eq.enabled, false, 'the EQ starts off');
  assert.equal(wakeEq(eq), true, 'this call switched it on');
  assert.equal(eq.enabled, true);
  assert.equal(wakeEq(eq), false, 'a second edit while on reports nothing new');
  assert.equal(eq.enabled, true);
});

test('wakeEq: tolerates a missing state', () => {
  assert.equal(wakeEq(null), false);
  assert.equal(wakeEq(undefined), false);
});

test('wakeEq: picking a preset while off reads as that preset, on', () => {
  const eq = defaultEqState();
  eq.graphicBands = EQ_PRESETS.warm.graphicBands.slice();
  assert.equal(currentStateLabel(eq), 'OFF');
  wakeEq(eq);
  assert.equal(currentStateLabel(eq), 'Warm · ON');
});

test('eqHeadCaption: says how to turn the EQ on while off, and what it covers while on', () => {
  const eq = defaultEqState();
  assert.match(eqHeadCaption(eq), /turn it on/);
  wakeEq(eq);
  assert.equal(eqHeadCaption(eq), 'Pure and Vinyl');
  assert.match(eqHeadCaption(null), /turn it on/);
});
