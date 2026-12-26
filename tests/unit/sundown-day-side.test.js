// SD1-SD3 (docs/74_SUNDOWN.md): the way back to now, the amber arc's place on
// the ring, and what the row under the dial says about location. Mocked at
// the edges only; the dial, its gesture and location.js are the real ones.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.document = globalThis.document || { querySelector: () => null, querySelectorAll: () => [], documentElement: { style: {} } };
globalThis.window = globalThis.window || globalThis;
globalThis.matchMedia = globalThis.matchMedia || (() => ({ matches: false, addEventListener() {} }));
const src = p => new URL('../../src/' + p, import.meta.url).href;
let drawn = 0;
mock.module(src('player/clock.js'), { namedExports: { drawSun: () => { drawn++; } } });
mock.module(src('storage/meta.js'), { namedExports: { queueSave: () => {} } });

const { S } = await import('../../src/state.js');
const { risingArcGradient } = await import('../../src/sundown/dial-view.js');
const { shortWay, glidePreview, stopGlide, setPreviewMinutes } = await import('../../src/sundown/dial-gesture.js');
const { askLocation, initLocationPrompt } = await import('../../src/sundown/location.js');

test('risingArcGradient: drawn at the marker\'s own angles, with no turn of its own', () => {
  assert.equal(risingArcGradient(null), 'none');
  const g = risingArcGradient({ fromDeg: 183, toDeg: 247.5 });
  assert.doesNotMatch(g, /from \d/, 'a `from` angle put the arc over the afternoon');
  assert.match(g, /transparent 183\.00deg, var\(--amber\) 183\.00deg, var\(--amber\) 247\.50deg/);
  assert.match(risingArcGradient({ fromDeg: 350, toDeg: 10 }), /350\.00deg.*370\.00deg/, 'the short way over the top');
});

test('shortWay: the same time of day, never more than half a turn away', () => {
  assert.equal(shortWay(0), 0);
  assert.equal(shortWay(600), 600);
  assert.equal(shortWay(-600), -600);
  assert.equal(shortWay(900), -540);
  assert.equal(shortWay(1440 * 3 + 90), 90);
  assert.equal(shortWay(-1440 * 2 - 90), -90);
});

test('glidePreview: ends exactly where it was sent, and stops when something else takes over', () => {
  let frame = null;
  const keep = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
  globalThis.requestAnimationFrame = f => { frame = f; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = null; };
  const t0 = performance.now();
  setPreviewMinutes(1440 + 300);
  glidePreview(0, 600);
  frame(t0 + 300);
  assert.ok(S.previewMin > 0 && S.previewMin < 300, 'part of the way, by the short road: ' + S.previewMin);
  frame(t0 + 5000);
  assert.equal(S.previewMin, 0);
  setPreviewMinutes(300);
  glidePreview(0, 600);
  frame(performance.now() + 100);
  const held = S.previewMin;
  stopGlide();
  assert.equal(frame, null, 'no more frames');
  assert.equal(S.previewMin, held, 'it stays where the finger caught it');
  S.previewMin = 0;
  [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = keep;
});

test('location: the button until there is an answer, "Location is off" only after a no', () => {
  const store = {};
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } });
  const answer = {};
  const withGeo = geo => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: geo ? { geolocation: { getCurrentPosition: (ok, no) => { answer.ok = ok; answer.no = no; } } } : {} });

  withGeo(true);
  initLocationPrompt();
  assert.equal(S.sun.ask, 'ask');
  assert.equal(answer.ok, undefined, 'boot never asks a new listener by itself');

  askLocation();
  assert.equal(S.sun.ask, 'asking');
  answer.no({ code: 3 });
  assert.equal(S.sun.ask, 'ask', 'no signal in time: try again');
  askLocation();
  const before = drawn;
  answer.no({ code: 1 });
  assert.equal(S.sun.ask, 'off');
  assert.ok(drawn > before, 'and the row is painted again');
  askLocation();
  answer.ok({ coords: { latitude: 40.71, longitude: -74 } });
  assert.equal(S.sun.ask, 'quiet');
  assert.equal(S.sun.lat, 40.71);

  // the next boot on this device asks quietly, and shows no button meanwhile
  S.sun.lat = S.sun.lon = null;
  initLocationPrompt();
  assert.equal(S.sun.ask, 'quiet');
  answer.no({ code: 1 });
  assert.equal(S.sun.ask, 'ask', 'taken back since: offer the button');

  withGeo(false);
  initLocationPrompt();
  assert.equal(S.sun.ask, 'quiet', 'nothing to ask');
});

test('the player\'s Queue icon has a size, so its round button is never empty', () => {
  const css = readFileSync(new URL('../../src/styles/03-sleeve-pull.css', import.meta.url), 'utf8');
  const rule = /\.now-bottom-row \.icon-btn svg\{([^}]*)\}/.exec(css);
  assert.ok(rule);
  assert.match(rule[1], /width:\d+px/);
  assert.match(rule[1], /stroke:/);
});
