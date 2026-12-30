import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

/* Which record a song is on (library/album-key.js, library/album-splits.js):
   two artists on one title are two records, two spellings of a title are
   one, and a title with no Latin letters counts as itself -- with nothing
   saved for any other album changing key. */
globalThis.window = { devicePixelRatio: 1 };
const metaStore = new Map();
mock.module(new URL('../../src/storage/repo.js', import.meta.url).href, {
  namedExports: { meta: {
    async get(k){ return metaStore.has(k) ? metaStore.get(k) : null; },
    async put(k, v){ metaStore.set(k, v); },
  } },
});
mock.module(new URL('../../src/history/sessions.js', import.meta.url).href, {
  namedExports: { async persistTrackPlayCounts(){}, async persistTrackMetalEligiblePlays(){}, async persistAlbumKeptFor(){}, async persistSeasonSummaries(){} },
});
mock.module(new URL('../../src/library/thumbs.js', import.meta.url).href, {
  namedExports: { async persistTrackDisplay(){} },
});

const { S } = await import('../../src/state.js');
const { normKey, nameKey, searchKey } = await import('../../src/util/text.js');
const { albumKey } = await import('../../src/library/album-key.js');
const { refreshAlbumSplits, planAlbumSplit, carryAlbumSplit, cleanAlbumSplits } = await import('../../src/library/album-splits.js');
const { trackIdentityKey, pressingKey } = await import('../../src/record-art/tiers.js');
const { albumTracks, groupBy, albumOrderKey, albumPlayOrder } = await import('../../src/library/model.js');
const { rekeySavedHistory } = await import('../../src/history/rekey.js');

let added = 0;
const song = (album, artist, track, title, extra) => ({ id: album + artist + track + title, addedAt: ++added,
  tags: { album, artist, albumArtist: artist, track, disc: 1, title, ...extra } });
const record = (album, artist, n, word) => Array.from({ length: n }, (_, i) => song(album, artist, i + 1, word + ' ' + (i + 1)));

beforeEach(() => {
  added = 0;
  metaStore.clear();
  Object.assign(S, { tracks: [], albumSplits: {}, albumSort: {}, albumOrder: {}, albumDisplay: {}, albumKeptFor: {},
    trackPlayCounts: {}, trackMetalEligiblePlays: {}, trackLastPlayed: {}, trackDisplay: {}, trackMarks: {},
    mergedStats: null, sealed: new Set() });
  S.backupUpdatedAt.albumSplits = {};
});
const keys = () => [...new Set(S.tracks.map(albumKey))].sort();

test('two artists on one title are two records, and the most played keeps the title key', async () => {
  S.tracks = [...record('Greatest Hits', 'Queen', 5, 'Q'), ...record('Greatest Hits', 'ABBA', 4, 'A')];
  assert.deepEqual(keys(), ['greatest hits'], 'one key before');
  S.trackPlayCounts[trackIdentityKey(S.tracks[6])] = 3;
  const before = S.tracks.map(trackIdentityKey);
  const touched = await refreshAlbumSplits();
  assert.deepEqual(keys(), ['greatest hits', 'greatest hits|queen']);
  assert.equal(albumKey(S.tracks[6]), 'greatest hits');
  assert.deepEqual(touched.sort(), ['greatest hits', 'greatest hits|queen']);
  assert.deepEqual(S.tracks.map(trackIdentityKey), before, 'no song count moves');
  assert.equal(pressingKey(S.tracks[0]), 'queen|greatest hits', 'the pressing stays the same');
  assert.deepEqual(albumTracks('greatest hits|queen'), [0, 1, 2, 3, 4]);
  assert.deepEqual(groupBy('album').map(([name, idx]) => [name, idx.length]), [['Greatest Hits', 4], ['Greatest Hits', 5]]);
  assert.deepEqual(metaStore.get('albumSplits'), S.albumSplits);
  assert.ok(S.backupUpdatedAt.albumSplits['greatest hits'].at);
});

test('with nothing played, the record added first keeps the title key', async () => {
  S.tracks = [...record('Live', 'First', 3, 'F'), ...record('Live', 'Second', 6, 'S')];
  await refreshAlbumSplits();
  assert.deepEqual(keys(), ['live', 'live|second']);
});

test('a saved split never changes, whatever is played or deleted later', async () => {
  S.tracks = [...record('Live', 'First', 3, 'F'), ...record('Live', 'Second', 3, 'S')];
  await refreshAlbumSplits();
  S.tracks.slice(3).forEach(t => { S.trackPlayCounts[trackIdentityKey(t)] = 50; });
  assert.deepEqual(await refreshAlbumSplits(), []);
  S.tracks = S.tracks.slice(3);
  await refreshAlbumSplits();
  assert.deepEqual(keys(), ['live|second']);
});

