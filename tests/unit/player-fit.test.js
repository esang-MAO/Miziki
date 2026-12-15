// FT2 (docs/41_FIT.md): the full player fits on one screen by shrinking the
// platter by exactly the overflow, never below a floor, and the old
// max-height:700px switches are gone in favour of height-scaled spacing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fittedPlatterSize, PLATTER_MIN_PX } from '../../src/shell/player-fit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STYLES_DIR = path.join(__dirname, '..', '..', 'src', 'styles');

test('FT2: no override when the player already fits', () => {
  assert.equal(fittedPlatterSize(342, 0), null);
  assert.equal(fittedPlatterSize(342, -40), null);
});

test('FT2: the platter shrinks by exactly the overflow', () => {
  assert.equal(fittedPlatterSize(342, 58), 284);
  assert.equal(fittedPlatterSize(342, 10.4), 331);
});

test('FT2: the platter never shrinks below the floor', () => {
  assert.equal(fittedPlatterSize(342, 400), PLATTER_MIN_PX);
  // a platter already under the floor (very narrow screen) isn't grown
  assert.equal(fittedPlatterSize(150, 30), 150);
});

test('FT2: no unmeasured platter (closed, detached) gets an override', () => {
  assert.equal(fittedPlatterSize(0, 50), null);
  assert.equal(fittedPlatterSize(NaN, 50), null);
});

test('FT2: no stylesheet switches the player layout at max-height:700px', () => {
  for(const f of readdirSync(STYLES_DIR).filter(n => n.endsWith('.css'))){
    const text = readFileSync(path.join(STYLES_DIR, f), 'utf8');
    assert.ok(!/max-height:\s*700px/.test(text), `${f} still has a max-height:700px rule`);
  }
});
