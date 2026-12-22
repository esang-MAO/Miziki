// Reduce Motion: 20-friend-store.css turns every CSS transition off, so
// anything that waits for one to finish, or that only a transition clears,
// never gets there. The two places that did hid the playing record and
// darkened every record page. Both live in modules whose wide import web
// keeps them out of a unit test, so their shape is checked in the source,
// the approach gatefold-step.test.js uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = rel => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');
const body = (text, from, to) => {
  const i = text.indexOf(from);
  assert.ok(i >= 0, 'missing ' + from);
  return text.slice(i, text.indexOf(to, i));
};

test('Reduce Motion: opening the player from the mini-player never hides the platter', () => {
  const open = body(src('src/shell/player-overlay.js'), 'export function runMorphOpen(', 'export function interruptMorph(');
  const leave = open.indexOf('if(REDUCED) return;');
  assert.ok(leave > open.indexOf("classList.add('open')"), 'the player opens first');
  assert.ok(leave < open.indexOf("classList.add('morph-hidden')"), 'and leaves before hiding the platter');
});

test('Reduce Motion: the unanimated record page lifts the cover\'s shadow off the tracklist', () => {
  const run = body(src('src/gatefold/view.js'), 'async function runGatefoldOpen(', '\nfunction ');
  const still = run.slice(run.indexOf("if(REDUCED || mode === 'short'){"), run.indexOf('} else {'));
  assert.match(still, /\$\('#gfShadow'\)\.style\.opacity = '0'/);
});
