import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { normKey } from '../../src/util/text.js';
import {
  normName, pickArtist, roleFor, relatedFrom, urlsFrom, releaseGroupsFrom, connectionRows,
  genresOf, sharesGenre, bandmatesFrom, coCreditsFrom, pickRelated, onTracksByReleaseGroup,
  mainLabelsFrom, labelArtistsFrom, VARIOUS_ARTISTS, NO_LABEL,
  BUSY_RETRIES, BUSY_WAIT_MAX_MS, busyWaitMs, FRESH_DAYS, PARTIAL_REFRESH_DAYS, fetchedAtFor,
  stageNameFrom, legalNameQuery, LEGAL_BATCH,
} from '../../supabase/functions/_shared/mb-connections.js';

// connected.js's only wide import is credits.js (DOM, queue, routes...);
// the pure helpers under test never touch it, so it's stubbed outright.
mock.module('../../src/library/credits.js', { namedExports: {
  isLibraryArtist: () => false, openPersonOrArtist: () => {},
} });
// and meta.js (the save queue) pulls in storage; the view switch's save
// isn't exercised here.
mock.module('../../src/storage/meta.js', { namedExports: { queueSave: () => {} } });
const {
  connectedPreview, safeBuyUrl, connectedSplit, connectedPeople, labelGroups,
  connectedViewFor, albumSubText, personSubText,
} = await import('../../src/library/connected.js');

const ATCQ = '5fe65a8e-4f6b-4dc1-9d26-3a2e7ef3b8e5';
const QTIP = '11111111-1111-4111-8111-111111111111';
const PHIFE = '22222222-2222-4222-8222-222222222222';
const LUCY = '33333333-3333-4333-8333-333333333333';

test('normName matches the client normKey exactly (it is the shared cache key)', () => {
  ['A Tribe Called Quest', 'Beyoncé', '  Sigur Rós ', 'AC/DC', 'MF DOOM', 'Björk & Friends', '', null, 'Ünïcødé — ‘quotes’']
    .forEach(s => assert.equal(normName(s), normKey(s), JSON.stringify(s)));
});

test('pickArtist trusts only an exact, high-score name or alias match', () => {
  const search = { artists: [
    { id: 'x', name: 'A Tribe Called Quest Tribute', score: 100 },
    { id: ATCQ, name: 'A Tribe Called Quest', score: 100 },
  ] };
  assert.deepEqual(pickArtist(search, 'a tribe called quest'), { mbid: ATCQ, name: 'A Tribe Called Quest' });
  assert.equal(pickArtist({ artists: [{ id: ATCQ, name: 'A Tribe Called Quest', score: 80 }] }, 'A Tribe Called Quest'), null);
  assert.deepEqual(pickArtist({ artists: [{ id: ATCQ, name: 'A Tribe Called Quest', score: 99, aliases: [{ name: 'ATCQ' }] }] }, 'ATCQ'),
    { mbid: ATCQ, name: 'A Tribe Called Quest' });
  assert.equal(pickArtist({}, 'anything'), null);
  assert.equal(pickArtist({ artists: [] }, ''), null);
});

test('roleFor reads member-of-band direction from the page artist’s side', () => {
  const a = { id: QTIP, name: 'Q-Tip' };
  assert.equal(roleFor({ type: 'member of band', direction: 'backward', artist: a }), 'member');
  assert.equal(roleFor({ type: 'member of band', direction: 'forward', artist: a }), 'band');
  assert.equal(roleFor({ type: 'collaboration', direction: 'forward', artist: a }), 'collab');
  assert.equal(roleFor({ type: 'teacher', direction: 'forward', artist: a }), null);
  assert.equal(roleFor({ type: 'member of band', direction: 'backward' }), null);
});

