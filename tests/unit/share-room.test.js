// SR1/SR2 (docs/56_SHARE_ROOM.md): the share cards in the room colour,
// and the spinning Now Playing video. Only the pure parts are tested here
// (layout, wording, colour tables, the video's maths and names); the
// canvases themselves are checked by eye in the preview.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// styles.js imports ui/wordmark.js, whose `?raw` SVG import only Vite can
// resolve -- the same stand-in tests/unit/share.test.js uses
mock.module(new URL('../../src/ui/wordmark.js', import.meta.url).href, {
  namedExports: { wordmarkMarkup: () => '<svg/>' },
});

const { WEATHER_SKIES, weatherSky, skyStops, roomAccent, ROOM_AMBER, ROOM_FLOOR, darkRoomStops } = await import('../../src/share/room-kit.js');
const { crateLineParts } = await import('../../src/share/styles.js');
const { nowPlayingLayout, pressingLineText, spinSummaryParts, formatStickerText } = await import('../../src/share/now-playing-card.js');
const { pressingsShelves, ownedFamilies, tileCountFor } = await import('../../src/share/pressings-card.js');
const { pickVideoType, canRecordSpinVideo, discAngleAt, videoFilename, SPIN_VIDEO_SECONDS, spinClip, startClipPreview, recordClip } = await import('../../src/share/spin-video.js');
const { shareStyleFrom } = await import('../../src/storage/prefs.js');
const { PHASE_COLOR } = await import('../../src/profile/rhythm-card.js');
const { contrastRatio } = await import('../../src/ui/art-color.js');
const { SHELF_FINISHES } = await import('../../src/profile/shelf-finish.js');
const { SOLID_IDS, EFFECT_IDS } = await import('../../src/record-art/tiers.js');
const { RPM_33, RPM_45 } = await import('../../src/record-art/format.js');

// SV2 (docs/78_SEASON_VIDEOS.md)
test('darkRoomStops: every room and every weather is dark enough for all seven groove colours', () => {
  const skies = [...SHELF_FINISHES.map(f => f.sky), ...Object.values(WEATHER_SKIES)];
  for(const sky of skies){
    const stops = darkRoomStops(sky);
    assert.equal(stops.length, 4);
    assert.equal(stops[3], ROOM_FLOOR);
    for(const stop of stops) for(const [phase, color] of Object.entries(PHASE_COLOR))
      assert.ok(contrastRatio(color, stop) >= 3, phase + ' on ' + stop + ': ' + contrastRatio(color, stop));
  }
  assert.equal(darkRoomStops(SHELF_FINISHES[0].sky)[0], '#3B3150', 'Sundown keeps its own dusk');
});

test('startClipPreview: Reduce Motion shows the one still frame, otherwise a clip with an end plays over', () => {
  const drawn = [], canvas = { getContext: () => 'ctx' }, clip = { seconds: 2, stillAt: 2000, draw: (ctx, ms) => drawn.push(ms) };
  startClipPreview(canvas, clip, true)();
  assert.deepEqual(drawn, [2000]);
  drawn.length = 0;
  let next = null;
  globalThis.requestAnimationFrame = fn => { next = fn; return 1; }; globalThis.cancelAnimationFrame = () => {};
  const stop = startClipPreview(canvas, clip, false);
  [100, 1100, 2600].forEach(now => next(now));
  assert.deepEqual(drawn, [0, 0, 1000, 500]);
  stop(); next(9000);
  assert.equal(drawn.length, 4, 'stopped');
  delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame;
  assert.equal(spinClip({}, 33).stillAt, 0);
});

