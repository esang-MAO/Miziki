// HD3 (docs/42_SHARP.md): a folder's own front-cover image (cover.jpg,
// folder.jpg, front.jpg...) is used at import when it's sharper than the
// art inside the files, or when they carry none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sidecar = await import('../../src/library/sidecar.js');

test('isFrontCoverName: the usual front-cover names match', () => {
  assert.equal(typeof sidecar.isFrontCoverName, 'function');
  for(const n of ['cover.jpg', 'Cover.JPG', 'folder.jpg', 'front.png', 'Front Cover.jpg',
                  'front_cover.jpeg', '00 - cover.jpg', 'AlbumArt.jpg', 'albumartlarge.jpg']){
    assert.equal(sidecar.isFrontCoverName(n), true, n);
  }
});

test('isFrontCoverName: back covers, booklet pages and thumbnails do not match', () => {
  for(const n of ['back.jpg', 'rear cover.jpg', 'booklet-01.jpg', 'AlbumArtSmall.jpg', 'disc.jpg', 'song.flac']){
    assert.equal(sidecar.isFrontCoverName(n), false, n);
  }
});

test('isFrontCoverName and isBackCoverName never both claim one name', () => {
  for(const n of ['cover.jpg', 'front.jpg', 'back.jpg', 'back cover.jpg', 'folder.jpg']){
    assert.equal(sidecar.isFrontCoverName(n) && sidecar.isBackCoverName(n), false, n);
  }
});

test('shouldUseFolderCover: a sharper folder image replaces the embedded art', () => {
  assert.equal(sidecar.shouldUseFolderCover({ w: 500, h: 500 }, { w: 1400, h: 1400 }), true);
});

test('shouldUseFolderCover: embedded art at least as sharp is kept', () => {
  assert.equal(sidecar.shouldUseFolderCover({ w: 1200, h: 1200 }, { w: 1200, h: 1200 }), false);
  assert.equal(sidecar.shouldUseFolderCover({ w: 1500, h: 1500 }, { w: 600, h: 600 }), false);
  // the shorter side is what counts: a wide banner isn't "sharper"
  assert.equal(sidecar.shouldUseFolderCover({ w: 800, h: 800 }, { w: 3000, h: 600 }), false);
});

test('shouldUseFolderCover: no embedded art -> folder image; no readable folder image -> keep', () => {
  assert.equal(sidecar.shouldUseFolderCover(null, { w: 300, h: 300 }), true);
  assert.equal(sidecar.shouldUseFolderCover({ w: 300, h: 300 }, null), false);
  assert.equal(sidecar.shouldUseFolderCover(null, { w: 0, h: 0 }), false);
});

test('import.js pulls front-cover images out and runs each track\'s art through folder-cover.js', () => {
  const src = readFileSync(new URL('../../src/library/import.js', import.meta.url), 'utf8');
  assert.match(src, /isFrontCoverName\(f\.name\)/);
  assert.match(src, /folderCoverPicker\(/);
  assert.match(src, /await artFor\(dir, findArtworkBlob\(raw\)\)/);
  const fc = readFileSync(new URL('../../src/library/folder-cover.js', import.meta.url), 'utf8');
  assert.match(fc, /FOLDER_COVER_PX = 1200/);
  assert.match(fc, /cropSquareImage\(file, FOLDER_COVER_PX\)/);
});