test('relatedFrom dedupes, keeps the closer role, puts members first, and caps', () => {
  const lookup = { relations: [
    { type: 'collaboration', direction: 'forward', artist: { id: LUCY, name: 'Lucy Pearl' } },
    { type: 'member of band', direction: 'backward', artist: { id: PHIFE, name: 'Phife Dawg' } },
    { type: 'member of band', direction: 'backward', artist: { id: QTIP, name: 'Q-Tip' } },
    { type: 'collaboration', direction: 'forward', artist: { id: QTIP, name: 'Q-Tip' } },
    { type: 'bandcamp', url: { resource: 'https://x.bandcamp.com' } },
  ] };
  assert.deepEqual(relatedFrom(lookup).map(r => [r.name, r.role]),
    [['Phife Dawg', 'member'], ['Q-Tip', 'member'], ['Lucy Pearl', 'collab']]);
  assert.equal(relatedFrom(lookup, 2).length, 2);
  assert.deepEqual(relatedFrom({}), []);
});

test('urlsFrom keeps https Bandcamp/official links, Bandcamp first', () => {
  const urls = urlsFrom({ relations: [
    { type: 'official homepage', url: { resource: 'https://qtip.example' } },
    { type: 'bandcamp', url: { resource: 'https://qtip.bandcamp.com' } },
    { type: 'official homepage', url: { resource: 'http://insecure.example' } },
    { type: 'wikidata', url: { resource: 'https://www.wikidata.org/x' } },
    { type: 'bandcamp', url: { resource: 'javascript:alert(1)' } },
  ] });
  assert.deepEqual(urls, [
    { kind: 'bandcamp', url: 'https://qtip.bandcamp.com' },
    { kind: 'official', url: 'https://qtip.example' },
  ]);
});

test('releaseGroupsFrom keeps studio albums/EPs only, oldest first, capped', () => {
  const rgs = releaseGroupsFrom({ 'release-groups': [
    { id: 'c', title: 'The Renaissance', 'primary-type': 'Album', 'secondary-types': [], 'first-release-date': '2008-11-04' },
    { id: 'a', title: 'Amplified', 'primary-type': 'Album', 'secondary-types': [], 'first-release-date': '1999-11-30' },
    { id: 'l', title: 'Live at Somewhere', 'primary-type': 'Album', 'secondary-types': ['Live'], 'first-release-date': '2001' },
    { id: 's', title: 'Vivrant Thing', 'primary-type': 'Single', 'secondary-types': [], 'first-release-date': '1999' },
    { id: 'k', title: 'Kamaal the Abstract', 'primary-type': 'Album', 'secondary-types': [], 'first-release-date': '2009-09-15' },
    { id: 'u', title: 'Undated EP', 'primary-type': 'EP', 'secondary-types': [] },
  ] }, 3);
  assert.deepEqual(rgs.map(r => [r.title, r.year]), [['Amplified', 1999], ['The Renaissance', 2008], ['Kamaal the Abstract', 2009]]);
});

test('connectionRows ties each release group to the artist, via and buy link', () => {
  const rows = connectionRows(ATCQ, { mbid: QTIP, name: 'Q-Tip', role: 'member' }, {
    'release-groups': [{ id: 'a', title: 'Amplified', 'primary-type': 'Album', 'first-release-date': '1999' }],
    relations: [{ type: 'bandcamp', url: { resource: 'https://qtip.bandcamp.com' } }],
  });
  assert.deepEqual(rows, [{ artist_mbid: ATCQ, release_group_mbid: 'a', title: 'Amplified', year: 1999,
    via_mbid: QTIP, via_name: 'Q-Tip', role: 'member', buy_url: 'https://qtip.bandcamp.com',
    shared: null, on_tracks: null, label_name: null, label_rank: null, label_big: null, label_genre: null }]);
});

test('connectedPreview shows one record per related artist before a second', () => {
  const it = (via, title) => ({ via_mbid: via, title });
  const items = [it('q', 'Q1'), it('q', 'Q2'), it('q', 'Q3'), it('p', 'P1'), it('l', 'L1')];
  assert.deepEqual(connectedPreview(items).map(x => x.title), ['Q1', 'P1', 'L1', 'Q2']);
  assert.deepEqual(connectedPreview(items, 2).map(x => x.title), ['Q1', 'P1']);
  assert.deepEqual(connectedPreview([]), []);
  assert.deepEqual(connectedPreview(undefined), []);
});

