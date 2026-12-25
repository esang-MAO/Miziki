// TH2/TH4/TH5/TH9 (docs/71_THREADS.md): the screens drawn from library/threads.js.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const src = p => new URL('../../src/' + p, import.meta.url).href;
function fakeEl(tag){
  const kids = [], attrs = {}, listeners = {};
  const classes = new Set();
  return {
    tagName: tag, textContent: '', style: {}, dataset: {}, hidden: false, className: '',
    classList: { add(c){ classes.add(c); }, remove(c){ classes.delete(c); }, contains(c){ return classes.has(c); } },
    setAttribute(k, v){ attrs[k] = v; }, getAttribute(k){ return attrs[k] ?? null; },
    addEventListener(t, fn){ listeners[t] = fn; }, _click(){ listeners.click && listeners.click({}); },
    appendChild(c){ kids.push(c); return c; }, append(...cs){ kids.push(...cs); },
    replaceChildren(...cs){ kids.length = 0; kids.push(...cs); },
    get children(){ return kids; },
  };
}
const els = new Map();
globalThis.document = { createElement: t => fakeEl(t), addEventListener(){} };
globalThis.window = { devicePixelRatio: 1 };
mock.module(src('util/dom.js'), { namedExports: {
  $(sel){ if(!els.has(sel)) els.set(sel, fakeEl('div')); return els.get(sel); },
  el(tag, cls, text){ const e = fakeEl(tag); if(cls) e.className = cls; if(text !== undefined) e.textContent = text; return e; },
}});
mock.module(src('storage/meta.js'), { namedExports: { queueSave(){} } });

const { S } = await import('../../src/state.js');
const { _resetThreads } = await import('../../src/library/threads.js');
const { renderThreadPage, initialsOf, shuffledCopy } = await import('../../src/library/thread-page.js');
const { pathQueue, appendLinkedShelf } = await import('../../src/library/linked.js');
const { showFollowThread, hideFollowThread, setFollowOpener } = await import('../../src/shell/follow-thread.js');
const { appendGatefoldThreads } = await import('../../src/gatefold/threads.js');

const details = (o = {}) => Object.assign({ composers: [], lyricists: [], producers: [], conductors: [], arrangers: [],
  engineers: [], mixers: [], remixers: [], performers: [], genre: '', year: 0, label: '' }, o);
const tr = (album, title, artist, d) => ({ id: album + '/' + title, duration: 200,
  tags: { album, title, artist, albumArtist: artist }, details: details(d) });
const texts = n => [n.textContent, ...n.children.flatMap(texts)];

beforeEach(() => {
  S.albumSplits = {}; S.albumEditions = {}; S.albumLastPlayed = {}; _resetThreads(); els.clear();
  S.tracks = [
    tr('Harbour Lights', 'Lanterns', 'Ama Sefa', { producers: ['Kojo Mensah'], performers: [{ name: 'Efe Ola', role: 'keys' }], label: 'Tidewater', year: 2016 }),
    tr('Harbour Lights', 'Tide', 'Ama Sefa', { producers: ['Kojo Mensah'], label: 'Tidewater', year: 2016 }),
    tr('Night Market', 'Stalls', 'Yaw Darko', { producers: ['Kojo Mensah'], performers: [{ name: 'Efe Ola', role: 'keys' }], year: 1999 }),
    tr('Blue Hour', 'Dusk', 'Mira Osei', { performers: [{ name: 'Efe Ola', role: 'vocals' }], label: 'Tidewater', year: 2016 }),
  ];
});

const deps = () => {
  const calls = { queue: [], opened: [], names: [] };
  return { calls, d: {
    songRow: i => { const e = fakeEl('li'); e.textContent = S.tracks[i].tags.title; return e; },
    setQueue: (idx, pos, play) => calls.queue.push([idx, pos, play]),
    openName: n => calls.names.push(n), openRecord: row => calls.opened.push(row.album),
    thumbFor: () => '',
  } };
};

const { renderPersonPage, albumCreditLine } = await import('../../src/library/person-page.js');
const personPage = (name, d) => {
  const host = fakeEl('div');
  assert.equal(renderPersonPage(host, name, d), true);
  const kids = cls => host.children.filter(c => c.className === cls);
  return { host, kids, albums: () => kids('person-album').map(texts).map(t => t.filter(Boolean).slice(-4, -1)),
    songs: () => kids('tracklist person-songs').map(ul => ul.children.filter(li => !li.hidden).map(li => li.textContent)) };
};

