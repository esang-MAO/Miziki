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
   RP2 the bursts (paintBurst()).

   Only the colour is painted here: the label, grooves and sheen stay the
   platter's own layers on top (.label, .disc::before), as for every
   other pressing. Where there is no canvas (the unit tests, an old
   engine), pressingImage() returns null and tiers.js's
   variantBackground() falls back to its CSS gradient. */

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
  const streak = (blur, aLo, aHi, wLo, wHi, dabsLo, dabsHi) => {
    const th = r() * Math.PI * 2, start = labelR * 1.03 + r() * (R - labelR) * 0.5;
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

const PAINTERS = { splatter: paintSplatter, marble: paintMarble,
  swirl: paintEffect, smoke: paintEffect, cloud: paintEffect, galaxy: paintGalaxy, aurora: paintEffect, burst: paintBurst };
// painted per pixel, so at the marble sizes (plan 49 decision 12)
const perPixel = def => def.pattern === 'marble' || EFFECT_SWIRLS.has(def.pattern);
// a see-through body, kept clear in a PNG (plan 49 decision 6)
const isClear = def => def.pattern === 'marble' ? marbleIsClear(def)
  : EFFECT_SWIRLS.has(def.pattern) && effectMarble(def).finish === 'translucent';

let makeCanvas = () => (typeof document !== 'undefined' && document.createElement)
  ? document.createElement('canvas') : null;
// Tests only: swap in a canvas maker (or one that returns null).
export function setCanvasMaker(fn){ makeCanvas = fn; }

// A fresh canvas with def painted on it at px x px, for a caller that
// draws onto its own, possibly scaled, canvas (the share card). null where
// there's no canvas or this pressing isn't painted. Not cached: the share
// card draws each disc once.
export function paintedCanvas(def, seed, px){
  if(!paints(def)) return null;
  try{
    const cv = makeCanvas();
    const ctx = cv && cv.getContext && cv.getContext('2d');
    if(!ctx) return null;
    if(perPixel(def)) px = Math.min(px, MARBLE_MAX);
    cv.width = px; cv.height = px;
    const seedStr = seed == null || seed === '' ? def.name : String(seed);
    PAINTERS[def.pattern](ctx, def, px, seedFrom(seedStr));
    return cv;
  }catch(_e){ return null; }
}

const cache = new Map();
export function pressingCacheSize(){ return cache.size; }
export function clearPressingCache(){ cache.clear(); }

export function paints(def){ return !!(def && PAINTERS[def.pattern]); }

// An image URL for def painted with seed (a string; the pressing's own
// name when none is given), at 'large' or 'small'. null when this
// pressing isn't painted, or there's no canvas to paint on.
export function pressingImage(def, seed, size){
  if(!paints(def)) return null;
  const sizes = perPixel(def) ? MARBLE_SIZES : PRESSING_SIZES;
  const px = sizes[size] || sizes.large;
  const seedStr = seed == null || seed === '' ? def.name : String(seed);
  const key = def.pattern + '|' + def.name + '|' + seedStr + '|' + px;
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
    PAINTERS[def.pattern](ctx, def, px, seedFrom(seedStr));
    // JPEG: an opaque pressing's disc is round, so the square's corners
    // never show, and a JPEG is a fraction of a PNG's size for a pattern
    // this busy. A clear body (Moonstone, and plan 49's smoke, cloud
    // and Aurora) needs a PNG's transparency.
    url = isClear(def)
      ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', 0.9);
  }catch(_e){ return null; }
  if(!url || url.indexOf('data:image') !== 0) return null;
  cache.set(key, url);
  while(cache.size > PRESSING_CACHE_LIMIT) cache.delete(cache.keys().next().value);
  return url;
}
