/* ================= crate: Flip to =================
   CL4 (docs/68_CRATE_IDEAS.md): the magnifier at the right end of the
   crate's sort row opens a search box over the crate. Type a few letters
   and up to eight artists and albums appear (crateFlipMatches()); tap one
   and the crate flips to it, the way "Pull one for me" moves it. An
   artist goes to their first record, an album to that record. */
import { $, el } from '../util/dom.js';
import { openLayer, closeLayer } from '../shell/nav-stack.js';
import { crateFlipMatches } from './model.js';
import { crateFlipModel, flipCrateTo } from './view.js';

const LAYER = 'crate-flip-to';
let sheet = null, scrim = null;

function close(){
  if(sheet){ sheet.remove(); sheet = null; }
  if(scrim){ scrim.remove(); scrim = null; }
  const btn = $('#crateFindBtn');
  if(btn) btn.setAttribute('aria-expanded', 'false');
}

function resultRow(m, onPick){
  const row = el('button', 'crate-flip-row');
  row.type = 'button';
  row.appendChild(el('span', 'crate-flip-name', m.type === 'artist' ? m.artist : m.album));
  row.appendChild(el('span', 'crate-flip-sub', m.type === 'artist'
    ? 'Artist · ' + m.count + (m.count === 1 ? ' record' : ' records')
    : 'Album · ' + m.artist));
  row.addEventListener('click', () => onPick(m));
  return row;
}

function pick(m){
  closeLayer(LAYER);
  flipCrateTo(m.itemIdx);
}

export function openCrateFlipTo(){
  const model = crateFlipModel();
  if(!model || sheet) return;
  scrim = el('div', 'overflow-scrim open crate-flip-scrim');
  scrim.addEventListener('click', () => closeLayer(LAYER));
  sheet = el('div', 'crate-flip');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'Flip to');
  const bar = el('div', 'crate-flip-bar');
  const input = el('input', 'crate-flip-input');
  input.type = 'search';
  input.placeholder = 'Flip to an artist or album';
  input.setAttribute('aria-label', 'Flip to an artist or album');
  input.autocomplete = 'off';
  input.setAttribute('autocapitalize', 'off');
  input.spellcheck = false;
  const cancel = el('button', 'crate-flip-cancel', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', () => closeLayer(LAYER));
  bar.appendChild(input); bar.appendChild(cancel);
  const results = el('div', 'crate-flip-results');
  results.setAttribute('role', 'list');
  let matches = [];
  input.addEventListener('input', () => {
    matches = crateFlipMatches(model, input.value);
    if(matches.length) results.replaceChildren(...matches.map(m => resultRow(m, pick)));
    else if(input.value.trim()) results.replaceChildren(el('p', 'crate-flip-none', 'No artist or album starts with that.'));
    else results.replaceChildren();
  });
  input.addEventListener('keydown', e => {
    if(e.key === 'Enter' && matches.length){ e.preventDefault(); pick(matches[0]); }
  });
  sheet.appendChild(bar); sheet.appendChild(results);
  document.body.appendChild(scrim);
  document.body.appendChild(sheet);
  const btn = $('#crateFindBtn');
  if(btn) btn.setAttribute('aria-expanded', 'true');
  openLayer(LAYER, close, { container: [sheet, scrim] });
  input.focus({ preventScroll: true });
}

export function wireCrateFlipTo(){
  const btn = $('#crateFindBtn');
  if(btn) btn.addEventListener('click', openCrateFlipTo);
}
