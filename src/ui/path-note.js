import { $ } from '../util/dom.js';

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
function showNotice(msg, warn, progress){
  const toast = $('#pathToast');
  if(!toast) return;
  clearTimeout(hideTimer);
  inProgress = progress;
  // "Importing 3 of 2000" changes too often to be read aloud each time
  toast.setAttribute('aria-live', progress ? 'off' : 'polite');
  $('#pathToastText').textContent = msg;
  toast.style.display = 'flex';
  if(!progress) hideTimer = setTimeout(hideNotice, noticeMs(msg, warn));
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
