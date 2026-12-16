/* ================= bookmark dots on the record =================
   BM3 (docs/46_BOOKMARKS.md decision 11): one small manila dot per mark,
   on the needle dot's line (straight up from the spindle), at the radius
   the needle will be at when it reaches that mark --
   record-art/grooves.js's needleRadiusPct() for the playing track's band,
   the same sum player/clock.js uses to place #needleRing. #markDots is a
   sibling of .disc, like #needleRing, so it never spins. Redrawn only
   when the track, its side's bands or its marks change. */
import { S } from '../state.js';
import { $ } from '../util/dom.js';
import { needleRadiusPct } from '../record-art/grooves.js';
import { marksFor } from './marks.js';

let dotsSig = null;

// The dot's top, as a percent of the platter box: the needle ring at
// radius r% has an inset of (100-r)/2% (clock.js), and its dot sits on
// the ring's top edge.
export function markDotTopPct(bands, activeIdx, at, duration){
  const frac = duration > 0 ? at / duration : 0;
  const r = needleRadiusPct(bands, activeIdx, frac);
  return (100 - r) / 2;
}

function activeBandIdx(){
  const sideIdx = S.sideTrackIdx;
  const i = sideIdx ? sideIdx.indexOf(S.index) : -1;
  return i >= 0 ? i : 0;
}

export function renderMarkDots(t){
  const layer = $('#markDots');
  if(!layer) return;
  const marks = t ? marksFor(t) : [];
  const idx = activeBandIdx();
  const band = S.sideBands && S.sideBands[idx];
  const sig = t ? [t.id, t.duration, idx, band ? band.startPct + ':' + band.endPct : '', marks.map(m => m.at).join(',')].join('|') : '';
  if(sig === dotsSig) return;
  dotsSig = sig;
  layer.replaceChildren(...marks.map(m => {
    const dot = document.createElement('span');
    dot.className = 'mark-dot';
    dot.style.top = markDotTopPct(S.sideBands, idx, m.at, t.duration) + '%';
    return dot;
  }));
}

// tests only
export function _resetMarkDots(){ dotsSig = null; }
