/* ================= the new-edition sheet (MZF-1 rule 7, docs/70_MIZIKI_FORMAT.md) =================
   Asked once on import, for an album that's a new edition of one you have
   (library/editions.js's findNewEditions()): add it to that record, or
   keep it separate. Closing the sheet keeps it separate, as before this
   existed. One sheet per edition, in turn; `onDone` runs once all of them
   are answered. */
import { $, el } from '../util/dom.js';
import { openLayer, closeLayer } from '../shell/nav-stack.js';
import { sheetHeader } from '../ui/parts.js';

let queue = [], onChoice = null, onDone = null, current = null, picked = null;

const songs = n => n + (n === 1 ? ' song' : ' songs');
const newTracks = n => n + (n === 1 ? ' new track' : ' new tracks');

// The sheet's words, pure so they're tested without a DOM.
export function editionSheetText(plan){
  const lines = [];
  const have = plan.copies.length + plan.remasters.length;
  lines.push(newTracks(plan.added.length) + (have ? ', and the ' + songs(have) + ' you already have.' : '.'));
  if(plan.remasters.length){
    lines.push(plan.remasters.length === have
      ? 'Its ' + songs(have) + ' are remasters and will replace yours. Your plays, wear and pressing stay.'
      : songs(plan.remasters.length) + ' are remasters and will replace yours. Your other copies stay, and so do your plays, wear and pressing.');
  } else if(have){
    lines.push('Your copies stay, along with your plays, wear and pressing.');
  }
  return { title: 'A new edition of ' + plan.baseTitle, sub: plan.title + ' · ' + plan.artist, lines };
}

function render(plan){
  const text = editionSheetText(plan);
  const head = $('#editionHead'); head.innerHTML = '';
  const built = sheetHeader(text.title);
  built.closeBtn.addEventListener('click', () => closeLayer('edition-prompt'));
  head.appendChild(built);
  $('#editionOverlay').setAttribute('aria-label', text.title);
  const body = $('#editionBody'); body.innerHTML = '';
  body.appendChild(el('p', 'edition-sub', text.sub));
  text.lines.forEach(line => body.appendChild(el('p', 'note', line)));
  const stack = el('div', 'stack dup-actions');
  const add = el('button', 'p-btn p-btn--primary', 'Add to my record');
  add.type = 'button';
  add.addEventListener('click', () => { picked = 'add'; closeLayer('edition-prompt'); });
  const separate = el('button', 'p-btn', 'Keep separate');
  separate.type = 'button';
  separate.addEventListener('click', () => { picked = 'separate'; closeLayer('edition-prompt'); });
  stack.appendChild(add); stack.appendChild(separate);
  body.appendChild(stack);
}

function closeViaNav(){
  const overlay = $('#editionOverlay');
  overlay.classList.remove('open');
  overlay.setAttribute('aria-hidden', 'true');
  const plan = current, choice = picked || 'separate';
  current = null; picked = null;
  Promise.resolve(onChoice && onChoice(plan, choice)).catch(() => {}).then(next);
}

function next(){
  if(!queue.length){
    const done = onDone;
    onChoice = null; onDone = null;
    if(done) done();
    return;
  }
  current = queue.shift(); picked = null;
  render(current);
  const overlay = $('#editionOverlay');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  openLayer('edition-prompt', closeViaNav, { container: overlay });
}

// plans: findNewEditions()'s list. choose(plan, 'add'|'separate') may be
// async; the next sheet waits for it.
export function askNewEditions(plans, choose, done){
  queue = plans.slice(); onChoice = choose; onDone = done;
  next();
}