// SV3: a year takes about a minute to record
test('recordClip: asks the screen to stay on, and stops if the app is left', async () => {
  let locks = 0, hidden = null, next = null;
  const keep = { document: globalThis.document, MediaRecorder: globalThis.MediaRecorder };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { wakeLock: { request: async () => { locks++; return { release: async () => { locks--; } }; } } } });
  globalThis.document = { visibilityState: 'visible', addEventListener: (_t, fn) => { hidden = fn; }, removeEventListener: () => { hidden = null; } };
  globalThis.requestAnimationFrame = fn => { next = fn; return 1; }; globalThis.cancelAnimationFrame = () => {};
  globalThis.MediaRecorder = class { constructor(_s, o){ this.state = 'recording'; this.bits = o.videoBitsPerSecond; globalThis.MediaRecorder.last = this; }
    static isTypeSupported(){ return true; } start(){} stop(){ this.state = 'inactive'; this.ondataavailable({ data: { size: 3 } }); this.onstop(); } };
  const canvas = { getContext: () => ({}), captureStream: () => ({ getTracks: () => [] }) }, clip = { draw(){}, bitsPerSecond: 5 };
  const RealBlob = globalThis.Blob; globalThis.Blob = class { constructor(parts, o){ this.parts = parts; this.type = o.type; } };
  try{
    const done = recordClip({ canvas, clip, seconds: 1 });
    await null; await null;
    assert.equal(locks, 1); assert.equal(globalThis.MediaRecorder.last.bits, 5);
    next(100); next(600); next(1100);
    assert.equal((await done).blob.parts.length, 1);
    await null;
    assert.equal(locks, 0, 'and lets it sleep again');
    assert.equal(hidden, null);
    // SV4: with a song in it
    let sounding = 0, on = true;
    globalThis.MediaStream = class { constructor(t){ this.all = t; globalThis.MediaStream.last = this; } getTracks(){ return this.all; } };
    const sound = { tracks: [{ stop(){} }], running: () => on, start: () => { sounding++; }, stop: () => { sounding--; } };
    const sung = recordClip({ canvas, clip, seconds: 1, sound });
    assert.equal(sounding, 0);
    next(100); assert.equal(sounding, 1, 'starts with the first frame');
    next(1100); await sung;
    assert.equal(sounding, 0); assert.equal(globalThis.MediaStream.last.all.length, 1);
    const cut = recordClip({ canvas, clip, seconds: 1, sound });
    next(100); on = false; next(200);
    await assert.rejects(cut, { name: 'SongError' }, 'a call took the sound away');
    assert.equal(sounding, 0);
    delete globalThis.MediaStream;
    const leaving = recordClip({ canvas, clip, seconds: 1 });
    globalThis.document.visibilityState = 'hidden'; hidden();
    await assert.rejects(leaving, { name: 'LeftError' });
  } finally {
    globalThis.Blob = RealBlob; Object.assign(globalThis, keep); delete globalThis.navigator;
    delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame;
  }
});

test('WEATHER_SKIES: the same skies as 34-weather.css, for every kind by day and by night', () => {
  const css = readFileSync(new URL('../../src/styles/34-weather.css', import.meta.url), 'utf8');
  const found = {};
  for(const m of css.matchAll(/\[data-weather="(\w+)"\]\[data-wx-day="([01])"\]\{--room-sky:[^}]*?(linear-gradient\([^)]*\))\}/g)){
    found[m[1] + (m[2] === '1' ? '-day' : '-night')] = m[3];
  }
  assert.deepEqual(Object.keys(found).sort(), Object.keys(WEATHER_SKIES).sort());
  for(const k of Object.keys(found)) assert.equal(WEATHER_SKIES[k], found[k], k);
});

test('weatherSky: picks the day or night sky for the weather now, and nothing without an answer', () => {
  assert.equal(weatherSky({ kind: 'rain', isDay: true }), WEATHER_SKIES['rain-day']);
  assert.equal(weatherSky({ kind: 'rain', isDay: false }), WEATHER_SKIES['rain-night']);
  assert.equal(weatherSky(null), null);
  assert.equal(weatherSky({ kind: 'hail', isDay: true }), null);
});

