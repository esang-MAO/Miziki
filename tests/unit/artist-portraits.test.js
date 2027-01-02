// AP1/AP2 (docs/82_ARTIST_PORTRAITS.md): a free photo opens an artist's
// page, and records on the Connected shelf get their covers.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  isMbid, portraitSources, wikidataImage, plainCredit, isWikimediaPicture, commonsPortrait,
  coverUrl, isArchiveHost, PORTRAIT_MIN,
} from '../../supabase/functions/_shared/mb-connections.js';
import {
  creditPage, creditLine, isSameArtist, portraitNow, loadPortrait, coverNow, loadCover, AT_ONCE, COVERS_KEPT,
} from '../../src/library/catalog-pictures.js';

const A = '11111111-1111-4111-8111-111111111111';
const url = (type, resource, more) => ({ type, url: { resource }, ...more });

test('AP1: MusicBrainz points to a Commons file, or to Wikidata', () => {
  assert.deepEqual(portraitSources({ relations: [
    url('official homepage', 'https://ines.example'),
    url('image', 'https://commons.wikimedia.org/wiki/File:Ines_Okafor-Vale_%282019%29.jpg'),
    url('wikidata', 'https://www.wikidata.org/wiki/Q12345'),
  ] }), { file: 'Ines Okafor-Vale (2019).jpg', wikidata: 'Q12345' });
  assert.deepEqual(portraitSources({ relations: [
    url('image', 'https://pictures.example/wiki/File:x.jpg'), url('wikidata', 'https://wikidata.org.example/wiki/Q1'),
    url('wikidata', 'https://www.wikidata.org/wiki/Q9', { ended: true }), url('image', 'nonsense'), { type: 'image' },
  ] }), { file: null, wikidata: null });
  assert.deepEqual(portraitSources(null), { file: null, wikidata: null });
});

test('AP1: Wikidata names the picture, a preferred one first', () => {
  const claim = (value, rank) => ({ rank, mainsnak: { datavalue: { value } } });
  assert.equal(wikidataImage({ claims: { P18: [claim('a.jpg', 'normal'), claim('b.jpg', 'preferred')] } }), 'b.jpg');
  assert.equal(wikidataImage({ claims: { P18: [claim('old.jpg', 'deprecated')] } }), null);
  assert.equal(wikidataImage({ claims: {} }), null);
  assert.equal(wikidataImage(null), null);
});

test('AP1: a credit is words only', () => {
  assert.equal(plainCredit('<a href="//x" title="User:J">Jane &amp; Co.</a>'), 'Jane & Co.');
  assert.equal(plainCredit('<<b>script>alert(1)<</b>/script> J&#248;rn &#x1F3B6;&#0;'), 'alert(1) Jørn 🎶');
  assert.equal(plainCredit('x'.repeat(300)).length, 120);
  assert.equal(plainCredit(null), '');
});

const info = (over, meta) => ({ query: { pages: [{ imageinfo: [{
  mime: 'image/jpeg', width: 2000, url: 'https://upload.wikimedia.org/o.jpg', thumburl: 'https://upload.wikimedia.org/t/960px-o.jpg',
  descriptionurl: 'https://commons.wikimedia.org/wiki/File:O.jpg',
  extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: '<b>Jane Doe</b>' }, ...meta }, ...over,
}] }] } });

test('AP1: a photo is kept only with its licence and a page to credit', () => {
  assert.deepEqual(commonsPortrait(info()), {
    picture_url: 'https://upload.wikimedia.org/t/960px-o.jpg', page_url: 'https://commons.wikimedia.org/wiki/File:O.jpg',
    author: 'Jane Doe', licence: 'CC BY-SA 4.0' });
  assert.equal(commonsPortrait(info({}, { Artist: undefined })).author, null);
  assert.equal(commonsPortrait(info({}, { LicenseShortName: { value: '' } })), null);
  assert.equal(commonsPortrait(info({ descriptionurl: 'https://elsewhere.example/File:O.jpg' })), null);
  assert.equal(commonsPortrait(info({ thumburl: 'https://elsewhere.example/o.jpg' })), null);
  assert.equal(commonsPortrait(info({ mime: 'image/svg+xml' })), null, 'a logo is not a portrait');
  assert.equal(commonsPortrait(info({ width: PORTRAIT_MIN - 1 })), null);
  assert.equal(commonsPortrait({ query: { pages: [{ missing: true }] } }), null);
});

test('AP1/AP2: the server passes on pictures from two places only', () => {
  assert.ok(isWikimediaPicture('https://upload.wikimedia.org/x.jpg'));
  ['http://upload.wikimedia.org/x.jpg', 'https://upload.wikimedia.org.evil.example/x.jpg', 'https://a@upload.wikimedia.org/x', 'https://127.0.0.1/', '', null]
    .forEach(u => assert.equal(isWikimediaPicture(u), false, String(u)));
  assert.equal(coverUrl(A), 'https://coverartarchive.org/release-group/' + A + '/front-250');
  assert.equal(coverUrl('../../etc'), null);
  assert.ok(isArchiveHost('https://dn721.ca.archive.org/0/items/x.jpg') && isArchiveHost('https://coverartarchive.org/x'));
  ['https://notarchive.org/x', 'http://archive.org/x', 'https://archive.org.evil.example/'].forEach(u => assert.equal(isArchiveHost(u), false, u));
  assert.ok(isMbid(A) && !isMbid(A + 'x') && !isMbid(null));
});

