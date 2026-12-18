/* ================= weather: the one Open-Meteo lookup (docs/53_WEATHER.md, WX1) =================
   currentWeather() asks Open-Meteo (open-meteo.com, free for a free app,
   CC BY 4.0, credited in the Room colour sheet) what the weather is right
   now where the user is. It is the Weather room's only source: the room
   draws it (src/profile/weather-room.js), as does Live sky over the Night
   sky room (WX2), and finding the room reads it (history/sessions.js's
   checkWeatherFind()).

   What leaves the device is one GET to https://api.open-meteo.com/v1/forecast
   with a latitude and longitude rounded to one decimal place (about 10 km)
   and the two fields asked for -- no cookies, no referrer, nothing else
   about the user. Only with a real location (S.sun.lat/lon, set when the
   user allows location for Sundown): with location off nothing is sent
   and every call answers 'nolocation'.

   One answer is kept on the device (localStorage, never in prefs or the
   backup) for each rounded place, so a caller that can live with an answer
   up to `maxAgeMs` old (an hour for the room, 15 minutes for a find)
   sends nothing at all until then.

   It resolves to {status, kind?, isDay?, at?} and never throws:
     'ok'          kind is one of WEATHER_KINDS; isDay is true by day
     'nolocation'  location is off; nothing sent
     'offline'     the device is offline; nothing sent
     'error'       no answer within 8 seconds, a refusal, or a reply we can't read */
import { S } from '../state.js';

export const OPEN_METEO_GET = 'https://api.open-meteo.com/v1/forecast';
export const WEATHER_KINDS = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'];
export const WEATHER_CREDIT = 'Weather data by Open-Meteo.com';
const CACHE_KEY = 'miziki.weather';
const TIMEOUT_MS = 8000;

// One decimal place: 0.1 degree is about 11 km north to south and less
// east to west, close enough for the weather and no closer.
export function roundPlace(v){ return Math.round(Number(v) * 10) / 10; }

// -> {lat, lon} rounded, or null with no real location.
export function weatherPlace(sun = S.sun){
  if(!sun || sun.lat == null || sun.lon == null) return null;
  const lat = roundPlace(sun.lat), lon = roundPlace(sun.lon);
  if(!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return {lat, lon};
}

export function weatherUrl({lat, lon}){
  const q = new URLSearchParams({latitude: lat.toFixed(1), longitude: lon.toFixed(1), current: 'weather_code,is_day'});
  return OPEN_METEO_GET + '?' + q.toString();
}

// WMO weather codes (Open-Meteo's `weather_code`) -> one of six kinds.
//   0-1 clear; 2-3 cloudy; 45, 48 fog; 51-67, 80-82 drizzle and rain;
//   71-77, 85-86 snow; 95-99 thunderstorm. Anything else is cloudy.
export function weatherKind(code){
  const c = Number(code);
  if(!Number.isInteger(c)) return null;
  if(c <= 1) return 'clear';
  if(c <= 3) return 'cloudy';
  if(c === 45 || c === 48) return 'fog';
  if((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
  if((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if(c >= 95 && c <= 99) return 'storm';
  return 'cloudy';
}

// -> {kind, isDay} from a 200 reply's body, or null when it can't be read.
export function readWeather(body){
  const cur = body && typeof body === 'object' ? body.current : null;
  if(!cur || typeof cur !== 'object') return null;
  const kind = weatherKind(cur.weather_code);
  if(!kind) return null;
  return {kind, isDay: cur.is_day === 1 || cur.is_day === true};
}

function readCache(store){
  try{
    const v = JSON.parse(store.getItem(CACHE_KEY) || 'null');
    if(v && WEATHER_KINDS.includes(v.kind) && Number.isFinite(v.at)) return v;
  }catch(_e){} // private browsing or a bad value -- expected, not logged
  return null;
}

function writeCache(store, v){
  try{ store.setItem(CACHE_KEY, JSON.stringify(v)); }catch(_e){} // quota -- expected, not logged
}

// The last answer for this place, however old, or null -- for drawing
// something straight away while a fresh answer is on its way.
export function lastWeather({sun = S.sun, store = globalThis.localStorage} = {}){
  const place = weatherPlace(sun);
  if(!place || !store) return null;
  const c = readCache(store);
  return c && c.lat === place.lat && c.lon === place.lon ? c : null;
}

function offline(){ return typeof navigator !== 'undefined' && navigator.onLine === false; }

async function ask(url, fetchImpl){
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
  try{
    return await fetchImpl(url, {method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: ctl ? ctl.signal : undefined});
  }finally{ if(timer) clearTimeout(timer); }
}

// One request at a time: a second caller while one is out shares it.
let inFlight = null;

export async function currentWeather({maxAgeMs = 3600 * 1000, sun = S.sun, store = globalThis.localStorage,
  fetchImpl = globalThis.fetch, now = Date.now()} = {}){
  const place = weatherPlace(sun);
  if(!place) return {status: 'nolocation'};
  const cached = store ? lastWeather({sun, store}) : null;
  if(cached && now - cached.at >= 0 && now - cached.at <= maxAgeMs){
    return {status: 'ok', kind: cached.kind, isDay: cached.isDay, at: cached.at};
  }
  if(offline() || typeof fetchImpl !== 'function') return {status: 'offline'};
  if(inFlight) return inFlight;
  inFlight = (async () => {
    try{
      const res = await ask(weatherUrl(place), fetchImpl);
      if(!res || !res.ok) return {status: 'error'};
      const w = readWeather(await res.json());
      if(!w) return {status: 'error'};
      const entry = {lat: place.lat, lon: place.lon, kind: w.kind, isDay: w.isDay, at: now};
      if(store) writeCache(store, entry);
      return {status: 'ok', kind: w.kind, isDay: w.isDay, at: now};
    }catch(_e){
      return {status: 'error'}; // timeout, a refused request or a body we can't parse -- the room keeps its last sky
    }finally{
      inFlight = null;
    }
  })();
  return inFlight;
}
