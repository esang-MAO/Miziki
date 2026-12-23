// NV5 (docs/11_SMOOTH_NAVIGATION.md): wires swipe-to-close onto every sheet
// the plan names by name -- the queue, credits, edit, share (both the My
// Crate and Now Playing variants), sleep and record sheets -- plus the full
// player, each keyed by its own nav-stack layer id (the same ids every
// close button in src/wiring/ already closes via closeLayer(), see
// overlays.js/edit.js/share.js/transport.js/account.js). Deliberately not
// wired onto confirmOverlay/dupScanOverlay/socialAuthOverlay/
// socialNavOverlay -- those aren't in the plan's own named list, and an
// accidental swipe dismissing a destructive confirmation or a duplicate-
// scan screen would be a real regression, not a convenience. #dupOverlay
// moved out of that list under LB1 (docs/36A_LIBRARY_AND_LAUNCH.md,
// decision 1 point 4): "closing the sheet with × or by swiping down means
// Skip all" is now the sheet's own explicit, non-destructive spec, not an
// accident -- a dropped import can always be redone.
import { S } from '../state.js';
import { $ } from '../util/dom.js';
import { closeLayer } from '../shell/nav-stack.js';
import { wireSwipeToClose } from '../shell/swipe-close.js';
import { toggleFocus } from '../player/queue.js';
import { toggleLyrics } from '../lyrics/view.js';

const SHEETS = [
  { sheet: '#queueSheetBox', layer: 'queue' },
  { sheet: '#creditsSheetBox', layer: 'credits' },
  { sheet: '#editSheetBox', layer: 'edit' },
  { sheet: '#shareSheetBox', layer: 'share' },
  { sheet: '#sleepSheetBox', layer: 'sleep' },
  { sheet: '#marksSheetBox', layer: 'marks' },   // BM3
  { sheet: '#recordSheetBox', layer: 'record-sheet' },
  { sheet: '#dupSheetBox', layer: 'duplicate-prompt' },
  { sheet: '#editionSheetBox', layer: 'edition-prompt' },
  // LB2 (docs/36A_LIBRARY_AND_LAUNCH.md): the playlist name sheet is
  // non-destructive (closing it with no name typed is just "never mind",
  // the same as its explicit × button) -- it belongs in this list, not
  // the exclusion one above.
  { sheet: '#playlistNameSheetBox', layer: 'playlist-name' },
];

export function wireSwipeClose(){
  SHEETS.forEach(({ sheet, layer }) => {
    const el = $(sheet);
    if(el) wireSwipeToClose(el, { onClose: () => closeLayer(layer) });
  });
  // The full player is its own sheet (.player-overlay, not .edit-sheet),
  // and it's the one case the plan itself calls out a start restriction
  // for: "the player's swipe only starts on the header area, or outside
  // the disc," so it never competes with spin-to-scrub on the platter
  // (#platterStage, src/player/scrub.js).
  const player = $('#playerOverlay');
  if(player){
    wireSwipeToClose(player, {
      // FS10 (docs/25_FROM_SCRATCH.md point 2): "the player can't be
      // minimised into the mini-bar" while Focus is on -- the same swipe
      // that would otherwise minimize instead ends Focus, same as Done,
      // and the player stays open at its ordinary (non-Focus) state.
      // LY2 (docs/43_LYRICS.md): Lyrics mode the same way -- the swipe
      // leaves Lyrics, and never starts on the words themselves, which
      // scroll on their own.
      onClose: () => {
        if(S.focus) toggleFocus();
        else if(S.lyricsOpen) toggleLyrics();
        else closeLayer('player');
      },
      isValidStart: (ev) => !ev.target.closest('#platterStage') && !ev.target.closest('#lyricsView'),
    });
  }
}
