import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byName, trackSort, groupBy, allIdx, albumTracks, idOf, idxOf, mostPlayedTrackIdxFor, displayArtist, albumArtistNames, removeAlbumWarning } from '../../src/library/model.js';
import { S } from '../../src/state.js';

function track(id, overrides){
  return { id, tags: { disc: 1, track: 1, title: '', artist: '', album: '', ...overrides } };
}

test('byName compares case- and accent-insensitively, with natural number order', () => {
  assert.equal(byName('abba', 'ABBA'), 0);
  assert.equal(byName('café', 'cafe'), 0);
  assert.ok(byName('Track 2', 'Track 10') < 0);
  assert.ok(byName('Track 10', 'Track 2') > 0);
});

// Ken's 2026-11-10 call, resolving a judgment call flagged in LB7 (PR
// #436): the letter rail always shows "#" after "Z" (36A decision 6), so
// an unlettered name (digit-prefixed, or anything else letterKeyFor()
// (src/ui/letter-rail.js) buckets under '#') must sort after every
// lettered name here too, not before it the way plain localeCompare would.
test('byName: an unlettered ("#"-bucketed) name sorts after every lettered name', () => {
  assert.ok(byName('3 Doors Down', 'Air') > 0);
  assert.ok(byName('Air', '3 Doors Down') < 0);
  assert.ok(byName('Zeppelin', '3 Doors Down') < 0); // '#' sorts after Z, not before A
  assert.ok(byName('3 Doors Down', 'Zeppelin') > 0);
  const names = ['Zeppelin', '3 Doors Down', 'Air', '!!!', 'Beck'];
  assert.deepEqual(names.slice().sort(byName), ['Air', 'Beck', 'Zeppelin', '!!!', '3 Doors Down']);
});

test('byName: two unlettered names still sort naturally against each other', () => {
  assert.ok(byName('3 Doors Down', '10cc') < 0); // numeric:true keeps 3 < 10 within the '#' bucket
});

test('trackSort orders by disc, then track number, then title', () => {
  S.tracks = [
    track('a', { disc: 2, track: 1, title: 'Z' }),
    track('b', { disc: 1, track: 2, title: 'A' }),
    track('c', { disc: 1, track: 1, title: 'B' }),
    track('d', { disc: 1, track: 1, title: 'A' }),
  ];
  const order = [0,1,2,3].sort(trackSort);
  assert.deepEqual(order, [3,2,1,0]); // d (1,1,A) < c (1,1,B) < b (1,2,A) < a (2,1,Z)
});

test('groupBy groups by the given tag key without losing any track', () => {
  S.tracks = [
    track('a', { album: 'Beta' }),
    track('b', { album: 'Alpha' }),
    track('c', { album: 'Alpha' }),
  ];
  const groups = groupBy('album');
  assert.deepEqual(groups.map(([k]) => k), ['Alpha', 'Beta']); // sorted by byName
  const total = groups.reduce((n, [,idx]) => n + idx.length, 0);
  assert.equal(total, S.tracks.length);
  const alpha = groups.find(([k]) => k === 'Alpha')[1];
  assert.deepEqual(alpha.slice().sort(), [1,2]);
});

test('allIdx returns every track index in order', () => {
  S.tracks = [track('a'), track('b'), track('c')];
  assert.deepEqual(allIdx(), [0,1,2]);
});

test('albumTracks: auto mode sorts by trackSort (disc/track/title)', () => {
  S.tracks = [
    track('a', { album: 'X', disc: 1, track: 2, title: 'Second' }),
    track('b', { album: 'X', disc: 1, track: 1, title: 'First' }),
    track('c', { album: 'Y', disc: 1, track: 1, title: 'Other album' }),
  ];
  S.albumSort = {}; S.albumOrder = {};
  assert.deepEqual(albumTracks('X'), [1,0]);
});

test('albumTracks: title mode sorts by title via byName', () => {
  S.tracks = [
    track('a', { album: 'X', title: 'Zeta' }),
    track('b', { album: 'X', title: 'Alpha' }),
  ];
  S.albumSort = { X: 'title' }; S.albumOrder = {};
  assert.deepEqual(albumTracks('X'), [1,0]);
});

