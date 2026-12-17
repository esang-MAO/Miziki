import { $ } from '../util/dom.js';

export function setPathNote(msg, warn){
  const el = $('#pathNote');
  if(msg){ el.textContent = msg; el.className = 'note' + (warn ? ' warn' : ''); return; }
  // With no message, the note stays empty: import progress and problems
  // speak up here, the signal path doesn't.
  el.className = 'note';
  el.textContent = '';
}