test('safeBuyUrl only passes plain https links', () => {
  assert.equal(safeBuyUrl('https://qtip.bandcamp.com/album/x'), 'https://qtip.bandcamp.com/album/x');
  assert.equal(safeBuyUrl('http://x.example'), null);
  assert.equal(safeBuyUrl('javascript:alert(1)'), null);
  assert.equal(safeBuyUrl('https://x.example/"onmouseover=1'), null);
  assert.equal(safeBuyUrl(null), null);
});

// ---------------- bandmates, featured artists, labelmates ----------------

const SOUL = 'aaaaaaaa-0000-4000-8000-000000000001';
const KDOT = 'aaaaaaaa-0000-4000-8000-000000000002';
const SCHQ = 'aaaaaaaa-0000-4000-8000-000000000003';
const JROCK = 'aaaaaaaa-0000-4000-8000-000000000004';
const DANNY = 'aaaaaaaa-0000-4000-8000-000000000005';
const JHENE = 'aaaaaaaa-0000-4000-8000-000000000006';
const HIPPY = 'aaaaaaaa-0000-4000-8000-000000000007';
const credit = (...ids) => ids.map(id => ({ artist: { id, name: 'n' + id.slice(-1) } }));

test('genresOf takes the most-voted genres; sharesGenre checks the other artist\u2019s top five', () => {
  const soul = { genres: [{ name: 'Conscious Hip Hop', count: 2 }, { name: 'Hip Hop', count: 9 }, { name: 'jazz rap', count: 0 }] };
  assert.deepEqual(genresOf(soul, 3), ['hip hop', 'conscious hip hop']);
  assert.equal(sharesGenre({ genres: [{ name: 'west coast hip hop', count: 5 }, { name: 'hip hop', count: 3 }] }, ['hip hop']), true);
  assert.equal(sharesGenre({ genres: [{ name: 'r&b', count: 5 }] }, ['hip hop']), false);
  assert.equal(sharesGenre({ genres: [{ name: 'hip hop', count: 5 }] }, []), false);
});

test('bandmatesFrom lists a band\u2019s members minus the page artist', () => {
  const band = { relations: [
    { type: 'member of band', direction: 'backward', artist: { id: SOUL, name: 'Ab-Soul' } },
    { type: 'member of band', direction: 'backward', artist: { id: KDOT, name: 'Kendrick Lamar' } },
    { type: 'collaboration', direction: 'backward', artist: { id: DANNY, name: 'Danny Brown' } },
  ] };
  assert.deepEqual(bandmatesFrom(band, SOUL), [{ mbid: KDOT, name: 'Kendrick Lamar', role: 'bandmate' }]);
});

test('coCreditsFrom counts each recording once per artist, never the page artist or Various Artists', () => {
  const recs = { recordings: [
    { 'artist-credit': credit(SOUL, KDOT, KDOT) },
    { 'artist-credit': credit(SOUL, KDOT, DANNY) },
    { 'artist-credit': credit(VARIOUS_ARTISTS, SOUL) },
  ] };
  const co = coCreditsFrom(recs, SOUL);
  assert.equal(co.get(KDOT).count, 2);
  assert.equal(co.get(DANNY).count, 1);
  assert.equal(co.has(SOUL) || co.has(VARIOUS_ARTISTS), false);
});

