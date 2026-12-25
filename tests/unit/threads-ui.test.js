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

test('TH2: a person\'s page draws their records oldest first, plays only their songs, and filters by role', () => {
  const host = fakeEl('div');
  const { calls, d } = deps();
  assert.equal(renderThreadPage(host, 'person', 'Efe Ola', d), true);
  const all = texts(host);
  assert.ok(all.includes('keys on 2 of your records · vocals on 1'));
  const line = host.children.find(c => c.className === 'thread-line');
  assert.deepEqual(line.children.map(b => b.getAttribute('aria-label')),
    ['Night Market, Yaw Darko, 1999', 'Blue Hour, Mira Osei, 2016', 'Harbour Lights, Ama Sefa, 2016']);
  line.children[0]._click();
  assert.deepEqual(calls.opened, ['Night Market']);
  const play = host.children.find(c => c.className === 'thread-actions').children[0];
  play._click();
  assert.deepEqual(calls.queue[0][0].map(i => S.tracks[i].tags.title).sort(), ['Dusk', 'Lanterns', 'Stalls'], 'Tide doesn\'t credit them');
  const chips = host.children.find(c => c.className === 'thread-chips');
  chips.children[2]._click();   // vocals
  const line2 = host.children.find(c => c.className === 'thread-line');
  assert.equal(line2.children.length, 1);
});

test('TH2: a label\'s page lists its records and artists; an unknown thread draws nothing', () => {
  const host = fakeEl('div');
  const { d } = deps();
  assert.equal(renderThreadPage(host, 'label', 'Tidewater Records', d), true);
  const all = texts(host);
  assert.ok(all.includes('The label on 2 of your records'));
  assert.ok(all.includes('Artists') && all.includes('Ama Sefa') && all.includes('Mira Osei'));
  assert.equal(renderThreadPage(fakeEl('div'), 'person', 'Nobody', d), false);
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
const { appendCreditGroups, rolesLine } = await import('../../src/library/credit-rows.js');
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
