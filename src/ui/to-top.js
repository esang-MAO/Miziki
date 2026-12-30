import { el } from '../util/dom.js';
import { REDUCED } from '../util/motion.js';

/* RL5 (docs/62_RECORDS_LISTENING.md): the round "Back to top" button on the
   Records screen, both tabs. It turns up as soon as the list starts
   to move down and goes again at the top. `host` is the screen it belongs
   to: once that is redrawn or left, its scroll listener takes itself off. */
const STARTED_PX = 8;   // past a finger resting on the list
export function shouldShowToTop(scrollY){ return scrollY > STARTED_PX; }

export function addToTop(host){
  const b = el('button', 'icon-btn to-top');
  b.type = 'button';
  b.setAttribute('aria-label', 'Back to top');
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
  const sync = () => {
    if(!b.isConnected){ window.removeEventListener('scroll', sync); return; }
    b.classList.toggle('on', shouldShowToTop(window.scrollY));
  };
  b.addEventListener('click', () => window.scrollTo({top: 0, behavior: REDUCED ? 'auto' : 'smooth'}));
  host.appendChild(b);
  window.addEventListener('scroll', sync, {passive: true});
  // a redraw part way down the list keeps it, with no second fade
  b.style.transition = 'none';
  requestAnimationFrame(() => { sync(); requestAnimationFrame(() => { b.style.transition = ''; }); });
  return b;
}
