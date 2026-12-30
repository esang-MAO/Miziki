import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// engine.js has temporary circular imports back to main.js and
// transport.js (see the refactor rule in CLAUDE.md), and main.js has
// DOM-dependent top-level code, so loading it for real here would need a
// browser. Module mocking (Node 22, behind
// --experimental-test-module-mocks — see package.json) replaces the
// whole module by resolved specifier before engine.js is loaded, so
// every real module in the chain that engine.js pulls in transitively
// needs a stand-in here, not just engine.js's own two direct imports.
//
// engine.js imports stop from transport.js and, since step 6c,
// applyOutputRoute from player/background.js rather than main.js —
// mocked directly rather than letting it load for real, since its own
// real player/controls.js import would reach player/queue.js and
// history/sessions.js's full chain (the same reasoning clock.js is
// mocked for below). location.js (loaded for applyVolume), since step 7a,
// imports queueSave from storage/meta.js instead of main.js — mocked
// directly below, since meta.js's own real imports (audio/mode.js,
// player/controls.js, player/background.js, for applyPrefs()) would
// otherwise reach the same wide chains this file already stops at the
// door. drawSun from clock.js — mocking clock.js directly (rather than
// letting it load for real) avoids also needing stand-ins for everything
// *it* needs (sleep-timer.js, and several more main.js exports).
// transport.js itself still imports ~11 functions from main.js (step 3b),
// which is why it's mocked directly too, rather than listing its main.js
// dependencies here.
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, {
  namedExports: { queueSave(){} },
});
mock.module(new URL('../../src/player/background.js', import.meta.url).href, {
  namedExports: { applyOutputRoute(){} },
});
mock.module(new URL('../../src/player/transport.js', import.meta.url).href, {
  namedExports: { stop(){}, handleContextInterruption(){} },
});
mock.module(new URL('../../src/player/clock.js', import.meta.url).href, {
  namedExports: { drawSun(){} },
});

global.window = { AudioContext: function(){}, webkitAudioContext: function(){} };

const { satCurve, buildGraph, decodeAudioFile, routeSource, applyCharacter, applyWobbleRate, auditionStageAlone, auditionComparePure, releaseAudition, disconnectVinylChain, rebuildVinylChain } = await import('../../src/audio/engine.js');
const { S } = await import('../../src/state.js');
const { makeupGainFor } = await import('../../src/audio/level-match.js');
const { rotationHz, RPM_33, RPM_45 } = await import('../../src/record-art/format.js');

test('satCurve(0) is an identity curve with trim 1', () => {
  const { curve, trim } = satCurve(0);
  assert.equal(trim, 1);
  assert.equal(curve[0], -1);
  assert.equal(curve[curve.length - 1], 1);
  assert.ok(Math.abs(curve[Math.floor(curve.length / 2)]) < 1e-6);
});

// The asym*x² term is an intentional asymmetry (for even-harmonic
// coloration), so the curve overshoots [-1, 1] at the extremes — measured
// up to ~0.007 at amount=0.35 and ~0.056 at amount=1 with PL8 item 13's
// retuned k/asym/mix (the raw curve array, before satTrim brings the
// *trimmed* output back under 1 — this check is on the untrimmed array).
// That's a real property of the math, not float noise, so CURVE_EPS is
// sized to it rather than to double-precision rounding. EPS (below) stays
// tight for the exact-arithmetic float comparisons elsewhere in this file.
const CURVE_EPS = 0.06;
const EPS = 1e-6;
for (const amount of [0.35, 1]) {
  test(`satCurve(${amount}) stays within range (± a small, intentional overshoot), is monotonic, and trims below 1`, () => {
    const { curve, trim } = satCurve(amount);
    assert.ok(trim < 1);
    let prev = -Infinity;
    for (const v of curve) {
      assert.ok(v >= -1 - CURVE_EPS && v <= 1 + CURVE_EPS, `curve value ${v} out of [-1-CURVE_EPS, 1+CURVE_EPS]`);
      assert.ok(v >= prev, 'curve must be monotonically increasing');
      prev = v;
    }
  });
}

class FakeParam {
  constructor(value) { this.value = value; this.lastTarget = null; }
  setTargetAtTime(target) { this.lastTarget = target; }
}

class FakeNode {
  constructor(name) { this.name = name; this.connections = []; }
  connect(dest) { this.connections.push(dest); return dest; }
  disconnect() { this.connections = []; }
}

