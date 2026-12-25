// GS1-GS3 (docs/65_GATEFOLD_SELECT_LIST.md): the gatefold's Select mode,
// its taller track list and the Tracks | Inside switch in the top bar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gatefoldSelectLabel, gatefoldCanUnfold, gatefoldTallHeight } from '../../src/gatefold/select-list.js';

const read = rel => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');
const view = read('src/gatefold/view.js');
const css = read('src/styles/11-gatefold.css');
const html = read('miziki.html');

test('GS1: the mode bar asks until a track is picked, then counts', () => {
  assert.equal(gatefoldSelectLabel(0), 'Select tracks');
  assert.equal(gatefoldSelectLabel(1), '1 selected');
  assert.equal(gatefoldSelectLabel(3), '3 selected');
});

test('GS1: Select all sits on the mode bar, and the bottom bar has only Edit and Remove with counts', () => {
  const block = view.slice(view.indexOf('if(opts && opts.select){'), view.indexOf('return host;', view.indexOf('if(opts && opts.select){')));
  assert.match(block, /gatefoldModeBar\(gatefoldSelectLabel\(n\), gatefoldExitSelectMode, allBtn\)/);
  assert.match(block, /'edit', 'Edit', n/);
  assert.match(block, /'bin', 'Remove', n/);
  assert.doesNotMatch(block.slice(block.indexOf("el('div','gf-select-actions')")), /allBtn/);
  const action = view.slice(view.indexOf('function gatefoldSelectAction('), view.indexOf('export function buildGatefoldTracklist('));
  assert.match(action, /b\.disabled = n === 0;/);
  assert.match(action, /n > 0 \? word \+ ' ' \+ n : word/);
});

