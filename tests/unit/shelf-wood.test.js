// PS10 (docs/50_PROFILE_SIDES.md): the shelf wood. Holds
// src/profile/shelf-wood.js's SHELF_WOODS and 18-storefront.css's
// [data-wood] tokens in step, the way room-colours.test.js does for the
// room colours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SHELF_WOODS, SHELF_WOOD_IDS, shelfWoodInfo, friendShelfWood } from '../../src/profile/shelf-wood.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(here, '../../src/styles/18-storefront.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const prop = (body, name) => { const m = new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([^;]+)').exec(body); return m ? m[1].trim() : null; };

test('three woods, oak in the middle and the default', () => {
  assert.deepEqual(SHELF_WOOD_IDS, ['maple', 'oak', 'walnut']);
  assert.deepEqual(SHELF_WOODS.map(w => w.label), ['Maple', 'Oak', 'Walnut']);
  assert.equal(shelfWoodInfo('mahogany').id, 'oak');
  assert.equal(friendShelfWood(null), 'oak');
  assert.equal(friendShelfWood('walnut'), 'walnut');
});

test('each wood\'s CSS tokens match SHELF_WOODS', () => {
  SHELF_WOODS.forEach(w => {
    const sel = w.id === 'oak' ? '.shelf-unit,.store-wall,.shelf-wood-chip'
      : `[data-wood="${w.id}"] .shelf-unit,[data-wood="${w.id}"] .store-wall,.shelf-wood-chip[data-wood="${w.id}"]`;
    const found = rules.filter(([s]) => s === sel);
    assert.equal(found.length, 1, sel);
    const body = found[0][1];
    assert.equal(prop(body, '--shelf-top'), w.top, w.id + ' top');
    assert.equal(prop(body, '--shelf-base'), w.base, w.id + ' base');
    assert.equal(prop(body, '--shelf-lo'), w.lo, w.id + ' lo');
    ['--shelf-hi', '--shelf-back', '--shelf-plinth'].forEach(t => assert.match(prop(body, t) || '', /^#[0-9A-F]{6}$/i, w.id + ' ' + t));
  });
});

test('no room colour sets the wood, and no wood sets the room', () => {
  rules.filter(([s]) => /\[data-finish/.test(s)).forEach(([s, b]) => assert.ok(!/--shelf-/.test(b), s));
  rules.filter(([s]) => /\[data-wood/.test(s)).forEach(([s, b]) => assert.ok(!/--room-/.test(b), s));
});
