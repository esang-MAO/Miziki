import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VARIANT_DEFS, CHART_VERSION, selectVariantForAlbum } from '../../src/record-art/tiers.js';
import { WADA } from '../../src/ui/palette-ref.js';

// CO2 (docs/37_COLOUR.md, recommendation 2): re-ink each pressing's white
// partner to a Wada pale. Keys, bands, patterns, rims and solids are
// untouched; only the pale ink, `colors`, name and note change.

const RE_INKED = {
  'prussian-bone': { pale: '#F5F5B8', wada: 'Sulphur Yellow' },
  'oxblood-split': { pale: '#EBD999', wada: 'Ivory Buff' },
  'tyrian-split': { pale: '#FFCFC4', wada: 'Seashell Pink' },
  'grape-chalk': { pale: '#BFFFE6', wada: 'Nile Blue' },
  'pine-split': { pale: '#EBD999', wada: 'Ivory Buff' },
  'rose-split': { pale: '#B5D1CC', wada: 'Neutral Gray' },
  'madder-pinwheel': { pale: '#EBD999', wada: 'Ivory Buff' },
  'teal-pinwheel': { pale: '#FFF59E', wada: 'Pale Lemon Yellow' },
  'grape-pinwheel': { pale: '#BFFFE6', wada: 'Nile Blue' },
  'sienna-pinwheel': { pale: '#FFF59E', wada: 'Pale Lemon Yellow' },
};
const RE_INKED_MIDDLE = {
  'vermilion-chalk-pine': { pale: '#BFFFE6', wada: 'Nile Blue' },
  'cobalt-bone-madder': { pale: '#F5F5B8', wada: 'Sulphur Yellow' },
};
const ALL_KEYS = { ...RE_INKED, ...RE_INKED_MIDDLE };

const OLD_KEYS = [
  'prussian-bone', 'oxblood-split', 'tyrian-split', 'grape-chalk', 'pine-split',
  'rose-split', 'madder-pinwheel', 'teal-pinwheel', 'grape-pinwheel', 'sienna-pinwheel',
  'vermilion-chalk-pine', 'cobalt-bone-madder', 'jet-bone', 'mauve-measles', 'soot',
];

test('CO2: every old pressing key still exists', () => {
  for (const key of OLD_KEYS) {
    assert.ok(VARIANT_DEFS[key], `missing key: ${key}`);
  }
});

test('CO2: CHART_VERSION is unchanged by the re-ink', () => {
  // CO2 itself touches only colour/name/note — it never bumps the chart
  // version. CO3 (docs/37_COLOUR.md) separately bumped it 4 -> 5 for the
  // tier-2 odds change, so this pins the value CO3 left it at rather than
  // CO2's own, to still catch an unrelated accidental bump. PX3
  // (docs/48_PRESSINGS_REDESIGN.md) bumped it 5 -> 6 for four new marbles,
  // PS1 (docs/59_PRESSINGS_250.md) 6 -> 7 for 84 new effects and new odds,
  // and PC1 (docs/76_PRESSINGS_388.md) 7 -> 8 for 80 new solids and 58 more
  // effects, and DP1 (docs/84_DYED_AND_POURED.md) 8 -> 9 for 50 more.
  assert.equal(CHART_VERSION, 9);
});

test('CO2: every re-inked pale equals its WADA hex in palette-ref.js', () => {
  const byName = new Map(WADA.map((c) => [c.name, c.hex]));
  for (const [key, { pale, wada }] of Object.entries(ALL_KEYS)) {
    assert.equal(byName.get(wada)?.toLowerCase(), pale.toLowerCase(), `${key}: ${wada} mismatch`);
  }
});

test('CO2: two-ink pressings carry the new pale in inks[1] and colors[1]', () => {
  for (const [key, { pale }] of Object.entries(RE_INKED)) {
    const def = VARIANT_DEFS[key];
    assert.equal(def.inks[1].toUpperCase(), pale.toUpperCase(), `${key} inks[1]`);
    if (def.pattern !== 'pinwheel') {
      assert.equal(def.colors[1].toUpperCase(), pale.toUpperCase(), `${key} colors[1]`);
    }
  }
});

test('CO2: tri-split pressings carry the new pale as the middle ink', () => {
  for (const [key, { pale }] of Object.entries(RE_INKED_MIDDLE)) {
    const def = VARIANT_DEFS[key];
    assert.equal(def.inks[1].toUpperCase(), pale.toUpperCase(), `${key} inks[1]`);
    assert.equal(def.colors[1].toUpperCase(), pale.toUpperCase(), `${key} colors[1]`);
  }
});

test("CO2: Jet & Bone, Mauve Measles and Soot are untouched (kept as they are)", () => {
  assert.equal(VARIANT_DEFS['jet-bone'].inks[1], '#DED7C7');
  assert.equal(VARIANT_DEFS['mauve-measles'].base, '#DCCDB0');
  assert.equal(VARIANT_DEFS.soot.base, '#E6E2DA');
});

test('CO2: solids are not touched', () => {
  assert.equal(VARIANT_DEFS.chalk.colors[1], '#E6E2DA');
  assert.equal(VARIANT_DEFS.isabelline.colors[1], '#DCCDB0');
  assert.equal(VARIANT_DEFS.bone.colors[1], '#DED7C7');
});

test('CO2: a snapshot of the variant drawn for 20 fixed album ids is unchanged', () => {
  // Draw stability only — re-inking a pressing's colours must never move
  // which key an album draws (CHART_VERSION stays 4, the hash input is
  // unchanged). The 20 ids below are illustrative, fixed synthetic names.
  const snapshot = [];
  for (let i = 0; i < 20; i++) {
    const { variant } = selectVariantForAlbum('Fixed Artist', `album ${i}`, 3);
    snapshot.push(variant);
  }
  assert.deepEqual(snapshot, [
    // PC1 (CHART_VERSION 8) and DP1 (9) added pressings and re-pinned
    // this; CO2 itself still moves nothing
    'teal-saffron', 'tigers-eye', 'sage-plum-split', 'melon-rings', 'cobalt-pinwheel',
    'chestnut-and-turquoise-speckle', 'juniper-cloud', 'aubergine', 'ember', 'vermilion-ring',
    'blush', 'serpentine', 'dusk-haze', 'jet', 'apple',
    'madder', 'teal-saffron', 'pine-saffron-plum', 'slate', 'madder-spiral',
  ], 'tier-3 draw for fixed album ids moved — CO2 must not change which key is drawn');
});
