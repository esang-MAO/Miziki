// Library tools, the tab row and the song lists: markup, styles and order
// of work, checked in the source since they span files with a wide import
// web.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = rel => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');

test('Library tools has one header, and adds songs from its first rows', () => {
  const html = src('miziki.html');
  assert.match(html, /<div id="libToolsSheetHead"><\/div>\s*<button class="p-nav-row" id="addSongsRow">/);
  assert.doesNotMatch(html, /libToolsToggle|hdrAddBtn|id="addMenu"/);
});

test('adding songs opens the picker inside the tap, after the sheet closes at once', () => {
  const wiring = src('src/wiring/import.js');
  assert.match(wiring, /#addSongsRow'\)\.addEventListener\('click', \(\)=>\{ forceCloseLayer\('lib-tools-sheet'\); \$\('#file'\)\.click\(\); \}/);
});

test('the list is measured after the crate\'s own row is hidden', () => {
  const view = src('src/library/view.js');
  const render = view.slice(view.indexOf('refreshLibraryTools();'));
  assert.ok(render.indexOf("$('#crateSortRow').style.display = 'none'") < render.indexOf('updateLibBodyInset()'));
});

test('playlist rows share the song list\'s two-line name', () => {
  assert.match(src('src/styles/16-edit-sheet.css'), /\.pl-tracklist \.t-name em\{display:block;font-style:normal/);
});

test('a single\'s and a sealed record\'s back buttons name where they came from', () => {
  for(const f of ['picture-sleeve', 'sealed-front'])
    assert.match(src('src/gatefold/' + f + '.js'), /textContent = backButtonText\(/);
});