test('GS1: every row shows an empty check while Select is on, filled once picked', () => {
  const row = view.slice(view.indexOf('function gatefoldTrackRow('), view.indexOf('// GF9: the small action sheet'));
  assert.match(row, /el\('span','gf-check'\)/);
  assert.match(row, /aria-pressed/);
  assert.match(css, /\.gf-track-row\.picked \.gf-check\{background:var\(--cream\)/);
  assert.doesNotMatch(css, /\.picked \.gf-tn::after/);
  assert.match(css, /\.gf-select-actions \.p-btn:disabled\{opacity:\.4\}/);
});

test('GS1: the dark panel holds the outline and red to the dark set in both themes', () => {
  const panel = /\.gf-right, \.gf-face, \.gf-flat-tracks\{([^}]*)\}/.exec(css)[1];
  assert.match(panel, /--ring:rgba\(239,233,223,\.55\)/);
  assert.match(panel, /--danger:#E8A196/);
  assert.match(panel, /--danger-line:#D9877C/);
});

test('GS1: the menu row reads Select tracks', () => {
  assert.match(html, /id="gfMoreSelectBtn" role="menuitem">Select tracks</);
});

test('GS2: only the phone layout\'s own track side unfolds', () => {
  const g = { mode: 'normal', panel: 'right', turnedOver: false };
  assert.equal(gatefoldCanUnfold(g), true);
  assert.equal(gatefoldCanUnfold({ ...g, mode: 'wide' }), false);
  assert.equal(gatefoldCanUnfold({ ...g, mode: 'short' }), false);
  assert.equal(gatefoldCanUnfold({ ...g, panel: 'left' }), false);
  assert.equal(gatefoldCanUnfold({ ...g, turnedOver: true }), false);
  assert.equal(gatefoldCanUnfold(null), false);
});

test('GS2: unfolded, the panel reaches 12px above the mini player, in canvas pixels', () => {
  // unscaled: panel top 58, mini player at 700 -> 700 - 12 - 58
  assert.equal(gatefoldTallHeight(58, 350, 350, 700), 630);
  // canvas drawn at 0.9x: 350px panel shows 315px wide on screen
  assert.equal(gatefoldTallHeight(52, 315, 350, 600), Math.floor((600 - 12 - 52) / 0.9));
  // never shorter than the jacket
  assert.equal(gatefoldTallHeight(58, 350, 350, 300), 350);
});

test('GS2: a record opens folded, and turning over, Inside, the next record and closing all fold it', () => {
  assert.match(view, /tall: false, tallBeforeMode: false/);
  assert.match(view, /if\(GF\.turnedOver && GF\.tall\) gatefoldSetTall\(false\);/);
  assert.match(view, /if\(panel !== 'right' && GF\.tall\) gatefoldSetTall\(false\);/);
  assert.match(view, /if\(g\.tall\) gatefoldSetTall\(false\);/);
  assert.equal((view.match(/overlay\.classList\.remove\('gf-tall'\);/g) || []).length, 2);
});

test('GS2: Select and Track order open the list out and Done puts it back', () => {
  const sel = view.slice(view.indexOf('export function gatefoldMoreMenuSelect('), view.indexOf('function gatefoldToggleTrackSelect('));
  assert.match(sel, /gatefoldModeUnfold\(\);/);
  assert.match(sel, /gatefoldModeRefold\(\);/);
  const ord = view.slice(view.indexOf('export function gatefoldMoreMenuTrackOrder('), view.indexOf('function gatefoldModeUnfold('));
  assert.match(ord, /gatefoldModeUnfold\(\);/);
  assert.match(ord, /gatefoldModeRefold\(\);/);
});

test('GS2: unfolded hides what sits under the jacket, and the button is in the panel', () => {
  assert.match(css, /\.gatefold\.gf-tall \.gf-right\{height:var\(--gf-tall-h/);
  for(const part of ['gf-info', 'gf-sleeve', 'gf-turn-over', 'gf-flip-dots', 'gf-step', 'gf-left-cue']){
    assert.match(css, new RegExp('\\.gatefold\\.gf-tall \\.' + part + '[,{]'));
  }
  const right = html.slice(html.indexOf('<div class="gf-right">'), html.indexOf('<button type="button" class="gf-left-cue"'));
  assert.match(right, /id="gfUnfold"[^>]*aria-controls="gfTracklist"[^>]*hidden/);
});

test('GS2: the list header is one line, album then artist', () => {
  const build = view.slice(view.indexOf('export function buildGatefoldTracklist('));
  assert.match(build, /const title = el\('h2','gf-tl-title', item\.album\);\n  title\.appendChild\(el\('span','gf-tl-by', item\.artist\)\);/);
  assert.doesNotMatch(build.slice(0, 600), /gf-tl-head/);
});

test('GS3: Tracks | Inside is shown in the phone top bar, and the sideways chips are gone', () => {
  assert.doesNotMatch(html, /gf-panel-toggle sr-only/);
  assert.doesNotMatch(html, /gf-cue-chip/);
  assert.doesNotMatch(css, /\.gf-cue-chip\{/);
  assert.match(css, /\.gatefold\.gf-chrome-in:not\(\.gf-wide\):not\(\.gf-short\):not\(\.gf-turned-over\) \.gf-panel-toggle\{display:flex/);
  // PL1: drawn by the shared switcher
  assert.match(read('src/styles/05-parts.css'), /\.gf-panel-toggle button\[aria-pressed="true"\],[^{}]*\{\s*background:var\(--paper\); color:var\(--on-paper\)/);
  // the strips still open and close the Inside side
  assert.match(html, /id="gfLeftCue" aria-label="Inside left panel"/);
  assert.match(html, /id="gfRightCue" aria-label="Back to tracklist"/);
});

// GS4 (docs/67_GATEFOLD_LESS_CROWDED.md)
test('GS4: on a phone both sides\' lists start below the top bar', () => {
  assert.match(css, /\.gatefold:not\(\.gf-wide\):not\(\.gf-short\) \.gf-tracklist,\n\.gatefold:not\(\.gf-wide\):not\(\.gf-short\) \.gf-left\{\n  top:max\(0px, calc\(\(env\(safe-area-inset-top\) \+ 60px\) \/ var\(--gf-page-scale, 1\) - var\(--gf-cover-top, 58px\)\)\)\}/);
});

test('GS4: Select\'s bar sits at the panel\'s foot in its colour, with no safe-area band', () => {
  const bar = /\.gf-select-actions\{([^}]*)\}/.exec(css)[1];
  assert.match(bar, /margin-top:auto/);
  assert.match(bar, /var\(--gf-select-fill,#1C1226\)/);
  assert.doesNotMatch(bar, /safe-area/);
  assert.match(css, /\.gf-tracklist\.gf-selecting, \.gf-flat-body\.gf-selecting\{display:flex;flex-direction:column\}/);
  assert.match(view, /\$\('#gfTracklist'\)\.classList\.toggle\('gf-selecting', !!GF\.selecting\);/);
  assert.match(view, /\$\('#gfTracklist'\)\.classList\.remove\('gf-selecting'\);/);
});

test('GS4: the mode label is the body face, and the unfold pill is solid', () => {
  assert.match(css, /\.gf-mode-bar \.p-sheet-title\{[^}]*font-family:var\(--body\);font-size:var\(--fs-row\);font-weight:600/);
  const pill = /\.gf-unfold\{([^}]*)\}/.exec(css)[1];
  assert.match(pill, /background:color-mix\(in srgb,var\(--gf-tint-to,#1C1226\) 80%,#EFE9DF\)/);
  assert.doesNotMatch(pill, /rgba\(239,233,223,\.16\)/);
});

test('GS5: unfolded, the hidden sleeves\' discs take no taps, so Fold up gets them', () => {
  assert.match(css, /\.gatefold\.gf-chrome-in \.gf-sleeve-disc-wrap\{pointer-events:auto/);
  assert.match(css, /\.gatefold\.gf-tall \.gf-sleeve \*, \.gatefold\.gf-tall \.gf-info \*\{pointer-events:none !important\}/);
  // the sleeves come after the stage, so they'd sit over the panel's foot
  assert.ok(html.indexOf('id="gfSleeve"') > html.indexOf('id="gfUnfold"'));
});
