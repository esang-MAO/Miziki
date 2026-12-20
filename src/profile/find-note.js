// FR2 (docs/51_FREE.md): the quiet note on your own profile when
// something turns up by listening -- a room colour (FR2), and since FR2b
// a turntable or a record's metal (bronze, silver, gold, platinum). One
// note at a time, the oldest unnoted find first, shown once per find on
// each device. WX2 (docs/53_WEATHER.md) adds Live sky (a `livesky` entry
// in the room finds), whose note offers to turn it on. Once a note is answered, the next one waits for the next
// visit to Profile (startFindNoteVisit(), called by shell/routes.js), so
// a long night of listening never stacks up a pile of them. Which finds
// this device has already noted, and when it started noting, are
// device-only (localStorage, like the Sundown view): never saved in prefs
// or backup, so a second device shows its own note once.
import { el } from '../util/dom.js';
import { shelfFinishInfo } from './shelf-finish.js';
import { ROOMS_FROM_THE_START, LIVE_SKY_ID } from './room-finds.js';
import { turntableInfo } from './turntable.js';
import { ALBUM_METAL_THRESHOLDS } from '../record-art/metals.js';

// The key names date from FR2, when only room colours had notes. A room
// colour is noted by its bare id; FR2b adds `turntable:<id>` and
// `metal:<albumId>:<tier>`, so the FR2 list carries over as it is.
const NOTED_KEY = 'miziki.roomsNoted';
const SINCE_KEY = 'miziki.roomNotesSince';

const MOMENT = {
  sunset: album => `It turned up as ${album} finished, just as the sun went down.`,
  sunrise: album => `It turned up as ${album} finished, just as the sun came up.`,
  midnight: album => `It turned up as ${album} played through solar midnight.`,
  focus: album => `It turned up as ${album} played through in Focus.`,
  rain: album => `It turned up as ${album} finished in the rain.`,
  snow: album => `It turned up as ${album} finished in the snow.`,
  city: (album, place) => `It turned up as ${album} finished near ${place}.`,
};

// How each turntable is found (history/sessions.js, ST4). Standard comes
// with the app; Upright and Horn can't be found yet, so none of the three
// gets a note.
const TURNTABLE_HOW = {
  console: 'after a season of listening, with records played in all three of its months.',
  linear: 'after your tenth side played through with no skips.',
  deck: 'after scratching on a third different day.',
  clear: 'after your fifth whole hi-res record.',
  broadcast: 'after your seventh whole record finished in the dead of night.',
  radiogram: 'after a season with listening at every time of day.',
  slate: 'after a full year of listening, through all four seasons.',
  lathe: 'with your first rare pressing.',
};

const METAL_PLAYS = Object.fromEntries(ALBUM_METAL_THRESHOLDS.map(m => [m.name, m.sessions]));

// -> [{kind, key, id, at, entry}], every find that could get a note. Pure.
// `since` is when this device started noting: a find older than that
// (one made before the note existed, or one that arrived from another
// device's older backup) gets no note. Kept picks and the starting room
// colours never get one. A record's metal is read from its achievement
// (history/achievements.js), which holds only its current metal, so a
// record that skips past silver straight to gold gets the gold note only.
// A rare pressing isn't a metal and gets none.
export function findCandidates({rooms, turntables, achievements} = {}, since){
  const out = [];
  const liveSky = (rooms || {})[LIVE_SKY_ID];
  if(liveSky && liveSky.foundAt >= since){
    out.push({kind: 'livesky', key: LIVE_SKY_ID, id: LIVE_SKY_ID, at: liveSky.foundAt, entry: liveSky});
  }
  for(const id of Object.keys(rooms || {})){
    const entry = rooms[id];
    if(!entry || !MOMENT[entry.how] || ROOMS_FROM_THE_START.includes(id) || !(entry.foundAt >= since)) continue;
    out.push({kind: 'room', key: id, id, at: entry.foundAt, entry});
  }
  for(const id of Object.keys(turntables || {})){
    const entry = turntables[id];
    if(!entry || !TURNTABLE_HOW[id] || entry.phase === 'kept' || !(entry.foundAt >= since)) continue;
    out.push({kind: 'turntable', key: 'turntable:' + id, id, at: entry.foundAt, entry});
  }
  for(const albumId of Object.keys(achievements || {})){
    const entry = achievements[albumId];
    if(!entry || !METAL_PLAYS[entry.tier] || !(entry.updatedAt >= since)) continue;
    out.push({kind: 'metal', key: 'metal:' + albumId + ':' + entry.tier, id: albumId, at: entry.updatedAt, entry});
  }
  return out;
}

// -> the oldest unnoted candidate, or null. Pure. `noted` is a Set of keys.
export function pendingFindNote(finds, noted, since){
  let best = null;
  for(const c of findCandidates(finds, since)){
    if(noted.has(c.key)) continue;
    if(!best || c.at < best.at) best = c;
  }
  return best;
}

