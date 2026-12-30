// SV2 (docs/78_SEASON_VIDEOS.md): the season's share video -- what goes in
// it, its timing and where things sit. The frames themselves are checked by
// eye.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.module(new URL('../../src/ui/wordmark.js', import.meta.url).href, { namedExports: { wordmarkMarkup: () => '<svg/>' } });
mock.module(new URL('../../src/ui/house-sleeve.js', import.meta.url).href, { namedExports: { houseSleeveKind(){}, buildHouseSleeve(){} } });

const { S } = await import('../../src/state.js');
const { seasonSpan, seasonShareData } = await import('../../src/profile/season-share.js');
const { seasonTiming, grooveProgress, SEASON_LAYOUT, composeSeasonScene } = await import('../../src/share/season-scene.js');
const { grooveLayout } = await import('../../src/profile/season-groove.js');

const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const rank = (counts, n) => Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, n);
const rankings = {
  topAlbums: (counts, n) => rank(counts, n).map(albumId => ({ albumId, count: counts[albumId] })),
  topSongs: (counts, n) => rank(counts, n).map(k => ({ title: k.split('|')[2], artist: k.split('|')[0], count: counts[k] })),
};
const entry = (id, albumId, when, more) => ({ [id]: Object.assign({ id, albumId, side: 'A', whole: false, phase: 'night', at: when }, more) });

test('seasonSpan: the months a season covers, and only up to now while it is still going', () => {
  const span = (y1, m1, y2, m2, now) => seasonSpan(new Date(y1, m1 - 1, 1).getTime(), new Date(y2, m2 - 1, 1).getTime(), now);
  assert.equal(span(2026, 9, 2026, 12, at(2026, 12, 30)), 'Sep to Nov 2026');
  assert.equal(span(2026, 12, 2027, 3, at(2027, 5, 1)), 'Dec 2026 to Feb 2027');
  assert.equal(span(2026, 12, 2027, 3, at(2026, 12, 30)), 'Dec 2026');
  assert.equal(span(2026, 12, 2027, 3, at(2027, 1, 2)), 'Dec 2026 to Jan 2027');
});

test('seasonShareData: one calendar season, each record once in the order it came on, names without counts', () => {
  Object.assign(S, {
    playedThrough: { ...entry('1', 'b', at(2026, 9, 3)), ...entry('2', 'a', at(2026, 10, 3)), ...entry('3', 'b', at(2026, 11, 3)), ...entry('4', 'c', at(2026, 12, 3)) },
    albumDisplay: { a: { name: 'Alba', artist: 'Ann', art: 'a.jpg' }, b: { name: 'Bee', artist: 'Bo', art: null } },
    albumPlayCountsByDay: { '2026-10-03': { a: 9, b: 2 }, '2026-12-03': { c: 40 } },
    seasonSummaries: { '2026-autumn': { phases: {}, albums: { b: 8 }, tracks: { 'bo|bee|low': 2, 'ann|alba|high': 6 } } },
    profile: { name: 'Ken' },
  });
  const now = at(2026, 12, 30), d = seasonShareData(1, rankings, now);
  assert.equal(d.title, 'Autumn'); assert.equal(d.span, 'Sep to Nov 2026'); assert.equal(d.stem, 'autumn-2026');
  assert.deepEqual(d.entries.map(e => e.id), ['1', '2', '3']);
  assert.deepEqual(d.records.map(r => r.name), ['Bee', 'Alba']);
  assert.equal(d.topAlbum.name, 'Bee', 'the folded days and the day buckets together: 10 beats 9');
  assert.deepEqual(d.topSong, { name: 'high', artist: 'ann' });
  assert.ok(!JSON.stringify([d.records, d.topAlbum, d.topSong]).includes('count'));
  const winter = seasonShareData(0, rankings, now);
  assert.equal(winter.span, 'Dec 2026');
  assert.equal(winter.topSong, null, 'no songs counted that season, none named');
  assert.equal(winter.records[0].name, 'c', 'a record with no display saved still has a name');
  assert.equal(seasonShareData(2, rankings, now), null, 'nothing played through, nothing to share');
});

test('seasonTiming: about two thirds of a second each, never rushed, never endless', () => {
  assert.equal(seasonTiming(16).seconds, 15);
  assert.equal(seasonTiming(1).seconds, 10);
  assert.equal(seasonTiming(200).seconds, 30);
  for(let n = 1; n < 120; n++){ const t = seasonTiming(n); assert.ok(t.seconds >= t.stop + 3, 'time left for the closing frame'); }
});

