// TH1 (docs/71_THREADS.md): how records connect through the people on
// them, their label and their year.
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

// threads.js reads labelKeyFor/albumArtistFor/albumYearFor from
// crate/model.js: the same stubs crate-model.test.js uses to load it.
globalThis.window = { devicePixelRatio: 1 };
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, { namedExports: { queueSave(){} } });

const { S } = await import('../../src/state.js');
const { threadIndex, threadsForAlbum, threadPage, threadPageSub, creditPeople, followPicks, linkPaths,
  bothReason, roleGroup, labelRecordCount, yearRecordCount, _resetThreads } = await import('../../src/library/threads.js');

const details = (o = {}) => Object.assign({ composers: [], lyricists: [], producers: [], conductors: [], arrangers: [],
  engineers: [], mixers: [], remixers: [], performers: [], genre: '', year: 0, label: '' }, o);
const tr = (album, title, artist, d, extra = {}) => ({ id: album + '/' + title, duration: 200,
  tags: Object.assign({ album, title, artist, albumArtist: artist }, extra), details: details(d) });

function library(){
  S.tracks = [
    tr('Harbour Lights', 'Lanterns', 'Ama Sefa', { producers: ['Kojo Mensah'], composers: ['Ama Sefa'],
      performers: [{ name: 'Efe Ola', role: 'keys' }], mixers: ['Dee Akin'], label: 'Tidewater Records', year: 2016 }),
    tr('Harbour Lights', 'Tide', 'Ama Sefa', { producers: ['Kojo Mensah'], label: 'Tidewater Records', year: 2016 }),
    tr('Night Market', 'Stalls', 'Yaw Darko', { producers: ['Kojo Mensah'], performers: [{ name: 'Efe Ola', role: 'keys' }], year: 1999 }),
    tr('Blue Hour', 'Dusk', 'Mira Osei', { performers: [{ name: 'Efe Ola', role: 'vocals' }], label: 'Tidewater', year: 2016 }),
    tr('Coastline', 'Shore', 'Low Tide Band', { mixers: ['Dee Akin'], year: 2016 }),
    tr('Far Away', 'Alone', 'Nobody Shared', { producers: ['Someone Else'], year: 1980 }),
  ];
}

beforeEach(() => { S.albumSplits = {}; S.albumEditions = {}; S.albumLastPlayed = {}; _resetThreads(); library(); });

test('the index keeps each record\'s people, label and year', () => {
  const ix = threadIndex();
  const rec = ix.records.get('harbour lights');
  assert.equal(rec.artist, 'Ama Sefa');
  assert.equal(rec.year, 2016);
  assert.deepEqual([...rec.people.keys()].sort(), ['ama sefa', 'dee akin', 'efe ola', 'kojo mensah']);
  assert.equal(ix.labels.get('tidewater').records.size, 2, '"Tidewater Records" and "Tidewater" are one label');
  assert.equal(labelRecordCount('Tidewater'), 2);
  assert.equal(yearRecordCount(2016), 3);
});

test('gatefold threads: people first (producer, then players), the label and year kept, the artist left out', () => {
  const th = threadsForAlbum('harbour lights');
  assert.deepEqual(th.map(t => t.kind + ':' + t.name), ['person:Kojo Mensah', 'person:Efe Ola', 'label:Tidewater Records', 'year:2016']);
  assert.equal(th[0].sub, 'Producer here · on 1 more of your records');
  assert.equal(th[2].sub, 'The label on 1 more of your records');
  assert.equal(th[3].sub, '2 more of your records from the same year');
  assert.ok(!th.some(t => t.name === 'Ama Sefa'), 'the record\'s own artist is not a thread');
  assert.deepEqual(threadsForAlbum('far away'), [], 'nothing shared, no threads');
});

test('a person\'s page: their records oldest first, their roles, and who they worked with', () => {
  const page = threadPage('person', 'efe ola');
  assert.equal(page.title, 'Efe Ola');
  assert.deepEqual(page.records.map(r => r.album), ['Night Market', 'Blue Hour', 'Harbour Lights']);
  assert.deepEqual(page.roles, [{ role: 'keys', count: 2 }, { role: 'vocals', count: 1 }]);
  assert.deepEqual(page.workedWith.map(w => w.name), ['Ama Sefa', 'Mira Osei', 'Yaw Darko']);
  assert.deepEqual(page.records.map(r => r.songs.map(s => [S.tracks[s.idx].tags.title, s.roles.join()])), [[['Stalls', 'keys']], [['Dusk', 'vocals']], [['Lanterns', 'keys']]]);
  assert.equal(threadPageSub(threadPage('label', 'Tidewater')), 'The label on 2 of your records');
  assert.equal(threadPageSub(threadPage('year', '2016')), '3 of your records from 2016');
  assert.equal(threadPage('person', 'nobody'), null);
});

