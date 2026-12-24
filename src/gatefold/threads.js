/* ================= the gatefold's threads =================
   TH1 (docs/71_THREADS.md): under a record's credits, the people, label
   and year it shares with the rest of your crate (library/threads.js's
   threadsForAlbum()), up to four, each a row that opens that thread's page.
   The ways to open a page and the covers are handed in, so this file stays
   outside the app's large import cycle. Text by textContent only. */
import { el } from '../util/dom.js';
import { threadsForAlbum } from '../library/threads.js';

export const THREADS_HEADING = 'THREADS IN YOUR CRATE';

function stack(thread, ix, thumbFor){
  const s = el('span', 'gf-thread-stack');
  s.setAttribute('aria-hidden', 'true');
  thread.records.slice(0, 3).forEach(id => {
    const src = thumbFor(id);
    const cover = el('span', 'gf-thread-cover');
    if(src){
      const im = document.createElement('img');
      im.src = src; im.alt = ''; im.loading = 'lazy'; im.decoding = 'async';
      cover.appendChild(im);
    }
    s.appendChild(cover);
  });
  return s;
}

// Appends the heading and rows to `host`, or nothing when the record
// shares nothing. deps: {openPerson(name), openThread(kind, name), thumbFor(albumId)}.
export function appendGatefoldThreads(host, albumId, deps){
  const threads = threadsForAlbum(albumId);
  if(!threads.length) return;
  host.appendChild(el('p', 'gf-liner-label gf-inside-head', THREADS_HEADING));
  const list = el('div', 'gf-threads');
  threads.forEach(th => {
    const b = el('button', 'gf-thread');
    b.type = 'button';
    b.setAttribute('aria-label', th.name + ', ' + th.sub);
    b.appendChild(stack(th, null, deps.thumbFor));
    const text = el('span', 'gf-thread-text');
    text.appendChild(el('b', null, th.name));
    text.appendChild(el('em', null, th.sub));
    b.appendChild(text);
    b.appendChild(el('span', 'gf-thread-chev', '\u203a'));
    b.addEventListener('click', () => th.kind === 'person' ? deps.openPerson(th.name) : deps.openThread(th.kind, th.name));
    list.appendChild(b);
  });
  host.appendChild(list);
}
