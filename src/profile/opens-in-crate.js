// RL3 (docs/62_RECORDS_LISTENING.md): one way for a record shown on a
// Profile screen to open in the library. `opensInCrate(node, opts)` makes
// `node` a button (tap, Enter or Space) that calls `opts.open(albumId)` --
// storefront.js's openAlbumInCrate(), passed in by the caller so this file
// stays a leaf with no route or library imports. A record whose files are
// no longer in the library is left as it is, a picture.
import { S } from '../state.js';
import { albumKey } from '../record-art/tiers.js';

export function albumInLibrary(albumId){
  if(!albumId) return false;
  for(const t of S.tracks || []) if(t && t.tags && albumKey(t) === albumId) return true;
  return false;
}

// opts: {albumId, name, artist, open}. Returns `node`.
export function opensInCrate(node, opts){
  const {albumId, name, artist, open} = opts || {};
  if(!node || typeof open !== 'function' || !albumInLibrary(albumId)) return node;
  node.classList ? node.classList.add('opens-crate') : (node.className = (node.className ? node.className + ' ' : '') + 'opens-crate');
  node.setAttribute('role', 'button');
  node.setAttribute('tabindex', '0');
  node.setAttribute('aria-label', 'Open ' + (name || 'this record') + (artist ? ', ' + artist : '') + ' in the library');
  node.addEventListener('click', () => open(albumId));
  node.addEventListener('keydown', e => {
    if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); open(albumId); }
  });
  return node;
}