function makeFakeContext() {
  return {
    destination: new FakeNode('destination'),
    createDelay() { const n = new FakeNode('delay'); n.delayTime = new FakeParam(0); return n; },
    createOscillator() { const n = new FakeNode('oscillator'); n.frequency = new FakeParam(0); n.start = () => {}; return n; },
    createGain() { const n = new FakeNode('gain'); n.gain = new FakeParam(0); return n; },
    createWaveShaper() { const n = new FakeNode('waveshaper'); n.curve = null; n.oversample = ''; return n; },
    createBiquadFilter() { const n = new FakeNode('biquad'); n.type = ''; n.frequency = new FakeParam(0); n.Q = new FakeParam(0); n.gain = new FakeParam(0); return n; },
    createDynamicsCompressor() {
      const n = new FakeNode('compressor');
      n.knee = new FakeParam(0); n.attack = new FakeParam(0); n.release = new FakeParam(0);
      n.threshold = new FakeParam(0); n.ratio = new FakeParam(0);
      return n;
    },
    // AU7 (docs/16_AUDIO.md §6): mono/balance's own node shapes.
    createStereoPanner() { const n = new FakeNode('panner'); n.pan = new FakeParam(0); return n; },
    createChannelSplitter() { return new FakeNode('splitter'); },
    createChannelMerger() { return new FakeNode('merger'); },
  };
}

test('buildGraph wires pad -> wobble -> wobbleTilt -> sat -> satTrim -> dc -> tone -> comp -> makeup -> master -> out -> destination, in that order', async () => {
  const ctx = makeFakeContext();
  const n = await buildGraph(ctx);
  assert.ok(n.pad.connections.includes(n.wobble));
  // PL8 item 13: wobbleTilt is the always-on correction for wobble's own
  // fractional-delay interpolation loss -- see engine.js's own comment.
  assert.ok(n.wobble.connections.includes(n.wobbleTilt));
  assert.ok(n.wobbleTilt.connections.includes(n.sat));
  assert.ok(n.sat.connections.includes(n.satTrim));
  assert.ok(n.satTrim.connections.includes(n.dc));
  assert.ok(n.dc.connections.includes(n.tone));
  assert.ok(n.tone.connections.includes(n.comp));
  assert.ok(n.comp.connections.includes(n.makeup));
  assert.ok(n.makeup.connections.includes(n.master));
  // AU5 (docs/16_AUDIO.md §4): master now feeds a norm gain node (the
  // loudness-normalization insertion point AU3's own comment pre-planted)
  // before reaching the limiter/out.
  assert.ok(n.master.connections.includes(n.norm));
  // AU6 (docs/16_AUDIO.md §3): norm now feeds the EQ chain — preamp, the
  // two tilt shelves, the 10 graphic bands, then the 6 parametric slots —
  // before whatever used to come straight after norm.
  assert.ok(n.norm.connections.includes(n.eqPreamp));
  assert.ok(n.eqPreamp.connections.includes(n.eqTiltLow));
  assert.ok(n.eqTiltLow.connections.includes(n.eqTiltHigh));
  assert.ok(n.eqTiltHigh.connections.includes(n.eqGraphic[0]));
  for(let i = 0; i < n.eqGraphic.length - 1; i++) assert.ok(n.eqGraphic[i].connections.includes(n.eqGraphic[i+1]));
  assert.ok(n.eqGraphic[n.eqGraphic.length - 1].connections.includes(n.eqParametric[0]));
  for(let i = 0; i < n.eqParametric.length - 1; i++) assert.ok(n.eqParametric[i].connections.includes(n.eqParametric[i+1]));
  assert.equal(n.eqTail, n.eqParametric[n.eqParametric.length - 1]);
  // AU7 (docs/16_AUDIO.md §6): the EQ tail now feeds the mono/balance
  // crossfade — a StereoPannerNode for balance, then a splitter into four
  // always-wired gains (two "direct" passthrough, two "sum"/mono mix) back
  // into a merger, the same "flat when inactive" shape AU6's own EQ bypass
  // already established.
  assert.ok(n.eqTail.connections.includes(n.balance));
  assert.ok(n.balance.connections.includes(n.monoSplit));
  assert.ok(n.monoSplit.connections.includes(n.monoDirL));
  assert.ok(n.monoSplit.connections.includes(n.monoSumL));
  assert.ok(n.monoSplit.connections.includes(n.monoDirR));
  assert.ok(n.monoSplit.connections.includes(n.monoSumR));
  assert.ok(n.monoDirL.connections.includes(n.monoMerge));
  assert.ok(n.monoDirR.connections.includes(n.monoMerge));
  assert.ok(n.monoSumL.connections.includes(n.monoMerge));
  assert.ok(n.monoSumR.connections.includes(n.monoMerge));
  // No AudioWorklet on the fake context (no audioWorklet property), so
  // the limiter never loads and the mono merge connects straight to
  // deviceVolume — see AU3's own "a worklet that fails to load falls back
  // to an unlimited passthrough" fallback, the same shape scratch-
  // processor.js's own addModule() failure already has.
  assert.equal(n.limiter, null);
  // AU7 §6: "Volume slider on desktop only, after the limiter" — the one
  // new node past where the limiter would have sat.
  assert.ok(n.monoMerge.connections.includes(n.deviceVolume));
  assert.ok(n.deviceVolume.connections.includes(n.out));
  assert.ok(n.out.connections.includes(ctx.destination));
});

