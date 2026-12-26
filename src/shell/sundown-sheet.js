/* ================= Sundown sheet (RF26, docs/12_REFINE.md) =================
   Sundown stopped being a tab-bar route in this step — its Day/Sound
   content (DA3/RF9's own, byte-for-byte unchanged markup and wiring,
   src/wiring/sundown.js) now lives in a sheet opened from any of four
   places: the sun button on the mini-player (#miniSunBtn), the desktop
   sidebar's own Sundown summary (#sidebarSundown), the full player's own
   phase pill (#nowPhasePill, FS5, docs/25_FROM_SCRATCH.md point 6), and
   Settings › Sundown (src/profile/screens.js). The platter's own sun
   knob (#sunKnob) was removed by DEEP2, docs/28_PLATTER_KNOB.md — see
   that doc and docs/19_PLAYER_HTML_NOTES.md#sunknob-platter.

   Registered with the NV2 layer stack (src/shell/nav-stack.js) the same
   way every other sheet in the app is — Back/Escape/the scrim all close
   it through closeLayer('sundown-sheet'), never a direct call to the
   teardown function below (see wiring/overlays.js's own queue-sheet
   comment for why that distinction matters: a direct call would leave a
   stale history entry for a later Back press to trip over).

   Half/full height is a plain class toggle (.full on #sundownSheet).
   Both Day and Sound open full height by default (Ken, 2026-10-31: Day's
   old half-height default cut the dial itself off at the bottom of the
   sheet, where Sound's own full-height default showed its whole view —
   Day should be able to fill the screen the same way). Tapping a tab
   re-syncs to that same full default, and a drag on the grabber still
   overrides it for the rest of this open/close cycle — dragging down
   past the threshold collapses to half, dragging back up returns to
   full. There is no pure, DOM-free core to unit-test here, the same
   "not much here is pure" shape shell/put-away.js's own choreography
   already has (see tests/unit/shell.test.js) — this is covered by the
   Playwright device checklist instead.

   A plain downward swipe on the sheet's own card also closes it
   (wireSundownSheetSwipeClose below), the same NV5 swipe-close every
   other sheet already has — on top of, not instead of, the grabber's
   own drag. */
import { $ } from '../util/dom.js';
import { openLayer, closeLayer } from './nav-stack.js';
import { selectSundownView, lastSundownView } from './routes.js';
import { eqStateLabel } from '../player/eq-label.js';
import { wireSwipeToClose } from './swipe-close.js';
import { S } from '../state.js';

const DRAG_OPEN_THRESHOLD = 60;   // px dragged up past half-height to snap to full
const DRAG_CLOSE_THRESHOLD = 120; // px dragged down past half-height to dismiss

// Called on open and on every explicit Day/Sound tab tap (src/wiring/
// sundown.js) — both views default to full height now, overridden only
// by an in-progress drag. `view` is unused but kept so call sites don't
// need to change if a future design wants the views to diverge again.
export function syncSundownSheetHeight(_view){
  const sheet = $('#sundownSheet');
  if(sheet) sheet.classList.add('full');
}

// The teardown nav-stack calls on every close, however it started (the
// close button, the scrim, Back, Escape) — never call this directly from
// a UI element; go through closeLayer('sundown-sheet') instead, the same
// rule every other sheet in this app follows.
function teardownSundownSheet(){
  const sheet = $('#sundownSheet');
  if(sheet){
    sheet.classList.remove('open', 'full', 'dragging');
    sheet.style.removeProperty('--sundown-drag-dy');
    sheet.setAttribute('aria-hidden', 'true');
  }
  const scrim = $('#sundownSheetScrim');
  if(scrim) scrim.classList.remove('open');
  // Deliberately a no-op: closing the sheet does NOT snap the preview back
  // to live time. Previewing the night, then dismissing the sheet to go do
  // something else, should leave the preview running rather than quietly
  // cancel it — S.previewMin simply carries over to the sheet's next open,
  // exactly as if the sheet had never closed at all.
}