test('GC8: a person\'s page has each album, oldest first, with only the songs that credit them under it', () => {
  const { calls, d } = deps();
  const page = personPage('Efe Ola', d);
  assert.ok(texts(page.host).includes('Credited on 3 songs, 3 albums'));
  assert.deepEqual(page.albums(), [['Night Market', 'Yaw Darko \u00b7 1999', 'Keys'], ['Blue Hour', 'Mira Osei \u00b7 2016', 'Vocals'],
    ['Harbour Lights', 'Ama Sefa \u00b7 2016', '1 of 2 songs \u00b7 keys']], 'a single needs no count');
  assert.deepEqual(page.songs(), [['Stalls'], ['Dusk'], ['Lanterns']], 'Tide doesn\'t credit them');
  page.kids('person-album')[0]._click();
  assert.deepEqual(calls.opened, ['Night Market']);
  const play = page.kids('thread-actions')[0].children[0];
  assert.equal(play.textContent, 'Play 3 songs');
  play._click();
  assert.deepEqual(calls.queue[0][0].map(i => S.tracks[i].tags.title), ['Stalls', 'Dusk', 'Lanterns']);
  assert.ok(page.host.children.indexOf(page.kids('thread-head')[0]) > page.host.children.indexOf(page.kids('tracklist person-songs')[2]), 'Worked with comes last');
  page.kids('thread-person')[0]._click();
  assert.deepEqual(calls.names, ['Ama Sefa']);
  assert.equal(renderPersonPage(fakeEl('div'), 'Nobody', d), false);
});

test('GC8: the job pills filter the songs, which are in the album\'s order and say which job when it varies', () => {
  const { d } = deps(), rows = [];
  d.songRow = (i, queue, opts) => { const e = fakeEl('li'); e.textContent = S.tracks[i].tags.title; rows.push([e.textContent, queue.length, opts]); return e; };
  S.tracks[0].tags.track = 5; S.tracks[1].tags.track = 2;
  S.tracks[0].details.composers = ['Kojo Mensah'];
  const page = personPage('Kojo Mensah', d);
  assert.deepEqual(page.songs(), [['Stalls'], ['Tide', 'Lanterns']]);
  assert.deepEqual(rows, [['Stalls', 3, { track: 0, sub: '' }], ['Tide', 3, { track: 2, sub: 'Producer' }], ['Lanterns', 3, { track: 5, sub: 'Producer, composer' }]]);
  assert.deepEqual(page.albums()[1], ['Harbour Lights', 'Ama Sefa \u00b7 2016', 'Every song \u00b7 producer, composer']);
  const pills = page.kids('thread-chips')[0].children;
  assert.deepEqual(pills.map(p => p.textContent), ['All', 'Producer', 'Composer']);
  pills[2]._click();
  assert.deepEqual(page.songs(), [['Lanterns']]);
  assert.ok(texts(page.host).includes('Composer on 1 song, 1 album'));
  assert.equal(albumCreditLine([{ roles: ['MC'] }], 4), '1 of 4 songs \u00b7 MC');
});

test('GC8: an album with more than six credited songs shows five until its pill is tapped', () => {
  const { d } = deps();
  S.tracks = Array.from({ length: 8 }, (_, i) => tr('Long One', 's' + i, 'Ama Sefa', { producers: ['Kojo Mensah'] }));
  const page = personPage('Kojo Mensah', d);
  assert.equal(page.songs()[0].length, 5);
  const more = page.kids('credit-more')[0];
  assert.equal(more.textContent, 'Show all 8 songs');
  more._click();
  assert.equal(page.songs()[0].length, 8);
  assert.equal(more.textContent, 'Show fewer');
  S.tracks.length = 6;
  assert.equal(personPage('Kojo Mensah', d).kids('credit-more').length, 0, 'six fit');
});

