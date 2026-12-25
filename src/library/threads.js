/* ================= threads: how your records connect (docs/71_THREADS.md) =================
   Ken, Dec 23: "improve on the connectivity of artists across credits
   (genre, label, collaborators, etc) and across a user's library", so one
   record leads to the next. Everything here is worked out from what the
   files already carry (details.* credits, the label, the year) and the
   lead artist rule (lead-artist.js): no network, nothing saved.

   One index over the library, rebuilt only when what it reads changes:
   - records: albumId -> {albumId, album, artist, leads, year, label,
     labelKey, idx, people: Map(nameKey -> {name, roles:Set})}
   - people: nameKey -> {name, records: Map(albumId -> Set(role))}
   - labels: labelKey -> {name, records:Set}; genres: the same by the
     record's genre; years: year -> Set(albumId)

   On top of it, pure readers for each screen: threadsForAlbum() (the
   gatefold), threadPage() (a person's, a label's or a year's records),
   creditPeople() (the credits page), followPicks() (the empty platter)
   and linkPaths() (an artist page's "Linked to"). */
import { S } from '../state.js';
import { nameKey } from '../util/text.js';
import { albumKey } from './album-key.js';
import { leadArtistOf, leadArtistNamed, creditedNames } from './lead-artist.js';
import { creditReader } from './credit-names.js';
import { labelKeyFor, albumArtistFor, albumYearFor, albumGenreFor } from './record-facts.js';

// The tag buckets library/tags/details.js fills, with the role each names.
export const ROLE_BUCKETS = [['composers','Composer'],['lyricists','Lyricist'],['producers','Producer'],
  ['conductors','Conductor'],['arrangers','Arranger'],['engineers','Engineer'],['mixers','Mixer'],['remixers','Remixer']];
export const FEATURED = 'Featured';
const MADE = new Set(['Composer', 'Lyricist', 'Producer', 'Arranger', 'Conductor']);
const BOARD = new Set(['Engineer', 'Mixer', 'Remixer']);
const BOARD_WORDS = /master|mix|engineer|record(ed|ing)|tracking/i;

// The three groups the credits page shows people in.
export const ROLE_GROUPS = [['made', 'Made it'], ['played', 'Played on it'], ['board', 'Behind the board']];
export function roleGroup(role){
  if(MADE.has(role)) return 'made';
  if(BOARD.has(role) || BOARD_WORDS.test(role || '')) return 'board';
  return 'played';
}
// Which kind of tie counts most: who produced it, then who played on it,
// then who wrote it, then who recorded or mixed it.
export function roleRank(role){
  if(role === 'Producer') return 0;
  const g = roleGroup(role);
  return g === 'played' ? 1 : g === 'made' ? 2 : 3;
}

function fingerprint(tracks){
  let h = 2166136261 >>> 0;
  const mix = str => { for(let k = 0; k < str.length; k++){ h ^= str.charCodeAt(k); h = Math.imul(h, 16777619) >>> 0; } h ^= 31; h = Math.imul(h, 16777619) >>> 0; };
  for(const t of tracks){
    const g = t.tags || {}, d = t.details || {};
    mix(g.album || ''); mix(g.albumArtist || ''); mix(g.artist || ''); mix(g.title || '');
    mix(String(d.year || '')); mix(d.label || '');
    ROLE_BUCKETS.forEach(([k]) => mix((d[k] || []).join('\u0001')));
    mix((d.performers || []).map(p => p.name + '\u0002' + (p.role || '')).join('\u0001'));
  }
  return tracks.length + ':' + h;
}

function addPerson(map, name, role){
  const n = String(name || '').trim();
  const key = nameKey(n);
  if(!key) return;
  if(!map.has(key)) map.set(key, {name: n, roles: new Set()});
  map.get(key).roles.add(role);
}

