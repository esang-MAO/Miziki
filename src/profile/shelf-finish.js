// docs/50_PROFILE_SIDES.md, PS1 (decision 5): the five room colours. They
// keep the ids the shelf finishes had (docs/32_SHELF_AND_TURNTABLES.md,
// ST3), so a saved S.shelfFinish and a friend's published shelf_finish
// need no migration: walnut is Sundown, oak Midnight (both free), teak
// Ember, ash Sea glass and black Ink (Deluxe, src/deluxe.js).
//
// Each colour has a shape colour, a darker shape colour, an edge light and
// a wash. 18-storefront.css holds the same four values as --room-shape,
// --room-shape-2, --room-edge and --room-wash, keyed off `[data-finish]`
// (src/profile/shelf-unit.js sets that attribute); they're listed here so
// a test can hold the two in step. Sundown's shapes are mixed from the
// live sky (--sky2, which player/clock.js moves through the day), so it
// has no wash of its own (decision 6).
export const SHELF_FINISHES = [
  {id: 'walnut', label: 'Sundown', note: 'Takes its colour from the sky as the day goes. The default.', deluxe: false,
    shape: 'color-mix(in srgb,var(--sky2) 30%,#1A1222)', shape2: 'color-mix(in srgb,var(--sky2) 22%,#0F0A16)',
    edge: 'rgba(255,200,140,.6)', wash: 'transparent'},
  {id: 'oak', label: 'Midnight', note: 'Deep blue, with a cool light on the edges.', deluxe: false,
    shape: '#0A0F1C', shape2: '#070A14', edge: 'rgba(150,190,230,.55)', wash: 'rgba(20,40,90,.45)'},
  {id: 'teak', label: 'Ember', note: 'A warm red, like the last of a fire.', deluxe: true,
    shape: '#1F0E0C', shape2: '#170A09', edge: 'rgba(255,170,110,.6)', wash: 'rgba(190,70,30,.4)'},
  {id: 'ash', label: 'Sea glass', note: 'Green and calm, with a pale edge.', deluxe: true,
    shape: '#102422', shape2: '#0B1A19', edge: 'rgba(200,250,230,.55)', wash: 'rgba(60,160,140,.38)'},
  {id: 'black', label: 'Ink', note: 'Near black, with a soft white edge.', deluxe: true,
    shape: '#0E0E12', shape2: '#08080B', edge: 'rgba(235,230,220,.45)', wash: 'rgba(0,0,0,.45)'},
];

const BY_ID = Object.fromEntries(SHELF_FINISHES.map(f => [f.id, f]));

export function shelfFinishInfo(id){
  return BY_ID[id] || BY_ID.walnut;
}

// ST3 point 4, kept by PS1: if Deluxe is later turned off, a saved Deluxe
// colour falls back to Sundown on display (the saved value stays) --
// hasDeluxe() is passed in rather than imported, so the pure gating rule
// (what a given saved value + entitlement displays as) stays testable
// without pulling in deluxe.js's own S dependency.
export function displayShelfFinish(savedId, hasDeluxeNow){
  const info = shelfFinishInfo(savedId);
  return (info.deluxe && !hasDeluxeNow) ? 'walnut' : info.id;
}

// PS1: a friend's crate is drawn in the room colour they published
// (profiles.shelf_finish, migration 027), shown as published -- their
// Deluxe is theirs, not this device's. Nothing published, or an id this
// build doesn't know, reads as Sundown.
export function friendRoomColour(published){
  return shelfFinishInfo(published).id;
}
