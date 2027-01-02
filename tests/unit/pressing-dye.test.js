// DP1 (docs/84_DYED_AND_POURED.md): the 25 pours and 25 tie dyes, painted
// in record-art/pressing-dye.js. A fake ctx keeps the pixels put on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const paint = await import('../../src/record-art/pressing-paint.js');
const { paintPour, paintDye, pourPlan, POUR_LAYOUTS, DYE_FOLD_NAMES } = await import('../../src/record-art/pressing-dye.js');
const { parseColor, mulberry32 } = await import('../../src/record-art/paint-kit.js');
const { VARIANT_DEFS, variantBackground } = await import('../../src/record-art/tiers.js');

const ADDED = Object.entries(VARIANT_DEFS).filter(([, d]) => d.since === 9);
const POURS = ADDED.filter(([, d]) => d.pattern === 'pour'), DYES = ADDED.filter(([, d]) => d.pattern === 'dye');

function pixels(def, size, seed){
  let data = null;
  const ctx = { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData(img){ data = img.data; } };
  (def.pattern === 'pour' ? paintPour : paintDye)(ctx, def, size, seed);
  return data;
}
// every spot between the label and the rim
function band(data, size){
  const out = [];
  for(let y = 0; y < size; y++) for(let x = 0; x < size; x++){
    const rad = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
    if(rad > 0.36 && rad < 0.92) out.push([...data.slice((y * size + x) * 4, (y * size + x) * 4 + 4)]);
  }
  return out;
}
const near = (p, color, by) => { const c = parseColor(color); return [0, 1, 2].every(i => Math.abs(p[i] - c[i]) <= by); };

test('DP1: 25 pours and 25 tie dyes, all opaque effects, in every fold', () => {
  assert.equal(POURS.length, 25);
  assert.equal(DYES.length, 25);
  for(const [id, d] of ADDED){ assert.equal(d.family, 'effects', id); assert.equal(d.finish, 'opaque', id); }
  assert.deepEqual([...new Set(DYES.map(([, d]) => d.fold))].sort(), [...DYE_FOLD_NAMES].sort());
});

test('DP1: each one fills every pixel, opaque, the same for one seed and not for another', () => {
  for(const [id, def] of ADDED){
    const seed = paint.seedFrom(id), a = pixels(def, 40, seed);
    assert.equal(a.length, 40 * 40 * 4, id);
    assert.ok(band(a, 40).every(p => p[3] === 255), id);
    assert.deepEqual(a, pixels(def, 40, seed), id);
    assert.notDeepEqual(a, pixels(def, 40, seed + 1), id);
  }
});

test('DP1: a pour shows its base and every colour poured into it, on any record', () => {
  for(const [id, def] of POURS) for(let seed = 1; seed < 15; seed++){
    const spots = band(pixels(def, 48, seed * 7919), 48), share = c => spots.filter(p => near(p, c, 12)).length / spots.length;
    assert.ok(share(def.base) > 0.1, id + ' seed ' + seed + ' has no base left');
    const poured = def.inks.map(share);
    assert.ok(poured[0] > 0.01, id + ' seed ' + seed + ' is missing ' + def.inks[0]);
    for(const [i, s] of poured.entries()) assert.ok(s > 0.002, id + ' seed ' + seed + ' is missing ' + def.inks[i]);
  }
});

test('DP1: a tie dye shows every dye it was given', () => {
  for(const [id, def] of DYES){
    const spots = [1, 2, 3].flatMap(seed => band(pixels(def, 64, seed * 7919), 64));
    for(const dye of def.inks) assert.ok(spots.some(p => near(p, dye, 30)), id + ' is missing ' + dye);
  }
});

test('DP1: every pour layout keeps its blobs on the record, one list to an ink', () => {
  for(const layout of POUR_LAYOUTS) for(const inks of [1, 2]) for(let seed = 1; seed < 20; seed++){
    const plan = pourPlan(layout, inks, mulberry32(seed));
    if(plan.coast){ assert.ok(plan.coast.cover > 0.1 && plan.coast.cover < 0.6, layout); continue; }
    assert.equal(plan.blobs.length, inks);
    for(const list of plan.blobs){
      assert.ok(list.length > 0, layout + ' leaves an ink out');
      for(const [x, y, s] of list) assert.ok(Math.hypot(x, y) < 1.4 && s > 0.03, layout + ' ' + [x, y, s]);
    }
  }
});

test('DP1: painted at the marble sizes as a JPEG, with a CSS fallback where there is no canvas', () => {
  for(const [id, def] of ADDED){
    let type = '';
    const cv = { width: 0, height: 0, getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData(){} }),
      toDataURL(t){ type = t; return 'data:' + t + ';base64,x'; } };
    paint.clearPressingCache();
    paint.setCanvasMaker(() => cv);
    assert.ok(variantBackground(def, null, 'a|b', 'small').startsWith('url("data:image/'), id);
    assert.equal(type, 'image/jpeg', id);
    assert.equal(cv.width, paint.MARBLE_SIZES.small, id);
    paint.clearPressingCache();
    paint.setCanvasMaker(() => null);
    const bg = variantBackground(def, null, 'a|b', 'small');
    assert.ok(/gradient\(/.test(bg) && !/undefined|url\(/.test(bg), id + ' ' + bg);
  }
});