// PL5 item 6: in Pure, the Vinyl chain shouldn't just carry silence --
// it should be severed from the graph entirely (nothing left to render),
// then rebuilt (fresh oscillators; a stopped OscillatorNode can't restart)
// the moment Vinyl comes back.
test('disconnectVinylChain severs both ends of the chain and stops its oscillators; rebuildVinylChain restores it with fresh ones', async () => {
  const ctx = makeFakeContext();
  S.ctx = ctx;
  S.nodes = await buildGraph(ctx);
  const n = S.nodes;
  assert.ok(n.pad.connections.includes(n.wobble));
  assert.ok(n.makeup.connections.includes(n.master));
  const oldWowOsc = n.wowOsc, oldFlutOsc = n.flutOsc;
  oldWowOsc.stop = mock.fn();
  oldFlutOsc.stop = mock.fn();

  disconnectVinylChain();
  assert.equal(n.pad.connections.includes(n.wobble), false);
  assert.equal(n.makeup.connections.includes(n.master), false);
  assert.equal(oldWowOsc.stop.mock.calls.length, 1);
  assert.equal(oldFlutOsc.stop.mock.calls.length, 1);
  // calling it again while already idle is a no-op, not a double-stop
  disconnectVinylChain();
  assert.equal(oldWowOsc.stop.mock.calls.length, 1);

  rebuildVinylChain();
  assert.ok(n.pad.connections.includes(n.wobble));
  assert.ok(n.makeup.connections.includes(n.master));
  assert.notEqual(n.wowOsc, oldWowOsc);
  assert.notEqual(n.flutOsc, oldFlutOsc);
  assert.ok(n.wowOsc.connections.includes(n.wowAmt));
  assert.ok(n.wowAmt.connections.includes(n.wobble.delayTime));
});

// docs/15_SURFACE_NOISE.md §3 (needle-lift skipping): src now passes
// through a dedicated trackGain node first, not directly to wobble/master
// -- see engine.js's own routeSource()/buildGraph() entries for why (a
// skip needs to duck just the music, never the Surface Noise sounds that
// join the chain at wobble itself).
test('routeSource connects to master (via trackGain) in Pure mode', () => {
  S.mode = 'pure';
  S.nodes = { master: new FakeNode('master'), pad: new FakeNode('pad'), trackGain: new FakeNode('trackGain') };
  const src = new FakeNode('source');
  routeSource(src);
  assert.ok(src.connections.includes(S.nodes.trackGain));
  assert.ok(S.nodes.trackGain.connections.includes(S.nodes.master));
  assert.ok(!S.nodes.trackGain.connections.includes(S.nodes.pad));
});

// AU3 §2.3: the -3dB pad now sits in front of wobble in the Vinyl path —
// routeSource() connects trackGain to it, not straight to wobble.
test('routeSource connects to pad (via trackGain) in Vinyl mode', () => {
  S.mode = 'vinyl';
  S.nodes = { master: new FakeNode('master'), pad: new FakeNode('pad'), trackGain: new FakeNode('trackGain') };
  const src = new FakeNode('source');
  routeSource(src);
  assert.ok(src.connections.includes(S.nodes.trackGain));
  assert.ok(S.nodes.trackGain.connections.includes(S.nodes.pad));
  assert.ok(!S.nodes.trackGain.connections.includes(S.nodes.master));
});

