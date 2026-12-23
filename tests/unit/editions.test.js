// MZF-1 rule 7 (docs/70_MIZIKI_FORMAT.md): new editions of a record you have.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../../src/state.js';
import { editionSongKey, isRemasterOf, findNewEditions, saveEditionAnswer, isNewEditionRecord, cleanAlbumEditions, NEW_EDITION_WINDOW_MS } from '../../src/library/editions.js';
import { editionSheetText } from '../../src/library/editions-ui.js';
import { albumKey, rawAlbumKey } from '../../src/library/album-key.js';
import { albumRecordParts } from '../../src/shell/ceremony-timing.js';

const mk = (id, album, title, duration, artist = 'Ade') => ({ id, duration, tags: { title, artist, albumArtist: artist, album }, details: {} });

beforeEach(() => { S.albumEditions = {}; S.albumSplits = {}; S.backupUpdatedAt = { albumEditions: {} }; });

test('a song is matched by its title with only a remaster note taken off', () => {
  assert.equal(editionSongKey('Lagos Rain (Remastered 2024)'), 'lagos rain');
  assert.equal(editionSongKey('Lagos Rain - 2024 Remaster'), 'lagos rain');
  assert.notEqual(editionSongKey('Lagos Rain (Club Mix)'), 'lagos rain', 'a remix is its own song');
});

test('a remaster says so in its title, or runs more than 2 seconds longer or shorter', () => {
  const mine = mk('m', 'A', 'Lagos Rain', 260);
  assert.equal(isRemasterOf(mk('f', 'B', 'Lagos Rain (Remastered)', 260), mine), true);
  assert.equal(isRemasterOf(mk('f', 'B', 'Lagos Rain', 263), mine), true);
  assert.equal(isRemasterOf(mk('f', 'B', 'Lagos Rain', 261.5), mine), false);
});

test('an import finds the record a deluxe is an edition of, and what joining would do', () => {
  const mine = [mk('m1', 'Golden Hour', 'Ocean Floor', 245), mk('m2', 'Golden Hour', 'Lagos Rain', 260)];
  const fresh = [mk('f1', 'Golden Hour (Deluxe)', 'Ocean Floor', 245), mk('f2', 'Golden Hour (Deluxe)', 'Lagos Rain (Remastered)', 260), mk('f3', 'Golden Hour (Deluxe)', 'Stay', 200)];
  const other = [mk('o1', 'Golden Hour (Deluxe)', 'Elsewhere', 200, 'Someone Else')];
  const tracks = [...mine, ...fresh];
  const before = new Set([rawAlbumKey(mine[0])]);
  const [plan] = findNewEditions(tracks, fresh, before);
  assert.equal(plan.baseKey, rawAlbumKey(mine[0]));
  assert.deepEqual(plan.added.map(t => t.id), ['f3']);
  assert.deepEqual(plan.copies.map(t => t.id), ['f1']);
  assert.deepEqual(plan.remasters.map(r => [r.fresh.id, r.mine.id]), [['f2', 'm2']]);
  assert.equal(plan.haveCount, 2);
  // another artist's album of the same name isn't an edition of yours
  assert.deepEqual(findNewEditions([...mine, ...other], other, before), []);
  // and an answer already saved is never asked again
  saveEditionAnswer(plan.key, '');
  assert.deepEqual(findNewEditions(tracks, fresh, before), []);
});

test('once added, the edition\'s songs are on your record, and its new songs go to the extras', () => {
  const list = [mk('m1', 'Golden Hour', 'One', 240), mk('m2', 'Golden Hour', 'Two', 240), mk('m3', 'Golden Hour', 'Three', 240),
    mk('m4', 'Golden Hour', 'Four', 240), mk('f1', 'Golden Hour (Deluxe)', 'Stay', 200), mk('f2', 'Golden Hour (Deluxe)', 'Two (Club Mix)', 370)];
  saveEditionAnswer(rawAlbumKey(list[4]), rawAlbumKey(list[0]));
  assert.equal(albumKey(list[4]), albumKey(list[0]));
  const parts = albumRecordParts(list.map((_t, i) => i), list);
  assert.deepEqual(parts, { main: [0, 1, 2, 3], extras: [4], versions: [5] }, 'the main LP is the record you had, so its sides don\'t move');
});

test('the record carries a New edition sticker for two weeks', () => {
  saveEditionAnswer('golden hour (deluxe)', 'golden hour', 1000);
  assert.equal(isNewEditionRecord('golden hour', 1000 + NEW_EDITION_WINDOW_MS - 1), true);
  assert.equal(isNewEditionRecord('golden hour', 1000 + NEW_EDITION_WINDOW_MS + 1), false);
  saveEditionAnswer('other (deluxe)', '', 1000);
  assert.equal(isNewEditionRecord('other', 1001), false, 'a kept-separate edition marks nothing');
});

test('a backed-up answer is checked on a pull', () => {
  assert.deepEqual(cleanAlbumEditions({ a: { base: 'b', at: 1 }, b: { base: 'c', at: 2 }, bad: { base: 3 }, self: { base: 'self', at: 1 }, x: 'y' }),
    { a: { base: 'c', at: 1 }, b: { base: 'c', at: 2 } });
});

test('the sheet says what joining does, in the words of the mockup', () => {
  const t = id => ({ id });
  assert.deepEqual(editionSheetText({ baseTitle: 'Golden Hour', title: 'Golden Hour (Deluxe)', artist: 'Ade', added: [1, 2, 3, 4, 5].map(t), copies: Array.from({length: 14}, (_, k) => t(k)), remasters: [] }), {
    title: 'A new edition of Golden Hour', sub: 'Golden Hour (Deluxe) · Ade',
    lines: ['5 new tracks, and the 14 songs you already have.', 'Your copies stay, along with your plays, wear and pressing.'],
  });
  const all = editionSheetText({ baseTitle: 'G', title: 'G (Deluxe)', artist: 'A', added: [t(1)], copies: [], remasters: [{}, {}] });
  assert.deepEqual(all.lines, ['1 new track, and the 2 songs you already have.', 'Its 2 songs are remasters and will replace yours. Your plays, wear and pressing stay.']);
});
