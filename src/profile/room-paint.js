/* RP1 (docs/80_ROOMS_REPAINTED.md): paints a room colour's sky. A room's
   own three sky colours go in (profile/shelf-finish.js's SHELF_FINISHES,
   or the weather's from share/room-kit.js) and a sky for each theme comes
   out, as a CSS background:

   Dark: a deep sky with one soft light in it, set above the shelf where it
   shows. It is mixed at the depth white text needs, so no grey shade goes
   over it; `k` in ROOMS below is how strong the light can be before white
   text drops under 4.5:1 (tests/unit/room-paint.test.js holds every room
   to that, on a phone and a desktop).
   Light: the same hues as a pale day, under black text.

   paintRoomSky() puts both on the holder as --room-dark and --room-light
   with data-painted, and the CSS picks by theme (18-storefront.css for the
   profile and the Room colour sheet, 35-library-room.css for the library).
   Night sky isn't painted here: night-sky.js draws the real one. The share
   card keeps the plain sky (share/room-kit.js). Still pictures only. */
import { SHELF_FINISHES } from './shelf-finish.js';
import { AIR, SHEET_H, seeded } from './room-air.js';
import { WEATHER_SKIES, skyStops } from '../share/room-kit.js';
import { deepen, mix, rgba, saturate, tint } from '../util/oklab.js';

/* The light (x and y in % of the screen, w and h its reach, a its
   strength, col when it isn't the sky's own brightest), what's in the air,
   any second light, and the most light the plain sky may hold (`most`). */
