// docs/51_FREE.md, FR1: room colours are found by listening, not bought.
// Each colour comes from one moment at the end of a whole record (the same
// in-order, no-skip play-through pressings and turntables count) -- never
// a total, and nothing anywhere shows what's left to find. Pure, so the
// rules can be tested without a clock, a sky or a session.
//
//   Ember (teak)      a whole record that finishes within an hour of sunset
//   Sea glass (ash)   a whole record that finishes within an hour of sunrise
//   Night sky (sky)   a whole record still playing at solar midnight
//   Ink (black)       a whole record played in Focus, every track
//   Weather (weather) a whole record that finishes while it's raining or
//                     snowing where you are (docs/53_WEATHER.md, WX1) --
//                     weatherFindFor() below, since the weather is only
//                     known once src/weather/weather.js has answered
//   City rooms        a whole record that finishes with location on finds
//                     the room of the nearest of the 24 cities
//                     (docs/60_CITY_ROOMS.md, CR1; src/profile/city-rooms.js)
//
// Sundown (walnut) and Midnight (oak) are everyone's from the start.
//
// WX2 (docs/53_WEATHER.md): Live sky is not a colour but a switch on Night
// sky. It turns up once both Weather and Night sky are found and whole
// records have finished with each of them as the room on three different
// days (S.roomDays, liveSkyReady() below). Its find sits in S.roomsFound
// beside the colours, as `livesky` with `how: 'days'`, so it is saved,
// backed up and merged with them; it is never a room colour itself
// (shelf-finish.js knows no such id, so nothing can show it as one).

import { nearestCityRoom } from './city-rooms.js';

export const ROOMS_FROM_THE_START = ['walnut', 'oak'];

const HOUR = 3600 * 1000;
const NEAR_MS = HOUR;

const ms = d => (d instanceof Date ? d.getTime() : (typeof d === 'number' ? d : NaN));

// Solar midnight is the instant 12 hours either side of solar noon; a
// record crossed it if either instance falls after it started and no
// later than when it ended.
function crossedSolarMidnight(startedAt, endedAt, noon){
  const n = ms(noon);
  if(!Number.isFinite(n) || !(endedAt > startedAt)) return false;
  return [n - 12 * HOUR, n + 12 * HOUR].some(m => m > startedAt && m <= endedAt);
}

function near(t, event){
  const e = ms(event);
  return Number.isFinite(e) && Math.abs(t - e) <= NEAR_MS;
}

// -> [{id, how}] for one finished whole record. `sun` is S.sun's shape
// ({ok, rise, set, noon} as Dates); with no sun (no location yet) only
// Ink can be found. `focusWhole` is true when Focus was on as every track
// finished. CR1: with a real location (S.sun.lat/lon, only set once the
// user lets Sundown use it) the nearest city's room is found too.
export function roomFindsFor({startedAt, endedAt, sun, focusWhole}){
  const out = [];
  if(sun && sun.ok){
    if(near(endedAt, sun.set)) out.push({id: 'teak', how: 'sunset'});
    if(near(endedAt, sun.rise)) out.push({id: 'ash', how: 'sunrise'});
    if(crossedSolarMidnight(startedAt, endedAt, sun.noon)) out.push({id: 'sky', how: 'midnight'});
  }
  if(focusWhole) out.push({id: 'black', how: 'focus'});
  const city = sun ? nearestCityRoom(sun.lat, sun.lon) : null;
  if(city) out.push({id: city, how: 'city'});
  return out;
}

// WX1 (docs/53_WEATHER.md): -> [{id, how}] for the weather a whole record
// finished in (src/weather/weather.js's kinds). Rain and a thunderstorm
// find it 'rain', snow finds it 'snow'; anything else finds nothing.
export function weatherFindFor(kind){
  if(kind === 'rain' || kind === 'storm') return [{id: 'weather', how: 'rain'}];
  if(kind === 'snow') return [{id: 'weather', how: 'snow'}];
  return [];
}

// WX2: the two rooms whose days count toward Live sky, the days each
// needs, and Live sky's own id in S.roomsFound.
export const LIVE_SKY_ROOMS = ['weather', 'sky'];
export const LIVE_SKY_DAYS = 3;
export const LIVE_SKY_ID = 'livesky';

// -> true once Live sky should turn up: both rooms found, each with three
// different days, and Live sky not already found. `days` is S.roomDays
// ({weather: [dayKey, ...], sky: [...]}). Pure.
export function liveSkyReady(found, days){
  const f = found || {};
  const d = days || {};
  if(f[LIVE_SKY_ID]) return false;
  return LIVE_SKY_ROOMS.every(id => f[id] && new Set(d[id] || []).size >= LIVE_SKY_DAYS);
}

// -> whether the Night sky room shows the weather: Live sky found and its
// switch on (S.liveSky). Pure.
export function liveSkyOn(found, on){
  return !!(on && (found || {})[LIVE_SKY_ID]);
}

// Every room colour this account has: the two everyone starts with, plus
// every found one.
export function roomsHad(found){
  return new Set([...ROOMS_FROM_THE_START, ...Object.keys(found || {})]);
}

const HOW_WORDS = {sunset: 'at sundown', sunrise: 'at sunrise', midnight: 'past solar midnight', focus: 'in Focus', rain: 'in the rain', snow: 'in the snow', city: 'nearby'};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// The picker's line under the current colour ("Found Dec 18, at sundown").
// None for the colours everyone starts with or one kept from before
// (`how: 'kept'`). CR1: a city room's line names the city when `place`
// (its label) is passed ("Found Dec 20, near Lagos").
export function foundLine(entry, now = Date.now(), place = ''){
  if(!entry || !HOW_WORDS[entry.how] || !entry.foundAt) return '';
  const d = new Date(entry.foundAt);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  const date = `${MONTHS[d.getMonth()]} ${d.getDate()}${sameYear ? '' : ', ' + d.getFullYear()}`;
  const how = entry.how === 'city' && place ? `near ${place}` : HOW_WORDS[entry.how];
  return `Found ${date}, ${how}.`;
}
