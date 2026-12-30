import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR B): record-art/looks.js
// imports library/thumbs.js for persistAlbumLookPref() -- real thumbs.js
// has a wide chain (profile/screens.js, audio/engine.js, the analysis
// client, ...) this file's own subject (look selection/switching) doesn't
// need. Mocked flat, the same "stop the chain at the door" shape
// chart-version.test.js already uses for this exact module. (BD19,
// docs/38_BEFORE_THE_DOMAIN.md: persistAlbumLookPref used to live in
// history/sessions.js, which made this a real circular import --
// sessions.js imported looks.js's applyDiscVariant right back. Moved to
// thumbs.js, alongside its same-shaped persistAlbumDisplay, to drop it.)
const persistAlbumLookPrefMock = mock.fn();
mock.module(new URL('../../src/library/thumbs.js', import.meta.url).href, {
  namedExports: { persistAlbumLookPref: persistAlbumLookPrefMock },
});

// shell/nav-stack.js registers the real history-based layer stack --
// stubbed to a tiny stand-in, the same shape sealed-front.test.js's own
// nav-stack mock uses, so openLookPicker() can run without a real
// browser history/document.
let registeredClose = null;
mock.module(new URL('../../src/shell/nav-stack.js', import.meta.url).href, {
  namedExports: {
    openLayer(_id, onClose){ registeredClose = onClose; },
    closeLayer(){ if(registeredClose){ const fn = registeredClose; registeredClose = null; fn(); } },
  },
});

function fakeEl(){
  const classes = new Set();
  const listeners = {};
  const dataset = {};
  return {
    textContent: '', style: { setProperty(){} }, innerHTML: '', dataset,
    classList: {
      add(...cs){ cs.forEach(c => classes.add(c)); },
      remove(...cs){ cs.forEach(c => classes.delete(c)); },
      toggle(c, on){ if(on) classes.add(c); else classes.delete(c); },
      contains(c){ return classes.has(c); },
    },
    children: [],
    appendChild(child){ this.children.push(child); return child; },
    querySelector(){ return null; },
    setAttribute(){}, getAttribute(){ return null; },
    addEventListener(type, fn){ (listeners[type] = listeners[type] || []).push(fn); },
    fire(type, evt){ (listeners[type] || []).slice().forEach(fn => fn(evt || {})); },
  };
}
const elCache = new Map();
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: {
    $(sel){ if(!elCache.has(sel)) elCache.set(sel, fakeEl()); return elCache.get(sel); },
    el(tag, cls, text){ const e = fakeEl(); e.tagName = tag; if(cls) e.className = cls; if(text !== undefined) e.textContent = text; return e; },
  },
});

const {
  hasLookChoice, discLook, discLookDisplayName, discPressingName, openLookPicker, resolveLook,
  applyDiscVariant, testPressingLook,
} = await import('../../src/record-art/looks.js');
const { S } = await import('../../src/state.js');
const { albumKey, selectVariant } = await import('../../src/record-art/tiers.js');

function hiResTrack(id, album){ return { id, meta: { lossless: true, bits: 24, rate: 96000 }, tags: { album, artist: 'Artist', title: 'Title ' + id }, art: null }; }
// trackTier() (record-art/tiers.js): lossless and over 16-bit/44.1kHz is
// tier 3, lossless at CD quality is tier 2, anything lossy (MP3, etc.) is
// tier 1 -- the only tier that carries the "nothing earned yet" special
// case under test below.
function lossyTrack(id, album){ return { id, meta: { lossless: false }, tags: { album, artist: 'Artist', title: 'Title ' + id }, art: null }; }

function resetState(overrides){
  elCache.clear();
  registeredClose = null;
  persistAlbumLookPrefMock.mock.resetCalls();
  Object.assign(S, {
    tracks: [], collection: {}, zoetropesEnabled: true, zoetropeUnlocked: {},
    rareUnlocked: {}, mergedStats: undefined, metalEligibleSessions: {}, trackMetalEligiblePlays: {},
    albumLookPref: {}, index: -1, sessionCounts: {}, pressingLuck: null,
  }, overrides);
}

test('hasLookChoice: false for an album with only its own pressing', () => {
  resetState({ tracks: [hiResTrack(1, 'Plain Album')] });
  assert.equal(hasLookChoice(S.tracks[0]), false);
});

