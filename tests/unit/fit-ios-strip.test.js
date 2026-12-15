// FT8 (docs/41_FIT.md): on iOS 27.2+ a Home Screen install leaves a strip
// under the tab bar (WebKit bug 301994) that the app can't remove, only
// color: iOS fills it with the page's own background. html's background
// is that color, so it uses --chrome-solid -- the tab bar's --chrome as it
// actually reads, composited over --sky2 -- and the strip reads as part of
// the bar. body keeps --sky2, so nothing inside the viewport changes.
// Source greps, same posture as fit-bottom-chrome.test.js: the strip only
// exists on a real iPhone, but the color it gets is visible in the source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STYLES_DIR = path.join(__dirname, '..', '..', 'src', 'styles');
const css = name => readFileSync(path.join(STYLES_DIR, name), 'utf8');

// --sky2 per theme, the ground the tab bar sits on (src/ui/theme.js's
// THEME_COLOR holds the same two hexes).
const SKY2 = { dark: '#101A20', light: '#ECE5D8' };

function composite(rgba, bgHex){
  const m = /rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)/.exec(rgba);
  assert.ok(m, `not an rgba() value: ${rgba}`);
  const a = Number(m[4]);
  const bg = [1, 3, 5].map(i => parseInt(bgHex.slice(i, i + 2), 16));
  return '#' + [1, 2, 3].map((k, i) => Math.round(a * Number(m[k]) + (1 - a) * bg[i]).toString(16).padStart(2, '0')).join('').toUpperCase();
}

test('FT8: html paints --chrome-solid, body keeps the sky', () => {
  const base = css('00-base.css');
  assert.match(base, /\bhtml\{[^}]*background:var\(--chrome-solid\)/);
  assert.match(base, /\bbody\{[^}]*background:var\(--sky2\)/);
  assert.doesNotMatch(base, /html,body\{[^}]*background/);
});

test('FT8: every --chrome has a --chrome-solid beside it that matches it composited over --sky2', () => {
  for(const file of ['00-base.css', '22-theme.css']){
    const text = css(file);
    const chromes = [...text.matchAll(/--chrome:\s*(rgba\([^)]*\))/g)].map(m => m[1]);
    const solids = [...text.matchAll(/--chrome-solid:\s*(#[0-9A-Fa-f]{6})/g)].map(m => m[1].toUpperCase());
    assert.ok(chromes.length > 0, `${file}: no --chrome found`);
    assert.equal(solids.length, chromes.length, `${file}: ${chromes.length} --chrome but ${solids.length} --chrome-solid`);
    chromes.forEach((c, i) => {
      const theme = c.startsWith('rgba(12,') ? 'dark' : 'light';
      assert.equal(solids[i], composite(c, SKY2[theme]), `${file}: --chrome-solid #${i + 1} (${theme})`);
    });
  }
});
