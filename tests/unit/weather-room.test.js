// WX1 (docs/53_WEATHER.md): drawing the Weather room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function fakeEl(tag){
  return {
    tag, className: '', children: [], attrs: {}, isConnected: true, parent: null,
    appendChild(c){ c.parent = this; this.children.push(c); return c; },
    setAttribute(k, v){ this.attrs[k] = String(v); }, getAttribute(k){ return k in this.attrs ? this.attrs[k] : null; }, removeAttribute(k){ delete this.attrs[k]; },
    querySelector(sel){ return sel === ':scope > .wx' ? (this.children.find(c => c.className === 'wx') || null) : null; },
    remove(){ if(this.parent) this.parent.children = this.parent.children.filter(c => c !== this); },
  };
}
globalThis.document = { createElement: fakeEl };
const { weatherLayers, paintWeather, startWeatherRoom } = await import('../../src/profile/weather-room.js');
const { roomSkies } = await import('../../src/profile/room-paint.js');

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

test('RP1: the weather paints its own sky on the Weather room, and never over Live sky\'s Night sky', () => {
  const painted = finish => {
    const set = {}, h = fakeEl('div');
    h.style = { setProperty(k, v){ set[k] = v; } };
    h.setAttribute('data-finish', finish);
    paintWeather(h, { kind: 'snow', isDay: true });
    return set['--room-dark'];
  };
  assert.equal(painted('weather'), roomSkies('weather', { weather: { kind: 'snow', isDay: true }, still: false }).dark);
  assert.equal(painted('sky'), undefined);
});

test('34-weather.css keeps the weather to side A, thin under white words, and still with reduced motion', () => {
  const css = readFileSync(new URL('../../src/styles/34-weather.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /--room-sky/);
  assert.match(css, /\.wx > \.wx-light\{opacity:\.2\}/);
  assert.match(css, /\.wx > \.wx-fog\{inset:0 -10%;opacity:\.26;/, 'wider than the screen, so its drift shows no edge');
  assert.match(css, /\.profile-sides\[data-live-sky\]\[data-weather="clear"\] > \.wx\{display:none\}/);
  assert.match(css, /\.profile-sides\[data-side="b"\] > \.wx\{display:none\}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\{\s*\.wx > i\{animation:none\}\s*\.wx-flash\{display:none\}/);
  const html = readFileSync(new URL('../../miziki.html', import.meta.url), 'utf8');
  assert.match(html, /<link rel="stylesheet" href="\/src\/styles\/34-weather.css">/);
});
