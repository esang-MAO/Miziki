// PS10 (docs/50_PROFILE_SIDES.md): the Night sky room. sky-math.js is
// checked against positions from astronomy-engine (a full ephemeris, used
// only to make these numbers, not shipped) for Columbia, MD; night-sky.js's
// skySvg() against what a viewer there would see at the same moment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altAz, siderealDeg, sunRaDec, planetRaDec, moonAltAz, PLANETS } from '../../src/profile/sky-math.js';
import { skySvg, skyLocation, skyBackground } from '../../src/profile/night-sky.js';
import { STARS, LINES, NAMES, CONSTELLATIONS } from '../../src/profile/sky-data.js';

const LAT = 39.2, LON = -76.86;
const close = (got, want, what, tol = 1) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got.toFixed(2)} vs ${want}`);

test('sky-math: the Moon and Saturn at 9 PM Dec 17 2026 (EST) are within a degree of the ephemeris', () => {
  const d = new Date('2026-12-18T02:00:00Z');
  const m = moonAltAz(d, LAT, LON);
  close(m.alt, 42.9, 'Moon alt'); close(m.az, 233.1, 'Moon az');
  assert.ok(m.lit > 0.5 && m.lit < 0.7, 'a waxing gibbous, about 59% lit');
  const lst = siderealDeg(d, LON);
  const s = planetRaDec('Saturn', d);
  const p = altAz(s.ra, s.dec, LAT, lst);
  close(p.alt, 42.1, 'Saturn alt'); close(p.az, 224.8, 'Saturn az');
});

test('sky-math: Jupiter and Mars rising late that night are within a degree', () => {
  const d = new Date('2026-12-18T04:30:00Z');
  const lst = siderealDeg(d, LON);
  const j = planetRaDec('Jupiter', d), mr = planetRaDec('Mars', d);
  const pj = altAz(j.ra, j.dec, LAT, lst), pm = altAz(mr.ra, mr.dec, LAT, lst);
  close(pj.alt, 22.3, 'Jupiter alt'); close(pj.az, 90.7, 'Jupiter az');
  close(pm.alt, 12.9, 'Mars alt'); close(pm.az, 85.6, 'Mars az');
});

test('sky-math: the Sun is down at night and up at noon', () => {
  const at = iso => { const d = new Date(iso); const s = sunRaDec(d); return altAz(s.ra, s.dec, LAT, siderealDeg(d, LON)).alt; };
  assert.ok(at('2026-12-18T02:00:00Z') < -18, 'astronomical night at 9 PM');
  const noon = at('2026-12-17T17:00:00Z');
  assert.ok(noon > 25 && noon < 30, 'about 27 degrees at midwinter noon: ' + noon);
  assert.deepEqual(PLANETS, ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']);
});

test('sky-data: the catalogue is the bright stars, the figures and their names', () => {
  assert.equal(STARS.length % 4, 0);
  const n = STARS.length / 4;
  assert.ok(n > 1500 && n < 1800, n + ' stars');
  for(let i = 2; i < STARS.length; i += 4) assert.ok(STARS[i] <= 50, 'mag 5.0 or brighter');
  assert.ok(LINES.length > 100);
  assert.ok(NAMES.some(([, , name]) => name === 'Sirius'));
  assert.ok(CONSTELLATIONS.some(([, , name]) => name === 'Orion'));
});

test('skySvg: that evening faces south-west toward the Moon and shows the Moon and Saturn', () => {
  const r = skySvg({lat: LAT, lon: LON, date: new Date('2026-12-18T02:00:00Z')});
  assert.match(r.svg, /^<svg[^>]*viewBox="0 0 390 844"/);
  assert.ok(r.facing > 190 && r.facing < 225, 'turned from south toward the Moon: ' + r.facing);
  assert.ok(r.sunAlt < -18);
  assert.equal(r.moon.shown, true);
  assert.equal(r.planets.find(p => p.name === 'Saturn').shown, true);
  assert.equal(r.planets.find(p => p.name === 'Jupiter').shown, false, 'Jupiter is below the horizon at 9 PM');
  assert.ok(r.svg.length < 80000, 'small enough to repaint: ' + r.svg.length);
});

test('skySvg: from the southern hemisphere the view faces north', () => {
  const r = skySvg({lat: -33.9, lon: 151.2, date: new Date('2026-12-17T12:00:00Z')});
  assert.ok(r.facing < 60 || r.facing > 300, 'north-ish: ' + r.facing);
});

test('skySvg: in daylight the sky is blue and the Sun is drawn', () => {
  const night = skySvg({lat: LAT, lon: LON, date: new Date('2026-12-18T02:00:00Z')});
  const day = skySvg({lat: LAT, lon: LON, date: new Date('2026-12-17T17:00:00Z')});
  assert.ok(day.sunAlt > 20);
  assert.notEqual(day.svg, night.svg);
  assert.ok(day.svg.length < night.svg.length, 'fewer stars show by day');
});

test('skyLocation: the shared Sundown location wins; without it, the time zone gives a rough spot', () => {
  const d = new Date('2026-12-17T12:00:00Z');
  assert.deepEqual(skyLocation(d, {lat: 39.2, lon: -76.86}, 'America/New_York'), {lat: 39.2, lon: -76.86, guessed: false});
  const north = skyLocation(d, {lat: null, lon: null}, 'America/New_York');
  assert.equal(north.guessed, true); assert.equal(north.lat, 40);
  assert.equal(skyLocation(d, null, 'Australia/Sydney').lat, -30);
  assert.ok(Math.abs(north.lon) <= 180);
});

test('skyBackground: the SVG is a data URL over a night fallback colour', () => {
  const bg = skyBackground('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  assert.match(bg, /^url\("data:image\/svg\+xml,[^"]+"\) center bottom\/cover no-repeat,#03050F$/);
  assert.ok(!/[<>#"]/.test(bg.slice(5, bg.indexOf('")'))), 'the SVG is fully escaped');
});