test('pickRelated: close links first (bandmates by tracks together), then featured artists with two or more tracks', () => {
  const close = [{ mbid: HIPPY, name: 'Black Hippy', role: 'band' }];
  const bandmates = [
    { mbid: JROCK, name: 'Jay Rock', role: 'bandmate' },
    { mbid: KDOT, name: 'Kendrick Lamar', role: 'bandmate' },
    { mbid: SCHQ, name: 'ScHoolboy Q', role: 'bandmate' },
  ];
  const co = new Map([
    [KDOT, { mbid: KDOT, name: 'Kendrick Lamar', count: 9 }],
    [SCHQ, { mbid: SCHQ, name: 'ScHoolboy Q', count: 8 }],
    [JROCK, { mbid: JROCK, name: 'Jay Rock', count: 6 }],
    [DANNY, { mbid: DANNY, name: 'Danny Brown', count: 3 }],
    [JHENE, { mbid: JHENE, name: 'Jhen\u00e9 Aiko', count: 2 }],
    ['one-off', { mbid: 'one-off', name: 'Once', count: 1 }],
  ]);
  const got = pickRelated(close, bandmates, co, { max: 6, closeCap: 4 });
  assert.deepEqual(got.map(r => [r.name, r.role, r.shared]), [
    ['Black Hippy', 'band', 0], ['Kendrick Lamar', 'bandmate', 9], ['ScHoolboy Q', 'bandmate', 8], ['Jay Rock', 'bandmate', 6],
    ['Danny Brown', 'featured', 3], ['Jhen\u00e9 Aiko', 'featured', 2],
  ]);
  // with room to spare, featured artists fill it, but never past max
  assert.equal(pickRelated([], [], co, { max: 6, closeCap: 4 }).length, 5);
  assert.equal(pickRelated(close, bandmates, co, { max: 4, closeCap: 4 }).every(r => r.role !== 'featured'), true);
});

test('onTracksByReleaseGroup counts tracks crediting the page artist, the most any edition has', () => {
  const tracks = (...credits) => credits.map(c => ({ 'artist-credit': credit(...c) }));
  const rel = { releases: [
    { 'release-group': { id: 'rg1' }, media: [{ tracks: tracks([KDOT], [KDOT, SOUL], [KDOT]) }] },
    { 'release-group': { id: 'rg1' }, media: [{ tracks: tracks([KDOT, SOUL], [KDOT, SOUL]) }] },
    { 'release-group': { id: 'rg2' }, media: [{ tracks: [{ 'artist-credit': credit(KDOT), recording: { 'artist-credit': credit(KDOT, SOUL) } }] }] },
    { 'release-group': { id: 'rg3' }, media: [{ tracks: tracks([KDOT]) }] },
  ] };
  const m = onTracksByReleaseGroup(rel, SOUL);
  assert.equal(m.get('rg1'), 2);
  assert.equal(m.get('rg2'), 1);
  assert.equal(m.has('rg3'), false);
});

test('mainLabelsFrom: the label on most albums, plus a joint-deal partner on at least half; no-label, distributors and parents skipped', () => {
  const li = (id, name, type) => ({ label: { id, name, type } });
  const rel = (rg, ...labels) => ({ 'release-group': { id: rg }, 'label-info': labels });
  const own = { releases: [
    rel('a', li('tde', 'Top Dawg Entertainment', 'Original Production'), li('ig', 'Interscope Records', 'Original Production'), li('umg', 'UMG', 'Holding')),
    rel('a', li('tde', 'Top Dawg Entertainment')), // another edition of the same album counts once
    rel('b', li('tde', 'Top Dawg Entertainment'), li('ig', 'Interscope Records')),
    rel('c', li('tde', 'Top Dawg Entertainment'), li('dist', 'Some Distribution', 'Distributor')),
    rel('d', li(NO_LABEL, '[no label]')),
  ] };
  assert.deepEqual(mainLabelsFrom(own).map(l => [l.name, l.albums]), [['Top Dawg Entertainment', 3], ['Interscope Records', 2]]);
  // a second label on under half the albums isn't a joint deal
  const solo = { releases: [rel('a', li('tde', 'TDE'), li('x', 'X')), rel('b', li('tde', 'TDE')), rel('c', li('tde', 'TDE'))] };
  assert.deepEqual(mainLabelsFrom(solo).map(l => l.name), ['TDE']);
  assert.deepEqual(mainLabelsFrom({ releases: [rel('a')] }), []);
});

test('labelArtistsFrom counts a label\u2019s different artists and ranks the rest by albums', () => {
  const lb = { releases: [
    { 'artist-credit': credit(SOUL) }, { 'artist-credit': credit(KDOT) }, { 'artist-credit': credit(DANNY) },
    { 'artist-credit': credit(DANNY, JHENE) }, { 'artist-credit': credit(VARIOUS_ARTISTS) },
  ] };
  const info = labelArtistsFrom(lb, new Set([SOUL, KDOT]));
  assert.equal(info.artistCount, 4);
  assert.deepEqual(info.candidates.map(c => [c.mbid, c.albums]), [[DANNY, 2], [JHENE, 1]]);
});

