// WX1 (docs/53_WEATHER.md): the one Open-Meteo lookup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentWeather, lastWeather, weatherKind, readWeather, weatherUrl, weatherPlace, roundPlace,
  OPEN_METEO_GET, WEATHER_KINDS, WEATHER_CREDIT } from '../../src/weather/weather.js';

function store(){
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}
const HOME = { lat: 39.2037, lon: -76.8610 };
const reply = (code, isDay = 1) => ({ ok: true, json: async () => ({ current: { time: '2026-12-18T21:00', weather_code: code, is_day: isDay } }) });

test('the location goes out rounded to one decimal place (about 10 km)', () => {
  assert.equal(roundPlace(39.2037), 39.2);
  assert.equal(roundPlace(-76.861), -76.9);
  assert.deepEqual(weatherPlace(HOME), { lat: 39.2, lon: -76.9 });
  assert.equal(weatherUrl({ lat: 39.2, lon: -76.9 }),
    OPEN_METEO_GET + '?latitude=39.2&longitude=-76.9&current=weather_code%2Cis_day');
  assert.equal(OPEN_METEO_GET, 'https://api.open-meteo.com/v1/forecast');
});

test('no real location (location off): no place, and nothing is sent', async () => {
  assert.equal(weatherPlace({ lat: null, lon: null }), null);
  assert.equal(weatherPlace(null), null);
  assert.equal(weatherPlace({ lat: 200, lon: 0 }), null);
  let calls = 0;
  const r = await currentWeather({ sun: { lat: null, lon: null }, store: store(), fetchImpl: async () => { calls++; } });
  assert.deepEqual(r, { status: 'nolocation' });
  assert.equal(calls, 0);
});

test('WMO weather codes map to the six kinds', () => {
  const cases = { 0: 'clear', 1: 'clear', 2: 'cloudy', 3: 'cloudy', 45: 'fog', 48: 'fog', 51: 'rain', 61: 'rain', 67: 'rain',
    80: 'rain', 82: 'rain', 71: 'snow', 77: 'snow', 85: 'snow', 86: 'snow', 95: 'storm', 99: 'storm', 30: 'cloudy' };
  for(const [code, kind] of Object.entries(cases)) assert.equal(weatherKind(Number(code)), kind, code);
  assert.equal(weatherKind('rain'), null);
  assert.equal(weatherKind(undefined), null);
  assert.deepEqual(WEATHER_KINDS, ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog']);
});

test('a reply is read for its kind and day or night, or refused', () => {
  assert.deepEqual(readWeather({ current: { weather_code: 63, is_day: 0 } }), { kind: 'rain', isDay: false });
  assert.deepEqual(readWeather({ current: { weather_code: 0, is_day: 1 } }), { kind: 'clear', isDay: true });
  assert.equal(readWeather({}), null);
  assert.equal(readWeather(null), null);
  assert.equal(readWeather({ current: { weather_code: 'x' } }), null);
});

test('one GET with no cookies and no referrer; the answer is kept and reused until it is too old', async () => {
  const s = store();
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push([url, opts]); return reply(61, 0); };
  const r = await currentWeather({ sun: HOME, store: s, fetchImpl, now: 1000, maxAgeMs: 3600e3 });
  assert.deepEqual(r, { status: 'ok', kind: 'rain', isDay: false, at: 1000 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].credentials, 'omit');
  assert.equal(calls[0][1].referrerPolicy, 'no-referrer');
  assert.equal(calls[0][1].method, 'GET');
  // within the hour: answered from the device
  const again = await currentWeather({ sun: HOME, store: s, fetchImpl, now: 1000 + 3000e3, maxAgeMs: 3600e3 });
  assert.equal(again.kind, 'rain');
  assert.equal(calls.length, 1);
  // a find wants a fresher answer
  await currentWeather({ sun: HOME, store: s, fetchImpl, now: 1000 + 20 * 60e3, maxAgeMs: 15 * 60e3 });
  assert.equal(calls.length, 2);
  // the kept answer holds only the rounded place
  const kept = JSON.parse(s.getItem('miziki.weather'));
  assert.deepEqual([kept.lat, kept.lon], [39.2, -76.9]);
});

test('lastWeather: only for the same rounded place', async () => {
  const s = store();
  await currentWeather({ sun: HOME, store: s, fetchImpl: async () => reply(71), now: 5 });
  assert.equal(lastWeather({ sun: HOME, store: s }).kind, 'snow');
  assert.equal(lastWeather({ sun: { lat: 40.7, lon: -74 }, store: s }), null);
  assert.equal(lastWeather({ sun: { lat: null, lon: null }, store: s }), null);
});

test('a refusal, an unreadable reply or a failed request is an error, never a throw', async () => {
  for(const fetchImpl of [async () => ({ ok: false }), async () => ({ ok: true, json: async () => ({}) }),
    async () => { throw new Error('network'); }, async () => ({ ok: true, json: async () => { throw new SyntaxError('bad'); } })]){
    const s = store();
    assert.deepEqual(await currentWeather({ sun: HOME, store: s, fetchImpl, now: 1 }), { status: 'error' });
    assert.equal(s.getItem('miziki.weather'), null);
  }
});

test('the credit line Open-Meteo asks for', () => {
  assert.equal(WEATHER_CREDIT, 'Weather data by Open-Meteo.com');
});
