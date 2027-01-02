/* ================= pressing paint =================
   PX2 (docs/48_PRESSINGS_REDESIGN.md, decisions 1, 8, 9, 10): the
   pressings that a CSS gradient can't draw well, painted once to a canvas
   and kept as an image. A splatter is chains of soft ink dabs pushed out
   from the label to the rim, like Ken's reference photo, in a few shades
   of the pressing's own ink with the base showing between them.

   Every album gets its own pattern, the same on every device: the
   painter draws from a seeded random source, and the seed is a string
   (the album's pressingKey() on the platter, the pressing's own name
   where no album is known) hashed to 32 bits. The result is cached per
   pressing, seed and size, with a small limit so a long scroll can't
   grow it without end.

   PX3 adds marbles: a swirl of clouds and veins in the stone's own
   colours, painted per pixel from seeded noise (paintMarble() below).
   Plan 49 (docs/49_PRESSINGS_REPAINT.md) paints more pressings the same
   way; RP1 adds swirl, smoke, cloud, galaxy and Aurora (effectMarble()),
   RP2 the bursts (paintBurst()), RP3 the seams (paintZones()), RP4
   the see-through solids (clearSolidMarble()) and RP5 Glow, Liquid
   filled and Black ice.

   Only the colour is painted here: the label, grooves and sheen stay the
   platter's own layers on top (.label, .disc::before), as for every
   other pressing. Where there is no canvas (the unit tests, an old
   engine), pressingImage() returns null and tiers.js's
   variantBackground() falls back to its CSS gradient. */

// PS2 (docs/59_PRESSINGS_250.md): the signs' figures and characters,
// pure data modules with no imports of their own
import { SIGN_FIGURES } from './sign-figures.js';
import { SIGN_GLYPHS } from './sign-glyphs.js';

// mulberry32: a small, fast seeded random source -- the same one the
// Dec 16 mockup drew with, so the shipped pattern matches what Ken saw.
export function mulberry32(seed){
  let a = seed >>> 0;
  return function(){
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// FNV-1a, so a seed string (an album key) becomes a stable 32-bit number.
export function seedFrom(str){
  let h = 0x811C9DC5;
  const s = String(str == null ? '' : str);
  for(let i = 0; i < s.length; i++){
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function hexRgb(h){
  const s = String(h).replace('#', '');
  return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16));
}
// a mix of two #rrggbb colours, t of the way from a to b
export function mixHex(a, b, t){
  const A = hexRgb(a), B = hexRgb(b);
  return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',') + ')';
}

// The LP label covers the middle third of the disc (.label's inset:33.5%,
// 02-stage-platter.css), so the ink starts just outside a 0.33 radius. A
// 10-inch or 7-inch label is larger and simply covers more of the start.
const LABEL_R = 0.34;

/* Soft dabs are drawn with the canvas shadow rather than ctx.filter:
   the shape itself is drawn far off to the left and only its blurred
   shadow, offset back into place, lands on the disc. Shadow offsets are
   in device space, untouched by the dab's own rotate(), and shadowBlur
   works in every engine Miziki runs on, where a canvas `filter` is
   newer on Safari. shadowBlur is about twice the blur radius. */
function softDab(ctx, x, y, ang, rx, ry, color, blur, off){
  ctx.save();
  if(blur > 0){
    ctx.shadowColor = color;
    ctx.shadowBlur = blur * 2;
    ctx.shadowOffsetX = off;
    ctx.shadowOffsetY = 0;
    ctx.translate(x - off, y);
  } else {
    ctx.translate(x, y);
  }
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.ellipse(0, 0, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));   // 137.5 degrees

// Paints a splatter pressing into ctx, a size x size square at the
// origin. def is the tiers.js definition (base, ink, rim); seed a 32-bit
// number. ctx must have no transform of its own (a fresh canvas), since
// the soft dabs' shadow offsets are in device pixels -- paintedCanvas()
// below is the way to get one to draw elsewhere.
export function paintSplatter(ctx, def, size, seed){
  const S = size, c = S / 2, R = S / 2, labelR = R * LABEL_R;
  const base = def.base || def.colors[0], ink = def.ink || def.colors[1], rim = def.rim || def.colors[2];
  const r = mulberry32(seed);
  const off = S * 4;
  ctx.save();
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);
  const shades = [ink, mixHex(ink, base, 0.35), mixHex(ink, '#000000', 0.18)];
  // each streak is a chain of soft dabs along a ray from the label, each
  // dab a stretched ellipse of its own width, so a streak swells and
  // breaks like ink pushed out by the press
  // FB4 (docs/81_FIVE_BOOKS.md): each streak turns the golden angle from the
  // last, as seeds do in a sunflower, so the ink reaches all the way round
  // with no two streaks on one line; the record's own seed picks where the
  // first one lies. Lengths, widths, shades and gaps stay random.
  const turn = r() * Math.PI * 2;
  let count = 0;
  const streak = (blur, aLo, aHi, wLo, wHi, dabsLo, dabsHi) => {
    const th = turn + (count++) * GOLDEN_ANGLE, start = labelR * 1.03 + r() * (R - labelR) * 0.5;
    const len = R * (0.15 + r() * 0.5), dabs = dabsLo + Math.floor(r() * (dabsHi - dabsLo + 1));
    const fill = shades[Math.floor(r() * shades.length)];
    ctx.fillStyle = fill;
    for(let k = 0; k < dabs; k++){
      const t = dabs === 1 ? 0.5 : k / (dabs - 1), rad = start + len * t;
      if(rad > R * 1.02) break;
      const ang = th + (r() - 0.5) * 0.025;
      const w = R * (wLo + r() * (wHi - wLo)) * (0.6 + t * 0.7);
      const h = len / dabs * (0.9 + r() * 0.9);
      if(r() < 0.18) continue;   // a gap: the base shows through
      ctx.globalAlpha = aLo + r() * (aHi - aLo);
      softDab(ctx, c + Math.cos(ang) * rad, c + Math.sin(ang) * rad, ang, h * 0.75, w, fill, blur * S / 520, off);
    }
  };
  for(let i = 0; i < 46; i++) streak(7, 0.25, 0.45, 0.05, 0.09, 3, 5);      // a wide soft wash
  for(let i = 0; i < 120; i++) streak(2.5, 0.55, 0.9, 0.014, 0.04, 4, 9);   // the main streaks
  for(let i = 0; i < 40; i++) streak(0.8, 0.7, 0.95, 0.004, 0.01, 2, 5);    // a few fine flecks
  ctx.globalAlpha = 1;
  // the rim, darkening into the pressing's own rim colour at the edge
  const g = ctx.createRadialGradient(c, c, R * 0.9, c, c, R);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, rim);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  ctx.restore();
}

/* ---- PX3: marbles ----
   The Dec 16 mockup's swirl. 3D value noise is sampled on a circle whose
   angle is the disc's own angle, twisted a little more with each step
   out from the label, so the swirl follows the record's turn with no
   seam. A domain warp bends it into clouds, and each ink is laid either
   as a soft cloud (where the noise rises past a level) or as a thin vein
   (where the noise crosses its middle). Per pixel, so a marble is drawn
   to ImageData rather than with canvas shapes. */

// A seeded 3D value noise, in [0, 1], trilinear with a smoothstep fade.
export function makeNoise(seed){
  const r = mulberry32(seed), P = new Uint8Array(512), G = new Float32Array(256);
  for(let i = 0; i < 256; i++){ P[i] = i; G[i] = r(); }
  for(let i = 255; i > 0; i--){
    const j = Math.floor(r() * (i + 1));
    const t = P[i]; P[i] = P[j]; P[j] = t;
  }
  for(let i = 0; i < 256; i++) P[i + 256] = P[i];
  const v = (x, y, z) => G[P[P[P[x & 255] + (y & 255)] + (z & 255)]];
  return (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    let u = x - X, w = y - Y, q = z - Z;
    u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); q = q * q * (3 - 2 * q);
    const a = v(X, Y, Z), b = v(X + 1, Y, Z), c = v(X, Y + 1, Z), d = v(X + 1, Y + 1, Z);
    const e = v(X, Y, Z + 1), f = v(X + 1, Y, Z + 1), g = v(X, Y + 1, Z + 1), h = v(X + 1, Y + 1, Z + 1);
    const ab = a + (b - a) * u, cd = c + (d - c) * u, ef = e + (f - e) * u, gh = g + (h - g) * u;
    const lo = ab + (cd - ab) * w, hi = ef + (gh - ef) * w;
    return lo + (hi - lo) * q;
  };
}
// fractal sum of `octaves` layers of noise n, normalised back to [0, 1]
export function fbm(n, x, y, z, octaves){
  let s = 0, a = 0.5, t = 0;
  for(let i = 0; i < octaves; i++){
    s += a * n(x, y, z); t += a;
    x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5;
  }
  return s / t;
}

// '#rrggbb', 'rgb(...)' or 'rgba(...)' to [r, g, b, a], a in [0, 1]
export function parseColor(str){
  const s = String(str || '').trim();
  if(s[0] === '#'){
    const [r, g, b] = hexRgb(s.length === 4 ? '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3] : s);
    return [r, g, b, 1];
  }
  const m = s.match(/rgba?\(([^)]*)\)/i);
  if(m){
    const p = m[1].split(',').map(x => parseFloat(x));
    return [p[0] || 0, p[1] || 0, p[2] || 0, p.length > 3 && !isNaN(p[3]) ? p[3] : 1];
  }
  return [0, 0, 0, 1];
}

/* The inks for a marble def. A def can list its own in swirlInks (the
   four new marbles, inked as in the mockup); otherwise they come from its body,
   veins, rim and flecks, with `swirl` choosing whether the vein colour
   runs mostly as thin veins ('vein') or as soft clouds ('cloud'). */
