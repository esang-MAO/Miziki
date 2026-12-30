import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// PC2 (docs/76_PRESSINGS_388.md): a lossy album has one chance at a Color,
// settled by the listener's own private number (S.pressingLuck) and the
// album's key. looks.js and thumbs.js are mocked for the same reason as in
// chart-version.test.js: history/ would pull in their whole import chain.
mock.module(new URL('../../src/record-art/looks.js', import.meta.url).href, {
  namedExports: { applyDiscVariant(){} },
});
mock.module(new URL('../../src/library/thumbs.js', import.meta.url).href, {
  namedExports: { restoreThumbs: async () => {}, thumbURL: {}, persistable(rec){ return rec; } },
});

const { S } = await import('../../src/state.js');
const {
  selectVariant, selectVariantForAlbum, albumKey, trackIdentityKey, isPressingLuck, LOSSY_COLOUR_CHANCE, SOLID_IDS, VARIANT_DEFS, CHART_VERSION,
} = await import('../../src/record-art/tiers.js');
const { migrateChartVersion, restoreSessions } = await import('../../src/history/sessions.js');
const { checkAlbumAchievementAndCollection, ownedPressingIds } = await import('../../src/history/achievements.js');
const { meta } = await import('../../src/storage/repo.js');
const { toDoc, fromDocs, validateDoc } = await import('../../src/sync/backup-doc.js');

const luck = (seed, at = 1000) => ({ seed, at });
const lossy = (album, over = {}) => ({ id: 'id-' + album, meta: { lossless: false }, tags: { album, artist: 'Artist', title: 'Song' }, art: null, ...over });
const lossless = album => lossy(album, { meta: { lossless: true, bits: 16, rate: 44100 } });
const reset = over => Object.assign(S, { tracks: [], collection: {}, pressingLuck: luck(12345), playedThrough: {}, trackPlayCounts: {},
  rareUnlocked: {}, achievements: {}, metalEligibleSessions: {}, albumDisplay: {}, albumSplits: {}, mergedStats: undefined }, over);
const firstWith = (want, n = 200) => {
  for(let i = 0; i < n; i++){ const t = lossy('Album ' + i); if((selectVariant(t).variant !== 'jet') === want) return t; }
  throw new Error('none found');
};

test('PC2: the chance is 30%, and never lowered after release', () => {
  assert.ok(LOSSY_COLOUR_CHANCE >= 0.3);
});

test('PC2: about three lossy albums in ten press in a Color, the rest in Jet, never an Effect', () => {
  for(const seed of [0, 7, 4294967295]){
    reset({ pressingLuck: luck(seed) });
    const N = 20000;
    let colour = 0;
    const seen = new Set();
    for(let i = 0; i < N; i++){
      const { tier, variant } = selectVariant(lossy('Album ' + i));
      assert.equal(tier, 1);
      if(variant === 'jet') continue;
      colour++;
      seen.add(variant);
    }
    assert.ok(Math.abs(colour / N - 0.3) < 0.015, `seed ${seed}: ${(colour / N * 100).toFixed(1)}%`);
    assert.deepEqual([...seen].filter(id => !SOLID_IDS.includes(id)), []);
    assert.equal(seen.size, SOLID_IDS.length, 'every Color can turn up');
  }
});

test('PC2: the same listener gets the same answer again, also when the album is added again', () => {
  reset();
  for(let i = 0; i < 50; i++){
    const first = selectVariant(lossy('Album ' + i));
    assert.deepEqual(selectVariant(lossy('Album ' + i, { id: 'a-new-file-' + i })), first);
  }
});

test('PC2: two listeners differ on whether an album is in a Color, never on which', () => {
  let differ = 0, both = 0;
  for(let i = 0; i < 500; i++){
    const t = lossy('Album ' + i);
    reset({ pressingLuck: luck(1) }); const a = selectVariant(t).variant;
    reset({ pressingLuck: luck(2) }); const b = selectVariant(t).variant;
    if((a === 'jet') !== (b === 'jet')) differ++;
    if(a !== 'jet' && b !== 'jet'){ both++; assert.equal(a, b); }
  }
  assert.ok(differ > 100 && both > 10, `differ ${differ}, both ${both}`);
});

test('PC2: it is the Color a lossless copy shows, when that copy shows a Color', () => {
  reset();
  let matched = 0;
  for(let i = 0; i < 400; i++){
    const mine = selectVariant(lossy('Album ' + i)).variant, hi = selectVariant(lossless('Album ' + i)).variant;
    if(mine === 'jet' || !SOLID_IDS.includes(hi)) continue;
    matched++;
    assert.equal(mine, hi);
  }
  assert.ok(matched > 20);
});

