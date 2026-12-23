// FT3 (docs/41_FIT.md): the Now playing pill's ticker. Its text scrolls
// only when the album name doesn't fit the room the sort row leaves;
// reduced motion is handled in CSS (10-crate.css): no animation, an
// ellipsis instead. Imports only util/line-ticker.js (a leaf), so
// crate/view.js can use it without joining crate/sort-menu.js's imports.
import { tickerDistance, tickerSeconds } from '../util/line-ticker.js';

// How far the text travels: how much wider it is than its box. 0 (it
// fits, or is within a px of fitting) means it stays still.
export const crateTickerDistance = tickerDistance;

export function updateTicker(pill){
  const box = pill.querySelector('.crate-topbar-text'), run = pill.querySelector('.crate-topbar-run');
  if(!box || !run) return;
  pill.classList.remove('ticking');
  // Measured on the clip box: the run is an inline span until .ticking
  // makes it inline-block, and an inline element's scrollWidth is always
  // 0, so measuring the run meant the name never scrolled.
  const dist = crateTickerDistance(box.scrollWidth, box.clientWidth);
  if(!dist){ pill.style.removeProperty('--tick-dist'); return; }
  pill.style.setProperty('--tick-dist', dist + 'px');
  // ~30px a second, so a long name doesn't race past, plus the pauses at
  // each end the keyframes hold.
  pill.style.setProperty('--tick-time', tickerSeconds(dist) + 's');
  pill.classList.add('ticking');
}