// Everyone one song credits, by nameKey. `read` splits a combined credit
// into its people (credit-names.js); a pass over many songs hands its own in.
export function songPeople(t, lead, read = creditReader()){
  const m = new Map();
  const d = t && t.details;
  if(d){
    ROLE_BUCKETS.forEach(([k, role]) => (d[k] || []).forEach(raw => read(raw).forEach(n => addPerson(m, n, role))));
    (d.performers || []).forEach(p => read(p.name).forEach(n => addPerson(m, n, p.role || 'Performer')));
  }
  // A featured artist counts once they have a page of their own here, so
  // the name shows as the Artists list spells it.
  creditedNames(t, lead).forEach(n => {
    const named = leadArtistNamed(n);
    if(named && nameKey(named) !== nameKey(lead)) addPerson(m, named, FEATURED);
  });
  return m;
}

let memo = null;
export function threadIndex(){
  const tracks = S.tracks || [];
  const sig = fingerprint(tracks);
  if(memo && memo.tracks === tracks && memo.sig === sig) return memo.index;
  const read = creditReader();
  const byAlbum = new Map();
  tracks.forEach((t, i) => {
    if(!t || !t.tags || t.tags.album === 'Unknown Album') return;
    const id = albumKey(t);
    if(!byAlbum.has(id)) byAlbum.set(id, []);
    byAlbum.get(id).push(i);
  });
  const records = new Map(), people = new Map(), labels = new Map(), genres = new Map(), years = new Map();
  byAlbum.forEach((idx, albumId) => {
    const leads = new Set(idx.map(i => leadArtistOf(i)).filter(Boolean));
    let label = '';
    for(const i of idx){ const l = tracks[i].details && tracks[i].details.label; if(l){ label = l; break; } }
    const rec = {albumId, album: tracks[idx[0]].tags.album, artist: albumArtistFor(idx), leads,
      year: albumYearFor(idx), label, labelKey: labelKeyFor(label), genre: albumGenreFor(idx), idx, people: new Map()};
    idx.forEach(i => songPeople(tracks[i], leadArtistOf(i), read).forEach((p, key) => {
      if(!rec.people.has(key)) rec.people.set(key, {name: p.name, roles: new Set()});
      p.roles.forEach(r => rec.people.get(key).roles.add(r));
    }));
    records.set(albumId, rec);
    rec.people.forEach((p, key) => {
      if(!people.has(key)) people.set(key, {name: p.name, records: new Map()});
      people.get(key).records.set(albumId, p.roles);
    });
    if(rec.labelKey){
      if(!labels.has(rec.labelKey)) labels.set(rec.labelKey, {name: label, records: new Set()});
      labels.get(rec.labelKey).records.add(albumId);
    }
    const gk = nameKey(rec.genre);
    if(gk){
      if(!genres.has(gk)) genres.set(gk, {name: rec.genre, records: new Set()});
      genres.get(gk).records.add(albumId);
    }
    if(rec.year){
      if(!years.has(rec.year)) years.set(rec.year, new Set());
      years.get(rec.year).add(albumId);
    }
  });
  const index = {records, people, labels, genres, years};
  memo = {tracks, sig, index};
  return index;
}

const isLeadOf = (rec, key) => [...rec.leads].some(l => nameKey(l) === key);
export function bestRole(roles){
  return [...roles].sort((a, b) => roleRank(a) - roleRank(b) || a.localeCompare(b))[0];
}
const moreRecords = n => n + ' more of your records';

// The gatefold's "Threads in your crate": up to `limit` ties between this
// record and the rest of the library, people first (closest tie first),
// with room kept for the label and the year when they tie too.
export function threadsForAlbum(albumId, limit = 4){
  const ix = threadIndex();
  const rec = ix.records.get(albumId);
  if(!rec) return [];
  const persons = [];
  rec.people.forEach((p, key) => {
    if(isLeadOf(rec, key)) return;
    const others = [...ix.people.get(key).records.keys()].filter(id => id !== albumId);
    if(!others.length) return;
    const role = bestRole(p.roles);
    persons.push({kind: 'person', key, name: p.name, role, rank: roleRank(role), records: others,
      sub: role + ' here · on ' + moreRecords(others.length)});
  });
  persons.sort((a, b) => a.rank - b.rank || b.records.length - a.records.length || a.name.localeCompare(b.name));
  const extra = [];
  const label = rec.labelKey && ix.labels.get(rec.labelKey);
  const labelOthers = label ? [...label.records].filter(id => id !== albumId) : [];
  if(labelOthers.length) extra.push({kind: 'label', key: rec.labelKey, name: label.name, records: labelOthers,
    sub: 'The label on ' + moreRecords(labelOthers.length)});
  const yearOthers = rec.year ? [...ix.years.get(rec.year)].filter(id => id !== albumId) : [];
  if(yearOthers.length) extra.push({kind: 'year', key: String(rec.year), name: String(rec.year), records: yearOthers,
    sub: moreRecords(yearOthers.length) + ' from the same year'});
  const room = Math.max(0, limit - extra.length);
  return persons.slice(0, room).concat(extra).slice(0, limit);
}

