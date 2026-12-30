// SV2, SV3 (docs/78_SEASON_VIDEOS.md): the season's and the year's share
// videos -- what goes in them, their timing and where things sit. The frames themselves are checked by
// eye.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.module(new URL('../../src/ui/wordmark.js', import.meta.url).href, { namedExports: { wordmarkMarkup: () => '<svg/>' } });
mock.module(new URL('../../src/ui/house-sleeve.js', import.meta.url).href, { namedExports: { houseSleeveKind(){}, buildHouseSleeve(){} } });

const { S } = await import('../../src/state.js');
const { seasonSpan, seasonShareData, yearShareData } = await import('../../src/profile/season-share.js');
const { seasonTiming, SEASON_LAYOUT, composeSeasonScene } = await import('../../src/share/season-scene.js');
const { grooveProgress, steadyPace } = await import('../../src/share/clip-parts.js');
const { sideTurns, yearTiming, YEAR_LAYOUT, JACKET, DISC_R, LEANING, composeYearScene } = await import('../../src/share/year-scene.js');
const { grooveLayout } = await import('../../src/profile/season-groove.js');

const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const rank = (counts, n) => Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, n);
const rankings = {
  topAlbums: (counts, n) => rank(counts, n).map(albumId => ({ albumId, count: counts[albumId] })),
  topSongs: (counts, n) => rank(counts, n).map(k => ({ trackKey: k, title: k.split('|')[2], artist: k.split('|')[0], count: counts[k] })),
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

  // the same season without the rush at the end
  const pace = steadyPace(firsts, length), share = [...Array(501)].map((_, i) => grooveProgress(firsts, length, pace(i / 500)));
  assert.ok(share.every((s, i) => !i || s >= share[i - 1]));
  assert.ok(Math.max(...share.map((s, i) => i ? s - share[i - 1] : 0)) <= length / 500 * 3.05, 'never past three times its steady speed');
  assert.equal(share[500], length);
  const even = steadyPace([10, 20, 30], 90);
  for(const x of [0, .25, .5, 1]) assert.ok(Math.abs(even(x) - x) < 1e-9, 'an ordinary season is even');
});

// ---- SV3: the year ----
const yearOf = (months, now) => {
  Object.assign(S, { playedThrough: Object.assign({}, ...months.map(([y, m, id], i) => entry(String(i), id, at(y, m, 10)))),
    albumDisplay: {}, albumPlayCountsByDay: { '2027-04-10': { b: 3 }, '2027-12-02': { z: 99 } },
    seasonSummaries: { '2026-winter': { albums: { a: 2 }, tracks: { 'x|a|one': 2 } }, '2027-spring': { albums: { a: 2 }, tracks: { 'x|a|one': 2, 'x|b|two': 3 } } }, profile: {} });
  return yearShareData(rankings, now);
};

test('yearShareData: December to November, one side a season, the year added up', () => {
  const y = yearOf([[2026, 11, 'old'], [2026, 12, 'a'], [2027, 4, 'b'], [2027, 7, 'c'], [2027, 11, 'a'], [2027, 12, 'new']], at(2027, 12, 20));
  assert.equal(y.title, '2027'); assert.equal(y.discs, 2);
  assert.deepEqual(y.seasons.map(s => [s.title, s.span]), [['Winter', 'Dec to Feb'], ['Spring', 'Mar to May'], ['Summer', 'Jun to Aug'], ['Autumn', 'Sep to Nov']]);
  assert.deepEqual(y.records.map(r => r.albumId), ['a', 'b', 'c'], 'neither the autumn before nor the winter after');
  assert.equal(y.topAlbum.albumId, 'a', '2 and 2 beat 3');
  assert.equal(y.topSong.name, 'one');
  assert.deepEqual(y.songKeys, ['x|a|one', 'x|b|two']);
  assert.deepEqual(y.seasons.map(s => s.songKeys), [['x|a|one'], ['x|b|two', 'x|a|one'], [], []]);
});

