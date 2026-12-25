// GX4 (docs/47_GATEFOLD_EXITS.md decisions 16, 17): play a side. Which
// sides get a pill and what each is named is tested in gatefold.test.js
// (gatefoldSidePlayTargets()). buildGatefoldTracklist() needs a real DOM
// and the gatefold's wide import web, so how the pill is built and wired
// is checked against the real source, the same approach
// gatefold-exits.test.js uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const view = readFileSync(new URL('../../src/gatefold/view.js', import.meta.url), 'utf8');
const build = view.slice(view.indexOf('export function buildGatefoldTracklist'), view.indexOf('function gatefoldCreditLink'));

test('the pill starts its side through the same handler a row tap uses', () => {
  const pill = build.slice(build.indexOf('if(sidePlays.length)'), build.indexOf('host.appendChild(head);'));
  assert.match(pill, /\(playHandler \|\| gatefoldPlayTrack\)\(trackIdx, target\.first\)/);
  assert.match(view, /\(playHandler \|\| gatefoldPlayTrack\)\(trackIdx, i\);/, 'the row tap path it matches');
  assert.match(pill, /setAttribute\('aria-label', target\.name\)/);
  assert.match(pill, /play\.type = 'button'/);
  assert.doesNotMatch(pill, /innerHTML/);
});

test('track order and select mode return before any side heading, so no pill there', () => {
  const reorderReturn = build.indexOf('return host;');
  const selectBlock = build.indexOf('if(opts && opts.select)');
  const selectReturn = build.indexOf('return host;', selectBlock);
  const pill = build.indexOf("el('button', 'gf-side-play')");
  assert.ok(reorderReturn > 0 && selectReturn > 0 && pill > 0);
  assert.ok(reorderReturn < pill && selectReturn < pill);
});

test('the pill is a quiet cream outline with a 44px target, no amber', () => {
  const css = readFileSync(new URL('../../src/styles/11-gatefold.css', import.meta.url), 'utf8');
  const rules = css.slice(css.indexOf('.gf-side-play{'), css.indexOf('.gf-side-play:focus-visible .gf-side-play-pill'));
  assert.match(rules, /min-height:44px/);
  assert.doesNotMatch(rules, /amber|--accent/);
  // PL1: the outline is the shared small pill's, on the panel's own cream edge
  const parts = readFileSync(new URL('../../src/styles/05-parts.css', import.meta.url), 'utf8');
  const small = /\n\.cta\.small,[^{}]*\.gf-side-play-pill,[^{}]*\{([^}]*)\}/.exec(parts)[1];
  assert.match(small, /border:1px solid var\(--ring\)/);
  assert.match(css, /\.gf-right, \.gf-face, \.gf-flat-tracks\{[^}]*--ring:rgba\(239,233,223,\.55\)/);
});
