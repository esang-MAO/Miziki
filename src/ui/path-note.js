import { $, el } from '../util/dom.js';

// How long a message stays up: long enough to read it, and longer for a
// problem, which can carry a list of file names.
export function noticeMs(msg, warn){
  if(!warn) return 4000;
  return Math.min(20000, Math.max(8000, msg.length * 80));
}

let hideTimer = null, inProgress = false;
function hideNotice(){
  clearTimeout(hideTimer);
  inProgress = false;
  const toast = $('#pathToast');
  if(toast) toast.style.display = 'none';
}
function showNotice(msg, warn, progress, ms){
  const toast = $('#pathToast');
  if(!toast) return;
  clearTimeout(hideTimer);
  inProgress = progress;
  // "Importing 3 of 2000" changes too often to be read aloud each time
  toast.setAttribute('aria-live', progress ? 'off' : 'polite');
  toast.classList.remove('is-record');
  $('#pathToastText').textContent = msg;
  toast.style.display = 'flex';
  if(!progress) hideTimer = setTimeout(hideNotice, ms || noticeMs(msg, warn));
}

// The one way Miziki says what it's doing: import progress, a file that
// can't be read, the sleep timer. The words go in Library tools' own note
// and over whatever screen is open, since Library tools is usually closed.
//
// `how`: 'progress' stays up until the next message or 'done'; 'quiet'
// goes only in the note (a routine step, such as decoding a song).
// An empty message clears the note. It leaves what's on screen alone, as
// every library redraw sends one, unless `how` is 'done'.
export function setPathNote(msg, warn, how){
  const note = $('#pathNote');
  note.className = 'note' + (msg && warn ? ' warn' : '');
  note.textContent = msg || '';
  if(msg && how !== 'quiet') showNotice(msg, !!warn, how === 'progress');
  else if(!msg && how === 'done' && inProgress) hideNotice();
}

// A record on its way in from a zip, or just in: its sleeve, its name, one
// line under it, and how far along (`part`, 0 to 1, while it's still
// coming). `show` adds a Show button that runs it.
const SHOW_MS = 9000;
export function setRecordNote({ art, title, sub, part, show }){
  const busy = typeof part === 'number', msg = title + '. ' + sub;
  $('#pathNote').className = 'note';
  $('#pathNote').textContent = msg;
  showNotice(msg, false, busy, show ? SHOW_MS : 0);
  const toast = $('#pathToast');
  if(!toast) return;
  toast.classList.add('is-record');
  const cover = el('span', 'rn-art');
  if(art){ const img = el('img'); img.src = art; img.alt = ''; cover.appendChild(img); }
  const text = el('span', 'rn-text');
  text.appendChild(el('b', null, title));
  text.appendChild(el('span', null, sub));
  const parts = [cover, text];
  if(show){
    const btn = el('button', 'p-btn rn-show', 'Show');
    btn.type = 'button';
    btn.addEventListener('click', () => { hideNotice(); show(); });
    parts.push(btn);
  }
  if(busy){
    const bar = el('i', 'rn-bar');
    bar.style.transform = 'scaleX(' + part + ')';
    parts.push(bar);
  }
  $('#pathToastText').replaceChildren(...parts);
}