// Day Arc v2 (DAY_ARC_BRIEF.md, PR 3): applyCharacter() now sources its
// drift from arc.js's effectiveCharAt() (warmth-based, §3.4) rather than
// drift.js's old DA2 anchor table — a fixture with `noon` set exactly 12h
// before "now" gives warmthAt() == 1 (solar midnight) exactly, the
// warmest/most-drifted point of the whole curve, so Full-intensity drift
// is nonzero if it weren't gated — this is what makes the Pure test below
// meaningful rather than vacuously true (warmthAt() falls back to a
// neutral, drift-free 0.5 only when S.sun.noon itself is missing).
const now = Date.now();
S.sun = { lat: 39.20, lon: -76.86, noon: new Date(now - 12 * 3600000), ok: true };

test('applyCharacter: Pure never applies drift, even at Full intensity and solar midnight (max warmth)', async () => {
  S.mode = 'pure';
  S.charDrift = 'full';
  S.char = { wow: 0.30, sat: 0.35, soft: 0.40, comp: 0.35, scratch: true };
  S.ctx = { currentTime: 0 };
  S.nodes = await buildGraph(makeFakeContext());
  applyCharacter();
  // undrifted: soft 0.40 -> tone gain -2*0.40; drifted (warmth=1, Full)
  // would instead be soft 0.67 -> -1.34 (§3.4: soft +0.27 at Full), so this
  // also confirms the gate actually does something, not just that nothing
  // threw.
  assert.equal(S.nodes.tone.gain.lastTarget, -2 * 0.40);
  assert.equal(S.nodes.comp.threshold.lastTarget, -6 - 18 * 0.35);
  // AU3 §2.3: makeup now comes from the derived level-match table, keyed
  // on comp alone (bus compression never drifts, so this is unaffected
  // by Pure vs. Vinyl or by drift intensity) — not the old `1+0.4*comp`.
  assert.equal(S.nodes.makeup.gain.lastTarget, makeupGainFor({ comp: 0.35 }));
});

test('applyCharacter: Vinyl applies the warmth-based drift at Full intensity', async () => {
  S.mode = 'vinyl';
  S.charDrift = 'full';
  S.char = { wow: 0.30, sat: 0.35, soft: 0.40, comp: 0.35, scratch: true };
  S.ctx = { currentTime: 0 };
  S.nodes = await buildGraph(makeFakeContext());
  applyCharacter();
  // warmth=1, Full (§3.4's own table): soft +0.27, comp +0 ("unchanged" —
  // deliberately not drifted, unlike DA2's old anchor table) — an
  // epsilon-tolerant compare, same EPS as satCurve's own above, for the
  // same float-ULP reason as before.
  assert.ok(Math.abs(S.nodes.tone.gain.lastTarget - (-2 * 0.67)) < EPS);
  assert.equal(S.nodes.comp.threshold.lastTarget, -6 - 18 * 0.35, 'bus compression never drifts (§3.4)');
  assert.equal(S.nodes.makeup.gain.lastTarget, makeupGainFor({ comp: 0.35 }), 'makeup follows comp alone, which never drifts');
});

test('applyCharacter: Vinyl with intensity off matches the user\'s own raw sliders, same as Pure', async () => {
  S.mode = 'vinyl';
  S.charDrift = 'off';
  S.char = { wow: 0.30, sat: 0.35, soft: 0.40, comp: 0.35, scratch: true };
  S.ctx = { currentTime: 0 };
  S.nodes = await buildGraph(makeFakeContext());
  applyCharacter();
  assert.equal(S.nodes.tone.gain.lastTarget, -2 * 0.40);
  assert.equal(S.nodes.comp.threshold.lastTarget, -6 - 18 * 0.35);
  assert.equal(S.nodes.makeup.gain.lastTarget, makeupGainFor({ comp: 0.35 }));
});

