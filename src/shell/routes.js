import { $ } from '../util/dom.js';
import { renderProfile, goProfileHome } from '../profile/screens.js';
import { resetProfileSide } from '../profile/sides.js';
import { startFindNoteVisit } from '../profile/find-note.js';
import { renderHome } from '../social/screens/home.js';
import { socialFeaturesOn } from '../social/social-on.js';
import { updateHeaderActionsAvailability, isSearchFieldOpen } from './header.js';
// GF is read-only here (see refactor rule 7) — not reassigned, only read.
import { GF } from '../gatefold/view.js';
import { forceCloseLayer, recordRoute, afterLayersClosed, returnToProfile, profileDepth } from './nav-stack.js';
import { saveScrollPosition, restoreScrollPosition } from './scroll-memory.js';
import { updateLibBodyInset } from '../library/view.js';
import { clearPulledAlbum } from '../crate/pick.js';
import { setLibraryRoomOnScreen } from '../library/room-colour.js';
import { setSeasonRoomOnScreen } from '../profile/season-room.js';
// RF26 (docs/12_REFINE.md): a real circular pair with sundown-sheet.js now
// — that module imports selectSundownView/lastSundownView back from here,
// the same peer-import shape as audio/engine.js and player/transport.js
// (see CLAUDE.md's refactor rule 8).
import { openSundownSheet } from './sundown-sheet.js';

export function isLibraryRouteVisible(){
  const r = document.getElementById('route-library');
  return !!(r && r.classList.contains('on'));
}
export function isProfileRouteVisible(){
  const r = document.getElementById('route-profile');
  return !!(r && r.classList.contains('on'));
}

// DA3 (docs/DAY_ARC.md): the Sundown route's own Day/Sound switch — lives
// here, not in src/wiring/sundown.js, specifically so showRoute()'s own
// character->sundown redirect just below can call it directly without a
// wiring file ever being imported from a shell/ module (wiring imports
// from shell/, never the other way — see CLAUDE.md's own module-layering
// convention). src/wiring/sundown.js imports this back for its own tab
// click handlers and its own "restore last view" call at boot, the usual
// direction for a wiring file reaching into a shell/ one.
const SUNDOWN_VIEW_KEY = 'miziki.sundownView';
// NV3 (docs/11_SMOOTH_NAVIGATION.md): which sub-view is on screen right now,
// so its own scroll position can be saved before switching away from it —
// module-private, the same "track what's current so the thing leaving can
// be saved" shape showRoute() itself uses below for the route level.
let currentSundownView = null;
export function selectSundownView(view){
  view = view === 'sound' ? 'sound' : 'day';
  // switching to the view already on screen (e.g. re-tapping the same tab)
  // must never fight the scroll position the user is already at
  const isNewView = currentSundownView !== view;
  // FT5 (docs/41_FIT.md): Day and Sound scroll inside the sheet's own body
  // (.sundown-sheet-body), not the page. This used to save/restore the
  // window's scroll -- left over from when Sundown was a route -- which
  // moved the page behind the sheet (Settings jumped while you used it).
  const sheetBody = $('.sundown-sheet-body');
  if(currentSundownView && isNewView && sheetBody) saveScrollPosition('sundown-view:' + currentSundownView, sheetBody);
  document.querySelectorAll('[data-sundown-view]').forEach(b =>
    b.setAttribute('aria-selected', String(b.dataset.sundownView === view)));
  const dayEl = $('#sundownDayView'), soundEl = $('#sundownSoundView');
  if(dayEl) dayEl.style.display = view === 'day' ? '' : 'none';
  if(soundEl) soundEl.style.display = view === 'sound' ? '' : 'none';
  // SD2 (docs/74_SUNDOWN.md): the sky and the switcher on it are Day's only
  const sheet = $('#sundownSheet');
  if(sheet) sheet.dataset.view = view;
  // device-only, same posture as S.theme's own localStorage mirror
  // (src/theme-boot.js) — never synced, never part of prefs/backup.
  try{ localStorage.setItem(SUNDOWN_VIEW_KEY, view); }catch(_e){} // private browsing/quota -- expected, not logged
  currentSundownView = view;
  if(isNewView && sheetBody) restoreScrollPosition('sundown-view:' + view, sheetBody);
}
export function lastSundownView(){
  try{ return localStorage.getItem(SUNDOWN_VIEW_KEY) === 'sound' ? 'sound' : 'day'; }
  catch(_e){ return 'day'; }
}

// GX1 (docs/47_GATEFOLD_EXITS.md decision 7): a tab tap. With a record
// open over Library, the tab bar is live now, so a Library tap means "take
// me back to Library", which closes the record. showRoute() itself leaves
// the gatefold alone for 'library', since a Back that restores the Library
// route (onRouteRestore) or an internal showRoute('library') must not.
// The other tabs already close it inside showRoute().
export function routeFromTab(name){
  if(name === 'library' && GF) forceCloseLayer('gatefold');
  // PN1 (docs/62_RECORDS_LISTENING.md): the Profile tab, tapped on any
  // Profile screen, goes straight back to your Profile.
  if(name === 'profile' && currentRouteName === 'profile' && goProfileHome()) return;
  // BK1: back to the Profile screen you left for the library. An open
  // record closes first, and its history entry has to be gone before
  // Profile's go in.
  if(name === 'profile' && currentRouteName === 'library' && profileDepth()){
    afterLayersClosed(['gatefold', 'search-field'], () => { if(!returnToProfile()) showRoute(name); });
    return;
  }
  showRoute(name);
}

