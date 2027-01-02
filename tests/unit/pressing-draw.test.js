import { test } from 'node:test';
import assert from 'node:assert/strict';

// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR A): before this PR,
// frac32() appended the salt to the end of the key, and FNV-1a's last step
// (`(h ^ c) * 16777619`) barely moves when only the final character
// changes -- so the five draws (tier mix, band, colour, rare, zoetrope)
// came out nearly identical, and over half the chart could never turn up.
// This is the test that would have caught that bug: every pressing in
// every pool must be reachable, over a large, fixed (never Math.random())
// sample of synthetic album names.
const {
  selectVariantForAlbum, selectRareVariant, selectZoetropeVariant,
  SOLID_IDS, EFFECT_IDS, RARE_IDS, ZOETROPE_IDS, VARIANT_DEFS, albumKey, bandShares, BAND_WEIGHT, TIER_MIX,
} = await import('../../src/record-art/tiers.js');

const N = 50000;
const NAMES = Array.from({ length: N }, (_, i) => 'album ' + i);

function fakeTrack(name){ return { tags: { album: name } }; }

test('pressing draw: every solid is reachable at tier 2', () => {
  const seen = new Set();
  for(const name of NAMES){
    const { variant } = selectVariantForAlbum('Fixed Artist', name, 2);
    seen.add(variant);
  }
  const missing = SOLID_IDS.filter(id => !seen.has(id));
  assert.deepEqual(missing, [], `never drawn at tier 2: ${missing.join(', ')}`);
});

// CO3 (docs/37_COLOUR.md): tier 2's new 0.15-0.25 mixFrac slice draws from
// the same effect catalogue as tier 3 — every effect must be reachable
// there too, not just at tier 3.
test('pressing draw: every effect is reachable at tier 2', () => {
  const seen = new Set();
  for(const name of NAMES){
    const { variant } = selectVariantForAlbum('Fixed Artist', name, 2);
    seen.add(variant);
  }
  const missing = EFFECT_IDS.filter(id => !seen.has(id));
  assert.deepEqual(missing, [], `never drawn at tier 2: ${missing.join(', ')}`);
});

test('pressing draw: every effect is reachable at tier 3', () => {
  const seen = new Set();
  for(const name of NAMES){
    const { variant } = selectVariantForAlbum('Fixed Artist', name, 3);
    seen.add(variant);
  }
  const missing = EFFECT_IDS.filter(id => !seen.has(id));
  assert.deepEqual(missing, [], `never drawn at tier 3: ${missing.join(', ')}`);
});

test('pressing draw: every rare is reachable', () => {
  const seen = new Set();
  for(const name of NAMES) seen.add(selectRareVariant(fakeTrack(name)));
  const missing = RARE_IDS.filter(id => !seen.has(id));
  assert.deepEqual(missing, [], `never drawn as rare: ${missing.join(', ')}`);
});

test('pressing draw: every zoetrope is reachable', () => {
  const seen = new Set();
  for(const name of NAMES) seen.add(selectZoetropeVariant(fakeTrack(name)));
  const missing = ZOETROPE_IDS.filter(id => !seen.has(id));
  assert.deepEqual(missing, [], `never drawn as zoetrope: ${missing.join(', ')}`);
});

function withinTolerance(actual, expected, tolerancePct){
  assert.ok(Math.abs(actual - expected) <= tolerancePct,
    `expected ~${(expected * 100).toFixed(1)}%, got ${(actual * 100).toFixed(1)}%`);
}

test('pressing draw: tier-2 mix is ~10% Jet / 35% effect / 55% solid (PS1)', () => {
  let jet = 0, effect = 0, solid = 0;
  for(const name of NAMES){
    const { variant } = selectVariantForAlbum('Fixed Artist', name, 2);
    if(variant === 'jet') jet++;
    else if(EFFECT_IDS.includes(variant)) effect++;
    else solid++;
  }
  withinTolerance(jet / N, 0.10, 0.02);
  withinTolerance(effect / N, 0.35, 0.02);
  withinTolerance(solid / N, 0.55, 0.02);
});

test('pressing draw: tier-3 mix is ~3% Jet / 20% solid / 77% effect (PS1)', () => {
  let jet = 0, solid = 0, effect = 0;
  for(const name of NAMES){
    const { variant } = selectVariantForAlbum('Fixed Artist', name, 3);
    if(variant === 'jet') jet++;
    else if(SOLID_IDS.includes(variant)) solid++;
    else effect++;
  }
  withinTolerance(jet / N, 0.03, 0.02);
  withinTolerance(solid / N, 0.20, 0.02);
  withinTolerance(effect / N, 0.77, 0.02);
});

