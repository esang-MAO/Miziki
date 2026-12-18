import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHELF_FINISHES, shelfFinishInfo, displayShelfFinish, friendRoomColour } from '../../src/profile/shelf-finish.js';

// PS1 (docs/50_PROFILE_SIDES.md, decision 5): the ids stay, the names are
// the room colours.
// PS10 added Night sky, Deluxe like the other three.
test('SHELF_FINISHES: Sundown and Midnight are free, Ember, Sea glass, Ink and Night sky are Deluxe', () => {
  const free = SHELF_FINISHES.filter(f => !f.deluxe).map(f => f.id);
  const deluxe = SHELF_FINISHES.filter(f => f.deluxe).map(f => f.id);
  assert.deepEqual(free, ['walnut', 'oak']);
  assert.deepEqual(deluxe, ['teak', 'ash', 'black', 'sky']);
  assert.deepEqual(SHELF_FINISHES.map(f => f.label), ['Sundown', 'Midnight', 'Ember', 'Sea glass', 'Ink', 'Night sky']);
});

test('every room colour has a shape, a darker shape, an edge light and a sky', () => {
  SHELF_FINISHES.forEach(f => {
    ['shape', 'shape2', 'edge', 'sky'].forEach(k => assert.equal(typeof f[k], 'string', f.id + '.' + k));
  });
});

test('shelfFinishInfo falls back to Sundown (walnut) for an unknown id', () => {
  assert.equal(shelfFinishInfo('mahogany').id, 'walnut');
});

test('displayShelfFinish: a free finish always displays as saved', () => {
  assert.equal(displayShelfFinish('oak', false), 'oak');
  assert.equal(displayShelfFinish('oak', true), 'oak');
});

test('displayShelfFinish: a Deluxe finish with Deluxe on displays as saved', () => {
  assert.equal(displayShelfFinish('teak', true), 'teak');
});

// ST3 point 4, kept by PS1: "if Deluxe is later turned off, a saved Deluxe
// finish falls back to Walnut on display (the saved value stays)" -- to
// Sundown, the same walnut id. displayShelfFinish() only reads the saved
// value, it never rewrites it.
test('displayShelfFinish: a Deluxe colour without Deluxe falls back to Sundown', () => {
  assert.equal(displayShelfFinish('teak', false), 'walnut');
  assert.equal(displayShelfFinish('ash', false), 'walnut');
  assert.equal(displayShelfFinish('black', false), 'walnut');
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
