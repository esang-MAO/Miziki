// The visual and UX audit's player and layout fixes that live in markup and CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const html = read('miziki.html');

test('the transport buttons keep their round shape in a narrow column', () => {
  assert.match(read('src/styles/05-transport.css'), /\.tbtn\{flex:none;width:44px;height:44px/);
  assert.match(html, /id="prev"[^>]*><svg class="skip-glyph"/);
  assert.match(html, /id="next"[^>]*><svg class="skip-glyph"/);
});

test('the pressing name is the button that opens the look picker, and there is no Look button', () => {
  assert.doesNotMatch(html, /lookBtn/);
  assert.match(html, /<button type="button" class="spec" id="trackSpecPhase"[^>]*disabled/);
  assert.match(read('src/wiring/overlays.js'), /\$\('#trackSpecPhase'\)\.addEventListener\('click', \(\) => openLookPicker\(\)\)/);
});

test('the EQ controls are not dimmed while the EQ is off', () => {
  assert.doesNotMatch(read('src/styles/27-eq.css'), /eq-off/);
});

test('only a phone on its side is asked to turn upright: the installed app, short and touch', () => {
  assert.match(read('src/styles/08-shell.css'),
    /@media \(display-mode:standalone\) and \(orientation:landscape\) and \(min-width:560px\) and \(max-height:500px\) and \(pointer:coarse\)/);
  assert.equal(JSON.parse(read('public/manifest.webmanifest')).orientation, undefined);
});