function recordRow(ix, id, roles, personKey){
  const r = ix.records.get(id);
  // A person's page plays only the songs that credit them.
  const read = personKey ? creditReader() : null;
  const credited = personKey ? r.idx.filter(i => songPeople(S.tracks[i], leadArtistOf(i), read).has(personKey)) : r.idx;
  return {albumId: id, album: r.album, artist: r.artist, year: r.year, idx: r.idx, credited, roles: roles ? [...roles] : []};
}
const byYear = (a, b) => (a.year || 9999) - (b.year || 9999) || a.album.localeCompare(b.album);

// A thread's own page: a person's, a label's or a year's records, oldest
// first, with who they share them with. null when nothing matches.
export function threadPage(kind, key){
  const ix = threadIndex();
  let rows = [], title = '', roleCounts = new Map(), self = null;
  if(kind === 'person'){
    const p = ix.people.get(nameKey(key));
    if(!p) return null;
    title = p.name; self = nameKey(p.name);
    p.records.forEach((roles, id) => {
      rows.push(recordRow(ix, id, roles, self));
      roles.forEach(r => roleCounts.set(r, (roleCounts.get(r) || 0) + 1));
    });
  } else if(kind === 'label'){
    const l = ix.labels.get(labelKeyFor(key)) || ix.labels.get(key);
    if(!l) return null;
    title = l.name;
    l.records.forEach(id => rows.push(recordRow(ix, id)));
  } else if(kind === 'genre'){
    const g = ix.genres.get(nameKey(key));
    if(!g) return null;
    title = g.name;
    g.records.forEach(id => rows.push(recordRow(ix, id)));
  } else if(kind === 'year'){
    const set = ix.years.get(Number(key));
    if(!set) return null;
    title = String(key);
    set.forEach(id => rows.push(recordRow(ix, id)));
  } else return null;
  rows.sort(byYear);
  const worked = new Map();
  rows.forEach(row => ix.records.get(row.albumId).leads.forEach(lead => {
    if(!lead || nameKey(lead) === self || lead === 'Unknown Artist') return;
    worked.set(lead, (worked.get(lead) || 0) + 1);
  }));
  const workedWith = [...worked.entries()].map(([name, count]) => ({name, count}))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const roles = [...roleCounts.entries()].map(([role, count]) => ({role, count}))
    .sort((a, b) => roleRank(a.role) - roleRank(b.role) || b.count - a.count || a.role.localeCompare(b.role));
  return {kind, key, title, records: rows, roles, workedWith};
}

// The person page's line under the name: "Producer on 4 of your records ·
// keys on 1".
export function threadPageSub(page){
  const n = page.records.length, recs = n + ' of your record' + (n === 1 ? '' : 's');
  if(page.kind === 'label') return 'The label on ' + recs;
  if(page.kind === 'year') return recs + ' from ' + page.title;
  if(page.kind === 'genre') return recs + ' filed under ' + page.title;
  if(!page.roles.length) return 'On ' + recs;
  return page.roles.slice(0, 3).map((r, i) => (i ? r.role.toLowerCase() : r.role) + ' on '
    + (i ? r.count : r.count + ' of your record' + (r.count === 1 ? '' : 's'))).join(' · ');
}

