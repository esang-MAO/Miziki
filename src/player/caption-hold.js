/* ================= the caption's held message =================
   BM2 (docs/46_BOOKMARKS.md decisions 3 and 4): a short message that
   takes the place of the side caption under the bar ("Marked at 23:41",
   "Mark 2 · 23:41") for three seconds, then lets it come back. Held here
   rather than in clock.js so the marks code can set it without importing
   the clock; renderSideMap() asks for it on every draw. A plain text
   swap, no motion. Imports nothing. */
export const CAPTION_HOLD_MS = 3000;

let held = null;

export function holdCaption(text, now = Date.now()){
  held = text ? { text, until: now + CAPTION_HOLD_MS } : null;
}

// The message while it's held, '' once its three seconds are up.
export function heldCaption(now = Date.now()){
  if(held && now < held.until) return held.text;
  held = null;
  return '';
}

export function clearHeldCaption(){ held = null; }
