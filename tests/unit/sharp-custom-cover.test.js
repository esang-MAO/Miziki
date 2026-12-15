// HD1 (docs/42_SHARP.md): a cover or back cover the user picks is saved
// at CUSTOM_COVER_PX, large enough for the gatefold's 350pt panel on a 3x
// iPhone. Source greps, same posture as fit-bottom-chrome.test.js:
// library/edit.js pulls in half the app's DOM wiring, so the constant is
// read from the source rather than imported.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dirname, '..', '..', 'src');
const read = rel => readFileSync(path.join(SRC, rel), 'utf8');

const GATEFOLD_PANEL_PT = 350;   // 11-gatefold.css --gf-panel-size fallback
const PHONE_DPR = 3;

function customCoverPx(){
  const m = /export const CUSTOM_COVER_PX = (\d+);/.exec(read('library/edit.js'));
  assert.ok(m, 'CUSTOM_COVER_PX not found in library/edit.js');
  return Number(m[1]);
}

test('HD1: CUSTOM_COVER_PX covers the gatefold panel at 3x', () => {
  assert.ok(customCoverPx() >= GATEFOLD_PANEL_PT * PHONE_DPR);
});

test('HD1: CUSTOM_COVER_PX matches the sync upload cap', () => {
  const m = /COVER_MAX_PX = (\d+)/.exec(read('sync/images.js'));
  assert.ok(m);
  assert.equal(customCoverPx(), Number(m[1]));
});

test('HD1: every cover picker saves at CUSTOM_COVER_PX, never a literal size', () => {
  const edit = read('wiring/edit.js'), gatefold = read('wiring/gatefold.js');
  assert.equal((edit.match(/cropSquareImage\(file, CUSTOM_COVER_PX\)/g) || []).length, 2);
  assert.equal((gatefold.match(/cropSquareImage\(file, CUSTOM_COVER_PX\)/g) || []).length, 1);
  assert.doesNotMatch(edit + gatefold, /cropSquareImage\(file, \d+\)/);
});
