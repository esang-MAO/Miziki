import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// PRESSINGS_110 (docs/PRESSINGS_110.md §8, point 1): migrateChartVersion()
// (src/history/sessions.js) is the one-time re-draw that keeps a tier-3
// Collection record's pressing in step once the effect shelf grows (see
// record-art/tiers.js's own CHART_VERSION entry). This file tests it
// directly rather than through the full restoreSessions()/restoreLibrary()
// boot path -- the same "export a previously-private helper purely for
// testability" precedent as angleDelta (scrub.js) / gatefoldSideSplits
// (gatefold/view.js).
//
// sessions.js imports record-art/looks.js (applyDiscVariant) and
// library/thumbs.js (restoreThumbs/persistable) at module top level --
// both mocked here, the same shape sealed.test.js already uses, so
// loading the real sessions.js doesn't drag in thumbs.js's own wide chain
// (library/edit.js -> library/sealed.js/library/credits.js) just to
// exercise one pure-ish migration function.
mock.module(new URL('../../src/record-art/looks.js', import.meta.url).href, {
  namedExports: { applyDiscVariant(){} },
});
mock.module(new URL('../../src/library/thumbs.js', import.meta.url).href, {
  namedExports: { restoreThumbs: async () => {}, thumbURL: {}, persistable(rec){ return rec; } },
});

const { migrateChartVersion } = await import('../../src/history/sessions.js');
const { S } = await import('../../src/state.js');
const { CHART_VERSION, selectVariant, VARIANT_DEFS, albumKey } = await import('../../src/record-art/tiers.js');
const { collection } = await import('../../src/storage/repo.js');

function hiResTrack(album){
  return { meta: { lossless: true, bits: 24, rate: 96000 }, tags: { album } };
}

// migrateChartVersion() iterates S.collection by key and looks up a sample
// track via albumKey(t) === albumId -- the collection dict must be keyed
// by the same normalized albumKey() every real call site uses (achievements.js's
// upsertCollectionEntry), not the raw album title string.
function keyFor(track){ return albumKey(track); }

function resetState(overrides){
  Object.assign(S, { collection: {}, tracks: [] }, overrides);
}

test('migrateChartVersion: a stale tier-3 record is re-drawn and re-stamped, discoveredAt untouched', async () => {
  const t = hiResTrack('Stale Hi-Res Album');
  const id = keyFor(t);
  const fresh = selectVariant(t);
  resetState({
    tracks: [t],
    collection: {
      [id]: { albumId: id, tier: 3, variant: 'jet', pattern: 'solid', discoveredAt: 12345, chartVersion: 1 },
    },
  });
  await migrateChartVersion();
  const rec = S.collection[id];
  assert.equal(rec.chartVersion, CHART_VERSION);
  assert.equal(rec.variant, fresh.variant);
  assert.equal(rec.pattern, VARIANT_DEFS[fresh.variant].pattern);
  assert.equal(rec.discoveredAt, 12345, 'discoveredAt must not change -- this is a re-draw, not a new discovery');
});

test('migrateChartVersion: a record missing chartVersion entirely is treated as version 1 (stale)', async () => {
  const t = hiResTrack('No Version Album');
  const id = keyFor(t);
  resetState({
    tracks: [t],
    collection: { [id]: { albumId: id, tier: 3, variant: 'jet', pattern: 'solid', discoveredAt: 1 } },
  });
  await migrateChartVersion();
  assert.equal(S.collection[id].chartVersion, CHART_VERSION);
});

test('migrateChartVersion: a record already at the current version is left alone', async () => {
  const t = hiResTrack('Already Current');
  const id = keyFor(t);
  resetState({
    tracks: [t],
    collection: {
      [id]: { albumId: id, tier: 3, variant: 'jet', pattern: 'solid', discoveredAt: 999, chartVersion: CHART_VERSION },
    },
  });
  await migrateChartVersion();
  const rec = S.collection[id];
  assert.equal(rec.variant, 'jet', 'an already-current record keeps whatever variant it already had');
  assert.equal(rec.discoveredAt, 999);
});

// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR A): v3 re-draws tier 2
// as well as tier 3 -- the band/colour correlation bug applied just as
// much to a lossless album's solid draw. Only tier 1 (always Jet) is
// skipped now.
test('migrateChartVersion: a stale tier-2 (solid) record is re-drawn and re-stamped, discoveredAt untouched', async () => {
  const t = { meta: { lossless: true, bits: 16, rate: 44100 }, tags: { album: 'Plain Lossless Album' } };
  const id = keyFor(t);
  const fresh = selectVariant(t);
  resetState({
    tracks: [t],
    collection: {
      [id]: { albumId: id, tier: 2, variant: 'jet', pattern: 'solid', discoveredAt: 5, chartVersion: 1 },
    },
  });
  await migrateChartVersion();
  const rec = S.collection[id];
  assert.equal(rec.chartVersion, CHART_VERSION);
  assert.equal(rec.tier, fresh.tier);
  assert.equal(rec.variant, fresh.variant);
  assert.equal(rec.pattern, VARIANT_DEFS[fresh.variant].pattern);
  assert.equal(rec.discoveredAt, 5, 'discoveredAt must not change -- this is a re-draw, not a new discovery');
});