test('hasLookChoice: true once a rare is earned', () => {
  const t = hiResTrack(1, 'Rare Album');
  t.art = 'data:image/png;base64,x';
  resetState({ tracks: [t], rareUnlocked: { [albumKey(t)]: true } });
  assert.equal(hasLookChoice(t), true);
});

test('hasLookChoice: ignores an earned zoetrope when S.zoetropesEnabled is false', () => {
  const t = hiResTrack(1, 'Zoetrope Album');
  resetState({ tracks: [t], zoetropesEnabled: false, zoetropeUnlocked: { [albumKey(t)]: true } });
  assert.equal(hasLookChoice(t), false);
});

test('hasLookChoice: true once a zoetrope is earned and zoetropes are enabled', () => {
  const t = hiResTrack(1, 'Zoetrope Album 2');
  resetState({ tracks: [t], zoetropesEnabled: true, zoetropeUnlocked: { [albumKey(t)]: true } });
  assert.equal(hasLookChoice(t), true);
});

// Bug (diagnosed during UN18's final sweep): a tier-1 record with exactly
// one earned look (rare/metal/zoetrope) was missing the 'variant' fallback
// -- availableLooks() only pushed it when looks.length === 0, so
// hasLookChoice() (length > 1) wrongly read as "no choice" even though the
// user had genuinely earned one. Zero earned looks must still mean no
// choice (variant-only, unchanged); two-plus earned looks were never
// affected (variant isn't even needed for hasLookChoice to be true there).
test('hasLookChoice: tier-1 record, zero earned looks -- still no choice (regression guard)', () => {
  const t = lossyTrack(1, 'Lossy Plain Album');
  resetState({ tracks: [t] });
  assert.equal(hasLookChoice(t), false);
});

test('hasLookChoice: tier-1 record with exactly one earned look (rare) -- a real choice exists', () => {
  const t = lossyTrack(1, 'Lossy Rare Album');
  t.art = 'data:image/png;base64,x';
  resetState({ tracks: [t], rareUnlocked: { [albumKey(t)]: true } });
  assert.equal(hasLookChoice(t), true, 'variant must be offered alongside the one earned look');
});

test('hasLookChoice: tier-1 record with exactly one earned look (zoetrope) -- a real choice exists', () => {
  const t = lossyTrack(1, 'Lossy Zoetrope Album');
  resetState({ tracks: [t], zoetropeUnlocked: { [albumKey(t)]: true } });
  assert.equal(hasLookChoice(t), true, 'variant must be offered alongside the one earned look');
});

// PRESSING_DRAW (PR B.3.1 point 5): availableLooks()/buildLookOptionContent()/
// discLook() now check the album's own metal (albumMetalFor, qualifying
// sessions) before a specific track's (trackMetalFor, that track's own
// lifetime play count) -- two disjoint ladders (metals.js's own header
// comment). The gatefold always opens the picker with the album's first
// track; the full player opens it with whichever track is actually
// playing. Before this order swap, those two entry points could name a
// different metal for the very same album; now the album-level metal
// always wins when one exists, so the gatefold and the player agree.
test('a metal earned on one specific track no longer out-ranks the album\'s own metal -- the gatefold (first track) and the player (any track) now agree', async () => {
  const first = hiResTrack(1, 'Metal Album');
  const second = hiResTrack(2, 'Metal Album');
  const { trackIdentityKey } = await import('../../src/record-art/tiers.js');
  resetState({
    tracks: [first, second],
    metalEligibleSessions: { [albumKey(first)]: 15 }, // silver, album-level
  });
  S.trackMetalEligiblePlays[trackIdentityKey(second)] = 250; // platinum, track-level, second track only
  const viaFirstTrack = discLook(first, 'metal');
  const viaSecondTrack = discLook(second, 'metal');
  assert.equal(viaFirstTrack.metal, 'silver');
  assert.equal(viaSecondTrack.metal, 'silver', 'the album\'s own metal wins even when asked via the track that separately earned a track-level metal');
});

test('discLook(t, "metal") (forced) returns the metal look without writing S.albumLookPref', async () => {
  const t = hiResTrack(1, 'Forced Metal Album');
  const { trackIdentityKey } = await import('../../src/record-art/tiers.js');
  resetState({ tracks: [t] });
  S.trackMetalEligiblePlays[trackIdentityKey(t)] = 125;
  const d = discLook(t, 'metal');
  assert.equal(d.look, 'metal');
  assert.equal(d.metal, 'gold');
  assert.deepEqual(S.albumLookPref, {}, 'a forced preview must never write a saved preference');
});