const HORIZON = { x: 50, y: 54, w: 120, h: 36, a: 0.42 };
const FAR_LIGHT = (y, col, a) => ({ x: 50, y, w: 95, h: 17, col, a });
const ROOMS = {
  walnut: { k: 0.71, most: 0.07, light: { x: 62, a: 0.5 }, air: [['lit', 1]] },
  oak: { k: 1.14, light: { x: 78, y: 20, w: 70, h: 26, a: 0.3, col: '#8FB4D8' }, more: [FAR_LIGHT(56, '#4E7FA0', 0.35)], air: [['stars', 0.9]] },
  teak: { k: 0.66, light: { y: 58, w: 85, h: 30, a: 0.62, col: '#F07A32' }, air: [['sparks', 1]] },
  ash: { k: 0.94, light: { x: 30, y: 0, w: 95, a: 0.34, col: '#A9E6D0' }, more: [FAR_LIGHT(56, '#5FB8A0', 0.3)], air: [['shafts', 1.2]] },
  black: { k: 1.14, most: 0.065, rich: 1, light: { x: 72, y: 26, w: 85, h: 30, a: 0.3, col: '#A7A2AE' }, air: [['streaks', 0.35]] },
  weather: { k: 0.88, light: { x: 100, y: 4, w: 95, h: 34, a: 0.45, col: '#FFE9B8' }, air: [['streaks', 0.7]] },
  'new-york': { k: 0.52, light: { a: 0.52 }, air: [['lights', 1], ['lit', 0.55]] },
  'los-angeles': { k: 0.52, most: 0.07, rich: 1.02, light: { x: 40, a: 0.5, h: 30 }, air: [['haze', 0.8]] },
  washington: { k: 0.33, most: 0.07, light: { x: 35, a: 0.34 }, air: [['petals', 1]] },
  philadelphia: { k: 0.57, light: { x: 30, a: 0.45 }, air: [['lights', 0.8], ['lit', 0.6]] },
  chicago: { k: 0.57, light: { x: 70, a: 0.3 }, air: [['streaks', 0.8]] },
  detroit: { k: 0.74, most: 0.068, light: { x: 66, a: 0.55, h: 30 }, air: [['lights', 1.1]] },
  atlanta: { k: 0.46, most: 0.07, light: { x: 60, a: 0.5, h: 30 }, air: [['haze', 0.8]] },
  miami: { k: 0.85, light: { x: 92, y: 46, w: 75, h: 32, a: 0.5, col: '#F0609C' }, more: [{ x: 2, y: 30, w: 75, h: 34, col: '#18B8BE', a: 0.42 }], air: [['lit', 0.4]] },
  'new-orleans': { k: 0.63, light: { x: 2, y: 32, w: 85, h: 32, a: 0.62, col: '#F2B45A' }, air: [['fog', 0.32]] },
  houston: { k: 0.49, most: 0.07, light: { a: 0.5, h: 32 }, air: [['haze', 0.7]] },
  denver: { k: 0.99, light: { x: 100, y: 4, w: 95, h: 34, a: 0.5, col: '#FFE9B8' }, more: [FAR_LIGHT(56, '#E8D8B8', 0.22)], air: [['streaks', 0.5]] },
  phoenix: { k: 0.74, most: 0.07, light: { x: 70, y: 50, a: 0.62, h: 26 }, air: [['streaks', 0.45]] },
  'san-francisco': { k: 0.57, most: 0.079, light: { x: 40, a: 0.24 }, air: [['fog', 0.55]] },
  seattle: { k: 1.14, most: 0.079, light: { x: 60, y: 8, w: 100, h: 28, a: 0.22 }, air: [['rain', 1]] },
  'mexico-city': { k: 0.71, most: 0.07, light: { x: 35, a: 0.4 }, air: [['petals', 1]] },
  'sao-paulo': { k: 1.14, most: 0.079, light: { a: 0.24 }, air: [['rain', 0.9], ['lights', 0.35]] },
  london: { k: 0.85, most: 0.079, light: { x: 100, y: 30, w: 80, h: 30, a: 0.56, col: '#E9B95E' }, air: [['fog', 0.36]] },
  lagos: { k: 0.55, most: 0.07, light: { x: 35, a: 0.5, h: 30 }, air: [['haze', 0.7]] },
  kinshasa: { k: 0.60, light: { x: 62, y: 57, a: 0.55, h: 28, col: '#D98F45' }, air: [['haze', 0.55]] },
  cairo: { k: 0.63, most: 0.07, light: { x: 32, a: 0.55, h: 26 }, air: [['haze', 0.4]] },
  johannesburg: { k: 0.61, light: { x: 60, a: 0.58, h: 30 }, air: [['clouds', 0.9]] },
  mumbai: { k: 1.14, light: { x: 28, a: 0.32 }, air: [['rain', 1.1]] },
  tokyo: { k: 0.75, light: { x: 96, y: 50, w: 80, h: 30, a: 0.56, col: '#F0528E' }, more: [{ x: 0, y: 40, w: 70, h: 26, col: '#5A5BE0', a: 0.4 }], air: [['lights', 0.55]] },
  sydney: { k: 0.79, light: { x: 100, y: 4, w: 100, h: 36, a: 0.5, col: '#FFF0C4' }, more: [FAR_LIGHT(58, '#9ADCF0', 0.3)], air: [['shafts', 0.8]] },
};
const MOST = 0.09;

// The Weather room, once the weather is known: the sun or the moon in a
// clear sky, or a low even light behind the cloud. In the library, where
// the weather's moving layers stay off, the still ones show instead.
const SUN = { x: 100, y: 4, w: 95, h: 34, a: 0.45, col: '#FFE9B8' };
const MOON = { x: 78, y: 14, w: 60, h: 22, a: 0.3, col: '#D8DEEA' };
const OVERCAST = { x: 40, y: 8, w: 130, h: 34, a: 0.2 };
const WEATHER_AIR = { clear: [], cloudy: [['streaks', 0.8]], rain: [['rain', 1]], storm: [['rain', 1.1]], snow: [['stars', 0.8], ['fog', 0.3]], fog: [['fog', 0.6]] };
function weatherRoom(w, still){
  const night = !w.isDay, clear = w.kind === 'clear';
  // under the profile's moving cloud and fog the sky sits deeper
  return { k: 0.5, most: still || clear ? MOST : 0.055, light: clear ? (night ? MOON : SUN) : OVERCAST,
    air: clear ? (night ? [['stars', 0.7]] : [['streaks', 0.5]]) : still ? WEATHER_AIR[w.kind] : [] };
}

