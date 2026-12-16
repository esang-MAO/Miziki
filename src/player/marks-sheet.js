/* ================= the Marks list =================
   BM3 (docs/46_BOOKMARKS.md decisions 5, 9, 14): every mark in the
   playing track, opened from the ⋯ menu's "Marks" row. A row's tap jumps
   there and closes the list; its × removes the mark at once, with no
   confirm. "Mark this spot" sits at the bottom, with the position playing
   now, until the track holds 20 marks. Same sheet shape as the sleep
   timer (player/sleep-timer.js): sheetHeader() built once, the body
   rebuilt on each change, text by textContent only. Loaded on first
   open (wiring/marks.js), so launch never needs it. */
import { S, current } from '../state.js';
import { $, el } from '../util/dom.js';
import { fmt } from '../util/text.js';
import { sheetHeader } from '../ui/parts.js';
import { openLayer, closeLayer } from '../shell/nav-stack.js';
import { queueSave } from '../storage/meta.js';
import { seek } from './transport.js';
import { drawTime } from './clock.js';
import { isLongTrack, marksFor, marksAtLimit, removeMark, MAX_MARKS } from './marks.js';
import { renderMarks, markThisSpot, jumpToMark } from './marks-ui.js';

let headBuilt = false;
let sheetTrack = null;
let refreshTimer = null;

function markRow(t, m){
  const row = el('div', 'marks-row');
  const go = el('button', 'marks-row-go');
  go.type = 'button';
  go.setAttribute('aria-label', 'Jump to mark ' + m.n + ', ' + fmt(m.at));
  go.append(el('span', 'mark-flag-tag', String(m.n)), el('span', 'marks-row-time', fmt(m.at)));
  go.addEventListener('click', () => {
    jumpToMark(t, m.n, seek);
    closeLayer('marks');
  });
  const remove = el('button', 'marks-row-x', '×');
  remove.type = 'button';
  remove.setAttribute('aria-label', 'Remove mark ' + m.n);
  remove.addEventListener('click', () => {
    if(removeMark(t, m.n)) queueSave();
    renderMarks(t);
    renderMarksSheet();
  });
  row.append(go, remove);
  return row;
}

function renderFoot(t){
  const foot = $('#marksFoot');
  foot.replaceChildren();
  if(marksAtLimit(t)){
    foot.appendChild(el('p', 'marks-sheet-note', MAX_MARKS + ' marks is the most one track can hold.'));
    return;
  }
  const add = el('button', 'p-btn marks-sheet-add', 'Mark this spot · ' + fmt(S.pos));
  add.type = 'button';
  add.id = 'marksAddBtn';
  add.addEventListener('click', () => {
    if(markThisSpot(t, S.pos).added) queueSave();
    drawTime();
    renderMarksSheet();
  });
  foot.appendChild(add);
}

export function renderMarksSheet(){
  const t = sheetTrack;
  if(!t) return;
  $('#marksSheetTrack').textContent = t.tags ? t.tags.title : t.name;
  const list = $('#marksList');
  const marks = marksFor(t);
  list.replaceChildren(...(marks.length
    ? marks.map(m => markRow(t, m))
    : [el('p', 'marks-sheet-note', 'No marks on this track yet.')]));
  renderFoot(t);
}

// Keeps the bottom button's position current while the list is open, and
// follows the record on if the track changes underneath it.
function refreshOpenSheet(){
  const t = current();
  if(!isLongTrack(t)){ closeLayer('marks'); return; }
  if(t !== sheetTrack){ sheetTrack = t; renderMarksSheet(); return; }
  const add = $('#marksAddBtn');
  if(add) add.textContent = 'Mark this spot · ' + fmt(S.pos);
}

export function openMarksSheet(){
  sheetTrack = current();
  if(!isLongTrack(sheetTrack)){ sheetTrack = null; return; }
  if(!headBuilt){
    const head = sheetHeader('Marks');
    head.closeBtn.addEventListener('click', () => closeLayer('marks'));
    $('#marksHead').appendChild(head);
    headBuilt = true;
  }
  renderMarksSheet();
  const overlay = $('#marksOverlay');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  clearInterval(refreshTimer);
  refreshTimer = setInterval(refreshOpenSheet, 1000);
  openLayer('marks', closeMarksSheet, { container: overlay });
}

export function closeMarksSheet(){
  clearInterval(refreshTimer);
  refreshTimer = null;
  sheetTrack = null;
  const overlay = $('#marksOverlay');
  overlay.classList.remove('open');
  overlay.setAttribute('aria-hidden', 'true');
}
