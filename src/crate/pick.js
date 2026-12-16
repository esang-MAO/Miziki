// PK1 (docs/45_PICK_A_RECORD.md): "Pull one for me" -- which record the
// crate pulls out. Pure apart from reading S's play history, so it's
// directly testable; PK2 wires it to the Sort list and the crate's own
// flip-through, PK3 tags the record it lands on.
//
// Decision 4: a record not played in the last 30 days, leaning toward the
// ones often played at this part of the day, never the playing record and
// not one of the last few pulls. Nothing here names a time of day for the
// screen (decision 6): the phase is only a weight.
import { S } from '../state.js';

export const PICK_STALE_MS = 30 * 24 * 60 * 60 * 1000;
export const PICK_RECENT_MAX = 5;
export const PICK_MIN_STALE = 3;
export const PICK_PHASE_LEAN = 3;

// Decision 8: album records only, one entry per album id (a record can sit
// in more than one section). Decision 11: under PICK_MIN_STALE records
// that are 30+ days quiet, the 30-day rule drops for this pull.
export function pickCandidates(model, opts){
  const o = opts || {};
  const nowMs = o.nowMs != null ? o.nowMs : Date.now();
  const recent = new Set(o.recent || []);
  const seen = new Set(), all = [];
  for(const it of (model && model.items) || []){
    if(it.type !== 'rec' || it.kind !== 'album' || !it.idx || !it.idx.length) continue;
    if(seen.has(it.albumId)) continue;
    seen.add(it.albumId);
    all.push(it.albumId);
  }
  if(all.length < 2) return [];
  const open = all.filter(id => id !== o.playingAlbumId && !recent.has(id));
  const stale = open.filter(id => {
    const last = S.albumLastPlayed[id];
    return !last || nowMs - last >= PICK_STALE_MS;
  });
  return stale.length >= PICK_MIN_STALE ? stale : open;
}

// Decision 9: 1, plus PICK_PHASE_LEAN times the share of this record's own
// lifetime plays that fell in `phase`. Never played: the plain 1.
export function pickWeight(albumId, phase){
  const counts = S.albumPhaseCounts[albumId];
  if(!counts) return 1;
  let total = 0;
  for(const k in counts) total += counts[k] || 0;
  if(!total) return 1;
  return 1 + PICK_PHASE_LEAN * ((counts[phase] || 0) / total);
}

// An album id, or null when there's nothing to pull (decision 11's crate
// of under two album records). `rng` is passed in so tests can fix it.
export function pickRecord(model, opts){
  const o = opts || {};
  const ids = pickCandidates(model, o);
  if(!ids.length) return null;
  const weights = ids.map(id => pickWeight(id, o.phase));
  const sum = weights.reduce((a, b) => a + b, 0);
  let r = (o.rng || Math.random)() * sum;
  for(let i = 0; i < ids.length; i++){
    r -= weights[i];
    if(r < 0) return ids[i];
  }
  return ids[ids.length - 1];
}

// Decision 12: the last PICK_RECENT_MAX pulls, newest last.
export function rememberPick(albumId){
  const list = (S.crate.recentPicks || []).filter(id => id !== albumId);
  list.push(albumId);
  S.crate.recentPicks = list.slice(-PICK_RECENT_MAX);
  return S.crate.recentPicks;
}

function albumItemIn(items, albumId, start, end){
  for(let i = start; i < end; i++){
    const it = items[i];
    if(it && it.type === 'rec' && it.kind === 'album' && it.albumId === albumId) return i;
  }
  return -1;
}

// Decision 13: the copy in the section showing, else the first section
// that holds it. {idx, sectionIdx}, or null if the record isn't there.
export function pickTarget(model, albumId, sectionIdx){
  const items = (model && model.items) || [];
  const sections = (model && model.sections && model.sections.length)
    ? model.sections : [{start:0, end:items.length}];
  const here = sections[sectionIdx];
  if(here){
    const i = albumItemIn(items, albumId, here.start, here.end);
    if(i >= 0) return {idx:i, sectionIdx};
  }
  for(let s = 0; s < sections.length; s++){
    const i = albumItemIn(items, albumId, sections[s].start, sections[s].end);
    if(i >= 0) return {idx:i, sectionIdx:s};
  }
  return null;
}

// PK2 (docs/45_PICK_A_RECORD.md decisions 2, 14): the crate's own flip-
// through to the pulled record. It lasts RIFFLE_MIN_MS..RIFFLE_MAX_MS,
// longer the further the record is, and eases out the whole way with the
// same cubic as a hard flick settling (crate/view.js's momentumThenSnap()
// and snapTo()), so it never starts or stops with a jolt of its own.
export const RIFFLE_MIN_MS = 600;
export const RIFFLE_MAX_MS = 1600;
export const RIFFLE_MS_PER_RECORD = 40;

export function riffleDurationMs(distance){
  const ms = RIFFLE_MIN_MS + RIFFLE_MS_PER_RECORD * Math.abs(distance || 0);
  return Math.min(RIFFLE_MAX_MS, Math.max(RIFFLE_MIN_MS, ms));
}

// Where the crate is, `p` (0..1) of the way through the flip-through.
export function rifflePosAt(start, target, p){
  const t = Math.min(1, Math.max(0, p));
  return start + (target - start) * (1 - Math.pow(1 - t, 3));
}

// Records per millisecond at `p`, for the stage's motion blur (draw()'s
// speed, the same scale momentumThenSnap() feeds it).
export function riffleSpeed(start, target, p, durMs){
  const t = Math.min(1, Math.max(0, p));
  return Math.abs(target - start) * 3 * Math.pow(1 - t, 2) / (durMs || RIFFLE_MIN_MS);
}

// PK3 (decisions 3, 15, 16): the "Pulled for you" tag. Runtime only, like
// recentPicks: the album id the last pull landed on, or null. The crate
// registers one redraw so the front card's tag changes in place without
// rebuilding the stack; the other clearers (the Sort list, opening a
// record, leaving the library) only need this module, not crate/view.js.
export const PULLED_TAG_TEXT = 'Pulled for you';
let pulledRedraw = null;
export function onPulledChange(fn){ pulledRedraw = fn || null; }
export function isPulledAlbum(albumId){
  return !!albumId && S.crate.pulledAlbum === albumId;
}
export function setPulledAlbum(albumId){
  const next = albumId || null;
  if((S.crate.pulledAlbum || null) === next) return;
  S.crate.pulledAlbum = next;
  if(pulledRedraw) pulledRedraw();
}
export function clearPulledAlbum(){ setPulledAlbum(null); }
