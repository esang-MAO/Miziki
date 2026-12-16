/* ================= gatefold: ways out of an open record =================
   GX2 (docs/47_GATEFOLD_EXITS.md). Pure helpers, no DOM writes, so the
   rules are testable without the gatefold's own wide import web.

   The origin: where a record was opened from, carried in through
   openCrateAlbum(item, {origin}) / openAlbumFromLibrary(album, idx, origin)
   and kept on GF.origin. `label` names the back button ("‹ Albums"); `list`
   is a function returning the items in view, in order, for next/previous
   (GX3). A record opened with no origin reads "‹ Crate" (decision 9).

   The pull: drag the record down to close it (decisions 3, 11, 12). It
   starts only when every scroller under the finger is at its top, the
   first locked move goes down, and the record isn't in track order or
   select mode.

   Next and previous (GX3): the neighbours of the open record in the
   origin's list, read once at open, skipping what opens in another view
   (decisions 13 to 16). */

export const DEFAULT_BACK_LABEL = 'Crate';

// GF2 point 1: the drag-down-to-close thresholds -- past 120px of travel,
// or a release velocity past 0.6px/ms (a short, sharp flick covers much
// less than 120px but still clearly means "close"), commits; short of
// both, the overlay springs back. Shared by the info strip's drag and,
// since GX2, the pull on the panel.
export const GF_CLOSE_DRAG_DISTANCE = 120;
export const GF_CLOSE_DRAG_VELOCITY = 0.6;

export function makeOrigin(from, label, list){
  return { from, label: label || DEFAULT_BACK_LABEL, list: typeof list === 'function' ? list : null };
}

export function backLabel(origin){
  const label = origin && typeof origin.label === 'string' ? origin.label.trim() : '';
  return label || DEFAULT_BACK_LABEL;
}
export function backButtonText(origin){ return '‹ ' + backLabel(origin); }
export function backButtonName(origin){ return 'Back to ' + backLabel(origin); }

// True when `target` and every ancestor up to and including `root` are
// scrolled to the top, so a downward drag there can only be a pull.
export function scrolledToTop(target, root){
  for(let n = target; n; n = n.parentNode){
    if((n.scrollTop || 0) > 0) return false;
    if(n === root) break;
  }
  return true;
}

// The record can be pulled closed only outside its track order and select
// modes, where a drag means something else (decision 16).
export function canPullClose(gf){
  return !!gf && !gf.reordering && !gf.selecting;
}

// A pull begins on a move that goes down at least as much as sideways,
// from a gesture that started at the top. Up or mostly-sideways never is.
export function startsPull(atTop, dx, dy){
  return !!atTop && dy > 0 && dy >= Math.abs(dx);
}

export function closeDragCommits(dy, v){
  return dy > 0 && (dy > GF_CLOSE_DRAG_DISTANCE || v > GF_CLOSE_DRAG_VELOCITY);
}

// ---- GX3: next and previous record (decisions 13 to 16) ----

// The swipe below the cover steps past this much sideways travel, the
// same 60px the panel swipe uses.
export const GF_STEP_SWIPE_DISTANCE = 60;

// The origin's list, read once when the record opens, so the order can't
// shift while you step through it (decision 13). A list that throws or
// isn't an array reads as empty: no neighbours, no buttons.
export function snapshotOriginList(origin){
  if(!origin || typeof origin.list !== 'function') return [];
  let list;
  try { list = origin.list(); } catch { return []; }
  return Array.isArray(list) ? list.slice() : [];
}

// The nearest item each side of `albumId` in `list` that opens in the
// gatefold (`opensHere`), with no wrap-around. Not in the list: none.
export function recordNeighbours(list, albumId, opensHere){
  const items = Array.isArray(list) ? list : [];
  const at = items.findIndex(it => it && it.albumId === albumId);
  if(at < 0) return { prev: null, next: null };
  const find = (from, step) => {
    for(let i = from; i >= 0 && i < items.length; i += step) if(opensHere(items[i])) return items[i];
    return null;
  };
  return { prev: find(at - 1, -1), next: find(at + 1, 1) };
}

// Stepping is for a phone and the wide spread, not short mode (decision
// 15), and never in track order or select mode (decision 16).
export function canStepRecord(gf){
  return !!gf && gf.mode !== 'short' && !gf.reordering && !gf.selecting;
}

// What a next/previous button shows: `shown` false hides it outright (a
// mode where stepping is off); `present` false keeps its space but hides
// it, at an end of the list.
export function stepButtonState(gf, dir, neighbour){
  const word = dir === 'prev' ? 'Previous' : 'Next';
  const title = neighbour && typeof neighbour.album === 'string' ? neighbour.album : '';
  return { shown: canStepRecord(gf), present: !!neighbour, title,
    name: neighbour ? word + ' album, ' + title : word + ' album' };
}

// A sideways swipe below the cover: left brings the next record in from
// the right, right brings the previous one back.
export function swipeStep(dx){
  if(dx <= -GF_STEP_SWIPE_DISTANCE) return 'next';
  if(dx >= GF_STEP_SWIPE_DISTANCE) return 'prev';
  return null;
}
