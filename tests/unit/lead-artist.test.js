// MZF-1 rule 9 (docs/70_MIZIKI_FORMAT.md): the lead artist. Ken, Dec 23:
// featured artists in the artist field made the artist list long.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../../src/state.js';
import { stripFeatured, leadsForRecord, groupByLeadArtist, leadArtistIdx, appearsOnIdx, creditedNames, leadArtistNamed } from '../../src/library/lead-artist.js';

const tr = (album, title, artist, albumArtist) => ({ id: album + '/' + title, duration: 200, tags: { album, title, artist, albumArtist: albumArtist || '' } });

beforeEach(() => { S.albumSplits = {}; S.albumEditions = {}; S.tracks = []; });

test('only a feat., ft. or featuring part comes off; group names stay whole', () => {
  assert.equal(stripFeatured('TiRon & Ayomari feat. Jeremih'), 'TiRon & Ayomari');
  assert.equal(stripFeatured('Ade ft. Bisi'), 'Ade');
  assert.equal(stripFeatured('Ade (featuring Bisi & Chidi)'), 'Ade');
  assert.equal(stripFeatured('Earth, Wind & Fire'), 'Earth, Wind & Fire');
  assert.equal(stripFeatured('Simon and Garfunkel'), 'Simon and Garfunkel');
  assert.equal(stripFeatured('Prince with The Revolution'), 'Prince with The Revolution');
});

test('the album artist leads; with none, the name every song starts with', () => {
  assert.deepEqual(leadsForRecord([{ artist: 'TiRon & Ayomari, Anderson .Paak', albumArtist: 'TiRon & Ayomari' }, { artist: 'TiRon & Ayomari', albumArtist: 'TiRon & Ayomari' }]),
    ['TiRon & Ayomari', 'TiRon & Ayomari']);
  assert.deepEqual(leadsForRecord([{ artist: 'TiRon & Ayomari' }, { artist: 'TiRon & Ayomari, Anderson .Paak' }, { artist: 'TiRon & Ayomari feat. Jeremih' }]),
    ['TiRon & Ayomari', 'TiRon & Ayomari', 'TiRon & Ayomari']);
  assert.deepEqual(leadsForRecord([{ artist: 'Earth, Wind & Fire' }, { artist: 'Earth, Wind & Fire' }]), ['Earth, Wind & Fire', 'Earth, Wind & Fire']);
  assert.deepEqual(leadsForRecord([{ artist: 'Ade' }, { artist: 'Bisi' }]), ['Ade', 'Bisi'], 'no shared name: each keeps its own');
  assert.deepEqual(leadsForRecord([{ artist: 'Ade feat. Bisi', albumArtist: 'Various Artists' }, { artist: 'Chidi', albumArtist: 'Various Artists' }]),
    ['Ade', 'Chidi'], 'a compilation keeps each song\'s artist');
  assert.deepEqual(leadsForRecord([{ artist: 'Ade' }, { artist: 'Adele' }]), ['Ade', 'Adele'], 'a longer name is not a feature');
});

test('the Artists list has one entry per lead, and a featured artist with records of their own gets Appears on', () => {
  S.tracks = [
    tr('A Sucker for Pumps', 'Jack Kerouac', 'TiRon & Ayomari', 'TiRon & Ayomari'),
    tr('A Sucker for Pumps', 'My Supernova (feat. Anderson .Paak)', 'TiRon & Ayomari, Anderson .Paak', 'TiRon & Ayomari'),
    tr('A Sucker for Pumps', 'Her Theme Song (feat. Jeremih)', 'TiRon & Ayomari feat. Jeremih', ''),
    tr('Malibu', 'The Bird', 'Anderson .Paak', 'Anderson .Paak'),
  ];
  assert.deepEqual(groupByLeadArtist().map(([a, idx]) => [a, idx.length]).sort(), [['Anderson .Paak', 1], ['TiRon & Ayomari', 3]]);
  assert.deepEqual(leadArtistIdx('TiRon & Ayomari'), [0, 1, 2]);
  assert.deepEqual(appearsOnIdx('Anderson .Paak'), [1]);
  assert.deepEqual(appearsOnIdx('Jeremih'), [2]);
  assert.ok(creditedNames(S.tracks[2], 'TiRon & Ayomari').has('jeremih'));
  assert.equal(leadArtistNamed('tiron & ayomari'), 'TiRon & Ayomari');
  assert.equal(leadArtistNamed('Jeremih'), null, 'no record of their own: no page');
});

test('a retag is seen without being told', () => {
  S.tracks = [tr('Solo', 'One', 'Ade feat. Bisi', '')];
  assert.deepEqual(groupByLeadArtist().map(g => g[0]), ['Ade']);
  S.tracks[0].tags.artist = 'Chidi';
  assert.deepEqual(groupByLeadArtist().map(g => g[0]), ['Chidi']);
});
