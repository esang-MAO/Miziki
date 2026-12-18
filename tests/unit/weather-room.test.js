// WX1 (docs/53_WEATHER.md): drawing the Weather room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function fakeEl(tag){
  return {
    tag, className: '', children: [], attrs: {}, isConnected: true, parent: null,
    appendChild(c){ c.parent = this; this.children.push(c); return c; },
    setAttribute(k, v){ this.attrs[k] = String(v); }, removeAttribute(k){ delete this.attrs[k]; },
    querySelector(sel){ return sel === ':scope > .wx' ? (this.children.find(c => c.className === 'wx') || null) : null; },
    remove(){ if(this.parent) this.parent.children = this.parent.children.filter(c => c !== this); },
  };
}
globalThis.document = { createElement: fakeEl };
const { weatherLayers, paintWeather, startWeatherRoom } = await import('../../src/profile/weather-room.js');

test('each kind of weather has its layers, back to front', () => {
  assert.deepEqual(weatherLayers('clear', false), []);
  assert.deepEqual(weatherLayers('clear', true), ['wx-cloud wx-light']);
  assert.deepEqual(weatherLayers('cloudy', false), ['wx-cloud wx-dark', 'wx-cloud-near wx-dark']);
  assert.deepEqual(weatherLayers('rain', true), ['wx-cloud wx-dark', 'wx-rain']);
  assert.deepEqual(weatherLayers('storm', false), ['wx-cloud wx-dark', 'wx-rain', 'wx-flash']);
  assert.deepEqual(weatherLayers('snow', true), ['wx-snow', 'wx-snow-near']);
  assert.deepEqual(weatherLayers('fog', true), ['wx-fog']);
  assert.deepEqual(weatherLayers('hail', true), []);
});

test('painting sets the kind and day on the holder and one layer element, replaced each time', () => {
  const h = fakeEl('div');
  paintWeather(h, { kind: 'storm', isDay: false });
  assert.equal(h.attrs['data-weather'], 'storm');
  assert.equal(h.attrs['data-wx-day'], '0');
  const wx = h.children.filter(c => c.className === 'wx');
  assert.equal(wx.length, 1);
  assert.equal(wx[0].attrs['aria-hidden'], 'true');
  assert.deepEqual(wx[0].children.map(c => c.className), ['wx-cloud wx-dark', 'wx-rain', 'wx-flash']);
  paintWeather(h, { kind: 'clear', isDay: false });
  assert.equal(h.attrs['data-weather'], 'clear');
  assert.equal(h.children.filter(c => c.className === 'wx').length, 0, 'a clear night has no layers');
  paintWeather(h, null);
  assert.equal('data-weather' in h.attrs, false, 'no answer: back to the stand-in');
  assert.equal('data-wx-day' in h.attrs, false);
});

test('starting draws the last answer at once, then a fresh one, and keeps the last on a failure', async () => {
  const h = fakeEl('div');
  const asked = [];
  const stop1 = startWeatherRoom(h, { last: () => ({ kind: 'snow', isDay: true }), ask: async o => { asked.push(o); return { status: 'ok', kind: 'rain', isDay: true }; } });
  assert.equal(h.attrs['data-weather'], 'snow');
  await new Promise(r => setImmediate(r));
  assert.equal(h.attrs['data-weather'], 'rain');
  assert.deepEqual(asked, [{ maxAgeMs: 3600 * 1000 }], 'at most hourly');
  const h2 = fakeEl('div');
  const stop2 = startWeatherRoom(h2, { last: () => ({ kind: 'fog', isDay: false }), ask: async () => ({ status: 'error' }) });
  await new Promise(r => setImmediate(r));
  assert.equal(h2.attrs['data-weather'], 'fog');
  stop1(); stop2();
});

test('34-weather.css draws all twelve skies (Weather room only), keeps the weather to side A, and holds still with reduced motion', () => {
  const css = readFileSync(new URL('../../src/styles/34-weather.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for(const kind of ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog']){
    for(const d of ['0', '1']) assert.match(css, new RegExp(`\\.profile-sides\\[data-finish="weather"\\]\\[data-weather="${kind}"\\]\\[data-wx-day="${d}"\\]\\{--room-sky:`), kind + d);
  }
  // WX2: the skies are the Weather room's alone, so Live sky keeps the
  // real Night sky under its layers, and a clear sky adds nothing there.
  assert.doesNotMatch(css, /(^|\})\.profile-sides\[data-weather="[a-z]+"\]\[data-wx-day/);
  assert.match(css, /\.profile-sides\[data-live-sky\]\[data-weather="clear"\] > \.wx\{display:none\}/);
  assert.match(css, /\.profile-sides\[data-side="b"\] > \.wx\{display:none\}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\{\s*\.wx > i\{animation:none\}\s*\.wx-flash\{display:none\}/);
  const html = readFileSync(new URL('../../miziki.html', import.meta.url), 'utf8');
  assert.match(html, /<link rel="stylesheet" href="\/src\/styles\/34-weather.css">/);
});