// UN11 (docs/36_UNIFORMITY.md point 2): the player's own line-two look
// name -- "Gold" for a metal, a variant's own name for rare, "Zoetrope"
// for a zoetrope, and null for the ordinary default (never announced as
// "a look" of its own).
test('discLookDisplayName: a metal capitalizes its lowercase name', () => {
  const t = hiResTrack(1, 'Metal Name Album');
  resetState({ tracks: [t] });
  const d = discLook(t, 'metal');
  d.metal = 'gold';
  assert.equal(discLookDisplayName(d), 'Gold');
});

test('discLookDisplayName: zoetrope and the ordinary default', () => {
  assert.equal(discLookDisplayName({ look: 'zoetrope' }), 'Zoetrope');
  assert.equal(discLookDisplayName({ look: 'variant' }), null);
  assert.equal(discLookDisplayName(null), null);
});

test('resolveLook: forceLook short-circuits the saved-preference/precedence logic entirely', () => {
  const t = hiResTrack(1, 'Any Album');
  resetState({ tracks: [t] });
  assert.equal(resolveLook(t, 'variant'), 'variant');
});

// PRESSING_DRAW (PR B.3.1 points 1/3): picking from the gatefold -- a
// track other than current() -- writes S.albumLookPref for that album,
// touches the backup key (persistAlbumLookPref), and calls onPicked.
test('picking a look writes S.albumLookPref[albumId], touches the backup key, and calls onPicked', () => {
  const t = hiResTrack(1, 'Pick Me Album');
  const albumId = albumKey(t);
  resetState({
    tracks: [t],
    rareUnlocked: { [albumId]: true },
  });
  t.art = 'data:image/png;base64,x';
  let picked = null;
  openLookPicker(t, { onPicked: kind => { picked = kind; } });
  const host = elCache.get('#lookOptions');
  // the rare option's button is among the host's appended children --
  // find it by which one isn't 'ghost' isn't guaranteed (rare may not be
  // the resolved default), so click the first option that isn't the
  // lossy-hint <p> and assert the resulting pref is one of the real looks.
  const optionButtons = host.children.filter(c => c.tagName === 'button');
  assert.ok(optionButtons.length >= 2, 'rare + variant should both be offered');
  optionButtons[0].fire('click');
  assert.ok(['rare', 'variant'].includes(S.albumLookPref[albumId]));
  assert.equal(persistAlbumLookPrefMock.mock.calls.length, 1);
  assert.equal(persistAlbumLookPrefMock.mock.calls[0].arguments[0], albumId);
  assert.equal(picked, S.albumLookPref[albumId]);
});

test('discLook() reflects the picked look afterwards, for the same album', () => {
  const t = hiResTrack(1, 'Reflect Album');
  const albumId = albumKey(t);
  resetState({ tracks: [t] });
  S.albumLookPref[albumId] = 'variant';
  const before = discLook(t);
  assert.equal(before.look, 'variant');
});

// CO3 (docs/37_COLOUR.md, recommendation 3): a lossless (tier 2) or hi-res
// (tier 3) record that happens to draw Jet is not a lossy file, so the
// picker must not show Jet's own "how most lossy files press" note for
// it. Brute-forces a synthetic album name whose draw lands
// on Jet at each tier, deterministically (selectVariant() is pure).
function findAlbumDrawingJet(meta){
  for(let i = 0; i < 500; i++){
    const t = { meta, tags: { album: 'JetHunt ' + i, artist: 'Artist', title: 'Title' }, art: null };
    if(selectVariant(t).variant === 'jet') return t;
  }
  return null;
}
function notesIn(children, out = []){
  for(const c of children){
    if(c.className === 'look-option-note') out.push(c.textContent);
    if(c.children && c.children.length) notesIn(c.children, out);
  }
  return out;
}

test('CO3: a tier-2 record that draws Jet shows the lossless note, not the lossy-file hint', () => {
  const t = findAlbumDrawingJet({ lossless: true, bits: 16, rate: 44100 });
  assert.ok(t, 'expected at least one of 500 synthetic tier-2 names to draw Jet');
  resetState({ tracks: [t] });
  openLookPicker(t);
  const notes = notesIn(elCache.get('#lookOptions').children);
  assert.ok(notes.some(n => n.includes('simply drew black')), 'expected the CO3 lossless Jet note');
  assert.ok(!notes.some(n => n.includes('lossy')), 'the lossy-only note must not appear for a tier-2 record');
});