test('connectionRows carries tracks together, the page artist\u2019s track count and the label', () => {
  const rows = connectionRows(SOUL,
    { mbid: JHENE, name: 'Jhen\u00e9 Aiko', role: 'labelmate', shared: 0, label: { name: 'Big Label', rank: 1, big: true, genre: 'hip hop' } },
    { 'release-groups': [{ id: 'r1', title: 'Sail Out', 'primary-type': 'EP', 'first-release-date': '2013' }] },
    3, new Map([['r1', 2]]));
  assert.deepEqual(rows[0], { artist_mbid: SOUL, release_group_mbid: 'r1', title: 'Sail Out', year: 2013,
    via_mbid: JHENE, via_name: 'Jhen\u00e9 Aiko', role: 'labelmate', buy_url: null,
    shared: null, on_tracks: 2, label_name: 'Big Label', label_rank: 1, label_big: true, label_genre: 'hip hop' });
});

// ---------------- the shelf's views ----------------

const it = (via, name, role, extra = {}) => ({ release_group_mbid: via + Math.random(), title: 't', year: 2011, via_mbid: via, via_name: name, role, ...extra });

test('connectedSplit keeps labelmates in their own view', () => {
  const items = [it('k', 'Kendrick', 'bandmate'), it('s', 'SZA', 'labelmate')];
  const s = connectedSplit(items);
  assert.deepEqual([s.related.length, s.labelmates.length], [1, 1]);
});

test('connectedPeople: one entry per artist, in server order, with record counts and tracks together', () => {
  const ppl = connectedPeople([it('k', 'Kendrick', 'bandmate', { shared: 9 }), it('k', 'Kendrick', 'bandmate', { shared: 9 }), it('d', 'Danny', 'featured', { shared: 3 })]);
  assert.deepEqual(ppl.map(p => [p.via_name, p.records, p.shared]), [['Kendrick', 2, 9], ['Danny', 1, 3]]);
  assert.equal(personSubText(ppl[0]), '9 tracks together · 2 records');
  assert.equal(personSubText({ ...ppl[1], records: 1, shared: 1 }), '1 track together · 1 record');
  assert.equal(personSubText({ role: 'labelmate', records: 3, shared: 0 }), '3 records');
  assert.equal(personSubText({ role: 'band', records: 2, shared: 0 }), '2 records');
});

test('labelGroups puts the smaller label first', () => {
  const g = labelGroups([
    it('y', 'YG', 'labelmate', { label_name: 'Interscope Records', label_rank: 1, label_big: true, label_genre: 'hip hop' }),
    it('s', 'SZA', 'labelmate', { label_name: 'Top Dawg Entertainment', label_rank: 0, label_big: false }),
  ]);
  assert.deepEqual(g.map(x => [x.name, x.big, x.people.length]), [['Top Dawg Entertainment', false, 1], ['Interscope Records', true, 1]]);
});

test('connectedViewFor keeps the remembered view when it has anything, else the first that does', () => {
  const both = { related: [1], labelmates: [1] }, onlyLabel = { related: [], labelmates: [1] }, noLabel = { related: [1], labelmates: [] };
  assert.equal(connectedViewFor('labelmates', both), 'labelmates');
  assert.equal(connectedViewFor('artists', both), 'artists');
  assert.equal(connectedViewFor('labelmates', noLabel), 'albums');
  assert.equal(connectedViewFor('albums', onlyLabel), 'labelmates');
  assert.equal(connectedViewFor('nonsense', both), 'albums');
});

test('albumSubText adds the page artist\u2019s track count only when they are on the record', () => {
  assert.equal(albumSubText({ year: 2011, on_tracks: 2 }, 'Ab-Soul'), ' · 2011 · Ab-Soul on 2 tracks');
  assert.equal(albumSubText({ year: 2013, on_tracks: 1 }, 'Ab-Soul'), ' · 2013 · Ab-Soul on 1 track');
  assert.equal(albumSubText({ year: 2012, on_tracks: null }, 'Ab-Soul'), ' · 2012');
  assert.equal(albumSubText({ year: null, on_tracks: 0 }, 'Ab-Soul'), '');
});


