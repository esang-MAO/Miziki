/* ================= the empty platter =================
   What the full player shows when nothing is left to play: the rest state
   after the queue ends (shell/runout.js's clearToRest()), the last song
   removed and Forget library (library/delete.js). One place, so a control
   added to the player is hidden in all three.

   Only the page changes here. Each caller clears its own state first (the
   queue, S.index, the disc's variant, the sleep timer), which also keeps
   this file out of the large import cycle those modules are in. */
import { $ } from '../util/dom.js';
import { applyDeadWaxEtching } from '../record-art/etchings.js';
import { paintCompanyRing } from '../record-art/company-ring.js';
import { renderMarks } from '../player/marks-ui.js';
import { forceCloseLayer } from './nav-stack.js';
import { showFollowThread, hideFollowThread } from './follow-thread.js';

const TRACK_CONTROLS = ['#playerShareIconBtn', '#queueBtn', '#playerQueueBtn', '#sleepTimerBtn',
  '#trackInfoBtn', '#playerFavBtn'];

// TH4 (docs/71_THREADS.md): `followFrom`, the record a queue just finished
// on, offers the records it leads to; every other caller hides that card.
export function showEmptyPlatter({ keepPlayerOpen = false, followFrom = null } = {}){
  $('#trackName').textContent = 'Nothing on the platter';
  $('#trackBy').textContent = ''; $('#trackSpec').textContent = '';
  $('#nowSideKicker').textContent = '';
  $('#label').classList.remove('has-art'); $('#labelArt').removeAttribute('src');
  paintCompanyRing($('#label'), null);
  $('#labelTitle').textContent = '';
  applyDeadWaxEtching(null, '');
  // Closing the player lands a record it was still putting away, which
  // shows the disc again, so the disc and sleeve are hidden after it.
  if(!keepPlayerOpen) forceCloseLayer('player');
  $('#platterBox').classList.add('disc-hidden');
  $('#sleeve').style.display = 'none';
  TRACK_CONTROLS.forEach(sel => { const b = $(sel); if(b) b.style.display = 'none'; });
  renderMarks(null);   // BM2: the bookmark rows and tags hide with the rows above
  if(followFrom) showFollowThread(followFrom); else hideFollowThread();
}