test('CO3: a tier-3 record that draws Jet shows the lossless note too', () => {
  const t = findAlbumDrawingJet({ lossless: true, bits: 24, rate: 96000 });
  assert.ok(t, 'expected at least one of 500 synthetic tier-3 names to draw Jet');
  resetState({ tracks: [t] });
  openLookPicker(t);
  const notes = notesIn(elCache.get('#lookOptions').children);
  assert.ok(notes.some(n => n.includes('simply drew black')), 'expected the CO3 lossless Jet note');
});

test('CO3: a tier-1 (lossy) record keeps Jet\'s original note and the lossy hint', () => {
  const t = lossyTrack(1, 'Still Lossy Album');
  resetState({ tracks: [t] });
  openLookPicker(t);
  const notes = notesIn(elCache.get('#lookOptions').children);
  assert.ok(notes.some(n => n.includes('how most lossy files press')), 'tier-1 Jet keeps its original note');
  const hints = elCache.get('#lookOptions').children.filter(c => c.className === 'note look-lossy-hint');
  assert.equal(hints.length, 1, 'tier-1 still shows the separate hint about a lossless copy');
});

// PC2 (docs/76_PRESSINGS_388.md): a lossy record that pressed in a Color
function luckyLossy(){
  for(let i = 0; i < 100; i++){ const t = lossyTrack('c' + i, 'Lucky ' + i); if(selectVariant(t).variant !== 'jet') return t; }
  throw new Error('none of 100 drew a Color');
}
test('PC2: a lossy record in a Color shows that Color, and the picker says so with no hint', () => {
  resetState({ pressingLuck: { seed: 9, at: 1 } });
  const t = luckyLossy(), { variant } = selectVariant(t);
  S.tracks = [t];
  const d = discLook(t);
  assert.equal(d.look, 'variant');
  assert.equal(d.variant, variant);
  openLookPicker(t);
  assert.ok(!notesIn(elCache.get('#lookOptions').children).some(n => n.includes('lossy')));
  assert.equal(elCache.get('#lookOptions').children.filter(c => c.className === 'note look-lossy-hint').length, 0);
});

test('PC2: a lossy record in a Color keeps it on offer whatever else it has earned', () => {
  resetState({ pressingLuck: { seed: 9, at: 1 } });
  const t = luckyLossy(), id = albumKey(t);
  t.art = 'data:image/png;base64,x';
  Object.assign(S, { tracks: [t], rareUnlocked: { [id]: true }, zoetropeUnlocked: { [id]: true } });
  S.albumLookPref[id] = 'variant';
  assert.equal(resolveLook(t), 'variant');
  assert.equal(discLook(t).variant, selectVariant(t).variant);
});

// TP2 (docs/44_TEST_PRESSINGS.md): a test pressing is plain black vinyl
// (Jet) with a white label and no look to pick (decisions 2, 12), whatever
// the album the song comes from has earned.
test('applyDiscVariant: a song on a test pressing gets Jet, the white label and no look to pick', () => {
  const t = hiResTrack('a1', 'Gold Album');
  t.art = 'data:image/png;base64,x';   // a rare needs art (see hasLookChoice above)
  resetState({ tracks: [t, hiResTrack('a2', 'Other')], index: 0,
    rareUnlocked: { [albumKey(t)]: true }, testPressing: { name: 'Mix', idx: [0, 1] } });
  applyDiscVariant(t, false);
  assert.equal(elCache.get('#label').classList.contains('test-label'), true);
  assert.equal(elCache.get('#disc').dataset.variant, 'jet');
  assert.equal(elCache.get('#disc').classList.contains('rare'), false);
  assert.equal(elCache.get('#trackSpecPhase').disabled, true);
  assert.equal(testPressingLook().variant, 'jet');
  S.testPressing = null;
});

test('applyDiscVariant: the same song played from its album keeps its own look and no test label', () => {
  const t = hiResTrack('a1', 'Gold Album');
  t.art = 'data:image/png;base64,x';
  resetState({ tracks: [t], index: 0, rareUnlocked: { [albumKey(t)]: true }, testPressing: null });
  applyDiscVariant(t, false);
  assert.equal(elCache.get('#label').classList.contains('test-label'), false);
  assert.equal(elCache.get('#trackSpecPhase').disabled, false);
});

