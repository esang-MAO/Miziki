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
      if(prop === 'createImageData'){
        return (w, h) => { log.push('imageData' + w + 'x' + h); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; };
      }
      if(prop === 'putImageData'){
        return (img) => { log.push('put' + simpleHash(Buffer.from(img.data.buffer).toString('latin1'))); };
      }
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
    if(def.pattern === 'splatter' || def.pattern === 'marble') continue;
    assert.equal(paint.pressingImage(def, 'a|b'), null, id);
  }
});

test('PX2: paintedCanvas() hands back a canvas at the asked size for the share card', () => {
  const cv = paint.paintedCanvas(getVariantDef('verdigris-jet'), 'a|b', 200);
  assert.equal(cv.width, 200);
  assert.equal(cv.height, 200);
  assert.equal(paint.paintedCanvas(getVariantDef('jet'), 'a|b', 200), null);
});

/* ================= PX3: swirled marbles ================= */

const MARBLES = Object.entries(VARIANT_DEFS).filter(([, d]) => d.pattern === 'marble');
const NEW_MARBLES = { 'lavender-marble': 'uncommon', creamsicle: 'uncommon', 'oxblood-smoke': 'scarce', 'storm-grey': 'scarce' };

// a plain ImageData-backed context, to read the painted pixels back
function pixelCtx(){
  const out = {};
  return {
    out,
    createImageData(w, h){ return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData(img){ out.img = img; },
  };
}
function paintPixels(def, size, seed){
  const ctx = pixelCtx();
  paint.paintMarble(ctx, def, size, seed);
  return ctx.out.img;
}
// the alpha of every pixel in the ring between the label and the rim
function ringAlphas(img){
  const S = img.width, c = S / 2, alphas = [];
  for(let y = 0; y < S; y++) for(let x = 0; x < S; x++){
    const rad = Math.hypot(x - c + 0.5, y - c + 0.5) / c;
    if(rad > 0.4 && rad < 0.9) alphas.push(img.data[(y * S + x) * 4 + 3]);
  }
  return alphas;
}

test('PX3: all eleven marbles, old and new, are painted', () => {
  assert.deepEqual(MARBLES.map(([id]) => id).sort(), [
    'creamsicle', 'jasper', 'lapis', 'lavender-marble', 'malachite', 'moonstone',
    'oxblood-smoke', 'rhodonite', 'serpentine', 'sodalite', 'storm-grey',
  ]);
  for(const [id, def] of MARBLES){
    assert.ok(paint.paints(def), id);
    assert.ok(def.swirl === 'cloud' || def.swirl === 'vein', id + ' has no swirl setting');
    const img = paintPixels(def, 48, paint.seedFrom(id));
    assert.equal(img.data.length, 48 * 48 * 4, id);
    assert.ok(img.data.every(n => Number.isFinite(n)), id);
    const url = paint.pressingImage(def, 'artist|album', 'large');
    assert.ok(url && url.startsWith('data:image/'), id + ' painted no image');
  }
});

test('PX3: an opaque marble is solid between the label and the rim, and is a JPEG', () => {
  for(const [id, def] of MARBLES){
    if(id === 'moonstone') continue;
    assert.ok(ringAlphas(paintPixels(def, 64, 7)).every(a => a === 255), id);
    assert.ok(paint.pressingImage(def, 'a|b', 'small').startsWith('data:image/jpeg'), id);
  }
});

test('PX3: Moonstone keeps its clear body, painted to a PNG', () => {
  const def = getVariantDef('moonstone');
  assert.ok(paint.marbleIsClear(def));
  const alphas = ringAlphas(paintPixels(def, 64, 7));
  assert.ok(alphas.some(a => a < 128), 'expected see-through pixels in the body');
  assert.ok(Math.max(...alphas) > Math.min(...alphas), 'expected the veins to add cover in places');
  assert.ok(paint.pressingImage(def, 'a|b', 'large').startsWith('data:image/png'));
});

test('PX3: the same seed paints the same swirl, two albums paint two', () => {
  const def = getVariantDef('lapis');
  const a1 = paintPixels(def, 40, paint.seedFrom('nina simone|pastel blues')).data;
  const a2 = paintPixels(def, 40, paint.seedFrom('nina simone|pastel blues')).data;
  const b = paintPixels(def, 40, paint.seedFrom('john coltrane|ballads')).data;
  assert.deepEqual(a1, a2);
  assert.notDeepEqual(a1, b);
});

test('PX3: the four new marbles keep their mockup inks; the others draw theirs from body and veins', () => {
  for(const id of Object.keys(NEW_MARBLES)){
    const inks = paint.marbleInks(getVariantDef(id));
    assert.equal(inks, getVariantDef(id).swirlInks, id);
    assert.equal(inks.length, 3, id);
  }
  const lapis = paint.marbleInks(getVariantDef('lapis'));
  assert.ok(lapis.some(k => k.mode === 'vein' && k.color === getVariantDef('lapis').veins));
  assert.ok(lapis.some(k => k.color === getVariantDef('lapis').flecks), 'Lapis keeps its gold flecks');
  const serp = paint.marbleInks(getVariantDef('serpentine'));
  assert.ok(serp.some(k => k.mode === 'cloud' && k.color === getVariantDef('serpentine').veins && k.alpha >= 0.7), 'a cloud marble leads with soft clouds');
  assert.ok(getVariantDef('oxblood-smoke').swirlInks.some(k => k.color === '#D2303C'), 'Oxblood Smoke gets red flecks');
});

test('PX3: a marble is painted smaller than a splatter, and the share card caps it', () => {
  let px = 0;
  paint.setCanvasMaker(() => { const cv = fakeCanvas(); return new Proxy(cv, { set(t, k, v){ if(k === 'width') px = v; t[k] = v; return true; } }); });
  paint.pressingImage(getVariantDef('jasper'), 'a|b', 'large');
  assert.equal(px, paint.MARBLE_SIZES.large);
  paint.pressingImage(getVariantDef('jasper'), 'a|b', 'small');
  assert.equal(px, paint.MARBLE_SIZES.small);
  const cv = paint.paintedCanvas(getVariantDef('jasper'), 'a|b', 2000);
  assert.ok(cv.width <= 640);
});

test('PX3: variantBackground() uses the painted swirl, and keeps the stripes with no canvas', () => {
  const def = getVariantDef('jasper');
  const bg = variantBackground(def, null, 'a|b', 'small');
  assert.ok(bg.startsWith('url("data:image/jpeg'), bg.slice(0, 40));
  paint.clearPressingCache();
  paint.setCanvasMaker(() => null);
  assert.ok(variantBackground(def, null, 'a|b', 'small').startsWith('repeating-linear-gradient(62deg,'));
});

test('PX3: the four new marbles are in the effects shelf at their bands, and nowhere else', async () => {
  const { EFFECT_IDS, SOLID_IDS, RARE_IDS, ZOETROPE_IDS } = await import('../../src/record-art/tiers.js');
  for(const [id, band] of Object.entries(NEW_MARBLES)){
    const def = getVariantDef(id);
    assert.ok(EFFECT_IDS.includes(id), id);
    assert.equal(def.family, 'effects', id);
    assert.equal(def.band, band, id);
    assert.equal(def.pattern, 'marble', id);
    assert.ok(!SOLID_IDS.includes(id) && !RARE_IDS.includes(id) && !ZOETROPE_IDS.includes(id), id);
  }
});