export function openSundownSheet(view){
  const sheet = $('#sundownSheet'), scrim = $('#sundownSheetScrim');
  if(!sheet) return;
  const v = view === 'sound' || view === 'day' ? view : lastSundownView();
  selectSundownView(v);
  // FT5 (docs/41_FIT.md): every open starts at the top. The body kept its
  // last scroll between opens, so on desktop the sheet could open already
  // scrolled down. Switching Day/Sound while open still keeps each view's
  // own position (selectSundownView above).
  const sheetBody = $('.sundown-sheet-body');
  if(sheetBody) sheetBody.scrollTop = 0;
  syncSundownSheetHeight(v);
  // SD3: after a no, a later look offers the button again, since the answer
  // may have changed in the phone's own settings
  if(S.sun.ask === 'off') S.sun.ask = 'ask';
  // FS12 (docs/25_FROM_SCRATCH.md point 3): the EQ row's own value
  // (eqStateLabel(), src/player/eq-label.js) -- this markup is static,
  // never rebuilt like profile/screens.js's own copy of this row, so it
  // needs a fresh paint on every open rather than only at wireCharacter()
  // time.
  const eqValue = $('#soundEqRowValue');
  if(eqValue) eqValue.textContent = eqStateLabel();
  sheet.classList.add('open');
  sheet.setAttribute('aria-hidden', 'false');
  if(scrim) scrim.classList.add('open');
  // Both the sheet and its own scrim are top-level siblings here, not one
  // nested inside the other (unlike every .edit-overlay/.share-overlay in
  // this app, which is a single element doubling as its own backdrop) --
  // nav-stack.js's own container list has to protect both, or the scrim
  // gets marked `inert` as "just another background sibling" and silently
  // loses the tap-to-dismiss its own `.open{pointer-events:auto}` CSS rule
  // is there to give it (`inert`'s UA style wins over author CSS).
  openLayer('sundown-sheet', teardownSundownSheet, { container: scrim ? [sheet, scrim] : sheet });
}

function wireSundownSheetClose(){
  const closeBtn = $('#sundownSheetClose'), scrim = $('#sundownSheetScrim');
  if(closeBtn) closeBtn.addEventListener('click', () => closeLayer('sundown-sheet'));
  if(scrim) scrim.addEventListener('click', () => closeLayer('sundown-sheet'));
}

// A plain pointer drag on the grabber: up past the threshold snaps to
// full height; down past the close threshold dismisses the sheet outright
// — from either height, not just half, so one continuous pull all the way
// down closes it from full too, the same "all the way up or down" shape a
// drag from half has. Short of that, it snaps back to whichever height it
// started at. --sundown-drag-dy tracks the live finger position only while
// dragging (src/styles/26-sundown-sheet.css); the snapped end state is
// always one of the two fixed heights or closed, never a value frozen
// mid-drag.
function wireSundownSheetDrag(){
  const sheet = $('#sundownSheet'), grabber = $('#sundownSheetGrabber');
  if(!sheet || !grabber) return;
  let startY = null, startFull = false, dragging = false;
  grabber.addEventListener('pointerdown', ev => {
    dragging = true; startY = ev.clientY; startFull = sheet.classList.contains('full');
    sheet.classList.add('dragging');
    try{ grabber.setPointerCapture(ev.pointerId); }catch(_e){} // pointer may already be released/captured -- expected, not logged
  });
  grabber.addEventListener('pointermove', ev => {
    if(!dragging) return;
    sheet.style.setProperty('--sundown-drag-dy', (ev.clientY - startY) + 'px');
  });
  function endDrag(ev){
    if(!dragging) return;
    dragging = false;
    sheet.classList.remove('dragging');
    sheet.style.removeProperty('--sundown-drag-dy');
    const dy = ev.clientY - startY;
    if(dy > DRAG_CLOSE_THRESHOLD){ closeLayer('sundown-sheet'); return; }
    if(!startFull && dy < -DRAG_OPEN_THRESHOLD) sheet.classList.add('full');
    else if(startFull && dy > DRAG_OPEN_THRESHOLD) sheet.classList.remove('full');
  }
  grabber.addEventListener('pointerup', endDrag);
  grabber.addEventListener('pointercancel', endDrag);
}

