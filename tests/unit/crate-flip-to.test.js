// CL4 (docs/68_CRATE_IDEAS.md): Flip to's button, wiring and safety.
// The matching itself is tested in crate-model.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('CL4: the sort row ends with the Flip to button', () => {
  const html = read('miziki.html');
  const row = html.slice(html.indexOf('id="crateSortRow"'), html.indexOf('id="crateSortMenuScrim"'));
  assert.match(row, /id="crateRecordCount"[\s\S]*id="crateFindBtn"/);
  assert.match(row, /aria-label="Flip to an artist or album"/);
});

test('CL4: the button is wired, and names reach the page only as text', () => {
  assert.match(read('src/wiring/library-view.js'), /wireCrateFlipTo\(\);/);
  const src = read('src/crate/flip-to.js');
  assert.doesNotMatch(src, /innerHTML/);
  assert.match(src, /flipCrateTo\(m\.itemIdx\)/);
  assert.match(src, /openLayer\(LAYER, close/);
});
