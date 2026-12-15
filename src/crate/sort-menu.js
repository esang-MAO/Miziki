// FT3 (docs/41_FIT.md): the crate's Sort pill says just "Sort"; tapping it
// opens a short list (A–Z, Genre when the library has genre tags, Decade),
// and picking one applies it and closes the list (Ken, Dec 15). Replaces
// the old tap-to-cycle chip, where the only way to reach Decade from A–Z
// was to tap twice without seeing what was coming.
//
// Also owns the Now playing pill's ticker: the pill sits between Sort and
// the record count, so its text scrolls only when the album name doesn't
// fit the room left. Reduced motion is handled in CSS (10-crate.css):
// no animation, an ellipsis instead.
import { S } from '../state.js';
import { $ } from '../util/dom.js';
import { listMenu } from '../ui/parts.js';
import { openLayer, closeLayer } from '../shell/nav-stack.js';
import { queueSave } from '../storage/meta.js';
import { renderTracks } from '../library/view.js';
import { invalidateCrateModel, crateGroupOptions, crateTickerDistance, libraryHasGenres, CRATE_GROUP_LABELS } from './model.js';

const LAYER = 'crate-sort-menu';

export function openCrateSortMenu(btn){
  const menu = $('#crateSortMenu'), scrim = $('#crateSortMenuScrim');
  if(!menu || !scrim) return;
  const options = crateGroupOptions(libraryHasGenres());
  menu.innerHTML = '';
  const list = listMenu([options.map(key => ({
    label: CRATE_GROUP_LABELS[key],
    onClick: () => pickCrateGroup(key),
  }))]);
  // Mark the order in use. The check is drawn by CSS (05-parts.css's
  // .is-current), the paper colour, never amber (amber never signals state).
  list.querySelectorAll('.p-list-menu-item').forEach((item, i) => {
    item.setAttribute('role', 'menuitemradio');
    const current = options[i] === S.crateGroup;
    item.setAttribute('aria-checked', String(current));
    if(current) item.classList.add('is-current');
  });
  menu.appendChild(list);
  const r = btn.getBoundingClientRect();
  menu.style.top = Math.round(r.bottom + window.scrollY + 8) + 'px';
  menu.style.left = Math.round(r.left) + 'px';
  menu.style.right = 'auto';
  scrim.classList.add('open');
  menu.classList.add('open');
  btn.setAttribute('aria-expanded', 'true');
  openLayer(LAYER, closeCrateSortMenu, { container: [menu, scrim] });
  const first = menu.querySelector('.is-current') || menu.querySelector('.p-list-menu-item');
  if(first) first.focus({ preventScroll: true });
}

export function closeCrateSortMenu(){
  const menu = $('#crateSortMenu'), scrim = $('#crateSortMenuScrim'), btn = $('#crateGroupToggleTab');
  if(menu) menu.classList.remove('open');
  if(scrim) scrim.classList.remove('open');
  if(btn) btn.setAttribute('aria-expanded', 'false');
}

function pickCrateGroup(key){
  closeLayer(LAYER);
  if(key === S.crateGroup) return;
  S.crateGroup = key;
  invalidateCrateModel();
  queueSave();
  renderTracks();
}

export function wireCrateSortMenu(){
  const btn = $('#crateGroupToggleTab'), scrim = $('#crateSortMenuScrim');
  if(btn) btn.addEventListener('click', () => openCrateSortMenu(btn));
  if(scrim) scrim.addEventListener('click', () => closeLayer(LAYER));
  window.addEventListener('resize', () => {
    const pill = document.querySelector('#crateNowSlot .crate-topbar.show');
    if(pill) updateTicker(pill);
  });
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
