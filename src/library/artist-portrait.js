/* ================= the artist page's portrait (docs/82_ARTIST_PORTRAITS.md, AP1) =================
   A large photo of the artist opens their page, with the name across it and
   the photo's credit under that. It shows only when there is one: until
   then, and without one, the page is exactly what it was. */
import { el } from '../util/dom.js';
import { isOffline } from '../util/net.js';
import { portraitNow, loadPortrait, creditLine } from './catalog-pictures.js';

// Puts the photo behind the page's own header and title. `arriving`: it came
// while you were looking, so it fades up instead of snapping in.
function dress(top, title, p, arriving){
  if(top.classList.contains('has-portrait')) return;
  const im = el('img', 'artist-portrait');
  im.alt = ''; im.decoding = 'async'; im.src = p.src;
  top.prepend(im);
  const credit = el('a', 'artist-portrait-credit', creditLine(p));
  credit.href = p.page; credit.target = '_blank'; credit.rel = 'noopener noreferrer';
  credit.setAttribute('aria-label', creditLine(p) + ' (opens in a new tab)');
  title.appendChild(credit);
  top.classList.add('has-portrait');
  if(arriving) top.classList.add('portrait-arriving');
}

// `top` holds the page's header and title. A photo that arrives after you've
// scrolled or left waits for the next visit, so nothing moves under your
// finger.
export function openWithPortrait(top, title, artist, recordTitles, scroller = () => window.scrollY){
  const here = portraitNow(artist);
  if(here) return dress(top, title, here, false);
  if(isOffline()) return;
  const from = scroller();
  loadPortrait(artist, recordTitles).then(async p => {
    if(!p || !top.isConnected || Math.abs(scroller() - from) > 8) return;
    const ready = new Image(); ready.src = p.src;
    try{ await ready.decode(); }catch(_e){ return; }   // not a picture after all
    if(top.isConnected && Math.abs(scroller() - from) <= 8) dress(top, title, p, true);
  });
}
