/* ================= wiring: import =================
   Add songs and Add folder in the ⋯ sheet, the file pickers, drag-and-drop over the
   library route, the single-file duplicate prompt, and the library-wide
   duplicate scan. */
import { $ } from '../util/dom.js';
import { addFiles, onZipLanded, filesFromDataTransferItems, addTestTone } from '../library/import.js';
import { openDuplicateScan } from '../library/duplicate-scan.js';
import { landZip } from '../library/zip-land.js';
import { closeLayer, forceCloseLayer } from '../shell/nav-stack.js';

export function wireImport(){
  onZipLanded(landZip);
  // Add songs / Add folder, at the top of the ⋯ sheet. The file picker's
  // .click() must fire synchronously inside this tap (iOS Safari);
  // forceCloseLayer has no animation, so it does.
  $('#addSongsRow').addEventListener('click', ()=>{ forceCloseLayer('lib-tools-sheet'); $('#file').click(); });
  $('#addFolderRow').addEventListener('click', ()=>{ forceCloseLayer('lib-tools-sheet'); $('#folderFile').click(); });

  $('#pick').addEventListener('click', ()=> $('#file').click());
  $('#pickFolder').addEventListener('click', ()=> $('#folderFile').click());
  $('#tone').addEventListener('click', addTestTone);
  $('#tone2').addEventListener('click', addTestTone);
  // Cleared once its files are in, since a browser says nothing when the
  // same file is picked twice in a row -- and not before, since a phone may
  // drop its copy of a picked file with it.
  ['#file', '#folderFile'].forEach(sel => $(sel).addEventListener('change', e => {
    const input = e.target, picked = input.files;
    addFiles(picked).finally(() => { if(input.files === picked) input.value = ''; });
  }));

  // Drag-and-drop over the library route — the nearest web equivalent to
  // "Open in Miziki"/UIFileSharingEnabled, which have no web API (see
  // PLAYBACK/IMPORT spec §2). Folders dropped via the OS file manager are
  // walked recursively through the DataTransferItem entry API.
  const libRoute = $('#route-library');
  ['dragenter','dragover'].forEach(evt => libRoute.addEventListener(evt, e => {
    e.preventDefault(); libRoute.classList.add('drag-over');
  }));
  ['dragleave','drop'].forEach(evt => libRoute.addEventListener(evt, e => {
    e.preventDefault(); libRoute.classList.remove('drag-over');
  }));
  libRoute.addEventListener('drop', async e => {
    const items = e.dataTransfer && e.dataTransfer.items;
    const files = items ? await filesFromDataTransferItems(items) : Array.from(e.dataTransfer.files || []);
    if(files.length) addFiles(files);
  });

  // LB1 (docs/36A_LIBRARY_AND_LAUNCH.md): the duplicates sheet itself is
  // rebuilt fresh on every open by library/duplicates-ui.js's own
  // openDuplicatesSheet() (summary and "Review one by one" are both
  // rendered there, buttons wired inline) -- nothing static to wire here
  // any more.
  $('#scanDuplicatesBtn').addEventListener('click', openDuplicateScan);
  $('#dupScanClose').addEventListener('click', () => closeLayer('duplicate-scan'));
}