export const PAINTED_ROOMS = Object.keys(ROOMS);

// A soft light's fade, 1 in the middle to 0 at its reach, with no edge
export const fall = t => t >= 1 ? 0 : (Math.exp(-3.6 * t * t) - Math.exp(-3.6)) / (1 - Math.exp(-3.6));

// Colours in between, mixed in OKLab, so the browser's own sRGB steps are
// too short to go grey. `keys` is [[percent, hex], ...].
export function smooth(keys){
  const out = [];
  keys.slice(0, -1).forEach(([p, c], i) => {
    const [q, d] = keys[i + 1];
    for(const t of [0, 0.33, 0.67]) out.push([+(p + (q - p) * t).toFixed(1), mix(c, d, t)]);
  });
  return [...out, keys[keys.length - 1]];
}

/* The picture as data, so a test can read any point of it without a
   browser: {grain, marks, glows, stops}, top layer first. `flat` leaves
   the air out (the small swatches). `w` is how wide the sheet is. */
export function roomPicture(id, theme, { weather = null, still = true, flat = false, w = 390 } = {}){
  const finish = SHELF_FINISHES.find(f => f.id === id);
  const spec = weather ? weatherRoom(weather, still) : ROOMS[id];
  const sky = weather ? WEATHER_SKIES[weather.kind + (weather.isDay ? '-day' : '-night')] : finish.sky;
  const [top, middle, low] = skyStops(sky).map(s => s[0]);
  const { k, most = MOST, rich = 1.18 } = spec;
  const light = { ...HORIZON, ...spec.light }, hz = HORIZON.y;
  const r = seeded(weather ? 'weather-' + weather.kind : id);

  if(theme === 'light'){
    const under = mix(tint(middle, 0.915, 0.033), tint(low, 0.92, 0.033), 0.5);
    return { grain: false, marks: [],
      glows: [{ ...light, col: tint(light.col || low, 0.95, 0.077), a: 0.7 }],
      stops: smooth([[0, tint(top, 0.862, 0.047)], [hz * 0.62, tint(middle, 0.89, 0.058)], [hz, tint(low, 0.925, 0.063)],
        [hz + (100 - hz) * 0.42, under], [100, mix(under, '#F6F1E7', 0.6)]]) };
  }
  const at = (hex, much, share) => deepen(saturate(hex, much), most * share);
  const air = (spec.air || []).flatMap(([name, amount]) =>
    AIR[name](r, w, name === 'lit' ? mix(middle, low, 0.65) : low, amount * Math.min(1, 0.35 + 0.65 * k), finish.shape2));
  return { grain: true, marks: flat ? [] : air,
    glows: [...(spec.more || []).map(g => ({ ...g, col: deepen(g.col, 0.3), a: g.a * k })),
      { ...light, col: deepen(saturate(light.col || low, 1.2), 0.27), a: light.a * k }],
    stops: smooth([[0, at(top, rich, 0.42)], [hz * 0.36, at(mix(top, middle, 0.5), rich * 1.08, 0.5)], [hz * 0.7, at(middle, rich, 0.68)],
      [hz, at(mix(middle, low, 0.5), rich * 1.04, 0.8)], [hz + (100 - hz) * 0.4, at(mix(middle, finish.shape, 0.55), 1.1, 0.34)],
      [100, at(mix(middle, finish.shape2, 0.8), 1.05, 0.13)]]) };
}