test('albumTracks: manual mode keeps saved order (by id) and appends newly added tracks', () => {
  S.tracks = [
    track('a', { album: 'X', disc: 1, track: 1, title: 'A' }),
    track('b', { album: 'X', disc: 1, track: 2, title: 'B' }),
  ];
  S.albumSort = { X: 'manual' };
  S.albumOrder = { X: ['b','a'] }; // saved order: b, a
  assert.deepEqual(albumTracks('X'), [1,0]);
  // a new track for the album appears without a saved position — gets appended
  S.tracks.push(track('c', { album: 'X', disc: 1, track: 3, title: 'C' }));
  assert.deepEqual(albumTracks('X'), [1,0,2]);
  assert.deepEqual(S.albumOrder.X, ['b','a','c']);
});

test('albumTracks: manual mode hides (not drops) an id no longer in the album', () => {
  S.tracks = [track('a', { album: 'X' })];
  S.albumSort = { X: 'manual' };
  // 'gone' isn't currently in the album (deleted, or forgotten and not yet
  // reconnected — F3 spec) — it stays in the saved order but is skipped
  // when resolving to indices for display
  S.albumOrder = { X: ['a', 'gone'] };
  assert.deepEqual(albumTracks('X'), [0]);
  assert.deepEqual(S.albumOrder.X, ['a', 'gone']); // the id itself survives, unpruned
});

test('idOf returns the track id at an index, or null out of range', () => {
  S.tracks = [track('a'), track('b')];
  assert.equal(idOf(0), 'a');
  assert.equal(idOf(1), 'b');
  assert.equal(idOf(5), null);
});

test('idxOf returns the index for a track id, or -1 if missing', () => {
  S.tracks = [track('a'), track('b')];
  assert.equal(idxOf('b'), 1);
  assert.equal(idxOf('nope'), -1);
});

// LB8 (docs/36A_LIBRARY_AND_LAUNCH.md decision 10): the Artists list's
// round photo is "the artist's most-played record's cover".
test('mostPlayedTrackIdxFor: the most full plays wins, ties go to the first-seen album', () => {
  const tracks = [
    track('a', { album: 'Low' }),
    track('b', { album: 'High' }),
    track('c', { album: 'High' }),
  ];
  // albumKeyFn receives the track (not the bare album name), same as the
  // real caller passing record-art/tiers.js's albumKey -- identity on the
  // album tag is enough for these tests, they don't need the real key.
  const albumKeyFn = t => t.tags.album;
  const counts = { Low: 1, High: 5 };
  assert.equal(mostPlayedTrackIdxFor([0,1,2], tracks, counts, albumKeyFn), 1, 'High has more plays');
});

test('mostPlayedTrackIdxFor: never played -- falls back to the first-seen album', () => {
  const tracks = [
    track('a', { album: 'Z' }),
    track('b', { album: 'A' }),
  ];
  const albumKeyFn = t => t.tags.album;
  assert.equal(mostPlayedTrackIdxFor([0,1], tracks, {}, albumKeyFn), 0, 'first-seen, not alphabetical');
});

test('mostPlayedTrackIdxFor: an empty idx list has no representative track', () => {
  assert.equal(mostPlayedTrackIdxFor([], [], {}, t => t.tags.album), null);
});

// LB8 decision 9: "every display of it is replaced" -- a real artist
// name passes through unchanged, parseTags' own 'Unknown Artist'
// fallback never reaches the listener as plain text.
test('displayArtist: hides the Unknown Artist fallback, passes a real name through', () => {
  assert.equal(displayArtist('Unknown Artist'), '');
  assert.equal(displayArtist('Alpha Lane'), 'Alpha Lane');
});

// Albums are told apart by title alone, so Remove album says whose songs
// it would take when that's more than one artist.
test('removeAlbumWarning names the artists only when there is more than one', () => {
  const tr = (artist, albumArtist, album) => ({ tags: { artist, albumArtist, album } });
  S.tracks = [tr('Band One', 'Band One', 'Greatest Hits'), tr('Band Two', '', 'Greatest Hits'),
    tr('band one', 'BAND ONE', 'Greatest Hits'), tr('Else', 'Else', 'Other')];
  assert.deepEqual(albumArtistNames('Greatest Hits'), ['Band One', 'Band Two']);
  assert.equal(removeAlbumWarning(albumArtistNames('Greatest Hits')),
    'This record holds songs by Band One and Band Two. All of them will be removed. ');
  assert.equal(removeAlbumWarning(['A', 'B', 'C', 'D', 'E']),
    'This record holds songs by A, B and 3 other artists. All of them will be removed. ');
  assert.equal(removeAlbumWarning(['A']), '');
  assert.equal(removeAlbumWarning([]), '');
});
