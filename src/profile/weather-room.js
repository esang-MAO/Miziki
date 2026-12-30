// docs/53_WEATHER.md, WX1: the Weather room draws the weather where you
// are. src/profile/sides.js starts it on the profile holder when the room
// colour is Weather, the way the Night sky room starts night-sky.js, and
// (WX2) on the Night sky room with Live sky on, where 34-weather.css keeps
// the real sky and only the layers show.
// It sets data-weather and data-wx-day on the holder, has room-paint.js
// paint that weather's sky (RP1; not on Night sky), and puts the moving layers that kind of weather
// needs in one .wx element. With location off, or before any answer, it
// leaves the Weather room's plain clear day and draws nothing.
import { el } from '../util/dom.js';
import { paintRoomSky } from './room-paint.js';
import { currentWeather, lastWeather, WEATHER_KINDS } from '../weather/weather.js';

const HOUR = 3600 * 1000;
const CHECK_MS = 15 * 60 * 1000; // a look every 15 minutes; a request at most hourly

// -> the layer classes for one kind of weather, back to front. Pure.
export function weatherLayers(kind, isDay){
  switch(kind){
    case 'clear': return isDay ? ['wx-cloud wx-light'] : [];
    case 'cloudy': return isDay ? ['wx-cloud wx-light', 'wx-cloud-near wx-light'] : ['wx-cloud wx-dark', 'wx-cloud-near wx-dark'];
    case 'rain': return ['wx-cloud wx-dark', 'wx-rain'];
    case 'storm': return ['wx-cloud wx-dark', 'wx-rain', 'wx-flash'];
    case 'snow': return ['wx-snow', 'wx-snow-near'];
    case 'fog': return ['wx-fog'];
    default: return [];
  }
}

const isWeatherRoom = holder => !!holder.getAttribute && holder.getAttribute('data-finish') === 'weather';

// Draws one answer ({kind, isDay}) on the holder, or clears it.
export function paintWeather(holder, w){
  if(!holder) return;
  const old = holder.querySelector ? holder.querySelector(':scope > .wx') : null;
  if(old) old.remove();
  if(!w || !WEATHER_KINDS.includes(w.kind)){
    holder.removeAttribute('data-weather');
    holder.removeAttribute('data-wx-day');
    if(isWeatherRoom(holder)) paintRoomSky(holder, 'weather');
    return;
  }
  holder.setAttribute('data-weather', w.kind);
  holder.setAttribute('data-wx-day', w.isDay ? '1' : '0');
  // the library keeps the moving layers off, so its sky holds still ones
  if(isWeatherRoom(holder)) paintRoomSky(holder, 'weather', { weather: w, still: String(holder.className).includes('lib-room') });
  const layers = weatherLayers(w.kind, w.isDay);
  if(!layers.length) return;
  const wx = el('div', 'wx');
  wx.setAttribute('aria-hidden', 'true');
  layers.forEach(cls => wx.appendChild(el('i', cls)));
  holder.appendChild(wx); // after both sides, still under them (z-index -1), over the sky
}

async function refresh(holder, ask){
  const w = await ask({maxAgeMs: HOUR});
  if(!holder.isConnected) return;
  if(w && w.status === 'ok') paintWeather(holder, w);
  // anything else keeps what's drawn: the last answer, or the stand-in
}

// Paints the last answer straight away (if this place has one), then a
// fresh one, and looks again every 15 minutes while the holder is on the
// page; currentWeather() answers from the device until an hour has gone.
// Returns a stop function (the timer also stops itself once the holder is
// gone, as night-sky.js's does).
export function startWeatherRoom(holder, {ask = currentWeather, last = lastWeather} = {}){
  const prev = last();
  if(prev) paintWeather(holder, prev);
  refresh(holder, ask);
  if(typeof setInterval === 'undefined') return () => {};
  const timer = setInterval(() => {
    if(!holder.isConnected){ clearInterval(timer); return; }
    refresh(holder, ask);
  }, CHECK_MS);
  return () => clearInterval(timer);
}
