// RP1 (docs/80_ROOMS_REPAINTED.md): the painted rooms. roomPicture() gives
// the picture as data, so this reads any point of any room's sky without a
// browser: the plain sky, the soft lights over it, then what's in the air.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAINTED_ROOMS, fall, paintRoomSky, pictureCss, roomPicture, roomSkies } from '../../src/profile/room-paint.js';
import { SHEET_H } from '../../src/profile/room-air.js';
import { SHELF_FINISHES } from '../../src/profile/shelf-finish.js';
import { WEATHER_SKIES } from '../../src/share/room-kit.js';
import { deepen, luminance, mix, tint, toLab } from '../../src/util/oklab.js';

const css = name => readFileSync(new URL('../../src/styles/' + name, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const WHITE = '#EFE9DF', BLACK = '#26202C';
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
function pointOf(pic, w){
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
// the worst contrast anywhere words go, averaged over a letter's width
function worst(pic, w, ink){
  const at = pointOf(pic, w), ink0 = luminance(ink);
  let low = 99;
  for(let y = 40; y < 700; y += 12) for(let x = 6; x < w; x += w > 400 ? 26 : 12){
    const spots = [[0, 0], [5, 0], [0, 5], [-5, 0], [0, -5]].map(([a, b]) => luminance(hex(at(x + a, y + b))));
    const here = spots.reduce((s, v) => s + v) / 5;
    low = Math.min(low, (Math.max(here, ink0) + 0.05) / (Math.min(here, ink0) + 0.05));
  }
  return low;
}
const weathers = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'].flatMap(kind => [true, false].map(isDay => ({ kind, isDay })));
const scenes = [...PAINTED_ROOMS.map(id => [id, id, {}]), ...weathers.map(weather => ['weather, ' + weather.kind + (weather.isDay ? ' day' : ' night'), 'weather', { weather }])];

test('RP1: every room colour but Night sky is painted, and Night sky is left to night-sky.js', () => {
  assert.deepEqual([...PAINTED_ROOMS].sort(), SHELF_FINISHES.map(f => f.id).filter(id => id !== 'sky').sort());
  const node = { style: { setProperty(){ assert.fail('Night sky painted'); } } };
  assert.equal(paintRoomSky(node, 'sky'), false);
  assert.equal(paintRoomSky(node, 'nowhere'), false);
  assert.equal(paintRoomSky({}, 'walnut'), false); // no real style: a test page's node
});

test('RP1: white text clears 4.5:1 over every room and every weather in dark, on a phone and a desktop', () => {
  for(const [name, id, opts] of scenes) for(const w of [390, 1300]){
    const r = worst(roomPicture(id, 'dark', { ...opts, w }), w, WHITE);
    assert.ok(r >= 4.5, `${name} at ${w}: ${r.toFixed(2)}`);
  }
});

test('RP1: black text clears 7:1 over every room and every weather in light', () => {
  for(const [name, id, opts] of scenes){
    const r = worst(roomPicture(id, 'light', { ...opts }), 390, BLACK);
    assert.ok(r >= 7, `${name}: ${r.toFixed(2)}`);
  }
});

test('RP1: a room is the same picture every time, and no two rooms share one', () => {
  const seen = new Set();
  for(const id of PAINTED_ROOMS){
    const one = pictureCss(roomPicture(id, 'dark'));
    assert.equal(pictureCss(roomPicture(id, 'dark')), one, id);
    assert.equal(roomSkies(id).dark, one, id);
    assert.doesNotMatch(one + roomSkies(id).light, /NaN|undefined|Infinity/, id);
    assert.ok(one.length < 40000, id + ' ' + one.length);
    seen.add(one);
  }
  assert.equal(seen.size, PAINTED_ROOMS.length);
});

test('RP1: every weather has its own sky, day and night, and holds still only where nothing moves over it', () => {
  assert.deepEqual(Object.keys(WEATHER_SKIES).sort(), weathers.map(w => w.kind + (w.isDay ? '-day' : '-night')).sort());
  assert.equal(new Set(weathers.map(weather => roomSkies('weather', { weather }).dark)).size, 12);
  const weather = { kind: 'rain', isDay: true };
  assert.ok(roomPicture('weather', 'dark', { weather, still: true }).marks.length > 0);
  assert.equal(roomPicture('weather', 'dark', { weather, still: false }).marks.length, 0);
});

test('RP1: paintRoomSky() puts both skies on the holder, and the CSS picks by theme', () => {
  const set = {}, node = { style: { setProperty(k, v){ set[k] = v; } }, attrs: {}, setAttribute(k, v){ this.attrs[k] = v; } };
  assert.equal(paintRoomSky(node, 'teak'), true);
  assert.deepEqual(Object.keys(set), ['--room-dark', '--room-light']);
  assert.ok('data-painted' in node.attrs);
  const store = css('18-storefront.css'), lib = css('35-library-room.css');
  assert.match(store, /\.profile-sides\[data-painted\]::before,\s*\.profile-sides\[data-painted\]\[data-side="b"\]::before\{background:[^}]*var\(--room-dim,transparent\)[^}]*var\(--room-dark\)\}/);
  assert.match(store, /:root\[data-theme="light"\] \.profile-sides\[data-painted\]::before\{display:block;background:var\(--room-light\)\}/);
  assert.match(store, /:root:not\(\[data-theme\]\) \.profile-sides\[data-painted\]::before\{display:block;background:var\(--room-light\)\}/);
  assert.match(lib, /\.lib-room\[data-painted\]\{background:[^}]*var\(--room-dim,transparent\)[^}]*var\(--room-dark\)\}/);
  assert.equal((lib.match(/\.lib-room\[data-painted\]\{background:var\(--room-light\);opacity:1\}/g) || []).length, 2);
});

test('oklab: halfway keeps its colour, a grey stays grey, and a yellow going down leans to amber, not olive', () => {
  assert.equal(mix('#336699', '#336699', 0.5), '#336699');
  const strong = h => { const [, a, b] = toLab(h); return Math.hypot(a, b); };
  assert.ok(strong(tint('#808080', 0.9, 0.06)) < 0.006);
  const down = deepen('#E9A24A', 0.09), hue = h => { const [, a, b] = toLab(h); return Math.atan2(b, a) * 180 / Math.PI; };
  assert.ok(luminance(down) <= 0.09);
  assert.ok(hue(down) < hue('#E9A24A') - 8, 'leans to amber');
});
