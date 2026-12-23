// A one-line text that scrolls sideways when it's too long for its box
// (Ken, Dec 23: "Long titles and the artist and album line should scroll").
// Used by the full player's title and its artist and album line
// (shell/player-fit.js). The box keeps its own text; only a class and two
// custom properties are set on it, so whatever writes the text (transport.js's
// load(), player/track-by.js) is untouched. The scroll itself is CSS
// (03-sleeve-pull.css, .line-ticker.ticking): it holds at the start,
// scrolls to the end, holds, and scrolls back. With Reduce Motion it stays
// still and ends in "…". A leaf module, no imports.

// How far the text travels: how much wider it is than its box. 0 (it fits,
// or is within a px of fitting) means it stays still.
export function tickerDistance(textWidth, boxWidth){
  return textWidth > boxWidth + 1 ? Math.ceil(textWidth - boxWidth) : 0;
}

// Seconds for one pass: about 30px a second so a long line doesn't race
// past, plus the holds at each end, never under 6s.
export function tickerSeconds(dist){
  return Math.max(6, Math.round(dist / 30) + 4);
}

// Measures `box` (a one-line box that clips: overflow hidden, nowrap) and
// starts or stops its scroll. Measured on the box itself, never on an
// inline child, whose scrollWidth is always 0.
export function fitLineTicker(box){
  if(!box || !box.classList) return;
  box.classList.add('line-ticker');
  box.classList.remove('ticking');
  const dist = tickerDistance(box.scrollWidth, box.clientWidth);
  if(!dist){
    box.style.removeProperty('--tick-dist');
    box.style.removeProperty('--tick-time');
    return;
  }
  box.style.setProperty('--tick-dist', dist + 'px');
  box.style.setProperty('--tick-time', tickerSeconds(dist) + 's');
  box.classList.add('ticking');
}

export function clearLineTicker(box){
  if(!box || !box.classList) return;
  box.classList.remove('ticking', 'line-ticker');
  box.style.removeProperty('--tick-dist');
  box.style.removeProperty('--tick-time');
}
