// CL6 (docs/68_CRATE_IDEAS.md): the colour pass that samples each cover once.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const src = p => new URL('../../src/' + p, import.meta.url).href;
const saved = { crateColours: { known: {h: 10, s: 0.5, l: 0.5} } };
const puts = [];
const sampled = [];
mock.module(src('storage/repo.js'), { namedExports: { meta: {
  get: async k => saved[k],
  put: async (k, v) => { puts.push([k, JSON.parse(JSON.stringify(v))]); },
} } });
mock.module(src('crate/tiers.js'), { namedExports: {
  crateArtSampleURL: async id => { sampled.push(id); return id === 'noart' ? null : 'blob:' + id; },
} });
mock.module(src('ui/art-color.js'), { namedExports: {
  loadImageEl: async url => ({url}),
  shareDominantColor: img => img.url === 'blob:grey' ? null : {h: 212.4, s: 0.456, l: 0.333},
} });
globalThis.URL.revokeObjectURL = () => {};

const { runCrateColourPass, setCrateColourListeners } = await import('../../src/crate/colour.js');
const { S } = await import('../../src/state.js');

test('CL6: samples only covers it hasn\'t seen, keeps them, and says when it\'s done', async () => {
  S.crateColours = undefined;
  const progress = []; let done = 0;
  setCrateColourListeners({ progress: (n, t) => progress.push(n + '/' + t), done: () => { done++; } });
  await runCrateColourPass(['known', 'blue', 'grey', 'noart']);
  assert.deepEqual(sampled, ['blue', 'grey', 'noart'], 'the saved one is not sampled again');
  assert.deepEqual(S.crateColours.known, {h: 10, s: 0.5, l: 0.5});
  assert.deepEqual(S.crateColours.blue, {h: 212, s: 0.46, l: 0.33});
  assert.equal(S.crateColours.grey, 0, 'no real colour');
  assert.equal(S.crateColours.noart, 0, 'no cover');
  assert.deepEqual(progress, ['1/3', '2/3', '3/3']);
  assert.equal(done, 1);
  assert.equal(puts.at(-1)[0], 'crateColours');
  assert.equal(puts.at(-1)[1].blue.h, 212);
  // a second pass with nothing new samples nothing and redraws nothing
  await runCrateColourPass(['known', 'blue']);
  assert.equal(sampled.length, 3);
  assert.equal(done, 1);
});
