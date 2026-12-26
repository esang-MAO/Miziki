import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nowClock, currentDayPosition, computeRate, computePlatterRate, depthKeyFor, DEPTH_TARGETS } from '../../src/sundown/solar.js';
import { solarEvent } from '../../src/sundown/sun-math.js';
import { S } from '../../src/state.js';

// Columbia, MD (39.20, -76.86). Published sunset for Jun 21, 2025 is 8:38 pm
// EDT (00:38 UTC Jun 22) — https://sunrisesunset.io/us/maryland/columbia/
test('solarEvent: sunset for Columbia, MD matches published time within a few minutes', () => {
  const date = new Date('2025-06-21T12:00:00Z');
  const set = solarEvent(date, 39.20, -76.86, -0.833);
  const published = new Date('2025-06-22T00:38:00Z');
  const diffMinutes = Math.abs(set - published) / 60000;
  assert.ok(diffMinutes < 5, `expected within 5 minutes of published sunset, got ${diffMinutes} minutes`);
});

test('solarEvent: polar day returns null (sun never sets)', () => {
  const date = new Date('2025-06-21T12:00:00Z');
  const set = solarEvent(date, 78.2, 15.6, -0.833);
  assert.equal(set, null);
});

// F1: "Pure means untouched" — Sundown's rate change only ever reaches the
// recording in Vinyl. computeRate() is the one place that rule lives.
// Sunset/dusk are set relative to "now" (not fixed dates) so these don't
// depend on which real-world date the test happens to run on.
const now = Date.now();
const midTwilight = { set: new Date(now - 10 * 60000), dusk: new Date(now + 10 * 60000), ok: true }; // 10 min into a 20 min window
const pastDusk = { set: new Date(now - 60 * 60000), dusk: new Date(now - 30 * 60000), ok: true }; // well after dusk

test('computeRate: Pure is always 1, with auto on, whatever the target', () => {
  S.mode = 'pure'; S.auto = true; S.pace = 'window'; S.previewMin = 0;
  for (const target of [0.85, 0.80, 0.75]) {
    S.target = target;
    S.sun = { lat: 39.20, lon: -76.86, ...midTwilight }; // mid-twilight: Vinyl would not be 1 here
    assert.equal(computeRate(), 1);
  }
});

test('computeRate: Pure is always 1, with auto off (manual rate set)', () => {
  S.mode = 'pure'; S.auto = false; S.manualRate = 0.72;
  assert.equal(computeRate(), 1);
});

test('computeRate: Vinyl with auto off returns the manual rate, unchanged', () => {
  S.mode = 'vinyl'; S.auto = false; S.manualRate = 0.72;
  assert.equal(computeRate(), 0.72);
});

test('computeRate: Vinyl with auto on still follows Sundown, unchanged', () => {
  S.mode = 'vinyl'; S.auto = true; S.target = 0.80; S.pace = 'window'; S.previewMin = 0;

  // sun not resolved (ok:false) -> sunProgress() is 0 -> full speed (1), the
  // same daylight-default behavior Vinyl has always had
  S.sun = { lat: 39.20, lon: -76.86, ok: false, set: null, dusk: null };
  assert.equal(computeRate(), 1);

  // past dusk -> fully settled at the target rate
  S.sun = { lat: 39.20, lon: -76.86, ...pastDusk };
  assert.equal(computeRate(), 0.80);
});

// GS6 (docs/30_GROOVES_AND_SHELF.md): the rate split. computePlatterRate()
// always follows the Sundown curve -- it's the platter's own on-screen
// spin, never the real audio -- while computeRate() (the real audio rate)
// goes to 1 in Keep-pitch mode even though the platter keeps slowing.
test('computePlatterRate: Pure is always 1, same as computeRate', () => {
  S.mode = 'pure'; S.auto = true; S.target = 0.80; S.pace = 'window'; S.previewMin = 0; S.nightPitch = 'slowed';
  S.sun = { lat: 39.20, lon: -76.86, ...pastDusk };
  assert.equal(computePlatterRate(), 1);
  assert.equal(computeRate(), 1);
});

