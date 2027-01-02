// HD4 (docs/42_SHARP.md): the crate's small tier is 720px, and a tier built
// at the old 640px is rebuilt in place under the same key.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
const fetchCalls = [];
mock.module(new URL('../../src/storage/repo.js', import.meta.url).href, {
  namedExports: {
    artwork: {
      get: async (id) => store.get(id) || null,
      put: async (rec) => { store.set(rec.id, rec); },
      del: async (id) => { store.delete(id); },
    },
  },
});
globalThis.fetch = async (u) => { fetchCalls.push(u); throw new Error('no network in tests'); };

const tiers = await import('../../src/crate/tiers.js');
const { S } = await import('../../src/state.js');
const { albumKey } = await import('../../src/record-art/tiers.js');

test('the small tier covers the centre card on a 3x iPhone (278 x .86 x 3 ≈ 717px)', () => {
  assert.ok(tiers.CRATE_TIER_S_PX >= Math.ceil(278 * 0.86 * 3));
});

test('crateTierIsCurrent: a record with no px counts as its old size (640 S, 1200 L)', () => {
  assert.equal(tiers.crateTierIsCurrent({ blob: {} }, 'S'), false);
  assert.equal(tiers.crateTierIsCurrent({ blob: {} }, 'L'), true);
});

test('crateTierIsCurrent: a record built at the current size, or larger, is current', () => {
  assert.equal(tiers.crateTierIsCurrent({ blob: {}, px: tiers.CRATE_TIER_S_PX }, 'S'), true);
  assert.equal(tiers.crateTierIsCurrent({ blob: {}, px: 1200 }, 'S'), true);
  assert.equal(tiers.crateTierIsCurrent({ blob: {}, px: 640 }, 'S'), false);
  assert.equal(tiers.crateTierIsCurrent(null, 'S'), false);
});

test('buildCrateTier: an old 640px small tier is rebuilt from the album art, not skipped', async () => {
  store.clear(); fetchCalls.length = 0;
  const t = { id: 't1', art: 'blob:art-1', tags: { artist: 'A', album: 'B', title: 'C' } };
  S.tracks = [t];
  const aid = albumKey(t);
  store.set('crate640:' + aid, { id: 'crate640:' + aid, blob: { size: 1 } });   // pre-HD4 record, no px
  await tiers.buildCrateTier(aid, 'S');
  assert.deepEqual(fetchCalls, ['blob:art-1']);
});

test('buildCrateTier: a current small tier is skipped (the heal pass stays resumable)', async () => {
  store.clear(); fetchCalls.length = 0;
  const t = { id: 't1', art: 'blob:art-1', tags: { artist: 'A', album: 'B', title: 'C' } };
  S.tracks = [t];
  const aid = albumKey(t);
  store.set('crate640:' + aid, { id: 'crate640:' + aid, blob: { size: 1 }, px: tiers.CRATE_TIER_S_PX });
  assert.equal(await tiers.buildCrateTier(aid, 'S'), true);
  assert.equal(fetchCalls.length, 0);
});

// MO1 (docs/85_MOTION.md): the small covers a moving card wears
mock.module(new URL('../../src/util/image-scale.js', import.meta.url).href, { namedExports: { cropSquareImage: async () => ({ size: 9 }) } });
test('warmSmallCovers: makes each cover once, nearest first, and an art change drops it', async () => {
  const small = await import('../../src/crate/tiers.js?small');
  const live = new Set(); let n = 0;
  const { createObjectURL, revokeObjectURL } = URL, { fetch } = globalThis;
  URL.createObjectURL = () => { const u = 'blob:small-' + (++n); live.add(u); return u; };
  URL.revokeObjectURL = u => live.delete(u);
  globalThis.fetch = async () => ({ blob: async () => ({ size: 1 }) });
  try{
    store.clear();
    for(const id of ['near', 'far']) store.set('crate640:' + id, { id, blob: {}, px: small.CRATE_TIER_S_PX });
    const ready = [];
    await small.warmSmallCovers(['near', 'far', 'no-art'], id => ready.push(id));
    assert.deepEqual(ready, ['near', 'far']);
    assert.ok(live.has(small.smallCover('near')));
    assert.equal(small.smallCover('no-art'), null);
    assert.equal(live.size, 2);                         // the larger copies it read are let go
    const url = small.smallCover('near');
    await small.warmSmallCovers(['near', 'far'], id => ready.push(id));
    assert.deepEqual(ready, ['near', 'far', 'near', 'far']);   // told again, for a card made since
    assert.equal(small.smallCover('near'), url);               // but not made again
    await small.deleteCrateArtTiers('near');
    assert.equal(small.smallCover('near'), null);
    assert.equal(live.has(url), false);
  } finally { Object.assign(URL, { createObjectURL, revokeObjectURL }); globalThis.fetch = fetch; }
});
