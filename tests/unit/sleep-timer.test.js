// The sleep timer (src/player/sleep-timer.js), on a clock the test moves.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakePage } from './fake-dom.js';

const { $, el } = fakePage();
const url = p => new URL('../../src/' + p, import.meta.url).href;
const did = [];
mock.module(url('util/dom.js'), { namedExports: { $, el } });
mock.module(url('sundown/location.js'), { namedExports: { applyVolume: () => did.push('volume') } });
mock.module(url('player/transport.js'), { namedExports: {
  pauseAndRest: () => { S.playing = false; did.push('pause'); }, sideLetterFor: () => 'B',
} });
mock.module(url('ui/path-note.js'), { namedExports: { setPathNote: m => did.push(m) } });
mock.module(url('shell/nav-stack.js'), { namedExports: { openLayer(){}, closeLayer(){ closeSleepSheet(); } } });
mock.module(url('ui/parts.js'), { namedExports: {
  sheetHeader: () => Object.assign(el('div'), { closeBtn: el('button') }),
  listMenu: ([items]) => { const m = el('div'); items.forEach(i => { const b = el('button', '', i.label); b.addEventListener('click', i.onClick); m.appendChild(b); }); return m; },
} });
const { S } = await import('../../src/state.js');
const { openSleepSheet, closeSleepSheet, sleepCheckDeadline, sleepStopPlayback, stopSleepState } =
  await import('../../src/player/sleep-timer.js');

const pick = label => { openSleepSheet(); return $('#sleepOptions').button(label).click(); };
const button = () => $('#sleepTimerBtn').textContent;
const MIN = 60e3;
let ramps;
beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  stopSleepState();
  ramps = [];
  S.ctx = { currentTime: 0 };
  S.nodes = { master: { gain: { value: 1, cancelScheduledValues(){}, setValueAtTime(){}, linearRampToValueAtTime: (v, t) => ramps.push([v, t]) } } };
  S.playing = true; S.tracks = []; S.index = -1;
  did.length = 0;
});

test('15 minutes: counts down, fades over the last 20 seconds, then stops', async () => {
  await pick('15 min');
  assert.equal(button(), 'Sleep: 15 min');
  assert.ok(did.includes('Sleeping in 15 min'));
  mock.timers.tick(10 * MIN);
  assert.equal(button(), 'Sleep: 5 min');
  assert.deepEqual(ramps, []);
  mock.timers.tick(5 * MIN - 20e3);
  assert.equal(S.playing, true);
  assert.deepEqual(ramps, [[0, 20]], 'one fade, over exactly what is left');
  mock.timers.tick(20e3);
  assert.equal(S.playing, false);
  assert.equal(S.sleep.mode, null);
  assert.equal(button(), 'Sleep timer');
  assert.ok(did.includes('Sleep timer ended.'));
});

test('a page that slept past the time stops as soon as it is asked', async () => {
  await pick('30 min');
  mock.timers.setTime(1e12 + 45 * MIN);
  sleepCheckDeadline();
  assert.equal(S.playing, false);
  assert.equal(S.sleep.mode, null);
});

test('already paused when the time comes: nothing to pause, and the timer clears', async () => {
  await pick('15 min');
  S.playing = false; did.length = 0;
  mock.timers.tick(15 * MIN);
  assert.equal(did.includes('pause'), false);
  assert.equal(S.sleep.mode, null);
});

test('end of side names the side, and stops without a fade', async () => {
  await pick('End of side');
  assert.equal(button(), 'Sleep: End of side B');
  mock.timers.tick(60 * MIN);
  assert.equal(S.playing, true, 'no clock on this one: the queue stops it');
  sleepStopPlayback();
  assert.equal(S.playing, false);
  assert.deepEqual(ramps, []);
  assert.equal(button(), 'Sleep timer');
});

test('the sheet marks the current choice, and Off ends it', async () => {
  await pick('45 min');
  openSleepSheet();
  assert.ok($('#sleepOptions').button('45 min ✓'));
  await pick('Off');
  assert.equal(S.sleep.mode, null);
  mock.timers.tick(60 * MIN);
  assert.equal(S.playing, true);
  openSleepSheet();
  assert.ok($('#sleepOptions').button('Off ✓'));
});
