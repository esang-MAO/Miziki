// CG1-CG6 (docs/58_CRATE_GATEFOLD_POLISH.md, Ken Dec 19): the crate's
// docked record row, the mini player's seat on the tab bar, the gatefold's
// sleeves and the player's More button. Layout and motion need a real
// viewport, and gatefold/view.js needs a real DOM and its wide import web,
// so these check the real source, the same approach gatefold-side-play
// and fit-bottom-chrome take.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const ruleFor = (text, selector) => {
  const i = text.indexOf(selector + '{');
  assert.ok(i >= 0, `${selector} rule not found`);
  return text.slice(i, text.indexOf('}', i));
};

test('CG1: the mini player sits on the measured tab bar height', () => {
  const shell = read('src/styles/08-shell.css');
  assert.match(ruleFor(shell, '.mini-player'), /bottom:var\(--tabbar-h,calc\(58px \+ env\(safe-area-inset-bottom\)\)\)/);
  const mini = read('src/shell/mini-player.js');
  const inset = mini.slice(mini.indexOf('export function updateChromeInset'), mini.indexOf('updateLibBodyInset();'));
  assert.match(inset, /setProperty\('--tabbar-h', tabH \+ 'px'\)/);
  assert.match(inset, /removeProperty\('--tabbar-h'\)/, 'no tab bar (desktop, Focus) falls back to the CSS value');
  assert.match(read('src/main.js'), /new ResizeObserver\(updateChromeInset\)\.observe\(\$\('#tabbar'\)\)/);
});

test('CG2: the docked crate row fades out while a gatefold is open', () => {
  const crate = read('src/styles/10-crate.css');
  const phone = crate.slice(crate.indexOf('@media (max-width:1023px){\n  .crate-info{position:fixed'));
  assert.ok(phone.length > 0, 'inside the phone block');
  const hidden = ruleFor(phone, 'body:has(#gatefold.open) .crate-info');
  assert.match(hidden, /opacity:0/);
  assert.match(hidden, /visibility:hidden/);
  assert.match(hidden, /pointer-events:none/);
  // both close paths drop .open, so the row comes back either way
  const view = read('src/gatefold/view.js');
  assert.match(view, /overlay\.classList\.remove\('open','gf-wide','gf-night'\)/);
  assert.match(view, /overlay\.classList\.remove\('open','gf-wide','gf-chrome-in','gf-night'\)/);
});