export function findNoteText(c){
  if(c.kind === 'livesky'){
    return {title: 'Night sky can show the weather now',
      body: 'You’ve spent time with both Weather and Night sky, so Night sky can now show the clouds, rain and snow where you are. This is Live sky.'};
  }
  if(c.kind === 'turntable'){
    return {title: `A new turntable: ${turntableInfo(c.id).label}`, body: `It turned up ${TURNTABLE_HOW[c.id]}`};
  }
  if(c.kind === 'metal'){
    const name = c.entry.name && c.entry.name !== c.id ? c.entry.name : 'A record';
    return {title: `${name} went ${c.entry.tier}`,
      body: `It reached ${METAL_PLAYS[c.entry.tier]} whole plays, and its record now spins in ${c.entry.tier}.`};
  }
  const album = c.entry.album ? c.entry.album : 'a record';
  const label = shelfFinishInfo(c.id).label;
  return {title: `A new room colour: ${label}`, body: MOMENT[c.entry.how](album, label)};
}

function readNoted(store){
  try{ return new Set(JSON.parse(store.getItem(NOTED_KEY) || '[]')); }
  catch(_e){ return new Set(); } // private browsing or a bad value -- start empty
}

// The first time this runs on a device it stamps "now", so finds already
// there are left alone.
function readSince(store, now){
  try{
    const v = Number(store.getItem(SINCE_KEY));
    if(v > 0) return v;
    store.setItem(SINCE_KEY, String(now));
  }catch(_e){} // private browsing/quota -- expected, not logged
  return now;
}

export function markFindNoted(key, store = globalThis.localStorage){
  if(!store) return;
  const noted = readNoted(store);
  noted.add(key);
  try{ store.setItem(NOTED_KEY, JSON.stringify([...noted])); }catch(_e){} // quota -- expected, not logged
}

// One answered note per visit to Profile.
let answeredThisVisit = false;
export function startFindNoteVisit(){ answeredThisVisit = false; }

function button(row, cls, label, onClick){
  const b = el('button', cls, label);
  b.addEventListener('click', onClick);
  row.appendChild(b);
}

// -> the note element, or null when there's nothing to say.
// `finds` is {rooms, turntables, achievements}. The primary button:
// Try it for a room colour (`onTryRoom(id)`) or a turntable
// (`onTryTurntable(id)`); Play it for a record's metal (`onPlay(albumId)`),
// shown only when `canPlay(albumId)` says the record is still in the
// library, or else a plain OK; Turn it on for Live sky (`onLiveSky()`).
// Not now just closes it. Every button marks the find noted first.
// `discBg(entry)` paints the small disc a metal note shows
// (profile/records.js's metalDisc()).
export function findNote(finds, {onTryRoom, onTryTurntable, onLiveSky, onPlay, canPlay, discBg, store = globalThis.localStorage, now = Date.now()} = {}){
  if(!store || answeredThisVisit) return null;
  const pending = pendingFindNote(finds, readNoted(store), readSince(store, now));
  if(!pending) return null;
  const {title, body} = findNoteText(pending);
  const note = el('div', 'find-note');
  note.setAttribute('role', 'status');
  const words = el('div', 'find-note-words');
  words.appendChild(el('b', null, title));
  words.appendChild(el('p', null, body));
  if(pending.kind === 'metal'){
    const head = el('div', 'find-note-head');
    const disc = el('span', 'find-note-disc');
    disc.setAttribute('aria-hidden', 'true');
    const bg = discBg ? discBg(pending.entry) : null;
    if(bg) disc.style.background = bg;
    disc.appendChild(el('span', 'paper-label-sm')); // LH1 (docs/62_RECORDS_LISTENING.md)
    head.appendChild(disc);
    head.appendChild(words);
    note.appendChild(head);
  } else {
    note.appendChild(words);
  }
  const answer = fn => () => {
    markFindNoted(pending.key, store);
    answeredThisVisit = true;
    note.remove();
    if(fn) fn(pending.id);
  };
  const row = el('div', 'find-note-row');
  if(pending.kind === 'metal'){
    if(canPlay && canPlay(pending.id)){
      button(row, 'p-btn p-btn--primary', 'Play it', answer(onPlay));
      button(row, 'p-btn', 'Not now', answer(null));
    } else {
      button(row, 'p-btn', 'OK', answer(null));
    }
  } else if(pending.kind === 'livesky'){
    button(row, 'p-btn p-btn--primary', 'Turn it on', answer(onLiveSky));
    button(row, 'p-btn', 'Not now', answer(null));
  } else {
    button(row, 'p-btn p-btn--primary', 'Try it', answer(pending.kind === 'turntable' ? onTryTurntable : onTryRoom));
    button(row, 'p-btn', 'Not now', answer(null));
  }
  note.appendChild(row);
  return note;
}
