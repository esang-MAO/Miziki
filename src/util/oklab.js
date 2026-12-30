// Colour maths in OKLab, where halfway between two colours looks halfway
// and never turns grey, as plain sRGB mixing does. Pure. Used by
// profile/room-paint.js (docs/80_ROOMS_REPAINTED.md); hex strings in and out.
const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const unlin = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export function toLab(hex){
  const [r, g, b] = rgbOf(hex).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function linRgb([L, a, b]){
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

// A colour the screen can't show gives up strength, never its hue.
export function toHex([L, a, b]){
  let keep = 1, c = linRgb([L, a, b]);
  while(keep > 0 && c.some(v => v < -0.0005 || v > 1.0005)){ keep -= 0.03; c = linRgb([L, a * keep, b * keep]); }
  return '#' + c.map(v => Math.round(Math.min(255, Math.max(0, unlin(Math.max(0, v))))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// WCAG relative luminance, 0 to 1
export function luminance(hex){
  const [r, g, b] = rgbOf(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function mix(from, to, t){
  const a = toLab(from), b = toLab(to);
  return toHex(a.map((v, i) => v + (b[i] - v) * t));
}

// the same colour, k times as strong
export function saturate(hex, k){
  const [L, a, b] = toLab(hex);
  return toHex([L, a * k, b * k]);
}

// the same hue at lightness L, no stronger than `most`
export function tint(hex, L, most){
  const [, a, b] = toLab(hex), c = Math.hypot(a, b) || 1e-6;
  const to = Math.min(most, c * 0.62 + 0.004); // a grey stays grey
  return toHex([L, a * to / c, b * to / c]);
}

// No lighter than luminance `most`, as strong as before. A yellow taken
// down turns olive, so yellows lean to amber on the way.
export function deepen(hex, most){
  const [L0, a, b] = toLab(hex), c = Math.hypot(a, b), hue = Math.atan2(b, a) * 180 / Math.PI;
  const yellow = Math.max(0, 1 - Math.abs(hue - 88) / 38);
  let L = L0, out = hex;
  while(luminance(out) > most && L > 0.02){
    L -= 0.004;
    const h = (hue - yellow * Math.min(1, (L0 - L) / 0.22) * 30) * Math.PI / 180;
    out = toHex([L, c * Math.cos(h), c * Math.sin(h)]);
  }
  return out;
}

export const rgba = (hex, a) => `rgba(${rgbOf(hex).join(',')},${+a.toFixed(3)})`;
