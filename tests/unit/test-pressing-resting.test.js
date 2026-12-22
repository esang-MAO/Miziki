// TP4 (docs/44_TEST_PRESSINGS.md): the sleeve a test pressing is pulled
// from, rests in and is put away in is the white jacket, and the end-of-
// side card's line names the next side. The card itself (copy, Flip) is
// tested in queue.test.js, which already fakes the player around it.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { matchMedia(){ return { matches: false, addEventListener(){} }; } };
globalThis.document = { hidden: false, querySelector(){ return null; } };

function fakeEl(){
  const classes = new Set();
  const kids = [];
  return {
    textContent: '', style: {}, src: '', dataset: {}, kids,
    get innerHTML(){ throw new Error('innerHTML is never used for sleeve text'); },
    set innerHTML(_v){ throw new Error('innerHTML is never used for sleeve text'); },
    classList: {
      add(...cs){ cs.forEach(c => classes.add(c)); },
      remove(...cs){ cs.forEach(c => classes.delete(c)); },
      contains(c){ return classes.has(c); },
      toggle(c, on){ if(on === undefined) on = !classes.has(c); if(on) classes.add(c); else classes.delete(c); return on; },
    },
    setAttribute(){}, removeAttribute(k){ if(k === 'src') this.src = ''; },
    addEventListener(){}, removeEventListener(){},
    appendChild(c){ kids.push(c); return c; },
    replaceChildren(){ kids.length = 0; },
  };
}
const els = new Map();
const $ = sel => { if(!els.has(sel)) els.set(sel, fakeEl()); return els.get(sel); };
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: { $, el(){ return fakeEl(); } },
});

// What the sleeve's no-art face was built as: house-sleeve.js's own
// faces are tested in house-sleeve.test.js and test-pressing-jacket.test.js.
const sleeveBuilds = [];
mock.module(new URL('../../src/ui/house-sleeve.js', import.meta.url).href, {
  namedExports: {
    houseSleeveKind(){ return 'plain'; },
    buildHouseSleeve(kind, opts){ sleeveBuilds.push({ kind, opts }); return { kind, opts }; },
  },
});
mock.module(new URL('../../src/ui/wordmark.js', import.meta.url).href, { namedExports: { wordmarkEl(){ return fakeEl(); } } });
mock.module(new URL('../../src/ui/haptic.js', import.meta.url).href, { namedExports: { hapticTick(){} } });
mock.module(new URL('../../src/player/buffers.js', import.meta.url).href, { namedExports: { ensureBuffer: async () => true } });
mock.module(new URL('../../src/library/sealed.js', import.meta.url).href, { namedExports: { isAlbumSealed(){ return false; }, breakSeal(){} } });
mock.module(new URL('../../src/audio/surface-noise.js', import.meta.url).href, { namedExports: { releaseSeed(){ return 1; }, playCrinkleBurst(){} } });
mock.module(new URL('../../src/shell/mini-player.js', import.meta.url).href, {
  namedExports: { SLEEVE_ANIM: { arriveMs: 1, holdCapMs: 1, emergeMs: 1 }, renderMiniPlayer(){} },
});
mock.module(new URL('../../src/player/transport.js', import.meta.url).href, { namedExports: { play(){} } });
mock.module(new URL('../../src/shell/put-away.js', import.meta.url).href, { namedExports: { clearSpinDown(){}, startSpinDown(){}, clearSpinUp(){}, startSpinUp(){} } });
mock.module(new URL('../../src/shell/runout.js', import.meta.url).href, { namedExports: { cancelRunout(){}, interruptRunout(){ return false; } } });
mock.module(new URL('../../src/record-art/tiers.js', import.meta.url).href, {
  namedExports: {
    albumKey(t){ return 'album:' + t.tags.album; },
    selectVariant(){ return { variant: 'black' }; },
    getVariantDef(){ return null; },
  },
});

const { S } = await import('../../src/state.js');
const { sleeveArtFor, syncRestingSleeve } = await import('../../src/shell/start-sequence.js');
const { playingJacket, nextSideLine, jacketFront } = await import('../../src/pressing/test-pressing.js');

const song = (title, artist, album, duration) => ({ id: title, tags: { title, artist, album }, duration });

function reset(){
  S.tracks = [
    song('Copper Light', 'Ana Silvo', 'Rooms', 300),
    song('Blue Hour', 'Lee Park', 'Night Bus', 240),
    song('Low Tide', 'Ana Silvo', 'Rooms', 360),
    { ...song('Paper Moon', 'Ola Ines', 'Shapes', 200), art: 'blob:cover' },
  ];
  S.albumSides = true;
  S.testPressing = null;
  S.index = 0;
  sleeveBuilds.length = 0;
  els.clear();
}

