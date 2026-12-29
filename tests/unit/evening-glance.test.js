import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eveningGlanceLevel, EVENING_GLANCE_FIRST_MS, EVENING_GLANCE_DEEP_MS, FOCUS_GLANCE_FIRST_MS } from '../../src/player/evening-glance.js';

test('never applies in daytime phases or at dawn', () => {
  for(const phase of ['dawn', 'morning', 'midday', 'afternoon', 'golden']){
    assert.equal(eveningGlanceLevel(EVENING_GLANCE_DEEP_MS * 4, phase, true), 0, phase);
  }
});

test('never applies while paused', () => {
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_DEEP_MS * 4, 'night', false), 0);
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_DEEP_MS * 4, 'twilight', false), 0);
});

test('nothing before the first layer is due', () => {
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_FIRST_MS - 1, 'night', true), 0);
  assert.equal(eveningGlanceLevel(0, 'twilight', true), 0);
});

test('twilight only ever reaches the first layer', () => {
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_FIRST_MS, 'twilight', true), 1);
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_DEEP_MS * 4, 'twilight', true), 1);
});

test('night goes first layer, then deep', () => {
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_FIRST_MS, 'night', true), 1);
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_DEEP_MS - 1, 'night', true), 1);
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_DEEP_MS, 'night', true), 2);
});

test('both layers land before a 30 s auto-lock, deep after first', () => {
  assert.ok(EVENING_GLANCE_FIRST_MS < EVENING_GLANCE_DEEP_MS);
  assert.ok(EVENING_GLANCE_DEEP_MS < 30000);
});

// FS10 point 2: Focus fades its first layer after 6s idle "at any hour" --
// a daytime phase that RW5 alone would never fade at all.
test('Focus reaches the first layer at any hour, not just twilight/night', () => {
  for(const phase of ['dawn', 'morning', 'midday', 'afternoon', 'golden']){
    assert.equal(eveningGlanceLevel(FOCUS_GLANCE_FIRST_MS, phase, true, true), 1, phase);
  }
});

test('Focus still waits for its own 6s threshold, even in daytime', () => {
  assert.equal(eveningGlanceLevel(FOCUS_GLANCE_FIRST_MS - 1, 'midday', true, true), 0);
});

test('Focus does not shortcut the deep layer -- that still needs night', () => {
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_DEEP_MS, 'midday', true, true), 1);
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_DEEP_MS, 'night', true, true), 2);
});

test('Focus off keeps RW5\'s own phase gating for the first layer', () => {
  assert.equal(eveningGlanceLevel(FOCUS_GLANCE_FIRST_MS, 'midday', true, false), 0);
  assert.equal(eveningGlanceLevel(EVENING_GLANCE_FIRST_MS, 'twilight', true, false), 1);
});

// SD7 (docs/74_SUNDOWN.md): the bottom row used to stay lit when everything
// else had gone. Read from the stylesheet, since a fade needs a browser.
test('the bottom row fades with the rest: its right side first, the Sundown pill dimmed, then gone', () => {
  const css = readFileSync(new URL('../../src/styles/29-evening-glance.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const body = sel => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].split(',').some(s => s.trim() === sel)).map(m => m[2]).join(';');
  assert.match(body('.player-overlay.eve-glance .now-bottom-right'), /opacity:0; pointer-events:none/);
  const pill = body('.player-overlay.eve-glance .now-phase-pill');
  assert.match(pill, /opacity:\.55; pointer-events:none/);
  assert.match(pill, /background:none; color:var\(--accent-text\)/, 'words that read without the fill, a preview\'s included');
  assert.match(body('.player-overlay.eve-glance-deep .now-phase-pill'), /opacity:0/);
});

// Found on Sundown's sheet: left alone over the player for ten seconds after
// dark, its first tap did nothing, swallowed for the controls faded under it.
test('only a tap on the player itself is swallowed while its controls are faded', () => {
  const js = readFileSync(new URL('../../src/shell/player-overlay.js', import.meta.url), 'utf8');
  assert.match(js, /if\(eveLevel > 0 && e\.target\.closest && e\.target\.closest\('#playerOverlay'\)\) eveSwallowClickUntil/);
});