export function marbleInks(def){
  if(Array.isArray(def.swirlInks) && def.swirlInks.length) return def.swirlInks;
  const veins = def.veins || def.colors[1], rim = def.rim || def.colors[2];
  const inks = [{ color: rim, mode: 'cloud', at: 0.55, soft: 0.15, alpha: 0.45, scale: 1 }];
  if(def.swirl === 'cloud'){
    inks.push({ color: veins, mode: 'cloud', at: 0.52, soft: 0.14, alpha: 0.75, scale: 1.1 });
    inks.push({ color: veins, mode: 'vein', sharp: 16, alpha: 0.5, scale: 1.7 });
  } else {
    inks.push({ color: veins, mode: 'cloud', at: 0.62, soft: 0.1, alpha: 0.3, scale: 1.2 });
    inks.push({ color: veins, mode: 'vein', sharp: 10, alpha: 0.85, scale: 1.3 });
  }
  if(def.flecks) inks.push({ color: def.flecks, mode: 'cloud', at: 0.76, soft: 0.04, alpha: 0.9, scale: 2.8 });
  return inks;
}

// true for a marble whose body is see-through (Moonstone): painted to a
// PNG with the clear body left clear, so the art behind still shows
export function marbleIsClear(def){
  return def.finish === 'translucent' || parseColor(def.body || def.colors[0])[3] < 1;
}