test('PC2: a listener\'s number never changes a lossless pressing, and a bare lossy key still says Jet', () => {
  reset({ pressingLuck: luck(1) });
  const before = Array.from({ length: 100 }, (_, i) => selectVariant(lossless('Album ' + i)).variant);
  reset({ pressingLuck: luck(99) });
  assert.deepEqual(Array.from({ length: 100 }, (_, i) => selectVariant(lossless('Album ' + i)).variant), before);
  for(let i = 0; i < 100; i++) assert.equal(selectVariantForAlbum('Artist', 'Album ' + i, 1).variant, 'jet');
});

test('PC2: with no number yet, a lossy album is Jet', () => {
  reset({ pressingLuck: null });
  for(let i = 0; i < 100; i++) assert.equal(selectVariant(lossy('Album ' + i)).variant, 'jet');
});

test('PC2: a Color already found stays when another number takes over', () => {
  reset();
  const t = firstWith(true), id = albumKey(t), { variant } = selectVariant(t);
  let other = 1;
  for(;; other++){ S.pressingLuck = luck(other); if(selectVariant(t).variant === 'jet') break; }
  S.collection = { [id]: { albumId: id, tier: 1, variant, pattern: 'solid', discoveredAt: 5, chartVersion: CHART_VERSION } };
  assert.equal(selectVariant(t).variant, variant);
  // found on a lossless copy is a different record: it doesn't colour a lossy one
  S.collection[id].tier = 2;
  assert.equal(selectVariant(t).variant, 'jet');
});

test('PC2: a lossy album is found in the chart and the Collection only when it is in a Color', () => {
  reset();
  const lucky = firstWith(true), plain = firstWith(false);
  S.tracks = [lucky, plain];
  S.trackPlayCounts = { [trackIdentityKey(lucky)]: 1, [trackIdentityKey(plain)]: 1 };
  checkAlbumAchievementAndCollection(lucky);
  checkAlbumAchievementAndCollection(plain);
  const { variant } = selectVariant(lucky);
  assert.deepEqual(Object.keys(S.collection), [albumKey(lucky)]);
  assert.equal(S.collection[albumKey(lucky)].variant, variant);
  assert.equal(S.collection[albumKey(lucky)].tier, 1);
  assert.deepEqual([...ownedPressingIds()], [variant]);
});

test('PC2: a found lossy Color follows a chart change, so it stays the one every crate has', async () => {
  reset();
  const t = firstWith(true), id = albumKey(t), { variant } = selectVariant(t);
  const old = SOLID_IDS.find(x => x !== variant);
  reset({ tracks: [t], collection: { [id]: { albumId: id, tier: 1, variant: old, pattern: 'solid', discoveredAt: 5, chartVersion: CHART_VERSION - 1 } } });
  await migrateChartVersion();
  assert.equal(S.collection[id].variant, variant);
  assert.equal(S.collection[id].tier, 1);
  assert.equal(S.collection[id].discoveredAt, 5);
  assert.equal(VARIANT_DEFS[S.collection[id].variant].family === 'effects', false);
});

test('PC2: the number is made once at launch and read back after that', async () => {
  const store = {}, get = meta.get, put = meta.put;
  meta.get = async k => store[k];
  meta.put = async (k, v) => { store[k] = v; };
  try {
    reset({ pressingLuck: null });
    await restoreSessions();
    const made = S.pressingLuck;
    assert.ok(isPressingLuck(made));
    assert.deepEqual(store.pressingLuck, made);
    S.pressingLuck = null;
    await restoreSessions();
    assert.deepEqual(S.pressingLuck, made);
  } finally { meta.get = get; meta.put = put; }
});

const doc = (deviceId, pressingLuck, over = {}) => ({ deviceId, historyClearedAt: 0, tracks: [], updatedAt: {}, pressingLuck, ...over });
test('PC2: across devices the earliest number wins, whichever device asks, and a history clear keeps it', () => {
  const a = doc('a', luck(11, 500)), b = doc('b', luck(22, 300)), c = doc('c', null, { historyClearedAt: 900 });
  for(const [own, ...rest] of [[a, b, c], [b, c, a], [c, a, b]]){
    assert.deepEqual(fromDocs(own, rest.map(toDoc)).pressingLuck, luck(22, 300));
  }
  // the same millisecond: still one answer for everyone
  const d = doc('d', luck(5, 300));
  assert.deepEqual(fromDocs(b, [toDoc(d)]).pressingLuck, luck(5, 300));
  assert.deepEqual(fromDocs(d, [toDoc(b)]).pressingLuck, luck(5, 300));
  assert.equal(fromDocs(doc('x', null), []).pressingLuck, null);
});

test('PC2: a doc with a malformed number is refused; one from before it is fine', () => {
  const d = toDoc(doc('a', luck(1)));
  assert.equal(validateDoc(d), true);
  assert.equal(validateDoc({ ...d, pressingLuck: { seed: 'x', at: 1 } }), false);
  assert.equal(validateDoc({ ...d, pressingLuck: { seed: 2 ** 32, at: 1 } }), false);
  delete d.pressingLuck;
  assert.equal(validateDoc(d), true);
});