test('CG3: a sleeve tap plays its disc through the row tap path, not when empty or in a mode', () => {
  const view = read('src/gatefold/view.js');
  const fn = view.slice(view.indexOf('export function gatefoldPlaySleeve'), view.indexOf('const GF_SLEEVE_RISE_MS'));
  assert.match(fn, /GF\.reordering \|\| GF\.selecting/);
  assert.match(fn, /classList\.contains\('gf-disc-empty'\)/);
  assert.match(fn, /gatefoldPlayTrack\(GF\.trackIdx, group\.idx\[0\]\)/);
  const wiring = read('src/wiring/gatefold.js');
  assert.match(wiring, /\$\('#gfSleevePockets'\)\.addEventListener\('click'/);
  assert.match(wiring, /closest\('\.gf-sleeve-disc-wrap'\)/);
  const css = read('src/styles/11-gatefold.css');
  assert.match(ruleFor(css, '.gatefold.gf-chrome-in .gf-sleeve-disc-wrap'), /pointer-events:auto/);
  assert.match(ruleFor(css, '.gatefold.gf-chrome-in .gf-sleeve-disc-wrap.gf-disc-empty'), /pointer-events:none/);
  assert.match(ruleFor(css, '.gf-sleeve'), /pointer-events:none/, 'drags around the sleeves still pass through');
});

test('CG4: disc numbers only on records with more than one disc', () => {
  const html = read('miziki.html');
  const pocket = html.slice(html.indexOf('id="gfSleeveDiscWrap"'), html.indexOf('id="gfDisc"'));
  assert.match(pocket, /<span class="gf-disc-pencil" aria-hidden="true"><\/span>/);
  const view = read('src/gatefold/view.js');
  // MZF-1: the extras pocket is marked with its size; LP pockets are numbered only when there's more than one
  assert.match(view, /pencil\.textContent = g && g\.size \? formatSizeText\(g\.size\) : \(lps > 1 \? 'Disc ' \+ \(k \+ 1\) : ''\)/);
  assert.doesNotMatch(view.slice(view.indexOf('function gatefoldBuildSleevePockets'), view.indexOf('export function gatefoldPlaySleeve')), /innerHTML/);
  const css = read('src/styles/11-gatefold.css');
  assert.match(css, /\.gf-disc-pencil:empty\{display:none\}/);
  assert.match(ruleFor(css, '.gf-disc-pencil'), /font-family:var\(--hand\)/);
});

test('CG5: the sleeves rise once per open, and not with Reduce Motion', () => {
  const view = read('src/gatefold/view.js');
  const fn = view.slice(view.indexOf('function gatefoldChromeIn'), view.indexOf('}', view.indexOf('setTimeout', view.indexOf('function gatefoldChromeIn'))) + 1);
  assert.match(fn, /if\(overlay\.classList\.contains\('gf-chrome-in'\)\) return;/);
  assert.match(fn, /classList\.add\('gf-chrome-in', 'gf-sleeves-rise'\)/);
  assert.match(fn, /classList\.remove\('gf-sleeves-rise'\)/);
  assert.doesNotMatch(view, /overlay\.classList\.add\('gf-chrome-in'\)/, 'every chrome-in goes through gatefoldChromeIn()');
  const css = read('src/styles/11-gatefold.css');
  assert.match(css, /@keyframes gfSleeveRise\{from\{translate:0 100%\}to\{translate:0 0\}\}/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{ \.gatefold\.gf-sleeves-rise \.gf-sleeve-disc-wrap\{animation:none\} \}/);
});

test('CG6: the player\'s More button dots take the title color, sized, on a chip', () => {
  const css = read('src/styles/03-sleeve-pull.css');
  const svg = ruleFor(css, '#playerOverflowBtn svg');
  assert.match(svg, /fill:currentColor/);
  assert.match(svg, /width:22px;height:22px/);
  // PL1: the shared round button (05-parts.css) draws the chip, 44px to tap
  assert.match(read('miziki.html'), /class="icon-btn" id="playerOverflowBtn"/);
  const parts = read('src/styles/05-parts.css');
  const btn = parts.slice(parts.indexOf('/* ---- round button ----'), parts.indexOf('/* ---- switcher ----'));
  assert.match(ruleFor(btn, '.icon-btn, .gf-turn-over'), /width:44px; height:44px/);
  assert.match(ruleFor(btn, '.icon-btn, .gf-turn-over'), /color:var\(--paper\)/);
  assert.match(ruleFor(btn, '.icon-btn:not(.mini-sun-btn)::before, .gf-turn-over::before'), /border-radius:50%/);
  assert.match(css, /#playerOverflowBtn\[aria-expanded="true"\]::before\{/);
});

test('MZF-1: the gatefold shows the extras and versions as records of their own, and a tap plays the record a track is on', () => {
  const view = read('src/gatefold/view.js');
  const list = view.slice(view.indexOf('export function buildGatefoldTracklist'), view.indexOf('function gatefoldCompanionSection'));
  assert.match(list, /companionRecordsFor\(trackIdx, S\.tracks\)\.forEach\(rec => gatefoldCompanionSection\(host, rec, trackIdx, playHandler\)\);\n  return host;/);
  assert.match(view, /extras: \['EXTRAS', 'Play the extras'\], versions: \['VERSIONS', 'Play the versions'\]/);
  assert.match(view, /heading \+ ' · ' \+ formatSizeText\(rec\.format\.size\) \+ ' AT ' \+ formatSpeedText\(rec\.format\.speed\)/);
  const play = view.slice(view.indexOf('function gatefoldPlayTrack'), view.indexOf('export function gatefoldPlayRecord'));
  assert.match(play, /const rec = recordOfTrack\(trackIdx, i, S\.tracks\);/);
  assert.doesNotMatch(play, /setQueue\(trackIdx/);
  assert.match(view, /groups\.push\(\{ disc: rec\.kind === 'extras' \? 'x' : 'v', idx: rec\.idx, size: rec\.format\.size \}\);/);
  assert.match(view, /clone\.classList\.toggle\('gf-pocket-small', !!discGroups\[k\]\.size && discGroups\[k\]\.size !== '12"'\);/, 'a 12″ companion keeps the full-size pocket');
  const css = read('src/styles/11-gatefold.css');
  assert.match(css, /\.gf-sleeve-disc-wrap\.gf-pocket-small\{scale:\.62;transform-origin:50% 66\.6667%\}/);
});

test('MZF-1 rule 6: Inside shows the singles pocket and the record line under the credits', () => {
  const view = read('src/gatefold/view.js');
  const panel = view.slice(view.indexOf('export function buildGatefoldLeftPanel'), view.indexOf('function gatefoldInsideFormat'));
  assert.equal((panel.match(/gatefoldInsideFormat\(host, item\);\n\s*host\.appendChild\(gatefoldSocialControlsHTML\(item\)\);/g) || []).length, 2, 'in both the minimal and the full panel');
  assert.match(view, /'THE SINGLES ' \+ singles\.length/);
  assert.match(view, /lines\.push\('Miziki format ' \+ FORMAT_VERSION\);/);
  const sleeve = view.slice(view.indexOf('function gatefoldSingleSleeve'), view.indexOf('export function gatefoldRecordLines'));
  assert.doesNotMatch(sleeve, /innerHTML/);
  assert.match(sleeve, /setQueue\(order, 0, true\)/);
});
