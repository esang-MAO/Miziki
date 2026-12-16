// PK3 (docs/45_PICK_A_RECORD.md decisions 3, 15, 16): the "Pulled for you"
// tag. pick.js holds the runtime state and model.js's stickerFor() puts the
// tag first; the crate's own redraw and the clearers in view.js,
// sort-menu.js and routes.js are checked against their source, the same
// way crate-pick-menu.test.js checks PK2's wiring in view.js.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

globalThis.window = { devicePixelRatio: 1 };
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, {
  namedExports: { queueSave(){} },
});

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = p => readFileSync(path.join(ROOT, p), 'utf8');

const { S } = await import('../../src/state.js');
const {
  PULLED_TAG_TEXT, isPulledAlbum, setPulledAlbum, clearPulledAlbum, onPulledChange,
} = await import('../../src/crate/pick.js');
const { stickerFor, stickerAriaLabel } = await import('../../src/crate/model.js');

const rec = (albumId, addedAt) => ({type: 'rec', kind: 'album', albumId, addedAt, idx: []});

beforeEach(() => { onPulledChange(null); S.crate.pulledAlbum = null; });

test('the tag reads "Pulled for you" and starts off nowhere', () => {
  assert.equal(PULLED_TAG_TEXT, 'Pulled for you');
  assert.equal(S.crate.pulledAlbum, null);
  assert.equal(isPulledAlbum('a'), false);
  assert.equal(isPulledAlbum(null), false);
});

test('setting and clearing the pulled record redraws once per change', () => {
  let redraws = 0;
  onPulledChange(() => { redraws++; });
  setPulledAlbum('a');
  assert.equal(isPulledAlbum('a'), true);
  assert.equal(isPulledAlbum('b'), false);
  setPulledAlbum('a');
  assert.equal(redraws, 1, 'same record again is not a change');
  clearPulledAlbum();
  assert.equal(S.crate.pulledAlbum, null);
  clearPulledAlbum();
  assert.equal(redraws, 2);
});

test('the pulled record\'s sticker is the tag whatever it would have been', () => {
  const fresh = rec('a', Date.now());
  assert.equal(stickerFor(fresh, false).kind, 'new');
  setPulledAlbum('a');
  assert.deepEqual(stickerFor(fresh, false), {kind: 'pulled'});
  assert.equal(stickerFor(rec('b', Date.now()), false).kind, 'new', 'other records keep theirs');
  clearPulledAlbum();
  assert.equal(stickerFor(fresh, false).kind, 'new', 'cleared, the old sticker is back');
});

test('a sealed pulled record shows the tag; a plain one gets it too', () => {
  setPulledAlbum('s');
  assert.deepEqual(stickerFor(rec('s', 0), true), {kind: 'pulled'});
  assert.deepEqual(stickerFor(rec('s', 0), false), {kind: 'pulled'});
  clearPulledAlbum();
  assert.equal(stickerFor(rec('s', 0), true).kind, 'sealed');
  assert.equal(stickerFor(rec('s', 0), false), null);
});

test('loose tracks and dividers never take the tag', () => {
  setPulledAlbum('a');
  assert.equal(stickerFor({type: 'div', albumId: 'a'}, false), null);
});

test('VoiceOver reads the tag as "Pulled for you"', () => {
  assert.equal(stickerAriaLabel({kind: 'pulled'}), 'Pulled for you');
});

test('the crate draws the tag by textContent and redraws cards in place', () => {
  const view = read('src/crate/view.js');
  assert.match(view, /tag\.textContent = sticker\.kind === 'pulled' \? PULLED_TAG_TEXT/);
  assert.match(view, /function syncCardSticker\(card, item\)/);
  assert.match(view, /syncCardSticker\(card, item\);\n    \}\n    return card;/, 'makeCardEl draws every rec card\'s sticker through it');
  assert.match(view, /card\.classList\.toggle\('crate-card-pulled'/);
  assert.match(view, /onPulledChange\(\(\) => pool\.forEach\(\(card, i\) => syncCardSticker\(card, itemAt\(i\)\)\)\)/);
  assert.match(view, /onPulledChange\(\(\) => syncFlatPulledTags\(listSlot, model\)\)/);
  assert.doesNotMatch(view, /innerHTML[^;]*Pulled/);
});

test('the tag lands with the pull, in both crates', () => {
  const view = read('src/crate/view.js');
  assert.match(view, /clearPulledAlbum\(\);\n  moveTo\(\{idx: target\.idx, sectionIdx: target\.sectionIdx, albumId\}\);/);
  assert.match(view, /const land = \(\) => \{ S\.crate\.pos = idx; setPulledAlbum\(albumId\); draw\(0\); onSettled\(\); \};/);
  assert.match(view, /setPulledAlbum\(target\.albumId\);\n      renderList\(\);/);
});

test('flipping away, a new order, opening another record and leaving the library clear it', () => {
  const view = read('src/crate/view.js');
  assert.match(view, /function onSettled\(\)\{\n    const item = itemAt\(Math\.round\(S\.crate\.pos\)\);\n.*\n    if\(!item \|\| !isPulledAlbum\(item\.albumId\)\) clearPulledAlbum\(\);/);
  assert.match(view, /export function openCrateAlbum\(item, opts\)\{[\s\S]{0,300}if\(!isPulledAlbum\(item\.albumId\)\) clearPulledAlbum\(\);/,
    'opening the pulled record itself keeps it');
  assert.match(read('src/crate/sort-menu.js'), /if\(key === S\.crateGroup\) return;\n[\s\S]{0,120}clearPulledAlbum\(\);\n  S\.crateGroup = key;/);
  assert.match(read('src/shell/routes.js'), /if\(isNewRoute && currentRouteName === 'library'\) clearPulledAlbum\(\);/);
});

test('the tag is manila, never amber, and hides the sealed date tag', () => {
  const css = read('src/styles/10-crate.css');
  assert.match(css, /\.crate-sticker-pulled\{background:var\(--stock-manila\)/);
  assert.match(css, /\.crate-card-pulled \.seal-date-tag\{visibility:hidden\}/);
  const rule = css.match(/\.crate-sticker-pulled\{[^}]*\}/)[0];
  assert.doesNotMatch(rule, /amber|accent/);
});