// NV3: which route is on screen right now, so its own scroll position can be
// saved just before showRoute() switches to a different one.
let currentRouteName = null;
export function showRoute(name){
  // RF26 (docs/12_REFINE.md): Sundown and the old Character tab are both
  // gone as routes — "sundown"/"character" (a stale saved last-tab value,
  // an old link, a future typo) open the sheet over whatever route is
  // already on screen instead, rather than switching to a route id that
  // no longer exists in the DOM at all. The sheet's own teardown
  // (sundown-sheet.js) handles returning the preview to live time on
  // close — this function no longer needs to.
  if(name === 'sundown'){ openSundownSheet('day'); return; }
  if(name === 'character'){ openSundownSheet('sound'); return; }
  // SO1 (docs/52_SOCIAL_OFF.md): Home isn't a route while the social side
  // is off -- a stale saved tab or old link lands on Library instead.
  if(name === 'home' && !socialFeaturesOn()) name = 'library';
  // re-tapping the tab already on screen must never fight the scroll
  // position the user is already at
  const isNewRoute = currentRouteName !== name;
  // NV3: save the leaving route's own scroll position before anything about
  // the DOM changes — window.scrollY here is still wherever the user left it.
  if(currentRouteName && isNewRoute) saveScrollPosition('route:' + currentRouteName);
  // The lib-scroll-lock class is set/cleared only here, tied 1:1 to the one
  // function that already switches which .route is on, so it can never
  // outlive the route it belongs to: always removed before anything else
  // about the route changes, and only re-added once the Library route is
  // confirmed on screen and its own scroll position (always 0 — see below)
  // has already settled. Trap: a reactive body:has(...) selector toggling
  // body overflow:hidden instead breaks on real iOS Safari — toggling
  // overflow:hidden on a body that's mid-scroll is a known engine quirk, and
  // a reactive selector gives no single place to guarantee the lock lifts.
  if(isNewRoute) document.body.classList.remove('lib-scroll-lock');
  // PK3 (docs/45_PICK_A_RECORD.md decision 15): leaving the library takes
  // the crate's "Pulled for you" tag off.
  if(isNewRoute && currentRouteName === 'library') clearPulledAlbum();
  // the gatefold is a library-only view (opened from the crate); it must
  // never persist over another tab's content since it's a fixed full-screen
  // overlay that would otherwise hide whatever route is switched to — an
  // instant, non-animated close (NV2, docs/11_SMOOTH_NAVIGATION.md): an
  // unrelated tab switch is not the user dismissing the gatefold, so it
  // shouldn't also play the gatefold's own ~600ms close animation
  if(name !== 'library' && GF) forceCloseLayer('gatefold');
  document.querySelectorAll('.tabbar-btn').forEach(b => b.setAttribute('aria-selected', String(b.dataset.route === name)));
  document.querySelectorAll('.route').forEach(p => p.classList.toggle('on', p.id === 'route-' + name));
  $('#appHeader').classList.toggle('no-border', name === 'library');
  // Room colour in the library (docs/54_LIBRARY_ROOM.md): the room's sky
  // shows behind the library only while the library is on screen.
  setLibraryRoomOnScreen(name === 'library');
  setSeasonRoomOnScreen(name === 'profile'); // and a season's behind Listening
  // UN12 (docs/36_UNIFORMITY.md point 12): Profile's one header -- the
  // "{username}'s crate" plate and Settings gear, shown only on this
  // route (profile/screens.js's renderProfile() narrows it further to
  // just the home screen within the route via .on-profile-sub).
  $('#appHeader').classList.toggle('on-profile', name === 'profile');
  updateHeaderActionsAvailability();
  if(name !== 'library'){
    if(isSearchFieldOpen()) forceCloseLayer('search-field');
  }
  recordRoute(name);
  if(name === 'profile'){
    // PS3 (docs/50_PROFILE_SIDES.md decision 3): every visit opens on side
    // A, the room; a re-render within the visit keeps the side.
    // FR2b (docs/51_FREE.md): and each visit may show one find note.
    // BK1: coming back to a screen inside Profile carries the visit on, so
    // Back from it still lands on the side it was opened from.
    if(isNewRoute){ if(!profileDepth()) resetProfileSide(); startFindNoteVisit(); }
    renderProfile();
  }
  if(name === 'home') renderHome();
  currentRouteName = name;
  // NV3: restore the entering route's own remembered position (top, on a
  // first visit) — after its content is actually on screen, not before.
  if(isNewRoute) restoreScrollPosition('route:' + name);
  // The Library route is never actually a saved-position candidate once
  // locked (window.scrollY can't move away from 0 while the class above is
  // set, so 'route:library' only ever remembers 0) — restoreScrollPosition
  // just landed it there, so it's always safe to lock here, applied last so
  // nothing above this line ever runs against an already-locked body.
  // updateLibBodyInset() gives #libBody its own internal scroll within
  // whatever room is left under the header/tabs and above the mini
  // player/tab bar, since body itself can no longer scroll to reveal a
  // longer Songs/Artists/Playlists list — Crate view already sizes its own
  // stage to fit (applyCrateMiniInset()) and needs no scrolling at all.
  if(name === 'library'){
    document.body.classList.add('lib-scroll-lock');
    updateLibBodyInset();
  }
}
