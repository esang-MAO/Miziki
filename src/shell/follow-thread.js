/* ================= follow a thread =================
   TH4 (docs/71_THREADS.md): when a record plays through to the end and
   nothing is left in the queue, a small "From here" card offers up to three
   records it leads to (library/threads.js's followPicks()), each with the
   tie that links them ("Kojo Mensah produced both"). It sits where the mini
   player sits, since the player closes at a record's end on a phone.
   Nothing plays from here: a tap opens that record, the way a crate tap
   does, and the next play, the × or a tap hides the card.

   How a record is opened is handed in once (setFollowOpener(), wiring/
   library-view.js), and covers come in the same way, so this file stays
   outside the app's large import cycle. Text by textContent only. */
import { current } from '../state.js';
import { $, el } from '../util/dom.js';
import { followPicks } from '../library/threads.js';

let openRecord = null, thumbFor = () => '';
export function setFollowOpener(open, thumbs){ openRecord = open; if(thumbs) thumbFor = thumbs; }

export function hideFollowThread(){
  const card = $('#followThread');
  if(card) card.hidden = true;
}

function pickRow(p){
  const b = el('button', 'follow-pick');
  b.type = 'button';
  b.setAttribute('aria-label', p.album + ' by ' + p.artist + ', ' + p.why);
  const cover = el('span', 'follow-cover');
  const src = thumbFor(p.albumId, p.idx);
  if(src){
    const im = document.createElement('img');
    im.src = src; im.alt = ''; im.loading = 'lazy'; im.decoding = 'async';
    cover.appendChild(im);
  }
  b.appendChild(cover);
  const text = el('span', 'follow-text');
  text.appendChild(el('b', null, p.album));
  const sub = el('em', null, p.artist + ' \u00b7 ');
  sub.appendChild(el('span', 'follow-why', p.why));
  text.appendChild(sub);
  b.appendChild(text);
  b.addEventListener('click', () => {
    hideFollowThread();
    if(openRecord) openRecord(p);
  });
  return b;
}

// Called with the record that just finished; shows nothing when it leads
// nowhere new.
export function showFollowThread(albumId){
  const card = $('#followThread');
  if(!card || !albumId) return;
  const picks = followPicks(albumId);
  if(!picks.length){ card.hidden = true; return; }
  const list = $('#followThreadList');
  list.replaceChildren(...picks.map(pickRow));
  card.hidden = false;
}

export function wireFollowThread(){
  const close = $('#followThreadClose');
  if(close) close.addEventListener('click', hideFollowThread);
  // every play, pause and track change dispatches this (shell/mini-player.js)
  document.addEventListener('miziki-playback', () => { if(current()) hideFollowThread(); });
}