// Paints a marble pressing into ctx, a size x size square at the origin.
// Only the colour: no grooves, sheen or label (decision 10).
export function paintMarble(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), c = S / 2, R = S / 2;
  const img = ctx.createImageData(S, S), D = img.data;
  const nW = makeNoise(seed), nI = [makeNoise(seed + 11), makeNoise(seed + 23), makeNoise(seed + 37)];
  const body = parseColor(def.body || def.colors[0]);
  const rimC = parseColor(def.rim || def.colors[2]);
  const inks = marbleInks(def).map(k => {
    const p = parseColor(k.color);
    return { rgb: p, a: (k.alpha == null ? 1 : k.alpha) * p[3], vein: k.mode === 'vein',
      sharp: k.sharp || 10, at: k.at == null ? 0.5 : k.at, soft: k.soft || 0.12, scale: k.scale || 1 };
  });
  const ring = def.ring || 2.2, depth = def.depth || 3.2;
  // inside the label nothing shows, so it gets the plain body
  const inner = LABEL_R * 0.92;
  for(let y = 0; y < S; y++){
    for(let x = 0; x < S; x++){
      const o = (y * S + x) * 4;
      const dx = x - c + 0.5, dy = y - c + 0.5, rad = Math.hypot(dx, dy) / R;
      let r = body[0], g = body[1], b = body[2], A = body[3];
      if(rad > 1.0){
        // outside the disc: the rim colour for an opaque pressing (the
        // JPEG has no clear corners, and the round disc never shows them),
        // clear for a clear one
        if(A < 1){ D[o + 3] = 0; continue; }
        D[o] = rimC[0]; D[o + 1] = rimC[1]; D[o + 2] = rimC[2]; D[o + 3] = 255;
        continue;
      }
      if(rad >= inner){
        const tw = Math.atan2(dy, dx) + rad * 1.6;
        let px = Math.cos(tw) * ring, py = Math.sin(tw) * ring, pz = rad * depth;
        const wx = fbm(nW, px, py, pz, 3) - 0.5, wy = fbm(nW, px + 5.2, py + 1.3, pz + 2.8, 3) - 0.5;
        px += wx * 1.8; py += wy * 1.8; pz += wx * 1.2;
        for(let i = 0; i < inks.length; i++){
          const k = inks[i];
          const v = fbm(nI[i % 3], px * k.scale, py * k.scale, pz * k.scale, 4);
          let a;
          if(k.vein){ a = Math.max(0, 1 - Math.abs(v - 0.5) * k.sharp); a = a * a * a; }
          else a = Math.min(1, Math.max(0, (v - k.at) / k.soft));
          a *= k.a;
          if(a <= 0) continue;
          // ink laid over what is there: plain mixing for an opaque body,
          // and for a clear one the ink adds its own cover
          const nA = a + A * (1 - a);
          const wOld = A * (1 - a) / nA, wNew = a / nA;
          r = r * wOld + k.rgb[0] * wNew; g = g * wOld + k.rgb[1] * wNew; b = b * wOld + k.rgb[2] * wNew;
          A = nA;
        }
        // a soft rim: the last few percent ease toward the rim colour
        if(rad > 0.94){
          const t = (rad - 0.94) / 0.06 * 0.3 * rimC[3];
          r += (rimC[0] - r) * t; g += (rimC[1] - g) * t; b += (rimC[2] - b) * t;
          if(A < 1) A = A + (1 - A) * t * 0.5;
        }
      }
      D[o] = r; D[o + 1] = g; D[o + 2] = b;
      D[o + 3] = Math.round(A * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
}

/* ================= plan 49 RP1: the effect swirls =================
   docs/49_PRESSINGS_REPAINT.md, decisions 4 and 6. Swirl, smoke, cloud,
   galaxy and Aurora are painted on the marble painter above, each turned
   into a marble def with the Dec 17 mockup's inks. Smoke, cloud and
   Aurora get a partly clear body, so the platter shows through them;
   swirl and galaxy are opaque. A galaxy then gets its stars on top. */

const EFFECT_SWIRLS = new Set(['swirl', 'smoke', 'cloud', 'galaxy', 'aurora']);
const rgbaOf = (color, a) => { const [r, g, b] = parseColor(color); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; };
const darken = (hex, t) => mixHex(hex, '#000000', t);

// The marble def paintMarble() takes for a swirl, smoke, cloud, galaxy or
// Aurora def; null for any other pattern.
export function effectMarble(def){
  if(!def || !EFFECT_SWIRLS.has(def.pattern)) return null;
  const [a, b, c] = def.colors;
  const m = (body, rim, finish, inks) => ({ pattern: 'marble', name: def.name, finish,
    body, rim, colors: [body, b, rim], swirlInks: inks });
  switch(def.pattern){
    case 'swirl': {
      const [i1, i2] = def.inks || [a, b];
      return m(i1, def.rim || c, 'opaque', [
        { color: i2, mode: 'cloud', at: 0.5, soft: 0.12, alpha: 0.95, scale: 0.9 },
        { color: i2, mode: 'vein', sharp: 12, alpha: 0.6, scale: 1.4 },
        { color: darken(i1, 0.35), mode: 'vein', sharp: 14, alpha: 0.45, scale: 2 }]);
    }
    case 'smoke': {
      const [t1, t2, t3] = def.tones || [a, b, c];
      return m(rgbaOf(t1, 0.78), rgbaOf(def.rim || t3, 0.8), 'translucent', [
        { color: t2, mode: 'cloud', at: 0.42, soft: 0.3, alpha: 0.7, scale: 0.8 },
        { color: def.drift || t2, mode: 'cloud', at: 0.6, soft: 0.22, alpha: 0.45, scale: 1.3 },
        { color: t3, mode: 'vein', sharp: 6, alpha: 0.5, scale: 1.1 }]);
    }
    case 'cloud': {
      const base = def.base || a, ink = def.ink || b, rim = def.rim || c;
      return m(rgbaOf(base, 0.85), rgbaOf(rim, 0.85), 'translucent', [
        { color: ink, mode: 'cloud', at: 0.55, soft: 0.08, alpha: 0.95, scale: 1 },
        { color: ink, mode: 'cloud', at: 0.62, soft: 0.12, alpha: 0.5, scale: 1.9 },
        { color: rim, mode: 'vein', sharp: 10, alpha: 0.3, scale: 1.4 }]);
    }
    case 'galaxy': {
      const [t1, t2] = def.tones || [a, b];
      const rim = def.rim || c;
      return m(t1, rim, 'opaque', [
        { color: t2, mode: 'cloud', at: 0.45, soft: 0.2, alpha: 0.85, scale: 0.9 },
        { color: rim, mode: 'cloud', at: 0.58, soft: 0.15, alpha: 0.55, scale: 1.3 },
        { color: [].concat(def.specks || c)[0], mode: 'vein', sharp: 18, alpha: 0.18, scale: 1.6 }]);
    }
    default: // aurora
      return m('rgba(236,240,244,0.06)', 'rgba(255,255,255,0.35)', 'translucent', [
        { color: a, mode: 'cloud', at: 0.5, soft: 0.15, alpha: 1, scale: 0.9 },
        { color: b, mode: 'cloud', at: 0.55, soft: 0.12, alpha: 1, scale: 1.2 },
        { color: '#FFFFFF', mode: 'vein', sharp: 8, alpha: 0.35, scale: 1.5 }]);
  }
}

// A galaxy's stars, drawn over its swirl: about 190 small dots in its
// speck colours between the label and the rim, a few of them larger with
// a soft glow. Seeded apart from the swirl, from the same album seed.
export function paintStars(ctx, def, size, seed){
  const S = size, c = S / 2, R = S / 2, r = mulberry32((seed + 99) >>> 0);
  const cols = [].concat(def.specks || def.colors[2]);
  ctx.save();
  for(let i = 0; i < 190; i++){
    const rad = R * Math.sqrt(0.13 + r() * 0.8), th = r() * Math.PI * 2;
    const big = r() < 0.06, s = (big ? 1.6 + r() * 1.4 : 0.4 + r() * 0.9) * S / 320;
    const col = cols[Math.floor(r() * cols.length)];
    ctx.fillStyle = col;
    ctx.globalAlpha = big ? 0.95 : 0.35 + r() * 0.6;
    ctx.shadowColor = col; ctx.shadowBlur = big ? s * 4 : 0;
    ctx.beginPath(); ctx.arc(c + Math.cos(th) * rad, c + Math.sin(th) * rad, s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

const paintEffect = (ctx, def, size, seed) => paintMarble(ctx, effectMarble(def), size, seed);
function paintGalaxy(ctx, def, size, seed){
  paintMarble(ctx, effectMarble(def), size, seed);
  paintStars(ctx, def, size, seed);
}

/* ================= plan 49 RP2: bursts =================
   A burst is streaks of ink pushed straight out from the label, longer
   than a splatter's and with fewer gaps, each narrowing and fading as it
   nears the rim, then a soft fade back into the base and the rim colour.
   Three passes, as the splatter: wide soft rays, the main rays, and a few
   fine ones. Like paintSplatter(), ctx must be a fresh canvas. */
export function paintBurst(ctx, def, size, seed){
  const S = size, c = S / 2, R = S / 2, labelR = R * LABEL_R, off = S * 4;
  const base = def.base || def.colors[1], ink = def.ink || def.colors[0], rim = def.rim || def.colors[2];
  const r = mulberry32(seed);
  ctx.save();
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);
  const shades = [ink, mixHex(ink, base, 0.3), darken(ink, 0.2)];
  const ray = (blur, aLo, aHi, wLo, wHi, lLo, lHi, nLo, nHi) => {
    const th = r() * Math.PI * 2, start = labelR * 1.01 + r() * R * 0.04;
    const len = R * (lLo + r() * (lHi - lLo)), n = nLo + Math.floor(r() * (nHi - nLo + 1));
    const fill = shades[Math.floor(r() * shades.length)];
    ctx.fillStyle = fill;
    const w0 = R * (wLo + r() * (wHi - wLo));
    for(let k = 0; k < n; k++){
      const t = k / (n - 1), rad = start + len * t;
      if(rad > R * 0.99) break;
      if(r() < 0.07) continue;   // an occasional gap
      const ang = th + (r() - 0.5) * 0.02;
      ctx.globalAlpha = (aLo + r() * (aHi - aLo)) * (1 - t * 0.55);
      softDab(ctx, c + Math.cos(ang) * rad, c + Math.sin(ang) * rad, ang, len / n * 0.9, w0 * (1.15 - t * 0.85), fill, blur * S / 520, off);
    }
  };
  for(let i = 0; i < 40; i++) ray(8, 0.25, 0.4, 0.05, 0.08, 0.3, 0.5, 5, 8);        // wide soft rays
  for(let i = 0; i < 150; i++) ray(2, 0.6, 0.95, 0.012, 0.03, 0.35, 0.62, 10, 18);  // the main rays
  for(let i = 0; i < 60; i++) ray(0.8, 0.7, 0.95, 0.004, 0.009, 0.2, 0.45, 6, 10);  // fine rays
  ctx.globalAlpha = 1;
  // the rays fade back into the base toward the rim
  const f = ctx.createRadialGradient(c, c, R * 0.62, c, c, R);
  f.addColorStop(0, rgbaOf(base, 0));
  f.addColorStop(0.75, rgbaOf(base, 0.55));
  f.addColorStop(1, rgbaOf(base, 0.8));
  ctx.fillStyle = f;
  ctx.fillRect(0, 0, S, S);
  const g = ctx.createRadialGradient(c, c, R * 0.9, c, c, R);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, rim);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  ctx.restore();
}

/* ================= plan 49 RP3: seams =================
   Split, tri-split, pinwheel, ring, core and target, painted per pixel so
   the line between two colours wanders a little and blends slightly,
   the way pressed vinyl's inks meet, rather than running ruler-straight. */

const lerp4 = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t,
  A[2] + (B[2] - A[2]) * t, A[3] + (B[3] - A[3]) * t];
// an angle folded into (-PI, PI]
const wrapAngle = a => { a %= Math.PI * 2; if(a > Math.PI) a -= Math.PI * 2; if(a <= -Math.PI) a += Math.PI * 2; return a; };

// Per pixel: fn(x, y, rad, ang), with x and y in disc radii from the
// centre, gives [r, g, b, a] for a point on the disc. The last few
// percent ease toward the rim colour, as paintMarble() does, and outside
// the disc is the rim colour (the image is a JPEG and the disc is round).
function paintPixels(ctx, S, rimColor, fn, clearOutside){
  const img = ctx.createImageData(S, S), D = img.data, c = S / 2, rimC = parseColor(rimColor);
  for(let y = 0; y < S; y++){
    for(let x = 0; x < S; x++){
      const o = (y * S + x) * 4, dx = (x - c + 0.5) / c, dy = (y - c + 0.5) / c, rad = Math.hypot(dx, dy);
      let p;
      if(rad > 1) p = [rimC[0], rimC[1], rimC[2], clearOutside ? 0 : 1];
      else {
        p = fn(dx, dy, rad, Math.atan2(dy, dx));
        if(rad > 0.94) p = lerp4(p, [rimC[0], rimC[1], rimC[2], Math.max(p[3], rimC[3])], (rad - 0.94) / 0.06 * 0.35);
      }
      D[o] = p[0]; D[o + 1] = p[1]; D[o + 2] = p[2]; D[o + 3] = Math.round(p[3] * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
}

// Two inks across a seam `dist` (in disc radii) away: they blend over
// about 3% of the radius, with fine noise close to the line so the
// colours bleed into each other a little.
function seamMix(own, other, dist, n, x, y){
  const near = Math.exp(-dist / 0.025);
  if(near < 0.01) return own;
  const f = (fbm(n, x * 5, y * 5, 4.2, 2) - 0.5) * 0.7;
  return lerp4(own, other, Math.min(0.5, Math.max(0, 0.5 - dist / 0.03 + f * near)));
}

/* FB5 (docs/83_INK_BLEED.md): how two colours meet on a real record. The
   lumps of vinyl sit side by side under the press and are squeezed out from
   the middle, so the seam is tight by the label and frays on the way to the
   rim: long tongues of each colour run out into the other, along the flow
   and never across it, with thin veils of colour past them.
   `dist` is the signed distance to the seam (in disc radii), below zero on
   `a`'s side and above on `b`'s. `fray` is less where the seam lies across
   the flow: there it's the pull outward (flowBack()) that draws it out. */
const ramp = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
export function inkBleed(a, b, dist, n, rad, ang, fray = 1){
  const out = Math.max(0, Math.min(1, (rad - LABEL_R) / (1 - LABEL_R)));
  const reach = 0.02 + 0.15 * Math.pow(out, 1.15), far = Math.abs(dist);
  if(far > reach * 3.4) return dist < 0 ? a : b;
  // noise drawn out along the radius: many steps round the disc, few out
  const lean = ang + rad * 0.22, cx = Math.cos(lean), cy = Math.sin(lean);
  const wide = fbm(n, cx * 7 + 9, cy * 7 + 9, rad * 1.5, 2) - 0.5;
  const fine = fbm(n, cx * 24 + 31, cy * 24 + 31, rad * 2.1, 2) - 0.5;
  const at = dist + (wide * 2.1 + fine * 1.5) * reach * fray;
  const soft = 0.007 + 0.03 * out;
  let t = ramp(-soft, soft, at);
  // the veils: faint wisps of the other colour beyond the tongues
  const wisp = ramp(0.5, 0.74, fbm(n, cx * 15 + 60, cy * 15 + 60, rad * 1.1 + 4, 2)) * 0.42 * out * Math.exp(-far / (reach * 1.1));
  t += (t < 0.5 ? 1 - t : -t) * wisp;
  return lerp4(a, b, t);
}

// Where the vinyl at this spot came from: nearer the middle, by an amount
// that changes round the disc, which draws a seam lying across the flow out
// into rounded tongues.
function flowBack(n, rad, ang){
  const out = Math.max(0, (rad - LABEL_R) / (1 - LABEL_R)), cx = Math.cos(ang), cy = Math.sin(ang);
  const long = fbm(n, cx * 4.5 + 17, cy * 4.5 + 17, 0.6, 2) - 0.5, thin = fbm(n, cx * 13 + 43, cy * 13 + 43, 2.6, 2) - 0.5;
  return rad * (1 - out * (0.16 + long * 0.75 + thin * 0.4));
}

// Which seam a pixel sits nearest, of seams running out from the label at
// `angleOf(i)`, and the signed distance to it: above zero past the seam,
// going round.
function nearestSeam(k, ang, rad, angleOf){
  let best = 9, seam = 0;
  for(let i = 0; i < k; i++){
    const d = wrapAngle(ang - angleOf(i)) * rad;
    if(Math.abs(d) < Math.abs(best)){ best = d; seam = i; }
  }
  return { seam, dist: best };
}

// opts.across: a split's, tri-split's or pinwheel's seams run across the
// disc instead of at the seeded angle, so the share card's half disc
// shows every colour on its visible left side (plan 49 decision 10).
export function paintZones(ctx, def, size, seed, opts){
  const S = Math.max(1, Math.round(size)), n = makeNoise(seed), r = mulberry32(seed);
  const seeded = r() * Math.PI * 2, across = !!(opts && opts.across);
  const rim = def.colors[2], p = def.pattern;
  if(p === 'split' || p === 'pinwheel'){
    // seams at k angles; a split's halves meet along a horizontal line
    // when across, so the left half holds both
    const rot = across ? 0 : seeded;
    const inks = (def.inks || def.colors).map(parseColor), k = p === 'split' ? 2 : 6;
    const curl = p === 'pinwheel' ? 0.7 : 0, wander = p === 'split' ? 0.9 : 0.4;
    const bases = Array.from({ length: k }, (_, i) => rot + i * Math.PI * 2 / k + (r() - 0.5) * 0.15);
    return paintPixels(ctx, S, rim, (x, y, rad, ang) => {
      const { seam, dist } = nearestSeam(k, ang, rad, i => bases[i] + curl * (rad - LABEL_R) + (fbm(n, rad * 1.6, i * 3.1, 0.7, 2) - 0.5) * wander);
      return inkBleed(inks[(seam + 1) % 2], inks[seam % 2], dist, n, rad, ang, curl ? 0.45 : 1);
    });
  }
  if(p === 'tri-split'){
    // three bands across; stacked top to bottom when across
    const rot = across ? Math.PI / 2 : seeded, ca = Math.cos(rot), sa = Math.sin(rot);
    const inks = (def.inks || def.colors).map(parseColor);
    return paintPixels(ctx, S, rim, (x, y, rad, ang) => {
      // the middle band is squeezed out both ways, so it widens to the rim
      const pull = rad > 0 ? flowBack(n, rad, ang) / rad : 1;
      const u = (x * ca + y * sa) * pull, v = (-x * sa + y * ca) * pull, half = 0.22 + 0.1 * v * v;
      const fray = 1 - 0.8 * Math.abs(u) / Math.max(0.01, Math.hypot(u, v));
      const b1 = -half + (fbm(n, v * 2, 1.3, 0.2, 3) - 0.5) * 0.14, b2 = half + (fbm(n, v * 2, 7.9, 3.1, 3) - 0.5) * 0.14;
      return Math.abs(u - b1) < Math.abs(u - b2) ? inkBleed(inks[0], inks[1], u - b1, n, rad, ang, fray) : inkBleed(inks[1], inks[2], u - b2, n, rad, ang, fray);
    });
  }
  if(p === 'ring' || p === 'core'){
    const I = parseColor(def.inner || def.colors[0]), O = parseColor(def.outer || def.colors[1]);
    const r0 = p === 'ring' ? 0.5 : 0.8;
    return paintPixels(ctx, S, rim, (x, y, rad, ang) => {
      const rb = r0 + (fbm(n, Math.cos(ang) * 1.4, Math.sin(ang) * 1.4, 2.2, 4) - 0.5) * 0.16;
      return seamMix(rad < rb ? I : O, rad < rb ? O : I, Math.abs(rad - rb), n, x, y);
    });
  }
  // target: three ink bands on the base, wandering together
  const B = parseColor(def.base || def.colors[1]), K = parseColor(def.ink || def.colors[0]);
  return paintPixels(ctx, S, rim, (x, y, rad, ang) => {
    const w = (fbm(n, Math.cos(ang) * 1.2, Math.sin(ang) * 1.2, 5.5, 3) - 0.5) * 0.06;
    let best = 9, inside = false;
    for(const [a, b] of TARGET_BANDS){
      const lo = a + w, hi = b + w;
      if(rad >= lo && rad <= hi) inside = true;
      best = Math.min(best, Math.abs(rad - lo), Math.abs(rad - hi));
    }
    return seamMix(inside ? K : B, inside ? B : K, best, n, x, y);
  });
}
export const TARGET_BANDS = [[0.42, 0.5], [0.6, 0.68], [0.79, 0.87]];
const ZONES = new Set(['split', 'tri-split', 'pinwheel', 'ring', 'core', 'target']);

/* ================= plan 49 RP5: Glow, Liquid filled and Black ice =================
   The last three rares, drawn as in the Dec 17 mockup. All three keep
   clear pixels, so they are PNGs, and outside the disc stays clear. */

// Glow: the marble painter with a partly clear pale-green body, its light
// green as a soft cloud, a faint white bloom and faint darker veins
export function glowMarble(def){
  const [a, b, c] = def.colors;
  return { pattern: 'marble', name: def.name, finish: 'translucent',
    body: rgbaOf(b, 0.88), rim: c, colors: def.colors, swirlInks: [
      { color: a, mode: 'cloud', at: 0.45, soft: 0.3, alpha: 0.85, scale: 0.8 },
      { color: '#FFFFFF', mode: 'cloud', at: 0.62, soft: 0.15, alpha: 0.4, scale: 1.6 },
      { color: c, mode: 'vein', sharp: 6, alpha: 0.22, scale: 1.2 }] };
}
const paintGlow = (ctx, def, size, seed) => paintMarble(ctx, glowMarble(def), size, seed);

// Liquid filled: a clear body with a sealed band from half the radius to
// near the rim. Inside the band a seeded waterline wavers across the disc,
// with a bright line along it, the drift greens deepening below it and
// about 26 small bubbles.
export const LIQUID_BAND = [0.5, 0.95];
export function paintLiquid(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), n = makeNoise(seed), r = mulberry32(seed);
  const rot = r() * Math.PI * 2, ca = Math.cos(rot), sa = Math.sin(rot);
  const drift = def.drift || [def.colors[1], def.colors[1]];
  const clear = [244, 241, 234, 0.22], deep = parseColor(drift[0]), top = parseColor(drift[1]);
  const seal = [255, 255, 255, 0.55], line = [235, 250, 246, 0.85];
  const level = 0.05 + r() * 0.2;
  const [inner, outer] = LIQUID_BAND;
  paintPixels(ctx, S, def.colors[2], (x, y, rad) => {
    const v = -x * sa + y * ca, u = x * ca + y * sa;
    if(Math.abs(rad - inner) < 0.012 || Math.abs(rad - outer) < 0.012) return seal;
    if(rad < inner || rad > outer) return clear;
    const surface = level + Math.sin(u * 5 + rot) * 0.025 + (fbm(n, u * 3, 0.5, 0.5, 3) - 0.5) * 0.08;
    const below = v - surface;
    if(below < -0.012) return clear;
    if(below < 0.012) return line;
    const depth = Math.min(1, below / 0.6), sway = (fbm(n, u * 4, v * 4, 2, 3) - 0.5) * 0.4;
    return lerp4(top, deep, Math.min(1, Math.max(0, depth + sway)));
  }, true);
  if(!ctx.arc) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  for(let i = 0; i < 26; i++){
    const rad = 0.55 + r() * 0.36, th = r() * Math.PI * 2, b = (0.6 + r() * 1.8) * S / 240;
    ctx.lineWidth = Math.max(0.6, b * 0.35);
    ctx.beginPath();
    ctx.arc(S / 2 + Math.cos(th) * rad * S / 2, S / 2 + Math.sin(th) * rad * S / 2, b, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// Black ice: the jet core out to about 0.79 of the radius, its edge
// wandering and breaking into smoke over the clear band
export const BLACK_ICE_EDGE = 0.79;
export function paintBlackIce(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), n = makeNoise(seed);
  const J = parseColor(def.jet || '#1C1A1E'), jet = [J[0], J[1], J[2], 0.97], clear = [236, 240, 244, 0.1];
  paintPixels(ctx, S, 'rgba(255,255,255,.35)', (x, y, rad, ang) => {
    const edge = BLACK_ICE_EDGE + (fbm(n, Math.cos(ang) * 1.5, Math.sin(ang) * 1.5, 1.1, 3) - 0.5) * 0.08;
    const smoke = fbm(n, x * 3.2, y * 3.2, rad * 2, 4);
    const past = rad - edge;
    const a = past < 0 ? 1 : Math.max(0, 1 - past / (0.05 + smoke * 0.18)) * (0.4 + smoke * 0.9);
    return lerp4(clear, jet, Math.min(1, a));
  }, true);
}
const RARES = new Set(['glow', 'liquid', 'black-ice']);

/* ================= plan 49 RP4: see-through solids =================
   A see-through solid, and Nychthemeron, is the marble painter with a
   partly clear body in the solid's own body colour, one soft cloud of
   its lighter ring colour and one of its rim colour, so the platter
   shows through a little and the colour has depth (decision 4).
   Nychthemeron paints its night colours after sundown (decision 7). */
export function clearSolidMarble(def, night){
  const cols = night && def.night ? def.night : def.colors;
  const [hi, body, rim] = cols;
  return { pattern: 'marble', name: def.name, finish: 'translucent',
    body: rgbaOf(body, 0.8), rim, colors: [body, body, rim], swirlInks: [
      { color: hi, mode: 'cloud', at: 0.46, soft: 0.35, alpha: 0.4, scale: 0.7 },
      { color: rim, mode: 'cloud', at: 0.58, soft: 0.3, alpha: 0.35, scale: 1 }] };
}
const paintClearSolid = (ctx, def, size, seed, opts) =>
  paintMarble(ctx, clearSolidMarble(def, !!opts?.night), size, seed);
const CLEAR_SOLIDS = new Set(['solid', 'nychthemeron']);

/* ================= PS1 (docs/59_PRESSINGS_250.md): six new techniques =================
   Quad, Butterfly, Haze, Spiral, Corona and Speckle split, as painted in
   the Dec 20 mockup Ken approved. The first four are painted per pixel
   through paintPixels(), like the seams above; Corona and Speckle split
   are a seam painting with small dots of a third ink laid over it. */

// Quad: four quarters round the label, two inks in turn (or four), the
// seams wandering as a split's do. across: seams at 0/90/180/270 degrees.
export function paintQuad(ctx, def, size, seed, opts){
  const S = Math.max(1, Math.round(size)), n = makeNoise(seed), r = mulberry32(seed);
  const rot = opts && opts.across ? Math.PI / 4 : r() * Math.PI * 2;
  const inks = (def.inks || def.colors).map(parseColor), k = 4;
  const bases = Array.from({ length: k }, (_, i) => rot + i * Math.PI / 2 + (r() - 0.5) * 0.12);
  return paintPixels(ctx, S, def.rim || def.colors[2], (x, y, rad, ang) => {
    const { seam, dist } = nearestSeam(k, ang, rad, i => bases[i] + (fbm(n, rad * 1.6, i * 3.1, 0.7, 2) - 0.5) * 0.6);
    return inkBleed(inks[(seam + k - 1) % inks.length], inks[seam % inks.length], dist, n, rad, ang);
  });
}

// Butterfly: a blot of the first ink on the second, mirrored across a
// line through the label, like a Rorschach print, with a darker vein of
// the blot's own ink inside it, also mirrored.
export const BUTTERFLY_EDGE = 0.2;
export function paintButterfly(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), n = makeNoise(seed), r = mulberry32(seed);
  const rot = r() * Math.PI, ca = Math.cos(rot), sa = Math.sin(rot);
  const [i1, i2] = def.inks || def.colors;
  const A = parseColor(i1), B = parseColor(i2), Ad = parseColor(darken(i1, 0.25));
  return paintPixels(ctx, S, def.rim || def.colors[2], (x, y) => {
    const u = x * ca + y * sa, v = -x * sa + y * ca, au = Math.abs(u);
    const w = fbm(n, au * 2.0 + 0.2, v * 2.3, 1.7, 4) + (fbm(n, au * 7, v * 7, 5.3, 2) - 0.5) * 0.14;
    const m = w - au * 0.75 - Math.abs(v) * 0.12;
    const inBlot = m > BUTTERFLY_EDGE;
    let blot = A;
    if(inBlot){
      const vein = Math.abs(fbm(n, au * 4, v * 4, 9.1, 3) - 0.5);
      if(vein < 0.035) blot = lerp4(A, Ad, 1 - vein / 0.035);
    }
    return seamMix(inBlot ? blot : B, inBlot ? B : A, Math.abs(m - BUTTERFLY_EDGE) * 0.7, n, x, y);
  });
}

// Haze: def.inner at the label fading to def.outer at the edge, the line
// between them soft and uneven. A see-through haze keeps its pixels
// partly clear, clearer toward the label.
export function paintHaze(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), n = makeNoise(seed);
  const I = parseColor(def.inner || def.colors[0]), O = parseColor(def.outer || def.colors[1]);
  const clear = def.finish === 'translucent';
  return paintPixels(ctx, S, def.rim || def.colors[2], (x, y, rad, ang) => {
    const wob = (fbm(n, Math.cos(ang) * 1.3, Math.sin(ang) * 1.3, rad * 2.2, 4) - 0.5) * 0.35;
    let t = (rad - LABEL_R) / (1 - LABEL_R) + wob;
    t = Math.max(0, Math.min(1, t)); t = t * t * (3 - 2 * t);
    const p = lerp4(I, O, t);
    if(clear) p[3] = 0.55 + 0.3 * t;
    return p;
  }, clear);
}

// Spiral: two inks wound out from the label in two arms, a little under
// one turn from label to rim.
export function paintSpiral(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), n = makeNoise(seed), r = mulberry32(seed);
  const rot = r() * Math.PI * 2, turns = 0.75 + r() * 0.2;
  const [i1, i2] = def.inks || def.colors;
  const A = parseColor(i1), B = parseColor(i2);
  return paintPixels(ctx, S, def.rim || def.colors[2], (x, y, rad, ang) => {
    const t = (rad - LABEL_R) / (1 - LABEL_R);
    const ph = ang + rot - t * turns * Math.PI * 2 + (fbm(n, x * 2, y * 2, 3.3, 3) - 0.5) * 0.5;
    const sv = Math.sin(ph * 2);
    return seamMix(sv > 0 ? A : B, sv > 0 ? B : A, Math.abs(sv) * rad * 0.35, n, x, y);
  });
}

// small round flecks of `ink` between the label and the rim, at radii
// radius(r) gives (a fraction of the disc's radius, or null to skip)
function paintFlecks(ctx, size, seed, ink, count, radius){
  const S = size, c = S / 2, R = S / 2, r = mulberry32(seed >>> 0);
  ctx.save();
  for(let i = 0; i < count; i++){
    const th = r() * Math.PI * 2, f = radius(r);
    const big = r() < 0.07, s = (big ? 1.5 + r() * 1.5 : 0.4 + r() * 1.0) * S / 320;
    const k = r(), rot = r() * Math.PI, stretch = 1 + r();
    if(f == null || f > 0.97 || f < LABEL_R * 1.04) continue;
    ctx.globalAlpha = 0.55 + r() * 0.45;
    ctx.fillStyle = k < 0.2 ? darken(ink, 0.15) : ink;
    ctx.beginPath();
    ctx.ellipse(c + Math.cos(th) * f * R, c + Math.sin(th) * f * R, s * stretch, s, rot, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Corona: a core (def.inner) inside the body (def.outer), the edge
// between them sprayed with def.ink, clustered on the edge.
export function paintCorona(ctx, def, size, seed){
  paintZones(ctx, { ...def, pattern: 'core', colors: [def.inner, def.outer, def.rim || def.colors[2]] }, size, seed);
  paintFlecks(ctx, size, seed + 7, def.ink, 900, r => 0.8 + (r() + r() + r() - 1.5) * 0.18);
}

// Speckle split: a split, flecked all over with def.ink.
export function paintSpeckleSplit(ctx, def, size, seed, opts){
  paintZones(ctx, { ...def, pattern: 'split' }, size, seed, opts);
  paintFlecks(ctx, size, seed + 13, def.ink, 700, r => Math.sqrt(0.12 + r() * 0.86));
}

/* ================= PS2 (docs/59_PRESSINGS_250.md): the 26 signs =================
   As painted in the Dec 20 mockup Ken approved. A constellation is a night
   sky tinted by its sign's element, with the figure out in the band between
   the label and the rim. An animal is lacquer in its fixed element's colour
   with a seal holding its character, the same character five more times
   round the band, and gold rings. Yin Yang is the taijitu across the disc;
   the Bagua is the eight trigrams round red lacquer. All opaque. */

// the sky: def.sky[0] at the label fading to def.sky[1] at the rim, with a
// faint haze of the element's tint
function paintSky(ctx, def, S, seed){
  const n = makeNoise(seed), top = parseColor(def.sky[0]), bot = parseColor(def.sky[1]), tint = parseColor(def.tint);
  paintPixels(ctx, S, def.rim || def.sky[1], (x, y, rad) => {
    const p = lerp4(top, bot, Math.min(1, rad));
    const a = Math.max(0, fbm(n, x * 1.5 + 1.5, y * 1.5 + 1.5, 1.3, 4) - 0.5) * 0.55;
    return lerp4(p, [tint[0], tint[1], tint[2], 1], a);
  });
}
function dot(ctx, x, y, r){ ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

export const SIGN_FIGURE_AT = 0.665;   // the figure's centre, in disc radii
export function paintConstellation(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), c = S / 2, u = S / 360, r = mulberry32(seed >>> 0);
  paintSky(ctx, def, S, seed);
  ctx.save();
  // small background stars
  for(let i = 0; i < 260; i++){
    const rad = c * Math.sqrt(0.1 + r() * 0.88), th = r() * Math.PI * 2, s = (0.3 + r() * 0.7) * u;
    ctx.globalAlpha = 0.25 + r() * 0.55;
    ctx.fillStyle = r() < 0.25 ? def.tint : '#F4F1EA';
    dot(ctx, c + Math.cos(th) * rad, c + Math.sin(th) * rad, s);
  }
  const fig = SIGN_FIGURES[def.figure];
  if(fig){
    const ang = -Math.PI / 2 - 0.5 + r();
    const cx = c + Math.cos(ang) * c * 0.66, cy = c + Math.sin(ang) * c * SIGN_FIGURE_AT, sc = c * 0.31;
    const at = ([x, y]) => [cx + x * sc, cy + y * sc];
    ctx.strokeStyle = def.tint; ctx.lineWidth = 1.7 * u; ctx.globalAlpha = 0.8; ctx.lineCap = 'round';
    for(const [a, b] of fig.lines){
      const [ax, ay] = at(fig.stars[a]), [bx, by] = at(fig.stars[b]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.fillStyle = '#FFFDF6'; ctx.shadowColor = def.tint;
    fig.stars.forEach((st, i) => {
      const rr = ((fig.bright || []).includes(i) ? 4.2 : 2.7) * u;
      ctx.shadowBlur = rr * 4;
      const [x, y] = at(st); dot(ctx, x, y, rr);
    });
    ctx.shadowBlur = 3;
    for(const st of fig.cluster || []){ const [x, y] = at(st); dot(ctx, x, y, 1.1 * u); }
  }
  ctx.restore();
}

// the lacquer under an animal and the Bagua: a soft marble of the body
// colour clouded with the deep one
export function lacquerMarble(def){
  return { pattern: 'marble', name: def.name, finish: 'opaque', body: def.body, rim: def.deep,
    colors: [def.body, def.deep, def.deep],
    swirlInks: [{ color: def.deep, mode: 'cloud', at: 0.55, soft: 0.2, alpha: 0.45, scale: 0.9 },
      { color: mixHex(def.body, '#FFFFFF', 0.18), mode: 'vein', sharp: 16, alpha: 0.25, scale: 1.4 }] };
}
// a character's outline (sign-glyphs.js) filled in a box `box` wide
// centred on the origin; nothing where the canvas has no Path2D
function fillGlyph(ctx, ch, box){
  const d = SIGN_GLYPHS[ch];
  if(!d || typeof Path2D === 'undefined') return;
  ctx.save();
  ctx.scale(box / 1000, box / 1000);
  ctx.translate(-500, -500);
  ctx.fill(new Path2D(d));
  ctx.restore();
}
export const SEAL_AT = 0.64;   // the seal's centre, in disc radii
export function paintSeal(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), c = S / 2, u = S / 360;
  paintMarble(ctx, lacquerMarble(def), S, seed);
  const light = def.element === 'metal', earthy = def.element === 'earth';
  ctx.save();
  ctx.strokeStyle = def.ring; ctx.globalAlpha = 0.85;
  for(const [r, w] of [[0.9, 1.6], [0.87, 0.7], [0.4, 0.9]]){
    ctx.lineWidth = w * u; ctx.beginPath(); ctx.arc(c, c, c * r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const ang = -Math.PI / 2 + (mulberry32(seed >>> 0)() - 0.5) * 0.6, sz = c * 0.3;
  ctx.save();
  ctx.translate(c + Math.cos(ang) * c * SEAL_AT, c + Math.sin(ang) * c * SEAL_AT);
  ctx.rotate(ang + Math.PI / 2);
  ctx.fillStyle = light ? 'rgba(154,51,40,.92)' : 'rgba(0,0,0,.18)';
  ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
  ctx.strokeStyle = light ? '#F4F1EA' : def.ink; ctx.lineWidth = 2 * u;
  ctx.strokeRect(-sz / 2 + 2 * u, -sz / 2 + 2 * u, sz - 4 * u, sz - 4 * u);
  ctx.fillStyle = light ? '#F4F1EA' : def.ink;
  fillGlyph(ctx, def.glyph, sz * 0.74);
  ctx.restore();
  // the same character five more times round the band, faint
  ctx.fillStyle = light ? '#8A7A5A' : def.ink; ctx.globalAlpha = earthy ? 0.35 : 0.28;
  for(let k = 1; k < 6; k++){
    const t = ang + k * Math.PI * 2 / 6;
    ctx.save();
    ctx.translate(c + Math.cos(t) * c * SEAL_AT, c + Math.sin(t) * c * SEAL_AT);
    ctx.rotate(t + Math.PI / 2);
    fillGlyph(ctx, def.glyph, c * 0.12);
    ctx.restore();
  }
  ctx.restore();
}

// Yin Yang: dark on the left, light on the right, each half's head a
// half-size circle of its own colour with a dot of the other in it
export function taijituWhite(dx, dy){
  let white = dx > 0;
  if(Math.hypot(dx, dy + 0.5) < 0.5) white = false;
  if(Math.hypot(dx, dy - 0.5) < 0.5) white = true;
  if(Math.hypot(dx, dy + 0.5) < 0.1) white = true;
  if(Math.hypot(dx, dy - 0.5) < 0.1) white = false;
  return white;
}
export function paintTaijitu(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), n = makeNoise(seed);
  const yin = parseColor(def.yin), yang = parseColor(def.yang);
  paintPixels(ctx, S, def.rim || def.yin, (x, y) => {
    const p = taijituWhite(x, y) ? yang : yin, w = (fbm(n, x * 3, y * 3, 1, 3) - 0.5) * 18;
    return [p[0] + w, p[1] + w, p[2] + w, 1];
  });
}

// the Earlier Heaven order, clockwise from the top: Qian, Xun, Kan, Gen,
// Kun, Zhen, Li, Dui; each trigram's lines inner to outer, 1 solid
export const BAGUA_TRIGRAMS = [[1,1,1],[0,1,1],[0,1,0],[0,0,1],[0,0,0],[1,0,0],[1,0,1],[1,1,0]];
export function paintBagua(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), c = S / 2, u = S / 360;
  paintMarble(ctx, lacquerMarble(def), S, seed);
  ctx.save();
  ctx.strokeStyle = def.ink; ctx.globalAlpha = 0.9;
  for(const [r, w] of [[0.93, 1.6], [0.5, 1.2], [0.46, 0.6]]){
    ctx.lineWidth = w * u; ctx.beginPath();
    for(let k = 0; k <= 8; k++){
      const t = -Math.PI / 2 + Math.PI / 8 + k * Math.PI / 4, px = c + Math.cos(t) * c * r, py = c + Math.sin(t) * c * r;
      if(k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1; ctx.fillStyle = def.ink;
  BAGUA_TRIGRAMS.forEach((lines, k) => {
    ctx.save(); ctx.translate(c, c); ctx.rotate(k * Math.PI / 4);
    lines.forEach((solid, j) => {
      const yy = -c * (0.6 + j * 0.1), w = c * 0.3, h = c * 0.055;
      if(solid) ctx.fillRect(-w / 2, yy - h / 2, w, h);
      else { ctx.fillRect(-w / 2, yy - h / 2, w * 0.42, h); ctx.fillRect(w / 2 - w * 0.42, yy - h / 2, w * 0.42, h); }
    });
    ctx.restore();
  });
  ctx.restore();
}

/* ================= PS3 (docs/59_PRESSINGS_250.md): the Kongo cosmology =================
   The 24 pressings drawn from Fu-Kiau's African Cosmology of the
   Bantu-Kongo, as painted in the Dec 20 mockup Ken approved. One painter,
   paintKongo(), draws each by its def.kongo name. Sizes are in units of a
   360px disc (u) so every size draws the same picture. All opaque. */

const K_BLACK = '#141210', K_RED = '#B5332A', K_WHITE = '#EEE9DE', K_YELLOW = '#E2B23A', K_CREAM = '#EDE3CF';
// the four moments of the sun on the cosmogram: Tukula top, Kala right
// (rising), Luvemba left (setting), Musoni bottom (midnight, under the
// Kalunga line)
export const KONGO_SUNS = { tukula: -Math.PI / 2, kala: 0, luvemba: Math.PI, musoni: Math.PI / 2 };

function kongoKit(ctx, S, seed){
  const c = S / 2, u = S / 360;
  const at = (ang, r) => [c + Math.cos(ang) * c * r, c + Math.sin(ang) * c * r];
  const k = {
    c, u, at,
    marble(body, inks, salt, target){
      paintMarble(target || ctx, { pattern: 'marble', name: 'kongo', finish: 'opaque', body, rim: mixHex(body, '#000000', 0.4),
        colors: [body, body, body], swirlInks: inks }, S, (seed + salt) >>> 0);
    },
    radial(stops){
      const gr = ctx.createRadialGradient(c, c, 0, c, c, c);
      stops.forEach(([t, col]) => gr.addColorStop(t, col));
      ctx.fillStyle = gr; ctx.fillRect(0, 0, S, S);
    },
    glowSun(x, y, r, col, glow){
      ctx.save();
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
      gr.addColorStop(0, glow); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    },
    kalunga(col, a){
      ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.lineWidth = 2 * u;
      ctx.beginPath(); ctx.moveTo(0, c); ctx.lineTo(S, c); ctx.stroke(); ctx.restore();
    },
    // a V opening outward, with its own mark: a seed, waves, a standing
    // line or a fading echo
    vee(x, y, ang, size, col, w, extra){
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-size * 0.5, -size * 0.5); ctx.lineTo(0, size * 0.45); ctx.lineTo(size * 0.5, -size * 0.5); ctx.stroke();
      if(extra === 'seed'){ ctx.beginPath(); ctx.arc(0, size * 0.05, size * 0.09, 0, Math.PI * 2); ctx.fill(); }
      if(extra === 'waves'){
        ctx.lineWidth = w * 0.5;
        for(const f of [0.25, 0.42]){ ctx.beginPath(); ctx.arc(0, size * 0.45, size * f + size * 0.2, -Math.PI * 0.72, -Math.PI * 0.28); ctx.stroke(); }
      }
      if(extra === 'stand'){
        ctx.beginPath(); ctx.moveTo(0, size * 0.35); ctx.lineTo(0, -size * 0.35); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, -size * 0.48, size * 0.08, 0, Math.PI * 2); ctx.fill();
      }
      if(extra === 'fade'){
        ctx.globalAlpha = 0.35;
        ctx.beginPath(); ctx.moveTo(-size * 0.3, -size * 0.75); ctx.lineTo(0, -size * 0.05); ctx.lineTo(size * 0.3, -size * 0.75); ctx.stroke();
      }
      ctx.restore();
    },
    veeRing(col, extra){
      for(let i = 0; i < 7; i++){
        const t = -Math.PI / 2 + i * Math.PI * 2 / 7, [x, y] = at(t, 0.67);
        k.vee(x, y, t + Math.PI / 2, c * 0.3, col, 3.2 * u, extra);
      }
    },
    // another painter's pressing laid down whole, on a canvas of its own
    // where it needs one (a clear body over a fill); nothing with no canvas
    layer(def, salt){
      const cv = makeCanvas();
      const g = cv && cv.getContext && cv.getContext('2d');
      if(!g) return;
      cv.width = S; cv.height = S;
      PAINTERS[def.pattern](g, def, S, (seed + salt) >>> 0);
      ctx.drawImage(cv, 0, 0, S, S);
    },
  };
  return k;
}

const KONGO_SUN = (key, stops, sunCol, glow, line) => (ctx, S, k) => {
  k.radial(stops);
  const [x, y] = k.at(KONGO_SUNS[key], 0.68);
  k.glowSun(x, y, k.c * 0.1, sunCol, glow);
  k.kalunga(line, 0.5);
};
const KONGO_DRAW = {
  dikenga(ctx, S, k){
    const { c, u } = k;
    k.marble('#6E3A22', [{ color: '#5A2E1A', mode: 'cloud', at: 0.5, soft: 0.2, alpha: 0.5, scale: 1 }], 3);
    ctx.save(); ctx.fillStyle = '#16232E'; ctx.globalAlpha = 0.92; ctx.fillRect(0, c, S, c); ctx.restore();
    ctx.save(); ctx.strokeStyle = K_CREAM; ctx.lineWidth = 2.4 * u;
    ctx.beginPath(); ctx.arc(c, c, c * 0.8, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c - c * 0.8, c); ctx.lineTo(c + c * 0.8, c); ctx.moveTo(c, c - c * 0.8); ctx.lineTo(c, c + c * 0.8); ctx.stroke();
    for(const [key, col] of [['tukula', K_RED], ['kala', K_BLACK], ['luvemba', K_WHITE], ['musoni', K_YELLOW]]){
      const [x, y] = k.at(KONGO_SUNS[key], 0.8);
      ctx.fillStyle = col; ctx.lineWidth = 2 * u;
      ctx.beginPath(); ctx.arc(x, y, c * 0.085, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  },
  musoni: KONGO_SUN('musoni', [[0, '#7A5A10'], [0.6, '#C9961E'], [1, '#E2B23A']], '#FFE07A', 'rgba(255,214,90,.75)', '#3A2A08'),
  kala: KONGO_SUN('kala', [[0, '#2A2420'], [1, '#0E0C0B']], '#1A1614', 'rgba(255,150,80,.55)', K_CREAM),
  tukula: KONGO_SUN('tukula', [[0, '#7A1A12'], [0.7, '#B5332A'], [1, '#D2502E']], '#FFB070', 'rgba(255,170,90,.7)', K_CREAM),
  luvemba(ctx, S, k){
    k.marble('#EEE9DE', [{ color: '#D9D2C2', mode: 'cloud', at: 0.5, soft: 0.18, alpha: 0.6, scale: 1.3 },
      { color: '#FFFFFF', mode: 'cloud', at: 0.62, soft: 0.1, alpha: 0.6, scale: 2.2 }], 8);
    const [x, y] = k.at(KONGO_SUNS.luvemba, 0.68);
    k.glowSun(x, y, k.c * 0.1, '#FFFFFF', 'rgba(255,240,210,.7)');
    k.kalunga('#6E6A60', 0.5);
  },
  mbungi(ctx, S, k){
    const { c, u } = k;
    k.radial([[0, '#1E1F24'], [1, '#08090B']]);
    ctx.save(); ctx.strokeStyle = '#B9B5AC'; ctx.lineWidth = 1.6 * u;
    ctx.beginPath(); ctx.moveTo(0, c); ctx.lineTo(S, c); ctx.stroke();
    const [x] = k.at(0, 0.66);
    ctx.fillStyle = '#101114'; ctx.beginPath(); ctx.arc(x, c, c * 0.09, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  },
  kalunga(ctx, S, k, seed){
    k.radial([[0, '#FFF2C0'], [0.42, '#FFB040'], [0.62, '#D2401E'], [0.82, '#4A0E08'], [1, '#0E0807']]);
    const r = mulberry32((seed + 5) >>> 0);
    ctx.save();
    for(let i = 0; i < 90; i++){
      const t = r() * Math.PI * 2, r0 = 0.55 + r() * 0.15, r1 = r0 + 0.1 + r() * 0.25;
      ctx.strokeStyle = 'rgba(255,' + (120 + r() * 100 | 0) + ',40,' + (0.25 + r() * 0.4) + ')';
      ctx.lineWidth = (0.8 + r() * 1.6) * k.u;
      const [ax, ay] = k.at(t, r0), [bx, by] = k.at(t + (r() - 0.5) * 0.08, r1);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    ctx.restore();
  },
  kimbwandende(ctx, S, k, seed){
    paintSplatter(ctx, { pattern: 'splatter', name: 'Kimbwandende', base: '#140806', ink: '#FF7A2A', rim: '#0A0403',
      colors: ['#140806', '#FF7A2A', '#0A0403'] }, S, seed);
    const r = mulberry32((seed + 9) >>> 0);
    ctx.save(); ctx.shadowColor = '#FFB040'; ctx.shadowBlur = 4 * k.u;
    for(let i = 0; i < 260; i++){
      const t = r() * Math.PI * 2, rr = 0.38 + r() * 0.58, s = (0.6 + r() * 1.8) * k.u;
      ctx.fillStyle = r() < 0.3 ? '#FFE07A' : '#FF9A3A'; ctx.globalAlpha = 0.5 + r() * 0.5;
      const [x, y] = k.at(t, rr); ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  },
  luku(ctx, S, k){
    k.marble('#3A0E06', [{ color: '#C4401A', mode: 'cloud', at: 0.5, soft: 0.12, alpha: 0.85, scale: 1 },
      { color: '#FF9A3A', mode: 'vein', sharp: 10, alpha: 0.9, scale: 1.5 }, { color: '#FFE07A', mode: 'vein', sharp: 20, alpha: 0.6, scale: 2.2 }], 12);
  },
  nza(ctx, S, k){
    const { c } = k;
    // the waters below the Kalunga line, under the land above it
    k.marble('#123A5A', [{ color: '#1F5A82', mode: 'vein', sharp: 10, alpha: 0.6, scale: 1.6 },
      { color: '#0A2238', mode: 'cloud', at: 0.55, soft: 0.15, alpha: 0.6, scale: 1 }], 15);
    const cv = makeCanvas(), g = cv && cv.getContext && cv.getContext('2d');
    if(g){
      cv.width = S; cv.height = S;
      k.marble('#4A5527', [{ color: '#2A6A4F', mode: 'cloud', at: 0.5, soft: 0.15, alpha: 0.7, scale: 1.2 },
        { color: '#8B6A3A', mode: 'cloud', at: 0.62, soft: 0.1, alpha: 0.5, scale: 1.8 }], 14, g);
      ctx.drawImage(cv, 0, 0, S, c, 0, 0, S, c);
    }
    k.kalunga(K_CREAM, 0.9);
  },
  yankunzu(ctx, S, k){
    k.marble('#2E6A3A', [{ color: '#1E4A2A', mode: 'cloud', at: 0.5, soft: 0.16, alpha: 0.7, scale: 1 },
      { color: '#5BAA6A', mode: 'cloud', at: 0.62, soft: 0.1, alpha: 0.55, scale: 1.7 }, { color: '#2A6A82', mode: 'vein', sharp: 12, alpha: 0.5, scale: 1.4 }], 21);
  },
  yavemba(ctx, S, k){
    k.marble('#8A8680', [{ color: '#6E6A64', mode: 'cloud', at: 0.5, soft: 0.2, alpha: 0.6, scale: 1 },
      { color: '#B9B5AC', mode: 'cloud', at: 0.64, soft: 0.1, alpha: 0.5, scale: 2.4 }, { color: '#4E4A44', mode: 'vein', sharp: 18, alpha: 0.35, scale: 2 }], 22);
  },
  mbengelele(ctx, S, k, seed){
    paintEffect(ctx, { pattern: 'swirl', name: 'Mbengelele', inks: ['#B5241A', '#FF8A2A'], rim: '#3A0806',
      colors: ['#B5241A', '#FF8A2A', '#3A0806'] }, S, seed);
    k.radial([[0, 'rgba(255,220,120,0)'], [0.7, 'rgba(255,200,100,0)'], [1, 'rgba(60,8,4,.55)']]);
  },
  vangama(ctx, S, k){ k.radial([[0, '#3A2A10'], [1, '#1A1208']]); k.veeRing(K_YELLOW, 'seed'); },
  vaika(ctx, S, k){
    k.marble('#D8C8A8', [{ color: '#C2B08A', mode: 'cloud', at: 0.5, soft: 0.2, alpha: 0.5, scale: 1 }], 31);
    k.veeRing(K_BLACK, 'waves');
  },
  vanga(ctx, S, k){ k.radial([[0, '#241010'], [1, '#0E0606']]); k.veeRing('#D2402E', 'stand'); },
  vunda(ctx, S, k){ k.radial([[0, '#1A2A3A'], [1, '#08121C']]); k.veeRing(K_WHITE, 'fade'); },
  makuku(ctx, S, k){
    const { c, u } = k;
    k.radial([[0, '#FFB040'], [0.4, '#B5401A'], [0.62, '#3A1A10'], [1, '#141008']]);
    for(let i = 0; i < 3; i++){
      const t = -Math.PI / 2 + i * Math.PI * 2 / 3, [x, y] = k.at(t, 0.66);
      ctx.save(); ctx.translate(x, y); ctx.rotate(t);
      const gr = ctx.createRadialGradient(-c * 0.04, -c * 0.04, 0, 0, 0, c * 0.2);
      gr.addColorStop(0, '#8A847C'); gr.addColorStop(0.7, '#4A4642'); gr.addColorStop(1, '#2A2622');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, 0, c * 0.2, c * 0.15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,150,60,.55)'; ctx.lineWidth = 2 * u;
      ctx.beginPath(); ctx.ellipse(0, 0, c * 0.2, c * 0.15, 0, Math.PI * 0.6, Math.PI * 1.4); ctx.stroke();
      ctx.restore();
    }
  },
  nkisi(ctx, S, k, seed){
    k.marble('#5A3E24', [{ color: '#4A3018', mode: 'cloud', at: 0.5, soft: 0.2, alpha: 0.6, scale: 1 }], 41);
    const r = mulberry32((seed + 42) >>> 0);
    ctx.save();
    for(let i = 0; i < 520; i++){
      const t = r() * Math.PI * 2, rr = Math.sqrt(0.13 + r() * 0.84), q = r();
      ctx.fillStyle = q < 0.35 ? '#EEE9DE' : q < 0.65 ? '#C4401A' : q < 0.85 ? '#5B8A3A' : '#1A1210';
      ctx.globalAlpha = 0.6 + r() * 0.4;
      const [x, y] = k.at(t, rr);
      ctx.beginPath(); ctx.ellipse(x, y, (0.6 + r() * 2.2) * k.u, (0.5 + r() * 1.2) * k.u, r() * 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  },
  nkata(ctx, S, k, seed){
    const n = makeNoise((seed + 51) >>> 0), A = parseColor('#2A4A2A'), B = parseColor('#C9A86A');
    paintPixels(ctx, S, '#2A4A2A', (x, y, rad, ang) => {
      const ph = rad * 9 * Math.PI - ang + (fbm(n, x * 3, y * 3, 1, 3) - 0.5) * 0.6;
      const t = Math.max(0, Math.min(1, Math.sin(ph) * 3 + 0.5)), sh = 0.85 + 0.15 * Math.cos(ph);
      return [(A[0] + (B[0] - A[0]) * t) * sh, (A[1] + (B[1] - A[1]) * t) * sh, (A[2] + (B[2] - A[2]) * t) * sh, 1];
    });
  },
  didi(ctx, S, k){
    const { c, u } = k;
    k.radial([[0, '#2A2F5A'], [1, '#0C0E22']]);
    ctx.save(); ctx.strokeStyle = '#D9B45A'; ctx.fillStyle = '#D9B45A'; ctx.lineWidth = 3 * u; ctx.lineCap = 'round';
    for(let i = 0; i < 6; i++){
      const t = -Math.PI / 2 + i * Math.PI / 3, [x0, y0] = k.at(t, 0.93), [x1, y1] = k.at(t, 0.45);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      const a = Math.atan2(y1 - y0, x1 - x0);
      ctx.beginPath(); ctx.moveTo(x1 + Math.cos(a) * 6 * u, y1 + Math.sin(a) * 6 * u);
      ctx.lineTo(x1 + Math.cos(a + 2.5) * 12 * u, y1 + Math.sin(a + 2.5) * 12 * u);
      ctx.lineTo(x1 + Math.cos(a - 2.5) * 12 * u, y1 + Math.sin(a - 2.5) * 12 * u);
      ctx.closePath(); ctx.fill();
    }
    ctx.lineWidth = 1.2 * u; ctx.beginPath(); ctx.arc(c, c, c * 0.4, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  },
  meeting(ctx, S){
    ctx.fillStyle = '#C9A86A'; ctx.fillRect(0, 0, S, S);
    const s = S / 9;
    ctx.save();
    for(let j = -1; j < 11; j++) for(let i = -1; i < 11; i++){
      const x = i * s + (j % 2 ? s / 2 : 0), y = j * s * 0.62, m = ((i + j) % 3 + 3) % 3;
      ctx.fillStyle = m === 0 ? '#1A1210' : m === 1 ? '#8B2A1A' : '#5A3E24';
      ctx.beginPath(); ctx.moveTo(x, y - s * 0.32); ctx.lineTo(x + s * 0.3, y); ctx.lineTo(x, y + s * 0.32); ctx.lineTo(x - s * 0.3, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = K_CREAM; ctx.beginPath(); ctx.arc(x, y, s * 0.05, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  },
  ndozi(ctx, S, k, seed){
    // the dream cloud is see-through, so it's laid over its own violet
    ctx.fillStyle = '#2A2350'; ctx.fillRect(0, 0, S, S);
    k.layer({ pattern: 'cloud', name: 'Ndozi', finish: 'translucent', base: '#2A2350', ink: '#B9A0DA', rim: '#14102A',
      colors: ['#2A2350', '#2A2350', '#14102A'] }, 0);
    const r = mulberry32((seed + 61) >>> 0);
    ctx.save(); ctx.fillStyle = '#F4F1FF';
    for(let i = 0; i < 70; i++){
      const [x, y] = k.at(r() * Math.PI * 2, Math.sqrt(0.15 + r() * 0.8));
      ctx.globalAlpha = 0.3 + r() * 0.6; ctx.beginPath(); ctx.arc(x, y, (0.5 + r() * 1.2) * k.u, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  },
  dikanda(ctx, S, k){
    const { c, u } = k;
    const rings = ['#3A2414', '#8B4A22', '#C9A86A', '#5A3E24', '#B5332A', '#2A4A2A', '#141210'], r0 = 0.36, w = (0.98 - r0) / 7;
    ctx.fillStyle = '#141210'; ctx.fillRect(0, 0, S, S);
    for(let i = 6; i >= 0; i--){ ctx.fillStyle = rings[i]; ctx.beginPath(); ctx.arc(c, c, c * (r0 + w * (i + 1)), 0, Math.PI * 2); ctx.fill(); }
    ctx.save(); ctx.strokeStyle = 'rgba(237,227,207,.5)'; ctx.lineWidth = u;
    for(let i = 1; i < 7; i++){ ctx.beginPath(); ctx.arc(c, c, c * (r0 + w * i), 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  },
};
export const KONGO_NAMES = Object.keys(KONGO_DRAW);
export function paintKongo(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size));
  const draw = KONGO_DRAW[def.kongo];
  if(!draw) return;
  draw(ctx, S, kongoKit(ctx, S, seed >>> 0), seed >>> 0);
}

// Two sizes (decision 9): large for the platter, the gatefold sleeve, the
// crate's pull and the share card; small for chips, badges and shelves.
export const PRESSING_SIZES = { large: 768, small: 192 };
// PX3: a marble is painted pixel by pixel, about four times the work of
// a splatter's dabs per pixel, so it is painted smaller and the browser
// scales it up. Its swirl is soft, so the scaling doesn't show; at 768 a
// marble took about 0.3 s in the test engine, at 512 about 0.15 s.
export const MARBLE_SIZES = { large: 512, small: 160 };
const MARBLE_MAX = 640;   // the share card's largest marble, painted once
export const PRESSING_CACHE_LIMIT = 80;
// Small ones are kept apart, and enough of them for the whole Pressings
// chart: with one list of 80, a longer chart was painted again every time.
export const SMALL_CACHE_LIMIT = 400;

const PAINTERS = { splatter: paintSplatter, marble: paintMarble,
  swirl: paintEffect, smoke: paintEffect, cloud: paintEffect, galaxy: paintGalaxy, aurora: paintEffect, burst: paintBurst,
  split: paintZones, 'tri-split': paintZones, pinwheel: paintZones, ring: paintZones, core: paintZones, target: paintZones,
  quad: paintQuad, butterfly: paintButterfly, haze: paintHaze, spiral: paintSpiral, corona: paintCorona, 'speckle-split': paintSpeckleSplit,
  constellation: paintConstellation, seal: paintSeal, taijitu: paintTaijitu, bagua: paintBagua,
  kongo: paintKongo,
  solid: paintClearSolid, nychthemeron: paintClearSolid,
  glow: paintGlow, liquid: paintLiquid, 'black-ice': paintBlackIce };
// painted per pixel, so at the marble sizes (plan 49 decision 12)
const PS1_PIXELS = new Set(['quad', 'butterfly', 'haze', 'spiral', 'corona', 'speckle-split',
  'constellation', 'seal', 'taijitu', 'bagua', 'kongo']);   // PS2's signs and PS3's Kongo too
const perPixel = def => def.pattern === 'marble' || EFFECT_SWIRLS.has(def.pattern) || ZONES.has(def.pattern) || PS1_PIXELS.has(def.pattern)
  || CLEAR_SOLIDS.has(def.pattern) || RARES.has(def.pattern);
// a see-through body, kept clear in a PNG (plan 49 decision 6)
const isClear = def => def.pattern === 'marble' ? marbleIsClear(def)
  : CLEAR_SOLIDS.has(def.pattern) || RARES.has(def.pattern)
  || EFFECT_SWIRLS.has(def.pattern) && effectMarble(def).finish === 'translucent'
  || def.pattern === 'haze' && def.finish === 'translucent';

let makeCanvas = () => (typeof document !== 'undefined' && document.createElement)
  ? document.createElement('canvas') : null;
// Tests only: swap in a canvas maker (or one that returns null).
export function setCanvasMaker(fn){ makeCanvas = fn; }

// A fresh canvas with def painted on it at px x px, for a caller that
// draws onto its own, possibly scaled, canvas (the share card). null where
// there's no canvas or this pressing isn't painted. Not cached: the share
// card draws each disc once. opts goes to the painter: { across: true }
// turns a split's, tri-split's or pinwheel's seams for the half disc.
export function paintedCanvas(def, seed, px, opts){
  if(!paints(def)) return null;
  try{
    const cv = makeCanvas();
    const ctx = cv && cv.getContext && cv.getContext('2d');
    if(!ctx) return null;
    if(perPixel(def)) px = Math.min(px, MARBLE_MAX);
    cv.width = px; cv.height = px;
    const seedStr = seed == null || seed === '' ? def.name : String(seed);
    PAINTERS[def.pattern](ctx, def, px, seedFrom(seedStr), opts);
    return cv;
  }catch(_e){ return null; }
}

const largeCache = new Map(), smallCache = new Map();
export function pressingCacheSize(){ return largeCache.size + smallCache.size; }
export function clearPressingCache(){ largeCache.clear(); smallCache.clear(); }

export function paints(def){
  if(!def || !PAINTERS[def.pattern]) return false;
  // plan 49 decision 8: an opaque solid stays a flat fill
  return def.pattern !== 'solid' || def.finish === 'translucent';
}

// An image URL for def painted with seed (a string; the pressing's own
// name when none is given), at 'large' or 'small'. null when this
// pressing isn't painted, or there's no canvas to paint on.
export function pressingImage(def, seed, size, opts){
  if(!paints(def)) return null;
  const sizes = perPixel(def) ? MARBLE_SIZES : PRESSING_SIZES;
  const px = sizes[size] || sizes.large;
  const seedStr = seed == null || seed === '' ? def.name : String(seed);
  // Nychthemeron's day and night paintings are cached apart (decision 7)
  const key = def.pattern + '|' + def.name + '|' + seedStr + '|' + px
    + (def.pattern === 'nychthemeron' ? (opts?.night ? '|night' : '|day') : '');
  const small = size === 'small';
  const cache = small ? smallCache : largeCache;
  if(cache.has(key)){
    const hit = cache.get(key);
    cache.delete(key);
    cache.set(key, hit);   // most recently used goes to the end
    return hit;
  }
  let url = null;
  try{
    const cv = makeCanvas();
    const ctx = cv && cv.getContext && cv.getContext('2d');
    if(!ctx) return null;
    cv.width = px; cv.height = px;
    PAINTERS[def.pattern](ctx, def, px, seedFrom(seedStr), opts);
    // JPEG: an opaque pressing's disc is round, so the square's corners
    // never show, and a JPEG is a fraction of a PNG's size for a pattern
    // this busy. A clear body (Moonstone, and plan 49's smoke, cloud
    // and Aurora) needs a PNG's transparency.
    url = isClear(def)
      ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', 0.9);
  }catch(_e){ return null; }
  if(!url || url.indexOf('data:image') !== 0) return null;
  cache.set(key, url);
  const limit = small ? SMALL_CACHE_LIMIT : PRESSING_CACHE_LIMIT;
  while(cache.size > limit) cache.delete(cache.keys().next().value);
  return url;
}
