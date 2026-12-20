// docs/50_PROFILE_SIDES.md, PS1 (decision 5): the five room colours. They
// keep the ids the shelf finishes had (docs/32_SHELF_AND_TURNTABLES.md,
// ST3), so a saved S.shelfFinish and a friend's published shelf_finish
// need no migration: walnut is Sundown, oak Midnight (everyone's from the
// start), teak Ember, ash Sea glass and black Ink (found by listening since
// docs/51_FREE.md, FR1: src/profile/room-finds.js).
//
// Each colour has a shape colour, a darker shape colour, an edge light and
// a sky. 18-storefront.css holds the same four values as --room-shape,
// --room-shape-2, --room-edge and --room-sky, keyed off `[data-finish]`
// (src/profile/shelf-unit.js sets that attribute); they're listed here so
// a test can hold the two in step. PS6: as in the Dec 17 sketch ("F and
// D together"), the colour is the sky behind the room, and the room's
// pieces are dark shapes against it with one lit edge. Sundown's sky is
// the sketch's dusk, purple to amber.
//
// PS10: a sixth, Night sky ('sky', found by listening like the other
// three added colours), needed migration 031 to widen profiles.shelf_finish. Its sky
// here is only the stand-in for the swatch and the moment before the real
// sky is drawn: src/profile/night-sky.js paints the actual stars, Moon and
// planets over the user's location into --room-sky on the profile.

// WX1 (docs/53_WEATHER.md): a seventh, Weather ('weather', found when a
// whole record finishes in rain or snow), needs migration 032 to widen
// profiles.shelf_finish before the social side comes back. Its sky here is
// the stand-in for the swatch and for when there's no weather to show
// (location off, or no answer yet): src/profile/weather-room.js draws the
// weather where the user is over it.

// CR1 (docs/60_CITY_ROOMS.md): then the twenty-four city rooms, found by
// finishing a whole record nearest that city (src/profile/city-rooms.js
// holds them, with where each city is). They need migration 034 to widen
// profiles.shelf_finish before the social side comes back.

import { roomsHad } from './room-finds.js';
import { CITY_ROOMS } from './city-rooms.js';

export const SHELF_FINISHES = [
  {id: 'walnut', label: 'Sundown', note: 'A dusk sky, purple to amber. The default.',
    shape: '#2A1E32', shape2: '#1E1626', edge: 'rgba(255,200,140,.6)',
    sky: 'linear-gradient(175deg,#3B3150 0%,#B4604E 58%,#E9A24A 100%)'},
  {id: 'oak', label: 'Midnight', note: 'Deep blue, with a cool light on the edges.',
    shape: '#0A0F1C', shape2: '#070A14', edge: 'rgba(150,190,230,.55)',
    sky: 'linear-gradient(175deg,#0E1830 0%,#1D2F38 60%,#3A5468 100%)'},
  {id: 'teak', label: 'Ember', note: 'A warm red, like the last of a fire.',
    shape: '#1F0E0C', shape2: '#170A09', edge: 'rgba(255,170,110,.6)',
    sky: 'linear-gradient(175deg,#2A1210 0%,#7A2E22 55%,#E07A3A 100%)'},
  {id: 'ash', label: 'Sea glass', note: 'Green and calm, with a pale edge.',
    shape: '#102422', shape2: '#0B1A19', edge: 'rgba(200,250,230,.55)',
    sky: 'linear-gradient(175deg,#16302E 0%,#3F8C7E 60%,#BFE0D2 100%)'},
  {id: 'black', label: 'Ink', note: 'Near black, with a soft white edge.',
    shape: '#0E0E12', shape2: '#08080B', edge: 'rgba(235,230,220,.45)',
    sky: 'linear-gradient(175deg,#141418 0%,#2C2A32 60%,#55505A 100%)'},
  {id: 'sky', label: 'Night sky', note: 'The real sky over you, with the stars, Moon and planets where they are now.',
    shape: '#101A3A', shape2: '#0A1128', edge: 'rgba(255,222,130,.55)',
    sky: 'linear-gradient(175deg,#03050F 0%,#0A1330 55%,#22304E 100%)'},
  {id: 'weather', label: 'Weather', note: 'The weather where you are, right now: sun, cloud, rain, storm, snow or fog.',
    shape: '#1C2630', shape2: '#121A22', edge: 'rgba(230,238,245,.5)',
    sky: 'linear-gradient(175deg,#3E78B8 0%,#7FB0DC 60%,#D6E6F0 100%)'},
  ...CITY_ROOMS.map(({id, label, note, shape, shape2, edge, sky}) => ({id, label, note, shape, shape2, edge, sky})),
];

const BY_ID = Object.fromEntries(SHELF_FINISHES.map(f => [f.id, f]));

export function shelfFinishInfo(id){
  return BY_ID[id] || BY_ID.walnut;
}

// FR1 (docs/51_FREE.md): a saved colour this account hasn't found falls
// back to Sundown on display (the saved value stays). `found` is
// S.roomsFound, passed in so the rule stays pure.
export function displayShelfFinish(savedId, found){
  const info = shelfFinishInfo(savedId);
  return roomsHad(found).has(info.id) ? info.id : 'walnut';
}

// PS1: a friend's crate is drawn in the room colour they published
// (profiles.shelf_finish, migration 027), shown as published -- what
// they've found is theirs, not this device's. Nothing published, or an id this
// build doesn't know, reads as Sundown.
export function friendRoomColour(published){
  return shelfFinishInfo(published).id;
}
