/* ================= PS2: the signs, earned by listening =================
   docs/59_PRESSINGS_250.md. Twelve full, in-order play-throughs of an
   album (the same session count the metals and the rare climb) earn it
   its signs, picked by its release date, so two people who own the same
   record earn the same ones:

   - its Chinese animal from the release year,
   - its constellation as well, when the tags carry the month and day,
   - Yin Yang or the Bagua instead, when there's no date at all.

   PS3: the same twelve play-throughs earn a rap, hip-hop, trap, R&B,
   soul, blues or jazz album one of the 24 Kongo cosmology pressings, picked by the album's
   own hash (a date can't pick one), so it's the same in every crate.

   Nothing here is saved: the signs are worked out from the session count
   and the tags each time, the way an album's metal is, so a history clear
   takes them away and a backup brings them back with the counts. */
import { S } from '../state.js';
import { albumKey, albumPressingTrack, selectTaoVariant, selectKongoVariant } from './tiers.js';

export const SIGN_PLAYS_TO_EARN = 12;

// the tropical zodiac's dates, each sign from its first day; Capricorn
// runs over the new year
const WEST_STARTS = [
  [1, 20, 'aquarius'], [2, 19, 'pisces'], [3, 21, 'aries'], [4, 20, 'taurus'],
  [5, 21, 'gemini'], [6, 21, 'cancer'], [7, 23, 'leo'], [8, 23, 'virgo'],
  [9, 23, 'libra'], [10, 23, 'scorpius'], [11, 22, 'sagittarius'], [12, 22, 'capricornus'],
];
export function constellationFor(month, day){
  if(!month || !day) return null;
  let sign = 'capricornus';
  for(const [m, d, id] of WEST_STARTS) if(month > m || (month === m && day >= d)) sign = id;
  return 'sign-' + sign;
}

// The Chinese zodiac year turns at the start of spring (Lichun, about
// February 4), the boundary astrology uses, rather than the lunar new
// year, which moves between late January and mid February. A release
// date before February 4 takes the year before's animal; a year alone is
// read as that year's.
export const ANIMALS = ['rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig'];
export function animalFor(year, month, day){
  if(!year) return null;
  const y = (month && (month < 2 || (month === 2 && day < 4))) ? year - 1 : year;
  return 'year-' + ANIMALS[(((y - 4) % 12) + 12) % 12];
}

// the album's own release year and, where its tags give one that agrees
// with that year, month and day
export function albumReleaseDate(albumId){
  const t = albumPressingTrack(albumId);
  const d = t && t.details;
  const year = (d && +d.year) || 0;
  const date = d && d.releaseDate && (!year || +d.releaseDate.slice(0, 4) === year) ? d.releaseDate : '';
  if(date) return { year: +date.slice(0, 4), month: +date.slice(5, 7), day: +date.slice(8, 10) };
  return { year, month: 0, day: 0 };
}

// the signs a date gives, in the order the look picker lists them:
// constellation, animal, or the no-date sign. `t` is any track of the
// album, for the no-date draw.
export function signsForDate(t, { year, month, day }){
  if(!year) return [selectTaoVariant(t)];
  const out = [];
  const star = constellationFor(month, day);
  if(star) out.push(star);
  out.push(animalFor(year, month, day));
  return out;
}

// the merged cross-device count, when there is one, as for the metals
// and the profile's top albums
function sessionCount(albumId){
  const counts = S.mergedStats ? S.mergedStats.sessionCounts : S.sessionCounts;
  return (counts && counts[albumId]) || 0;
}
export function signsEarned(albumId){ return sessionCount(albumId) >= SIGN_PLAYS_TO_EARN; }

// the sign ids an album has earned, [] until it has
export function albumSigns(t){
  const albumId = albumKey(t);
  if(!signsEarned(albumId)) return [];
  return signsForDate(t, albumReleaseDate(albumId));
}

// PS3 (Ken, Dec 20): only rap, hip-hop, trap, R&B, soul, blues and jazz
// albums earn a Kongo pressing. Read from any track's genre tag, subgenres
// included ("Gangsta Rap", "Neo-Soul", "Delta Blues", "Jazz Fusion"). ID3's
// old numbered genres for the same count too: (0) Blues, (7) Hip-Hop,
// (8) Jazz, (14) R&B, (15) Rap, (29) Jazz+Funk, (42) Soul, (74) Acid Jazz.
const KONGO_GENRE = /\b(rap|hip[\s-]?hop|trap|r\s?&\s?b|rnb|r'n'b|rhythm\s+(and|&)\s+blues|soul|blues|jazz)\b/i;
const KONGO_ID3_GENRES = new Set([0, 7, 8, 14, 15, 29, 42, 74]);
export function isKongoGenre(genre){
  const g = String(genre || '').trim();
  if(!g) return false;
  const num = /^\(?(\d{1,3})\)?$/.exec(g);
  if(num) return KONGO_ID3_GENRES.has(+num[1]);
  return KONGO_GENRE.test(g);
}
export function albumIsKongoGenre(albumId){
  for(const tr of S.tracks){
    if(albumKey(tr) === albumId && tr.details && isKongoGenre(tr.details.genre)) return true;
  }
  return false;
}

// PS3: the Kongo pressing an album has earned, null until it has (or
// when it isn't one of those genres)
export function albumKongo(t){
  const albumId = albumKey(t);
  return signsEarned(albumId) && albumIsKongoGenre(albumId) ? selectKongoVariant(t) : null;
}
