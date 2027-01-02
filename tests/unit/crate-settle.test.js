// MO1 (docs/85_MOTION.md): a flick is one move into a record chosen at
// release. It never passes it, never turns back and always stops on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flickTarget, settleMove, withEndGive } from '../../src/crate/settle.js';

const section = { start: 10, end: 50 };
const noDividers = () => false;

test('flickTarget: a harder flick goes further, either way, and stays in the section', () => {
  assert.ok(flickTarget(20, 0.02, section, noDividers) > flickTarget(20, 0.008, section, noDividers));
  assert.ok(flickTarget(30, -0.02, section, noDividers) < flickTarget(30, -0.008, section, noDividers));
  assert.equal(flickTarget(45, 0.5, section, noDividers), 49);
  assert.equal(flickTarget(12, -0.5, section, noDividers), 10);
});

test('flickTarget: a small flick still goes the way the finger went', () => {
  assert.equal(flickTarget(20.3, 0.0004, section, noDividers), 21);
  assert.equal(flickTarget(20.7, -0.0004, section, noDividers), 20);
});

test('flickTarget: lands on a record, not the divider in front of it', () => {
  const divider = i => i === 24;
  assert.equal(flickTarget(20, 4 / 380, section, divider), 25);
  assert.equal(flickTarget(28, -4 / 380, section, divider), 23);
});

test('flickTarget: with nothing but a divider left that way, it rests on the divider', () => {
  assert.equal(flickTarget(11, -0.01, section, i => i === 10), 10);
});

test('settleMove: runs one way only, ends exactly on the record, and ends', () => {
  for(const from of [10, 20.4, 33.9]) for(const v of [-0.05, -0.006, -0.0005, 0.0005, 0.006, 0.05]){
    const target = flickTarget(from, v, section, noDividers), at = settleMove(from, target, v);
    const dir = Math.sign(target - from);
    let was = from, last = null;
    for(let t = 0; t <= 2600; t += 16){
      last = at(t);
      assert.ok((last.pos - was) * dir >= -1e-9, `turned back from ${from} at ${v}`);
      assert.ok((target - last.pos) * dir >= -1e-9, `passed ${target} from ${from} at ${v}`);
      was = last.pos;
      if(last.done) break;
    }
    assert.equal(last.done, true);
    assert.equal(last.pos, target);
  }
});

test('settleMove: starts at the speed the finger let go at', () => {
  const at = settleMove(20, flickTarget(20, 0.02, section, noDividers), 0.02);
  assert.ok(Math.abs((at(1).pos - 20) - 0.02) < 0.002);
});

test('withEndGive: exact inside the section, a little and ever less past its ends', () => {
  assert.equal(withEndGive(33.25, section), 33.25);
  const one = 10 - withEndGive(9, section), five = 10 - withEndGive(5, section);
  assert.ok(one > 0 && five > one && five < 0.5);
  assert.ok(withEndGive(60, section) > 49 && withEndGive(60, section) < 49.5);
});
