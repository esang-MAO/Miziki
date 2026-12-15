// D3 (docs/DESKTOP_LAYOUT.md) — the one place the desktop/phone
// breakpoint is named in JavaScript. The breakpoint itself still has to
// be repeated once more, unavoidably, in the CSS media query
// (src/styles/23-desktop.css) that a script can't read directly — this
// module exists so every other script asking "is the desktop shell
// active right now" reads it from one place rather than re-typing 1024
// as a magic number, the same reasoning util/motion.js's REDUCED already
// follows for a different media feature.
export const DESKTOP_BREAKPOINT_PX = 1024;

export function isDesktopShell(){
  try { return window.matchMedia(`(min-width: ${DESKTOP_BREAKPOINT_PX}px)`).matches; }
  catch(_e){ return false; }
}

// HD5 (docs/42_SHARP.md): the backing-store scale for a small, redrawn
// canvas (the EQ curve, the slipmat preview). Capped at 3 -- the densest
// iPhone screens -- rather than 2, which drew them at two-thirds
// resolution on a 3x phone; a desktop at 4x+ still stops at 3.
export const CANVAS_DPR_MAX = 3;
export function canvasDpr(){
  let dpr = 1;
  try { dpr = Number(window.devicePixelRatio) || 1; } catch(_e){} // no window (tests/SSR) -- 1x
  return Math.max(1, Math.min(CANVAS_DPR_MAX, dpr));
}
