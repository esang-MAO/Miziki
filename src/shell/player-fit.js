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

let lastApplied = null;

export function fitPlayer(){
  const overlay = document.getElementById('playerOverlay');
  const stage = document.getElementById('platterStage');
  if(!overlay || !stage) return;
  if(isDesktopShell()){
    if(lastApplied !== null){ overlay.style.removeProperty('--platter-size'); lastApplied = null; }
    return;
  }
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
  const layout = document.querySelector('#playerOverlay .player-layout');
  if(!layout) return;
  fitPlayer();
  window.addEventListener('resize', fitPlayer);
  // Content changes (a two-line title, a chip appearing, Larger text) change
  // the layout's height without a window resize.
  if(typeof ResizeObserver === 'function') new ResizeObserver(fitPlayer).observe(layout);
}
