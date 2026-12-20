// LH1 (docs/62_RECORDS_LISTENING.md, Ken: "records throughout the app
// should have a paper label and a hole in the center. Paper label remains
// the cover art on the player but there should still be the hole in the
// center like a real record."). Checks the markup and styles that draw it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = rel => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');
const css = rel => read(rel).replace(/\/\*[\s\S]*?\*\//g, '');

test('the player and the gatefold record keep their art label, with a hole over it', () => {
  const html = read('miziki.html');
  const platterLabel = /<div class="label" id="label">([\s\S]*?)<\/div>\s*<\/div>/.exec(html)[1];
  assert.match(platterLabel, /<span class="label-hole" aria-hidden="true"><\/span>/);
  assert.match(html, /<div class="label"><img class="art" id="gfDiscArt" alt=""><span class="label-hole" aria-hidden="true"><\/span><\/div>/);
  const platter = css('src/styles/02-stage-platter.css');
  const hole = /\.label-hole\{([^}]*)\}/.exec(platter)[1];
  assert.match(hole, /z-index:3/, 'over the art');
  assert.match(hole, /radial-gradient\(circle,/, 'shaded from the centre, so it looks the same while turning');
  assert.match(platter, /\.platter-stage\[data-size="7"\] \.label-hole\{display:none\}/, 'the 7" keeps its large hole and adapter');
  assert.match(platter, /\.label \.label-spindle\{visibility:hidden\}/, 'the old faint dot stays only as a spacer');
});

test('the mini player and its record change have a hole', () => {
  assert.match(css('src/styles/08-shell.css'), /\.mini-disc::after,\.mini-change-disc::after\{content:''/);
});

test('every other disc carries the paper label, zoetropes and painted pressings included', () => {
  assert.match(read('src/record-art/peek.js'), /disc\.appendChild\(el\('span', 'paper-label-sm'\)\);/, 'crate pull and launch intro');
  for(const f of ['src/profile/records.js', 'src/profile/storefront.js', 'src/social/screens/friend-store.js', 'src/library/artist-shelves.js']){
    const src = read(f);
    assert.ok(!/url\('\)\) .*paper-label-sm|includes\('url\('\)\)\s*\w+\.appendChild\(el\('span','paper-label-sm'\)\)/.test(src), f + ': no zoetrope exception left');
  }
  assert.match(read('src/profile/find-note.js'), /paper-label-sm/);
  assert.match(read('src/social/screens/home.js'), /paper-label-sm/);
  assert.match(read('miziki.html'), /<div class="edit-format-disc" aria-hidden="true"><span class="paper-label-sm"><\/span><\/div>/);
  const store = css('src/styles/18-storefront.css');
  assert.match(store, /\.look-option-disc \.label::after\{content:''/);
  assert.match(store, /\.home-spin-disc \.paper-label-sm,\.look-row-disc \.label\{/);
  assert.ok(!/pressing-disc-hole/.test(read('src/library/artist-shelves.js') + css('src/styles/27-library-sleeves.css')), 'the label\'s own hole replaced the separate one');
});