test('yearShareData: only in the winter after, and only for two seasons or more', () => {
  const months = [[2027, 4, 'b'], [2027, 11, 'a']];
  assert.equal(yearOf(months, at(2028, 2, 28)).title, '2027');
  assert.equal(yearOf(months, at(2028, 2, 28)).discs, 1);
  assert.equal(yearOf(months, at(2028, 3, 1)), null);
  assert.equal(yearOf(months, at(2027, 11, 30)), null, 'not before the year is over');
  assert.equal(yearOf([[2027, 11, 'a']], at(2027, 12, 1)), null, 'one season is a season video');
});

test('yearTiming: pull, side, flip, side, back, for each record, and always under a minute', () => {
  const full = yearTiming([5.4, 5.4, 5.4, 5.4]);
  assert.deepEqual(full.steps.map(s => s.what), ['arrive', 'hold', 'pull', 'play', 'flip', 'play', 'back', 'pull', 'play', 'flip', 'play', 'back', 'lean', 'close']);
  assert.ok(full.seconds < 60, String(full.seconds));
  const starts = what => full.steps.filter(s => s.what === what).map(s => s.at);
  assert.deepEqual(full.cuts, [0, starts('flip')[0], starts('back')[0], starts('flip')[1]], 'a side’s own song comes in as it turns up');
  assert.deepEqual(yearTiming([5.4, 2, 2]).steps.map(s => s.what).slice(7), ['pull', 'play', 'back', 'lean', 'close'], 'nothing on the back of an odd one out');
  assert.deepEqual(sideTurns([[1, 1], [1], [1, 1, 1, 1]].map(l => ({ entries: l.map(() => ({ whole: true })) }))), [2.7, 2, 5.4]);
});

test('YEAR_LAYOUT: nothing on the card touches anything else', () => {
  for(const [shape, L] of Object.entries(YEAR_LAYOUT)){
    const half = JACKET / 2 * L.size;
    assert.ok(L.cx - half >= 95 && L.cx + half <= 985, shape + ': the jacket keeps to the margins');
    assert.ok(L.cy - DISC_R * L.size > L.headY + 20, shape + ': the record clears the season');
    assert.ok(L.coverY > L.cy + DISC_R * L.size + 20, shape + ': and the one that is on');
    assert.ok(L.coverY + L.coverPx < L.lineY, shape + ': above the footer');
    assert.ok(L.topY - L.topLabelPx * .8 > L.leanY + half * LEANING + 10, shape + ': the closing lines clear the jacket');
    assert.ok(L.rowY > L.topY + L.topArtistDy + L.topArtistPx * .3, shape + ': the covers clear the artist');
    assert.ok(L.rowY + L.rows * (L.rowMax + 10) < L.lineY, shape + ': and the footer');
  }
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
  const ctx = () => new Proxy({ createImageData: null, measureText: t => ({ width: String(t).length * 10 }), createLinearGradient: () => ({ addColorStop(){} }), createConicGradient: () => ({ addColorStop(){} }) }, {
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

  said.clear();
  const season = title => ({ title, span: 'Jun to Aug', entries, records: data.records });
  for(const names of [['Winter', 'Spring', 'Summer', 'Autumn'], ['Spring', 'Summer', 'Autumn'], ['Summer', 'Autumn']]){
    const year = Object.assign({}, data, { title: '2027', discs: Math.ceil(names.length / 2), seasons: names.map(season) });
    for(const format of ['story', 'square']){
      const clip = await composeYearScene({ format, data: year });
      for(let ms = 0; ms <= clip.stillAt; ms += 250) clip.draw(ctx(), ms);
      clip.draw(ctx(), 0);
    }
  }
  ['Winter', 'Side D', 'Four seasons on two records', 'Three seasons on two records', 'Two seasons on one record', 'High', 'Zed'].forEach(s => assert.ok(said.has(s), s));
  assert.deepEqual([...said].filter(s => /\d/.test(s)), ['2027']);
});
