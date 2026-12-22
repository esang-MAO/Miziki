// HD2 (docs/42_SHARP.md): cropSquareImage() shrinks through
// downscaleSteps() rather than one drawImage() straight to the target.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { downscaleSteps } from '../../src/util/image-scale.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const read = rel => readFileSync(path.join(__dirname, '..', '..', 'src', rel), 'utf8');
const SCALE = read('util/image-scale.js');

test('HD2: a big cover halves down, then lands exactly on the target', () => {
  assert.deepEqual(downscaleSteps(3000, 800), [1500, 800]);
  assert.deepEqual(downscaleSteps(4000, 300), [2000, 1000, 500, 300]);
});

test('HD2: no step ever shrinks by more than half', () => {
  for(const [side, out] of [[3000, 800], [4096, 300], [1601, 800], [5000, 1200], [999, 300]]){
    let cur = side;
    for(const next of downscaleSteps(side, out)){
      assert.ok(next >= cur / 2 - 0.5, `${side}->${out}: ${cur} to ${next}`);
      cur = next;
    }
    assert.equal(cur, out);
  }
});

test('HD2: within 2x of the target, one step', () => {
  assert.deepEqual(downscaleSteps(1500, 800), [800]);
  assert.deepEqual(downscaleSteps(1600, 800), [800]);
});

test('HD2: never upscales', () => {
  assert.deepEqual(downscaleSteps(600, 800), [600]);
  assert.deepEqual(downscaleSteps(800, 800), [800]);
});

test('HD2: cropSquareImage draws through downscaleSteps with high-quality smoothing', () => {
  const body = SCALE.slice(SCALE.indexOf('export function cropSquareImage'));
  assert.match(body, /downscaleSteps\(side, maxDim\)/);
  assert.match(body, /imageSmoothingQuality = 'high'/);
  assert.doesNotMatch(body, /drawImage\(img, sx, sy, side, side, 0, 0, maxDim, maxDim\)/);
});

test('the edit sheet, the crate and the backup all cut pictures with the one cropSquareImage', () => {
  for(const f of ['wiring/edit.js', 'crate/tiers.js', 'sync/images.js']){
    assert.match(read(f), /import \{ cropSquareImage \} from '\.\.\/util\/image-scale\.js'/, f);
    assert.doesNotMatch(read(f), /function cropSquare/, f);
  }
});
