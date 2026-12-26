/* ================= wiring: Sundown panel =================
   The Day/Sound tab switch (selectSundownView itself lives in
   src/shell/routes.js, not here — see that module's own comment for
   why), the one "How deep the night goes" control ([data-depth], five
   buttons: Off is Auto off; Gentle/Medium/Deep/Deepest set Auto on and
   S.target to one of four values, and by day the evening passes so it can
   be heard, hearDepth()), the preview slider's dial gesture, and the
   sheet's own ways-in (the sun knob, the mini-player's sun button, the
   sidebar's Sundown card, the sheet's own close button/scrim/drag —
   src/shell/sundown-sheet.js).

   S.manualRate and S.pace are untouched here -- a saved non-default
   value for either (there's no UI left to set manualRate away from 1,
   but an old save might still carry one; Moment pacing still can) keeps
   applying with no visible control, per the "no pref is deleted" rule
   (docs/12_REFINE.md). */
import { S } from '../state.js';
import { $ } from '../util/dom.js';
import { queueSave } from '../storage/meta.js';
import { selectSundownView, lastSundownView } from '../shell/routes.js';
import { askLocation } from '../sundown/location.js';
import { wireDialGesture, hearDepth } from '../sundown/dial-gesture.js';
import { DEPTH_TARGETS, depthKeyFor } from '../sundown/solar.js';
import { syncSundownSheetHeight, wireSundownSheetEntryPoints } from '../shell/sundown-sheet.js';
import { setMode } from '../audio/mode.js';

function paintDepth(){
  const key = depthKeyFor(S.auto, S.target);
  document.querySelectorAll('[data-depth]').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.depth === key)));
}

export function wireSundown(){
  document.querySelectorAll('[data-sundown-view]').forEach(b =>
    b.addEventListener('click', () => {
      selectSundownView(b.dataset.sundownView);
      syncSundownSheetHeight(b.dataset.sundownView);
    }));
  // restores whichever view this device last had open (default Day) —
  // the one-time call belongs here, not in selectSundownView() itself,
  // since every later call is a real user action, not a boot-time restore.
  selectSundownView(lastSundownView());

  document.querySelectorAll('[data-depth]').forEach(b => b.addEventListener('click', ()=>{
    const key = b.dataset.depth;
    if(key === 'off') S.auto = false;
    else { S.auto = true; S.target = DEPTH_TARGETS[key]; }
    queueSave();
    paintDepth();
    hearDepth();
  }));
  paintDepth();

  // GS6 (docs/30_GROOVES_AND_SHELF.md): on keeps the audio at full speed
  // while the platter still slows. Saved as it always was, 'true'/'slowed'.
  $('#nightPitchBtn').addEventListener('click', () => {
    S.nightPitch = S.nightPitch === 'true' ? 'slowed' : 'true';
    $('#nightPitchBtn').setAttribute('aria-checked', String(S.nightPitch === 'true'));
    queueSave();
  });

  // RW3 (docs/23_RHYTHM_AND_WEAR.md): same inline aria-checked toggle
  // shape as character.js's surfaceNoiseUnderMusicBtn -- read fresh by
  // advance() (src/player/queue.js) at the next album boundary.
  $('#stopAtTurnsBtn').addEventListener('click', () => {
    S.stopAtTurns = !S.stopAtTurns;
    const b = $('#stopAtTurnsBtn');
    b.setAttribute('aria-checked', String(S.stopAtTurns));
    queueSave();
  });

  // "Preview the day" lives only on the dial (dial-gesture.js): drag or
  // arrow-key it to write S.previewMin through the one shared
  // setPreviewMinutes(), and a tap on its label is the way back to live.
  wireDialGesture();
  $('#useLocationBtn').addEventListener('click', () => askLocation());

  // FS5 (docs/25_FROM_SCRATCH.md point 7): Pure/Vinyl's own switch,
  // moved here from the player -- same setMode() the player's old
  // #modeToggle and the desktop bar's #barModeToggle both already call.
  $('#soundModeSwitch').addEventListener('click', () => { setMode(S.mode === 'vinyl' ? 'pure' : 'vinyl'); queueSave(); });

  wireSundownSheetEntryPoints();
}