test('TH2: a label\'s page lists its records and artists; an unknown thread draws nothing', () => {
  const host = fakeEl('div');
  const { d } = deps();
  assert.equal(renderThreadPage(host, 'label', 'Tidewater Records', d), true);
  const all = texts(host);
  assert.ok(all.includes('The label on 2 of your records'));
  assert.ok(all.includes('Artists') && all.includes('Ama Sefa') && all.includes('Mira Osei'));
  assert.equal(renderThreadPage(fakeEl('div'), 'label', 'Nobody', d), false);
  assert.equal(initialsOf('Kojo Mensah'), 'KM');
  assert.equal(initialsOf('.Paak'), 'P');
  assert.deepEqual(shuffledCopy([1, 2, 3], () => 0).sort(), [1, 2, 3]);
});

test('TH1: the gatefold lists threads that open their pages', () => {
  const host = fakeEl('div');
  const opened = [];
  appendGatefoldThreads(host, 'harbour lights', { openPerson: n => opened.push('person:' + n), openThread: (k, n) => opened.push(k + ':' + n), thumbFor: () => '' });
  assert.equal(host.children[0].textContent, 'THREADS IN YOUR CRATE');
  const rows = host.children[1].children;
  rows.forEach(r => r._click());
  assert.deepEqual(opened, ['person:Kojo Mensah', 'person:Efe Ola', 'label:Tidewater', 'year:2016']);
});

test('TH9: Linked to draws a path and plays the records along it', () => {
  const host = fakeEl('div');
  const { calls, d } = deps();
  appendLinkedShelf(host, 'Yaw Darko', { ...d, recordIdx: id => S.tracks.map((t, i) => i).filter(i => S.tracks[i].tags.album.toLowerCase() === id) });
  assert.equal(host.children[0].textContent, 'Linked to');
  const all = texts(host);
  assert.ok(all.includes('Kojo Mensah, producer on Night Market'), 'the first artist\'s path shows first');
  const play = host.children[1].children.find(c => c.className === 'cta ghost linked-play');
  play._click();
  assert.ok(calls.queue.length === 1 && calls.queue[0][0].length >= 1);
  assert.deepEqual(pathQueue({ path: [{ albumId: null }, { albumId: 'a' }, { albumId: 'a' }, { albumId: 'b' }] }, id => [id]), ['a', 'b']);
});

test('TH4: From here shows the records a finished record leads to, and hides on a tap', () => {
  const opened = [];
  setFollowOpener(p => opened.push(p.album));
  showFollowThread('harbour lights');
  const card = els.get('#followThread');
  assert.equal(card.hidden, false);
  const rows = els.get('#followThreadList').children;
  assert.ok(rows.length >= 1 && rows.length <= 3);
  rows[0]._click();
  assert.equal(card.hidden, true);
  assert.equal(opened.length, 1);
  showFollowThread('nothing here');
  assert.equal(card.hidden, true);
  hideFollowThread();
  assert.equal(card.hidden, true);
});

// GC2 (docs/72_GATEFOLD_CREDITS.md)
const { appendCreditGroups } = await import('../../src/library/credit-rows.js');
const { rolesLine } = await import('../../src/library/credit-roles.js');
const { albumCreditPeople } = await import('../../src/library/threads.js');
const { readFileSync } = await import('node:fs');

test('GC7: a record\'s credits list each person once in every group they have a job in, the record\'s own artist first', () => {
  S.tracks = [
    { id: '1', tags: { album: 'Tide', title: 'a', artist: 'Yaw', albumArtist: 'Yaw' }, details: { composers: ['Yaw & Abena'], performers: [{ name: 'Abena', role: 'bass' }, { name: 'Yaw', role: 'vocals' }] } },
    { id: '2', tags: { album: 'Tide', title: 'b', artist: 'Yaw', albumArtist: 'Yaw' }, details: { composers: ['Yaw', 'Kofi'], producers: ['Kofi'] } },
  ];
  const groups = albumCreditPeople('tide', [0, 1]);
  assert.deepEqual(groups.map(g => [g.label, g.people.map(p => p.name + ': ' + rolesLine(p.roles))]), [
    ['Made it', ['Yaw: Composer', 'Kofi: Producer, composer', 'Abena: Composer']],
    ['Played on it', ['Yaw: Vocals', 'Abena: Bass']],
  ]);
  assert.deepEqual(albumCreditPeople('nothing', []), []);
});

