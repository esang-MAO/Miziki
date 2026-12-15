// FT3 (docs/41_FIT.md): the Now playing pill's ticker. Its text scrolls
// only when the album name doesn't fit the room the sort row leaves;
// reduced motion is handled in CSS (10-crate.css): no animation, an
// ellipsis instead. A leaf module (no imports) so crate/view.js can use
// it without joining crate/sort-menu.js's imports.

// How far the text travels: how much wider it is than its box. 0 (it
// fits, or is within a px of fitting) means it stays still.
export function crateTickerDistance(textWidth, boxWidth){
  return textWidth > boxWidth + 1 ? Math.ceil(textWidth - boxWidth) : 0;
}

export function updateTicker(pill){
  const box = pill.querySelector('.crate-topbar-text'), run = pill.querySelector('.crate-topbar-run');
  if(!box || !run) return;
  pill.classList.remove('ticking');
  const dist = crateTickerDistance(run.scrollWidth, box.clientWidth);
  if(!dist){ pill.style.removeProperty('--tick-dist'); return; }
  pill.style.setProperty('--tick-dist', dist + 'px');
  // ~30px a second, so a long name doesn't race past, plus the pauses at
  // each end the keyframes hold.
  pill.style.setProperty('--tick-time', Math.max(6, Math.round(dist / 30) + 4) + 's');
  pill.classList.add('ticking');
}
