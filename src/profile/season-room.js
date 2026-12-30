/* RP2 (docs/80_ROOMS_REPAINTED.md): a room for each season, behind the
   Listening screen. Winter has snow light and falling snow, Spring blossom
   over new green, Summer a low sun and fireflies, Autumn embers and
   leaves. It changes with the screen's ‹ ›; Last 90 days stands in the
   season it is now.

   Drawn as the room colours are (profile/room-paint.js): a still picture
   for each theme, put on one fixed layer after .sky-bg, the way the
   library's room is (library/room-colour.js). The layer shows only while
   Listening does. "Sky follows the seasons" in Settings turns it off with
   the rest of the seasons' colour, and the plain page sky stays.

   Each sky is deeper than a room's, since the season's groove lies on it:
   .season-groove-disc gets a soft dark (or pale) record behind it, in
   --season-deep (38-season-room.css), so all seven time-of-day colours keep 3:1
   (tests/unit/season-room.test.js). */
import { AIR, seeded } from './room-air.js';
import { pictureCss, putSky, sheetWidth, smooth } from './room-paint.js';
import { seasonAtOffset, seasonKeyFor } from '../sundown/rhythm.js';

// c is the colour of what's in the air. Light comes in at the top, with a fainter one at the foot.
const AT = [0, 16, 34, 62, 100];
const SEASONS = {
  winter: { c: '#A9C4E4', air: 'snow',
    dark: { amount: 0.62, stops: ['#2B4775', '#233C68', '#1A2E54', '#13223F', '#0C172D'],
      lights: [{ x: 82, y: 0, w: 110, h: 34, col: '#8FB4E6', a: 0.3 }, { x: 22, y: 96, w: 110, h: 22, col: '#4668AC', a: 0.23 }] },
    light: { amount: 0.7, stops: ['#CBDAF0', '#D6E3F4', '#DFE9F5', '#E6ECF3', '#EEF0F1'],
      lights: [{ x: 82, y: 0, w: 110, h: 34, col: '#F4F9FF', a: 0.8 }] } },
  spring: { c: '#F2B4C6', air: 'petals',
    dark: { amount: 0.68, stops: ['#1F4A38', '#193D2F', '#143227', '#10271F', '#0A1A15'],
      lights: [{ x: 96, y: 2, w: 105, h: 36, col: '#C96087', a: 0.3 }, { x: 18, y: 96, w: 110, h: 22, col: '#5F9E58', a: 0.18 }] },
    light: { amount: 0.7, c: '#EC93B0', stops: ['#CDE6CF', '#D8EBD6', '#E2EEDC', '#EAF0E1', '#F1F1E6'],
      lights: [{ x: 96, y: 2, w: 105, h: 38, col: '#FBCBDB', a: 0.85 }] } },
  summer: { c: '#F6C45A', air: 'fireflies',
    dark: { amount: 0.59, stops: ['#185A60', '#124A52', '#0D3B45', '#0A2E38', '#062028'],
      lights: [{ x: 16, y: 0, w: 110, h: 38, col: '#F2A23C', a: 0.285 }, { x: 78, y: 96, w: 110, h: 24, col: '#249080', a: 0.16 }] },
    light: { amount: 0, stops: ['#BFE6E2', '#CFECE4', '#DDEFE3', '#E8F0E0', '#F2F0E2'],
      lights: [{ x: 16, y: 0, w: 115, h: 40, col: '#FFE3A0', a: 0.95 }] } },
  autumn: { c: '#E8963A', air: 'leaves',
    dark: { amount: 0.62, stops: ['#7C3323', '#662A26', '#4F2229', '#3B1A26', '#260F1A'],
      lights: [{ x: 24, y: 0, w: 110, h: 38, col: '#EE8A32', a: 0.34 }, { x: 76, y: 96, w: 110, h: 22, col: '#A8432A', a: 0.22 }] },
    light: { amount: 0.53, stops: ['#F5CDB2', '#F6D8C2', '#F5E0CF', '#F4E7DA', '#F4EDE3'],
      lights: [{ x: 24, y: 0, w: 110, h: 38, col: '#FFDFA6', a: 0.85 }] } },
};

// The season a Listening step stands in: its own, or for Last 90 days
// (offset 0) the one `now` is in. Null with the switch off.
export function seasonOnShow(offset, on, now = Date.now()){
  if(on === false) return null;
  return (offset ? seasonAtOffset(now, -offset).key : seasonKeyFor(now)).split('-')[1];
}

// As data, the shape roomPicture() gives
export function seasonPicture(name, theme, w = 390){
  const s = SEASONS[name], v = s[theme];
  return { grain: theme === 'dark', glows: v.lights,
    marks: v.amount ? AIR[s.air](seeded(name), w, v.c || s.c, v.amount) : [],
    stops: smooth(v.stops.map((c, i) => [AT[i], c])) };
}

let holder = null;
let shown = null; // the season Listening is on, or null
let onProfile = false;

function sync(){
  if(typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return;
  if(!shown || !onProfile){ if(holder) holder.hidden = true; return; }
  if(!holder || !holder.isConnected){
    holder = document.createElement('div');
    holder.className = 'season-room';
    holder.setAttribute('aria-hidden', 'true');
    const sky = document.querySelector('.sky-bg');
    if(sky && sky.parentNode) sky.parentNode.insertBefore(holder, sky.nextSibling);
    else document.body.insertBefore(holder, document.body.firstChild);
  }
  const w = sheetWidth(), key = shown + w;
  if(holder.dataset.season !== key){
    holder.dataset.season = key;
    putSky(holder, { dark: pictureCss(seasonPicture(shown, 'dark', w), w), light: pictureCss(seasonPicture(shown, 'light', w), w) });
  }
  holder.hidden = false;
}

// profile/screens.js: the season Listening is on, null for any other screen
export function showSeasonRoom(name){ shown = name; sync(); }
// shell/routes.js: whether the Profile tab is the one on screen
export function setSeasonRoomOnScreen(on){ onProfile = !!on; sync(); }
