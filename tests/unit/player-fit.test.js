// FT2 (docs/41_FIT.md): the full player fits on one screen by shrinking the
// platter by exactly the overflow, never below a floor, and the old
// max-height:700px switches are gone in favour of height-scaled spacing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fittedPlatterSize, PLATTER_MIN_PX, OWN_LAYOUT_CLASSES, wirePlayerFit } from '../../src/shell/player-fit.js';
import { tickerDistance, tickerSeconds, fitLineTicker } from '../../src/util/line-ticker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STYLES_DIR = path.join(__dirname, '..', '..', 'src', 'styles');

test('FT2: no override when the player already fits', () => {
  assert.equal(fittedPlatterSize(342, 0), null);
  assert.equal(fittedPlatterSize(342, -40), null);
});

test('FT2: the platter shrinks by exactly the overflow', () => {
  assert.equal(fittedPlatterSize(342, 58), 284);
  assert.equal(fittedPlatterSize(342, 10.4), 331);
});

test('FT2: the platter never shrinks below the floor', () => {
  assert.equal(fittedPlatterSize(342, 400), PLATTER_MIN_PX);
  // a platter already under the floor (very narrow screen) isn't grown
  assert.equal(fittedPlatterSize(150, 30), 150);
});

test('FT2: no unmeasured platter (closed, detached) gets an override', () => {
  assert.equal(fittedPlatterSize(0, 50), null);
  assert.equal(fittedPlatterSize(NaN, 50), null);
});

test('FT2: no stylesheet switches the player layout at max-height:700px', () => {
  for(const f of readdirSync(STYLES_DIR).filter(n => n.endsWith('.css'))){
    const text = readFileSync(path.join(STYLES_DIR, f), 'utf8');
    assert.ok(!/max-height:\s*700px/.test(text), `${f} still has a max-height:700px rule`);
  }
});

test('FX1: a line scrolls only when it is wider than its box', () => {
  assert.equal(tickerDistance(120, 160), 0);
  assert.equal(tickerDistance(160.6, 160), 0);
  assert.equal(tickerDistance(231.2, 160), 72);
  assert.equal(tickerSeconds(30), 6);
  assert.equal(tickerSeconds(300), 14);
});

const fakeBox = (scrollWidth, clientWidth) => {
  const cls = new Set(), props = {};
  return { scrollWidth, clientWidth, props, cls,
    classList: { add: (...c) => c.forEach(x => cls.add(x)), remove: (...c) => c.forEach(x => cls.delete(x)), contains: c => cls.has(c) },
    style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: k => { delete props[k]; } } };
};

test('FX1: a long title scrolls, measured on its own box, and a short one stays still', () => {
  const long = fakeBox(420, 340);
  fitLineTicker(long);
  assert.ok(long.cls.has('ticking'));
  assert.equal(long.props['--tick-dist'], '80px');
  const short = fakeBox(200, 340);
  fitLineTicker(short);
  assert.ok(!short.cls.has('ticking'));
  assert.equal(short.props['--tick-dist'], undefined);
});

const CSS = () => readdirSync(STYLES_DIR).filter(n => n.endsWith('.css'))
  .map(f => readFileSync(path.join(STYLES_DIR, f), 'utf8')).join('\n');

test('FX1: on phones the title and the artist and album line are one line, and the sound line keeps room for two', () => {
  const css = readFileSync(path.join(STYLES_DIR, '03-sleeve-pull.css'), 'utf8');
  assert.match(css, /\.now h2#trackName\{[^}]*calc\(var\(--fs-giant\) \* \.66\)[^}]*white-space:nowrap/);
  assert.match(css, /\.now #trackBy\{[^}]*white-space:nowrap/);
  assert.match(css, /\.now #trackSpec\{[^}]*min-height:calc\(2em \* var\(--lh-caption\)\)/);
  assert.ok(!/long-title/.test(CSS()), 'the two-to-three-line title step is gone');
});

test('FX1: scrolling stops under Reduce Motion, and only there', () => {
  const css = readFileSync(path.join(STYLES_DIR, '03-sleeve-pull.css'), 'utf8');
  assert.match(css, /\.now \.line-ticker\.ticking\{[^}]*animation:line-tick/);
  const reduced = css.slice(css.indexOf('(prefers-reduced-motion:reduce)'));
  assert.match(reduced, /\.now \.line-ticker\.ticking\{animation:none/);
});

test('FX1: the record is measured with the rows that come and go at their largest', () => {
  const css = readFileSync(path.join(STYLES_DIR, '03-sleeve-pull.css'), 'utf8');
  assert.match(css, /\.fit-measure #trackSpecPhase\{display:block;visibility:hidden/);
  assert.match(css, /\.fit-measure #restingCard\{display:none/);
  assert.deepEqual(OWN_LAYOUT_CLASSES, ['focus-on', 'lyrics-on']);
});

// The player used to watch .player-layout, which is display:contents on
// phones: no box, so the observer never fired and a longer title pushed the
// controls off the screen until the window next resized.
test('the player watches elements that have a box on phones', () => {
  const observed = [], globals = ['document', 'window', 'ResizeObserver', 'MutationObserver'];
  const before = globals.map(k => globalThis[k]);
  const el = id => ({ id, style: { removeProperty(){}, setProperty(){} }, scrollHeight: 0, clientHeight: 0,
    classList: { add(){}, remove(){}, toggle(){}, contains: () => false }, getBoundingClientRect: () => ({ width: 0, height: 0 }) });
  globalThis.document = { getElementById: el, querySelector: el,
    createRange: () => ({ selectNodeContents(){}, getClientRects: () => [] }) };
  globalThis.window = { addEventListener(){}, matchMedia: () => ({ matches: false }) };
  globalThis.ResizeObserver = class { observe(t){ observed.push(t.id); } };
  globalThis.MutationObserver = class { observe(){} };
  try{ wirePlayerFit(); } finally { globals.forEach((k, i) => { globalThis[k] = before[i]; }); }

  assert.ok(observed.includes('trackName'));
  assert.ok(observed.includes('trackBy'));
  const css = CSS();
  for(const id of observed) assert.ok(!new RegExp(`${id}\\s*\\{[^}]*display:\\s*contents`).test(css), `${id} is display:contents`);
});
