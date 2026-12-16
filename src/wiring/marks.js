/* ================= wiring: bookmarks =================
   BM2 (docs/46_BOOKMARKS.md): the ⋯ menu's "Mark this spot" and "Marks"
   rows, the tags above the bar and (BM3) the Marks list. Drawing lives in player/marks-ui.js;
   this file only listens, saves and seeks. */
import { S, current } from '../state.js';
import { $ } from '../util/dom.js';
import { seek } from '../player/transport.js';
import { drawTime } from '../player/clock.js';
import { markThisSpot, jumpToMark } from '../player/marks-ui.js';
import { queueSave } from '../storage/meta.js';
import { closeLayerThen } from '../shell/nav-stack.js';

export function wireMarks(){
  // The position is taken at the tap, not after the menu has closed.
  $('#markSpotBtn').addEventListener('click', () => {
    const t = current(), at = S.pos;
    closeLayerThen('player-overflow-menu', () => {
      if(!t) return;
      if(markThisSpot(t, at).added) queueSave();
      drawTime();
    });
  });
  // BM3: the Marks list, loaded on first open like the EQ sheet.
  $('#marksBtn').addEventListener('click', () => {
    closeLayerThen('player-overflow-menu', async () => {
      const { openMarksSheet } = await import('../player/marks-sheet.js');
      openMarksSheet();
    });
  });
  $('#markFlags').addEventListener('click', e => {
    const flag = e.target.closest('.mark-flag');
    const t = current();
    if(!flag || !t) return;
    jumpToMark(t, Number(flag.dataset.n), seek);
  });
}
