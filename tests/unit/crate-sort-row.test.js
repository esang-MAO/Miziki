// FT3 (docs/41_FIT.md): the crate sort row is Sort · Now playing · count.
// Source checks, same posture as amber-scope.test.js: the layout needs a
// real viewport, but these pin the structure Ken approved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { crateTickerDistance } from '../../src/crate/ticker.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = p => readFileSync(path.join(ROOT, p), 'utf8');

test('FT3: the sort row holds Sort, the Now playing slot, then the count', () => {
  const html = read('miziki.html');
  const row = html.slice(html.indexOf('id="crateSortRow"'), html.indexOf('</div>', html.indexOf('id="crateSortRow"')));
  const sortAt = row.indexOf('id="crateGroupToggleTab"');
  const slotAt = row.indexOf('id="crateNowSlot"');
  const countAt = row.indexOf('id="crateRecordCount"');
  assert.ok(sortAt >= 0 && slotAt > sortAt && countAt > slotAt);
});

test('FT3: the Sort pill says only "Sort" and opens a menu', () => {
  const html = read('miziki.html');
  assert.ok(!html.includes('crateGroupCycleLabel'), 'the order label is gone from the pill');
  assert.match(html, /id="crateGroupToggleTab"[^>]*aria-haspopup="menu"/);
});

test('FT3: the Now playing pill is placed in the sort row, not the crate', () => {
  const view = read('src/crate/view.js');
  assert.ok(!view.includes('wrap.appendChild(nowPlayingBtn)'));
  assert.match(view, /nowSlot\.replaceChildren\(nowPlayingBtn\)/);
  assert.ok(!view.includes('chipReserve'), 'the crate no longer reserves a row for it');
});

test('FT3: the ticker stops under reduced motion', () => {
  const css = read('src/styles/10-crate.css');
  const i = css.indexOf('@media (prefers-reduced-motion:reduce){\n  .crate-topbar.ticking');
  assert.ok(i >= 0);
  assert.match(css.slice(i, css.indexOf('}\n}', i)), /animation:none/);
});

test('FT3: the ticker only moves when the text overflows', () => {
  assert.equal(crateTickerDistance(120, 160), 0);
  assert.equal(crateTickerDistance(160.6, 160), 0);
  assert.equal(crateTickerDistance(231.2, 160), 72);
});
