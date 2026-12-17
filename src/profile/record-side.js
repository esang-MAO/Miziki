// PS3 (docs/50_PROFILE_SIDES.md decision 9): side B, the record. Three
// parts, top to bottom: the cover (up to four sleeves in a 2 by 2 grid,
// the owner's name and counts across the bottom, or a plain sleeve with
// just the name when there's nothing to show), the side B list (most
// played tracks on your own profile; a friend's liner notes in PS4) and
// the inner sleeve (found pressings, each disc half out of its sleeve).
// `extras` follow at the bottom (the Listening row, the digging list).
//
// Everything here is drawn from what the caller hands in, so the same
// function serves your own profile now and a friend's crate in PS4: the
// caller builds the cover sleeves and the discs, since only it knows
// whose records they are and where their art lives.
import { el } from '../util/dom.js';

// {name, counts, covers: [node], list: {title, onAll, allLabel, rows: [{title,
// sub, count}], empty}, sleeve: {title, items: [{disc, title, sub}], empty,
// footer}, extras: [node]}
export function renderRecordSide({ name, counts, covers = [], list, sleeve, extras = [] }){
  const side = el('div', 'record-side');
  side.appendChild(recordCover(name, counts, covers));
  if(list) side.appendChild(recordList(list));
  if(sleeve) side.appendChild(recordSleeve(sleeve));
  extras.filter(Boolean).forEach(node => side.appendChild(node));
  return side;
}

function recordCover(name, counts, covers){
  const cover = el('div', 'record-cover' + (covers.length ? '' : ' record-cover--plain'));
  if(covers.length){
    const grid = el('div', 'record-cover-grid');
    for(let i = 0; i < 4; i++){
      const cell = el('div', 'record-cover-cell' + (covers[i] ? '' : ' record-cover-cell--blank'));
      if(covers[i]) cell.appendChild(covers[i]);
      grid.appendChild(cell);
    }
    cover.appendChild(grid);
  }
  const band = el('div', 'record-cover-band');
  band.appendChild(el('b', 'record-cover-name', name || ''));
  if(counts) band.appendChild(el('span', 'record-cover-counts', counts));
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
  rows.forEach((row, i) => {
    const li = el('li', 'record-track');
    li.appendChild(el('span', 'record-track-pos', 'B' + (i + 1)));
    const text = el('span', 'record-track-name');
    text.appendChild(el('b', null, row.title));
    if(row.sub) text.appendChild(el('em', null, row.sub));
    li.appendChild(text);
    if(row.count) li.appendChild(el('span', 'record-track-count', row.count));
    ol.appendChild(li);
  });
  section.appendChild(ol);
  return section;
}

function recordSleeve({ title, items = [], empty, footer }){
  const section = el('div', 'store-section record-sleeve');
  section.appendChild(sectionHead(title));
  if(items.length){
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
    section.appendChild(row);
  } else {
    section.appendChild(el('p', 'store-loading', empty || ''));
  }
  if(footer) section.appendChild(footer);
  return section;
}
