// FT2 (docs/41_FIT.md): the full player fits on one screen by shrinking the
// platter by exactly the overflow, never below a floor, and the old
// max-height:700px switches are gone in favour of height-scaled spacing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fittedPlatterSize, PLATTER_MIN_PX, titleIsLong, wirePlayerFit } from '../../src/shell/player-fit.js';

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

test('a title steps down only once it takes more than two lines', () => {
  assert.equal(titleIsLong([100]), false);
  assert.equal(titleIsLong([100, 100.3, 155]), false);   // two lines, one in two pieces
  assert.equal(titleIsLong([100, 155, 210]), true);
  assert.equal(titleIsLong([]), false);                  // hidden (Lyrics mode)
});

// The player used to watch .player-layout, which is display:contents on
// phones: no box, so the observer never fired and a longer title pushed the
// controls off the screen until the window next resized.
test('the player watches elements that have a box on phones', () => {
  const observed = [], globals = ['document', 'window', 'ResizeObserver'];
  const before = globals.map(k => globalThis[k]);
  const el = id => ({ id, style: { removeProperty(){}, setProperty(){} }, scrollHeight: 0, clientHeight: 0,
    classList: { add(){}, remove(){}, toggle(){} }, getBoundingClientRect: () => ({ width: 0, height: 0 }) });
  globalThis.document = { getElementById: el, querySelector: el,
    createRange: () => ({ selectNodeContents(){}, getClientRects: () => [] }) };
  globalThis.window = { addEventListener(){}, matchMedia: () => ({ matches: false }) };
  globalThis.ResizeObserver = class { observe(t){ observed.push(t.id); } };
  try{ wirePlayerFit(); } finally { globals.forEach((k, i) => { globalThis[k] = before[i]; }); }

  assert.ok(observed.includes('trackName'));
  const css = readdirSync(STYLES_DIR).filter(n => n.endsWith('.css'))
    .map(f => readFileSync(path.join(STYLES_DIR, f), 'utf8')).join('\n');
  for(const id of observed) assert.ok(!new RegExp(`${id}\\s*\\{[^}]*display:\\s*contents`).test(css), `${id} is display:contents`);
});
