// docs/32_SHELF_AND_TURNTABLES.md, ST4: Edit crate -> Turntable sheet.
// Same generic edit-overlay sheet pattern as shelf-finish-sheet.js (ST3),
// simpler: unlike a shelf finish, a turntable you don't have yet isn't
// offered at all (point 6, "a grid of the turntables you have"), so there
// is no tap-to-preview-without-saving step here — every tile shown is one
// an immediate tap actually saves.
import { $, el } from '../util/dom.js';
import { S } from '../state.js';
import { openLayer } from '../shell/nav-stack.js';
import { queueSave } from '../storage/meta.js';
import { hasDeluxe } from '../deluxe.js';
import { TURNTABLE_LINEUP, turntableInfo, turntablesHad, displayTurntable, renderTurntable } from './turntable.js';
import { shelfWoodInfo } from './shelf-wood.js';
import { renderShelfUnit } from './shelf-unit.js';
import { displayShelfFinish } from './shelf-finish.js';
import { shelfUnitRenderProps, pushShelfChoice } from './storefront.js';

function turntableTile(model, current){
  const btn = el('button', 'turntable-pick-tile');
  btn.setAttribute('role', 'radio');
  const selected = model.id === current;
  btn.setAttribute('aria-checked', String(selected));
  if(selected) btn.classList.add('selected');
  const swatch = el('span', 'turntable-pick-swatch');
  swatch.appendChild(renderTurntable(model.id, true, null, false));
  btn.appendChild(swatch);
  btn.appendChild(el('span', 'turntable-pick-label', model.label));
  // UN15 point 5: same DELUXE tag shelf-finish-sheet.js's own swatch already
  // carries for a Deluxe finish.
  if(model.deluxe) btn.appendChild(el('span', 'shelf-finish-sw-tag', 'DELUXE'));
  btn.addEventListener('click', () => pickTurntable(model.id));
  return btn;
}

function pickTurntable(id){
  S.turntable = id;
  queueSave();
  pushShelfChoice({turntable: id});
  renderTurntableSheet();
}

function renderTurntableSheet(){
  const body = $('#turntableBody');
  body.innerHTML = '';

  const shown = displayTurntable(S.turntable, S.turntablesFound, hasDeluxe());
  // PS1 (docs/50_PROFILE_SIDES.md): the preview and every tile are drawn
  // in your own room colour, so a deck looks here as it will on the shelf.
  const finish = displayShelfFinish(S.shelfFinish, hasDeluxe());
  const previewWrap = el('div', 'shelf-finish-preview');
  previewWrap.setAttribute('data-wood', shelfWoodInfo(S.shelfWood).id); // PS10
  previewWrap.appendChild(renderShelfUnit(Object.assign({model: shown, finish, onTapAlbum: () => {}}, shelfUnitRenderProps())));
  body.appendChild(previewWrap);

  // UN15 point 5: "the selected deck's name and note sit directly under
  // the preview, not after all 12 cards."
  const cur = turntableInfo(shown);
  const currentInfo = el('div', 'shelf-finish-current');
  currentInfo.appendChild(el('span', 'shelf-finish-current-name', cur.label));
  currentInfo.appendChild(el('span', 'shelf-finish-current-note', cur.note));
  body.appendChild(currentInfo);

  const had = turntablesHad(S.turntablesFound, hasDeluxe());
  const group = el('div', 'turntable-pick-grid');
  group.setAttribute('data-finish', finish);
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', 'Turntable');
  TURNTABLE_LINEUP.filter(m => had.has(m.id)).forEach(m => group.appendChild(turntableTile(m, shown)));
  body.appendChild(group);
}

export function openTurntableSheet(){
  renderTurntableSheet();
  const overlay = $('#turntableOverlay');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  openLayer('turntable', closeTurntableSheet, {container: overlay});
}

export function closeTurntableSheet(){
  $('#turntableOverlay').classList.remove('open');
  $('#turntableOverlay').setAttribute('aria-hidden', 'true');
}
