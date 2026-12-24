/* ================= a thread's own page =================
   TH2 (docs/71_THREADS.md): tapping a credited name, a label, a genre or a
   year opens their records, not a plain list of songs: a line of sleeves
   oldest to newest, Play all and Shuffle, who they're shared with, and
   (for a person) the songs that credit them under each record.

   Everything that lives in the app's large import cycle (the song rows,
   opening a record, the queue, thumbnails) is handed in as `deps`, so this
   file stays outside it. Text goes in by textContent only. */
import { el } from '../util/dom.js';
import { threadPage, threadPageSub } from './threads.js';

export function initialsOf(name){
  const words = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
}

function sleeveButton(row, deps, rows){
  const b = el('button', 'thread-sleeve');
  b.type = 'button';
  b.setAttribute('aria-label', row.album + ', ' + row.artist + (row.year ? ', ' + row.year : ''));
  const src = deps.thumbFor(row.albumId, row.idx);
  if(src){
    const im = document.createElement('img');
    im.src = src; im.alt = ''; im.loading = 'lazy'; im.decoding = 'async';
    b.appendChild(im);
  } else b.appendChild(el('span', 'thread-sleeve-blank', row.album));
  b.appendChild(el('span', 'thread-sleeve-year', row.year ? String(row.year) : '\u2014'));
  b.addEventListener('click', () => deps.openRecord(row, rows));
  return b;
}

function nameRow(name, sub, onTap){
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

function roleChips(page, active, onPick){
  const row = el('div', 'thread-chips');
  [{role: null, label: 'All'}, ...page.roles.map(r => ({role: r.role, label: r.role.charAt(0).toUpperCase() + r.role.slice(1)}))]
    .forEach(c => {
      const b = el('button', 'thread-chip' + (c.role === active ? ' is-on' : ''), c.label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(c.role === active));
      b.addEventListener('click', () => onPick(c.role));
      row.appendChild(b);
    });
  return row;
}

export function shuffledCopy(list, rand = Math.random){
  const out = list.slice();
  for(let i = out.length - 1; i > 0; i--){ const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

function playable(rows, kind){
  return rows.flatMap(r => kind === 'person' ? r.credited : r.idx);
}

// Draws the page into `host`. Returns false when there's nothing to show.
export function renderThreadPage(host, kind, key, deps){
  const page = threadPage(kind, key);
  if(!page || !page.records.length) return false;
  const draw = active => {
    host.replaceChildren();
    const rows = active ? page.records.filter(r => r.roles.includes(active)) : page.records;
    host.appendChild(el('p', 'thread-sub', threadPageSub(page)));
    if(kind === 'person' && page.roles.length > 1) host.appendChild(roleChips(page, active, draw));
    const line = el('div', 'thread-line');
    rows.forEach(r => line.appendChild(sleeveButton(r, deps, rows)));
    host.appendChild(line);
    const idx = playable(rows, kind);
    const actions = el('div', 'thread-actions');
    const play = el('button', 'cta', 'Play all ' + rows.length);
    play.type = 'button';
    play.addEventListener('click', () => deps.setQueue(idx, 0, true));
    const shuffle = el('button', 'cta ghost', 'Shuffle');
    shuffle.type = 'button';
    shuffle.addEventListener('click', () => deps.setQueue(shuffledCopy(idx), 0, true));
    actions.append(play, shuffle);
    host.appendChild(actions);
    if(page.workedWith.length){
      host.appendChild(el('h3', 'thread-head', kind === 'person' ? 'Worked with' : 'Artists'));
      page.workedWith.slice(0, 8).forEach(w => host.appendChild(nameRow(w.name,
        w.count + (kind === 'person' ? ' record' + (w.count === 1 ? '' : 's') + ' together' : ' record' + (w.count === 1 ? '' : 's')),
        () => deps.openName(w.name))));
    }
    if(kind === 'person'){
      rows.forEach(r => {
        host.appendChild(el('h3', 'thread-head thread-rec-head',
          r.album + ' \u00b7 ' + r.artist + (r.roles.length ? ' \u00b7 ' + r.roles.join(', ') : '')));
        const ul = el('ul', 'tracklist');
        r.credited.forEach((i, pos) => ul.appendChild(deps.songRow(i, r.credited, pos)));
        host.appendChild(ul);
      });
      if(deps.afterPerson) deps.afterPerson(host, page);
    }
  };
  draw(null);
  return true;
}
