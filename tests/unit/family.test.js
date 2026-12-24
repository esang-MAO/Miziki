// TH7 (docs/71_THREADS.md): a song's family -- what the server reads from
// MusicBrainz, and the Family tab the credits page draws from it.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { songKey as serverKey, pickRecording, recordingQuery, familyFrom, performedWork, creditText, FAMILY_PER_REL }
  from '../../supabase/functions/_shared/mb-connections.js';

const src = p => new URL('../../src/' + p, import.meta.url).href;
function fakeEl(tag){
  const kids = [], attrs = {}, listeners = {};
  return {
    tagName: tag, textContent: '', className: '', type: '',
    setAttribute(k, v){ attrs[k] = v; }, getAttribute(k){ return attrs[k] ?? null; },
    addEventListener(t, fn){ listeners[t] = fn; }, _click(){ listeners.click && listeners.click({}); },
    appendChild(c){ kids.push(c); return c; },
    get children(){ return kids; },
  };
}
globalThis.document = { createElement: t => fakeEl(t), addEventListener(){} };
mock.module(src('util/dom.js'), { namedExports: {
  $(){ return fakeEl('div'); },
  el(tag, cls, text){ const e = fakeEl(tag); if(cls) e.className = cls; if(text !== undefined) e.textContent = text; return e; },
}});

const { S } = await import('../../src/state.js');
const { normKey } = await import('../../src/util/text.js');
const { songKey, familyLine, crateIndexFor, familyPane, loadFamily, familyFor, rememberFamily } = await import('../../src/library/family.js');

const tr = (title, artist, year) => ({ tags: { title, artist, albumArtist: artist, album: title }, details: { year } });
const texts = n => [n.textContent, ...n.children.flatMap(texts)];
const ac = (...names) => names.map((n, i) => ({ name: n, joinphrase: i < names.length - 1 ? ' feat. ' : '' }));
const rec = (id, title, artist, date) => ({ id, title, 'artist-credit': ac(artist), 'first-release-date': date });

beforeEach(() => {
  S.tracks = [tr('Harbour Lights', 'Ama Sefa', 2016), tr('Harbour Lights', 'Mira Osei feat. Kojo', 2022), tr('Tide', 'Ama Sefa', 2016)];
  delete globalThis.MizikiSocial;
});

test('server and client agree on a song\'s key', () => {
  assert.equal(serverKey('Ámá Sefa', 'Harbour Lights!'), 'ama sefa|harbour lights');
  assert.equal(songKey('Ámá Sefa', 'Harbour Lights!'), serverKey('Ámá Sefa', 'Harbour Lights!'));
  assert.equal(songKey('', 'x'), '');
  assert.equal(normKey('Harbour Lights!'), 'harbour lights');
});

test('pickRecording trusts only a near-certain exact match', () => {
  const hits = { recordings: [
    { id: 'r0', score: 100, title: 'Harbour Lights (Remix)', 'artist-credit': ac('Ama Sefa') },
    { id: 'r1', score: 80, title: 'Harbour Lights', 'artist-credit': ac('Ama Sefa') },
    { id: 'r2', score: 99, title: 'Harbour lights', 'artist-credit': ac('Ama Sefa', 'Kojo') },
  ] };
  assert.deepEqual(pickRecording(hits, 'Ama Sefa', 'Harbour Lights'), { mbid: 'r2' });
  assert.deepEqual(pickRecording(hits, 'Ama Sefa feat. Kojo', 'Harbour Lights'), { mbid: 'r2' });
  assert.equal(pickRecording(hits, 'Someone Else', 'Harbour Lights'), null);
  assert.equal(pickRecording(null, 'Ama Sefa', 'Harbour Lights'), null);
  assert.equal(recordingQuery('Ama "Sefa"', 'Lights'), 'recording:"Lights" AND artist:"Ama Sefa"');
  assert.equal(creditText(ac('A', 'B')), 'A feat. B');
});

test('familyFrom reads samples both ways, and covers through the work', () => {
  const me = { id: 'me', relations: [
    { type: 'samples material', 'target-type': 'recording', direction: 'forward', recording: rec('old', "Fishermen's Song", 'The Accra Six', '1973-05') },
    { type: 'samples material', 'target-type': 'recording', direction: 'backward', recording: rec('new', 'Lights Out', 'Dee Akin', '2024') },
    { type: 'performance', 'target-type': 'work', attributes: [], work: { id: 'w1' } },
  ] };
  const work = { relations: [
    { type: 'performance', 'target-type': 'recording', attributes: [], recording: { id: 'me', title: 'Harbour Lights' } },
    { type: 'performance', 'target-type': 'recording', attributes: ['cover'], recording: rec('cv', 'Harbour Lights', 'Mira Osei', '2022-01-01') },
    { type: 'performance', 'target-type': 'recording', attributes: ['live'], recording: rec('lv', 'Harbour Lights (Live)', 'Ama Sefa', '2018') },
  ] };
  assert.equal(performedWork(me), 'w1');
  assert.deepEqual(familyFrom(me, work), [
    { rel: 'samples', title: "Fishermen's Song", artist: 'The Accra Six', year: '1973' },
    { rel: 'sampled_by', title: 'Lights Out', artist: 'Dee Akin', year: '2024' },
    { rel: 'covered_by', title: 'Harbour Lights', artist: 'Mira Osei', year: '2022' },
  ]);
  // A cover's originals are the work's recordings that aren't covers.
  const cover = { id: 'cv', relations: [{ type: 'performance', 'target-type': 'work', attributes: ['cover'], work: { id: 'w1' } }] };
  const work2 = { relations: [
    { type: 'performance', 'target-type': 'recording', attributes: [], recording: rec('me', 'Harbour Lights', 'Ama Sefa', '2016') },
    { type: 'performance', 'target-type': 'recording', attributes: ['cover'], recording: rec('cv', 'Harbour Lights', 'Mira Osei', '2022') },
  ] };
  assert.deepEqual(familyFrom(cover, work2), [{ rel: 'cover_of', title: 'Harbour Lights', artist: 'Ama Sefa', year: '2016' }]);
  assert.deepEqual(familyFrom(me, null).map(x => x.rel), ['samples', 'sampled_by']);
  assert.deepEqual(familyFrom(null, null), []);
});