test('migrateChartVersion: a tier-1 record is left alone, even if stale -- Jet is always Jet', async () => {
  const t = { meta: { lossless: false }, tags: { album: 'Lossy Album' } };
  const id = keyFor(t);
  resetState({
    tracks: [t],
    collection: {
      [id]: { albumId: id, tier: 1, variant: 'jet', pattern: 'solid', discoveredAt: 3, chartVersion: 1 },
    },
  });
  await migrateChartVersion();
  const rec = S.collection[id];
  assert.equal(rec.chartVersion, 1, 'tier-1 records are never re-stamped -- nothing about Jet could change');
  assert.equal(rec.variant, 'jet');
});

test('migrateChartVersion: a played-through "found" entry for a re-drawn album is rewritten to the new variant; another album\'s entry is untouched', async () => {
  const t = hiResTrack('Found Sticker Album');
  const id = keyFor(t);
  const fresh = selectVariant(t);
  const otherId = 'some other album';
  resetState({
    tracks: [t],
    collection: {
      [id]: { albumId: id, tier: 3, variant: 'jet', pattern: 'solid', discoveredAt: 9, chartVersion: 1 },
    },
    playedThrough: {
      'a\u0000111\u0000A': { id: 'a\u0000111\u0000A', albumId: id, found: 'jet', side: 'A', at: 111 },
      'b\u0000222\u0000A': { id: 'b\u0000222\u0000A', albumId: otherId, found: 'jet', side: 'A', at: 222 },
    },
  });
  await migrateChartVersion();
  assert.equal(S.playedThrough['a\u0000111\u0000A'].found, fresh.variant, 'the re-drawn album\'s found sticker follows the new variant');
  assert.equal(S.playedThrough['b\u0000222\u0000A'].found, 'jet', 'an unrelated album\'s entry is untouched');
});

test('migrateChartVersion: a stale record with no matching track left in the library is left alone', async () => {
  resetState({
    tracks: [],
    collection: {
      'gone from library': { albumId: 'gone from library', tier: 3, variant: 'jet', pattern: 'solid', discoveredAt: 7, chartVersion: 1 },
    },
  });
  await migrateChartVersion();
  const rec = S.collection['gone from library'];
  assert.equal(rec.chartVersion, 1, 'nothing to recompute against, so the stale record is left for a later run');
  assert.equal(rec.variant, 'jet');
});

test('migrateChartVersion: persists the re-drawn record through storage.collection', async () => {
  const puts = [];
  const originalPut = collection.put;
  collection.put = async (rec) => { puts.push(rec); };
  try {
    const t = hiResTrack('Persisted Album');
    const id = keyFor(t);
    resetState({
      tracks: [t],
      collection: {
        [id]: { albumId: id, tier: 3, variant: 'jet', pattern: 'solid', discoveredAt: 1, chartVersion: 1 },
      },
    });
    await migrateChartVersion();
    assert.equal(puts.length, 1);
    assert.equal(puts[0].chartVersion, CHART_VERSION);
    assert.equal(puts[0].art, undefined, 'persistable() strips the runtime art URL');
  } finally {
    collection.put = originalPut;
  }
});

// PX3 (docs/48_PRESSINGS_REDESIGN.md, decision 12): four new marbles took
// CHART_VERSION 5 -> 6. A record stamped 5 whose album now draws one of
// the new marbles is re-drawn once, its found log follows, and a second
// launch leaves it alone; a record already stamped 6 is never touched.
// PS1 (docs/59_PRESSINGS_250.md): the shelf grew to 142 and the odds
// changed, so a version 6 record re-draws once; an album that now draws
// one of the six new techniques stands in for "a record that moves".
const PS1_PATTERNS = ['quad', 'butterfly', 'haze', 'spiral', 'corona', 'speckle-split'];
function albumDrawingANewTechnique(){
  for(let i = 0; i < 2000; i++){
    const t = hiResTrack('PS1 album ' + i);
    if(PS1_PATTERNS.includes(VARIANT_DEFS[selectVariant(t).variant].pattern)) return t;
  }
  throw new Error('no album in 2000 draws a new technique');
}

test('DP1: CHART_VERSION is 9', () => {
  assert.equal(CHART_VERSION, 9);
});

