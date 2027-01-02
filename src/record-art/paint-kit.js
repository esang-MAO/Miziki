// The small parts every pressing painter is made of: a seeded random source,
// seeded noise, colour parsing and the per-pixel loop. Split out of
// pressing-paint.js (docs/84_DYED_AND_POURED.md) so pressing-dye.js can use
// them without the two files importing each other. No imports of its own.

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

export function hexRgb(h){
  const s = String(h).replace('#', '');
  return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16));
}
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

export const lerp4 = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t,
  A[2] + (B[2] - A[2]) * t, A[3] + (B[3] - A[3]) * t];
// 0 below lo, 1 above hi, easing between
export const ramp = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

// Per pixel: fn(x, y, rad, ang), with x and y in disc radii from the
// centre, gives [r, g, b, a] for a point on the disc. The last few
// percent ease toward the rim colour, as paintMarble() does, and outside
// the disc is the rim colour (the image is a JPEG and the disc is round).
export function paintPixels(ctx, S, rimColor, fn, clearOutside){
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
