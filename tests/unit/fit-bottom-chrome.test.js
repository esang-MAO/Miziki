// FT1 (docs/41_FIT.md): every fixed element that has to stay clear of the
// mini-player + tab bar reads the one measured --chrome-h (00-base.css)
// instead of its own guessed pixel offset, and the sealed-record screen
// sizes itself from the room left instead of fixed tops. These are source
// greps, same posture as amber-scope.test.js: the layout itself needs a
// real viewport, but the regression these guard against -- a new
// "bottom:calc(128px + ...)" style guess creeping back in -- is visible in
// the source alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const STYLES_DIR = path.join(ROOT, 'src', 'styles');
const css = name => readFileSync(path.join(STYLES_DIR, name), 'utf8');
const ruleFor = (text, selector) => {
  const i = text.indexOf(selector + '{');
  assert.ok(i >= 0, `${selector} rule not found`);
  return text.slice(i, text.indexOf('}', i));
};

test('FT1: no stylesheet guesses the bottom chrome with a 100px+ bottom offset', () => {
  const hits = [];
  for(const f of readdirSync(STYLES_DIR).filter(n => n.endsWith('.css'))){
    const text = readFileSync(path.join(STYLES_DIR, f), 'utf8');
    for(const m of text.matchAll(/bottom:\s*(?:calc\()?\s*[1-9]\d{2}px/g)) hits.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(hits, []);
});

test('FT1: banners, the letter rail and the single\'s sheet sit above --chrome-h', () => {
  assert.match(ruleFor(css('16-edit-sheet.css'), '.undo-banner'), /bottom:calc\(var\(--chrome-h\)/);
  const lib = css('27-library-sleeves.css');
  assert.match(ruleFor(lib, '.pl-add-bar'), /bottom:calc\(var\(--chrome-h\)/);
  assert.match(ruleFor(lib, '.lib-rail'), /bottom:calc\(var\(--chrome-h\)/);
  assert.match(ruleFor(css('28-picture-sleeve.css'), '.picture-sleeve-box'), /bottom:var\(--chrome-h\)/);
  assert.match(css('00-base.css'), /--chrome-h:calc\(var\(--chrome-inset/);
  assert.match(css('23-desktop.css'), /--chrome-h:88px/);
});

test('The bottom messages and the short gatefold list stay clear of the tab bar', () => {
  const toast = ruleFor(css('16-edit-sheet.css'), '.dup-skip-toast');
  assert.match(toast, /bottom:calc\(var\(--chrome-h\)/);
  assert.match(toast, /pointer-events:none/);
  assert.match(ruleFor(css('11-gatefold.css'), '.gf-flat-body'), /margin-bottom:var\(--chrome-h\)/);
});

test('FT1: the sealed-record screen has no fixed tops left', () => {
  const text = css('12-sealed-records.css');
  for(const sel of ['.sealed-front-cover', '.sealed-front-wrap', '.sealed-front-hotspot', '.sealed-front-sticker', '.sealed-front-text']){
    const rule = ruleFor(text, sel);
    assert.doesNotMatch(rule, /top:\s*\d+px/, `${sel} still has a fixed top`);
    assert.match(rule, /var\(--sf-top\)/, `${sel} should read --sf-top`);
  }
});

test('FT1: the Sundown sheet leaves room for the home indicator', () => {
  assert.match(ruleFor(css('26-sundown-sheet.css'), '.sundown-sheet-body'), /calc\(var\(--sp-5\) \+ env\(safe-area-inset-bottom\)\)/);
});

test('FT1: both gatefold ⋯ menus are placed through anchoredMenuTop()', () => {
  const src = readFileSync(path.join(ROOT, 'src', 'gatefold', 'view.js'), 'utf8');
  assert.doesNotMatch(src, /r\.bottom \+ window\.scrollY \+ 8/);
  assert.equal((src.match(/= gatefoldMenuTop\(menu, r\)/g) || []).length, 2);
});

// FT7 (docs/41_FIT.md): the tab row's right-edge fade covers only its own
// end padding, never the last tab ("Playlists" looked faded even selected).
test('FT7: the library tab row pads its end by at least the width its fade covers', () => {
  const rule = ruleFor(css('01-header.css'), '.lib-tabs-group');
  const fade = rule.match(/mask-image:linear-gradient\(to right, #000 calc\(100% - (\d+)px\)/);
  const pad = rule.match(/padding-right:(\d+)px/);
  assert.ok(fade, 'fade found');
  assert.ok(pad && Number(pad[1]) >= Number(fade[1]), 'padding-right covers the fade');
});

// FT7: the desktop player sits in the middle of its height, with auto
// margins so a short window never pushes its top out of reach.
test('FT7: the desktop player stage centres itself with auto margins, not align-self', () => {
  const rule = ruleFor(css('23-desktop.css'), '  .player-overlay .stage');
  assert.match(rule, /margin:auto 0/);
  assert.doesNotMatch(rule, /align-self:center/);
});