// PX5 (docs/48_PRESSINGS_REDESIGN.md decision 14): the still grooves and
// sheen over the zoetrope ring are on exactly when the ring is, at every
// size, and nothing here ever moves them.
const { recordFormat } = await import('../../src/record-art/format.js');
const PX5_FORMATS = [
  ['LP', recordFormat(30 * 60, '33')],
  ['45', recordFormat(13 * 60, '45')],
  ['7″', recordFormat(5 * 60, '45')],
];
for(const [name, format] of PX5_FORMATS){
  test('applyDiscVariant PX5: a ' + name + ' zoetrope turns the finish layer on with the ring', () => {
    const t = lossyTrack('z1', 'Strobe Album');
    resetState({ tracks: [t], index: 0, zoetropeUnlocked: { [albumKey(t)]: true }, testPressing: null });
    S.recordFormat = format;
    applyDiscVariant(t, false);
    const ring = elCache.get('#discZoetropeRing'), finish = elCache.get('#discZoetropeFinish');
    assert.equal(ring.classList.contains('on'), true);
    assert.equal(finish.classList.contains('on'), true);
    assert.ok(S.zoetropeFrameCount > 0);
    // still: nothing writes a transform or a background onto the finish
    assert.equal(finish.style.transform, undefined);
    assert.equal(finish.style.background, undefined);
    S.recordFormat = null;
  });
}

test('applyDiscVariant PX5: the finish layer is off for a pressing that is not a zoetrope', () => {
  const t = lossyTrack('p1', 'Plain Album');
  resetState({ tracks: [t], index: 0, testPressing: null });
  applyDiscVariant(t, false);
  assert.equal(elCache.get('#discZoetropeRing').classList.contains('on'), false);
  assert.equal(elCache.get('#discZoetropeFinish').classList.contains('on'), false);
});

test('applyDiscVariant PX5: the finish layer goes off with the ring when the zoetrope does', () => {
  const t = lossyTrack('z2', 'Strobe Two');
  resetState({ tracks: [t], index: 0, zoetropeUnlocked: { [albumKey(t)]: true }, testPressing: null });
  applyDiscVariant(t, false);
  assert.equal(elCache.get('#discZoetropeFinish').classList.contains('on'), true);
  S.zoetropesEnabled = false;   // Settings switch off: no zoetrope look
  applyDiscVariant(t, false);
  assert.equal(elCache.get('#discZoetropeRing').classList.contains('on'), false);
  assert.equal(elCache.get('#discZoetropeFinish').classList.contains('on'), false);
  S.zoetropesEnabled = true;
  applyDiscVariant(t, false);
  assert.equal(elCache.get('#discZoetropeFinish').classList.contains('on'), true);
  applyDiscVariant(null, false);   // nothing loaded
  assert.equal(elCache.get('#discZoetropeRing').classList.contains('on'), false);
  assert.equal(elCache.get('#discZoetropeFinish').classList.contains('on'), false);
});

test('applyDiscVariant PX5: a test pressing of a zoetrope album shows no finish layer', () => {
  const t = lossyTrack('z3', 'Strobe Three');
  resetState({ tracks: [t, lossyTrack('o1', 'Other')], index: 0,
    zoetropeUnlocked: { [albumKey(t)]: true }, testPressing: { name: 'Mix', idx: [0, 1] } });
  applyDiscVariant(t, false);
  assert.equal(elCache.get('#discZoetropeFinish').classList.contains('on'), false);
  S.testPressing = null;
});

// PS2 (docs/59_PRESSINGS_250.md): twelve play-throughs earn an album its
// signs, each its own look, ahead of a metal and behind a rare.
function datedTrack(id, album, releaseDate){
  const t = hiResTrack(id, album);
  t.details = { year: +releaseDate.slice(0, 4), releaseDate };
  return t;
}
test('PS2: no sign look before twelve play-throughs', () => {
  const t = datedTrack(1, 'Sign Album', '1977-10-28');
  resetState({ tracks: [t], sessionCounts: { [albumKey(t)]: 11 } });
  assert.equal(hasLookChoice(t), false);
  assert.equal(resolveLook(t), 'variant');
});

