// The EQ sheet (src/player/eq-sheet.js): every control changes the saved
// EQ, saves it and reaches the sound.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakePage } from './fake-dom.js';

const { $, el } = fakePage();
const url = p => new URL('../../src/' + p, import.meta.url).href;
const did = [];
const windowEvents = {};
globalThis.addEventListener = (type, fn) => { (windowEvents[type] = windowEvents[type] || []).push(fn); };
globalThis.getComputedStyle = () => ({ color: '#fff', getPropertyValue: () => '' });
let layerClose = null;
mock.module(url('util/dom.js'), { namedExports: { $, el } });
mock.module(url('util/viewport.js'), { namedExports: { canvasDpr: () => 1 } });
mock.module(url('storage/meta.js'), { namedExports: { queueSave: () => did.push('save') } });
mock.module(url('shell/nav-stack.js'), { namedExports: { openLayer: (id, close) => { layerClose = close; } } });
mock.module(url('audio/engine.js'), { namedExports: {
  applyEQ: () => did.push('sound'), computeEqCurveDb: (_eq, f) => [...f].map(() => 0),
  auditionEqFlat: () => did.push('flat'), releaseEqAudition: () => did.push('release'),
} });
const { S } = await import('../../src/state.js');
const { defaultEqState, EQ_PRESETS, EQ_PRESET_KEYS, EQ_PRESET_LABELS, MAX_PARAMETRIC_BANDS } = await import('../../src/audio/eq.js');
const { openEqSheet, closeEqSheet, renderEqSheet } = await import('../../src/player/eq-sheet.js');

const body = () => $('#eqSheetBody');
const sliders = () => body().all('.eq-slider');
const eqSwitch = () => body().querySelector('.switch');
const slider = label => body().all('.eq-slider-row').find(r => r.querySelector('.eq-slider-label').textContent === label);
beforeEach(() => { S.eq = defaultEqState(); did.length = 0; renderEqSheet(); });

test('the switch turns the EQ on and off, saves it and reaches the sound', async () => {
  assert.equal(eqSwitch().getAttribute('aria-checked'), 'false');
  await eqSwitch().click();
  assert.equal(S.eq.enabled, true);
  assert.deepEqual(did, ['save', 'sound']);
  assert.equal(eqSwitch().getAttribute('aria-checked'), 'true');
  await eqSwitch().click();
  assert.equal(S.eq.enabled, false);
});

test('moving a band while the EQ is off turns it on, without rebuilding the sheet under the finger', async () => {
  const [tilt, band] = sliders();
  await band.enter(3);
  assert.equal(S.eq.enabled, true);
  assert.equal(S.eq.graphicBands[0], 3);
  assert.deepEqual(did, ['save', 'sound']);
  assert.equal(sliders()[0], tilt);
  assert.equal(sliders()[1], band);
  assert.equal(eqSwitch().getAttribute('aria-checked'), 'true');
  assert.match(body().querySelector('.eq-head-sub').textContent, /Pure and Vinyl/);
});

test('a preset sets its own bands and shows as chosen', async () => {
  const key = EQ_PRESET_KEYS.find(k => EQ_PRESETS[k].graphicBands.some(b => b !== 0));
  await body().button(EQ_PRESET_LABELS[key]).click();
  assert.deepEqual(S.eq.graphicBands, EQ_PRESETS[key].graphicBands);
  assert.notEqual(S.eq.graphicBands, EQ_PRESETS[key].graphicBands, 'a copy, so moving a band never edits the preset');
  assert.equal(S.eq.enabled, true);
  assert.equal(body().button(EQ_PRESET_LABELS[key]).getAttribute('aria-pressed'), 'true');
});

test('a saved preset brings back the bands it was saved with', async () => {
  await sliders()[1].enter(4);
  globalThis.prompt = () => '  Kitchen  ';
  await body().button('Save preset').click();
  await sliders()[1].enter(-6);
  await body().button('Kitchen').click();
  assert.equal(S.eq.graphicBands[0], 4);
  await sliders()[1].enter(-6);
  assert.equal(S.eq.savedPresets.Kitchen.graphicBands[0], 4, 'the saved copy stays as it was');
});

test('parametric: bands are added up to the limit and removed', async () => {
  await body().button('Parametric').click();
  for(let i = 0; i < MAX_PARAMETRIC_BANDS; i++) await body().querySelector('.eq-add-band').click();
  assert.equal(S.eq.parametricBands.length, MAX_PARAMETRIC_BANDS);
  assert.equal(body().querySelector('.eq-add-band').disabled, true);
  await body().all('.eq-param-remove')[0].click();
  assert.equal(S.eq.parametricBands.length, MAX_PARAMETRIC_BANDS - 1);
});

test('parametric: a tall boost narrows its Q limit, and the Q slider follows', async () => {
  S.eq.mode = 'parametric'; S.eq.parametricBands = [{ type: 'peak', freq: 1000, q: 10, gainDb: 0 }];
  renderEqSheet();
  await slider('Gain').querySelector('.eq-slider').enter(9);
  assert.equal(S.eq.parametricBands[0].q, 3);
  assert.equal(slider('Q').querySelector('.eq-slider').value, '3');
  assert.equal(slider('Q').querySelector('.eq-slider-value').textContent, '3.00');
});

test('turning Auto preamp off shows a manual one, never above 0 dB', async () => {
  assert.equal(slider('Manual preamp'), undefined);
  await body().querySelector('.eq-auto-btn').click();
  await slider('Manual preamp').querySelector('.eq-slider').enter(12);
  assert.equal(S.eq.autoPreamp, false);
  assert.equal(S.eq.preampDb, 0);
});

test('Hold to hear flat: only while the EQ is on, and letting go anywhere ends it', async () => {
  const hold = () => body().querySelector('.eq-hold-flat');
  assert.equal(hold().disabled, true);
  await eqSwitch().click();
  did.length = 0;
  await hold().fire('pointerdown');
  assert.equal(hold().getAttribute('aria-pressed'), 'true');
  windowEvents.pointerup.forEach(fn => fn());
  assert.equal(hold().getAttribute('aria-pressed'), 'false');
  assert.deepEqual(did, ['flat', 'release']);
});

test('closing the sheet mid-hold gives the EQ back', async () => {
  S.eq.enabled = true;
  openEqSheet();
  assert.equal($('#eqOverlay').classList.contains('open'), true);
  await body().querySelector('.eq-hold-flat').fire('pointerdown');
  layerClose();
  assert.equal(did.at(-1), 'release');
  assert.equal($('#eqOverlay').classList.contains('open'), false);
  assert.equal(layerClose, closeEqSheet);
});
