/* ================= an artist page's "Linked to" =================
   TH9 (docs/71_THREADS.md): the shortest path from this artist to up to
   three others in your crate, through the people they share
   (library/threads.js's linkPaths()). A chip picks the artist; the path
   reads name by name, each line saying how the next name joins; Play the
   path plays the records along it in order.

   Opening a name and the queue are handed in, so this file stays outside
   the app's large import cycle. Text by textContent only. */
import { el } from '../util/dom.js';
import { linkPaths } from './threads.js';
import { initialsOf } from './thread-page.js';

const stepsText = n => n + (n === 1 ? ' step away' : ' steps away');

function pathEl(link, deps){
  const box = el('div', 'linked-path');
  link.path.forEach((node, k) => {
    if(k) box.appendChild(el('p', 'linked-line', node.line));
    const b = el('button', 'thread-person linked-node');
    b.type = 'button';
    b.appendChild(el('span', 'thread-avatar', initialsOf(node.name)));
    const text = el('span', 'thread-person-text');
    text.appendChild(el('b', null, node.name));
    if(k === link.path.length - 1) text.appendChild(el('em', null, stepsText(link.steps)));
    b.appendChild(text);
    b.addEventListener('click', () => deps.openName(node.name));
    box.appendChild(b);
  });
  return box;
}

// The records along a path, in order, each once, as one queue.
export function pathQueue(link, recordIdx){
  const seen = new Set(), out = [];
  link.path.forEach(node => {
    if(!node.albumId || seen.has(node.albumId)) return;
    seen.add(node.albumId);
    out.push(...recordIdx(node.albumId));
  });
  return out;
}

// deps: {openName(name), setQueue(idx, pos, play), recordIdx(albumId)}.
export function appendLinkedShelf(host, artist, deps){
  const links = linkPaths(artist);
  if(!links.length) return;
  host.appendChild(el('h3', 'artist-eyebrow', 'Linked to'));
  const wrap = el('div', 'linked-shelf');
  const draw = pick => {
    wrap.replaceChildren();
    const chips = el('div', 'thread-chips');
    links.forEach((l, k) => {
      const c = el('button', 'thread-chip' + (k === pick ? ' is-on' : ''), l.name);
      c.type = 'button';
      c.setAttribute('aria-pressed', String(k === pick));
      c.addEventListener('click', () => draw(k));
      chips.appendChild(c);
    });
    wrap.appendChild(chips);
    wrap.appendChild(pathEl(links[pick], deps));
    const play = el('button', 'cta ghost linked-play', 'Play the path');
    play.type = 'button';
    play.addEventListener('click', () => {
      const idx = pathQueue(links[pick], deps.recordIdx);
      if(idx.length) deps.setQueue(idx, 0, true);
    });
    wrap.appendChild(play);
  };
  draw(0);
  host.appendChild(wrap);
}
