// GX2 (docs/47_GATEFOLD_EXITS.md): the back button names where the record
// came from (decision 9), and the record can be pulled down to close only
// from the top of its list, downward, outside track order and select mode
// (decisions 3, 11, 12, 16). src/gatefold/exits.js is pure, so the rules
// are tested here directly; the callers that name each origin are checked
// against their real source, the same regex-over-the-real-file approach
// dialog-names.test.js uses, since each lives in a module with a wide
// real-import web.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  makeOrigin, backLabel, backButtonText, backButtonName, DEFAULT_BACK_LABEL,
  scrolledToTop, canPullClose, startsPull, closeDragCommits,
  GF_CLOSE_DRAG_DISTANCE, GF_CLOSE_DRAG_VELOCITY,
} = await import('../../src/gatefold/exits.js');

const src = rel => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');

test('back label: names the origin, and reads Crate with none', () => {
  assert.equal(backButtonText(makeOrigin('albums', 'Albums')), '‹ Albums');
  assert.equal(backButtonName(makeOrigin('albums', 'Albums')), 'Back to Albums');
  assert.equal(backButtonText(makeOrigin('artist', 'Ama Sefa')), '‹ Ama Sefa');
  assert.equal(backButtonText(makeOrigin('search', 'Search')), '‹ Search');
  assert.equal(DEFAULT_BACK_LABEL, 'Crate');
  assert.equal(backButtonText(null), '‹ Crate');
  assert.equal(backButtonName(undefined), 'Back to Crate');
  assert.equal(backLabel({ label: '   ' }), 'Crate', 'a blank artist name falls back');
  assert.equal(backLabel(makeOrigin('artist', '')), 'Crate');
});

test('makeOrigin keeps a list function, and drops anything else', () => {
  const list = () => [1, 2];
  assert.equal(makeOrigin('crate', 'Crate', list).list, list);
  assert.equal(makeOrigin('crate', 'Crate', [1, 2]).list, null);
  assert.equal(makeOrigin('crate', 'Crate').from, 'crate');
});

function node(scrollTop, parentNode = null){ return { scrollTop, parentNode }; }

test('scrolledToTop: every scroller from the finger up to the root must be at its top', () => {
  const root = node(0);
  const list = node(0, root);
  const row = node(0, list);
  assert.equal(scrolledToTop(row, root), true);
  list.scrollTop = 30;
  assert.equal(scrolledToTop(row, root), false, 'the tracklist is scrolled down');
  list.scrollTop = 0; root.scrollTop = 4;
  assert.equal(scrolledToTop(row, root), false, 'the root counts too');
  const outside = node(500, null);
  const root2 = node(0, outside);
  assert.equal(scrolledToTop(node(0, root2), root2), true, 'nothing above the root counts');
});

test('canPullClose: an open record, outside track order and select mode', () => {
  assert.equal(canPullClose(null), false);
  assert.equal(canPullClose({ reordering: false, selecting: false }), true);
  assert.equal(canPullClose({ reordering: true, selecting: false }), false);
  assert.equal(canPullClose({ reordering: false, selecting: true }), false);
});

test('startsPull: only a downward first move from the top', () => {
  assert.equal(startsPull(true, 0, 10), true);
  assert.equal(startsPull(true, 6, 10), true, 'down more than sideways');
  assert.equal(startsPull(false, 0, 10), false, 'the list was scrolled down');
  assert.equal(startsPull(true, 0, -10), false, 'upward scrolls the list');
  assert.equal(startsPull(true, 12, 9), false, 'mostly sideways is a panel swipe');
  assert.equal(startsPull(true, 0, 0), false);
});

test('closeDragCommits: past 120px or a flick commits; short and slow springs back', () => {
  assert.equal(GF_CLOSE_DRAG_DISTANCE, 120);
  assert.equal(GF_CLOSE_DRAG_VELOCITY, 0.6);
  assert.equal(closeDragCommits(121, 0.1), true);
  assert.equal(closeDragCommits(60, 0.2), false);
  assert.equal(closeDragCommits(30, 0.9), true, 'a short flick');
  assert.equal(closeDragCommits(0, 2), false, 'no downward travel never closes');
});

test('callers name their origin: crate by default, Albums, the artist (shelf and Most spun), Search', () => {
  const crate = src('src/crate/view.js');
  assert.match(crate, /makeOrigin\('crate', 'Crate'/);
  assert.match(crate, /opts = \{ \.\.\.opts, origin: \(opts && opts\.origin\) \|\| crateOrigin\(\) \}/);
  const lib = src('src/library/view.js');
  assert.match(lib, /openAlbumFromLibrary\(album, idx, libraryOrigin\('albums', 'Albums', groups\)\)/);
  assert.match(lib, /openAlbumFromLibrary\(album, aidx, libraryOrigin\('artist', v\.group, entries\)\)/);
  assert.match(lib, /openAlbumFromLibrary\(album, aidx, libraryOrigin\('artist', v\.group, spun\)\)/);
  assert.match(src('src/library/artist-shelves.js'), /onOpen\(x\.album, x\.aidx, top\.map\(/);
  assert.match(src('src/library/search.js'), /libraryOrigin\('search', 'Search'/);
});

test('a sealed record keeps its origin through the peel', () => {
  const crate = src('src/crate/view.js');
  assert.match(crate, /openSealedFront\(item, \{ origin: opts\.origin \}\)/);
  const sealed = src('src/gatefold/sealed-front.js');
  assert.match(sealed, /origin: \(opts && opts\.origin\) \|\| null/);
  assert.match(sealed, /openGatefold\(item, \{ origin \}\)/);
});

test('the gatefold writes the back label as text, never markup', () => {
  const view = src('src/gatefold/view.js');
  const fn = view.slice(view.indexOf('function gatefoldSetBackLabel'), view.indexOf('function gatefoldSetBackLabel') + 600);
  assert.match(fn, /b\.textContent = backButtonText\(origin\)/);
  assert.match(fn, /setAttribute\('aria-label', backButtonName\(origin\)\)/);
  assert.doesNotMatch(fn, /innerHTML/);
  assert.match(view, /const origin = \(opts && opts\.origin\) \|\| null;/);
  assert.match(view, /originList: snapshotOriginList\(origin\)\};\s*gatefoldSetBackLabel\(GF\.origin\);/);
});
