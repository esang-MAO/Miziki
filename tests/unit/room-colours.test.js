// PS1 (docs/50_PROFILE_SIDES.md): the room colours and the flat shelf and
// turntable; PS2: the flat wall. Checks the stylesheet against src/profile/shelf-finish.js,
// that no wood is left in the shelf or turntable rules, and that every
// turntable still renders every one of its parts with an outline to draw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(here, '../../src/styles/18-storefront.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

// Every top-level rule as [selector, body].
function rules(){
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while((m = re.exec(css))) out.push([m[1].trim(), m[2]]);
  return out;
}
function prop(body, name){
  const esc = name.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
  const m = new RegExp('(?:^|;)\\s*' + esc + '\\s*:\\s*([^;]+)').exec(body);
  return m ? m[1].trim() : null;
}

// A fake document just big enough for util/dom.js's el().
function fakeEl(tag){
  return {
    tagName: tag, className: '', children: [], attrs: {}, style: {props: {}, setProperty(k, v){ this.props[k] = v; }},
    classList: {_el: null, add(c){ this._el.className += ' ' + c; }},
    setAttribute(k, v){ this.attrs[k] = String(v); }, getAttribute(k){ return this.attrs[k] ?? null; },
    appendChild(c){ this.children.push(c); return c; },
    querySelector(){ return null; },
  };
}
globalThis.document = {createElement(tag){ const e = fakeEl(tag); e.classList._el = e; return e; }};

const { SHELF_FINISHES } = await import('../../src/profile/shelf-finish.js');
const { TURNTABLE_LINEUP, renderTurntable } = await import('../../src/profile/turntable.js');

test('every room colour id has one CSS block holding the same four values as SHELF_FINISHES', () => {
  const all = rules();
  SHELF_FINISHES.forEach(f => {
    const sel = f.id === 'walnut' ? '[data-finish]' : '[data-finish="' + f.id + '"]';
    const found = all.filter(([s]) => s === sel);
    assert.equal(found.length, 1, sel);
    const body = found[0][1];
    const norm = v => v && v.replace(/\s+/g, '');
    assert.equal(norm(prop(body, '--room-shape')), norm(f.shape), f.id + ' shape');
    assert.equal(norm(prop(body, '--room-shape-2')), norm(f.shape2), f.id + ' shape2');
    assert.equal(norm(prop(body, '--room-edge')), norm(f.edge), f.id + ' edge');
    assert.equal(norm(prop(body, '--room-sky')), norm(f.sky), f.id + ' sky');
  });
});