// People (nameKey -> {name, roles}) in the three groups, each with how many
// records of yours besides `albumId` they're on. `firstKeys` go first in
// their group whatever they did.
function groupPeople(people, albumId, firstKeys = new Set()){
  const ix = threadIndex();
  const groups = new Map(ROLE_GROUPS.map(([g]) => [g, []]));
  people.forEach((p, key) => {
    const all = ix.people.get(key);
    const others = all ? [...all.records.keys()].filter(id => id !== albumId).length : 0;
    const roles = [...p.roles].sort((a, b) => roleRank(a) - roleRank(b) || a.localeCompare(b));
    groups.get(roleGroup(roles[0])).push({name: p.name, roles, others, first: firstKeys.has(key)});
  });
  return ROLE_GROUPS.map(([g, label]) => ({group: g, label,
    people: groups.get(g).sort((a, b) => b.first - a.first || roleRank(a.roles[0]) - roleRank(b.roles[0]) || a.name.localeCompare(b.name))}))
    .filter(g => g.people.length);
}

// The credits page's People tab for one song: everyone it credits, in the
// three groups.
export function creditPeople(trackIdx){
  const t = S.tracks[trackIdx];
  if(!t) return [];
  const albumId = t.tags && t.tags.album !== 'Unknown Album' ? albumKey(t) : null;
  return groupPeople(songPeople(t, leadArtistOf(trackIdx)), albumId);
}

// GC2 (docs/72_GATEFOLD_CREDITS.md): the gatefold's credits, everyone on
// any of the record's songs (`idx`) once, the record's own artist first.
export function albumCreditPeople(albumId, idx){
  const read = creditReader();
  const people = new Map(), leads = new Set();
  idx.forEach(i => {
    const lead = leadArtistOf(i);
    leads.add(nameKey(lead));
    songPeople(S.tracks[i], lead, read).forEach((p, key) => {
      if(!people.has(key)) people.set(key, {name: p.name, roles: new Set()});
      p.roles.forEach(r => people.get(key).roles.add(r));
    });
  });
  return groupPeople(people, albumId, leads);
}

// How many records of yours share a label or a year (for the credits
// page's chips). 0 when the label or year is missing.
export function labelRecordCount(label){
  const l = threadIndex().labels.get(labelKeyFor(label));
  return l ? l.records.size : 0;
}
export function genreRecordCount(genre){
  const g = threadIndex().genres.get(nameKey(genre));
  return g ? g.records.size : 0;
}
export function yearRecordCount(year){
  const set = threadIndex().years.get(Number(year));
  return set ? set.size : 0;
}

// ---- follow a thread (the empty platter) ----
const PAST = {Producer: 'produced', Composer: 'wrote', Lyricist: 'wrote the words for', Arranger: 'arranged',
  Conductor: 'conducted', Engineer: 'engineered', Mixer: 'mixed', Remixer: 'remixed'};
// Why two records belong together, in a few words.
export function bothReason(name, rolesHere, rolesThere){
  const shared = [...rolesHere].filter(r => rolesThere.has(r)).sort((a, b) => roleRank(a) - roleRank(b))[0];
  if(shared && PAST[shared]) return name + ' ' + PAST[shared] + ' both';
  if(shared === FEATURED) return name + ' is featured on both';
  if(shared) return name + ' plays on both';
  return name + ' is on both';
}
// Played in the last three days: not offered again yet.
export const FOLLOW_RECENT_MS = 3 * 24 * 3600 * 1000;
export const FOLLOW_LIMIT = 3;

