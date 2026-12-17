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

// Two sizes (decision 9): large for the platter, the gatefold sleeve, the
// crate's pull and the share card; small for chips, badges and shelves.
export const PRESSING_SIZES = { large: 768, small: 192 };
export const PRESSING_CACHE_LIMIT = 80;

const PAINTERS = { splatter: paintSplatter };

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
  const px = PRESSING_SIZES[size] || PRESSING_SIZES.large;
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
    // JPEG: every painted pressing is opaque and the disc is round, so
    // the square's corners never show, and a JPEG is a fraction of a
    // PNG's size for a pattern this busy.
    url = cv.toDataURL('image/jpeg', 0.9);
  }catch(_e){ return null; }
  if(!url || url.indexOf('data:image') !== 0) return null;
  cache.set(key, url);
  while(cache.size > PRESSING_CACHE_LIMIT) cache.delete(cache.keys().next().value);
  return url;
}
