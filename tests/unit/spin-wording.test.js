import { test } from 'node:test';
import assert from 'node:assert/strict';

// src/sundown/spin-wording.js has no imports at all (pure) -- no mocking
// needed to load it directly, same as sundown/rhythm.js or crate/geometry.js.
const { SPIN_PHASE_WORDING, spinPhaseWording } = await import('../../src/sundown/spin-wording.js');

const PHASES = ['night', 'dawn', 'morning', 'midday', 'afternoon', 'golden', 'twilight'];

test('SPIN_PHASE_WORDING: every one of the seven day-arc phases has the doc\'s own exact wording', () => {
  assert.deepEqual(SPIN_PHASE_WORDING, {
    night: 'late at night',
    dawn: 'at dawn',
    morning: 'this morning',
    midday: 'at midday',
    afternoon: 'this afternoon',
    golden: 'at golden hour',
    twilight: 'at dusk',
  });
  assert.deepEqual(Object.keys(SPIN_PHASE_WORDING).sort(), [...PHASES].sort());
});

test('spinPhaseWording: resolves each phase to its wording', () => {
  for(const phase of PHASES){
    assert.equal(spinPhaseWording(phase), SPIN_PHASE_WORDING[phase]);
  }
});

test('spinPhaseWording: an unknown, missing, or null phase resolves to null, never "undefined"', () => {
  assert.equal(spinPhaseWording('not-a-real-phase'), null);
  assert.equal(spinPhaseWording(null), null);
  assert.equal(spinPhaseWording(undefined), null);
  assert.equal(spinPhaseWording(''), null);
});
