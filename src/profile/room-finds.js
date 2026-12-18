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
//
// Sundown (walnut) and Midnight (oak) are everyone's from the start.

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
// finished.
export function roomFindsFor({startedAt, endedAt, sun, focusWhole}){
  const out = [];
  if(sun && sun.ok){
    if(near(endedAt, sun.set)) out.push({id: 'teak', how: 'sunset'});
    if(near(endedAt, sun.rise)) out.push({id: 'ash', how: 'sunrise'});
    if(crossedSolarMidnight(startedAt, endedAt, sun.noon)) out.push({id: 'sky', how: 'midnight'});
  }
  if(focusWhole) out.push({id: 'black', how: 'focus'});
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

// Every room colour this account has: the two everyone starts with, plus
// every found one.
export function roomsHad(found){
  return new Set([...ROOMS_FROM_THE_START, ...Object.keys(found || {})]);
}

const HOW_WORDS = {sunset: 'at sundown', sunrise: 'at sunrise', midnight: 'past solar midnight', focus: 'in Focus', rain: 'in the rain', snow: 'in the snow'};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// The picker's line under the current colour ("Found Dec 18, at sundown").
// None for the colours everyone starts with or one kept from before
// (`how: 'kept'`).
export function foundLine(entry, now = Date.now()){
  if(!entry || !HOW_WORDS[entry.how] || !entry.foundAt) return '';
  const d = new Date(entry.foundAt);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  const date = `${MONTHS[d.getMonth()]} ${d.getDate()}${sameYear ? '' : ', ' + d.getFullYear()}`;
  return `Found ${date}, ${HOW_WORDS[entry.how]}.`;
}
