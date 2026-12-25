// LN1 (docs/55_LIBRARY_NAV.md): the library's trail of pages, so Back goes
// where you came from. Opening an artist, a playlist, a person or a crate
// artist's loose songs from anywhere goes through libGo(): it remembers the
// view you were on, opens the new one as a page in shell/nav-stack.js (one
// history entry, so the phone's or browser's Back walks the same steps),
// and the page's back button says where it goes ("‹ Crate", "‹ Ab-Soul",
// "‹ Now playing"). Tapping a library tab starts over with libClear().
//
// Imports only state and the nav stack, never library/view.js, so nothing
// that opens a page has to worry about an import cycle: view.js hands its
// renderTracks() over with setTrailRender() instead.
import { S } from '../state.js';
import { pushPage, popPage, clearPages } from '../shell/nav-stack.js';

const KEYS = ['mode', 'group', 'artistAlbum', 'playlist', 'person', 'threadKind', 'personReturn', 'crateLooseIdx', 'crateLooseArtist', 'picking'];
const trail = [];
let render = () => {};

export function setTrailRender(fn){ render = fn; }

function copy(x){
  if(Array.isArray(x)) return x.slice();
  if(x && typeof x === 'object') return Object.assign({}, x);
  return x;
}

export function snapshotView(v){
  const snap = {};
  KEYS.forEach(k => { snap[k] = copy(v[k]); });
  return snap;
}

export function sameView(a, b){
  return ['mode', 'group', 'artistAlbum', 'playlist', 'person', 'threadKind', 'crateLooseArtist']
    .every(k => (a[k] ?? null) === (b[k] ?? null));
}

// What the back button says for going back to `snap`.
export function trailLabel(snap, playlists){
  if(snap.reopen) return snap.reopenLabel || 'Now playing';
  if(snap.mode === 'person' && snap.person) return snap.person;
  if(snap.mode === 'crateLoose' && snap.crateLooseArtist) return snap.crateLooseArtist;
  if(snap.mode === 'untaggedSongs') return 'Songs without an artist';
  if(snap.playlist !== null && snap.playlist !== undefined){
    const pl = (playlists || [])[snap.playlist];
    return pl ? pl.name : 'Playlists';
  }
  if((snap.mode === 'artists' || snap.mode === 'albums') && snap.group) return snap.group;
  return { crate: 'Crate', songs: 'Songs', artists: 'Artists', albums: 'Albums', playlists: 'Playlists' }[snap.mode] || 'Library';
}

function restore(snap){
  if(!snap) return;
  KEYS.forEach(k => { S.view[k] = copy(snap[k]); });
  render();
  if(snap.reopen) snap.reopen();
}

// Opens a library page: `change(S.view)` sets the new view. `opts.reopen`
// is called when Back returns here, for a page opened from somewhere that
// isn't a library view: the player, or an open record, which gives its
// name as `opts.label` (GC9, docs/72_GATEFOLD_CREDITS.md).
export function libGo(change, opts = {}){
  const snap = snapshotView(S.view);
  snap.reopen = opts.reopen || null;
  snap.reopenLabel = opts.label || null;
  change(S.view);
  if(!snap.reopen && sameView(snap, S.view)){ render(); return; }
  trail.push(snap);
  pushPage(() => restore(trail.pop()));
  render();
}

// The page's own back button. False when there's no trail (the page was
// open before this session's first step), so the caller falls back to
// its fixed parent.
export function libBack(){
  if(!trail.length) return false;
  return popPage();
}

export function libClear(){
  if(!trail.length) return;
  trail.length = 0;
  clearPages();
}

export function libBackLabel(){
  return trail.length ? trailLabel(trail[trail.length - 1], S.playlists) : null;
}

// test-only accessor — never used by app code
export function _trailLength(){ return trail.length; }
