/* ================= wiring: gatefold and sealed-record sheet =================
   The gatefold's own back/panel/resize controls and the sealed-record
   sheet's close button. The global Escape-key handler lives in
   src/shell/nav-stack.js (NV2, docs/11_SMOOTH_NAVIGATION.md) instead — a
   single generic handler that closes whichever registered layer is
   topmost, for every overlay in the app — not here. */
import { $ } from '../util/dom.js';
import {
  gatefoldSwitchPanel, updateGatefoldScale, gatefoldToggleTurnedOver,
  currentGatefoldAlbumId, refreshGatefoldBackCover,
  saveLinerEditSheet, revertLinerEditSheet,
  openGatefoldMoreMenu, isGatefoldMoreMenuOpen,
  gatefoldMoreMenuPin, gatefoldMoreMenuTrackOrder, gatefoldMoreMenuRemoveAlbum,
  gatefoldMoreMenuKeepFor, gatefoldKeepForPick, gatefoldMoreMenuSelect, gatefoldMoreMenuLook,
  gatefoldPlayRecord, gatefoldStepRecord, gatefoldPlaySleeve, gatefoldToggleTall,
} from '../gatefold/view.js';
import { CUSTOM_COVER_PX } from '../library/edit.js';
import { cropSquareImage } from '../util/image-scale.js';
import { setAlbumBackCoverImage, clearAlbumBackCoverImage } from '../gatefold/back-cover.js';
import { toggleSealedFrontTurnedOver, commitPeel } from '../gatefold/sealed-front.js';
import { closeLayer } from '../shell/nav-stack.js';

async function handleGfBackCoverFile(e){
  const file = e.target.files[0];
  e.target.value = '';
  const albumId = currentGatefoldAlbumId();
  if(!file || !albumId) return;
  try{
    const blob = await cropSquareImage(file, CUSTOM_COVER_PX);
    await setAlbumBackCoverImage(albumId, blob);
    refreshGatefoldBackCover();
  }catch(_err){ /* bad image -- leave whatever was already showing */ }
}