// ---- the picture as CSS ----
const n1 = v => +v.toFixed(1);
const FADE = { soft: [[0, 1], [0.35, 0.55], [1, 0]], disc: [[0, 0.7], [0.72, 0.85], [1, 0]] };
// a hair of film grain, so a long fade never shows its steps
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .055 0'/></filter><rect width='160' height='160' filter='url(#n)'/></svg>")}")`;

function marksSvg(marks, w){
  const fades = new Map();
  const fade = (kind, col) => {
    const key = kind + col;
    if(!fades.has(key)) fades.set(key, { id: 'f' + fades.size, kind, col });
    return `url(#${fades.get(key).id})`;
  };
  const body = marks.map(m => {
    const op = `opacity='${+m.op.toFixed(3)}'`;
    if(m.line) return `<path d='${m.path}' stroke='${m.col}' stroke-width='${n1(m.line)}' stroke-linecap='round' ${op}/>`;
    if(m.path) return `<path d='${m.path}' fill='${fade('down', m.col)}' ${op}/>`;
    if(m.leaf){
      const [a, b, tip] = [m.rx, m.rx * 0.8, m.ry].map(n1), half = n1(m.ry / 2), up = n1(m.ry * 0.4);
      return `<path d='M0 ${-tip}C${a} ${-up} ${b} ${half} 0 ${tip}C${-b} ${half} ${-a} ${-up} 0 ${-tip}Z' transform='translate(${n1(m.x)} ${n1(m.y)}) rotate(${n1(m.turn)}) skewX(${n1(m.lean)})' fill='${m.col}' ${op}/>`;
    }
    const turn = m.turn ? ` transform='rotate(${n1(m.turn)} ${n1(m.x)} ${n1(m.y)})'` : '';
    return `<ellipse cx='${n1(m.x)}' cy='${n1(m.y)}' rx='${n1(m.rx)}' ry='${n1(m.ry)}'${turn} fill='${fade(m.soft ? 'soft' : 'disc', m.col)}' ${op}/>`;
  }).join('');
  const defs = [...fades.values()].map(({ id, kind, col }) => {
    const stop = ([o, a]) => `<stop offset='${o}' stop-color='${col}' stop-opacity='${a}'/>`;
    return kind === 'down' ? `<linearGradient id='${id}' x1='0' y1='0' x2='0' y2='1'>${[[0, 1], [1, 0]].map(stop).join('')}</linearGradient>`
      : `<radialGradient id='${id}'>${FADE[kind].map(stop).join('')}</radialGradient>`;
  }).join('');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${SHEET_H}' preserveAspectRatio='xMidYMid slice'><defs>${defs}</defs>${body}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") center/cover no-repeat`;
}

function glowCss({ x, y, w, h, col, a }){
  const steps = Array.from({ length: 11 }, (_, i) => `${rgba(col, a * fall(i / 10))} ${i * 10}%`);
  return `radial-gradient(ellipse ${w}% ${h}% at ${x}% ${y}%,${steps.join(',')})`;
}

export function pictureCss({ grain, marks, glows, stops }, w = 390){
  return [grain && GRAIN, marks.length && marksSvg(marks, w), ...glows.map(glowCss),
    `linear-gradient(177deg,${stops.map(([p, c]) => `${c} ${p}%`).join(',')})`].filter(Boolean).join(',');
}

const done = new Map(); // a room is painted once a visit
export function roomSkies(id, opts = {}){
  const w = opts.w || 390, key = JSON.stringify([id, w, opts.weather && [opts.weather.kind, !!opts.weather.isDay], opts.still !== false, !!opts.flat]);
  if(!done.has(key)) done.set(key, { dark: pictureCss(roomPicture(id, 'dark', opts), w), light: pictureCss(roomPicture(id, 'light', opts), w) });
  return done.get(key);
}

// a landscape window gets a wide sheet, so the marks aren't stretched
export const sheetWidth = () => typeof window !== 'undefined' && window.innerWidth > window.innerHeight ? 1300 : 390;
export function putSky(node, sky){
  node.style.setProperty('--room-dark', sky.dark);
  node.style.setProperty('--room-light', sky.light);
}

// Puts the room's two skies on a holder. Night sky, or a room this build
// doesn't know, is left alone.
export function paintRoomSky(node, id, opts = {}){
  if(!node || !node.style || !node.style.setProperty || !ROOMS[id]) return false;
  putSky(node, roomSkies(id, { w: sheetWidth(), ...opts }));
  node.setAttribute('data-painted', '');
  return true;
}
