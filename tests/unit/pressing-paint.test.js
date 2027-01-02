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

test('PX2 + PS1: all eleven splatter pressings are painted', () => {
  assert.deepEqual(SPLATTERS.map(([id]) => id).sort(), ['chalk-indigo', 'coral-teal', 'ember', 'ink-bone', 'mauve-measles',
    'pine-chalk', 'rose-petrol', 'saffron-jet', 'soot', 'verdigris-jet', 'vermilion-chalk']);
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

// FB4 (docs/81_FIVE_BOOKS.md): each streak turns the golden angle from the
// last, so no record is left with a bare wedge.
test('FB4: a splatter reaches all the way round, and starts somewhere else on each record', () => {
  const def = getVariantDef('coral-teal'), TAU = Math.PI * 2, firsts = new Set();
  for(const key of ['a|one', 'b|two', 'c|three', 'd|four', 'e|five']){
    const cv = fakeCanvas();
    paint.paintSplatter(cv.getContext('2d'), def, 512, paint.seedFrom(key));
    const turns = cv.log.filter(l => l.startsWith('rotate')).map(l => ((Number(l.slice(6)) % TAU) + TAU) % TAU);
    firsts.add(turns[0].toFixed(2));
    const round = turns.slice().sort((x, y) => x - y);
    const gaps = round.map((v, i) => (i ? v - round[i - 1] : v + TAU - round[round.length - 1]));
    assert.ok(Math.max(...gaps) < 0.08, key + ' has a gap of ' + Math.max(...gaps).toFixed(3));
  }
  assert.equal(firsts.size, 5);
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
  const first = paint.pressingImage(def, 'album-0', 'large');
  for(let i = 1; i < paint.PRESSING_CACHE_LIMIT + 20; i++){
    paint.pressingImage(def, 'album-' + i, 'large');
    if(i === 5) paint.pressingImage(def, 'album-0', 'large');   // keep album-0 fresh for a while
  }
  assert.equal(paint.pressingCacheSize(), paint.PRESSING_CACHE_LIMIT);
  let made = 0;
  paint.setCanvasMaker(() => { made++; return fakeCanvas(); });
  paint.pressingImage(def, 'album-1', 'large');
  assert.equal(made, 1, 'an early entry should have been dropped and painted again');
  assert.ok(first);
});

test('small paintings are kept apart: a whole chart of them stays, and drops no large one', () => {
  const def = getVariantDef('coral-teal');
  paint.pressingImage(def, 'on the platter', 'large');
  const chart = Object.keys(VARIANT_DEFS).length;
  assert.ok(paint.SMALL_CACHE_LIMIT >= chart, 'room for every pressing there is');
  for(let i = 0; i < chart; i++) paint.pressingImage(def, 'chip-' + i, 'small');
  let made = 0;
  paint.setCanvasMaker(() => { made++; return fakeCanvas(); });
  for(let i = 0; i < chart; i++) paint.pressingImage(def, 'chip-' + i, 'small');
  paint.pressingImage(def, 'on the platter', 'large');
  assert.equal(made, 0);
  for(let i = 0; i < paint.SMALL_CACHE_LIMIT; i++) paint.pressingImage(def, 'more-' + i, 'small');
  assert.equal(paint.pressingCacheSize(), paint.SMALL_CACHE_LIMIT + 1);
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
    if(['splatter', 'marble', 'swirl', 'smoke', 'cloud', 'galaxy', 'aurora', 'burst', 'split', 'tri-split', 'pinwheel', 'ring', 'core', 'target', 'nychthemeron', 'glow', 'liquid', 'black-ice',
      'quad', 'butterfly', 'haze', 'spiral', 'corona', 'speckle-split',
      'constellation', 'seal', 'taijitu', 'bagua', 'kongo', 'pour', 'dye'].includes(def.pattern)) continue;
    if(def.pattern === 'solid' && def.finish === 'translucent') continue;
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

test('PX3 + PS1: all nineteen marbles, old and new, are painted', () => {
  assert.deepEqual(MARBLES.map(([id]) => id).sort(), [
    'amethyst', 'carnelian', 'creamsicle', 'jasper', 'labradorite', 'lapis', 'lavender-marble', 'malachite',
    'moonstone', 'moss-agate', 'oxblood-smoke', 'rhodonite', 'rose-quartz', 'serpentine', 'snowflake-obsidian',
    'sodalite', 'spiderweb-turquoise', 'storm-grey', 'tigers-eye',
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

/* ================= plan 49 RP1: swirl, smoke, cloud, galaxy, Aurora ================= */

const RP1 = Object.entries(VARIANT_DEFS).filter(([, d]) => ['swirl', 'smoke', 'cloud', 'galaxy', 'aurora'].includes(d.pattern));
const RP1_CLEAR = ['smoke', 'cloud', 'aurora'];
function paintEffectPixels(def, size, seed){
  const ctx = pixelCtx();
  paint.paintMarble(ctx, paint.effectMarble(def), size, seed);
  return ctx.out.img;
}

test('RP1 + PC1: all 43 swirl, smoke, cloud, galaxy and Aurora pressings paint', () => {
  const counts = {};
  for(const [, d] of RP1) counts[d.pattern] = (counts[d.pattern] || 0) + 1;
  assert.deepEqual(counts, { swirl: 15, smoke: 9, cloud: 9, galaxy: 9, aurora: 1 });
  for(const [id, def] of RP1){
    assert.ok(paint.paints(def), id);
    const img = paintEffectPixels(def, 40, paint.seedFrom(id));
    assert.ok(img.data.every(n => Number.isFinite(n)), id);
    const url = paint.pressingImage(def, 'artist|album', 'small');
    const want = RP1_CLEAR.includes(def.pattern) ? 'data:image/png' : 'data:image/jpeg';
    assert.ok(url && url.startsWith(want), id + ' ' + (url || '').slice(0, 20));
  }
});

test('RP1: smoke, cloud and Aurora keep clear pixels; swirl and galaxy have none', () => {
  for(const [id, def] of RP1){
    const alphas = ringAlphas(paintEffectPixels(def, 64, 7));
    if(RP1_CLEAR.includes(def.pattern)){
      assert.ok(alphas.some(a => a < 255), id + ' should be partly see-through');
      assert.equal(paint.effectMarble(def).finish, 'translucent', id);
    } else {
      assert.ok(alphas.every(a => a === 255), id + ' should be opaque');
    }
  }
  // Aurora's body is nearly clear between its colours
  assert.ok(ringAlphas(paintEffectPixels(getVariantDef('aurora'), 64, 7)).some(a => a < 64));
});

test('RP1: the same seed paints the same pressing, two albums paint two', () => {
  for(const id of ['woad-madder', 'paynes-smoke', 'chalk-cloud', 'indigo-galaxy', 'aurora']){
    const def = getVariantDef(id);
    const a1 = paintEffectPixels(def, 32, paint.seedFrom('nina simone|pastel blues')).data;
    const a2 = paintEffectPixels(def, 32, paint.seedFrom('nina simone|pastel blues')).data;
    const b = paintEffectPixels(def, 32, paint.seedFrom('john coltrane|ballads')).data;
    assert.deepEqual(a1, a2, id);
    assert.notDeepEqual(a1, b, id);
    paint.clearPressingCache();
    const u1 = paint.pressingImage(def, 'x|y', 'small');
    paint.clearPressingCache();
    assert.equal(paint.pressingImage(def, 'x|y', 'small'), u1, id);
    assert.notEqual(paint.pressingImage(def, 'z|w', 'small'), u1, id);
  }
});

test('RP1: each pressing is inked in its own colours', () => {
  const swirl = paint.effectMarble(getVariantDef('woad-madder'));
  assert.equal(swirl.body, '#2B4A7A');
  assert.ok(swirl.swirlInks.some(k => k.color === '#B5433A' && k.mode === 'cloud'));
  const smoke = paint.effectMarble(getVariantDef('sea-smoke'));
  assert.ok(smoke.swirlInks.some(k => k.color === '#A9E0DC'), 'smoke drifts in its drift colour');
  const cloud = paint.effectMarble(getVariantDef('powder-cloud'));
  assert.ok(cloud.swirlInks.filter(k => k.color === '#B9D9EB').length === 2);
  const galaxy = paint.effectMarble(getVariantDef('jet-galaxy'));
  assert.equal(galaxy.body, '#1C1A1E');
  assert.ok(galaxy.swirlInks.some(k => k.color === '#3C4654'));
  assert.equal(paint.effectMarble(getVariantDef('jet')), null, 'a solid is not an effect swirl');
});

test('RP1: a galaxy gets about 190 stars in its speck colours, the same for the same seed', () => {
  const draw = (def, seed) => {
    const log = [];
    const ctx = { save(){}, restore(){}, beginPath(){}, arc(x, y, s){ log.push([x, y, s]); },
      fill(){ log.push(this.fillStyle); } };
    paint.paintStars(ctx, def, 320, seed);
    return log;
  };
  const def = getVariantDef('jet-galaxy');
  const one = draw(def, 5), again = draw(def, 5), other = draw(def, 6);
  assert.equal(one.filter(e => Array.isArray(e)).length, 190);
  assert.deepEqual(one, again);
  assert.notDeepEqual(one, other);
  const colours = new Set(one.filter(e => typeof e === 'string'));
  assert.deepEqual([...colours].sort(), ['#D4674F', '#E6E2DA']);
  // every star sits between the label and the rim
  for(const e of one.filter(e => Array.isArray(e))){
    const rad = Math.hypot(e[0] - 160, e[1] - 160) / 160;
    assert.ok(rad > 0.34 && rad < 0.98, String(rad));
  }
});

test('RP1: painted at the marble sizes, and the share card caps them', () => {
  let px = 0;
  paint.setCanvasMaker(() => { const cv = fakeCanvas(); return new Proxy(cv, { set(t, k, v){ if(k === 'width') px = v; t[k] = v; return true; } }); });
  for(const id of ['teal-coral', 'rose-smoke']){
    paint.pressingImage(getVariantDef(id), 'a|b', 'large');
    assert.equal(px, paint.MARBLE_SIZES.large, id);
    paint.pressingImage(getVariantDef(id), 'a|b', 'small');
    assert.equal(px, paint.MARBLE_SIZES.small, id);
    assert.ok(paint.paintedCanvas(getVariantDef(id), 'a|b', 2000).width <= 640, id);
  }
  for(const id of ['olive-cloud', 'petrol-galaxy', 'aurora']){
    paint.pressingImage(getVariantDef(id), 'a|b', 'small');
    assert.equal(px, paint.MARBLE_SIZES.small, id);
  }
});

test('RP1: variantBackground() uses the painted pressing, and keeps today\'s CSS with no canvas', () => {
  const today = {
    'woad-madder': 'repeating-linear-gradient(118deg,',
    'paynes-smoke': 'repeating-linear-gradient(140deg,',
    'chalk-cloud': 'radial-gradient(circle at 30% 34%,',
    'oxblood-galaxy': 'radial-gradient(circle at 30% 30%,',
    aurora: 'conic-gradient(from -30deg,transparent',
  };
  for(const id of Object.keys(today)){
    const def = getVariantDef(id);
    const bg = variantBackground(def, null, 'a|b', 'small');
    assert.ok(bg.startsWith('url("data:image/'), id + ' ' + bg.slice(0, 30));
    assert.ok(bg.endsWith('") center/cover'), id);
  }
  paint.clearPressingCache();
  paint.setCanvasMaker(() => null);
  for(const [id, css] of Object.entries(today)){
    assert.ok(variantBackground(getVariantDef(id), null, 'a|b', 'small').startsWith(css), id);
  }
});

/* ================= plan 49 RP2: bursts and the splatter notes ================= */

const BURSTS = Object.entries(VARIANT_DEFS).filter(([, d]) => d.pattern === 'burst');

test('RP2 + PC1: all nine bursts paint, as JPEGs at the splatter sizes', () => {
  assert.deepEqual(BURSTS.map(([id]) => id).sort(), ['cobalt-burst', 'emerald-burst', 'indigo-burst', 'pear-burst', 'rose-burst',
    'saffron-burst', 'seafoam-burst', 'tyrian-burst', 'vermilion-burst']);
  let px = 0;
  paint.setCanvasMaker(() => { const cv = fakeCanvas(); return new Proxy(cv, { set(t, k, v){ if(k === 'width') px = v; t[k] = v; return true; } }); });
  for(const [id, def] of BURSTS){
    assert.ok(paint.paints(def), id);
    assert.ok(paint.pressingImage(def, 'artist|album', 'small').startsWith('data:image/jpeg'), id);
    assert.equal(px, paint.PRESSING_SIZES.small, id);
  }
  paint.pressingImage(getVariantDef('cobalt-burst'), 'artist|album', 'large');
  assert.equal(px, paint.PRESSING_SIZES.large);
});

test('RP2: rays start at the label and stop before the rim, in the burst\'s own ink', () => {
  const def = getVariantDef('vermilion-burst');
  const dabs = [], fills = new Set();
  const S = 400, c = S / 2;
  let tx = 0, ty = 0;
  const ctx = { save(){}, restore(){}, fillRect(){}, beginPath(){}, rotate(){}, ellipse(){ dabs.push([tx, ty]); },
    fill(){ fills.add(this.fillStyle); }, translate(x, y){ tx = x; ty = y; },
    createRadialGradient(){ return { addColorStop(){} }; } };
  paint.paintBurst(ctx, def, S, 3);
  assert.ok(dabs.length > 1500, 'expected many dabs, got ' + dabs.length);
  for(const [x, y] of dabs){
    // blurred dabs are drawn S*4 to the left and only their shadow lands
    const rad = Math.hypot(x + (x < -S ? S * 4 : 0) - c, y - c) / c;
    assert.ok(rad > 0.33 && rad < 1, String(rad));
  }
  assert.ok(fills.has(def.ink), 'the main ink is used');
});

test('RP2: the same album paints the same burst, two albums paint two', () => {
  const def = getVariantDef('tyrian-burst');
  const a1 = paint.pressingImage(def, 'nina simone|pastel blues', 'small');
  paint.clearPressingCache();
  assert.equal(paint.pressingImage(def, 'nina simone|pastel blues', 'small'), a1);
  assert.notEqual(paint.pressingImage(def, 'john coltrane|ballads', 'small'), a1);
});

test('RP2: variantBackground() uses the painted burst, and keeps the spokes with no canvas', () => {
  const def = getVariantDef('emerald-burst');
  assert.ok(variantBackground(def, null, 'a|b', 'small').startsWith('url("data:image/jpeg'));
  paint.clearPressingCache();
  paint.setCanvasMaker(() => null);
  const css = variantBackground(def, null, 'a|b', 'small');
  assert.ok(css.includes('repeating-conic-gradient(from 3deg,' + def.ink), css.slice(0, 80));
});

test('RP2: the splatter notes describe streaks, not spots', () => {
  const OLD = ['mauve-measles', 'soot', 'verdigris-jet', 'coral-teal', 'ember'];
  assert.deepEqual(Object.fromEntries(SPLATTERS.filter(([id]) => OLD.includes(id)).map(([id, d]) => [id, d.note])), {
    'mauve-measles': 'Purple streaks fanning out across a pale field.',
    soot: 'Black streaks fanning out across chalk.',
    'verdigris-jet': 'Sea-glass green streaks fanning out across jet.',
    'coral-teal': 'Warm coral streaks fanning out across blue-green.',
    ember: 'Gold streaks fanning out across deep red, like sparks from coal.',
  });
  // PS1's six new splatters follow the same wording
  for(const [id, d] of SPLATTERS){
    assert.ok(!/spot/i.test(d.note), id);
    assert.ok(/streaks fanning out/.test(d.note), id);
  }
});

// FB5 (docs/83_INK_BLEED.md): two colours bleed along the press.
test('FB5: two inks stay apart by the label, run together toward the rim, and are pure away from the seam', () => {
  const noise = paint.makeNoise(7), a = [0, 0, 0, 255], b = [255, 255, 255, 255];
  const mixed = rad => {
    let n = 0;
    for(let i = 0; i < 400; i++) for(const d of [-0.1, -0.05, 0, 0.05, 0.1]){
      const v = paint.inkBleed(a, b, d, noise, rad, i / 64)[0], own = d < 0 ? v : 255 - v;
      if(own > 12) n++;
    }
    return n;
  };
  assert.ok(mixed(0.95) > mixed(0.4) * 2, mixed(0.95) + ' at the rim, ' + mixed(0.4) + ' by the label');
  for(let i = 0; i < 50; i++){
    assert.deepEqual(paint.inkBleed(a, b, -0.7, noise, 0.95, i), a);
    assert.deepEqual(paint.inkBleed(a, b, 0.7, noise, 0.95, i), b);
  }
});

/* ================= plan 49 RP3: seams ================= */

const ZONE_KINDS = ['split', 'tri-split', 'pinwheel', 'ring', 'core', 'target'];
const ZONED = Object.entries(VARIANT_DEFS).filter(([, d]) => ZONE_KINDS.includes(d.pattern));
function zonePixels(def, size, seed, opts){
  const ctx = pixelCtx();
  paint.paintZones(ctx, def, size, seed, opts);
  return ctx.out.img;
}
const px = (img, fx, fy) => { const S = img.width, x = Math.round(fx * (S - 1)), y = Math.round(fy * (S - 1)), o = (y * S + x) * 4; return [img.data[o], img.data[o + 1], img.data[o + 2]]; };
const near = (p, hex, tol = 24) => { const [r, g, b] = paint.parseColor(hex); return Math.abs(p[0] - r) <= tol && Math.abs(p[1] - g) <= tol && Math.abs(p[2] - b) <= tol; };

test('RP3 + PC1: all 60 split, tri-split, pinwheel, ring, core and target pressings paint as opaque JPEGs', () => {
  const counts = {};
  for(const [, d] of ZONED) counts[d.pattern] = (counts[d.pattern] || 0) + 1;
  assert.deepEqual(counts, { split: 10, 'tri-split': 10, pinwheel: 10, ring: 10, core: 10, target: 10 });
  for(const [id, def] of ZONED){
    assert.ok(paint.paints(def), id);
    const img = zonePixels(def, 48, paint.seedFrom(id));
    assert.ok(img.data.every(n => Number.isFinite(n)), id);
    assert.ok(ringAlphas(img).every(a => a === 255), id + ' should be opaque');
    assert.ok(paint.pressingImage(def, 'artist|album', 'small').startsWith('data:image/jpeg'), id);
  }
});

test('RP3: the same seed paints the same seams, two albums paint two', () => {
  for(const id of ['jet-bone', 'cobalt-bone-madder', 'teal-pinwheel', 'oxblood-ring', 'ochre-in-jet', 'tyrian-target']){
    const def = getVariantDef(id);
    const a1 = zonePixels(def, 32, paint.seedFrom('nina simone|pastel blues')).data;
    const a2 = zonePixels(def, 32, paint.seedFrom('nina simone|pastel blues')).data;
    const b = zonePixels(def, 32, paint.seedFrom('john coltrane|ballads')).data;
    assert.deepEqual(a1, a2, id);
    assert.notDeepEqual(a1, b, id);
  }
});

test('RP3: painted across, a split, tri-split or pinwheel shows every ink in its left half', () => {
  for(const id of ['jet-bone', 'oxblood-split', 'vermilion-chalk-pine', 'ochre-jet-terracotta', 'madder-pinwheel']){
    const def = getVariantDef(id);
    for(const seed of [1, 2, 3, 4, 5]){
      const img = zonePixels(def, 64, seed, { across: true });
      const left = [];
      for(let fy = 0.1; fy <= 0.9; fy += 0.04) for(let fx = 0.12; fx <= 0.45; fx += 0.04){
        if(Math.hypot(fx - 0.5, fy - 0.5) < 0.45 && Math.hypot(fx - 0.5, fy - 0.5) > 0.2) left.push(px(img, fx, fy));
      }
      for(const ink of def.inks) assert.ok(left.some(p => near(p, ink)), id + ' seed ' + seed + ' is missing ' + ink + ' on the left');
    }
  }
});

test('RP3: a target shows all three of its ink bands along any radius', () => {
  const def = getVariantDef('tyrian-target');
  for(const seed of [1, 7, 99]){
    const img = zonePixels(def, 200, seed);
    for(const ang of [0, 1.3, 2.6, 4.1, 5.5]){
      let bands = 0, inInk = false;
      for(let rad = 0.36; rad < 0.93; rad += 0.005){
        const p = px(img, 0.5 + Math.cos(ang) * rad / 2, 0.5 + Math.sin(ang) * rad / 2);
        const ink = near(p, def.ink, 30);
        if(ink && !inInk) bands++;
        inInk = ink;
      }
      assert.equal(bands, 3, 'seed ' + seed + ' angle ' + ang);
    }
  }
});

test('RP3: a ring keeps its inner colour inside and its outer colour outside', () => {
  const def = getVariantDef('teal-ring');
  const img = zonePixels(def, 100, 5);
  assert.ok(near(px(img, 0.5 + 0.38 / 2, 0.5), def.inner), 'inner colour near the label');
  assert.ok(near(px(img, 0.5 + 0.75 / 2, 0.5), def.outer), 'outer colour further out');
});

test('RP3: paintedCanvas() passes { across } to the painter', () => {
  const pixelCanvas = () => { const ctx = pixelCtx(); return { width: 0, height: 0, ctx, getContext(){ return ctx; } }; };
  paint.setCanvasMaker(pixelCanvas);
  const def = getVariantDef('jet-bone');
  const a = paint.paintedCanvas(def, 'a|b', 40, { across: true }).ctx.out.img.data;
  assert.deepEqual(a, zonePixels(def, 40, paint.seedFrom('a|b'), { across: true }).data);
  assert.notDeepEqual(a, zonePixels(def, 40, paint.seedFrom('a|b')).data);
});

test('RP3: variantBackground() uses the painted seams, and keeps today\'s CSS with no canvas', () => {
  const today = {
    'jet-bone': 'conic-gradient(from 0deg,',
    'vermilion-chalk-pine': 'linear-gradient(90deg,',
    'grape-pinwheel': 'conic-gradient(from 12deg,',
    'heliotrope-ring': 'radial-gradient(circle at 50% 50%,#6C4A8A 0 34%',
    'coral-in-prussian': 'radial-gradient(circle at 50% 50%,#D4674F 0 58%',
    'tyrian-target': 'radial-gradient(circle at 50% 50%,transparent 0 36%',
  };
  for(const id of Object.keys(today)){
    const bg = variantBackground(getVariantDef(id), null, 'a|b', 'small');
    assert.ok(bg.startsWith('url("data:image/jpeg'), id + ' ' + bg.slice(0, 30));
  }
  paint.clearPressingCache();
  paint.setCanvasMaker(() => null);
  for(const [id, css] of Object.entries(today)){
    assert.ok(variantBackground(getVariantDef(id), null, 'a|b', 'small').startsWith(css), id);
  }
});

/* ================= plan 49 RP4: see-through solids and Nychthemeron ================= */

const SOLIDS = Object.entries(VARIANT_DEFS).filter(([, d]) => d.pattern === 'solid');
const CLEAR = SOLIDS.filter(([, d]) => d.finish === 'translucent');
function clearSolidPixels(def, size, seed, night){
  const ctx = pixelCtx();
  paint.paintMarble(ctx, paint.clearSolidMarble(def, night), size, seed);
  return ctx.out.img;
}

test('RP4 + PC1: the 31 see-through solids paint with clear pixels, as PNGs', () => {
  assert.deepEqual(CLEAR.map(([id]) => id).sort(), ['absinthe', 'aquamarine', 'aster', 'bone', 'caramel', 'cerulean',
    'cobalt', 'copper', 'emerald', 'frost', 'iris', 'jade', 'lagoon', 'larkspur', 'lilac', 'magenta', 'orchid',
    'peacock', 'pearl', 'prussian', 'raspberry', 'rose', 'sap', 'seafoam', 'smoke', 'spearmint', 'turquoise',
    'umber', 'verdigris', 'viridian', 'wisteria']);
  for(const [id, def] of CLEAR){
    assert.ok(paint.paints(def), id);
    const img = clearSolidPixels(def, 48, paint.seedFrom(id));
    assert.ok(img.data.every(n => Number.isFinite(n)), id);
    assert.ok(ringAlphas(img).some(a => a < 255), id + ' should be partly see-through');
    assert.ok(ringAlphas(img).every(a => a > 120), id + ' should still read as its colour');
    assert.ok(paint.pressingImage(def, 'artist|album', 'small').startsWith('data:image/png'), id);
  }
});

test('RP4: the opaque solids and Jet are not painted, and keep today\'s flat fill', () => {
  const opaque = SOLIDS.filter(([, d]) => d.finish !== 'translucent');
  assert.equal(opaque.length, 90);
  assert.ok(opaque.some(([id]) => id === 'jet'));
  for(const [id, def] of opaque){
    assert.equal(paint.paints(def), false, id);
    assert.equal(paint.pressingImage(def, 'a|b', 'small'), null, id);
    assert.ok(variantBackground(def, null, 'a|b', 'small').startsWith('radial-gradient(circle at 50% 50%,'), id);
  }
});

test('RP4: a see-through solid is inked in its own colours', () => {
  const def = getVariantDef('cobalt'), m = paint.clearSolidMarble(def);
  assert.equal(m.finish, 'translucent');
  assert.equal(m.rim, def.colors[2]);
  assert.deepEqual(paint.parseColor(m.body).slice(0, 3), paint.parseColor(def.colors[1]).slice(0, 3));
  assert.deepEqual(m.swirlInks.map(i => i.color), [def.colors[0], def.colors[2]]);
});

test('RP4: the same seed paints the same solid, two albums paint two', () => {
  const def = getVariantDef('rose');
  const a = clearSolidPixels(def, 40, paint.seedFrom('a|b')).data;
  assert.deepEqual(a, clearSolidPixels(def, 40, paint.seedFrom('a|b')).data);
  assert.notDeepEqual(a, clearSolidPixels(def, 40, paint.seedFrom('c|d')).data);
});

test('RP4: Nychthemeron paints its day and night colours, each cached apart', () => {
  const def = getVariantDef('nychthemeron');
  assert.ok(paint.paints(def));
  assert.deepEqual(paint.clearSolidMarble(def, false).rim, def.colors[2]);
  assert.deepEqual(paint.clearSolidMarble(def, true).rim, def.night[2]);
  assert.notDeepEqual(clearSolidPixels(def, 40, 7, false).data, clearSolidPixels(def, 40, 7, true).data);
  const day = paint.pressingImage(def, 'a|b', 'small', { night: false });
  const night = paint.pressingImage(def, 'a|b', 'small', { night: true });
  assert.ok(day.startsWith('data:image/png') && night.startsWith('data:image/png'));
  assert.notEqual(day, night);
  assert.equal(paint.pressingImage(def, 'a|b', 'small', { night: true }), night);
  assert.equal(paint.pressingImage(def, 'a|b', 'small'), day);
});

test('RP4: variantBackground() uses the painted solid, and keeps today\'s CSS with no canvas', () => {
  for(const id of ['rose', 'cobalt', 'nychthemeron']){
    const bg = variantBackground(getVariantDef(id), null, 'a|b', 'small');
    assert.ok(bg.startsWith('url("data:image/png'), id + ' ' + bg.slice(0, 30));
  }
  paint.clearPressingCache();
  paint.setCanvasMaker(() => null);
  for(const id of ['rose', 'cobalt', 'nychthemeron']){
    assert.ok(variantBackground(getVariantDef(id), null, 'a|b', 'small').startsWith('radial-gradient(circle at 50% 50%,'), id);
  }
});

/* ================= plan 49 RP5: Glow, Liquid filled and Black ice ================= */

const RARE_IDS5 = ['glow', 'liquid-filled', 'black-ice'];
// a pixel context that also takes the liquid's bubble strokes
function strokeCtx(){
  const ctx = pixelCtx(), arcs = [];
  Object.assign(ctx, { arcs, save(){}, restore(){}, beginPath(){}, stroke(){}, arc(...a){ arcs.push(a); } });
  return ctx;
}
function rarePixels(id, size, seed){
  const def = getVariantDef(id), ctx = strokeCtx();
  if(id === 'glow') paint.paintMarble(ctx, paint.glowMarble(def), size, seed);
  else if(id === 'liquid-filled') paint.paintLiquid(ctx, def, size, seed);
  else paint.paintBlackIce(ctx, def, size, seed);
  return ctx;
}
const alphaAt = (img, rad, ang = 0.3) => {
  const S = img.width, c = S / 2, x = Math.round(c + Math.cos(ang) * rad * c - 0.5), y = Math.round(c + Math.sin(ang) * rad * c - 0.5);
  return img.data[(y * S + x) * 4 + 3];
};

test('RP5: Glow, Liquid filled and Black ice paint as PNGs at the marble sizes', () => {
  for(const id of RARE_IDS5){
    const def = getVariantDef(id);
    assert.ok(paint.paints(def), id);
    const img = rarePixels(id, 48, paint.seedFrom(id)).out.img;
    assert.ok(img.data.every(n => Number.isFinite(n)), id);
    assert.ok(paint.pressingImage(def, 'artist|album', 'small').startsWith('data:image/png'), id);
  }
  const pixelCanvas = () => { const ctx = strokeCtx(); return { width: 0, height: 0, ctx, getContext(){ return ctx; } }; };
  paint.setCanvasMaker(pixelCanvas);
  for(const id of RARE_IDS5) assert.equal(paint.paintedCanvas(getVariantDef(id), 'a|b', 2000).width, 640, id);
});

test('RP5: Glow is a partly clear body in its own greens', () => {
  const def = getVariantDef('glow'), m = paint.glowMarble(def);
  assert.equal(m.finish, 'translucent');
  assert.deepEqual(m.swirlInks.map(i => i.color), [def.colors[0], '#FFFFFF', def.colors[2]]);
  const alphas = ringAlphas(rarePixels('glow', 64, 7).out.img);
  assert.ok(alphas.some(a => a < 255) && alphas.every(a => a > 180));
});

test('RP5: Liquid filled is clear outside its sealed band, holds green inside it, and has bubbles', () => {
  const ctx = rarePixels('liquid-filled', 96, paint.seedFrom('a|b')), img = ctx.out.img;
  const [inner, outer] = paint.LIQUID_BAND;
  for(const ang of [0, 1, 2, 3, 4, 5]){
    assert.ok(alphaAt(img, inner * 0.6, ang) < 80, 'clear inside the band');
    assert.ok(alphaAt(img, 0.975, ang) < 140, 'clear past the band');
  }
  // somewhere in the band the green liquid shows, and somewhere it doesn't
  const band = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6].map(a => alphaAt(img, (inner + outer) / 2, a));
  assert.ok(band.some(a => a > 200) && band.some(a => a < 80), band.join(','));
  assert.equal(ctx.arcs.length, 26);
  for(const [x, y] of ctx.arcs){
    const rad = Math.hypot(x - 48, y - 48) / 48;
    assert.ok(rad > inner && rad < outer, 'bubbles sit in the band');
  }
});

test('RP5: Black ice is jet to about 0.79 of the radius and clear at the rim', () => {
  const img = rarePixels('black-ice', 96, paint.seedFrom('a|b')).out.img;
  for(const ang of [0, 1.3, 2.6, 3.9, 5.2]){
    assert.ok(alphaAt(img, 0.5, ang) > 240, 'jet inside');
    assert.ok(alphaAt(img, 0.97, ang) < 120, 'clear at the rim');
  }
  assert.equal(paint.BLACK_ICE_EDGE, 0.79);
});

test('RP5: the same album paints the same rare, two albums paint two', () => {
  for(const id of RARE_IDS5){
    const a = rarePixels(id, 40, paint.seedFrom('a|b')).out.img.data;
    assert.deepEqual(a, rarePixels(id, 40, paint.seedFrom('a|b')).out.img.data, id);
    assert.notDeepEqual(a, rarePixels(id, 40, paint.seedFrom('c|d')).out.img.data, id);
  }
});

test('RP5: variantBackground() uses the painted rare, and keeps today\'s CSS with no canvas', () => {
  const today = {
    glow: 'radial-gradient(circle at 50% 50%,',
    'liquid-filled': 'conic-gradient(from 40deg,',
    'black-ice': 'radial-gradient(circle at 50% 50%,#1C1A1E 0 56%',
  };
  for(const id of Object.keys(today)){
    const bg = variantBackground(getVariantDef(id), null, 'a|b', 'small');
    assert.ok(bg.startsWith('url("data:image/png'), id + ' ' + bg.slice(0, 30));
  }
  paint.clearPressingCache();
  paint.setCanvasMaker(() => null);
  for(const [id, css] of Object.entries(today)){
    assert.ok(variantBackground(getVariantDef(id), null, 'a|b', 'small').startsWith(css), id);
  }
});

/* ================= PS1 (docs/59_PRESSINGS_250.md): six new techniques ================= */

const PS1_KINDS = ['quad', 'butterfly', 'haze', 'spiral', 'corona', 'speckle-split'];
const PS1 = Object.entries(VARIANT_DEFS).filter(([, d]) => PS1_KINDS.includes(d.pattern));
const PS1_PAINT = { quad: paint.paintQuad, butterfly: paint.paintButterfly, haze: paint.paintHaze, spiral: paint.paintSpiral,
  corona: paint.paintCorona, 'speckle-split': paint.paintSpeckleSplit };
// a pixel ctx that also takes the fleck strokes Corona and Speckle split lay on top
function ps1Ctx(){
  const ctx = pixelCtx();
  ctx.out.flecks = 0;
  Object.assign(ctx, { save(){}, restore(){}, beginPath(){}, fill(){}, ellipse(){ ctx.out.flecks++; } });
  return ctx;
}
function ps1Pixels(def, size, seed, opts){
  const ctx = ps1Ctx();
  PS1_PAINT[def.pattern](ctx, def, size, seed, opts);
  return ctx.out;
}

test('PS1 + PC1: the 60 pressings in PS1\'s six techniques are effects, at their counts', () => {
  const counts = {};
  for(const [, d] of PS1) counts[d.pattern] = (counts[d.pattern] || 0) + 1;
  assert.deepEqual(counts, { quad: 10, butterfly: 10, haze: 10, spiral: 10, corona: 10, 'speckle-split': 10 });
  for(const [id, d] of PS1) assert.equal(d.family, 'effects', id);
});

test('PS1: every new technique paints, at the marble sizes, as a JPEG or (a see-through haze) a PNG', () => {
  let px = 0;
  paint.setCanvasMaker(() => { const cv = fakeCanvas(); return new Proxy(cv, { set(t, k, v){ if(k === 'width') px = v; t[k] = v; return true; } }); });
  for(const [id, def] of PS1){
    assert.ok(paint.paints(def), id);
    const clear = def.pattern === 'haze' && def.finish === 'translucent';
    const url = paint.pressingImage(def, 'artist|album', 'small');
    assert.ok(url && url.startsWith(clear ? 'data:image/png' : 'data:image/jpeg'), id + ' ' + (url || '').slice(0, 20));
    assert.equal(px, paint.MARBLE_SIZES.small, id);
  }
});

test('PS1: each painter fills every pixel, and the same seed paints the same disc', () => {
  for(const [id, def] of PS1){
    const a = ps1Pixels(def, 40, paint.seedFrom(id));
    assert.equal(a.img.data.length, 40 * 40 * 4, id);
    assert.ok(a.img.data.every(n => Number.isFinite(n)), id);
    assert.deepEqual(a.img.data, ps1Pixels(def, 40, paint.seedFrom(id)).img.data, id);
    assert.notDeepEqual(a.img.data, ps1Pixels(def, 40, paint.seedFrom(id + '|other')).img.data, id);
  }
});

test('PS1: opaque techniques stay opaque; a see-through haze is partly clear but still reads as its colour', () => {
  for(const [id, def] of PS1){
    const alphas = ringAlphas(ps1Pixels(def, 48, paint.seedFrom(id)).img);
    if(def.pattern === 'haze' && def.finish === 'translucent'){
      assert.ok(alphas.some(a => a < 255), id + ' should be partly see-through');
      assert.ok(alphas.every(a => a > 120), id + ' should still read as its colour');
    } else {
      assert.ok(alphas.every(a => a === 255), id + ' should be opaque');
    }
  }
});

test('PS1: a quad shows all its inks; a spiral and a butterfly show both of theirs', () => {
  for(const [id, def] of PS1.filter(([, d]) => ['quad', 'spiral', 'butterfly'].includes(d.pattern))){
    const img = ps1Pixels(def, 64, paint.seedFrom(id), { across: true }).img;
    const pts = [];
    for(let i = 0; i < 48; i++){
      const th = i / 48 * Math.PI * 2;
      for(const f of [0.62, 0.72, 0.82]) pts.push(px(img, 0.5 + Math.cos(th) * f / 2, 0.5 + Math.sin(th) * f / 2));
    }
    for(const ink of new Set(def.inks)) assert.ok(pts.some(p => near(p, ink, 40)), id + ' is missing ' + ink);
  }
});

test('PS1: Corona and Speckle split lay their flecks over the seams', () => {
  for(const [id, def] of PS1.filter(([, d]) => d.pattern === 'corona' || d.pattern === 'speckle-split')){
    assert.ok(def.ink, id + ' has no fleck ink');
    const out = ps1Pixels(def, 64, paint.seedFrom(id));
    assert.ok(out.flecks > 300, id + ' laid ' + out.flecks + ' flecks');
  }
});

test('PS1: variantBackground() uses the painted disc, and keeps a CSS fallback with no canvas', () => {
  for(const [id, def] of PS1){
    assert.ok(variantBackground(def, null, 'a|b', 'small').startsWith('url("data:image/'), id);
  }
  paint.clearPressingCache();
  paint.setCanvasMaker(() => null);
  for(const [id, def] of PS1){
    const bg = variantBackground(def, null, 'a|b', 'small');
    assert.ok(/gradient\(/.test(bg) && !bg.startsWith('url('), id + ' ' + bg.slice(0, 40));
  }
});

/* ================= PS2 (docs/59_PRESSINGS_250.md): the 26 signs ================= */

const SIGNS = Object.entries(VARIANT_DEFS).filter(([, d]) => d.family === 'sign');
// a pixel ctx that also takes the strokes, dots and glyphs drawn on top
function signCtx(){
  const ctx = pixelCtx();
  Object.assign(ctx.out, { dots: 0, lines: 0, rects: 0, glyphs: 0 });
  Object.assign(ctx, {
    save(){}, restore(){}, translate(){}, rotate(){}, scale(){}, beginPath(){}, moveTo(){}, lineTo(){},
    arc(){ ctx.out.dots++; }, stroke(){ ctx.out.lines++; }, fill(p){ if(p) ctx.out.glyphs++; },
    fillRect(){ ctx.out.rects++; }, strokeRect(){},
  });
  return ctx;
}
const SIGN_PAINT = { constellation: paint.paintConstellation, seal: paint.paintSeal, taijitu: paint.paintTaijitu, bagua: paint.paintBagua };
function signPixels(def, size, seed){ const ctx = signCtx(); SIGN_PAINT[def.pattern](ctx, def, size, seed); return ctx.out; }

test('PS2: every sign paints, opaque, as a JPEG at the marble sizes', () => {
  assert.equal(SIGNS.length, 26);
  let px = 0;
  paint.setCanvasMaker(() => { const cv = fakeCanvas(); return new Proxy(cv, { set(t, k, v){ if(k === 'width') px = v; t[k] = v; return true; } }); });
  for(const [id, def] of SIGNS){
    assert.ok(paint.paints(def), id);
    assert.ok(paint.pressingImage(def, 'artist|album', 'small').startsWith('data:image/jpeg'), id);
    assert.equal(px, paint.MARBLE_SIZES.small, id);
    const out = signPixels(def, 40, paint.seedFrom(id));
    assert.ok(out.img.data.every(n => Number.isFinite(n)), id);
    assert.ok(ringAlphas(out.img).every(a => a === 255), id + ' should be opaque');
  }
});

test('PS2: a constellation draws its figure, star by star and line by line', () => {
  for(const [id, def] of SIGNS.filter(([, d]) => d.pattern === 'constellation')){
    const out = signPixels(def, 64, paint.seedFrom(id));
    assert.ok(out.lines > 0, id + ' drew no lines');
    assert.ok(out.dots > 260, id + ' drew ' + out.dots + ' dots');
  }
});

test('PS2: Yin Yang is dark on one side and light on the other, each with a dot of the other', () => {
  assert.equal(paint.taijituWhite(-0.8, 0), false);
  assert.equal(paint.taijituWhite(0.8, 0), true);
  assert.equal(paint.taijituWhite(0, -0.5), true, 'the light dot in the dark head');
  assert.equal(paint.taijituWhite(0, 0.5), false, 'the dark dot in the light head');
  assert.equal(paint.taijituWhite(0.1, -0.7), false, 'the dark head reaches past the middle');
});

test('PS2: the Bagua draws eight trigrams of three lines, a broken line as two bars', () => {
  assert.equal(paint.BAGUA_TRIGRAMS.length, 8);
  const bars = paint.BAGUA_TRIGRAMS.flat().reduce((n, solid) => n + (solid ? 1 : 2), 0);
  const out = signPixels(getVariantDef('bagua'), 64, 1);
  assert.equal(out.rects, bars);
  assert.equal(bars, 36);
});

test('PS2: an animal seals its character six times where the canvas has Path2D, and still paints without it', () => {
  const def = getVariantDef('year-dragon');
  assert.equal(def.glyph, '龍');
  const before = signPixels(def, 48, 5);
  assert.equal(before.glyphs, 0, 'no Path2D in node: no glyph, no error');
  globalThis.Path2D = class { constructor(d){ this.d = d; } };
  try{
    const out = signPixels(def, 48, 5);
    assert.equal(out.glyphs, 6);
  } finally { delete globalThis.Path2D; }
});

test('PS2: every animal has its character outline', async () => {
  const { SIGN_GLYPHS } = await import('../../src/record-art/sign-glyphs.js');
  for(const [id, def] of SIGNS.filter(([, d]) => d.pattern === 'seal')){
    assert.ok(SIGN_GLYPHS[def.glyph] && /^M/.test(SIGN_GLYPHS[def.glyph]), id);
  }
});

test('PS2: variantBackground() uses the painted sign, and keeps a CSS fallback with no canvas', () => {
  for(const [id, def] of SIGNS) assert.ok(variantBackground(def, null, 'a|b', 'small').startsWith('url("data:image/jpeg'), id);
  paint.clearPressingCache();
  paint.setCanvasMaker(() => null);
  for(const [id, def] of SIGNS){
    const bg = variantBackground(def, null, 'a|b', 'small');
    assert.ok(/gradient\(/.test(bg) && !bg.startsWith('url('), id + ' ' + bg.slice(0, 40));
  }
});

/* ================= PS3 (docs/59_PRESSINGS_250.md): the Kongo cosmology ================= */

const KONGO = Object.entries(VARIANT_DEFS).filter(([, d]) => d.family === 'kongo');
function kongoCtx(){
  const ctx = signCtx();
  Object.assign(ctx, {
    createRadialGradient(){ return { addColorStop(){} }; }, ellipse(){ ctx.out.dots++; }, closePath(){},
    drawImage(){ ctx.out.layers = (ctx.out.layers || 0) + 1; },
  });
  ctx.out.img = null;
  return ctx;
}

test('PS3: one painter draws all 24 Kongo pressings, opaque, as JPEGs at the marble sizes', () => {
  assert.equal(KONGO.length, 24);
  assert.deepEqual(KONGO.map(([, d]) => d.kongo).sort(), [...paint.KONGO_NAMES].sort());
  let px = 0;
  paint.setCanvasMaker(() => { const cv = fakeCanvas(); return new Proxy(cv, { set(t, k, v){ if(k === 'width') px = v; t[k] = v; return true; } }); });
  for(const [id, def] of KONGO){
    assert.equal(def.pattern, 'kongo', id);
    assert.ok(paint.paints(def), id);
    assert.ok(paint.pressingImage(def, 'artist|album', 'small').startsWith('data:image/jpeg'), id);
    assert.equal(px, paint.MARBLE_SIZES.small, id);
  }
});

test('PS3: each Kongo painter runs without error and the same seed draws the same disc', () => {
  for(const [id, def] of KONGO){
    const a = kongoCtx(); paint.paintKongo(a, def, 48, 7);
    const b = kongoCtx(); paint.paintKongo(b, def, 48, 7);
    if(a.out.img) assert.deepEqual(a.out.img.data, b.out.img.data, id);
    assert.deepEqual({ dots: a.out.dots, lines: a.out.lines, rects: a.out.rects }, { dots: b.out.dots, lines: b.out.lines, rects: b.out.rects }, id);
  }
});

test('PS3: the four Vees are rings of seven, and the cosmogram puts each sun at its moment', () => {
  assert.deepEqual(Object.keys(paint.KONGO_SUNS).sort(), ['kala', 'luvemba', 'musoni', 'tukula']);
  assert.equal(paint.KONGO_SUNS.tukula, -Math.PI / 2, 'noon at the top');
  assert.equal(paint.KONGO_SUNS.musoni, Math.PI / 2, 'midnight at the bottom');
  for(const v of ['vangama', 'vaika', 'vanga', 'vunda']){
    const ctx = kongoCtx(); paint.paintKongo(ctx, getVariantDef('kongo-' + v), 48, 1);
    assert.ok(ctx.out.lines >= 7, v + ' drew ' + ctx.out.lines);
  }
});

test('PS3: variantBackground() uses the painted pressing, and keeps a CSS fallback with no canvas', () => {
  for(const [id, def] of KONGO) assert.ok(variantBackground(def, null, 'a|b', 'small').startsWith('url("data:image/jpeg'), id);
  paint.clearPressingCache();
  paint.setCanvasMaker(() => null);
  for(const [id, def] of KONGO) assert.ok(variantBackground(def, null, 'a|b', 'small').startsWith('radial-gradient('), id);
});
