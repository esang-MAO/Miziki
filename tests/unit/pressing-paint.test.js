// PX2 (docs/48_PRESSINGS_REDESIGN.md): the painted splatter. The unit
// tests have no real canvas, so a small recording fake stands in: every
// call the painter makes is written down, and toDataURL() returns a data
// URL built from that record, so two paintings match only when the
// painter drew exactly the same thing.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const paint = await import('../../src/record-art/pressing-paint.js');
const { VARIANT_DEFS, variantBackground, getVariantDef } = await import('../../src/record-art/tiers.js');

function fakeCanvas(){
  const log = [];
  const ctx = new Proxy({}, {
    get(target, prop){
      if(prop in target) return target[prop];
      if(prop === 'createRadialGradient' || prop === 'createLinearGradient'){
        return (...args) => { log.push(prop + args.map(n => Math.round(n)).join(',')); return { addColorStop(o, c){ log.push('stop' + o + c); } }; };
      }
      return (...args) => { log.push(String(prop) + args.map(n => typeof n === 'number' ? n.toFixed(3) : String(n)).join(',')); };
    },
    set(target, prop, value){ target[prop] = value; log.push(String(prop) + '=' + value); return true; },
  });
  let made = 0;
  return {
    width: 0, height: 0, log,
    getContext(){ return ctx; },
    toDataURL(type){ made++; return 'data:' + type + ';base64,' + Buffer.from(log.join('|')).toString('base64').slice(0, 64) + '#' + log.length + '#' + simpleHash(log.join('|')); },
    get made(){ return made; },
  };
}
function simpleHash(s){ return paint.seedFrom(s).toString(16); }

const SPLATTERS = Object.entries(VARIANT_DEFS).filter(([, d]) => d.pattern === 'splatter');

beforeEach(() => {
  paint.clearPressingCache();
  paint.setCanvasMaker(() => fakeCanvas());
});

test('PX2: all five splatter pressings are painted', () => {
  assert.deepEqual(SPLATTERS.map(([id]) => id).sort(), ['coral-teal', 'ember', 'mauve-measles', 'soot', 'verdigris-jet']);
  for(const [id, def] of SPLATTERS){
    assert.ok(paint.paints(def), id);
    const url = paint.pressingImage(def, 'artist|album', 'large');
    assert.ok(url && url.startsWith('data:image/jpeg'), id + ' painted no image');
  }
});

test('PX2: the same album and size give the same image, two albums give different ones', () => {
  const def = getVariantDef('soot');
  const a1 = paint.pressingImage(def, 'nina simone|pastel blues', 'large');
  paint.clearPressingCache();
  const a2 = paint.pressingImage(def, 'nina simone|pastel blues', 'large');
  const b = paint.pressingImage(def, 'john coltrane|ballads', 'large');
  assert.equal(a1, a2, 'the same seed painted twice should match');
  assert.notEqual(a1, b, 'two albums should get two patterns');
});

test('PX2: the seeded random source is stable across runs', () => {
  const r = paint.mulberry32(paint.seedFrom('artist|album'));
  const first = [r(), r(), r()];
  const again = paint.mulberry32(paint.seedFrom('artist|album'));
  assert.deepEqual([again(), again(), again()], first);
  assert.ok(first.every(n => n >= 0 && n < 1));
});

test('PX2: a cached image is reused, not painted again', () => {
  let made = 0;
  paint.setCanvasMaker(() => { made++; return fakeCanvas(); });
  const def = getVariantDef('ember');
  const one = paint.pressingImage(def, 'x|y', 'small');
  const two = paint.pressingImage(def, 'x|y', 'small');
  assert.equal(one, two);
  assert.equal(made, 1);
  // a different size is its own image
  paint.pressingImage(def, 'x|y', 'large');
  assert.equal(made, 2);
});

test('PX2: the cache stops at its limit, dropping the least recently used', () => {
  const def = getVariantDef('coral-teal');
  const first = paint.pressingImage(def, 'album-0', 'small');
  for(let i = 1; i < paint.PRESSING_CACHE_LIMIT + 20; i++){
    paint.pressingImage(def, 'album-' + i, 'small');
    if(i === 5) paint.pressingImage(def, 'album-0', 'small');   // keep album-0 fresh for a while
  }
  assert.equal(paint.pressingCacheSize(), paint.PRESSING_CACHE_LIMIT);
  let made = 0;
  paint.setCanvasMaker(() => { made++; return fakeCanvas(); });
  paint.pressingImage(def, 'album-1', 'small');
  assert.equal(made, 1, 'an early entry should have been dropped and painted again');
  assert.ok(first);
});

test('PX2: no seed falls back to the pressing\'s own name', () => {
  const def = getVariantDef('mauve-measles');
  assert.equal(paint.pressingImage(def, undefined, 'small'), paint.pressingImage(def, def.name, 'small'));
});

test('PX2: variantBackground() uses the painted image when there is a canvas', () => {
  const def = getVariantDef('soot');
  const bg = variantBackground(def, null, 'a|b', 'small');
  assert.ok(bg.startsWith('url("data:image/jpeg'), bg.slice(0, 40));
  assert.ok(bg.endsWith('") center/cover'));
});

test('PX2: with no canvas, variantBackground() returns today\'s dots', () => {
  paint.setCanvasMaker(() => null);
  const def = getVariantDef('soot');
  const bg = variantBackground(def, null, 'a|b', 'large');
  assert.ok(bg.startsWith('radial-gradient(circle at 18% 22%,' + def.ink + ' 0 3%,transparent 4%)'), bg.slice(0, 80));
  assert.equal(paint.pressingImage(def, 'a|b'), null);
});

test('PX2: a canvas that throws falls back too, and is not cached', () => {
  paint.setCanvasMaker(() => ({ getContext(){ throw new Error('no 2d'); } }));
  const def = getVariantDef('ember');
  assert.equal(paint.pressingImage(def, 'a|b'), null);
  assert.equal(paint.pressingCacheSize(), 0);
});

test('PX2: patterns that are not painted are left to CSS', () => {
  for(const [id, def] of Object.entries(VARIANT_DEFS)){
    if(def.pattern === 'splatter') continue;
    assert.equal(paint.pressingImage(def, 'a|b'), null, id);
  }
});

test('PX2: paintedCanvas() hands back a canvas at the asked size for the share card', () => {
  const cv = paint.paintedCanvas(getVariantDef('verdigris-jet'), 'a|b', 200);
  assert.equal(cv.width, 200);
  assert.equal(cv.height, 200);
  assert.equal(paint.paintedCanvas(getVariantDef('jet'), 'a|b', 200), null);
});
