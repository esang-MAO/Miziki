import { S } from '../state.js';
import { $ } from '../util/dom.js';
import { formatBytes, totalLibraryBytes } from '../library/delete.js';
import { readUsage, formatUsage } from '../storage/usage.js';
import { updateSearchChipsVisibility, resetSearchFilter } from '../library/search.js';
import { isLibraryRouteVisible } from './routes.js';
import { openLayer, closeLayer } from './nav-stack.js';
import { saveScrollPosition, restoreScrollPosition } from './scroll-memory.js';
import { sheetHeader } from '../ui/parts.js';

/* ================= navigation shell: header actions, search field, add menu =================
   isLibraryRouteVisible, updateHeaderActionsAvailability,
   updateLibTabsForLayout, refreshLibraryTools, the header search field
   (openSearchField/closeSearchField/isSearchFieldOpen), and the Library
   tools sheet, which also adds songs. */

// the library tabs row (icons + the Songs/Crate/Artists/Playlists group)
// only ever shows on the library route; the icons stay even with an empty
// library (⋯ adds songs), but the tab
// buttons and the search icon itself only make sense once there's something
// to switch between or search (S1 §2.1)
export function updateHeaderActionsAvailability(){
  const isLibrary = isLibraryRouteVisible();
  // the search field takes this row's place while it's open
  $('#libNav').style.display = isLibrary && !isSearchFieldOpen() ? 'flex' : 'none';
  $('#libNavTabs').style.display = (isLibrary && S.tracks.length) ? 'flex' : 'none';
  $('#hdrSearchBtn').style.display = (isLibrary && S.tracks.length) ? '' : 'none';
}

// the crate replaces Albums as the first tab when that's the saved layout,
// so Songs/Artists/Playlists are never hidden by it (S1 §2.2, S2 §5)
export function updateLibTabsForLayout(){
  const firstTab = $('#libNav [data-view="crate"]') || $('#libNav [data-view="albums"]');
  if(!firstTab) return;
  if(S.libraryLayout === 'crate'){ firstTab.dataset.view = 'crate'; firstTab.textContent = 'Crate'; }
  else { firstTab.dataset.view = 'albums'; firstTab.textContent = 'Albums'; }
}

// Library tools lives in Profile › Settings, parked in #libToolsStash the
// rest of the time (profile/screens.js's own parkLibraryTools()/
// renderAppSettingsScreen(), the same stash shape #playbackSettings already
// uses). Its visibility is governed entirely by which DOM parent currently
// holds it, not by which route is active, so this only refreshes its
// counts/row states, never a display toggle of its own — the stash itself,
// and renderAppSettingsScreen()'s own "Playback & behavior"-style section
// it's appended into, are what show or hide it.
export function refreshLibraryTools(){
  const tools = $('#libTools');
  if(!tools) return;
  const hasTracks = S.tracks.length > 0;
  $('#libToolsBody').style.display = hasTracks ? '' : 'none';
  $('#libToolsFooter').textContent = hasTracks
    ? (S.tracks.length + (S.tracks.length === 1 ? ' track' : ' tracks') + ' · ' + formatBytes(totalLibraryBytes()) + ' · stored on this device')
    : '';
  refreshStorageUsage();
}

// BD5 (docs/38_BEFORE_THE_DOMAIN.md): a separate async fill-in from the
// synchronous DOM refresh above, since navigator.storage.estimate() (behind
// readUsage()) is itself async -- best-effort, never blocks the rest of the
// panel, the same posture every heal/estimate call in this app already has.
function refreshStorageUsage(){
  const el = $('#libStorageUsage');
  if(!el) return;
  readUsage().then(usage => {
    if(!usage){ el.textContent = ''; el.classList.remove('warn'); return; }
    let text = formatUsage(usage.usage, usage.quota);
    // S.storagePersisted is set once, in main.js's restoreLibrary() -- false
    // specifically means the browser was asked and said no, not "unknown."
    if(S.storagePersisted === false){
      text += ' This browser may clear Miziki’s library if the device runs low on space.';
      el.classList.add('warn');
    } else el.classList.remove('warn');
    el.textContent = text;
  }).catch(() => {});
}