test('busyWaitMs honors Retry-After, else backs off 2s, 4s, 8s, within 1s..10s', () => {
  assert.equal(BUSY_RETRIES, 3);
  assert.equal(busyWaitMs(null, 0), 2000);
  assert.equal(busyWaitMs(null, 1), 4000);
  assert.equal(busyWaitMs(undefined, 2), 8000);
  assert.equal(busyWaitMs('', 3), BUSY_WAIT_MAX_MS, 'a blank header backs off, capped');
  assert.equal(busyWaitMs('3', 0), 3000, 'Retry-After in seconds wins');
  assert.equal(busyWaitMs('0', 2), 1000, 'never a hot loop');
  assert.equal(busyWaitMs('120', 0), BUSY_WAIT_MAX_MS, 'a long Retry-After is capped');
  assert.equal(busyWaitMs('Wed, 21 Oct 2015 07:28:00 GMT', 1), 4000, 'a date header falls back to the backoff');
});

test('fetchedAtFor: a full lookup is stamped now, a partial one goes stale the next day', () => {
  const now = Date.parse('2026-12-18T20:00:00Z');
  assert.equal(fetchedAtFor(false, now), '2026-12-18T20:00:00.000Z');
  const partial = Date.parse(fetchedAtFor(true, now));
  const day = 24 * 60 * 60 * 1000;
  assert.equal(now - partial, (FRESH_DAYS - PARTIAL_REFRESH_DAYS) * day);
  // Still fresh for the rest of today (the 30-day window), stale after one day.
  assert.ok(now - partial < FRESH_DAYS * day);
  assert.ok(now + PARTIAL_REFRESH_DAYS * day - partial >= FRESH_DAYS * day);
});

// LC1 (docs/64_CREDIT_LINKS.md): a credited legal name to the artist's
// stage name, from an alias search.
const legalHit = (id, name, aliases) => ({ id, name, score: 100, aliases });
test('LC1: stageNameFrom finds the one artist with that legal name', () => {
  const json = { artists: [
    legalHit('k1', 'Kendrick Lamar', [{ name: 'Kendrick Lamar Duckworth', type: 'Legal name' }, { name: 'K-Dot', type: 'Artist name' }]),
    legalHit('x1', 'Someone Else', [{ name: 'Kendrick Duckworth Jr', type: 'Legal name' }]),
  ] };
  assert.deepEqual(stageNameFrom(json, 'Kendrick Lamar Duckworth'), { mbid: 'k1', name: 'Kendrick Lamar' });
  assert.deepEqual(stageNameFrom(json, 'kendrick lamar duckworth'), { mbid: 'k1', name: 'Kendrick Lamar' });
});
test('LC1: stageNameFrom misses on another alias type, a shared legal name, or the stage name itself', () => {
  assert.equal(stageNameFrom({ artists: [legalHit('k1', 'Kendrick Lamar', [{ name: 'K-Dot', type: 'Artist name' }])] }, 'K-Dot'), null);
  const shared = { artists: [
    legalHit('a', 'One', [{ name: 'John Smith', type: 'Legal name' }]),
    legalHit('b', 'Two', [{ name: 'John Smith', type: 'Legal name' }]),
  ] };
  assert.equal(stageNameFrom(shared, 'John Smith'), null);
  assert.equal(stageNameFrom({ artists: [legalHit('c', 'Nina Simone', [{ name: 'Nina Simone', type: 'Legal name' }])] }, 'Nina Simone'), null);
  assert.equal(stageNameFrom(null, 'x'), null);
  assert.equal(stageNameFrom({ artists: [] }, ''), null);
});
test('LC1: legalNameQuery keeps the name one phrase', () => {
  assert.equal(legalNameQuery('Mark "Sounwave" Spears\\'), 'alias:"Mark Sounwave Spears"');
  assert.ok(LEGAL_BATCH >= 5 && LEGAL_BATCH <= 20);
});