test('skyStops: reads the colour stops of every room colour\'s sky, top to bottom', () => {
  assert.deepEqual(skyStops('linear-gradient(175deg,#3B3150 0%,#B4604E 58%,#E9A24A 100%)'),
    [['#3B3150', 0], ['#B4604E', 0.58], ['#E9A24A', 1]]);
  for(const f of SHELF_FINISHES){
    const stops = skyStops(f.sky);
    assert.ok(stops.length >= 3, f.id + ' has a sky to paint');
    assert.equal(stops[0][1], 0); assert.equal(stops[stops.length - 1][1], 1);
  }
});

test('roomAccent: the room\'s lit edge at full strength; Ink keeps the amber', () => {
  assert.equal(roomAccent('walnut'), '#FFC88C');
  assert.equal(roomAccent('oak'), '#96BEE6');
  assert.equal(roomAccent('black'), ROOM_AMBER);
  assert.equal(roomAccent('no-such-room'), '#FFC88C', 'an unknown room reads as Sundown');
});

test('crateLineParts: "from ken\'s crate", or "from the crate" with no name', () => {
  assert.deepEqual(crateLineParts('ken'), ['from ', 'ken', '\u2019s crate']);
  assert.deepEqual(crateLineParts('  Ken  '), ['from ', 'Ken', '\u2019s crate']);
  assert.deepEqual(crateLineParts(null), ['from the crate', '', '']);
  assert.deepEqual(crateLineParts(''), ['from the crate', '', '']);
});

test('shareStyleFrom: Room replaced Night; Cover and Paper stay; anything else is not a style', () => {
  assert.equal(shareStyleFrom('night'), 'room');
  for(const s of ['room', 'cover', 'paper']) assert.equal(shareStyleFrom(s), s);
  assert.equal(shareStyleFrom('neon'), null);
  assert.equal(shareStyleFrom(undefined), null);
});

test('formatStickerText: size and speed from the record\'s format', () => {
  assert.equal(formatStickerText({ size: '12"', speed: RPM_33 }), '12\u2033 · 33\u2153');
  assert.equal(formatStickerText({ size: '7"', speed: RPM_45 }), '7\u2033 · 45');
  assert.equal(formatStickerText(null), null);
});

test('pressingLineText: names a found pressing, never plain black Jet or an unknown id', () => {
  assert.equal(pressingLineText('woad-madder'), 'WOAD & MADDER PRESSING');
  assert.equal(pressingLineText(SOLID_IDS[0]).endsWith(' PRESSING'), true);
  assert.equal(pressingLineText('jet'), null);
  assert.equal(pressingLineText('not-a-pressing'), null);
  assert.equal(pressingLineText(null), null);
});

test('spinSummaryParts: "Spun at …" on its own, the rest after it', () => {
  const t = { meta: { codec: 'FLAC', rate: 44100, bits: 16 } };
  assert.deepEqual(spinSummaryParts(t, 'vinyl', 'golden', true), { spun: 'Spun at golden hour', rest: 'Vinyl · FLAC 44.1/16' });
  assert.deepEqual(spinSummaryParts(t, 'pure', 'golden', false), { spun: '', rest: 'Pure · FLAC 44.1/16' });
  assert.deepEqual(spinSummaryParts({}, null, null, true), { spun: '', rest: '' });
});

test('nowPlayingLayout: the record stands on the ledge, in front of the jacket, inside the card, clear of the sticker', () => {
  for(const format of ['story', 'square']){
    const L = nowPlayingLayout(format, false);
    assert.equal(L.cy + L.r, L.ledgeY, format + ': the record stands on the shelf');
    assert.equal(L.jy + L.side, L.ledgeY, format + ': so does the jacket');
    assert.ok(L.cx - L.r < L.jx + L.side, format + ': the record covers part of the jacket');
    assert.ok(L.cx + L.r <= L.w - 40, format + ': the record stays inside the card');
    // the sticker's lower right corner, on the jacket's top right
    const sx = L.jx + L.side - 26, sy = L.jy + 26 + (L.story ? 54 : 44);
    assert.ok(Math.hypot(sx - L.cx, sy - L.cy) > L.r, format + ': the record leaves the sticker showing');
    assert.ok(L.textTop > L.ledgeY + 100 && L.textTop < L.footerLineY - 200, format + ': the words sit on the room, above the footer');
  }
  const rare = nowPlayingLayout('story', true);
  assert.equal(rare.cx, rare.w / 2, 'a rare pressing stands alone, centred');
  assert.equal(rare.cy + rare.r, rare.ledgeY);
});