test('PS1: a version 6 record is re-drawn once onto its new pressing, and its found log follows', async () => {
  const puts = [];
  const originalPut = collection.put;
  collection.put = async (rec) => { puts.push(rec); };
  try {
    const t = albumDrawingANewTechnique();
    const id = keyFor(t);
    const fresh = selectVariant(t);
    resetState({
      tracks: [t],
      collection: {
        [id]: { albumId: id, tier: 3, variant: 'sodalite', pattern: 'marble', discoveredAt: 42, chartVersion: 6 },
      },
      playedThrough: {
        'p\u00001\u0000A': { id: 'p\u00001\u0000A', albumId: id, found: 'sodalite', side: 'A', at: 1 },
      },
    });
    await migrateChartVersion();
    const rec = S.collection[id];
    assert.ok(PS1_PATTERNS.includes(rec.pattern));
    assert.equal(rec.variant, fresh.variant);
    assert.equal(rec.chartVersion, CHART_VERSION);
    assert.equal(rec.discoveredAt, 42);
    assert.equal(S.playedThrough['p\u00001\u0000A'].found, fresh.variant, 'the found log follows the changed pressing');
    assert.equal(puts.length, 1);
    await migrateChartVersion();
    assert.equal(puts.length, 1, 'a second launch re-draws nothing');
  } finally {
    collection.put = originalPut;
  }
});

test('PS1: a record at the current version is left as it is', async () => {
  const t = albumDrawingANewTechnique();
  const id = keyFor(t);
  resetState({
    tracks: [t],
    collection: {
      [id]: { albumId: id, tier: 3, variant: 'sodalite', pattern: 'marble', discoveredAt: 8, chartVersion: CHART_VERSION },
    },
  });
  await migrateChartVersion();
  assert.equal(S.collection[id].variant, 'sodalite');
  assert.equal(S.collection[id].chartVersion, CHART_VERSION);
});

// PC1 (docs/76_PRESSINGS_388.md): a version 7 record moves only when its
// album now draws one of the new pressings. One that doesn't is stamped
// and keeps its pressing, its day and its found log.
test('PC1: a version 7 record keeps its pressing unless its album draws a new one', async () => {
  const tracks = Array.from({ length: 200 }, (_, i) => hiResTrack('PC1 album ' + i));
  const kept = tracks.find(t => { const { variant } = selectVariant(t); return variant !== 'jet' && !VARIANT_DEFS[variant].since; });
  const moved = tracks.find(t => VARIANT_DEFS[selectVariant(t).variant].since === 8);
  const before = selectVariant(kept).variant;
  const rec = (t, variant) => ({ albumId: keyFor(t), tier: 3, variant, pattern: VARIANT_DEFS[variant].pattern, discoveredAt: 77, chartVersion: 7 });
  resetState({
    tracks: [kept, moved],
    collection: { [keyFor(kept)]: rec(kept, before), [keyFor(moved)]: rec(moved, 'sodalite') },
    playedThrough: {
      k: { id: 'k', albumId: keyFor(kept), found: before, side: 'A', at: 1 },
      m: { id: 'm', albumId: keyFor(moved), found: 'sodalite', side: 'A', at: 2 },
    },
  });
  await migrateChartVersion();
  assert.equal(S.collection[keyFor(kept)].variant, before);
  assert.equal(S.collection[keyFor(kept)].chartVersion, CHART_VERSION);
  assert.equal(S.playedThrough.k.found, before);
  assert.equal(S.collection[keyFor(moved)].variant, selectVariant(moved).variant);
  assert.equal(S.collection[keyFor(moved)].discoveredAt, 77);
  assert.equal(S.playedThrough.m.found, selectVariant(moved).variant);
});

// DP1 (docs/84_DYED_AND_POURED.md): a version 8 record moves only onto a
// pour or a tie dye; one that had moved in version 8 can move once more.
test('DP1: a version 8 record keeps its pressing unless its album draws a pour or a tie dye', async () => {
  const tracks = Array.from({ length: 400 }, (_, i) => hiResTrack('DP1 album ' + i));
  const kept = tracks.find(t => VARIANT_DEFS[selectVariant(t).variant].since === 8);
  const moved = tracks.find(t => VARIANT_DEFS[selectVariant(t).variant].since === 9);
  const before = selectVariant(kept).variant;
  const rec = (t, variant) => ({ albumId: keyFor(t), tier: 3, variant, pattern: VARIANT_DEFS[variant].pattern, discoveredAt: 78, chartVersion: 8 });
  resetState({
    tracks: [kept, moved],
    collection: { [keyFor(kept)]: rec(kept, before), [keyFor(moved)]: rec(moved, 'sodalite') },
    playedThrough: { m: { id: 'm', albumId: keyFor(moved), found: 'sodalite', side: 'A', at: 2 } },
  });
  await migrateChartVersion();
  assert.equal(S.collection[keyFor(kept)].variant, before);
  assert.equal(S.collection[keyFor(kept)].chartVersion, CHART_VERSION);
  const now = S.collection[keyFor(moved)];
  assert.ok(['pour', 'dye'].includes(now.pattern), now.pattern);
  assert.equal(now.discoveredAt, 78);
  assert.equal(S.playedThrough.m.found, now.variant);
});
