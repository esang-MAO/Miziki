// The render loop rests when nothing moves (src/player/frame-wake.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameMoving, onFrameWake, wakeFrame } from '../../src/player/frame-wake.js';

const still = { playing: false, runout: null, spinUp: null, spinDown: null };

test('frameMoving: still while paused, moving while anything turns', () => {
  const now = performance.now();
  assert.equal(frameMoving(still, now), false);
  assert.equal(frameMoving({ ...still, runout: { turning: false } }, now), false);
  for(const on of [{ playing: true }, { runout: { turning: true } }, { spinUp: {} }, { spinDown: {} }]){
    assert.equal(frameMoving({ ...still, ...on }, now), true, JSON.stringify(on));
  }
});

test('wakeFrame: runs the resting loop once and keeps it awake for a moment', () => {
  let woke = 0;
  onFrameWake(() => { woke++; });
  wakeFrame(); wakeFrame();
  assert.equal(woke, 1);
  assert.equal(frameMoving(still, performance.now()), true);
  assert.equal(frameMoving(still, performance.now() + 1500), false);
});
