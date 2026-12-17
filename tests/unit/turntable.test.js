import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TURNTABLE_LINEUP, TURNTABLE_IDS, turntableInfo, turntableModelLabel, turntablesHad, displayTurntable } from '../../src/profile/turntable.js';

test('TURNTABLE_LINEUP lists all eleven models, Standard first', () => {
  assert.equal(TURNTABLE_IDS.length, 11);
  assert.equal(TURNTABLE_IDS[0], 'standard');
  assert.deepEqual(TURNTABLE_IDS, TURNTABLE_LINEUP.map(m => m.id));
});

test('turntableInfo falls back to standard for an unknown id', () => {
  assert.equal(turntableInfo('jukebox').id, 'standard');
});

test('turntableModelLabel reads the label off the lineup', () => {
  assert.equal(turntableModelLabel('console'), 'Console');
  assert.equal(turntableModelLabel('jukebox'), 'Standard');
});

test('turntablesHad: Standard is always had, nothing else without a found entry or Deluxe', () => {
  const had = turntablesHad({ standard: { foundAt: 1, phase: 'night' } }, false);
  assert.ok(had.has('standard'));
  assert.equal(had.size, 1);
});

// ST4 point 3: Console/Linear count as had purely from Deluxe, with no
// found-list entry required.
test('turntablesHad: Deluxe adds Console and Linear without a found entry', () => {
  const had = turntablesHad({ standard: { foundAt: 1, phase: 'night' } }, true);
  assert.ok(had.has('console'));
  assert.ok(had.has('linear'));
  assert.ok(!had.has('deck'));
});

test('turntablesHad: a separately-earned model counts as had regardless of Deluxe', () => {
  const had = turntablesHad({ standard: { foundAt: 1, phase: 'night' }, deck: { foundAt: 2, phase: 'dawn' } }, false);
  assert.ok(had.has('deck'));
});

test('displayTurntable: a model you have displays as saved', () => {
  const found = { standard: { foundAt: 1, phase: 'night' }, deck: { foundAt: 2, phase: 'dawn' } };
  assert.equal(displayTurntable('deck', found, false), 'deck');
});

// Same fallback rule as displayShelfFinish (ST3): a stale/unavailable
// saved value falls back to the one model you always have, without
// changing the saved value itself.
test('displayTurntable: a model you no longer have falls back to standard', () => {
  const found = { standard: { foundAt: 1, phase: 'night' } };
  assert.equal(displayTurntable('console', found, false), 'standard');
});

test('displayTurntable: Console/Linear display while Deluxe is on, even unfound', () => {
  const found = { standard: { foundAt: 1, phase: 'night' } };
  assert.equal(displayTurntable('console', found, true), 'console');
});

// The live tonearm: armPose() places the headshell for each state.
import { armPose, ARM_MODELS } from '../../src/profile/turntable.js';

test('armPose: Upright and Lathe have no arm to move', () => {
  assert.equal(armPose('upright', 'down', 0), null);
  assert.equal(armPose('lathe', 'down', 0), null);
  assert.ok(!ARM_MODELS.includes('upright'));
});

test('armPose: the arm moves inward across the side as it plays', () => {
  ARM_MODELS.filter(m => m !== 'linear').forEach(m => {
    const start = armPose(m, 'down', 0), end = armPose(m, 'down', 1);
    // a longer reach from the pivot means further toward the label
    assert.ok(end.sx > start.sx, m);
    assert.ok(start.sx > 0, m);
    assert.equal(start.dy, 0, m);
  });
  const a = armPose('linear', 'down', 0), b = armPose('linear', 'down', 1);
  assert.ok(b.dx < a.dx);
});

test('armPose: paused lifts the arm where it stopped', () => {
  ARM_MODELS.forEach(m => {
    const down = armPose(m, 'down', 0.4), up = armPose(m, 'lifted', 0.4);
    assert.equal(up.sx, down.sx, m);
    assert.equal(up.dx, down.dx, m);
    assert.ok(up.dy < 0, m);
  });
});

test('armPose: at rest the arm is off the record', () => {
  ARM_MODELS.filter(m => m !== 'linear').forEach(m => {
    const rest = armPose(m, 'rest', 0), outer = armPose(m, 'down', 0);
    assert.ok(rest.sx < outer.sx, m);
  });
  assert.ok(armPose('linear', 'rest', 0).dx > armPose('linear', 'down', 0).dx);
});

test('armPose: progress outside 0..1 is held to the ends', () => {
  assert.deepEqual(armPose('standard', 'down', -2), armPose('standard', 'down', 0));
  assert.deepEqual(armPose('standard', 'down', 7), armPose('standard', 'down', 1));
});