test('the credits page groups a song\'s people and counts their other records', () => {
  const groups = creditPeople(0);
  assert.deepEqual(groups.map(g => g.label), ['Made it', 'Played on it', 'Behind the board']);
  assert.deepEqual(groups[0].people.map(p => [p.name, p.others]), [['Kojo Mensah', 1], ['Ama Sefa', 0]]);
  assert.deepEqual(groups[1].people.map(p => [p.name, p.roles.join()]), [['Efe Ola', 'keys']]);
  assert.deepEqual(groups[2].people.map(p => [p.name, p.others]), [['Dee Akin', 1]]);
  assert.equal(roleGroup('mastering'), 'board');
  assert.equal(roleGroup('bass'), 'played');
});

test('follow a thread: one record per tie, closest first, never the one just played or one played lately', () => {
  const picks = followPicks('harbour lights', { rand: () => 0, now: 1e12 });
  assert.deepEqual(picks.map(p => [p.album, p.why]), [
    ['Night Market', 'Kojo Mensah produced both'],
    ['Blue Hour', 'Efe Ola is on both'],
    ['Coastline', 'Dee Akin mixed both'],
  ]);
  const later = followPicks('harbour lights', { rand: () => 0, now: 1e12, lastPlayed: { 'night market': 1e12 - 1000 } });
  assert.ok(!later.some(p => p.album === 'Night Market'), 'played an hour ago: not offered');
  assert.equal(bothReason('Efe Ola', new Set(['keys']), new Set(['keys'])), 'Efe Ola plays on both');
});

test('how they\'re linked: the shortest path through shared people, farthest artists first', () => {
  const links = linkPaths('Yaw Darko');
  assert.ok(links.length && links.length <= 3);
  const toMira = links.find(l => l.name === 'Mira Osei');
  assert.ok(toMira, 'Yaw Darko reaches Mira Osei through Efe Ola');
  assert.equal(toMira.steps, 2);
  assert.deepEqual(toMira.path.map(p => p.name), ['Yaw Darko', 'Efe Ola', 'Mira Osei']);
  assert.equal(toMira.path[1].line, 'Efe Ola, keys on Night Market');
  assert.equal(toMira.path[2].line, 'Blue Hour is Mira Osei\u2019s record');
  assert.ok(!links.some(l => l.name === 'Nobody Shared'), 'no shared people: no link');
  assert.deepEqual(linkPaths('Not Here'), []);
});

test('a featured artist with records of their own is a tie too', () => {
  S.tracks.push(tr('Harbour Lights', 'Dock (feat. Mira Osei)', 'Ama Sefa feat. Mira Osei', {}, { albumArtist: 'Ama Sefa' }));
  const people = creditPeople(S.tracks.length - 1);
  assert.deepEqual(people.map(g => g.people.map(p => p.name + ':' + p.roles.join())), [['Mira Osei:Featured']]);
  assert.equal(threadPage('person', 'Mira Osei').records.length, 1, 'a lead artist\'s own records are on their artist page, not here');
});

test('GC6: a person spelled two ways is one person across records, and the artist\'s full name is still the artist', () => {
  S.tracks[0].details.composers = ['Ama Sefa Boateng'];
  S.tracks[0].details.performers = [{ name: 'Efe Tunde Ola', role: 'keys' }];
  S.tracks[1].details.performers = [{ name: 'Efe Ola', role: 'vocals' }];
  const page = threadPage('person', 'Efe Ola');
  assert.equal(page.title, 'Efe Tunde Ola');
  assert.deepEqual(page.records.map(r => [r.album, r.songs.length]), [['Night Market', 1], ['Blue Hour', 1], ['Harbour Lights', 2]]);
  const th = threadsForAlbum('harbour lights');
  assert.ok(!th.some(t => t.name.startsWith('Ama')), 'the record\'s own artist is not a thread');
  assert.ok(threadPage('person', 'Kojo Mensah').workedWith.some(w => w.name === 'Ama Sefa'), 'artists keep the name their page has');
  assert.deepEqual(linkPaths('Yaw Darko').find(l => l.name === 'Mira Osei').path.map(p => p.name), ['Yaw Darko', 'Efe Tunde Ola', 'Mira Osei']);
});

test('a retag is seen without being told', () => {
  threadsForAlbum('harbour lights');
  S.tracks[2].details.producers = ['Someone Else'];
  assert.deepEqual(threadsForAlbum('harbour lights').map(t => t.name).slice(0, 1), ['Efe Ola']);
});
