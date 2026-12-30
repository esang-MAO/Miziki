// PS3 (docs/50_PROFILE_SIDES.md): the profile's two sides, A the room and
// B the record, and the one switch between them. The switch is a
// Room/Record control in #appHeader (decision 10), plus a swipe: up past
// the end of side A turns to side B, down at the top of side B turns back.
// Every visit to the Profile route opens on side A (decision 3):
// shell/routes.js calls resetProfileSide() when the route is shown, and a
// re-render inside one visit (Back from Top songs, a pull to refresh)
// keeps the side you were on.
//
// decideFlip() is the pure half of the swipe, the same "pure function
// behind the touch wiring" shape shell/pull-refresh.js's decidePull()
// has. The turn itself is CSS (18-storefront.css): a 3D turn of about
// 400ms, a crossfade with reduced motion.
import { $, el } from '../util/dom.js';
import { segmented } from '../ui/parts.js';
import { isDesktopShell } from '../util/viewport.js';
import { paintRoomSky } from './room-paint.js';

export const FLIP_SWIPE_PX = 64;
// how close to the bottom of the page still counts as "the end of side A"
const BOTTOM_SLACK_PX = 4;

// dx/dy: finger movement from touchstart to touchend. atTop/atBottom: the
// page's scroll position when the touch started. Returns the side to turn
// to, or null to leave things as they are.
export function decideFlip({ side: from, dx, dy, atTop, atBottom }){
  if(Math.abs(dx) >= Math.abs(dy)) return null; // sideways: the shelf's own swipe
  if(from === 'a' && atBottom && dy <= -FLIP_SWIPE_PX) return 'b';
  if(from === 'b' && atTop && dy >= FLIP_SWIPE_PX) return 'a';
  return null;
}

// One pair of sides and its switch. Your own profile has one, for the
// life of the app (the exports at the bottom); a friend's crate makes its
// own (PS4, social/screens/friend-store.js), so flipping one never flips
// the other. `scroller` returns the element that scrolls the sides, or
// null for the window (your profile scrolls the page; a friend's crate
// scrolls #socialNavBody).
export function createSides({ scroller = () => null } = {}){
  let side = 'a';
  let liveHolder = null;
  let liveControl = null;

  // Turns to `next`. `animate` plays the turn (the control and the swipe);
  // building a fresh holder never does.
  function set(next, { animate = false } = {}){
    if(next !== 'a' && next !== 'b') return;
    const changed = next !== side;
    side = next;
    if(liveControl){
      Array.from(liveControl.children || []).forEach(btn =>
        btn.setAttribute('aria-pressed', String(btn.dataset && btn.dataset.value === side)));
    }
    if(!liveHolder) return;
    liveHolder.setAttribute('data-side', side);
    if(!changed) return;
    if(animate){
      liveHolder.removeAttribute('data-turn');
      void liveHolder.offsetWidth; // restart the turn if it's already mid-way
      liveHolder.setAttribute('data-turn', '');
    }
    scrollToTop(scroller());
  }

  // The one holder both sides sit in. `finish` is the room colour id
  // (displayShelfFinish(), or friendRoomColour() for a friend), which
  // gives the holder its --room-* tokens and the soft wash over the sky
  // behind side A (decision 6).
  // PS10: `wood` is the shelf wood id (shelf-wood.js), set as data-wood
  // so the shelf and the wall's rail inside take its colours; the Night
  // sky room ('sky') starts the live sky (night-sky.js), loaded only then.
  // WX2 (docs/53_WEATHER.md): `liveSky` (your own profile only, never a
  // friend's crate) lays the weather where you are over the Night sky.
  function holder(sideA, sideB, finish, wood, { liveSky = false } = {}){
    const h = el('div', 'profile-sides');
    h.setAttribute('data-side', side);
    if(finish){
      h.setAttribute('data-finish', finish);
      paintRoomSky(h, finish); // RP1; Night sky's is drawn just below
    }
    if(wood) h.setAttribute('data-wood', wood);
    if(finish === 'sky'){
      import('./night-sky.js').then(m => m.startNightSky(h))
        .catch(() => {}); // the stand-in sky from the CSS stays
    }
    // WX1 (docs/53_WEATHER.md): the Weather room draws the weather where
    // you are, loaded only then. WX2: so does Live sky, over the Night sky
    // (the weather's layers only; 34-weather.css keeps the real sky).
    if(finish === 'weather' || (finish === 'sky' && liveSky)){
      if(finish === 'sky') h.setAttribute('data-live-sky', '');
      import('./weather-room.js').then(m => m.startWeatherRoom(h))
        .catch(() => {}); // the stand-in sky from the CSS stays
    }
    sideA.setAttribute('data-side-name', 'a');
    sideB.setAttribute('data-side-name', 'b');
    h.appendChild(sideA);
    h.appendChild(sideB);
    wireSideSwipe(h, () => side, next => set(next, { animate: true }), scroller);
    liveHolder = h;
    return h;
  }

  // The Room/Record control. Cream on the dark panel like every other
  // segmented() (decision 15), so nothing amber is added.
  function control(){
    const seg = segmented(
      [{ value: 'a', label: 'Room' }, { value: 'b', label: 'Record' }],
      side,
      value => set(value, { animate: true }),
    );
    seg.className += ' hdr-sides-seg';
    seg.setAttribute('aria-label', 'Profile side');
    liveControl = seg;
    return seg;
  }

  return {
    side: () => side,
    reset(){ side = 'a'; },
    set, holder, control,
  };
}

