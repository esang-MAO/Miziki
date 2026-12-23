// MZF-1 rule 6 (docs/70_MIZIKI_FORMAT.md): the singles pocket.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../../src/state.js';
import { albumSingles, singleOrderText, isSingleOf, isSingleCopyOf, SINGLE_MAX_TRACKS } from '../../src/library/singles.js';

const mk = (album, title, addedAt, artist = 'Ade', duration = 240) => ({ id: album + '/' + title, duration, addedAt, tags: { title, artist, albumArtist: artist, album } });

beforeEach(() => { S.albumSplits = {}; S.albumEditions = {}; });

test('a record named for one of an album\'s songs is a single of it', () => {
  assert.equal(isSingleOf('Ocean Floor - Single', 'Ocean Floor'), true);
  assert.equal(isSingleOf('Ocean Floor', 'Ocean Floor'), true);
  assert.equal(isSingleOf('Lagos Rain (Radio Edit) - EP', 'Lagos Rain'), true);
  assert.equal(isSingleOf('Paper Moons', 'Ocean Floor'), false);
});

test('the pocket holds the singles you own, first added first, by the same artist only', () => {
  S.tracks = [
    mk('Golden Hour', 'Ocean Floor', 50), mk('Golden Hour', 'Lagos Rain', 50), mk('Golden Hour', 'Satellites', 50),
    mk('Lagos Rain - Single', 'Lagos Rain', 20), mk('Lagos Rain - Single', 'Lagos Rain (Club Mix)', 20),
    mk('Ocean Floor - Single', 'Ocean Floor', 10),
    mk('Satellites', 'Satellites', 5, 'Someone Else'),
    mk('Unknown Album', 'Satellites', 1),
  ];
  const singles = albumSingles('golden hour', [0, 1, 2]);
  assert.deepEqual(singles.map(s => [s.title, s.song, s.order, s.idx.length]), [
    ['Ocean Floor - Single', 'Ocean Floor', 1, 1],
    ['Lagos Rain - Single', 'Lagos Rain', 2, 2],
  ]);
});

test('a record of more than four songs is never a single', () => {
  S.tracks = [mk('Golden Hour', 'Ocean Floor', 50)];
  for(let k = 0; k <= SINGLE_MAX_TRACKS; k++) S.tracks.push(mk('Ocean Floor', 'Song ' + k, 10));
  assert.deepEqual(albumSingles('golden hour', [0]), []);
});

test('singles show their order, never a date', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(singleOrderText),
    ['1st single', '2nd single', '3rd single', '4th single', '11th single', '12th single', '13th single', '21st single', '22nd single', '23rd single']);
});

test('the same recording on its single and its album is a copy, so the import asks once whether to keep both', () => {
  const albumCopy = mk('Golden Hour', 'Ocean Floor', 50, 'Ade', 245);
  assert.equal(isSingleCopyOf({ title: 'Ocean Floor', artist: 'Ade', album: 'Ocean Floor - Single' }, albumCopy, 246, 2), true);
  assert.equal(isSingleCopyOf({ title: 'Ocean Floor', artist: 'Ade', album: 'Ocean Floor - Single' }, albumCopy, 250, 2), false, 'a different edit is its own song');
  assert.equal(isSingleCopyOf({ title: 'Ocean Floor', artist: 'Ade', album: 'Paper Moons' }, albumCopy, 245, 2), false, 'neither record is a single of it');
  assert.equal(isSingleCopyOf({ title: 'Ocean Floor', artist: 'Ade', album: 'Golden Hour' }, albumCopy, 245, 2), false, 'the same record is left to the usual check');
});
