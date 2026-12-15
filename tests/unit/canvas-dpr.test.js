// HD5 (docs/42_SHARP.md): the EQ curve and slipmat preview canvases draw at
// up to 3x, so they're as sharp as the text around them on a 3x iPhone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const viewport = await import('../../src/util/viewport.js');

function withDpr(v, fn){
  const had = 'window' in globalThis, prev = globalThis.window;
  globalThis.window = { devicePixelRatio: v };
  try { return fn(); } finally { if(had) globalThis.window = prev; else delete globalThis.window; }
}

test('canvasDpr: a 3x iPhone gets 3x, not 2x', () => {
  assert.equal(typeof viewport.canvasDpr, 'function');
  assert.equal(withDpr(3, () => viewport.canvasDpr()), 3);
});

test('canvasDpr: 1x and 2x pass through; anything denser stops at 3; missing reads as 1', () => {
  assert.equal(withDpr(1, () => viewport.canvasDpr()), 1);
  assert.equal(withDpr(2, () => viewport.canvasDpr()), 2);
  assert.equal(withDpr(4, () => viewport.canvasDpr()), 3);
  assert.equal(withDpr(undefined, () => viewport.canvasDpr()), 1);
});

test('the EQ curve and the slipmat preview both use canvasDpr(), with no 2x cap of their own', () => {
  for(const f of ['../../src/player/eq-sheet.js', '../../src/profile/slipmat-editor.js']){
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.match(src, /canvasDpr\(\)/, f);
    assert.doesNotMatch(src, /Math\.min\(2,\s*window\.devicePixelRatio/, f);
  }
});
