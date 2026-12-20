import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHELF_FINISHES, shelfFinishInfo, displayShelfFinish, friendRoomColour } from '../../src/profile/shelf-finish.js';

// PS1 (docs/50_PROFILE_SIDES.md, decision 5): the ids stay, the names are
// the room colours.
// PS10 added Night sky. FR1 (docs/51_FREE.md): no colour is bought.
// WX1 (docs/53_WEATHER.md) added Weather.
// CR1 (docs/60_CITY_ROOMS.md): the twenty-four city rooms follow the seven.
test('SHELF_FINISHES: seven colours, then the city rooms, none of them flagged for a paid tier', () => {
  assert.deepEqual(SHELF_FINISHES.slice(0, 7).map(f => f.label), ['Sundown', 'Midnight', 'Ember', 'Sea glass', 'Ink', 'Night sky', 'Weather']);
  assert.equal(SHELF_FINISHES.length, 31);
  SHELF_FINISHES.forEach(f => assert.equal('deluxe' in f, false, f.id));
});

test('every room colour has a shape, a darker shape, an edge light and a sky', () => {
  SHELF_FINISHES.forEach(f => {
    ['shape', 'shape2', 'edge', 'sky'].forEach(k => assert.equal(typeof f[k], 'string', f.id + '.' + k));
  });
});

test('shelfFinishInfo falls back to Sundown (walnut) for an unknown id', () => {
  assert.equal(shelfFinishInfo('mahogany').id, 'walnut');
});

test('displayShelfFinish: Sundown and Midnight always display as saved', () => {
  assert.equal(displayShelfFinish('oak', {}), 'oak');
  assert.equal(displayShelfFinish('walnut', undefined), 'walnut');
});

test('displayShelfFinish: a found colour displays as saved', () => {
  assert.equal(displayShelfFinish('teak', { teak: { foundAt: 1, how: 'sunset' } }), 'teak');
  assert.equal(displayShelfFinish('sky', { sky: { foundAt: 1, how: 'kept' } }), 'sky');
  assert.equal(displayShelfFinish('weather', { weather: { foundAt: 1, how: 'rain' } }), 'weather');
  assert.equal(displayShelfFinish('weather', {}), 'walnut');
});

// FR1: a saved colour this account hasn't found falls back to Sundown on
// display; displayShelfFinish() only reads the saved value, never rewrites it.
test('displayShelfFinish: a colour not found falls back to Sundown', () => {
  assert.equal(displayShelfFinish('teak', {}), 'walnut');
  assert.equal(displayShelfFinish('ash', { teak: { foundAt: 1, how: 'sunset' } }), 'walnut');
  assert.equal(displayShelfFinish('black', null), 'walnut');
});

test('friendRoomColour: a friend\'s published colour is drawn as published', () => {
  assert.equal(friendRoomColour('teak'), 'teak');
  assert.equal(friendRoomColour('oak'), 'oak');
});

test('friendRoomColour: nothing published, or an unknown id, reads as Sundown', () => {
  assert.equal(friendRoomColour(null), 'walnut');
  assert.equal(friendRoomColour(undefined), 'walnut');
  assert.equal(friendRoomColour('mahogany'), 'walnut');
});
