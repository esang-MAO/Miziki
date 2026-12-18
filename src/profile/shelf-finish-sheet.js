// docs/32_SHELF_AND_TURNTABLES.md, ST3: Edit crate -> Shelf finish sheet,
// the Room colour sheet since PS1 (docs/50_PROFILE_SIDES.md).
// Reuses the app's generic edit-overlay sheet pattern (src/library/
// credits.js's openCreditsSheet() is the template this follows).
import { $, el } from '../util/dom.js';
import { S } from '../state.js';
import { openLayer } from '../shell/nav-stack.js';
import { queueSave } from '../storage/meta.js';
import { hasDeluxe } from '../deluxe.js';
import { SHELF_FINISHES, shelfFinishInfo, displayShelfFinish } from './shelf-finish.js';
import { SHELF_WOODS, shelfWoodInfo } from './shelf-wood.js';
import { renderShelfUnit } from './shelf-unit.js';
import { shelfUnitRenderProps, pushShelfChoice } from './storefront.js';

// The sheet's own transient pick, separate from S.shelfFinish: tapping a
// Deluxe finish without Deluxe (point 3) previews it here without saving,
// and closing the sheet (closeShelfFinishSheet) drops this, so reopening
// always starts from the real saved value again.
let previewId = null;

function finishSwatch(f, current){
  const btn = el('button', 'shelf-finish-sw');
  btn.setAttribute('role', 'radio');
  const selected = f.id === current;
  btn.setAttribute('aria-checked', String(selected));
  if(selected) btn.classList.add('selected');
  // PS1: a small flat room in this colour, drawn by 18-storefront.css
  // from the same [data-finish] tokens the shelf unit reads.
  const chip = el('span', 'shelf-finish-chip');
  chip.setAttribute('data-finish', f.id);
  btn.appendChild(chip);
  btn.appendChild(el('span', 'shelf-finish-sw-label', f.label));
  if(f.deluxe) btn.appendChild(el('span', 'shelf-finish-sw-tag', 'DELUXE'));
  btn.addEventListener('click', () => pickFinish(f.id));
  return btn;
}

// ST3 point 3 (Ember, Sea glass and Ink since PS1): "without Deluxe,
// tapping Teak/Ash/Black ash previews it on
// the unit but doesn't save; leaving the sheet returns to the saved
// finish. No upsell copy beyond the tag and caption." A finish Deluxe
// does allow saves immediately, the same instant-apply shape every other
// picker in this app uses (theme segmented control, turntable picker) --
// no separate "Save"/"Done" step.
function pickFinish(id){
  const info = shelfFinishInfo(id);
  if(info.deluxe && !hasDeluxe()){
    previewId = id;
  } else {
    previewId = null;
    S.shelfFinish = id;
    queueSave();
    pushShelfChoice({shelfFinish: id});
  }
  renderShelfFinishSheet();
}

// PS10 (docs/50_PROFILE_SIDES.md): the shelf wood, free, saved at once.
function woodSwatch(w, current){
  const btn = el('button', 'shelf-finish-sw');
  btn.setAttribute('role', 'radio');
  const selected = w.id === current;
  btn.setAttribute('aria-checked', String(selected));
  if(selected) btn.classList.add('selected');
  const chip = el('span', 'shelf-wood-chip');
  chip.setAttribute('data-wood', w.id);
  btn.appendChild(chip);
  btn.appendChild(el('span', 'shelf-finish-sw-label', w.label));
  btn.addEventListener('click', () => pickWood(w.id));
  return btn;
}

function pickWood(id){
  S.shelfWood = shelfWoodInfo(id).id;
  queueSave();
  pushShelfChoice({shelfWood: S.shelfWood});
  renderShelfFinishSheet();
}

// PS10: the Night sky preview draws the real sky, like the profile does.
function paintPreviewSky(node, finish){
  if(finish !== 'sky') return;
  import('./night-sky.js').then(m => m.paintNightSky(node, {width: 360, height: 300}))
    .catch(() => {}); // the stand-in sky from the CSS stays
}

function renderShelfFinishSheet(){
  const body = $('#shelfFinishBody');
  body.innerHTML = '';

  const shown = previewId || displayShelfFinish(S.shelfFinish, hasDeluxe());
  const previewWrap = el('div', 'shelf-finish-preview');
  // PS9 (docs/50_PROFILE_SIDES.md): the shelf is neutral shelving in every
  // room, so the preview shows the colour as the room does, in the sky
  // behind the shelf.
  previewWrap.setAttribute('data-finish', shown);
  previewWrap.setAttribute('data-wood', shelfWoodInfo(S.shelfWood).id);
  paintPreviewSky(previewWrap, shown);
  previewWrap.appendChild(renderShelfUnit(Object.assign({model: 'standard', finish: shown, onTapAlbum: () => {}}, shelfUnitRenderProps())));
  body.appendChild(previewWrap);

  const group = el('div', 'shelf-finish-swatches');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', 'Room colour');
  SHELF_FINISHES.forEach(f => group.appendChild(finishSwatch(f, shown)));
  body.appendChild(group);

  const cur = shelfFinishInfo(shown);
  const currentInfo = el('div', 'shelf-finish-current');
  currentInfo.appendChild(el('span', 'shelf-finish-current-name', cur.label));
  currentInfo.appendChild(el('span', 'shelf-finish-current-note', cur.note));
  body.appendChild(currentInfo);

  body.appendChild(el('h2', 'p-label shelf-finish-heading', 'Shelf'));
  const woods = el('div', 'shelf-finish-swatches');
  woods.setAttribute('role', 'radiogroup');
  woods.setAttribute('aria-label', 'Shelf wood');
  SHELF_WOODS.forEach(w => woods.appendChild(woodSwatch(w, shelfWoodInfo(S.shelfWood).id)));
  body.appendChild(woods);

  body.appendChild(el('p', 'note shelf-finish-caption',
    'Friends who visit your crate see this colour and shelf.'));
}

export function openShelfFinishSheet(){
  previewId = null;
  renderShelfFinishSheet();
  const overlay = $('#shelfFinishOverlay');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  openLayer('shelf-finish', closeShelfFinishSheet, {container: overlay});
}

export function closeShelfFinishSheet(){
  previewId = null;
  $('#shelfFinishOverlay').classList.remove('open');
  $('#shelfFinishOverlay').setAttribute('aria-hidden', 'true');
}
