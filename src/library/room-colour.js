/* ================= room colour in the library (docs/54_LIBRARY_ROOM.md) ==
   Your room colour's sky behind the library, the same sky the profile is
   drawn in (18-storefront.css's [data-finish] tokens). One holder, a fixed
   layer straight after .sky-bg at the top of <body>, so it paints over the
   page sky and under everything else, the way .sky-bg itself does. It
   lives outside #route-library on purpose: the route's own 140ms entry
   animation (07-routes.css) moves the route, and a fixed layer inside a
   moving parent would move with it.

   The holder shows only while the Library route is on screen
   (setLibraryRoomOnScreen(), called from shell/routes.js's showRoute()).
   Library tools' Room colour switch (S.libraryRoomColour, on by default)
   turns it off, and the library keeps the plain page sky.

   RP1 (docs/80_ROOMS_REPAINTED.md): paintRoomSky() paints the room, as it
   does on the profile. Night sky and Weather draw what's really outside:
   startNightSky()/startWeatherRoom() paint any holder, and both
   stop by themselves once their holder leaves the page. So a change of
   room builds a fresh holder rather than reusing the old one, which is
   what stops the old room's timers. The weather's moving layers stay off
   here (35-library-room.css): the sky is enough behind a list. */
import { S } from '../state.js';
import { displayShelfFinish } from '../profile/shelf-finish.js';
import { paintRoomSky } from '../profile/room-paint.js';

// The room the library shows: null with the switch off, otherwise the room
// colour your profile is drawn in. Pure, for its own unit test.
export function libraryRoomFinish(on, savedFinish, found){
  if(on === false) return null;
  return displayShelfFinish(savedFinish, found);
}

let holder = null;
let shownFinish = null;
let onScreen = true; // the library is the landing route

function syncHidden(){
  if(holder) holder.hidden = !onScreen;
}

export function applyLibraryRoom(){
  if(typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return;
  const finish = libraryRoomFinish(S.libraryRoomColour, S.shelfFinish, S.roomsFound);
  if(holder && holder.isConnected && finish === shownFinish){ syncHidden(); return; }
  if(holder){ holder.remove(); holder = null; }
  shownFinish = finish;
  if(!finish) return;
  const h = document.createElement('div');
  h.className = 'lib-room';
  h.setAttribute('aria-hidden', 'true');
  h.setAttribute('data-finish', finish);
  paintRoomSky(h, finish);
  const sky = document.querySelector('.sky-bg');
  if(sky && sky.parentNode) sky.parentNode.insertBefore(h, sky.nextSibling);
  else document.body.insertBefore(h, document.body.firstChild);
  holder = h;
  syncHidden();
  if(finish === 'sky'){
    import('../profile/night-sky.js').then(m => m.startNightSky(h))
      .catch(() => {}); // the stand-in sky from the CSS stays
  }
  if(finish === 'weather'){
    import('../profile/weather-room.js').then(m => m.startWeatherRoom(h))
      .catch(() => {}); // the stand-in sky from the CSS stays
  }
}

export function setLibraryRoomOnScreen(on){
  onScreen = !!on;
  if(onScreen) applyLibraryRoom(); // picks up a room changed on the profile
  else syncHidden();
}