// header search field: swaps the library tabs row for a full-width search
// input, which lives in the header above it (S1 §2.1). Cancel clears and
// closes; the × only clears.
export function openSearchField(){
  // LB9 point 1: "Cancel and Escape restore the view you came from,
  // scrolled where you were" -- saved against #libBody's own internal
  // scroller (updateLibBodyInset()) rather than window.scrollY, the same
  // `target` shape renderTracks()'s own lib-view: keys already use.
  saveScrollPosition('search-entry', $('#libBody'));
  $('#libNav').style.display = 'none';
  $('#hdrSearchRow').style.display = 'flex';
  $('#hdrSearchBtn').classList.add('active');
  $('#librarySearch').focus();
  updateSearchChipsVisibility();
  // The search field's own container (#hdrSearchRow) lives in <header>, a
  // sibling of <section id="route-library"> -- #libBody, where the actual
  // results render, is a descendant of that sibling. Without #libBody
  // listed here too, inertSiblingsOnPathTo() (nav-stack.js) has no reason
  // to protect it and marks the whole library section inert along with
  // every other header sibling, so a found result's row is there and
  // highlighted by the query but unreachable to a tap: search still finds
  // it, nothing happens when you tap it.
  openLayer('search-field', closeSearchField, { container: [$('#hdrSearchRow'), $('#libBody')] });
}
// UN5 point 2: Cancel and Escape both close this layer (Escape via
// nav-stack's own global handler, bypassing wiring/search.js's Cancel
// button listener entirely), so the query-clearing has to live here, not
// just on the Cancel button, or Escape would leave the stale query (and
// its filter chips) showing once the field closes. Clearing through a
// dispatched `input` event -- rather than importing renderTracks and
// risking a header.js <-> library/view.js import cycle -- reuses
// wiring/search.js's own existing input listener, which already
// schedules the redraw.
export function closeSearchField(){
  $('#librarySearch').value = '';
  $('#hdrSearchClear').style.display = 'none';
  resetSearchFilter();
  // wiring/search.js's own input listener renders immediately (no debounce)
  // once the field is empty, so renderTracks() has already rebuilt the
  // prior view by the time dispatchEvent() returns -- restoreScrollPosition
  // right after is restoring onto that already-rebuilt content, not onto
  // whatever search results were showing a moment ago.
  $('#librarySearch').dispatchEvent(new Event('input', { bubbles: true }));
  restoreScrollPosition('search-entry', $('#libBody'));
  $('#hdrSearchRow').style.display = 'none';
  updateHeaderActionsAvailability();
  $('#hdrSearchBtn').classList.remove('active');
  $('#searchChips').style.display = 'none';
  $('#searchHint').style.display = 'none';
}
export function isSearchFieldOpen(){
  return $('#hdrSearchRow').style.display !== 'none';
}

// UN3 (docs/36_UNIFORMITY.md point 6, decision 11): the library header's
// own "···" opens Library tools directly now (it was the menu's only
// real destination) -- a full sheet (sheetHeader()'s look, src/ui/
// parts.js) rather than the old two-row popover that grew into a panel
// in place. The header is built once, lazily, on first open.
let libToolsSheetHeadBuilt = false;
export function openLibraryToolsPanel(){
  const overlay = $('#libToolsSheetOverlay');
  if(!libToolsSheetHeadBuilt){
    const built = sheetHeader('Library tools');
    built.closeBtn.addEventListener('click', () => closeLayer('lib-tools-sheet'));
    $('#libToolsSheetHead').appendChild(built);
    libToolsSheetHeadBuilt = true;
  }
  const libTools = $('#libTools'), bodyHost = $('#libToolsSheetBody');
  // reparent, never copy -- "whichever opens last owns the element" (point
  // 3); profile/screens.js's own parkLibraryTools()/renderAppSettingsScreen()
  // do the same unconditional re-grab shape on their side.
  if(libTools && bodyHost && libTools.parentNode !== bodyHost) bodyHost.appendChild(libTools);
  // nothing to select in an empty library
  $('#libToolsSelectRow').style.display = S.tracks.length ? '' : 'none';
  refreshLibraryTools();
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  $('#hdrOverflowBtn').setAttribute('aria-expanded', 'true');
  openLayer('lib-tools-sheet', closeLibraryToolsPanel, { container: overlay });
}
export function closeLibraryToolsPanel(){
  const overlay = $('#libToolsSheetOverlay');
  const libTools = $('#libTools'), bodyHost = $('#libToolsSheetBody'), stash = $('#libToolsStash');
  // only hand it back if this sheet is still the one holding it -- if
  // Settings already re-grabbed it (can't happen on the same route, but
  // guarded per point 4 anyway), leave it where it is.
  if(libTools && stash && libTools.parentNode === bodyHost) stash.appendChild(libTools);
  overlay.classList.remove('open');
  overlay.setAttribute('aria-hidden', 'true');
  $('#hdrOverflowBtn').setAttribute('aria-expanded', 'false');
}
export function isLibraryToolsPanelOpen(){
  return $('#libToolsSheetOverlay').classList.contains('open');
}