// PS6: the colour is the sky behind the room (the Dec 17 sketch), not a
// tint on the room's pieces. Sundown's sky is the sketch's dusk.
test('PS6: every room colour is a sky, and Sundown is the sketch\'s dusk', () => {
  SHELF_FINISHES.forEach(f => assert.match(f.sky, /^linear-gradient\(175deg,/, f.id));
  const sundown = SHELF_FINISHES.find(f => f.id === 'walnut');
  assert.equal(sundown.sky, 'linear-gradient(175deg,#3B3150 0%,#B4604E 58%,#E9A24A 100%)');
  SHELF_FINISHES.forEach(f => assert.ok(!/var\(--sky/.test(f.shape + f.shape2), f.id + ' shapes are fixed'));
});

test('PS6: side A stands in the room colour\'s sky, painted over the page', () => {
  const all = rules();
  const holder = all.find(([s]) => s === '.profile-sides');
  assert.equal(prop(holder[1], 'z-index'), '0', 'the holder is its own stacking group');
  assert.equal(prop(holder[1], 'position'), 'relative');
  assert.match(prop(holder[1], '--room-back-a'), /var\(--room-sky\)$/);
  const sky = all.find(([s]) => s === '.profile-sides::before');
  assert.equal(prop(sky[1], 'background'), 'var(--room-back-a)');
  assert.equal(prop(sky[1], 'position'), 'fixed');
  const swatch = all.find(([s]) => s === '.shelf-finish-chip');
  assert.equal(prop(swatch[1], 'background'), 'var(--room-sky)');
  assert.ok(!/--room-wash/.test(css), 'no wash is left');
});

// PS7: side B stands in the same sky, falling to near black by the
// bottom (the sketch's record side), instead of the plain page.
test('PS7: side B keeps the room colour\'s sky, darkened toward the bottom', () => {
  const all = rules();
  const holder = all.find(([s]) => s === '.profile-sides');
  const back = prop(holder[1], '--room-back-b');
  assert.match(back, /^linear-gradient\(175deg,rgba\(16,26,32,0\) 0%,.*#101A20 100%\),var\(--room-sky\)$/);
  const b = all.find(([s]) => s === '.profile-sides[data-side="b"]::before');
  assert.equal(prop(b[1], 'background'), 'var(--room-back-b)');
  assert.equal(prop(b[1], 'opacity'), null, 'no longer hidden');
  const desk = readFileSync(path.join(here, '../../src/styles/23-desktop.css'), 'utf8');
  assert.match(desk, /\.profile-sides\[data-side="b"\]::before\{background:var\(--room-back-a\)\}/,
    'desktop shows both sides over side A\'s sky');
});

test('PS7: the cover\'s name and counts sit across it over a dark fade, and the inner sleeves are paper', () => {
  const all = rules();
  const band = all.find(([s]) => s === '.record-front-band');
  assert.equal(prop(band[1], 'position'), 'absolute');
  assert.equal(prop(band[1], 'bottom'), '0');
  assert.match(prop(band[1], 'background'), /^linear-gradient\(180deg,rgba\(7,8,12,0\),rgba\(7,8,12,\.85\)\)$/);
  const front = all.find(([s]) => s === '.record-front');
  assert.equal(prop(front[1], 'border-radius'), '4px');
  const pocket = all.find(([s]) => s === '.record-sleeve-pocket');
  assert.equal(prop(pocket[1], 'background'), '#E4DCCD');
  const lip = all.find(([s]) => s === '.record-sleeve-paper');
  assert.equal(prop(lip[1], 'background'), 'inherit');
  assert.ok(!/record-sleeve-paper\{[^}]*--room-shape/.test(css), 'the sleeve is no longer the room colour');
});

test('no --wood- token is left in the shelf or turntable rules', () => {
  const shelfOrDeck = /\.shelf-unit|\.shelf-cell|\.shelf-finish|\.tt\b|\.tt-|\.turntable-pick/;
  const bad = rules().filter(([s, b]) => shelfOrDeck.test(s) && /--wood-/.test(b)).map(([s]) => s);
  assert.deepEqual(bad, []);
});

test('the shelf and turntable rules draw no grain or shaded gradient', () => {
  // the frame and deck parts only -- the spines, covers and record on them
  // aren't the room and keep their own colour
  const shelfOrDeck = /^(?:\.shelf-unit-(?:topcap|post|fullrail|rail-half|bottomrail|plinth)|\.shelf-cell(?:-strip)?|\.tt-(?:standard|console|deck|clear|broadcast|horn|linear|upright|slate|radiogram|lathe) \.tt-s\d+|\.tt-p|\.tt-chrome)$/;
  const keepsRecord = /\.tt-upright \.tt-s3/; // the standing record keeps its grooves
  const bad = rules()
    .filter(([s, b]) => shelfOrDeck.test(s) && !keepsRecord.test(s) && /gradient\(/.test(b))
    .map(([s]) => s);
  assert.deepEqual(bad, []);
});

test('all eleven turntables render every part, each with an outline in the stylesheet', () => {
  assert.equal(TURNTABLE_LINEUP.length, 11);
  const all = rules();
  TURNTABLE_LINEUP.forEach(({id}) => {
    const wrap = renderTurntable(id, true, null, false);
    assert.equal(wrap.attrs['data-model'], id);
    assert.ok(wrap.className.includes('tt-' + id), id);
    const parts = [];
    const walk = e => e.children.forEach(c => { parts.push(c); walk(c); });
    walk(wrap);
    const drawn = parts.filter(p => /\btt-p\b/.test(p.className));
    assert.ok(drawn.length >= 6, id + ' parts');
    drawn.forEach(p => {
      const cls = p.className.split(/\s+/).find(c => /^tt-s\d+$/.test(c));
      const sel = '.tt-' + id + ' .' + cls;
      const rule = all.find(([s]) => s === sel);
      assert.ok(rule, sel + ' has a rule');
      ['left', 'top', 'width', 'height'].forEach(k => assert.ok(prop(rule[1], k), sel + ' ' + k));
    });
    assert.ok(parts.some(p => /\btt-rec\b/.test(p.className)), id + ' has its record');
  });
});

// PS2: the wall leaves wood too, so no wood token is left anywhere.
const stylesDir = path.join(here, '../../src/styles');
const { readdirSync } = await import('node:fs');
const allCss = readdirSync(stylesDir).filter(f => f.endsWith('.css'))
  .map(f => [f, readFileSync(path.join(stylesDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')]);

test('PS2: no --wood- token is left in any stylesheet', () => {
  allCss.forEach(([f, text]) => assert.ok(!text.includes('--wood-'), f));
});

test('PS2: the wall rail and the lamp are drawn in the room colour', () => {
  const all = rules();
  const rail = all.find(([s]) => s === '.store-wall-rail');
  assert.equal(prop(rail[1], 'background'), 'var(--room-shape)');
  for(const sel of ['.store-wall-lamp-cord', '.store-wall-lamp-shade']){
    const found = all.find(([s]) => s === sel);
    assert.ok(found, sel);
    assert.equal(prop(found[1], 'background'), 'var(--room-shape-2)', sel);
  }
  const pin = all.find(([s]) => s === '.store-ledge-pin');
  assert.equal(prop(pin[1], 'transform'), null, 'the pins no longer tilt');
});

// PS6: the lamp is always on, as the sketch draws it; night only makes
// its glow fuller.
test('PS6: the lamp\'s bulb and glow are lit at every time of day', () => {
  const all = rules();
  const bulb = all.find(([s]) => s === '.store-wall-lamp-bulb');
  assert.equal(prop(bulb[1], 'background'), '#FFD696');
  const glow = all.find(([s]) => s === '.store-wall-light-glow');
  assert.equal(prop(glow[1], 'opacity'), '.55');
  assert.match(css, /:root\[data-day-phase="night"\] \.store-wall-light-glow\{opacity:1\}/);
  assert.ok(!/store-wall-light-(cool|gold|dim)/.test(css), 'the old layers are gone');
});

test('PS2: Caveat is gone from the room (wall, ledge, shelf, turntables)', () => {
  const room = /\.(store-wall|store-ledge|shelf-|cube-|tt\b|tt-)/;
  rules().filter(([s]) => room.test(s)).forEach(([s, body]) => {
    assert.ok(!body.includes('var(--hand)'), s);
  });
});

// PS8: the sky is drawn over every unpositioned block on the page, so the
// profile's header (the plate, the Room/Record switch, the gear) has to
// stand above it.
test('PS8: the profile header stands above the sky', () => {
  const header = readFileSync(path.join(here, '../../src/styles/01-header.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const m = /\.top\.on-profile\{([^}]*)\}/.exec(header);
  assert.ok(m, '.top.on-profile');
  assert.equal(prop(m[1], 'position'), 'relative');
  assert.ok(Number(prop(m[1], 'z-index')) > 0, 'above .profile-sides (z-index 0)');
  assert.equal(prop(m[1], 'background'), null, 'no background, so the sky shows behind it');
  const holder = rules().find(([s]) => s === '.profile-sides');
  assert.equal(prop(holder[1], 'z-index'), '0');
});

