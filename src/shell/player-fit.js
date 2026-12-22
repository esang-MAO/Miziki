// FT2 (docs/41_FIT.md): the full player fits on one screen on any phone.
// The platter is the one piece that can give up size, so when the open
// player's content is taller than the screen, the platter shrinks by
// exactly the overflow (it's square, so width lost = height lost), down to
// a floor. This replaces five max-height:700px rules that only covered the
// shortest phones and left every phone between ~700 and ~800pt scrolling.
//
// Measured live rather than predicted because the title can wrap to two
// lines, chips come and go, and "Larger text" changes every row's height.
// The overlay is always laid out (closed = translated off screen), so the
// measurement is the same whether it's open or not; nothing here touches
// the open ceremony or any audio path (CLAUDE.md refactor rule 9).
import { isDesktopShell } from '../util/viewport.js';

export const PLATTER_MIN_PX = 160;

// natural: the platter's width with no override. overflow: how many px the
// player is taller than its box at that natural size. Returns the px size
// to set, or null for "no override needed".
export function fittedPlatterSize(natural, overflow, min = PLATTER_MIN_PX){
  if(!(natural > 0) || !(overflow > 0)) return null;
  return Math.max(Math.min(min, natural), Math.floor(natural - overflow));
}

// A title is set large on one or two lines. Past that it steps down to a
// smaller size (.long-title, 03-sleeve-pull.css), so it can't take the room
// the controls need.
export const TITLE_MAX_LINES = 2;

// lineTops: the top of each line box. Counted rather than worked out from
// the height, since the title's line-height is the font's own ("normal").
export function titleIsLong(lineTops){
  return new Set(lineTops.map(Math.round)).size > TITLE_MAX_LINES;
}

function fitTitle(title){
  title.classList.remove('long-title');   // always judged at the large size
  const range = document.createRange();
  range.selectNodeContents(title);
  title.classList.toggle('long-title', titleIsLong([...range.getClientRects()].map(r => r.top)));
}

let lastApplied = null;

export function fitPlayer(){
  const overlay = document.getElementById('playerOverlay');
  const stage = document.getElementById('platterStage');
  if(!overlay || !stage) return;
  const title = document.getElementById('trackName');
  if(isDesktopShell()){
    if(title) title.classList.remove('long-title');
    if(lastApplied !== null){ overlay.style.removeProperty('--platter-size'); lastApplied = null; }
    return;
  }
  if(title) fitTitle(title);
  // Measure at the natural size, then set the override (if any) in the
  // same frame, so a ResizeObserver sees one final size, not a flicker.
  overlay.style.removeProperty('--platter-size');
  const natural = stage.getBoundingClientRect().width;
  const overflow = overlay.scrollHeight - overlay.clientHeight;
  const size = fittedPlatterSize(natural, overflow);
  if(size !== null) overlay.style.setProperty('--platter-size', size + 'px');
  lastApplied = size;
}

export function wirePlayerFit(){
  if(!document.getElementById('playerOverlay')) return;
  fitPlayer();
  window.addEventListener('resize', fitPlayer);
  // The title and the line under it are what change height from song to song
  // (and with Larger text), so they're what is watched. Not .player-layout
  // or .stage-info: on phones both are display:contents (23-desktop.css),
  // which has no box, so a ResizeObserver on them never reports a change.
  const title = document.getElementById('trackName');
  const by = document.getElementById('trackBy');
  if(typeof ResizeObserver === 'function'){
    const ro = new ResizeObserver(fitPlayer);
    for(const el of [title, by]) if(el) ro.observe(el);
  }
  // A new title is fitted before it is ever painted, and a title that wraps
  // to the same height as the last one is still judged afresh.
  if(title && typeof MutationObserver === 'function'){
    new MutationObserver(fitPlayer).observe(title, { childList: true, characterData: true, subtree: true });
  }
}
