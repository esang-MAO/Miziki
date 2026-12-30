/* SV4 (docs/78_SEASON_VIDEOS.md): the share sheet's Song row, on the
   season's and the year's videos. Closed it says what is picked; open it
   lists the songs that can go in, names only. `choices` are {label, by,
   songs}: `songs` is one track, or one for each season. */
import { el } from '../util/dom.js';

const MUTED_NOTE = 'Some apps mute a video with a released song in it.';

function row(label, by, on, pick){
  const b = el('button', 'p-nav-row share-song');
  b.type = 'button';
  b.setAttribute('aria-pressed', String(on));
  const names = el('span', 'share-song-names');
  names.appendChild(el('span', 'p-nav-label', label));
  if(by) names.appendChild(el('span', 'p-nav-value', by));
  b.appendChild(names);
  const tick = el('span', 'share-song-tick', on ? '✓' : '');
  tick.setAttribute('aria-hidden', 'true');
  b.appendChild(tick);
  b.addEventListener('click', pick);
  return b;
}

export function renderSongPicker(host, { choices, picked, open, onOpen, onPick }){
  host.textContent = '';
  const head = el('button', 'p-nav-row share-song');
  head.type = 'button';
  head.setAttribute('aria-expanded', String(open));
  head.appendChild(el('span', 'p-nav-label', 'Song'));
  const right = el('span', 'p-nav-right');
  right.appendChild(el('span', 'p-nav-value', picked ? picked.label : 'None'));
  right.appendChild(el('span', 'p-nav-chevron', '›'));
  head.appendChild(right);
  head.addEventListener('click', onOpen);
  host.appendChild(head);
  if(open){
    const list = el('div', 'share-song-list');
    list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Song');
    list.appendChild(row('None', '', !picked, () => onPick(null)));
    choices.forEach(c => list.appendChild(row(c.label, c.by, c === picked, () => onPick(c))));
    host.appendChild(list);
  }
  if(picked) host.appendChild(el('p', 'share-video-note', MUTED_NOTE));
}