test('familyFrom keeps each kind to its cap and drops repeats', () => {
  const many = { id: 'me', relations: Array.from({ length: FAMILY_PER_REL + 3 }, (_, i) =>
    ({ type: 'samples material', 'target-type': 'recording', direction: 'backward', recording: rec('s' + i, 'Song ' + (i % (FAMILY_PER_REL + 1)), 'X', '') })) };
  const got = familyFrom(many, null);
  assert.equal(got.length, FAMILY_PER_REL);
  assert.equal(new Set(got.map(x => x.title)).size, got.length);
});

test('familyLine puts earlier relatives above the song and later ones below, by year', () => {
  const line = familyLine([
    { rel: 'covered_by', title: 'B', artist: 'Y', year: '2022' },
    { rel: 'sampled_by', title: 'A', artist: 'X', year: '2019' },
    { rel: 'samples', title: 'C', artist: 'Z', year: '1973' },
    { rel: 'unknown', title: 'D' },
  ]);
  assert.deepEqual(line.earlier.map(x => [x.title, x.arrow]), [['C', 'sampled in']]);
  assert.deepEqual(line.later.map(x => [x.title, x.arrow]), [['A', 'sampled in'], ['B', 'covered by']]);
  assert.deepEqual(familyLine(null), { earlier: [], later: [] });
});

test('crateIndexFor finds a relative you own, with or without a featured name', () => {
  assert.equal(crateIndexFor({ title: 'Harbour Lights', artist: 'Mira Osei' }), 1);
  assert.equal(crateIndexFor({ title: 'harbour lights', artist: 'Mira Osei feat. Kojo' }), 1);
  assert.equal(crateIndexFor({ title: 'Harbour Lights', artist: 'Dee Akin' }), -1);
  assert.equal(crateIndexFor({ title: '', artist: 'Ama Sefa' }), -1);
});

test('familyPane: the song in the middle, owned relatives play, others are looked up on tap', () => {
  const played = [], found = [];
  const pane = familyPane(S.tracks[0], [
    { rel: 'samples', title: "Fishermen's Song", artist: 'The Accra Six', year: '1973' },
    { rel: 'covered_by', title: 'Harbour Lights', artist: 'Mira Osei', year: '2022' },
  ], { play: i => played.push(i), find: it => found.push(it.title) });
  const kids = pane.children;
  assert.deepEqual(kids.map(k => k.className), ['family-node', 'family-arrow', 'family-node family-me', 'family-arrow', 'family-node']);
  assert.ok(texts(kids[2]).includes('Ama Sefa \u00b7 2016'));
  assert.equal(kids[1].textContent, 'sampled in');
  const find = kids[0].children.find(c => c.className === 'family-act');
  find._click();
  assert.deepEqual(found, ["Fishermen's Song"]);
  const own = kids[4].children.find(c => c.className === 'family-act family-own');
  assert.equal(own.textContent, 'In your crate \u00b7 Play');
  own._click();
  assert.deepEqual(played, [1]);
  assert.equal(familyPane(S.tracks[0], [], {}), null);
});

test('loadFamily asks the shared cache once per song, and stays quiet when it can\'t', async () => {
  assert.equal(await loadFamily(S.tracks[2]), null);
  const calls = [];
  globalThis.MizikiSocial = {
    status: () => ({ enabled: true }),
    recordingFamily: async (artist, title, key) => { calls.push([artist, title, key]); return { ok: true, status: 'fresh', items: [{ rel: 'samples', title: 'Old', artist: 'O', year: '1970' }] }; },
  };
  const t = S.tracks[2];
  const [a, b] = await Promise.all([loadFamily(t), loadFamily(t)]);
  assert.equal(a, b);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ['Ama Sefa', 'Tide', 'ama sefa|tide']);
  assert.deepEqual(familyFor(t), a);
  await loadFamily(t);
  assert.equal(calls.length, 1);
  // A miss is remembered as no relatives.
  globalThis.MizikiSocial.recordingFamily = async () => ({ ok: true, status: 'nomatch', items: [] });
  assert.deepEqual(await loadFamily(tr('Gone', 'Nobody')), []);
  rememberFamily('Ama Sefa', 'Harbour Lights', [{ rel: 'samples', title: 'X' }]);
  assert.equal(familyFor(S.tracks[0]).length, 1);
});
