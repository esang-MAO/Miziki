/* ================= folder cover art at import (HD3) =================
   HD3 (docs/42_SHARP.md): a folder import's own cover image (cover.jpg,
   folder.jpg, front.jpg -- sidecar.js's isFrontCoverName()) stands in for
   the art inside each of that folder's files when it's sharper, or when
   the files carry none. Same by-album-folder grouping BD10's back covers
   use (a booklet/scans/artwork subfolder counts as its parent). The
   folder image is cut square at FOLDER_COVER_PX once per folder before
   any track stores it, so a large scan isn't copied whole into every
   track's record. A cover the user picks still wins over this: the edit
   overlay (loadOverlayFor()) applies after the track is built. */
import { groupSidecarCandidatesByAlbumFolder, shouldUseFolderCover } from './sidecar.js';
import { cropSquareImage } from '../util/image-scale.js';

// the same size a picked cover is saved at -- covers the gatefold's 350pt
// panel on a 3x iPhone
export const FOLDER_COVER_PX = 1200;

async function imageSize(blob){
  try{
    const bmp = await createImageBitmap(blob);
    const size = { w: bmp.width, h: bmp.height };
    if(bmp.close) bmp.close();
    return size;
  }catch(_e){ return null; }   // not a readable image -- treated as no image
}

// `candidates`: the batch's front-cover image Files. Returns artFor(dir,
// embeddedBlob), resolving to the blob the track should keep: its own
// embedded art, or the folder's cut cover.
export function folderCoverPicker(candidates){
  const byFolder = new Map();
  const groups = groupSidecarCandidatesByAlbumFolder(candidates.map(f => ({
    name: f.name, relativePath: f.webkitRelativePath, file: f,
  })));
  for(const [folder, group] of groups){
    byFolder.set(folder, group.reduce((a, b) => (b.file.size > a.file.size ? b : a)).file);
  }
  const prepared = new Map();   // folder -> Promise<{size, blob} | null>
  const embeddedSizes = new Map();   // folder|bytes -> Promise<{w,h} | null>; an album's tracks usually share one image

  function folderCover(dir){
    if(!prepared.has(dir)){
      const file = byFolder.get(dir);
      prepared.set(dir, (async () => {
        const size = await imageSize(file);
        if(!size) return null;
        try{ return { size, blob: await cropSquareImage(file, FOLDER_COVER_PX) }; }
        catch(_e){ return null; }   // couldn't encode -- the files keep their own art
      })());
    }
    return prepared.get(dir);
  }

  return async function artFor(dir, embeddedBlob){
    if(!byFolder.has(dir)) return embeddedBlob;
    const cover = await folderCover(dir);
    if(!cover) return embeddedBlob;
    let embedded = null;
    if(embeddedBlob){
      const key = dir + '|' + embeddedBlob.size;
      if(!embeddedSizes.has(key)) embeddedSizes.set(key, imageSize(embeddedBlob));
      embedded = await embeddedSizes.get(key);
    }
    return shouldUseFolderCover(embedded, cover.size) ? cover.blob : embeddedBlob;
  };
}
