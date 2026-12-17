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
    assert.equal(norm(prop(body, '--room-wash')), norm(f.wash), f.id + ' wash');
  });
});

test('Sundown takes its shapes from the live sky', () => {
  const sundown = SHELF_FINISHES.find(f => f.id === 'walnut');
  assert.match(sundown.shape, /var\(--sky2\)/);
  assert.match(sundown.shape2, /var\(--sky2\)/);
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
  for(const sel of ['.store-wall-rail', '.store-wall-lamp-plate', '.store-wall-lamp-arm']){
    const found = all.find(([s]) => s === sel);
    assert.ok(found, sel);
    assert.equal(prop(found[1], 'background'), 'var(--room-shape)', sel);
  }
  const shade = all.find(([s]) => s === '.store-wall-lamp-shade');
  assert.match(shade[1], /background:var\(--room-shape\)/);
  const pin = all.find(([s]) => s === '.store-ledge-pin');
  assert.equal(prop(pin[1], 'transform'), null, 'the pins no longer tilt');
});

test('PS2: the wall light layers still follow data-day-phase', () => {
  for(const layer of ['cool', 'gold', 'dim', 'glow']){
    assert.match(css, new RegExp(':root\\[data-day-phase="[a-z]+"\\] \\.store-wall-light-' + layer + '\\b'), layer);
  }
});

test('PS2: Caveat is gone from the room (wall, ledge, shelf, turntables)', () => {
  const room = /\.(store-wall|store-ledge|shelf-|cube-|tt\b|tt-)/;
  rules().filter(([s]) => room.test(s)).forEach(([s, body]) => {
    assert.ok(!body.includes('var(--hand)'), s);
  });
});
