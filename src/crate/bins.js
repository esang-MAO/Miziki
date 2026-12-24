/* ================= the Bins sheet =================
   TH5 (docs/71_THREADS.md). Ken, Dec 24: "wouldn't want to have too many
   crates a user has to cycle through. They should be able to select which
   crates are visible/available." One switch per bin beside A–Z and per
   Sort order other than A–Z; a switched-off one leaves the crate and the
   Sort list (crate/model.js's crateHidden()). A–Z itself always stays.
   Opened from the Sort list's last row and from Library tools. Saved as
   S.crateHidden with the other prefs, so it follows the account. */
import { S } from '../state.js';
import { $ } from '../util/dom.js';
import { sheetHeader, toggleRow } from '../ui/parts.js';
import { openLayer, closeLayer } from '../shell/nav-stack.js';
import { queueSave } from '../storage/meta.js';
import { renderTracks } from '../library/view.js';
import { invalidateCrateModel, crateHidden, libraryHasGenres, libraryHasLabels } from './model.js';

const LAYER = 'crate-bins';
export const BINS_LABEL = 'Bins';

// The rows the sheet offers, in order: [key, label, line under it].
export function binRows(hasGenres = libraryHasGenres(), hasLabels = libraryHasLabels()){
  const bins = [
    ['lately', 'Lately', 'Played in the last two weeks'],
    ['new', 'New arrivals', 'Added in the last two weeks'],
    ['sealed', 'Sealed', 'Records you haven\u2019t opened yet'],
    ['45s', '45s', 'Your 7\u2033 and 12\u2033 records at 45'],
    ['picks', 'In rotation', 'Your pinned records'],
  ];
  const orders = [
    hasGenres ? ['genre', 'Genre', ''] : null,
    ['decade', 'Decade', ''],
    hasLabels ? ['label', 'Label', ''] : null,
    ['colour', 'Colour', ''],
  ].filter(Boolean);
  return { bins, orders };
}

// Switch one bin or order on or off.
export function setCrateHidden(key, hidden){
  const now = new Set(Array.isArray(S.crateHidden) ? S.crateHidden : []);
  if(hidden) now.add(key); else now.delete(key);
  S.crateHidden = [...now];
  if(hidden && S.crateGroup === key) S.crateGroup = 'az';
}

function section(host, caption, rows){
  const head = document.createElement('p');
  head.className = 'bins-caption';
  head.textContent = caption;
  host.appendChild(head);
  rows.forEach(([key, label, desc]) => host.appendChild(toggleRow({
    label, desc: desc || null, checked: !crateHidden(key),
    onChange: on => {
      setCrateHidden(key, !on);
      invalidateCrateModel();
      queueSave();
      renderTracks();
    },
  })));
}

let headBuilt = false;
export function openBinsSheet(){
  const overlay = $('#binsOverlay');
  if(!overlay) return;
  if(!headBuilt){
    const head = sheetHeader('Bins');
    head.closeBtn.addEventListener('click', () => closeLayer(LAYER));
    $('#binsHead').appendChild(head);
    headBuilt = true;
  }
  const body = $('#binsBody');
  body.replaceChildren();
  const { bins, orders } = binRows();
  section(body, 'Bins beside A\u2013Z', bins);
  section(body, 'Orders in Sort', orders);
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  openLayer(LAYER, closeBinsSheet, { container: overlay });
}

export function closeBinsSheet(){
  const overlay = $('#binsOverlay');
  if(!overlay) return;
  overlay.classList.remove('open');
  overlay.setAttribute('aria-hidden', 'true');
}
