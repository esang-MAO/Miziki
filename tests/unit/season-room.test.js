// RP2 (docs/80_ROOMS_REPAINTED.md): the room behind each season on
// Listening. seasonPicture() gives it as data, read the same way
// room-paint.test.js reads the rooms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seasonOnShow, seasonPicture } from '../../src/profile/season-room.js';
import { pictureCss } from '../../src/profile/room-paint.js';
import { PHASE_COLOR, PHASE_COLOR_LIGHT } from '../../src/profile/rhythm-card.js';
import { colourAt, worstContrast } from './sky-reader.js';

const css = readFileSync(new URL('../../src/styles/38-season-room.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const NAMES = ['winter', 'spring', 'summer', 'autumn'];
const WHITE = '#EFE9DF', BLACK = '#26202C';

test('RP2: a calendar season stands in its own room, and Last 90 days in the season it is now', () => {
  const at = (month, day) => new Date(2026, month, day).getTime();
  assert.equal(seasonOnShow(0, true, at(11, 30)), 'winter'); // though its 90 days run back to October
  assert.equal(seasonOnShow(0, true, at(3, 2)), 'spring');
  assert.deepEqual([-1, -2, -3, -4].map(o => seasonOnShow(o, true, at(11, 30))), ['autumn', 'summer', 'spring', 'winter']);
});

test('RP2: "Sky follows the seasons" off is no room at all; a profile from before the switch has one', () => {
  assert.equal(seasonOnShow(0, false), null);
  assert.equal(seasonOnShow(-2, false), null);
  assert.ok(NAMES.includes(seasonOnShow(0, undefined)));
});

test('RP2: white text clears 4.5:1 over every season in dark and black text 7:1 in light, on a phone and a desktop', () => {
  for(const name of NAMES) for(const w of [390, 1300]) for(const [theme, ink, need] of [['dark', WHITE, 4.5], ['light', BLACK, 7]]){
    const r = worstContrast(seasonPicture(name, theme, w), w, ink);
    assert.ok(r >= need, `${name} ${theme} at ${w}: ${r.toFixed(2)}`);
  }
});

test('RP2: all seven time-of-day colours clear 3:1 on the record behind the groove, wherever the page is scrolled', () => {
  const ground = /rgba\(var\(--season-deep\),([\d.]+)\) 0%,rgba\(var\(--season-deep\),([\d.]+)\) 78%/.exec(css);
  const deepOf = name => new RegExp(`\\[data-season="${name}"\\]\\{--season-deep:([\\d,]+)\\}`).exec(css)[1];
  const thin = Math.min(Number(ground[1]), Number(ground[2]));
  for(const name of NAMES) for(const [theme, colours, deep] of [['dark', PHASE_COLOR, deepOf(name)], ['light', PHASE_COLOR_LIGHT, '255,255,255']]){
    const under = { rgb: deep.split(',').map(Number), a: thin };
    for(const [phase, colour] of Object.entries(colours)){
      const r = worstContrast(seasonPicture(name, theme), 390, colour, under);
      assert.ok(r >= 3, `${name} ${theme} ${phase}: ${r.toFixed(2)}`);
    }
  }
});

test('RP2: each season is its own still picture, the same every time', () => {
  const all = NAMES.flatMap(name => ['dark', 'light'].map(theme => pictureCss(seasonPicture(name, theme))));
  assert.equal(new Set(all).size, 8);
  all.forEach(p => { assert.doesNotMatch(p, /NaN|undefined|Infinity/); assert.ok(p.length < 40000, String(p.length)); });
  assert.equal(pictureCss(seasonPicture('autumn', 'dark')), pictureCss(seasonPicture('autumn', 'dark')));
  assert.ok(colourAt(seasonPicture('winter', 'dark'), 390)(200, 400).every(Number.isFinite));
});

test('RP2: one fixed layer over the page sky and under everything else, and the CSS picks by theme', () => {
  assert.match(css, /\.season-room\{position:fixed;inset:0;z-index:-1;pointer-events:none;\s*background:[^}]*var\(--room-dim,transparent\)[^}]*var\(--room-dark\)\}/);
  assert.match(css, /\.season-room\[hidden\]\{display:none\}/);
  assert.match(css, /:root\[data-theme="light"\] \.season-room\{background:var\(--room-light\)\}/);
  assert.match(css, /:root:not\(\[data-theme\]\) \.season-room\{background:var\(--room-light\)\}/);
  assert.match(readFileSync(new URL('../../miziki.html', import.meta.url), 'utf8'), /38-season-room\.css/);
  const routes = readFileSync(new URL('../../src/shell/routes.js', import.meta.url), 'utf8');
  assert.match(routes, /setSeasonRoomOnScreen\(name === 'profile'\)/);
});