// Up to three records the finished one leads to, each with its tie, one
// record per tie, the closest ties first. `rand` picks among a tie's
// records, so the same record end can lead somewhere new next time.
export function followPicks(albumId, {now = Date.now(), rand = Math.random, lastPlayed = S.albumLastPlayed || {}} = {}){
  const ix = threadIndex();
  const rec = ix.records.get(albumId);
  if(!rec) return [];
  const ok = id => id !== albumId && !(lastPlayed[id] && now - lastPlayed[id] < FOLLOW_RECENT_MS);
  const ties = [];
  rec.people.forEach((p, key) => {
    if(isLeadOf(rec, key)) return;
    const there = ix.people.get(key).records;
    const ids = [...there.keys()].filter(ok);
    if(ids.length) ties.push({rank: roleRank(bestRole(p.roles)), ids, why: id => bothReason(p.name, p.roles, there.get(id))});
  });
  const label = rec.labelKey && ix.labels.get(rec.labelKey);
  if(label){
    const ids = [...label.records].filter(ok);
    if(ids.length) ties.push({rank: 4, ids, why: () => 'also on ' + label.name});
  }
  if(rec.year){
    const ids = [...ix.years.get(rec.year)].filter(ok);
    if(ids.length) ties.push({rank: 5, ids, why: () => 'also from ' + rec.year});
  }
  ties.sort((a, b) => a.rank - b.rank || b.ids.length - a.ids.length);
  const picks = [], used = new Set();
  for(const tie of ties){
    const free = tie.ids.filter(id => !used.has(id));
    if(!free.length) continue;
    const id = free[Math.min(free.length - 1, Math.floor(rand() * free.length))];
    used.add(id);
    const r = ix.records.get(id);
    picks.push({albumId: id, album: r.album, artist: r.artist, idx: r.idx, why: tie.why(id)});
    if(picks.length >= FOLLOW_LIMIT) break;
  }
  return picks;
}

// ---- how they're linked (an artist page) ----
export const LINK_MAX_STEPS = 4;
export const LINK_LIMIT = 3;
function nameAdjacency(ix){
  if(ix.byName) return ix.byName;
  const byName = new Map();
  const add = (key, name, id) => {
    if(!byName.has(key)) byName.set(key, {name, records: new Set()});
    byName.get(key).records.add(id);
  };
  ix.records.forEach((rec, id) => {
    rec.leads.forEach(l => { if(l && l !== 'Unknown Artist') add(nameKey(l), l, id); });
    rec.people.forEach((p, key) => add(key, p.name, id));
  });
  ix.byName = byName;
  return byName;
}
// The words between two names on a path: who the next name is on that record.
function stepLine(ix, id, toKey, toName){
  const rec = ix.records.get(id);
  if(isLeadOf(rec, toKey)) return rec.album + ' is ' + toName + '\u2019s record';
  const p = rec.people.get(toKey);
  const role = p ? bestRole(p.roles) : '';
  return toName + ', ' + (role === FEATURED ? 'featured' : role.toLowerCase()) + ' on ' + rec.album;
}

// Up to three other lead artists this one reaches through shared people,
// farthest first (within LINK_MAX_STEPS records), each with its path:
// [{name, line}] where line says how that name joins the one before.
export function linkPaths(artist){
  const ix = threadIndex();
  const adj = nameAdjacency(ix);
  const start = nameKey(artist);
  if(!adj.has(start)) return [];
  const prev = new Map([[start, null]]);
  let frontier = [start];
  for(let step = 1; step <= LINK_MAX_STEPS && frontier.length; step++){
    const next = [];
    for(const key of frontier){
      const recs = [...adj.get(key).records].sort();
      for(const id of recs){
        const rec = ix.records.get(id);
        const names = [...rec.leads].filter(l => l && l !== 'Unknown Artist').map(l => nameKey(l)).concat([...rec.people.keys()]);
        for(const k of names){
          if(prev.has(k)) continue;
          prev.set(k, {from: key, via: id, step});
          next.push(k);
        }
      }
    }
    frontier = next;
  }
  const leadKeys = new Set();
  ix.records.forEach(rec => rec.leads.forEach(l => { if(l && l !== 'Unknown Artist') leadKeys.add(nameKey(l)); }));
  const targets = [...prev.entries()].filter(([k, v]) => v && k !== start && leadKeys.has(k))
    .sort((a, b) => b[1].step - a[1].step || adj.get(a[0]).name.localeCompare(adj.get(b[0]).name))
    .slice(0, LINK_LIMIT);
  return targets.map(([key, v]) => {
    const path = [];
    let k = key;
    while(k !== start){
      const e = prev.get(k);
      path.unshift({name: adj.get(k).name, line: stepLine(ix, e.via, k, adj.get(k).name), albumId: e.via});
      k = e.from;
    }
    path.unshift({name: adj.get(start).name, line: '', albumId: null});
    return {name: adj.get(key).name, steps: v.step, path};
  });
}

// tests only
export function _resetThreads(){ memo = null; }