test('PS2: at twelve, a fully dated album shows its constellation, and its animal is a choice', () => {
  const t = datedTrack(1, 'Sign Album', '1977-10-28');
  resetState({ tracks: [t], sessionCounts: { [albumKey(t)]: 12 } });
  assert.equal(hasLookChoice(t), true);
  assert.equal(resolveLook(t), 'constellation');
  const look = discLook(t);
  assert.equal(look.signId, 'sign-scorpius');
  assert.equal(discLookDisplayName(look), 'Scorpio');
  assert.ok(look.bg, 'paints a background');
  S.albumLookPref[albumKey(t)] = 'animal';
  const animal = discLook(t);
  assert.equal(animal.look, 'animal');
  assert.equal(animal.signId, 'year-snake');
  assert.equal(discLookDisplayName(animal), 'Snake');
});

test('PS2: a rare still wins over a sign; a sign wins over a metal', () => {
  const t = datedTrack(1, 'Rare Sign Album', '2020-03-21');
  t.art = 'data:image/png;base64,x';
  resetState({ tracks: [t], sessionCounts: { [albumKey(t)]: 40 }, rareUnlocked: { [albumKey(t)]: true } });
  assert.equal(resolveLook(t), 'rare');
  const l = lossyTrack(2, 'Metal Sign Album');
  l.details = { year: 2020, releaseDate: '' };
  resetState({ tracks: [l], sessionCounts: { [albumKey(l)]: 12 }, metalEligibleSessions: { [albumKey(l)]: 12 } });
  assert.equal(resolveLook(l), 'animal');
});

test('PS2: an undated album earns Yin Yang or the Bagua as its one sign', () => {
  const t = hiResTrack(1, 'Undated Album');
  resetState({ tracks: [t], sessionCounts: { [albumKey(t)]: 12 } });
  assert.equal(resolveLook(t), 'tao');
  assert.ok(['yin-yang', 'bagua'].includes(discLook(t).signId));
});

test('PS2: the look picker lists each earned sign under Signs', () => {
  const t = datedTrack(1, 'Picker Sign Album', '1977-10-28');
  resetState({ tracks: [t], sessionCounts: { [albumKey(t)]: 12 } });
  openLookPicker(t);
  const host = elCache.get('#lookOptions');
  const texts = host.children.map(b => b.children[1].children.map(c => c.textContent));
  assert.ok(texts.some(x => x[0] === 'Signs' && x[1] === 'Scorpio'), JSON.stringify(texts));
  assert.ok(texts.some(x => x[0] === 'Signs' && x[1] === 'Snake'), JSON.stringify(texts));
});

test('PS3: a rock album earns its signs at twelve but no Kongo look', () => {
  const t = datedTrack(1, 'Rock Look Album', '1977-10-28');
  t.details.genre = 'Rock';
  resetState({ tracks: [t], sessionCounts: { [albumKey(t)]: 12 } });
  S.albumLookPref[albumKey(t)] = 'kongo';
  assert.equal(resolveLook(t), 'constellation', 'a saved kongo pick falls back when there is none');
});

test('PS3: at twelve, a rap album\'s Kongo pressing is a look too, under Kongo, behind the signs', () => {
  const t = datedTrack(1, 'Kongo Look Album', '1977-10-28');
  t.details.genre = 'Rap';
  resetState({ tracks: [t], sessionCounts: { [albumKey(t)]: 12 } });
  assert.equal(resolveLook(t), 'constellation');
  S.albumLookPref[albumKey(t)] = 'kongo';
  const look = discLook(t);
  assert.equal(look.look, 'kongo');
  assert.ok(look.signId.startsWith('kongo-'));
  openLookPicker(t);
  const texts = elCache.get('#lookOptions').children.map(b => b.children[1].children.map(c => c.textContent));
  assert.ok(texts.some(x => x[0] === 'Kongo'), JSON.stringify(texts));
});

test('discPressingName: a look by name, and the plain pressing only when there is a choice to open', () => {
  assert.equal(discPressingName({ look: 'zoetrope', variant: 'jet' }, true), 'Zoetrope');
  assert.equal(discPressingName({ look: 'variant', variant: 'jet' }, false), null);
  assert.equal(discPressingName({ look: 'variant', variant: 'jet' }, true), 'Jet');
  assert.equal(discPressingName(null, true), null);
});
