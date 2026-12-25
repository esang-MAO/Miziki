/* ================= a credited person's page (docs/72_GATEFOLD_CREDITS.md, GC8) =================
   What a name in the credits opens: each of your albums they're on, its
   cover first, and right under it the songs that credit them, numbered as
   the album numbers them. The job pills filter songs and albums alike, a
   long album folds, and who they worked with comes last.

   Like thread-page.js, everything inside the app's large import cycle is
   handed in as `deps`. Text goes in by textContent only. */
import { el } from '../util/dom.js';
import { threadPage } from './threads.js';
import { rolesLine } from './credit-roles.js';
import { coverNode, nameRow, playActions, foldPill } from './thread-page.js';

// An album with more credited songs than this shows its first few until
// "Show all" is tapped.
export const SONGS_FOLD_OVER = 6;
export const SONGS_FOLD_SHOWS = 5;

const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const lowFirst = s => /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;

// "2 of 11 songs · producer, composer"; a single needs no count
export function albumCreditLine(songs, total){
  const roles = rolesLine([...new Set(songs.flatMap(s => s.roles))]);
  if(total < 2) return roles;
  return (songs.length === total ? 'Every song' : songs.length + ' of ' + total + ' songs') + ' \u00b7 ' + lowFirst(roles);
}

function rolePills(page, active, onPick){
  const row = el('div', 'thread-chips');
  [null, ...page.roles.map(r => r.role)].forEach(role => {
    const b = el('button', 'thread-chip' + (role === active ? ' is-on' : ''), role ? rolesLine([role]) : 'All');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(role === active));
    b.addEventListener('click', () => onPick(role));
    row.appendChild(b);
  });
  return row;
}

function albumRow(a, albums, deps){
  const b = el('button', 'person-album');
  b.type = 'button';
  b.appendChild(coverNode(a, deps));
  const text = el('span', 'person-album-text');
  text.append(el('b', null, a.album), el('em', null, a.artist + (a.year ? ' \u00b7 ' + a.year : '')), el('em', null, albumCreditLine(a.songs, a.idx.length)));
  const chev = el('span', 'gf-thread-chev', '\u203a');
  chev.setAttribute('aria-hidden', 'true');
  b.append(text, chev);
  b.addEventListener('click', () => deps.openRecord(a, albums));
  return b;
}

function songList(a, queue, deps){
  const ul = el('ul', 'tracklist person-songs');
  // which job, only when they had different ones on this album
  const mixed = new Set(a.songs.map(s => s.roles.join())).size > 1;
  const rows = a.songs.map(s => deps.songRow(s.idx, queue, {track: s.track, sub: mixed ? rolesLine(s.roles) : ''}));
  rows.forEach(li => ul.appendChild(li));
  return {ul, rows};
}

// Draws the page into `host`. Returns false when nothing credits them.
export function renderPersonPage(host, name, deps){
  const page = threadPage('person', name);
  if(!page || !page.records.length) return false;
  const draw = active => {
    host.replaceChildren();
    const albums = page.records.map(r => active ? {...r, songs: r.songs.filter(s => s.roles.includes(active))} : r).filter(r => r.songs.length);
    const idx = albums.flatMap(a => a.songs.map(s => s.idx));
    const title = el('div', 'artist-page-title');
    title.append(el('h1', 'p-title artist-page-name', page.title),
      el('p', 'artist-page-meta', (active ? rolesLine([active]) : 'Credited') + ' on ' + count(idx.length, 'song') + ', ' + count(albums.length, 'album')));
    host.appendChild(title);
    if(page.roles.length > 1) host.appendChild(rolePills(page, active, draw));
    host.appendChild(playActions('Play ' + count(idx.length, 'song'), idx, deps));
    albums.forEach(a => {
      host.appendChild(albumRow(a, albums, deps));
      const {ul, rows} = songList(a, idx, deps);
      host.appendChild(ul);
      if(rows.length > SONGS_FOLD_OVER) host.appendChild(foldPill(rows.slice(SONGS_FOLD_SHOWS), 'Show all ' + rows.length + ' songs'));
    });
    if(page.workedWith.length){
      host.appendChild(el('h3', 'thread-head', 'Worked with'));
      page.workedWith.slice(0, 8).forEach(w => host.appendChild(nameRow(w.name, count(w.count, 'album') + ' together', () => deps.openName(w.name))));
    }
    if(deps.afterPerson) deps.afterPerson(host, page);
  };
  draw(null);
  return true;
}