// PS1: each band's share is its size times BAND_WEIGHT, so tier 2's split
// is the solid and effect pools' shares mixed by TIER_MIX[2]
test('pressing draw: among non-Jet tier-2 draws, bands split by their weighted sizes (PS1)', () => {
  const pool = ids => { const b = { common: [], uncommon: [], scarce: [] }; ids.forEach(id => b[VARIANT_DEFS[id].band].push(id)); return b; };
  const sh = bandShares(pool(SOLID_IDS)), eh = bandShares(pool(EFFECT_IDS)), m = TIER_MIX[2];
  const ws = m.solid / (m.solid + m.effect), we = m.effect / (m.solid + m.effect);
  const want = b => ws * sh[b] + we * eh[b];
  const counts = { common: 0, uncommon: 0, scarce: 0 };
  let total = 0;
  for(const name of NAMES){
    const { variant } = selectVariantForAlbum('Fixed Artist', name, 2);
    if(variant === 'jet') continue;
    counts[VARIANT_DEFS[variant].band]++;
    total++;
  }
  withinTolerance(counts.common / total, want('common'), 0.02);
  withinTolerance(counts.uncommon / total, want('uncommon'), 0.02);
  withinTolerance(counts.scarce / total, want('scarce'), 0.02);
});

test('pressing draw: band and colour draws are independent -- the whole common list is reachable, not a slice of it', () => {
  const commonIds = SOLID_IDS.filter(id => VARIANT_DEFS[id].band === 'common');
  const firstCommon = commonIds[0];
  const lastCommon = commonIds[commonIds.length - 1];
  let firstCount = 0, lastCount = 0, commonTotal = 0;
  for(const name of NAMES){
    const { variant } = selectVariantForAlbum('Fixed Artist', name, 2);
    if(VARIANT_DEFS[variant] && VARIANT_DEFS[variant].band === 'common'){
      commonTotal++;
      if(variant === firstCommon) firstCount++;
      if(variant === lastCommon) lastCount++;
    }
  }
  // per 1,000 common draws, at least one hit each -- comfortably covered
  // by a 50,000-name sample unless the band and colour draws are still
  // correlated the old, broken way.
  assert.ok(firstCount >= commonTotal / 1000, `first common colour (${firstCommon}) barely reachable: ${firstCount}/${commonTotal}`);
  assert.ok(lastCount >= commonTotal / 1000, `last common colour (${lastCommon}) barely reachable: ${lastCount}/${commonTotal}`);
});

test('pressing draw: deterministic -- the same album name draws the same variant every time', () => {
  for(const name of ['Repeat Me', 'Another Album', 'Zzz']){
    const a = selectVariantForAlbum('Fixed Artist', name, 3);
    const b = selectVariantForAlbum('Fixed Artist', name, 3);
    assert.deepEqual(a, b);
  }
});

test('pressing draw: two keys that normalize the same way draw the same variant', () => {
  const a = selectVariantForAlbum('  The Artist  ', '  The Album  ', 3);
  const b = selectVariantForAlbum('the artist', 'the album', 3);
  assert.deepEqual(a, b);
  assert.equal(albumKey({ tags: { album: '  The Album  ' } }), albumKey({ tags: { album: 'the album' } }));
});

