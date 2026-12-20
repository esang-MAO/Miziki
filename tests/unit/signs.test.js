// PS2 (docs/59_PRESSINGS_250.md): the signs, earned by listening and
// picked by the album's release date.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { S } = await import('../../src/state.js');
const {
  SIGN_PLAYS_TO_EARN, constellationFor, animalFor, albumReleaseDate, signsForDate, signsEarned, albumSigns, ANIMALS,
} = await import('../../src/record-art/signs.js');
const { albumKey, selectTaoVariant, SIGN_IDS, VARIANT_DEFS } = await import('../../src/record-art/tiers.js');
const { parseReleaseDate } = await import('../../src/library/tags/details.js');

function track(album, details){ return { id: album, meta: { lossless: true, bits: 24, rate: 96000 }, tags: { album, artist: 'Artist', title: 'One' }, details }; }
function reset(tracks, counts, merged){
  Object.assign(S, { tracks, sessionCounts: counts || {}, mergedStats: merged || null });
}

test('PS2: twelve full play-throughs earn the signs', () => {
  assert.equal(SIGN_PLAYS_TO_EARN, 12);
});

test('PS2: the 26 signs are 12 constellations, 12 animals, Yin Yang and the Bagua', () => {
  assert.equal(SIGN_IDS.length, 26);
  const groups = {};
  for(const id of SIGN_IDS) groups[VARIANT_DEFS[id].group] = (groups[VARIANT_DEFS[id].group] || 0) + 1;
  assert.deepEqual(groups, { constellation: 12, animal: 12, tao: 2 });
  for(const a of ANIMALS) assert.ok(VARIANT_DEFS['year-' + a], a);
});

test('PS2: each date falls in its constellation, the edges included', () => {
  const cases = [
    [1, 19, 'capricornus'], [1, 20, 'aquarius'], [2, 18, 'aquarius'], [2, 19, 'pisces'],
    [3, 20, 'pisces'], [3, 21, 'aries'], [4, 19, 'aries'], [4, 20, 'taurus'], [5, 21, 'gemini'],
    [6, 21, 'cancer'], [7, 22, 'cancer'], [7, 23, 'leo'], [8, 23, 'virgo'], [9, 23, 'libra'],
    [10, 23, 'scorpius'], [11, 22, 'sagittarius'], [12, 21, 'sagittarius'], [12, 22, 'capricornus'], [12, 31, 'capricornus'],
  ];
  for(const [m, d, want] of cases) assert.equal(constellationFor(m, d), 'sign-' + want, m + '/' + d);
  assert.equal(constellationFor(0, 0), null);
  for(const id of SIGN_IDS.filter(i => VARIANT_DEFS[i].group === 'constellation')){
    assert.ok(VARIANT_DEFS[id].figure, id + ' has no figure');
  }
});

test('PS2: the animal follows the year, turning at the start of spring (February 4)', () => {
  assert.equal(animalFor(2020), 'year-rat');
  assert.equal(animalFor(2021), 'year-ox');
  assert.equal(animalFor(1984), 'year-rat');
  assert.equal(animalFor(1975), 'year-rabbit');
  assert.equal(animalFor(2026), 'year-horse');
  assert.equal(animalFor(2021, 2, 3), 'year-rat');
  assert.equal(animalFor(2021, 2, 4), 'year-ox');
  assert.equal(animalFor(2021, 1, 15), 'year-rat');
  assert.equal(animalFor(0), null);
});

test('PS2: release dates parse from the common tag forms, and a year alone gives none', () => {
  assert.equal(parseReleaseDate('2019-05-24'), '2019-05-24');
  assert.equal(parseReleaseDate('2019-05-24T07:00:00Z'), '2019-05-24');
  assert.equal(parseReleaseDate('2019/5/4'), '2019-05-04');
  assert.equal(parseReleaseDate('2019'), '');
  assert.equal(parseReleaseDate('2019-05'), '');
  assert.equal(parseReleaseDate('2019-02-30'), '');
  assert.equal(parseReleaseDate(''), '');
  assert.equal(parseReleaseDate(undefined), '');
});

test('PS2: the album date is the full one only when its year agrees with the year tag', () => {
  reset([track('A', { year: 1977, releaseDate: '1977-10-28' })]);
  assert.deepEqual(albumReleaseDate('a'), { year: 1977, month: 10, day: 28 });
  // a year changed by hand: the old date is left out
  reset([track('A', { year: 1978, releaseDate: '1977-10-28' })]);
  assert.deepEqual(albumReleaseDate('a'), { year: 1978, month: 0, day: 0 });
  reset([track('A', { year: 1977, releaseDate: '' })]);
  assert.deepEqual(albumReleaseDate('a'), { year: 1977, month: 0, day: 0 });
  reset([track('A', undefined)]);
  assert.deepEqual(albumReleaseDate('a'), { year: 0, month: 0, day: 0 });
});

test('PS2: a full date gives the constellation and the animal; a year the animal; no date Yin Yang or the Bagua', () => {
  const t = track('A', {});
  assert.deepEqual(signsForDate(t, { year: 1977, month: 10, day: 28 }), ['sign-scorpius', 'year-snake']);
  assert.deepEqual(signsForDate(t, { year: 1977, month: 0, day: 0 }), ['year-snake']);
  const tao = signsForDate(t, { year: 0, month: 0, day: 0 });
  assert.equal(tao.length, 1);
  assert.ok(['yin-yang', 'bagua'].includes(tao[0]));
  assert.equal(tao[0], selectTaoVariant(t));
});

