/* RP1 (docs/80_ROOMS_REPAINTED.md): what each room has in its air: city
   lights, blossom, rain, haze, cloud, sparks. Each is a list of marks,
   placed by a generator seeded from the room's name, so a room looks the
   same every time it's drawn. Pure: profile/room-paint.js turns the marks
   into one small still SVG, and nothing here moves.

   A mark is {x, y, rx, ry, turn, col, soft, op}: an ellipse, `soft` with
   no edge at all or, without it, a small disc whose edge just melts; `leaf`
   makes it a leaf, leaning by `lean`. A few are {path, ...} for shapes an
   ellipse can't make. x and y are in the sheet's own px: 844 high, 390 wide
   on a phone and wider on a desktop. */
import { mix } from '../util/oklab.js';

export const SHEET_H = 844;
const PHONE_W = 390;

export function seeded(name){
  let s = [...name].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return () => {
    s = Math.imul(s ^ s >>> 15, 1 | s);
    s ^= s + Math.imul(s ^ s >>> 7, 61 | s);
    return ((s ^ s >>> 14) >>> 0) / 4294967296;
  };
}

// `count` of them on a phone, more on a wider sheet
const many = (count, w, make) => Array.from({ length: Math.round(count * Math.min(2.6, w / PHONE_W)) }, (_, i) => make(i));
const white = (col, t) => mix(col, '#FFFFFF', t);

// a band of haze, cloud or light lying across the sky
const band = (x, y, rx, ry, col, op, turn = 0) => ({ x, y, rx, ry, turn, col, soft: true, op });
const bands = (count, first, step, wobble, wide, thick, faint, turn) => (r, w, c, k) =>
  Array.from({ length: count }, (_, i) => band(r() * w, first + i * step + r() * wobble,
    (wide[0] + r() * wide[1]) * Math.max(1, w / 780), thick[0] + r() * thick[1], c, (faint[0] + r() * faint[1]) * k, turn));