// AU9 (docs/16_AUDIO.md §5): "real 45s get more groove speed and more
// room on the disc... scale softening ×0.7, saturation ×0.8" — Vinyl
// only, and only sat/soft (comp/wow untouched).
test('applyCharacter: a 45 scales softening and saturation down from a 33⅓', async () => {
  S.mode = 'vinyl';
  S.charDrift = 'off';
  S.char = { wow: 0.30, sat: 0.35, soft: 0.40, comp: 0.35, scratch: true };
  S.ctx = { currentTime: 0 };
  S.recordFormat = { size: '12"', speed: RPM_33 };
  S.nodes = await buildGraph(makeFakeContext());
  applyCharacter();
  const toneAt33 = S.nodes.tone.gain.lastTarget;
  const trimAt33 = S.nodes.satTrim.gain.lastTarget;
  assert.equal(toneAt33, -2 * 0.40);

  S.recordFormat = { size: '7"', speed: RPM_45 };
  applyCharacter();
  assert.ok(Math.abs(S.nodes.tone.gain.lastTarget - (-2 * 0.40 * 0.7)) < EPS, 'softening scaled ×0.7');
  assert.notEqual(S.nodes.satTrim.gain.lastTarget, trimAt33, 'a different effective sat rebuilds the curve/trim');
  // comp/wow are untouched by the 45 scale
  assert.equal(S.nodes.comp.threshold.lastTarget, -6 - 18 * 0.35);
  assert.equal(S.nodes.wowAmt.gain.lastTarget, 0.00050 * 0.30);
  S.recordFormat = { size: '12"', speed: RPM_33 }; // leave state as every other test expects it
});

// AU9: the wow/flutter oscillator's own rotation frequency follows the
// record's rpm, via the shared rotationHz() helper — not a fixed 0.55.
test('buildGraph seeds the wow oscillator at the record\'s own rotation frequency', async () => {
  S.recordFormat = { size: '12"', speed: RPM_33 };
  S.rate = 1;
  S.nodes = await buildGraph(makeFakeContext());
  assert.ok(Math.abs(S.nodes.wowOsc.frequency.value - rotationHz(RPM_33, 1)) < 1e-9);

  S.recordFormat = { size: '7"', speed: RPM_45 };
  S.nodes = await buildGraph(makeFakeContext());
  assert.ok(Math.abs(S.nodes.wowOsc.frequency.value - rotationHz(RPM_45, 1)) < 1e-9);
  S.recordFormat = { size: '12"', speed: RPM_33 };
});

test('applyWobbleRate: follows the record\'s own rpm at a Sundown rate, within 1%', async () => {
  S.ctx = { currentTime: 0 };
  S.nodes = await buildGraph(makeFakeContext());
  S.recordFormat = { size: '12"', speed: RPM_33 };
  applyWobbleRate(0.8);
  assert.ok(Math.abs(S.nodes.wowOsc.frequency.lastTarget - rotationHz(RPM_33, 0.8)) / rotationHz(RPM_33, 0.8) < 0.01);

  S.recordFormat = { size: '7"', speed: RPM_45 };
  applyWobbleRate(0.8);
  assert.ok(Math.abs(S.nodes.wowOsc.frequency.lastTarget - rotationHz(RPM_45, 0.8)) / rotationHz(RPM_45, 0.8) < 0.01);
  S.recordFormat = { size: '12"', speed: RPM_33 };
});

// RF28 ("what am I hearing"): "Hear it alone" and "Hear it without Vinyl". Each
// is a parameter change on nodes the graph already has — no reconnect, no
// new node, no rebuild — so these fixtures just check that the *other*
// stages read as untouched while one is on, and that release restores
// exactly whatever applyCharacter() would currently set (never a stale
// snapshot from the moment it began).
async function freshAuditionFixture(){
  releaseAudition(); // clear any hold a previous test left in progress
  S.mode = 'vinyl';
  S.charDrift = 'off'; // no drift, so the "current" value is just S.char itself
  S.char = { wow: 0.30, sat: 0.35, soft: 0.40, comp: 0.35, scratch: true };
  S.ctx = { currentTime: 0 };
  S.nodes = await buildGraph(makeFakeContext());
  applyCharacter();
  return S.nodes;
}