// CO3 (docs/37_COLOUR.md): a snapshot of the tier-2 draw for 50 fixed
// album ids, pinned under CHART_VERSION 9 (DP1: 50 new effects, so three
// of the effect draws moved onto one of them). Guards against a
// future change accidentally moving a tier-2 draw (a TIER_MIX typo, or a
// pool/salt change) going unnoticed.
const V7_TIER_2 = [
  'isabelline', 'aquamarine', 'chalk', 'amethyst', 'cobalt-pinwheel',
  'sepia', 'grape', 'indigo-butterfly', 'umber', 'teal-saffron',
  'pine-split', 'madder', 'dusk-haze', 'jet', 'spiderweb-turquoise',
  'jet-bone', 'teal-saffron', 'pine-saffron-plum', 'pine-ring', 'paynesgrey',
  'amethyst', 'heliotrope', 'viridian', 'heliotrope', 'pine-split',
  'violet-smoke', 'coral', 'indigo', 'tyrian', 'powderblue',
  'ochre', 'petrol', 'cobalt-burst', 'jet-in-saffron', 'sepia',
  'bone', 'verdigris-corona', 'madder', 'grape', 'sienna',
  'cobalt', 'oxblood', 'ochre', 'jet', 'coral-cloud',
  'graphite', 'coral', 'madder-quad', 'jet', 'mauve',
];
test('CO3: a snapshot of the tier-2 draw for 50 fixed album ids is unchanged', () => {
  const snapshot = [];
  for(let i = 0; i < 50; i++){
    const { variant } = selectVariantForAlbum('Fixed Artist', 'album ' + i, 2);
    snapshot.push(variant);
  }
  assert.deepEqual(snapshot, [
    'reseda', 'aquamarine', 'pistachio', 'melon-rings', 'cobalt-pinwheel',
    'biscuit', 'periwinkle', 'indigo-butterfly', 'cyclamen', 'vermilion-ring',
    'pine-split', 'madder', 'dusk-haze', 'jet', 'orchard',
    'jet-bone', 'teal-saffron', 'pine-saffron-plum', 'cyclamen-haze', 'dove',
    'rust-quad', 'cerulean', 'pear', 'heliotrope', 'pine-split',
    'violet-smoke', 'peach', 'indigo', 'wisteria', 'seafoam',
    'camel', 'petrol', 'cobalt-burst', 'peacock-fan', 'sepia',
    'bone', 'madder-knots', 'carnation', 'periwinkle', 'walnut',
    'cobalt', 'garnet', 'camel', 'jet', 'coral-cloud',
    'iron', 'shell', 'madder-quad', 'jet', 'cornflower',
  ], 'tier-2 draw for fixed album ids moved — check CHART_VERSION and TIER_MIX[2]');
  // every snapshot entry is a real catalogue key, so this also confirms
  // tier 2 now genuinely reaches the effects catalogue, not just solids/Jet.
  const effectHits = snapshot.filter(v => EFFECT_IDS.includes(v));
  assert.ok(effectHits.length > 0, 'expected at least one effect among 50 fixed tier-2 draws');
});

// PC1 (docs/76_PRESSINGS_388.md): the shelf grew without a reshuffle. An
// album either keeps the pressing version 7 gave it or moves onto one that
// is new in version 8; it never swaps one older pressing for another.
test('PC1: every draw either stays where version 7 left it or lands on a new pressing', () => {
  let moved = 0;
  V7_TIER_2.forEach((before, i) => {
    const { variant } = selectVariantForAlbum('Fixed Artist', 'album ' + i, 2);
    if(variant === before) return;
    moved++;
    assert.ok(VARIANT_DEFS[variant].since >= 8, `album ${i} went from ${before} to ${variant}`);
    assert.equal(EFFECT_IDS.includes(variant), EFFECT_IDS.includes(before), 'a solid stays a solid, an effect an effect');
  });
  assert.ok(moved > 0 && moved < V7_TIER_2.length);
});

test('PC1: the odds are the same as one weighted draw over the whole shelf', () => {
  for(const [ids, tier] of [[SOLID_IDS, 2], [EFFECT_IDS, 3]]){
    const weight = id => BAND_WEIGHT[VARIANT_DEFS[id].band];
    const sum = list => list.reduce((a, id) => a + weight(id), 0);
    let added = 0, total = 0;
    for(const name of NAMES){
      const { variant } = selectVariantForAlbum('Fixed Artist', name, tier);
      if(!ids.includes(variant)) continue;
      total++;
      if(VARIANT_DEFS[variant].since) added++;
    }
    withinTolerance(added / total, sum(ids.filter(id => VARIANT_DEFS[id].since)) / sum(ids), 0.01);
  }
});

// DP1 (docs/84_DYED_AND_POURED.md): a second batch on the same shelf. Each
// batch takes its share of the shelf as it stood when it came, so an album
// that had moved in version 8 is no likelier to move again than any other.
test('DP1: each batch is drawn as often as its weight, and the solids have none from version 9', () => {
  const weight = list => list.reduce((a, id) => a + BAND_WEIGHT[VARIANT_DEFS[id].band], 0);
  const total = weight(EFFECT_IDS), counts = { 0: 0, 8: 0, 9: 0 };
  let effects = 0;
  for(const name of NAMES){
    const { variant } = selectVariantForAlbum('Fixed Artist', name, 3);
    if(!EFFECT_IDS.includes(variant)){ assert.notEqual(VARIANT_DEFS[variant].since, 9, variant); continue; }
    effects++;
    counts[VARIANT_DEFS[variant].since || 0]++;
  }
  for(const since of [0, 8, 9]){
    withinTolerance(counts[since] / effects, weight(EFFECT_IDS.filter(id => (VARIANT_DEFS[id].since || 0) === since)) / total, 0.01);
  }
});