// Your own profile's sides.
const own = createSides();
export function profileSide(){ return own.side(); }
export function resetProfileSide(){ own.reset(); }
export function setProfileSide(next, opts){ own.set(next, opts); }
export function profileSides(sideA, sideB, finish, wood, opts){ return own.holder(sideA, sideB, finish, wood, opts); }
export function sideControl(){ return own.control(); }

// Fills #hdrProfileSides (miziki.html, between the name plate and the
// Settings gear). No-ops anywhere the header slot doesn't exist.
export function mountSideControl(){
  const host = $('#hdrProfileSides');
  if(!host) return;
  host.innerHTML = '';
  host.appendChild(sideControl());
}

function scrollToTop(box){
  if(box){ box.scrollTop = 0; return; }
  if(typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, 0);
}

function scrollEdges(box){
  if(box){
    const y = box.scrollTop || 0;
    return { atTop: y <= 0, atBottom: y + (box.clientHeight || 0) >= (box.scrollHeight || 0) - BOTTOM_SLACK_PX };
  }
  if(typeof window === 'undefined') return { atTop: true, atBottom: true };
  const y = window.scrollY || 0;
  const doc = typeof document !== 'undefined' && document.documentElement;
  const height = doc ? doc.scrollHeight : 0;
  return { atTop: y <= 0, atBottom: y + (window.innerHeight || 0) >= height - BOTTOM_SLACK_PX };
}

function wireSideSwipe(holder, currentSide, turnTo, scroller){
  let start = null;
  holder.addEventListener('touchstart', ev => {
    // PS5: at desktop width both sides show at once (23-desktop.css), so
    // a swipe on a touch laptop has nothing to turn to.
    if(isDesktopShell()){ start = null; return; }
    const t = ev.touches && ev.touches[0];
    start = t ? { x: t.clientX, y: t.clientY, ...scrollEdges(scroller()) } : null;
  }, { passive: true });
  holder.addEventListener('touchend', ev => {
    const t = ev.changedTouches && ev.changedTouches[0];
    if(!start || !t) return;
    const next = decideFlip({ side: currentSide(), dx: t.clientX - start.x, dy: t.clientY - start.y, atTop: start.atTop, atBottom: start.atBottom });
    start = null;
    if(next) turnTo(next);
  }, { passive: true });
  holder.addEventListener('touchcancel', () => { start = null; }, { passive: true });
}
