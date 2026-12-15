// FT4 (docs/41_FIT.md): on phones the crate's record card folds into the
// mini player as a slim docked row. Source checks, same posture as
// amber-scope.test.js: the layout needs a real viewport, but these pin the
// pieces that make the row sit on the mini player and leave desktop alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = p => readFileSync(path.join(ROOT, p), 'utf8');

const phoneBlock = () => {
  const css = read('src/styles/10-crate.css');
  const i = css.indexOf('@media (max-width:1023px){\n  .crate-info{position:fixed');
  assert.ok(i >= 0, 'the docked row is a phones-only rule');
  return css.slice(i, css.indexOf('\n}\n', i));
};

test('FT4: the record row docks on the mini player, phones only', () => {
  const block = phoneBlock();
  assert.match(block, /bottom:var\(--dock-bottom/);
  assert.match(block, /background:var\(--chrome\)/);
  // the base (desktop) rule stays an in-flow card
  const css = read('src/styles/10-crate.css');
  assert.match(css, /^\.crate-info\{margin-top:var\(--sp-3\);min-height:84px\}$/m);
});

test('FT4: the dock position comes from the measured tab bar and mini player', () => {
  const mini = read('src/shell/mini-player.js');
  assert.match(mini, /setProperty\('--dock-bottom', \(tabH \+ miniH\) \+ 'px'\)/);
});

test('FT4: the playing record says Now playing where Play was', () => {
  const block = phoneBlock();
  assert.match(block, /\.is-playing \.crate-catalog-play\{display:none\}/);
  const view = read('src/crate/view.js');
  assert.match(view, /playing \? 'crate-catalog-card is-playing' : 'crate-catalog-card'/);
});

test('FT4: no transform on the library route on phones (it would carry the docked row)', () => {
  const routes = read('src/styles/07-routes.css');
  assert.match(routes, /@keyframes route-fade\{from\{opacity:0\}to\{opacity:1\}\}/);
  assert.match(routes, /#route-library\.on\{animation-name:route-fade\}/);
});
