// FT3 (docs/41_FIT.md): the crate's Sort pill says just "Sort"; tapping it
// opens a short list (A–Z, Genre when the library has genre tags, Decade),
// and picking one applies it and closes the list (Ken, Dec 15). Replaces
// the old tap-to-cycle chip, where the only way to reach Decade from A–Z
// was to tap twice without seeing what was coming.
//
// PK2 (docs/45_PICK_A_RECORD.md decision 1): "Pull one for me" is the
// list's first row, above a divider and the orders. It's a plain menuitem
// (never checked), and it's left out when there's no record to pull
// (decision 11).
//
// Also re-measures the Now playing pill's ticker (crate/ticker.js) when
// the screen size changes.
import { S } from '../state.js';
import { $ } from '../util/dom.js';
import { listMenu } from '../ui/parts.js';
import { openLayer, closeLayer } from '../shell/nav-stack.js';
import { queueSave } from '../storage/meta.js';
import { renderTracks } from '../library/view.js';
import { invalidateCrateModel, crateGroupOptions, libraryHasGenres, CRATE_GROUP_LABELS } from './model.js';
import { updateTicker } from './ticker.js';
import { crateCanPull, pullRecordFromCrate } from './view.js';
import { clearPulledAlbum } from './pick.js';

const LAYER = 'crate-sort-menu';
export const PULL_LABEL = 'Pull one for me';

export function openCrateSortMenu(btn){
  const menu = $('#crateSortMenu'), scrim = $('#crateSortMenuScrim');
  if(!menu || !scrim) return;
  const options = crateGroupOptions(libraryHasGenres());
  menu.innerHTML = '';
  const orders = options.map(key => ({
    label: CRATE_GROUP_LABELS[key],
    onClick: () => pickCrateGroup(key),
  }));
  const canPull = crateCanPull();
  const list = listMenu(canPull ? [[{label: PULL_LABEL, onClick: pullOne}], orders] : [orders]);
  // Mark the order in use. The check is drawn by CSS (05-parts.css's
  // .is-current), the paper colour, never amber (amber never signals state).
  const items = Array.from(list.querySelectorAll('.p-list-menu-item'));
  if(canPull) items.shift().classList.add('crate-sort-pull');
  items.forEach((item, i) => {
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

function pullOne(){
  closeLayer(LAYER);
  pullRecordFromCrate();
}

function pickCrateGroup(key){
  closeLayer(LAYER);
  if(key === S.crateGroup) return;
  // PK3 decision 15: a new order takes the "Pulled for you" tag off.
  clearPulledAlbum();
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