test('a third record on the title gets its own key', async () => {
  S.tracks = [...record('Live', 'First', 3, 'F'), ...record('Live', 'Second', 3, 'S')];
  await refreshAlbumSplits();
  S.tracks.push(...record('Live', 'Third', 3, 'T'));
  await refreshAlbumSplits();
  assert.deepEqual(keys(), ['live', 'live|second', 'live|third']);
});

test('a compilation with no album artist stays one record', async () => {
  S.tracks = Array.from({ length: 12 }, (_, i) => song('Summer Mix', 'Artist ' + 'abcdefghijkl'[i], i + 1, 'Song ' + i));
  await refreshAlbumSplits();
  assert.deepEqual(keys(), ['summer mix']);
  assert.deepEqual(S.albumSplits, {});
});

test('a compilation and an artist on one title are two records, not one per song', async () => {
  S.tracks = [...record('Gold', 'ABBA', 6, 'A'),
    ...Array.from({ length: 6 }, (_, i) => song('Gold', 'Artist ' + 'abcdef'[i], i + 1, 'Song ' + i))];
  await refreshAlbumSplits();
  assert.deepEqual(keys(), ['gold', 'gold|various artists']);
});

test('guests, repeats, one wrong number and missing numbers never split a record', async () => {
  const cases = {
    guests: [...record('One', 'Queen', 4, 'Q'), song('One', 'Queen feat. Guest', 1, 'Bonus'), song('One', 'Queen feat. Guest', 2, 'Bonus two')],
    twice: [...record('Two', 'Beatles', 4, 'B'), ...record('Two', 'The Beatles', 4, 'B')],
    wrong: [...record('Three', 'Someone', 4, 'S'), song('Three', 'Other', 2, 'Wrong number'), song('Three', 'Other', 9, 'Fine')],
    none: [song('Four', 'Aa', 0, 'x'), song('Four', 'Aa', 0, 'y'), song('Four', 'Bb', 0, 'z'), song('Four', 'Bb', 0, 'w')],
    loose: [...record('Unknown Album', 'Aa', 3, 'x'), ...record('Unknown Album', 'Bb', 3, 'y')],
  };
  S.tracks = Object.values(cases).flat();
  await refreshAlbumSplits();
  assert.deepEqual(S.albumSplits, {});
});

test('two discs are not a clash', () => {
  const tracks = [...record('Set', 'Aa', 3, 'x'), ...record('Set', 'Bb', 3, 'y').map(t => ({ ...t, tags: { ...t.tags, disc: 2 } }))];
  assert.equal(planAlbumSplit(tracks, () => 0, null), null);
});

test('a library with no shared titles keeps every saved key exactly as it was', async () => {
  S.tracks = [...record('Café Blue', 'Beyoncé', 4, 'One'), ...record("What's Going On", 'Marvin Gaye', 4, 'Two'),
    ...record('OK Computer', 'Radiohead', 4, 'Three'), ...record('First Love', '宇多田ヒカル', 3, 'Four'),
    ...record('Unknown Album', 'Unknown Artist', 2, 'Five')];
  S.albumSort = { 'Café Blue': 'title' };
  S.albumKeptFor = { 'ok computer': 'night' };
  const saved = JSON.stringify([S.albumSort, S.albumKeptFor]);
  assert.deepEqual(await refreshAlbumSplits(), []);
  assert.equal(await rekeySavedHistory(), false);
  assert.deepEqual(S.albumSplits, {});
  assert.equal(metaStore.size, 0, 'nothing is written');
  assert.equal(JSON.stringify([S.albumSort, S.albumKeptFor]), saved);
  // the keys as they were worked out before
  S.tracks.forEach(t => {
    const { artist, albumArtist, album, title } = t.tags;
    assert.equal(albumKey(t), normKey(album));
    assert.equal(trackIdentityKey(t), normKey(artist) + '|' + normKey(album) + '|' + normKey(title));
    assert.equal(pressingKey(t), normKey(albumArtist) + '|' + normKey(album));
  });
});