test('auditionStageAlone("wow"): every other stage reads untouched, wow itself is left alone', async () => {
  const n = await freshAuditionFixture();
  auditionStageAlone('wow');
  assert.equal(n.sat.curve[0], -1, 'sat bypassed to an identity curve');
  assert.equal(n.satTrim.gain.lastTarget, 1);
  assert.equal(n.tone.gain.lastTarget, 0, 'top end bypassed to no change');
  assert.equal(n.comp.threshold.lastTarget, 0, 'squeeze bypassed to no reduction');
  assert.equal(n.comp.ratio.lastTarget, 1);
  assert.equal(n.makeup.gain.lastTarget, 1);
  // wow/flutter's own gains were never touched by the bypass call for
  // "wow" itself — still whatever applyCharacter() set a moment earlier.
  assert.equal(n.wowAmt.gain.lastTarget, 0.00050 * 0.30);
  assert.equal(n.flutAmt.gain.lastTarget, 0.000015 * 0.30);
});

test('auditionStageAlone("comp"): wow/sat/tone all bypass, squeeze is left alone', async () => {
  const n = await freshAuditionFixture();
  auditionStageAlone('comp');
  assert.equal(n.wowAmt.gain.lastTarget, 0);
  assert.equal(n.flutAmt.gain.lastTarget, 0);
  assert.equal(n.sat.curve[0], -1);
  assert.equal(n.tone.gain.lastTarget, 0);
  // squeeze's own params weren't touched by this call — still whatever
  // applyCharacter() set for comp=0.35 a moment earlier.
  assert.equal(n.comp.threshold.lastTarget, -6 - 18 * 0.35);
  assert.equal(n.comp.ratio.lastTarget, 1 + 3 * 0.35);
  assert.equal(n.makeup.gain.lastTarget, makeupGainFor({ comp: 0.35 }));
});

test('auditionComparePure: every stage bypasses at once', async () => {
  const n = await freshAuditionFixture();
  auditionComparePure();
  assert.equal(n.wowAmt.gain.lastTarget, 0);
  assert.equal(n.flutAmt.gain.lastTarget, 0);
  assert.equal(n.sat.curve[0], -1);
  assert.equal(n.tone.gain.lastTarget, 0);
  assert.equal(n.comp.threshold.lastTarget, 0);
  assert.equal(n.comp.ratio.lastTarget, 1);
  assert.equal(n.makeup.gain.lastTarget, 1);
});

test('applyCharacter no-ops while an audition hold is in progress', async () => {
  const n = await freshAuditionFixture();
  auditionStageAlone('wow');
  S.char.soft = 0.9; // a slider dragged mid-hold
  applyCharacter(); // e.g. the ~30s drift recompute timer firing mid-hold
  assert.equal(n.tone.gain.lastTarget, 0, 'still bypassed — applyCharacter() must not have run');
});

test('releaseAudition: restores every stage from current S.char, not a stale snapshot', async () => {
  const n = await freshAuditionFixture();
  auditionStageAlone('wow');
  S.char.soft = 0.9; // changed while held
  releaseAudition();
  assert.equal(n.tone.gain.lastTarget, -2 * 0.9, 'restored from the current slider value, not the one at hold-start');
});

test('an audition says whether there was anything to change, so its button never lights for nothing', async () => {
  await freshAuditionFixture();
  assert.equal(auditionStageAlone('wow'), true);
  assert.equal(auditionComparePure(), true);
  releaseAudition();
  const nodes = S.nodes;
  S.nodes = null;   // nothing has played yet
  assert.equal(auditionStageAlone('wow'), false);
  assert.equal(auditionComparePure(), false);
  S.nodes = nodes;
});

test('releaseAudition is a no-op when nothing is being audition-held', async () => {
  const n = await freshAuditionFixture();
  n.tone.gain.lastTarget = 'sentinel';
  releaseAudition();
  assert.equal(n.tone.gain.lastTarget, 'sentinel');
});

// A song is read from its file while the sound is asleep: iOS leaves
// resume() pending then, until a tap (docs/75_ZIP_IMPORT.md, ZI3).
test('decodeAudioFile never waits for the live context to be running', async () => {
  const seen = [];
  globalThis.OfflineAudioContext = class { constructor(_ch, _len, rate){ seen.push(rate); } async decodeAudioData(raw){ return { raw }; } };
  S.ctx = { sampleRate: 44100, state: 'interrupted', resume: () => new Promise(() => {}) };
  const out = await Promise.race([decodeAudioFile('song'), new Promise(r => setTimeout(() => r('stuck'), 50))]);
  assert.deepEqual([out, seen], [{ raw: 'song' }, [44100]]);
  delete globalThis.OfflineAudioContext;
});