// A plain downward swipe anywhere on the sheet's own card closes it,
// alongside the grabber's own drag (wireSundownSheetDrag) -- the same
// swipe-close every other sheet in the app already has (NV5, docs/11
// _SMOOTH_NAVIGATION.md). Reuses wireSwipeToClose's generic gesture math,
// but its built-in "only starts at the sheet's own scroll top" gate
// checks `sheetEl.scrollTop`, which is always 0 here -- #sundownSheet
// itself never scrolls, only its separate .sundown-sheet-body child does
// (unlike .edit-sheet/.share-sheet, where the same element is both the
// sliding card and the scrollable one). isValidStart below does that
// check manually against the real scrollable child instead, and also
// excludes the day dial (its own pointer-drag preview gesture,
// src/sundown/dial-gesture.js) and the grabber (its own pointer-drag
// half/full toggle, wireSundownSheetDrag above) so neither gesture ever
// competes with this one.
function wireSundownSheetSwipeClose(){
  const sheet = $('#sundownSheet');
  if(!sheet) return;
  wireSwipeToClose(sheet, {
    onClose: () => closeLayer('sundown-sheet'),
    isValidStart: ev => {
      if(ev.target.closest('#dayDialWrap')) return false;
      if(ev.target.closest('#sundownSheetGrabber')) return false;
      const body = $('.sundown-sheet-body');
      if(body && body.scrollTop > 0) return false;
      return true;
    }
  });
}

// SD2 (docs/74_SUNDOWN.md): the Day side's sky is the sheet's own backdrop,
// from its top edge (behind the Day/Sound switcher) to just under the sunset
// line, so it's measured rather than guessed: the row it ends at moves with
// the dial, the screen and Larger text. It keeps still while the settings
// scroll and its lower edge rises with them, never past the switcher, which
// reads light on it in both themes (26-sundown-sheet.css).
const SKY_FOOT = 12; // px of sky under the sunset line
function wireSundownSky(){
  const sheet = $('#sundownSheet'), body = $('.sundown-sheet-body'), view = $('#sundownDayView'), row = $('.sd-event-row');
  if(!sheet || !body || !view || !row || typeof ResizeObserver !== 'function') return;
  const measure = () => {
    if(!row.offsetParent) return;   // the Sound side is showing
    const top = sheet.getBoundingClientRect().top;
    const head = body.getBoundingClientRect().top - top;
    const foot = row.getBoundingClientRect().bottom - top + body.scrollTop + SKY_FOOT;
    sheet.style.setProperty('--sky-h', Math.round(foot) + 'px');
    sheet.style.setProperty('--sky-head', Math.round(head) + 'px');
  };
  const watch = new ResizeObserver(measure);
  watch.observe(body); watch.observe(view);
  body.addEventListener('scroll', () => sheet.style.setProperty('--sky-scroll', body.scrollTop + 'px'), { passive: true });
}

// Ways in — called once at boot (src/wiring/sundown.js), alongside that
// file's own Day/Sound tab wiring.
export function wireSundownSheetEntryPoints(){
  const miniSun = $('#miniSunBtn');
  if(miniSun) miniSun.addEventListener('click', () => openSundownSheet());
  // D3 (docs/DESKTOP_LAYOUT.md): the desktop sidebar's own Sundown summary
  // — "no sheet on desktop, a right-side panel instead" is a CSS-only
  // distinction (src/styles/26-sundown-sheet.css re-anchors #sundownSheet
  // to the right edge, full height, no scrim, at the 1024px breakpoint),
  // so the same open call works for both.
  const sidebarCard = $('#sidebarSundown');
  if(sidebarCard) sidebarCard.addEventListener('click', () => openSundownSheet());
  // FS5 (docs/25_FROM_SCRATCH.md point 6): the bottom row's own sun
  // icon + phase word, one of the ways in described above.
  const phasePill = $('#nowPhasePill');
  // SD5: while it says "Preview", it goes to the dial, which is the way back
  if(phasePill) phasePill.addEventListener('click', () => openSundownSheet(S.previewMin ? 'day' : undefined));
  wireSundownSky();
  wireSundownSheetClose();
  wireSundownSheetDrag();
  wireSundownSheetSwipeClose();
}
