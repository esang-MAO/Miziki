/* ================= credited people as rows (docs/72_GATEFOLD_CREDITS.md, GC2) =================
   The one look for a list of credited people, on the credits page's People
   tab (TH6, docs/71_THREADS.md) and inside the gatefold: a heading for each
   of Made it, Played on it and Behind the board, and a row for each name
   with what they did and a paper tag counting your other records they're on.
   How a name opens is handed in, so this stays outside the app's large
   import cycle. Text by textContent only. */
import { el } from '../util/dom.js';
import { initialsOf, foldPill } from './thread-page.js';
import { rolesLine } from './credit-roles.js';

// A group longer than this shows its first few until "Show all" is tapped.
export const GROUP_FOLD_OVER = 8;
export const GROUP_FOLD_SHOWS = 6;

export function personRow(p, open){
  const b = el('button', 'credit-person');
  b.type = 'button';
  b.appendChild(el('span', 'thread-avatar', initialsOf(p.name)));
  const text = el('span', 'thread-person-text');
  text.appendChild(el('b', null, p.name));
  text.appendChild(el('em', null, rolesLine(p.roles)));
  b.appendChild(text);
  if(p.others){
    const tag = el('span', 'credit-count', '+' + p.others + (p.others === 1 ? ' record' : ' records'));
    tag.setAttribute('aria-label', 'on ' + p.others + ' more of your records');
    b.appendChild(tag);
  }
  b.addEventListener('click', () => open(p.name));
  return b;
}

// Appends every group to `host`. `fold` keeps a long group short, with a
// pill that opens it in place.
export function appendCreditGroups(host, groups, {open, fold = false}){
  groups.forEach(g => {
    host.appendChild(el('h3', null, g.label));
    const rows = g.people.map(p => personRow(p, open));
    rows.forEach(r => host.appendChild(r));
    if(fold && rows.length > GROUP_FOLD_OVER) host.appendChild(foldPill(rows.slice(GROUP_FOLD_SHOWS), 'Show all ' + rows.length));
  });
}