test('computeRate/computePlatterRate: Keep pitch keeps audio at 1 while the platter still follows the curve', () => {
  S.mode = 'vinyl'; S.auto = true; S.target = 0.80; S.pace = 'window'; S.previewMin = 0;
  S.sun = { lat: 39.20, lon: -76.86, ...pastDusk };
  S.nightPitch = 'true';
  assert.equal(computeRate(), 1);
  assert.equal(computePlatterRate(), 0.80);
});

test('computeRate/computePlatterRate: Slowed (default) keeps both equal to the curve', () => {
  S.mode = 'vinyl'; S.auto = true; S.target = 0.80; S.pace = 'window'; S.previewMin = 0;
  S.sun = { lat: 39.20, lon: -76.86, ...pastDusk };
  S.nightPitch = 'slowed';
  assert.equal(computeRate(), 0.80);
  assert.equal(computePlatterRate(), 0.80);
});

// RF9 (docs/12_REFINE.md): "Sundown, set once" collapsed Auto/Manual, the
// full-night-rate seg and Window/Moment pacing onto one "How deep the
// night goes" choice (Off/Gentle/Medium/Deep, Deepest added by DEEP1
// docs/27_DEEPEST.md) -- depthKeyFor() is the pure
// mapping both src/wiring/sundown.js's click handler and
// src/storage/meta.js's restore-time sync use.
test('depthKeyFor: auto off is always Off, regardless of target', () => {
  assert.equal(depthKeyFor(false, 0.80), 'off');
  assert.equal(depthKeyFor(false, 0.75), 'off');
  assert.equal(depthKeyFor(false, 0.70), 'off');
});

test('depthKeyFor: the four auto targets map back onto their own button', () => {
  assert.equal(depthKeyFor(true, 0.85), 'gentle');
  assert.equal(depthKeyFor(true, 0.80), 'medium');
  assert.equal(depthKeyFor(true, 0.75), 'deep');
  assert.equal(depthKeyFor(true, 0.70), 'deepest');
});

test('depthKeyFor: an unrecognized saved target falls back to Medium, not Off', () => {
  assert.equal(depthKeyFor(true, 0.9), 'medium');
  assert.equal(depthKeyFor(true, 0.72), 'medium'); // between two depths, not snapped
});

test('depthKeyFor: every key in DEPTH_TARGETS round-trips through its own target', () => {
  for (const [key, target] of Object.entries(DEPTH_TARGETS)) {
    assert.equal(depthKeyFor(true, target), key);
  }
});

// RF27 (docs/12_REFINE.md): "show the number next to the sound" — one pure
// helper every rate reader (the depth caption above, player/clock.js's
// #rateOut and #trackSpecPhase) shows a rate change through.
// UN11 (docs/36_UNIFORMITY.md point 2): the player's own line-two wording
// -- "0.80× · about 3¾ semitones lower" -- the plan's own example.
// SD6 (docs/74_SUNDOWN.md): turning the dial past midnight stays in the
// day the sun's events are for. Going on a day later than all of them read as
// night at any hour.
test('nowClock: a preview past midnight, either way, is still a time of day', t => {
  const at = (h, m = 0) => new Date(2026, 11, 26, h, m);
  const keep = S.sun;
  S.sun = { lat: 40.71, lon: -74, dawn: at(6, 48), rise: at(7, 19), noon: at(11, 57), set: at(16, 35), dusk: at(17, 5), ok: true };
  Object.assign(S, { mode: 'vinyl', auto: true, target: 0.80, pace: 'window', nightPitch: 'slowed' });
  const show = (from, min) => { t.mock.timers.setTime(from.getTime()); S.previewMin = min; return [nowClock().getHours(), currentDayPosition().phase, computeRate()]; };
  t.mock.timers.enable({ apis: ['Date'], now: at(22, 30).getTime() });
  assert.deepEqual(show(at(22, 30), 0), [22, 'night', 0.80]);
  assert.deepEqual(show(at(22, 30), 600), [8, 'morning', 1]);
  assert.deepEqual(show(at(22, 30), 1440 * 2 + 15 * 60), [13, 'afternoon', 1]);
  assert.deepEqual(show(at(13), 24 * 60), [13, 'afternoon', 1]);
  assert.deepEqual(show(at(9), -12 * 60), [21, 'night', 0.80]);
  S.previewMin = 0; S.sun = keep;
});
