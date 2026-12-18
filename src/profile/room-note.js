// FR2 (docs/51_FREE.md): the quiet note on your own profile when a room
// colour turns up. One note at a time, the oldest unnoted find first,
// shown once per colour on each device. Which colours this device has
// already noted, and when it started noting, are device-only
// (localStorage, like the Sundown view): never saved in prefs or backup,
// so a second device shows its own note once.
import { el } from '../util/dom.js';
import { shelfFinishInfo } from './shelf-finish.js';
import { ROOMS_FROM_THE_START } from './room-finds.js';

const NOTED_KEY = 'miziki.roomsNoted';
const SINCE_KEY = 'miziki.roomNotesSince';

const MOMENT = {
  sunset: album => `It turned up as ${album} finished, just as the sun went down.`,
  sunrise: album => `It turned up as ${album} finished, just as the sun came up.`,
  midnight: album => `It turned up as ${album} played through solar midnight.`,
  focus: album => `It turned up as ${album} played through in Focus.`,
};

// -> {id, entry} or null. Pure. `noted` is a Set of ids; `since` is when
// this device started noting: a find older than that (one made before
// FR2, or one that arrived from another device's older backup) gets no
// note. `kept` colours and the two starting colours never get one.
export function pendingRoomNote(found, noted, since){
  let best = null;
  for(const id of Object.keys(found || {})){
    const entry = found[id];
    if(!entry || !MOMENT[entry.how] || ROOMS_FROM_THE_START.includes(id)) continue;
    if(noted.has(id) || !(entry.foundAt >= since)) continue;
    if(!best || entry.foundAt < best.entry.foundAt) best = {id, entry};
  }
  return best;
}

export function roomNoteText(id, entry){
  const album = entry.album ? entry.album : 'a record';
  return {
    title: `A new room colour: ${shelfFinishInfo(id).label}`,
    body: MOMENT[entry.how](album),
  };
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

export function markRoomNoted(id, store = globalThis.localStorage){
  if(!store) return;
  const noted = readNoted(store);
  noted.add(id);
  try{ store.setItem(NOTED_KEY, JSON.stringify([...noted])); }catch(_e){} // quota -- expected, not logged
}

// -> the note element, or null when there's nothing to say. `onTry(id)`
// switches the room; either button marks the colour noted first.
export function roomNote(found, {onTry, store = globalThis.localStorage, now = Date.now()} = {}){
  if(!store) return null;
  const pending = pendingRoomNote(found, readNoted(store), readSince(store, now));
  if(!pending) return null;
  const {title, body} = roomNoteText(pending.id, pending.entry);
  const note = el('div', 'room-note');
  note.setAttribute('role', 'status');
  note.appendChild(el('b', null, title));
  note.appendChild(el('p', null, body));
  const row = el('div', 'room-note-row');
  const tryBtn = el('button', 'p-btn p-btn--primary', 'Try it');
  const notNow = el('button', 'p-btn', 'Not now');
  tryBtn.addEventListener('click', ()=>{ markRoomNoted(pending.id, store); note.remove(); if(onTry) onTry(pending.id); });
  notNow.addEventListener('click', ()=>{ markRoomNoted(pending.id, store); note.remove(); });
  row.appendChild(tryBtn);
  row.appendChild(notNow);
  note.appendChild(row);
  return note;
}
