// FT2 (docs/41_FIT.md): the full player fits on one screen on any phone.
// The platter is the one piece that can give up size, so when the open
// player's content is taller than the screen, the platter shrinks by
// exactly the overflow (it's square, so width lost = height lost), down to
// a floor. This replaces five max-height:700px rules that only covered the
// shortest phones and left every phone between ~700 and ~800pt scrolling.
//
// FX1 (Ken, Dec 23: "The platter/record should never change in size"):
// the size is worked out for the screen, never for the song. The title and
// the artist and album line are one line each and scroll sideways when
// they're too long (util/line-ticker.js); the sound line always has room
// for two lines (03-sleeve-pull.css). So the only rows that still come and
// go between songs, the look line under the sound line and the resting
// card, are measured at their largest (.fit-measure) and the result is the
// same for every song. Measured live rather than predicted because "Larger
// text" and each phone's fonts change every row's height. The overlay is
// always laid out (closed = translated off screen), so the measurement is
// the same whether it's open or not; nothing here touches the open
// ceremony or any audio path (CLAUDE.md refactor rule 9).
import { isDesktopShell } from '../util/viewport.js';
import { fitLineTicker, clearLineTicker } from '../util/line-ticker.js';

export const PLATTER_MIN_PX = 160;

// natural: the platter's width with no override. overflow: how many px the
// player is taller than its box at that natural size. Returns the px size
// to set, or null for "no override needed".
export function fittedPlatterSize(natural, overflow, min = PLATTER_MIN_PX){
  if(!(natural > 0) || !(overflow > 0)) return null;
  return Math.max(Math.min(min, natural), Math.floor(natural - overflow));
}

// Focus and Lyrics lay the player out their own way; the platter keeps the
// size the ordinary view gave it rather than being measured there.
export const OWN_LAYOUT_CLASSES = ['focus-on', 'lyrics-on'];

let lastApplied = null;

function fitLines(){
  for(const id of ['trackName', 'trackBy']){
    const box = document.getElementById(id);
    if(!box) continue;
    if(isDesktopShell()) clearLineTicker(box); else fitLineTicker(box);
  }
}

export function fitPlayer(){
  const overlay = document.getElementById('playerOverlay');
  const stage = document.getElementById('platterStage');
  if(!overlay || !stage) return;
  if(isDesktopShell()){
    fitLines();
    if(lastApplied !== null){ overlay.style.removeProperty('--platter-size'); lastApplied = null; }
    return;
  }
  if(!OWN_LAYOUT_CLASSES.some(c => overlay.classList.contains(c))){
    // Measure at the natural size with every row at its largest, then set
    // the override (if any) in the same frame, so a ResizeObserver sees one
    // final size, not a flicker.
    overlay.classList.add('fit-measure');
    overlay.style.removeProperty('--platter-size');
    const natural = stage.getBoundingClientRect().width;
    const overflow = overlay.scrollHeight - overlay.clientHeight;
    overlay.classList.remove('fit-measure');
    const size = fittedPlatterSize(natural, overflow);
    if(size !== null) overlay.style.setProperty('--platter-size', size + 'px');
    else overlay.style.removeProperty('--platter-size');
    lastApplied = size;
  }
  fitLines();
}

export function wirePlayerFit(){
  if(!document.getElementById('playerOverlay')) return;
  fitPlayer();
  window.addEventListener('resize', fitPlayer);
  // The title and the line under it change height only with Larger text
  // now (one line each), and change width with the screen; both are
  // watched. Not .player-layout or .stage-info: on phones both are
  // display:contents (23-desktop.css), which has no box, so a
  // ResizeObserver on them never reports a change.
  const title = document.getElementById('trackName');
  const by = document.getElementById('trackBy');
  if(typeof ResizeObserver === 'function'){
    const ro = new ResizeObserver(fitPlayer);
    for(const el of [title, by]) if(el) ro.observe(el);
  }
  // A new title or artist and album line is judged for scrolling before
  // it is ever painted, even when it's the same height as the last one.
  if(typeof MutationObserver === 'function'){
    for(const el of [title, by]) if(el){
      new MutationObserver(fitPlayer).observe(el, { childList: true, characterData: true, subtree: true });
    }
  }
}
