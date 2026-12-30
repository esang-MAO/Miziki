// docs/32_SHELF_AND_TURNTABLES.md, ST3: Edit crate -> Shelf finish sheet,
// the Room colour sheet since PS1 (docs/50_PROFILE_SIDES.md).
// Reuses the app's generic edit-overlay sheet pattern (src/library/
// credits.js's openCreditsSheet() is the template this follows).
import { $, el } from '../util/dom.js';
import { S } from '../state.js';
import { openLayer } from '../shell/nav-stack.js';
import { queueSave } from '../storage/meta.js';
import { SHELF_FINISHES, shelfFinishInfo, displayShelfFinish } from './shelf-finish.js';
import { roomsHad, foundLine, LIVE_SKY_ID } from './room-finds.js';
import { toggleRow } from '../ui/parts.js';
import { WEATHER_CREDIT } from '../weather/weather.js';
import { paintRoomSky } from './room-paint.js';
import { SHELF_WOODS, shelfWoodInfo } from './shelf-wood.js';
import { renderShelfUnit } from './shelf-unit.js';
import { shelfUnitRenderProps, pushShelfChoice } from './storefront.js';
import { socialFeaturesOn } from '../social/social-on.js';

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
  paintRoomSky(chip, f.id, { flat: true, w: 390 });
  btn.appendChild(chip);
  btn.appendChild(el('span', 'shelf-finish-sw-label', f.label));
  btn.addEventListener('click', () => pickFinish(f.id));
  return btn;
}

// FR1 (docs/51_FREE.md): only the colours this account has are offered
// (like the turntable sheet), so every swatch saves at once -- the same
// instant-apply shape every other picker in this app uses, with no
// separate "Save"/"Done" step and no preview-only colours.
function pickFinish(id){
  S.shelfFinish = shelfFinishInfo(id).id;
  queueSave();
  pushShelfChoice({shelfFinish: S.shelfFinish});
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
  if(paintRoomSky(node, finish, { flat: true, w: 390 }) || finish !== 'sky') return;
  import('./night-sky.js').then(m => m.paintNightSky(node, {width: 360, height: 300}))
    .catch(() => {}); // the stand-in sky from the CSS stays
}

function renderShelfFinishSheet(){
  const body = $('#shelfFinishBody');
  body.innerHTML = '';

  const shown = displayShelfFinish(S.shelfFinish, S.roomsFound);
  const had = roomsHad(S.roomsFound);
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
  SHELF_FINISHES.filter(f => had.has(f.id)).forEach(f => group.appendChild(finishSwatch(f, shown)));
  body.appendChild(group);

  const cur = shelfFinishInfo(shown);
  const currentInfo = el('div', 'shelf-finish-current');
  currentInfo.appendChild(el('span', 'shelf-finish-current-name', cur.label));
  currentInfo.appendChild(el('span', 'shelf-finish-current-note', cur.note));
  // FR1: when this colour was found, and how. None for Sundown/Midnight.
  const line = foundLine((S.roomsFound || {})[cur.id], Date.now(), cur.label);
  if(line) currentInfo.appendChild(el('span', 'shelf-finish-current-found', line));
  // WX1 (docs/53_WEATHER.md): the credit Open-Meteo asks for.
  if(cur.id === 'weather') currentInfo.appendChild(el('span', 'shelf-finish-current-credit', WEATHER_CREDIT));
  body.appendChild(currentInfo);
  // WX2 (docs/53_WEATHER.md): Live sky, a switch on Night sky, offered
  // only once it's found, with the same credit as Weather.
  if(cur.id === 'sky' && (S.roomsFound || {})[LIVE_SKY_ID]){
    const live = toggleRow({
      label: 'Live sky',
      desc: 'Clouds, rain and snow over your sky, from the weather where you are.',
      checked: !!S.liveSky,
      onChange: on => { S.liveSky = on; queueSave(); },
    });
    live.classList.add('shelf-finish-live-sky');
    live.appendChild(el('span', 'shelf-finish-current-credit', WEATHER_CREDIT));
    body.appendChild(live);
  }

  body.appendChild(el('h2', 'p-label shelf-finish-heading', 'Shelf'));
  const woods = el('div', 'shelf-finish-swatches');
  woods.setAttribute('role', 'radiogroup');
  woods.setAttribute('aria-label', 'Shelf wood');
  SHELF_WOODS.forEach(w => woods.appendChild(woodSwatch(w, shelfWoodInfo(S.shelfWood).id)));
  body.appendChild(woods);

  if(socialFeaturesOn()){
    body.appendChild(el('p', 'note shelf-finish-caption',
      'Friends who visit your crate see this colour and shelf.'));
  }
}

export function openShelfFinishSheet(){
  renderShelfFinishSheet();
  const overlay = $('#shelfFinishOverlay');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  openLayer('shelf-finish', closeShelfFinishSheet, {container: overlay});
}

export function closeShelfFinishSheet(){
  $('#shelfFinishOverlay').classList.remove('open');
  $('#shelfFinishOverlay').setAttribute('aria-hidden', 'true');
}