test('grooveProgress: runs from nothing to the end, never backwards, and has reached a record before its turn', () => {
  // one record all season, then nine new ones in the last week
  const entries = [...Array(60).fill('x'), ...'abcdefghi'].map(albumId => ({ albumId, whole: true }));
  const layout = grooveLayout(entries), length = layout.at(-1).end, ids = [...new Set(entries.map(e => e.albumId))];
  const firsts = ids.map(id => layout[entries.findIndex(e => e.albumId === id)].end);
  assert.equal(grooveProgress(firsts, length, 0), 0);
  assert.equal(grooveProgress(firsts, length, 1), length);
  let last = 0;
  for(let i = 0; i <= 1000; i++){
    const k = i / 1000, s = grooveProgress(firsts, length, k), turn = Math.min(ids.length - 1, Math.floor(k * ids.length));
    assert.ok(s >= last && s <= length); last = s;
    if(turn) assert.ok(s >= firsts[turn] - 1e-6, 'record ' + turn + ' is on the groove when it shows');
  }
  assert.equal(grooveProgress([50], 50, .5), 25, 'a single record');
});

test('SEASON_LAYOUT: nothing on the card touches anything else', () => {
  for(const [shape, L] of Object.entries(SEASON_LAYOUT)){
    const title = L.titleY, top = L.cy - L.reach, bottom = L.cy + L.reach;
    assert.ok(top > title + 20, shape + ': the groove clears the title');
    assert.ok(L.cx - L.reach >= 96 && L.cx + L.reach <= 984, shape + ': and the margins');
    assert.ok(L.nameY - L.namePx * .95 > bottom, shape + ': the name clears the groove');
    assert.ok(L.nameY + L.artistDy + L.artistPx * .3 < L.lineY, shape + ': the artist clears the footer');
    assert.ok(L.topY - L.topLabelPx * .8 > bottom, shape + ': the closing lines clear the groove');
    assert.ok(L.topDy - L.topPx * .9 > 4 && L.topArtistDy - L.topDy > L.topArtistPx * .95, shape + ': and each other');
    const end = L.rowY === null ? L.topY + L.topArtistDy + L.topArtistPx * .3 : L.rowY + L.rowMax;
    if(L.rowY !== null) assert.ok(L.rowY > L.topY + L.topArtistDy + L.topArtistPx * .3, shape + ': the covers clear the artist');
    assert.ok(end < L.lineY, shape + ': all above the footer');
  }
});

test('composeSeasonScene: draws any moment, forwards and back, and says nothing with a number in it', async () => {
  const said = new Set();
  const ctx = () => new Proxy({ measureText: t => ({ width: String(t).length * 10 }), createLinearGradient: () => ({ addColorStop(){} }) }, {
    get(t, k){ if(k === 'fillText') return s => said.add(s); return k in t ? t[k] : () => {}; }, set(t, k, v){ t[k] = v; return true; } });
  globalThis.document = { fonts: { ready: Promise.resolve() }, createElement: () => ({ getContext: ctx }) };
  globalThis.Image = class { set src(_v){ queueMicrotask(() => this.onload()); } };
  const entries = [['a', true], ['b', false], ['a', false]].map(([albumId, whole], at) => ({ albumId, whole, phase: 'golden', at }));
  const data = { title: 'Autumn', span: 'Sep to Nov 2026', entries, ownerName: 'Ken', room: { id: 'walnut' },
    records: [{ albumId: 'a', name: 'Alba', artist: 'Ann', art: null }, { albumId: 'b', name: 'Bee', artist: 'Bo', art: null }],
    topAlbum: { albumId: 'z', name: 'Zed', artist: 'Zoe', art: null }, topSong: { name: 'High', artist: 'Ann' } };
  for(const format of ['story', 'square']){
    const clip = await composeSeasonScene({ format, data });
    assert.equal(clip.height, format === 'story' ? 1920 : 1080);
    for(const ms of [0, 1500, 4000, 7000, clip.stillAt, 2000, 0]) clip.draw(ctx(), ms);
  }
  ['Autumn', 'Alba', 'Bee', 'Most played song', 'High', 'Most played album', 'Zed'].forEach(s => assert.ok(said.has(s), s));
  assert.deepEqual([...said].filter(s => /\d/.test(s)), ['Sep to Nov 2026']);
});
