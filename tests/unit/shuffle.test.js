import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spreadShuffle, plainShuffle, shuffledSongs } from '../../src/player/shuffle.js';
import { S } from '../../src/state.js';

// FB1 (docs/81_FIVE_BOOKS.md): Shuffle keeps songs from one record apart.

function seeded(s){
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const list = (...records) => records.flatMap(([rec, by, n]) => Array.from({ length: n }, (_, i) => ({ id: rec + i, rec, by })));
const keys = { recordOf: x => x.rec, artistOf: x => x.by };
const same = (out, k) => out.filter((x, i) => i && x[k] === out[i - 1][k]).length;
const ids = a => a.map(x => x.id).sort();

test('an artist with four records: never two songs from one record in a row', () => {
  const songs = list(['a', 'M', 12], ['b', 'M', 12], ['c', 'M', 12], ['d', 'M', 12]);
  for(let n = 0; n < 300; n++){
    const out = spreadShuffle(songs, { ...keys, rand: seeded(n) });
    assert.deepEqual(ids(out), ids(songs));
    assert.equal(same(out, 'rec'), 0);
  }
});

test('a mixed list keeps records and artists apart', () => {
  const songs = list(['a', 'A', 3], ['b', 'B', 3], ['c', 'C', 3], ['d', 'C', 3], ['e', 'E', 3], ['f', 'F', 1]);
  for(let n = 0; n < 300; n++){
    const out = spreadShuffle(songs, { ...keys, rand: seeded(n) });
    assert.deepEqual(ids(out), ids(songs));
    assert.equal(same(out, 'rec'), 0);
    assert.equal(same(out, 'by'), 0);
  }
});

test('exactly half from one record still fits, and it never piles up at the end', () => {
  const songs = list(['a', 'A', 6], ['b', 'B', 2], ['c', 'C', 3]);
  for(let n = 0; n < 300; n++) assert.equal(same(spreadShuffle(songs, { ...keys, rand: seeded(n) }), 'rec'), 0);
});

test('one record, or mostly one, is a plain shuffle with every song in it', () => {
  const songs = list(['a', 'A', 9], ['b', 'B', 2]);
  const out = spreadShuffle(songs, { ...keys, rand: seeded(4) });
  assert.deepEqual(out.map(x => x.id), plainShuffle(songs, seeded(4)).map(x => x.id));
  assert.deepEqual(ids(out), ids(songs));
  assert.deepEqual(spreadShuffle([], keys), []);
  assert.equal(spreadShuffle(list(['a', 'A', 1]), keys).length, 1);
});

test('after the song that just played: not its record, and never the song itself', () => {
  const songs = list(['a', 'M', 4], ['b', 'M', 4], ['c', 'M', 4]);
  const one = list(['a', 'A', 5]);
  for(let n = 0; n < 300; n++){
    assert.notEqual(spreadShuffle(songs, { ...keys, after: songs[0], rand: seeded(n) })[0].rec, 'a');
    assert.notEqual(spreadShuffle(one, { ...keys, after: one[2], rand: seeded(n) })[0], one[2]);
  }
});

test('still random: every song gets its turn at the front', () => {
  const songs = list(['a', 'M', 3], ['b', 'M', 3], ['c', 'M', 3]), first = {};
  const rand = seeded(9);
  for(let n = 0; n < 4500; n++){ const id = spreadShuffle(songs, { ...keys, rand })[0].id; first[id] = (first[id] || 0) + 1; }
  songs.forEach(x => assert.ok(first[x.id] > 380 && first[x.id] < 620, x.id + ' ' + first[x.id]));
});

test('a 20,000-song library is quick', () => {
  const songs = Array.from({ length: 20000 }, (_, i) => ({ id: i, rec: i / 12 | 0, by: i / 40 | 0 }));
  const t0 = Date.now(), out = spreadShuffle(songs, { ...keys, rand: seeded(1) });
  assert.equal(new Set(out).size, 20000);
  assert.ok(Date.now() - t0 < 1000);
});

test('shuffledSongs reads the record and the artist from the tags, a featured guest aside', () => {
  const song = (title, artist, album) => ({ tags: { title, artist, album, albumArtist: '' } });
  S.tracks = [
    song('1', 'Ona', 'Foxglove'), song('2', 'Ona feat. Pell', 'Field Notes'), song('3', 'Ona', 'Field Notes'),
    song('4', 'Pell', 'Agate'), song('5', 'Dell', 'Dry'), song('6', 'Pell', 'Agate')
  ];
  const by = [0, 0, 0, 1, 2, 1];
  for(let n = 0; n < 200; n++){
    const out = shuffledSongs([0, 1, 2, 3, 4, 5], null, seeded(n));
    assert.deepEqual(out.slice().sort(), [0, 1, 2, 3, 4, 5]);
    assert.ok(out.every((x, i) => !i || by[x] !== by[out[i - 1]]), out.join());
  }
  S.tracks = [];
});
