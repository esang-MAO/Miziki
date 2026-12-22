import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pressable } from '../../src/ui/press.js';

function fakeNode(){
  const attrs = {}, on = {};
  return { attrs, on, clicks: 0, setAttribute(k, v){ attrs[k] = v; }, addEventListener(k, f){ on[k] = f; }, click(){ this.clicks++; } };
}
const key = (node, k, target = node) => { const e = { key: k, target, stopped: false, preventDefault(){ this.stopped = true; } }; node.on.keydown(e); return e; };

test('pressable: a named button in the Tab order, pressed by Enter and Space only', () => {
  const n = pressable(fakeNode(), 'Glass, Halima Ndoye');
  assert.deepEqual(n.attrs, { role: 'button', 'aria-label': 'Glass, Halima Ndoye' });
  assert.equal(n.tabIndex, 0);
  assert.ok(key(n, 'Enter').stopped);
  assert.ok(key(n, ' ').stopped);   // or the page would scroll
  assert.ok(!key(n, 'a').stopped);
  key(n, 'Enter', {});              // from a button inside it
  assert.equal(n.clicks, 2);
});

test('pressable: a checkbox when it has a checked state', () => {
  assert.deepEqual(pressable(fakeNode(), 'Glass', false).attrs, { role: 'checkbox', 'aria-checked': 'false', 'aria-label': 'Glass' });
});

test('a closed player is hidden, so Tab never enters it, and opens before focus moves in', () => {
  const src = rel => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');
  const css = src('src/styles/13-player-overlay.css');
  assert.match(css, /\.player-overlay\{[^}]*visibility:hidden/);
  assert.match(css, /\.player-overlay\.open\{[^}]*visibility:visible/);
  const open = src('src/shell/player-overlay.js').split('export function openPlayer(){')[1];
  assert.ok(open.indexOf('runMorphOpen();') < open.indexOf("openLayer('player'"));
});