test('two spellings of a title are one whole record, with the saved order of either', () => {
  S.tracks = [song('Night Garden', 'Moth', 2, 'B'), song('Night garden', 'Moth', 1, 'A'), song('Night garden', 'Moth', 3, 'C')];
  assert.deepEqual(albumTracks('night garden'), [1, 0, 2]);
  assert.equal(groupBy('album').length, 1);
  S.albumSort = { 'Night garden': 'title' };
  assert.equal(albumOrderKey('night garden'), 'Night garden');
  S.albumSort = { 'Night garden': 'manual' };
  S.albumOrder = { 'Night garden': [2, 0, 1].map(i => S.tracks[i].id) };
  assert.deepEqual(albumTracks('night garden'), [2, 0, 1]);
  assert.deepEqual(albumPlayOrder('night garden', [0, 1, 2]), [2, 0, 1]);
});

test('titles in other alphabets and symbols each count as themselves', () => {
  S.tracks = ['雨の音', '夜', 'أغاني', '÷', '='].map(a => song(a, 'X', 1, 'One'));
  assert.equal(keys().length, 5);
  assert.equal(nameKey('÷ | ×'), '÷ ×', "never holds the '|' keys are joined with");
  assert.equal(nameKey('Café'), 'cafe');
});

test("history saved under the blank key goes to the title played last", async () => {
  S.tracks = [song('雨の音', 'A', 1, 'One'), song('夜', 'B', 1, 'Two')];
  S.albumDisplay = { '': { name: '夜', artist: 'B' } };
  await refreshAlbumSplits();
  assert.deepEqual(S.tracks.map(albumKey), ['雨の音', '']);
  S.albumDisplay[''] = { name: '雨の音' };
  await refreshAlbumSplits();
  assert.deepEqual(S.tracks.map(albumKey), ['雨の音', ''], 'and stays there');
});

test('sealed records in other alphabets stay sealed', async () => {
  S.tracks = [song('雨の音', 'A', 1, 'One'), song('夜', 'B', 1, 'Two')];
  S.sealed = new Set(['']);
  await refreshAlbumSplits();
  assert.deepEqual([...S.sealed].sort(), ['夜', '雨の音'].sort());
});

test('a song title in another alphabet keeps its count when only it can own it', async () => {
  S.tracks = [song('Solo', 'A', 1, '夜'), song('Pair', 'A', 1, '雨'), song('Pair', 'A', 2, '風')];
  S.trackPlayCounts = { 'a|solo|': 7, 'a|pair|': 4 };
  S.trackLastPlayed = { 'a|solo|': 99 };
  S.seasonSummaries = { '2026-winter': { phases: {}, albums: {}, tracks: { 'a|solo|': 3, 'a|pair|': 1 } }, '2026-autumn': { phases: {}, albums: {} } };
  assert.equal(await rekeySavedHistory(), true);
  assert.deepEqual(S.trackPlayCounts, { 'a|solo|夜': 7, 'a|pair|': 4 });
  assert.deepEqual(S.trackLastPlayed, { 'a|solo|夜': 99 });
  assert.deepEqual(S.seasonSummaries['2026-winter'].tracks, { 'a|solo|夜': 3, 'a|pair|': 1 });
  assert.equal(await rekeySavedHistory(), false, 'once only');
});

test('"Keep for…" moves from the typed title to the album key', async () => {
  S.tracks = [song('Night Garden', 'Moth', 1, 'A')];
  S.albumKeptFor = { 'Night Garden': 'night' };
  await rekeySavedHistory();
  assert.deepEqual(S.albumKeptFor, { 'night garden': 'night' });
});

test("correcting a split record's artist keeps its key", async () => {
  S.tracks = [...record('Live', 'First', 3, 'F'), ...record('Live', 'Secnod', 3, 'S')];
  await refreshAlbumSplits();
  carryAlbumSplit('live', 'secnod', 'second');
  S.tracks.slice(3).forEach(t => { t.tags.albumArtist = 'Second'; });
  await refreshAlbumSplits();
  assert.deepEqual(keys(), ['live', 'live|secnod']);
});

test('search tells letters of any alphabet apart', () => {
  assert.ok(searchKey('風の歌 (Live)').includes(searchKey(' 風 ')));
  assert.ok(!searchKey('Purple Rain').includes(searchKey('風')));
  assert.ok(searchKey('Beyoncé').includes(searchKey('beyonce')));
  assert.ok(searchKey("What's Going On").includes(searchKey('what’s going')));
  assert.equal(searchKey('÷'), '÷');
});

test("another device's splits are only trusted as far as their shape", () => {
  assert.deepEqual(cleanAlbumSplits({ live: { a: '', b: 'b', c: 3, d: 'x|y' }, bad: 'no', worse: [1], none: {} }),
    { live: { a: '', b: 'b' } });
  assert.deepEqual(cleanAlbumSplits(undefined), {});
});
