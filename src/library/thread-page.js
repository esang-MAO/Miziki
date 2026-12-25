/* ================= a thread's own page =================
   TH2 (docs/71_THREADS.md): tapping a label, a genre or a year opens its
   records, not a plain list of songs: a line of sleeves oldest to newest,
   Play all and Shuffle, and whose they are. A person's page is
   person-page.js, which shares the parts below.

   Everything that lives in the app's large import cycle (the song rows,
   opening a record, the queue, thumbnails) is handed in as `deps`, so this
   file stays outside it. Text goes in by textContent only. */
import { el } from '../util/dom.js';
import { threadPage, threadPageSub } from './threads.js';

export function initialsOf(name){
  const words = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
}

export function coverNode(row, deps){
  const src = deps.thumbFor(row.albumId, row.idx);
  if(!src) return el('span', 'thread-sleeve-blank', row.album);
  const im = document.createElement('img');
  im.src = src; im.alt = ''; im.loading = 'lazy'; im.decoding = 'async';
  return im;
}

function sleeveButton(row, deps, rows){
  const b = el('button', 'thread-sleeve');
  b.type = 'button';
  b.setAttribute('aria-label', row.album + ', ' + row.artist + (row.year ? ', ' + row.year : ''));
  b.appendChild(coverNode(row, deps));
  b.appendChild(el('span', 'thread-sleeve-year', row.year ? String(row.year) : '\u2014'));
  b.addEventListener('click', () => deps.openRecord(row, rows));
  return b;
}

export function nameRow(name, sub, onTap){
  const b = el('button', 'thread-person');
  b.type = 'button';
  b.appendChild(el('span', 'thread-avatar', initialsOf(name)));
  const text = el('span', 'thread-person-text');
  text.appendChild(el('b', null, name));
  if(sub) text.appendChild(el('em', null, sub));
  b.appendChild(text);
  b.addEventListener('click', onTap);
  return b;
}

export function shuffledCopy(list, rand = Math.random){
  const out = list.slice();
  for(let i = out.length - 1; i > 0; i--){ const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export function playActions(label, idx, deps){
  const actions = el('div', 'thread-actions');
  const play = el('button', 'cta', label);
  play.type = 'button';
  play.addEventListener('click', () => deps.setQueue(idx, 0, true));
  const shuffle = el('button', 'cta ghost', 'Shuffle');
  shuffle.type = 'button';
  shuffle.addEventListener('click', () => deps.setQueue(shuffledCopy(idx), 0, true));
  actions.append(play, shuffle);
  return actions;
}

// Hides `rows` behind a pill that shows and hides them in place.
export function foldPill(rows, label){
  const more = el('button', 'credit-more');
  more.type = 'button';
  const show = on => {
    rows.forEach(r => { r.hidden = !on; });
    more.textContent = on ? 'Show fewer' : label;
    more.setAttribute('aria-expanded', String(on));
  };
  show(false);
  more.addEventListener('click', () => show(rows[0].hidden));
  return more;
}

// Draws the page into `host`. Returns false when there's nothing to show.
export function renderThreadPage(host, kind, key, deps){
  const page = threadPage(kind, key);
  if(!page || !page.records.length) return false;
  host.appendChild(el('p', 'thread-sub', threadPageSub(page)));
  const line = el('div', 'thread-line');
  page.records.forEach(r => line.appendChild(sleeveButton(r, deps, page.records)));
  host.append(line, playActions('Play all ' + page.records.length, page.records.flatMap(r => r.idx), deps));
  if(page.workedWith.length){
    host.appendChild(el('h3', 'thread-head', 'Artists'));
    page.workedWith.slice(0, 8).forEach(w => host.appendChild(nameRow(w.name, w.count + ' record' + (w.count === 1 ? '' : 's'), () => deps.openName(w.name))));
  }
  return true;
}
