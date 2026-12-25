/* ================= credited people as rows (docs/72_GATEFOLD_CREDITS.md, GC2) =================
   The one look for a list of credited people, on the credits page's People
   tab (TH6, docs/71_THREADS.md) and inside the gatefold: a heading for each
   of Made it, Played on it and Behind the board, and a row for each name
   with what they did and a paper tag counting your other records they're on.
   How a name opens is handed in, so this stays outside the app's large
   import cycle. Text by textContent only. */
import { el } from '../util/dom.js';
import { initialsOf } from './thread-page.js';
import { ROLE_BUCKETS, FEATURED } from './threads.js';

// A group longer than this shows its first few until "Show all" is tapped.
export const GROUP_FOLD_OVER = 8;
export const GROUP_FOLD_SHOWS = 6;

// "Producer, composer", "Keys, backing vocals": our own role names go lower
// case after the first; a role as the file words it ("MC") is left alone.
const OWN_ROLES = new Set(ROLE_BUCKETS.map(([, role]) => role).concat(FEATURED, 'Performer'));
export function rolesLine(roles){
  const line = roles.map((r, i) => (i && OWN_ROLES.has(r)) ? r.toLowerCase() : r).join(', ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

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
    const folds = fold && g.people.length > GROUP_FOLD_OVER;
    const extra = [];
    g.people.forEach((p, i) => {
      const row = personRow(p, open);
      if(folds && i >= GROUP_FOLD_SHOWS){ row.hidden = true; extra.push(row); }
      host.appendChild(row);
    });
    if(!folds) return;
    const more = el('button', 'credit-more');
    more.type = 'button';
    const label = shown => {
      more.textContent = shown ? 'Show fewer' : 'Show all ' + g.people.length;
      more.setAttribute('aria-expanded', String(shown));
    };
    label(false);
    more.addEventListener('click', () => {
      const show = extra[0].hidden;
      extra.forEach(r => { r.hidden = !show; });
      label(show);
    });
    host.appendChild(more);
  });
}
