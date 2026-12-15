/* ================= sidecar image detection (pure) =================
   Moved out of the now-removed booklet feature (GF10, docs/29_GATEFOLD.md)
   by BD9 (docs/38_BEFORE_THE_DOMAIN.md) -- a plain image-extension check
   and the by-album-folder grouping it needs still have a use ahead of
   them (BD10's back-cover auto-detection), even with the booklet viewer
   itself gone. A move, no behaviour change. */

const PAGE_IMAGE_EXT = ['jpg','jpeg','png','webp','gif'];
const SIDECAR_FOLDER_NAMES = ['booklet','scans','artwork'];

function fileExt(name){
  const i = name.lastIndexOf('.');
  return i === -1 ? '' : name.slice(i + 1).toLowerCase();
}
export function isPageImageName(name){ return PAGE_IMAGE_EXT.includes(fileExt(name)); }

// LY3 (docs/43_LYRICS.md): a `.lrc` lyrics file pairs with the audio file
// of the same name in the same folder ("Side A/Song.lrc" beside "Side
// A/Song.flac"), ignoring case and the audio file's own extension. Both
// sides of the pair go through lrcPairKey(), so a flat pick (no relative
// path) pairs by file name alone.
export function isLrcName(name){ return fileExt(name) === 'lrc'; }
export function lrcPairKey(relativePath, name){
  const path = relativePath || name || '';
  const dot = path.lastIndexOf('.');
  return (dot > path.lastIndexOf('/') ? path.slice(0, dot) : path).toLowerCase();
}

// BD10 (docs/38_BEFORE_THE_DOMAIN.md): the file-name forms a back-cover
// scan is likely to carry -- a leading track/page number (dropped, same
// as any other sidecar scan) then an exact match against a short list of
// plain English/common-scan names. Deliberately narrow: a folder's own
// front-cover scan or a loose booklet page must never be picked up.
const BACK_COVER_NAMES = ['back','back cover','backcover','back_cover','back-cover','rear','rear cover','tray','inlay'];

function stripExt(name){
  const i = name.lastIndexOf('.');
  return i === -1 ? name : name.slice(0, i);
}
export function isBackCoverName(name){
  const stem = stripExt(name).toLowerCase().trim().replace(/^\d+[\s\-_.]+/, '').replace(/[-_]+/g, ' ').trim();
  return BACK_COVER_NAMES.map(n => n.replace(/[-_]/g, ' ')).includes(stem);
}

// Groups a batch's sidecar-image candidates by the folder that holds their
// *album* -- a booklet/scans/artwork subfolder's own parent, or (a
// filename-rule match sitting right beside the audio) its own parent
// folder -- so a caller can match each group to the album whose audio
// files share that same folder. Each group's candidates come back sorted
// by file name.
export function groupSidecarCandidatesByAlbumFolder(candidates){
  const groups = new Map();
  for(const c of candidates){
    const parts = (c.relativePath || '').split('/').filter(Boolean);
    parts.pop();   // drop the filename itself
    const parentFolder = parts[parts.length - 1] || '';
    const albumFolderParts = SIDECAR_FOLDER_NAMES.includes(parentFolder.toLowerCase()) ? parts.slice(0, -1) : parts;
    const key = albumFolderParts.join('/');
    if(!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  groups.forEach(list => list.sort((a,b) => a.name.localeCompare(b.name)));
  return groups;
}

// HD3 (docs/42_SHARP.md): the file-name forms a folder's own front-cover
// image is likely to carry -- the names rippers, stores and media players
// write beside the audio -- normalized the same way as isBackCoverName()
// above. "AlbumArtSmall" is left out on purpose: it's a thumbnail.
const FRONT_COVER_NAMES = ['cover','front','front cover','frontcover','folder','albumart','album art','albumartlarge'];

export function isFrontCoverName(name){
  const stem = stripExt(name).toLowerCase().trim().replace(/^\d+[\s\-_.]+/, '').replace(/[-_]+/g, ' ').trim();
  return FRONT_COVER_NAMES.includes(stem);
}

// HD3: whether a folder's cover image should stand in for the art inside a
// file. `embedded`/`folder` are {w, h} pixel sizes, or null where there's
// no image (or it couldn't be read). The folder image wins only when it's
// actually sharper -- its shorter side is larger -- or the file has none.
export function shouldUseFolderCover(embedded, folder){
  if(!folder || !(folder.w > 0) || !(folder.h > 0)) return false;
  if(!embedded || !(embedded.w > 0) || !(embedded.h > 0)) return true;
  return Math.min(folder.w, folder.h) > Math.min(embedded.w, embedded.h);
}