test('AP1: the credit line and the page it opens', () => {
  assert.equal(creditLine({ author: 'Jane Doe', licence: 'CC BY-SA 4.0' }), 'Photo: Jane Doe, CC BY-SA 4.0, Wikimedia Commons');
  assert.equal(creditLine({ author: '', licence: 'Public domain' }), 'Photo: Public domain, Wikimedia Commons');
  assert.equal(creditPage('https://commons.wikimedia.org/wiki/File:O.jpg'), 'https://commons.wikimedia.org/wiki/File:O.jpg');
  ['javascript:alert(1)', 'https://commons.wikimedia.org.evil.example/x', null].forEach(u => assert.equal(creditPage(u), null));
});

test('AP1: the same name isn\'t enough, one of your records has to be theirs', () => {
  const theirs = [{ title: 'Paper Lanterns', type: 'album' }, { title: 'Small Rooms', type: 'ep' }];
  assert.ok(isSameArtist(theirs, ['Something Else', 'Paper Lanterns (Deluxe Edition)']));
  assert.equal(isSameArtist(theirs, ['Another Record']), false);
  assert.equal(isSameArtist(null, ['Paper Lanterns']), false);
  assert.equal(isSameArtist(theirs, []), false);
});

let made, dropped, asked;
const was = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
const blob = new Blob(['x']);
beforeEach(() => {
  made = 0; dropped = []; asked = [];
  URL.createObjectURL = () => 'blob:' + (++made);
  URL.revokeObjectURL = u => dropped.push(u);
});
afterEach(() => { URL.createObjectURL = was.create; URL.revokeObjectURL = was.revoke; delete globalThis.MizikiSocial; });
const social = over => { globalThis.MizikiSocial = {
  status: () => ({ enabled: true }),
  artistDiscography: async () => ({ ok: true, status: 'fresh', items: [{ title: 'Paper Lanterns', type: 'album' }] }),
  artistPortrait: async name => { asked.push(name); return { ok: true, status: 'fresh', portrait: { mbid: A, page_url: 'https://commons.wikimedia.org/wiki/File:O.jpg', author: 'Jane', licence: 'CC0' } }; },
  catalogPicture: async (kind, id) => { asked.push(kind + ':' + id); return { ok: true, blob }; },
  ...over,
}; };

test('AP1: a photo is asked for once, then it\'s there at once', async () => {
  social();
  assert.equal(portraitNow('Ines One'), null);
  const p = await loadPortrait('Ines One', ['Paper Lanterns']);
  assert.deepEqual(p, { src: 'blob:1', author: 'Jane', licence: 'CC0', page: 'https://commons.wikimedia.org/wiki/File:O.jpg' });
  assert.equal(portraitNow('ines one'), p);
  await loadPortrait('Ines One', ['Paper Lanterns']);
  assert.deepEqual(asked, ['Ines One', 'portrait:' + A]);
});

test('AP1: nobody else\'s photo, and none without a credit', async () => {
  social();
  assert.equal(await loadPortrait('Ines Two', ['Not Their Record']), null);
  assert.deepEqual(asked, ['Ines Two'], 'the picture itself is never fetched');
  social({ artistPortrait: async () => ({ ok: true, status: 'fresh', portrait: { mbid: A, page_url: 'https://evil.example/', licence: 'CC0' } }) });
  assert.equal(await loadPortrait('Ines Three', ['Paper Lanterns']), null);
});

test('AP1/AP2: not signed in, offline or not deployed is simply nothing', async () => {
  assert.equal(await loadPortrait('Ines Four', ['Paper Lanterns']), null);
  assert.equal(await loadCover('x1'), null);
  social({ artistPortrait: async () => ({ ok: false, error: {} }), catalogPicture: async () => { throw new Error('offline'); } });
  assert.equal(await loadPortrait('Ines Four', ['Paper Lanterns']), null);
  assert.equal(await loadCover('x1'), null);
  social();
  assert.equal(await loadCover('x1'), 'blob:1', 'and it is asked again later');
});

test('AP2: covers come a few at a time, once each, and rows you left are skipped', async () => {
  let now = 0, most = 0;
  social({ catalogPicture: async (kind, id) => { asked.push(id); most = Math.max(most, ++now); await new Promise(r => setTimeout(r, 1)); now--; return { ok: true, blob: id === 'none' ? null : blob }; } });
  const ids = ['c1', 'c2', 'c3', 'c4', 'c5', 'none'];
  await Promise.all([...ids.map(id => loadCover(id)), loadCover('gone', () => false)]);
  assert.equal(most, AT_ONCE);
  assert.deepEqual(asked, ids);
  assert.equal(await loadCover('none'), null);
  await loadCover('c1');
  assert.equal(asked.length, ids.length, 'a record with no cover isn\'t asked about twice');
  assert.ok(coverNow('c1') && !coverNow('none'));
});

test('AP2: the oldest covers are let go', async () => {
  social();
  for(let i = 0; i <= COVERS_KEPT; i++) await loadCover('k' + i);
  assert.equal(coverNow('k0'), null);
  assert.ok(dropped.length > 0 && coverNow('k' + COVERS_KEPT));
});
