// LN1 (docs/55_LIBRARY_NAV.md): the full player's "Artist — Album" line
// (#trackBy), with the artist's name as a link to their page. Written by
// transport.js's load() and library/edit.js after a retag. Synchronous,
// with no await, so it changes nothing about load()'s iOS gesture path
// (CLAUDE.md rule 9). What the link opens is handed in by
// wiring/transport.js (onTrackByArtist), so this module imports nothing
// from the library; until then the line is plain text, as before.
import { $ } from '../util/dom.js';

let onArtist = null;
export function onTrackByArtist(fn){ onArtist = fn; }

export function setTrackBy(t){
  const by = $('#trackBy');
  if(!by) return;
  const artist = (t && t.tags && t.tags.artist) || '';
  const rest = t && t.tags ? ' — ' + t.tags.album : '';
  if(!artist || artist === 'Unknown Artist' || !onArtist){
    by.textContent = t && t.tags ? artist + rest : '';
    return;
  }
  by.textContent = '';
  const link = document.createElement('button');
  link.className = 'gf-credit-link by-artist';
  link.type = 'button';
  link.textContent = artist;
  link.addEventListener('click', e => { e.stopPropagation(); onArtist(artist); });
  by.appendChild(link);
  by.appendChild(document.createTextNode(rest));
}
