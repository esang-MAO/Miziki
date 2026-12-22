/* ================= GS1/GS2: gatefold Select and the taller list ==========
   docs/65_GATEFOLD_SELECT_LIST.md. The pure rules behind gatefold/view.js's
   Select mode bar and its "All N tracks" / "Fold up" button, kept in a leaf
   with no imports so they can be tested without a page. */

// GS1: the mode bar's label -- an ask until something is picked, then
// the count.
export function gatefoldSelectLabel(n){
  return n > 0 ? n + ' selected' : 'Select tracks';
}

// GS2: only the phone layout's own track list unfolds -- not wide mode
// (the whole list already shows), not short mode (already a flat list),
// not the Inside side and not with the cover turned over.
export function gatefoldCanUnfold(g){
  return !!g && g.mode === 'normal' && g.panel === 'right' && !g.turnedOver;
}

// GS2: the unfolded height in the panel's own (unscaled) canvas pixels:
// from the panel's top on screen down to the top of the bottom chrome
// (mini player, or tab bar with nothing loaded), less a 12px gap, divided
// by however much the canvas is scaled right now. Never shorter than the
// square jacket itself.
export const GF_TALL_GAP = 12;
export function gatefoldTallHeight(panelTop, panelScreenW, panelSize, chromeTop){
  const scale = panelScreenW > 0 ? panelScreenW / panelSize : 1;
  return Math.max(panelSize, Math.floor((chromeTop - GF_TALL_GAP - panelTop) / scale));
}