test('GC2: a long group shows six until Show all is tapped, and only where asked to fold', () => {
  const people = n => [{ label: 'Played on it', people: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, roles: ['bass'], others: i ? 0 : 2 })) }];
  const opened = [];
  const draw = (n, fold) => { const h = fakeEl('div'); appendCreditGroups(h, people(n), { open: x => opened.push(x), fold }); return h.children; };
  const kids = draw(13, true);
  const rows = kids.filter(c => c.className === 'credit-person'), more = kids.at(-1);
  assert.equal(rows.filter(r => !r.hidden).length, 6);
  assert.equal(more.textContent, 'Show all 13');
  more._click();
  assert.equal(rows.filter(r => !r.hidden).length, 13);
  assert.equal(more.textContent, 'Show fewer');
  more._click();
  assert.equal(rows.filter(r => !r.hidden).length, 6);
  rows[0]._click();
  assert.deepEqual(opened, ['P0']);
  assert.equal(draw(8, true).filter(c => c.className === 'credit-more').length, 0, 'eight fit');
  assert.equal(draw(13, false).filter(c => c.hidden).length, 0, 'the credits page shows everyone');
});

test('GC2: a hidden row really is hidden, and the gatefold has no role lists left', () => {
  const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.match(read('src/styles/37-threads.css'), /\.credit-person\[hidden\]\{display:none\}/);
  assert.doesNotMatch(read('src/gatefold/view.js') + read('src/styles/11-gatefold.css'), /gf-credit-row|gatefoldCreditLink/);
});

test('GC4 and GC7: Ken\'s record: everyone under what they did, not all as Performer', () => {
  const p = name => ({ name, role: '' });
  S.tracks = [{ id: '1', tags: { album: 'Big', title: 'a', artist: 'Kendrick Lamar', albumArtist: 'Kendrick Lamar' }, details: {
    lyricists: ['Daniel Tannenbaum, Jason Pounds'], composers: ['Duval Timothy & Sam Dew'],
    performers: [p('mainartist/Kendrick Lamar'), p('aandrcoordinator/Juanita "Niya" Morton'), p('additionalengineer/Sean Tallman'), p('additionalproducer/Beach Noise'),
      p('additionalproducer/Bekon'), p('additionalproducer/Duval Timothy'), p('backgroundvocalist/Bekon'), p('backgroundvocalist/Daniel Tannenbaum'),
      p('choirarranger/Denise Stoudmire'), p('coproducer/Baby Keem'), p('coproducer/J.LBS')] } }];
  const groups = albumCreditPeople('big', [0]);
  assert.deepEqual(groups.map(g => [g.label, g.people.map(x => x.name + ': ' + rolesLine(x.roles))]), [
    ['Made it', ['Baby Keem: Co-producer', 'Beach Noise: Additional producer', 'Bekon: Additional producer', 'Duval Timothy: Additional producer, composer',
      'J.LBS: Co-producer', 'Daniel Tannenbaum: Lyricist', 'Denise Stoudmire: Choir arranger', 'Jason Pounds: Lyricist', 'Sam Dew: Composer']],
    ['Played on it', ['Kendrick Lamar: Performer', 'Bekon: Background vocalist', 'Daniel Tannenbaum: Background vocalist']],
    ['Behind the board', ['Juanita "Niya" Morton: A&R coordinator', 'Sean Tallman: Additional engineer']],
  ]);
});

test('GC6: a person spelled two ways is one row under their full name, the record\'s artist included', () => {
  const p = name => ({ name, role: '' });
  const tags = { album: 'Big', title: 'a', artist: 'Kendrick Lamar', albumArtist: 'Kendrick Lamar' };
  S.tracks = [
    { id: '1', tags, details: { composers: ['Kendrick Lamar Duckworth & Duval Kojo Bankole Timothy'], performers: [p('mainartist/Kendrick Lamar'), p('additionalproducer/Duval Timothy')] } },
    { id: '2', tags: { ...tags, album: 'Other' }, details: { performers: [p('producer/Duval Timothy')] } },
  ];
  assert.deepEqual(albumCreditPeople('big', [0]).map(g => [g.label, g.people.map(x => x.name + ': ' + rolesLine(x.roles) + ' +' + x.others)]), [
    ['Made it', ['Kendrick Lamar Duckworth: Composer +0', 'Duval Kojo Bankole Timothy: Additional producer, composer +1']],
    ['Played on it', ['Kendrick Lamar Duckworth: Performer +0']],
  ]);
});
