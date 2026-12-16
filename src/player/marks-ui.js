/* ================= bookmarks in the full player =================
   BM2 (docs/46_BOOKMARKS.md): the two ⋯ menu rows ("Mark this spot" with
   the position, "Marks" with the count) and the strip of numbered tags
   above #scrub, and (BM3) the dots on the record through marks-dots.js.
   Pure drawing on top of player/marks.js -- nothing here
   saves (the wiring calls queueSave()) or seeks on its own (jumpToMark()
   is handed seek(), so this module never imports the transport).

   renderMarks(t) is the one entry point for "the track changed": load()
   passes the new track, and every place that hides the other track rows
   (library/delete.js, shell/runout.js) passes null. The strip is rebuilt
   only when the track or its marks change, never on a tick. */
import { S } from '../state.js';
import { $ } from '../util/dom.js';
import { fmt } from '../util/text.js';
import { hapticTick } from '../ui/haptic.js';
import { isLongTrack, marksFor, marksAtLimit, addMark } from './marks.js';
import { holdCaption } from './caption-hold.js';
import { renderMarkDots } from './marks-dots.js';

let shownTrack = null;
let flagsSig = null;

export function renderMarks(t){
  shownTrack = t && isLongTrack(t) ? t : null;
  renderMarkRows();
  renderMarkFlags();
  renderMarkDots(shownTrack);   // BM3
}

// Called again just before the ⋯ menu opens, so the position beside
// "Mark this spot" is the one playing now.
export function renderMarkRows(){
  const t = shownTrack;
  const count = t ? marksFor(t).length : 0;
  const spot = $('#markSpotBtn'), list = $('#marksBtn'), divider = $('#markRowsDivider');
  if(divider) divider.style.display = t ? '' : 'none';
  if(spot){
    const show = !!t && !marksAtLimit(t);
    spot.style.display = show ? '' : 'none';
    if(show){
      const at = fmt(S.pos);
      $('#markSpotPos').textContent = at;
      spot.setAttribute('aria-label', 'Mark this spot, ' + at);
    }
  }
  if(list){
    list.style.display = count ? '' : 'none';
    $('#marksCount').textContent = String(count);
    list.setAttribute('aria-label', 'Marks, ' + count);
  }
}

export function flagLeftPct(at, duration){
  if(!(duration > 0)) return 0;
  return Math.min(100, Math.max(0, at / duration * 100));
}

function flagButton(m, duration){
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'mark-flag';
  b.dataset.n = String(m.n);
  b.style.left = flagLeftPct(m.at, duration) + '%';
  b.setAttribute('aria-label', 'Jump to mark ' + m.n + ', ' + fmt(m.at));
  const tag = document.createElement('span');
  tag.className = 'mark-flag-tag';
  tag.textContent = String(m.n);
  const line = document.createElement('span');
  line.className = 'mark-flag-line';
  b.append(tag, line);
  return b;
}

export function renderMarkFlags(){
  const strip = $('#markFlags');
  if(!strip) return;
  const t = shownTrack;
  const marks = t ? marksFor(t) : [];
  const sig = t ? t.id + '|' + t.duration + '|' + marks.map(m => m.at).join(',') : '';
  if(sig === flagsSig) return;
  flagsSig = sig;
  strip.replaceChildren(...marks.map(m => flagButton(m, t.duration)));
  strip.hidden = !marks.length;
}

// "Mark this spot": adds the mark and says so under the bar. A spot
// within 2 seconds of a mark names that mark instead (decision 9).
export function markThisSpot(t, sec){
  const result = addMark(t, sec);
  if(result.mark){
    holdCaption(result.added
      ? 'Marked at ' + fmt(result.mark.at)
      : 'Mark ' + result.mark.n + ' · ' + fmt(result.mark.at));
  }
  renderMarks(t);
  return result;
}

// A tag's tap (decisions 4 and 10): seek keeps play or pause as it was.
export function jumpToMark(t, n, seekFn){
  const mark = marksFor(t).find(m => m.n === n);
  if(!mark) return null;
  holdCaption('Mark ' + mark.n + ' · ' + fmt(mark.at));
  seekFn(mark.at);
  hapticTick();
  return mark;
}

// tests only
export function _resetMarksUi(){ shownTrack = null; flagsSig = null; }

// BM3: the track the rows, tags and dots are showing, or null.
export function marksTrack(){ return shownTrack; }