export const AIR = {
  // the city's lights coming on along the horizon, a few out of focus
  lights: (r, w, c, k) => many(64, w, i => {
    const y = 360 + r() ** 0.75 * 170, x = r() * w, near = r() < 0.22, size = near ? 5 + r() * 7 : 1.2 + r() * 1.6;
    return { x, y, rx: size, ry: size, col: [mix(c, '#FFD9A0', 0.7), '#FFE9C8', c][i % 3], soft: i % 3 > 0, op: (near ? 0.22 : 0.75) * (0.5 + r() * 0.5) * k };
  }),
  // blossom drifting down from the top corner
  petals: (r, w, c, k) => many(34, w, () => {
    const t = r(), x = w - t * w * 1.05 + r() * 40, y = 20 + t * 300 + (r() - 0.35) * 190, near = r() < 0.25;
    const size = near ? 11 + r() * 15 : 2.5 + r() * 5;
    return { x, y, rx: size, ry: size * 0.68, turn: r() * 180, col: near ? white(c, 0.15) : c, soft: near, op: near ? 0.16 * k : (0.35 + r() * 0.4) * k };
  }),
  haze: (r, w, c, k) => bands(7, 250, 42, 16, [230, 160], [12, 20], [0.2, 0.2])(r, w, white(c, 0.15), k),
  fog: (r, w, c, k) => bands(9, 150, 52, 24, [260, 200], [22, 30], [0.2, 0.24])(r, w, white(c, 0.2), k),
  // high thin cloud, and the same lit from below at dusk
  streaks: (r, w, c, k) => bands(6, 90, 66, 30, [170, 160], [13, 22], [0.18, 0.22], -5)(r, w, white(c, 0.1), k),
  lit: (r, w, c, k) => bands(7, 200, 40, 20, [150, 150], [12, 18], [0.2, 0.22], -4)(r, w, c, k),
  // rain falling through low cloud
  rain: (r, w, c, k) => [
    ...many(74, w, () => {
      const x = r() * (w + 60), y = r() * 700 - 40, l = 16 + r() * 46;
      return { path: `M${x.toFixed(1)} ${y.toFixed(1)}l${(-l * 0.17).toFixed(1)} ${l.toFixed(1)}`, line: 0.6 + r() * 0.8, col: white(c, 0.4), op: (0.07 + r() * 0.22) * k };
    }),
    ...bands(5, 60, 70, 0, [200, 120], [24, 20], [0.16, 0])(r, w, c, k),
  ],
  // storm cloud, dark on top and warm underneath
  clouds: (r, w, c, k, dark) => Array.from({ length: 5 }, (_, g) => {
    const gx = r() * w;
    return Array.from({ length: 7 }, (_x, i) => {
      const x = gx + (i - 3) * 58 + r() * 26, y = 70 + g * 76 + (r() - 0.5) * 22, thick = 1 - Math.abs(i - 3) / 5;
      return [band(x, y + 26, 110 + r() * 50, 26 * thick + 10, c, 0.13 * k), band(x, y, 96 + r() * 50, 38 * thick + 14, dark, 0.26 * k)];
    });
  }).flat(2),
  stars: (r, w, c, k) => many(70, w, () => {
    const y = r() ** 1.4 * 430, big = r() < 0.1, size = big ? 2.2 : 0.5 + r() * 0.6;
    return { x: r() * w, y, rx: size, ry: size, col: '#DCE8F5', soft: big, op: (0.25 + r() * 0.5) * (1 - y / 520) * k };
  }),
  // sparks rising off the ember
  sparks: (r, w, c, k) => many(34, w, () => {
    const y = 560 - r() ** 1.7 * 430, x = w / 2 + (r() - 0.5) * w * (0.5 + (560 - y) / 600), near = r() < 0.15;
    const size = near ? 4 + r() * 4 : 0.8 + r() * 1.1;
    return { x, y, rx: size, ry: size, col: near ? c : '#FFC58A', soft: near, op: (near ? 0.25 : 0.7) * (0.4 + r() * 0.6) * k };
  }),
  // the seasons' own (RP2, profile/season-room.js), down the whole screen
  snow: (r, w, c, k) => many(74, w, () => {
    const near = r() < 0.17, x = r() * w, y = r() * SHEET_H * 0.95, size = near ? 5 + r() * 8 : 0.9 + r() * 1.5;
    return { x, y, rx: size, ry: size, col: near ? '#DDE9FA' : '#F1F6FF', soft: near, op: (near ? 0.2 : 0.6) * (0.4 + r() * 0.6) * k };
  }),
  fireflies: (r, w, c, k) => many(30, w, () => {
    const near = r() < 0.2, x = r() * w, y = 230 + r() ** 0.8 * 560, size = near ? 8 + r() * 8 : 2.4 + r() * 2.6;
    return { x, y, rx: size, ry: size, col: near ? '#F0C65A' : '#FFE9A0', soft: true, op: (near ? 0.22 : 0.8) * (0.4 + r() * 0.6) * k };
  }),
  leaves: (r, w, c, k) => many(26, w, i => {
    const near = r() < 0.25, x = r() * w, y = r() * SHEET_H * 0.93, size = near ? 13 + r() * 11 : 4 + r() * 4.5;
    const at = { x, y, turn: r() * 360, col: ['#D9772E', '#C2472A', '#E3A94A'][i % 3] };
    return near ? { ...at, rx: size, ry: size * 0.6, soft: true, op: 0.2 * k }
      : { ...at, rx: size * 0.75, ry: size, leaf: true, lean: r() * 30 - 15, op: (0.3 + r() * 0.38) * k };
  }),
  // daylight coming down through water
  shafts: (r, w, c, k) => many(8, w, i => {
    const x = -60 + i * 62 + r() * 34, wide = 16 + r() * 44, l = 430 + r() * 260, lean = -120 - r() * 60;
    const p = v => v.toFixed(0);
    return { path: `M${p(x + 90)} -40L${p(x + 90 + wide)} -40L${p(x + wide * 2.1 + lean + 90)} ${p(l)}L${p(x + lean + 60)} ${p(l)}Z`, fade: true, col: white(c, 0.2), op: (0.05 + r() * 0.1) * k };
  }),
};