export function wireGatefold(){
  $('#gfBack').addEventListener('click', () => closeLayer('gatefold'));
  $('#gfFlatBack').addEventListener('click', () => closeLayer('gatefold'));
  $('#gfLeftCue').addEventListener('click', () => gatefoldSwitchPanel('left'));
  $('#gfRightCue').addEventListener('click', () => gatefoldSwitchPanel('right'));
  $('#gfTurnOver').addEventListener('click', gatefoldToggleTurnedOver);
  // GS2: All N tracks / Fold up
  $('#gfUnfold').addEventListener('click', gatefoldToggleTall);
  $('#gfPlayRecordBtn').addEventListener('click', gatefoldPlayRecord);
  // CG3 (docs/58_CRATE_GATEFOLD_POLISH.md): a tap on a sleeve plays that
  // disc. One listener on the pockets' wrapper, since every pocket after
  // the first is rebuilt on each open.
  $('#gfSleevePockets').addEventListener('click', e => {
    const wrap = e.target.closest && e.target.closest('.gf-sleeve-disc-wrap');
    if(wrap) gatefoldPlaySleeve(wrap);
  });
  // GX3 (docs/47_GATEFOLD_EXITS.md): next and previous record.
  $('#gfPrevRecord').addEventListener('click', () => gatefoldStepRecord('prev'));
  $('#gfNextRecord').addEventListener('click', () => gatefoldStepRecord('next'));
  // UN17 point 4: the desktop spread's own text "Turn it over" -- same
  // toggle #gfTurnOver already calls, never a second implementation.
  $('#gfTurnOverText').addEventListener('click', gatefoldToggleTurnedOver);
  document.querySelectorAll('#gfPanelToggle [data-panel], #gfFlatSeg [data-panel]').forEach(b =>
    b.addEventListener('click', () => gatefoldSwitchPanel(b.dataset.panel)));
  window.addEventListener('resize', updateGatefoldScale);
  $('#sealedFrontCloseBtn').addEventListener('click', () => closeLayer('sealed-front'));
  $('#sealedFrontTurnBtn').addEventListener('click', toggleSealedFrontTurnedOver);
  $('#sealedFrontUnsealBtn').addEventListener('click', commitPeel);

  // GF6, re-homed by UN10 into #gfMoreMenu's own top rows (shown only
  // while turned over) -- same closeLayer('gf-more-menu') every other
  // row in that menu already uses.
  $('#gfBackCoverChooseBtn').addEventListener('click', () => { closeLayer('gf-more-menu'); $('#gfBackCoverFile').click(); });
  $('#gfBackCoverPhotoBtn').addEventListener('click', () => { closeLayer('gf-more-menu'); $('#gfBackCoverCameraFile').click(); });
  $('#gfBackCoverFile').addEventListener('change', handleGfBackCoverFile);
  $('#gfBackCoverCameraFile').addEventListener('change', handleGfBackCoverFile);
  $('#gfBackCoverDefaultBtn').addEventListener('click', async () => {
    const albumId = currentGatefoldAlbumId();
    closeLayer('gf-more-menu');
    if(!albumId) return;
    await clearAlbumBackCoverImage(albumId);
    refreshGatefoldBackCover();
  });

  // GF7 (docs/29_GATEFOLD.md): the liner-notes sheet's own Cancel/Save/
  // "Use the notes from the files" -- opened from buildLinerNotesHeading()'s
  // Edit button (src/gatefold/view.js), wired here once like every other
  // static gatefold control.
  $('#linerEditCancel').addEventListener('click', () => closeLayer('liner-edit'));
  $('#linerEditSave').addEventListener('click', saveLinerEditSheet);
  $('#linerEditRevert').addEventListener('click', revertLinerEditSheet);

  // UN3 (docs/36_UNIFORMITY.md): the long-press track menu's own list-menu
  // rows are now built and wired inline by src/gatefold/view.js's own
  // openGatefoldTrackMenu() each time it opens (GF9), same "no stable
  // per-row ids" shape UN3 gave library/view.js's row menu -- nothing
  // left here to wire.

  // GF11 (docs/29_GATEFOLD.md), generalized by GF12 into an always-present
  // "record options" menu, then GF14: its opener (#gfMoreBtn) became a
  // fixed top-corner button, same static-control wiring as every other
  // gatefold control here, instead of being rebuilt into the info block
  // every open. Pin/Keep for…/Track order/Select/Remove album all show
  // every time now, day or night. BD11 (docs/38_BEFORE_THE_DOMAIN.md)
  // removed the row above Pin — Share record.
  $('#gfMoreBtn').addEventListener('click', () => isGatefoldMoreMenuOpen() ? closeLayer('gf-more-menu') : openGatefoldMoreMenu());
  $('#gfMoreMenuScrim').addEventListener('click', () => closeLayer('gf-more-menu'));
  $('#gfMorePinBtn').addEventListener('click', gatefoldMoreMenuPin);
  $('#gfMoreKeepForBtn').addEventListener('click', gatefoldMoreMenuKeepFor);
  $('#gfMoreLookBtn').addEventListener('click', gatefoldMoreMenuLook);
  $('#gfMoreTrackOrderBtn').addEventListener('click', gatefoldMoreMenuTrackOrder);
  $('#gfMoreSelectBtn').addEventListener('click', gatefoldMoreMenuSelect);
  $('#gfMoreRemoveAlbumBtn').addEventListener('click', gatefoldMoreMenuRemoveAlbum);

  // GS10 (docs/30_GROOVES_AND_SHELF.md point 1): the "Keep for…" submenu's
  // own five slots + "Not kept" -- same static-menu wiring shape as the
  // more-menu rows just above.
  $('#gfKeepForMenuScrim').addEventListener('click', () => closeLayer('gf-keep-for-menu'));
  $('#gfKeepForFirstLightBtn').addEventListener('click', () => gatefoldKeepForPick('firstLight'));
  $('#gfKeepForMorningBtn').addEventListener('click', () => gatefoldKeepForPick('morning'));
  $('#gfKeepForGoldenBtn').addEventListener('click', () => gatefoldKeepForPick('golden'));
  $('#gfKeepForSundownBtn').addEventListener('click', () => gatefoldKeepForPick('sundown'));
  $('#gfKeepForNightBtn').addEventListener('click', () => gatefoldKeepForPick('night'));
  $('#gfKeepForNoneBtn').addEventListener('click', () => gatefoldKeepForPick(null));
}
