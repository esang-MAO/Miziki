/* ================= a zip's record lands =================
   docs/75_ZIP_IMPORT.md: the last thing an import from a zip does. With the
   crate on screen, it flips to the new record. Anywhere else the message
   says the record is in, and Show goes to it. */
import { S } from '../state.js';
import { setPathNote, setRecordNote } from '../ui/path-note.js';
import { crateFlipModel, flipCrateTo } from '../crate/view.js';
import { crateAlbumJumpTarget } from '../crate/model.js';
import { isLibraryRouteVisible, showRoute } from '../shell/routes.js';
import { afterLayersClosed, hasOpenLayer } from '../shell/nav-stack.js';
import { libClear } from './trail.js';
import { renderTracks } from './view.js';

function flipTo(albumId){
  const model = crateFlipModel();
  const at = model ? crateAlbumJumpTarget(model, albumId) : null;
  return at !== null && flipCrateTo(at);
}
const crateInView = () => isLibraryRouteVisible() && S.view.mode === 'crate' && !hasOpenLayer();

// The player and an open record are put away first; a sheet with something
// being typed in it never is (canShow()).
function show(albumId){
  afterLayersClosed(['player', 'gatefold', 'sealed-front', 'picture-sleeve'], () => {
    libClear();
    Object.assign(S.view, { mode: 'crate', group: null, artistAlbum: null, playlist: null, person: null, crateLooseIdx: null, picking: false });
    showRoute('library');
    renderTracks();
    flipTo(albumId);
  });
}
const canShow = () => S.libraryLayout === 'crate' && !document.querySelector('.edit-overlay.open');

export function landZip({ good, problems }){
  if(!good.length && !problems.length){ setPathNote('', false, 'done'); return; }
  const z = good[0];
  const flipped = !!z && crateInView() && flipTo(z.albumId);
  if(problems.length){
    const lead = !z ? '' : (good.length === 1 ? '“' + z.album + '” is' : good.length + ' records are') + ' in your crate. ';
    setPathNote(lead + problems.join(' '), true);
    return;
  }
  const button = !flipped && canShow() ? () => show(z.albumId) : null;
  // a booklet or a video stays behind in its zip, so then it doesn't say the zip can go
  const extras = good.some(g => g.extras);
  if(good.length > 1){
    setRecordNote({ art: z.art, title: good.length + ' records are in your crate', show: button,
      sub: extras ? 'One of the zips has other files too.' : 'You can delete the zips.' });
    return;
  }
  const swapped = z.replaced && !z.added;
  setRecordNote({ art: z.art, title: z.album, show: button, sub: button ? (swapped ? 'Now ' + z.spec : 'Added to your crate')
    : (swapped ? 'Now ' + z.spec + '. ' : 'Added. ') + (extras ? 'The zip has other files too.' : 'You can delete the zip.') });
}
