// Reads any point of a painted sky (profile/room-paint.js's picture as
// data) without a browser: the plain sky, the soft lights over it, then
// what's in the air. Shared by room-paint.test.js and season-room.test.js.
import { fall } from '../../src/profile/room-paint.js';
import { SHEET_H } from '../../src/profile/room-air.js';
import { luminance } from '../../src/util/oklab.js';

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const over = (c, top, a) => c.map((v, i) => v + (top[i] - v) * a);
const ramp = (steps, t) => {
  for(let i = 1; i < steps.length; i++) if(t <= steps[i][0]){
    const [p, a] = steps[i - 1], [q, b] = steps[i];
    return a + (b - a) * (t - p) / (q - p || 1);
  }
  return 0;
};

// the colour at x, y (sheet px) of a picture `w` wide
export function colourAt(pic, w){
  const stops = pic.stops.map(([p, c]) => [p, rgb(c)]), glows = pic.glows.map(g => [g, rgb(g.col)]);
  // specks smaller than a letter's stroke come and go behind a word; the
  // washes and the out-of-focus lights are what it has to read over
  const marks = pic.marks.filter(m => m.rx && Math.min(m.rx, m.ry) > 4).map(m => [m, rgb(m.col), Math.cos(-(m.turn || 0) * Math.PI / 180), Math.sin(-(m.turn || 0) * Math.PI / 180)]);
  // light through water: its brightest shaft, taken as if it were everywhere
  const shafts = pic.marks.filter(m => m.fade), shaft = Math.max(0, ...shafts.map(m => m.op));
  const lean = 3 * Math.PI / 180, len = w * Math.sin(lean) + SHEET_H * Math.cos(lean);
  return (x, y) => {
    const p = 50 + ((x - w / 2) * Math.sin(lean) + (y - SHEET_H / 2) * Math.cos(lean)) / len * 100;
    let i = 1;
    while(i < stops.length - 1 && stops[i][0] < p) i++;
    const [p0, c0] = stops[i - 1], [p1, c1] = stops[i];
    let c = over(c0, c1, Math.min(1, Math.max(0, (p - p0) / (p1 - p0))));
    for(const [g, col] of [...glows].reverse()) c = over(c, col, g.a * fall(Math.hypot((x / w * 100 - g.x) / g.w, (y / SHEET_H * 100 - g.y) / g.h)));
    if(shaft) c = over(c, rgb(shafts[0].col), shaft * Math.max(0, 1 - y / 560));
    for(const [m, col, cos, sin] of marks){
      const dx = x - m.x, dy = y - m.y, t = Math.hypot((dx * cos - dy * sin) / m.rx, (dx * sin + dy * cos) / m.ry);
      if(t < 1) c = over(c, col, m.op * ramp(m.soft ? [[0, 1], [0.35, 0.55], [1, 0]] : [[0, 0.7], [0.72, 0.85], [1, 0]], t));
    }
    return pic.grain ? over(c, [255, 255, 255], 0.0275) : c;
  };
}
// the worst contrast anywhere words go, averaged over a letter's width;
// `under` is {rgb, a}, a flat colour laid over the sky first
export function worstContrast(pic, w, ink, under){
  const sky = colourAt(pic, w), ink0 = luminance(ink);
  const at = under ? (x, y) => over(sky(x, y), under.rgb, under.a) : sky;
  let low = 99;
  for(let y = 40; y < 700; y += 12) for(let x = 6; x < w; x += w > 400 ? 26 : 12){
    const spots = [[0, 0], [5, 0], [0, 5], [-5, 0], [0, -5]].map(([a, b]) => luminance(hex(at(x + a, y + b))));
    const here = spots.reduce((s, v) => s + v) / 5;
    low = Math.min(low, (Math.max(here, ink0) + 0.05) / (Math.min(here, ink0) + 0.05));
  }
  return low;
}