test('pressingsShelves: three shelves on a story and two on a square, however many chip rows', () => {
  for(const fams of [0, 1, 4]){
    assert.equal(pressingsShelves('story', fams).rowsFit, 3);
    assert.equal(pressingsShelves('square', fams).rowsFit, 2);
  }
  const L = pressingsShelves('story', 4);
  assert.ok(L.gridTop + 3 * L.rowH <= 1598, 'the third shelf ends above the footer');
  assert.equal(tileCountFor('story', pressingsShelves('story', 4).rowsFit), 9);
});

test('ownedFamilies: only families with a found pressing, only the found ids, in the chart\'s order', () => {
  const owned = new Set([EFFECT_IDS[1], SOLID_IDS[3], SOLID_IDS[0]]);
  assert.deepEqual(ownedFamilies(owned), [
    { label: 'COLORS', ids: [SOLID_IDS[0], SOLID_IDS[3]] },
    { label: 'EFFECTS', ids: [EFFECT_IDS[1]] },
  ]);
  assert.deepEqual(ownedFamilies(new Set()), []);
  assert.deepEqual(ownedFamilies(undefined), []);
});

test('pickVideoType: MP4 first, WebM only when the browser can\'t make an MP4', () => {
  assert.equal(pickVideoType(() => true), 'video/mp4;codecs=avc1.640028');
  assert.equal(pickVideoType(t => t === 'video/mp4'), 'video/mp4');
  assert.equal(pickVideoType(t => t.startsWith('video/webm')), 'video/webm;codecs=vp9');
  assert.equal(pickVideoType(() => false), null);
  assert.equal(pickVideoType(() => { throw new Error('no'); }), null);
});

test('canRecordSpinVideo: needs MediaRecorder, a canvas stream and a type it can make', () => {
  const canvasWithStream = { prototype: { captureStream(){} } };
  assert.equal(canRecordSpinVideo({}), false);
  assert.equal(canRecordSpinVideo({ MediaRecorder: { isTypeSupported: () => true }, HTMLCanvasElement: { prototype: {} } }), false);
  assert.equal(canRecordSpinVideo({ MediaRecorder: { isTypeSupported: () => false }, HTMLCanvasElement: canvasWithStream }), false);
  assert.equal(canRecordSpinVideo({ MediaRecorder: { isTypeSupported: t => t === 'video/webm' }, HTMLCanvasElement: canvasWithStream }), true);
});

test('discAngleAt: the record turns at its real speed, 200° a second at 33⅓ and 270° at 45', () => {
  assert.ok(Math.abs(discAngleAt(1000, RPM_33) - 200) < 0.01);
  assert.equal(discAngleAt(1000, RPM_45), 270);
  assert.equal(discAngleAt(0, RPM_45), 0);
  assert.ok(discAngleAt(10000, RPM_45) < 360, 'kept within one turn');
});

test('videoFilename: card, format, length and the right extension', () => {
  assert.equal(videoFilename('now-playing', 'story', 10, 'video/mp4;codecs=avc1'), 'miziki-now-playing-story-10s.mp4');
  assert.equal(videoFilename('now-playing', 'square', 5, 'video/webm;codecs=vp9'), 'miziki-now-playing-square-5s.webm');
  assert.equal(videoFilename('autumn-2026', 'story', 15, 'video/mp4'), 'miziki-autumn-2026-story-15s.mp4');
  assert.deepEqual(SPIN_VIDEO_SECONDS, [5, 10, 15]);
});
