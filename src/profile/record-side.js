// PS3 (docs/50_PROFILE_SIDES.md decision 9): side B, the record. Three
// parts, top to bottom: the cover (up to four sleeves in a 2 by 2 grid,
// the owner's name and counts across the bottom, or a plain sleeve with
// just the name when there's nothing to show), the side B list (most
// played tracks on your own profile; a friend's liner notes since PS4) and
// the inner sleeve (found pressings, each disc half out of its sleeve).
// `extras` follow at the bottom (the Listening row, the digging list).
//
// Everything here is drawn from what the caller hands in, so the same
// function serves your own profile and a friend's crate (PS4): the caller
// builds the cover sleeves and the discs, since only it knows whose
// records they are and where their art lives.
//
// The cover's classes are record-front*, not record-cover*: the record
// sheet (social/screens/friend-store.js) already owns .record-cover.
import { el } from '../util/dom.js';

// {name, counts, covers: [node], list: {title, onAll, allLabel, rows: [{title,
// sub, count, note, anchor, slot, onTap}], empty}, sleeve: {title, items:
// [{disc, title, sub}], empty, footer, box}, extras: [node]}
//
// A row's `note` is a friend's sleeve note and `anchor` the track it's
// pinned to ("SIDE A · 1"); `slot` is an empty node the caller fills
// later (a friend's sticker); `onTap` makes the whole row one button.
// `sleeve.box`, when given, is filled later with fillRecordSleeve() (a
// friend's pressings arrive with their crate) instead of from `items`.
export function renderRecordSide({ name, counts, covers = [], list, sleeve, extras = [] }){
  const side = el('div', 'record-side');
  side.appendChild(recordCover(name, counts, covers));
  if(list) side.appendChild(recordList(list));
  if(sleeve) side.appendChild(recordSleeve(sleeve));
  extras.filter(Boolean).forEach(node => side.appendChild(node));
  return side;
}

function recordCover(name, counts, covers){
  const cover = el('div', 'record-front' + (covers.length ? '' : ' record-front--plain'));
  if(covers.length){
    const grid = el('div', 'record-front-grid');
    for(let i = 0; i < 4; i++){
      const cell = el('div', 'record-front-cell' + (covers[i] ? '' : ' record-front-cell--blank'));
      if(covers[i]) cell.appendChild(covers[i]);
      grid.appendChild(cell);
    }
    cover.appendChild(grid);
  }
  const band = el('div', 'record-front-band');
  band.appendChild(el('b', 'record-front-name', name || ''));
  if(counts) band.appendChild(el('span', 'record-front-counts', counts));
  cover.appendChild(band);
  return cover;
}

function sectionHead(title, onAll, allLabel){
  const head = el('div', 'store-section-head');
  head.appendChild(el('h2', 'p-label', title));
  if(onAll){
    const all = el('button', 'store-chev-link', (allLabel || 'All') + ' ›');
    all.addEventListener('click', onAll);
    head.appendChild(all);
  }
  return head;
}

function recordList({ title, onAll, allLabel, rows = [], empty }){
  const section = el('div', 'store-section record-list');
  section.appendChild(sectionHead(title, rows.length ? onAll : null, allLabel));
  if(!rows.length){
    section.appendChild(el('p', 'store-loading', empty || ''));
    return section;
  }
  const ol = el('ol', 'record-tracks');
  rows.forEach((row, i) => ol.appendChild(recordTrack(row, i)));
  section.appendChild(ol);
  return section;
}

function recordTrack(row, i){
  const li = el('li', 'record-track' + (row.onTap ? ' record-track--tap' : ''));
  const line = row.onTap ? el('button', 'record-track-row') : li;
  if(row.onTap){
    line.type = 'button';
    line.addEventListener('click', row.onTap);
    li.appendChild(line);
  }
  line.appendChild(el('span', 'record-track-pos', 'B' + (i + 1)));
  const text = el('span', 'record-track-name');
  text.appendChild(el('b', null, row.title));
  if(row.sub) text.appendChild(el('em', null, row.sub));
  if(row.note) text.appendChild(el('span', 'record-track-note', row.note));
  if(row.anchor) text.appendChild(el('span', 'record-track-anchor', row.anchor));
  if(row.slot) text.appendChild(row.slot);
  line.appendChild(text);
  if(row.count) line.appendChild(el('span', 'record-track-count', row.count));
  return li;
}

function recordSleeve({ title, items = [], empty, footer, box }){
  const section = el('div', 'store-section record-sleeve');
  section.appendChild(sectionHead(title));
  if(box) section.appendChild(box);
  else {
    const own = el('div', 'record-sleeve-box');
    fillRecordSleeve(own, items, empty);
    section.appendChild(own);
  }
  if(footer) section.appendChild(footer);
  return section;
}

// Fills (or refills) a sleeve box: the discs half out of their sleeves,
// or the `empty` line when there are none.
export function fillRecordSleeve(box, items = [], empty = ''){
  box.innerHTML = '';
  if(!items.length){
    box.appendChild(el('p', 'store-loading', empty));
    return box;
  }
  const row = el('div', 'record-sleeve-row');
  items.forEach(item => {
    const cell = el('div', 'record-sleeve-item');
    const pocket = el('div', 'record-sleeve-pocket');
    pocket.appendChild(item.disc);
    pocket.appendChild(el('span', 'record-sleeve-paper'));
    cell.appendChild(pocket);
    const cap = el('div', 'store-pressing-caption');
    cap.appendChild(el('b', null, item.title));
    if(item.sub) cap.appendChild(el('span', 'store-found-mono', item.sub));
    cell.appendChild(cap);
    row.appendChild(cell);
  });
  box.appendChild(row);
  return box;
}