test('TP4: a test pressing is pulled from the white jacket, not its song\'s album sleeve or cover', () => {
  reset();
  S.testPressing = { name: 'Sunday Kitchen', idx: [3, 0, 1, 2] };
  S.index = 3;   // a song with cover art, on the pressing
  sleeveArtFor(S.tracks[3]);
  assert.equal(sleeveBuilds.length, 1);
  assert.equal(sleeveBuilds[0].kind, 'test');
  assert.equal(sleeveBuilds[0].opts.title, 'Sunday Kitchen');
  assert.match(sleeveBuilds[0].opts.sub, /^(one side|\d sides) · 33⅓$/);
  assert.equal($('#sleeve').classList.contains('has-art'), false);
  assert.equal($('#sleeveArt').src, '');
});

test('TP4: an album still gets its own sleeve, cover or house sleeve, as before', () => {
  reset();
  S.index = 3;
  sleeveArtFor(S.tracks[3]);
  assert.equal(sleeveBuilds.length, 0);
  assert.equal($('#sleeve').classList.contains('has-art'), true);
  assert.equal($('#sleeveArt').src, 'blob:cover');

  reset();
  S.index = 0;
  sleeveArtFor(S.tracks[0]);
  assert.equal(sleeveBuilds.length, 1);
  assert.notEqual(sleeveBuilds[0].kind, 'test');
});

test('TP4: a Play next song during a test pressing is on its own album, so it gets its album sleeve', () => {
  reset();
  S.testPressing = { name: 'Sunday Kitchen', idx: [0, 1] };
  S.index = 2;   // not on the pressing
  sleeveArtFor(S.tracks[2]);
  assert.equal(sleeveBuilds.length, 1);
  assert.notEqual(sleeveBuilds[0].kind, 'test');
  assert.equal(playingJacket(S.tracks[2]), null);
});

test('TP4: playingJacket only answers for the song at S.index', () => {
  reset();
  S.testPressing = { name: 'Sunday Kitchen', idx: [0, 1] };
  S.index = 0;
  assert.deepEqual(playingJacket(S.tracks[0]), jacketFront('Sunday Kitchen', [0, 1]));
  assert.equal(playingJacket(S.tracks[1]), null);
  assert.equal(playingJacket(null), null);
});

test('TP4: the jacket\'s front follows the Sides setting', () => {
  reset();
  S.albumSides = false;
  assert.equal(jacketFront('Mix', [0, 1, 2]).sub, 'one side · 33⅓');
});

test('TP4: the next side\'s line names its songs, its length and its first song', () => {
  reset();
  assert.equal(nextSideLine([0, 1, 2]), 'Three more songs, 15 minutes, starting with Copper Light by Ana Silvo.');
  assert.equal(nextSideLine([1]), 'One more song, 4 minutes, starting with Blue Hour by Lee Park.');
  S.tracks[1].tags.artist = '';
  assert.equal(nextSideLine([1]), 'One more song, 4 minutes, starting with Blue Hour.');
  const many = Array.from({ length: 12 }, () => 1);
  S.tracks[1].duration = 20;
  assert.equal(nextSideLine(many), '12 more songs, 4 minutes, starting with Blue Hour.');
});

test('a loaded, paused song rests in its cover until its record is on the platter', () => {
  reset();
  S.index = 3; S.platterEmpty = true;
  syncRestingSleeve();
  assert.equal($('#platterStage').classList.contains('sleeve-resting'), true);
  assert.equal($('#sleeve').style.display, 'flex');
  assert.equal($('#sleeveArt').src, 'blob:cover');

  S.index = 0;   // skipped to another song while paused
  syncRestingSleeve();
  assert.equal($('#sleeve').classList.contains('has-art'), false);
  assert.equal(sleeveBuilds.length, 1);
  syncRestingSleeve();
  assert.equal(sleeveBuilds.length, 1, 'the same cover is not built again');

  S.platterEmpty = false;
  syncRestingSleeve();
  assert.equal($('#platterStage').classList.contains('sleeve-resting'), false);
  assert.equal($('#sleeve').style.display, 'none');
});

test('a sleeve a ceremony is moving is left alone', () => {
  reset();
  S.index = 3; S.platterEmpty = false;
  $('#sleeve').style.display = 'flex';
  syncRestingSleeve();
  assert.equal($('#sleeve').style.display, 'flex');
});