test('PS2: undated albums split about evenly between Yin Yang and the Bagua, each always the same', () => {
  const n = { 'yin-yang': 0, bagua: 0 };
  for(let i = 0; i < 2000; i++){
    const t = track('Undated ' + i, {});
    const pick = selectTaoVariant(t);
    assert.equal(selectTaoVariant(t), pick);
    n[pick]++;
  }
  assert.ok(Math.abs(n['yin-yang'] - 1000) < 120, JSON.stringify(n));
});

test('PS2: nothing until twelve play-throughs, then the signs, from the merged count when there is one', () => {
  const t = track('Album', { year: 2020, releaseDate: '2020-03-21' });
  const id = albumKey(t);
  reset([t], { [id]: 11 });
  assert.equal(signsEarned(id), false);
  assert.deepEqual(albumSigns(t), []);
  reset([t], { [id]: 12 });
  assert.deepEqual(albumSigns(t), ['sign-aries', 'year-rat']);
  // signed in: the merged count across devices decides
  reset([t], { [id]: 3 }, { sessionCounts: { [id]: 12 } });
  assert.deepEqual(albumSigns(t), ['sign-aries', 'year-rat']);
  reset([t], { [id]: 12 }, { sessionCounts: { [id]: 4 } });
  assert.deepEqual(albumSigns(t), []);
});

/* ---- PS3: the Kongo cosmology, twelve play-throughs, one per album ---- */
const { albumKongo, isKongoGenre } = await import('../../src/record-art/signs.js');
const { KONGO_IDS, selectKongoVariant } = await import('../../src/record-art/tiers.js');

test('PS3: the 24 Kongo pressings, grouped as the book lays them out', () => {
  assert.equal(KONGO_IDS.length, 24);
  const groups = {};
  for(const id of KONGO_IDS) groups[VARIANT_DEFS[id].group] = (groups[VARIANT_DEFS[id].group] || 0) + 1;
  assert.deepEqual(groups, { cosmogram: 5, creation: 5, planets: 3, vees: 4, living: 7 });
});

test('PS3: the genres made mostly by Black artists count, subgenres included, by tag alone', () => {
  for(const g of ['Rap', 'Hip-Hop', 'hip hop', 'HipHop', 'R&B', 'R & B', 'RnB', "R'n'B", 'Rhythm and Blues', 'Jazz',
    'Gangsta Rap', 'Contemporary R&B', 'Jazz Fusion', 'Soul; Jazz', 'Hip-Hop/Rap', '(7)', '(8)', '(14)', '(15)', '15',
    'Trap', 'Soul', 'Neo-Soul', 'Blues', 'Delta Blues', '(0)', '(42)',
    'UK Drill', 'Funk', 'P-Funk', 'Go-Go', 'Gospel', 'Bebop', 'Hard Bop', 'Doo-wop', 'Zydeco', 'Ragtime', 'New Jack Swing',
    'Roots Reggae', 'Dancehall', 'Dance Hall', 'Ska', 'Dub', 'Soca', 'Zouk',
    'Afrobeats', 'Afro-Pop', 'Afrobeat', 'Highlife', 'Soukous', 'Congolese Rumba', 'Coupé-Décalé', 'Amapiano', 'Gqom', 'African',
    'Grime', '(5)', '(16)', '(38)', '(85)', '(125)', 'House', 'Deep House', 'Chicago House', '(35)']){
    assert.equal(isKongoGenre(g), true, g);
  }
  // mixed today, or not Black-led: techno and disco are left out
  for(const g of ['', 'Rock', 'Pop', 'Classical', 'Country', 'Bluegrass', 'Folk', 'Metal', 'Latin', 'Swing',
    'Glasshouse', 'Techno', 'Disco', 'Dubstep', 'Rapcore', 'Trapeze', 'Skate Punk', '(17)']){
    assert.equal(isKongoGenre(g), false, g);
  }
});

test('PS3: an album outside those genres earns no Kongo pressing, however much it is played', () => {
  const t = track('Rock Album', { year: 1977, genre: 'Rock' });
  reset([t], { [albumKey(t)]: 40 });
  assert.equal(albumKongo(t), null);
  // any track of the album carrying one of the genres is enough
  const t2 = Object.assign(track('Rock Album', { year: 1977, genre: 'Jazz' }), { id: 'second' });
  reset([t, t2], { [albumKey(t)]: 12 });
  assert.ok(KONGO_IDS.includes(albumKongo(t)));
});

test('PS3: twelve play-throughs earn a jazz album one Kongo pressing, the same one every time', () => {
  const t = track('Kongo Album', { year: 1977, releaseDate: '1977-10-28', genre: 'Jazz' });
  const id = albumKey(t);
  reset([t], { [id]: 11 });
  assert.equal(albumKongo(t), null);
  reset([t], { [id]: 12 });
  assert.equal(albumKongo(t), selectKongoVariant(t));
  assert.ok(KONGO_IDS.includes(albumKongo(t)));
});

test('PS3: across many albums, every Kongo pressing turns up, none far more than the rest', () => {
  const n = {};
  for(let i = 0; i < 4800; i++){ const k = selectKongoVariant(track('Kongo ' + i, {})); n[k] = (n[k] || 0) + 1; }
  assert.equal(Object.keys(n).length, 24);
  for(const [k, v] of Object.entries(n)) assert.ok(v > 120 && v < 280, k + ' ' + v);
});
