import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHELF_FINISHES } from '../../src/profile/shelf-finish.js';
import { serializePrefs, parsePrefs, rememberUnknownPrefsKeys } from '../../src/storage/prefs.js';

function fakeS(overrides = {}){
  return Object.assign({
    mode: 'vinyl', target: 0.80, pace: 'window',
    char: { wow: 0.30, sat: 0.35, soft: 0.40, comp: 0.35, scratch: true },
    shuffle: false, repeat: 'off', auto: true, sleevePullEnabled: true, librarySort: 'artist',
    bgAudio: false, launchIntro: true,
    libraryLayout: 'crate', crateGroup: 'az', crateAnchor: 'some-anchor', crateHidden: ['new', 'colour'], albumSides: false,
    sealedRecords: true, playInFullPlayer: true, libraryRoomColour: true, connectedView: 'albums',
    shareStyle: 'room', shareFormatByCard: { nowPlaying: 'story', crate: 'square' },
    theme: 'auto',
    charDrift: 'subtle',
    slipmatCustom: false, slipmatWordmark: true, slipmatDim: true,
    paperLabelOnLossy: false,
    surfaceNoise: 'subtle', surfaceNoiseUnderMusic: false,
    autoFlip: true,
    nightPitch: 'slowed',
    sundownExplained: false,
    stopAtTurns: false,
    loudnessMode: 'auto',
    eq: { enabled: false, mode: 'graphic', tilt: 0, graphicBands: [0,0,0,0,0,0,0,0,0,0], parametricBands: [], autoPreamp: true, preampDb: 0, savedPresets: {} },
    mono: false, balance: 0, deviceVolume: 1,
    zoetropesEnabled: true,
    largerText: false,
    seasonalSky: true,
    showWear: true,
    shelfFinish: 'walnut',
    shelfWood: 'oak',
    liveSky: false,
    turntable: 'standard',
    lastLaunchAt: 1234567890,
  }, overrides);
}

test('round trip: parsePrefs(serializePrefs(S)) returns every field with the same value', () => {
  const S = fakeS();
  const parsed = parsePrefs(serializePrefs(S));
  assert.deepEqual(parsed, {
    mode: S.mode, target: S.target, pace: S.pace, char: S.char,
    shuffle: S.shuffle, repeat: S.repeat, auto: S.auto, sleevePullEnabled: S.sleevePullEnabled, librarySort: S.librarySort,
    bgAudio: S.bgAudio, launchIntro: S.launchIntro,
    libraryLayout: S.libraryLayout, crateGroup: S.crateGroup, crateAnchor: S.crateAnchor, crateHidden: S.crateHidden, albumSides: S.albumSides,
    sealedRecords: S.sealedRecords, playInFullPlayer: S.playInFullPlayer, libraryRoomColour: S.libraryRoomColour, connectedView: S.connectedView,
    shareStyle: S.shareStyle, shareFormatByCard: S.shareFormatByCard,
    theme: S.theme,
    charDrift: S.charDrift,
    slipmatCustom: S.slipmatCustom, slipmatWordmark: S.slipmatWordmark, slipmatDim: S.slipmatDim,
    paperLabelOnLossy: S.paperLabelOnLossy,
    surfaceNoise: S.surfaceNoise, surfaceNoiseUnderMusic: S.surfaceNoiseUnderMusic,
    autoFlip: S.autoFlip,
    nightPitch: S.nightPitch,
    sundownExplained: S.sundownExplained,
    stopAtTurns: S.stopAtTurns,
    loudnessMode: S.loudnessMode,
    eq: S.eq,
    mono: S.mono, balance: S.balance, deviceVolume: S.deviceVolume,
    zoetropesEnabled: S.zoetropesEnabled,
    largerText: S.largerText,
    seasonalSky: S.seasonalSky,
    showWear: S.showWear,
    shelfFinish: S.shelfFinish,
    shelfWood: S.shelfWood,
    liveSky: S.liveSky,
    turntable: S.turntable,
    lastLaunchAt: S.lastLaunchAt,
  });
});

// CR4 (docs/13_CRATE.md): crateGroup's third valid value, decade — same
// round-trip coverage as the pre-existing az/genre case above, just for
// the new one.
test('round trip: crateGroup "decade" survives (CR4)', () => {
  const parsed = parsePrefs(serializePrefs(fakeS({ crateGroup: 'decade' })));
  assert.equal(parsed.crateGroup, 'decade');
});

// CL6 (docs/68_CRATE_IDEAS.md): Colour order is a fifth value
test('round trip: crateGroup "colour" survives (CL6)', () => {
  const parsed = parsePrefs(serializePrefs(fakeS({ crateGroup: 'colour' })));
  assert.equal(parsed.crateGroup, 'colour');
});

// CL1 (docs/68_CRATE_IDEAS.md): the Label sort is a fourth value
test('round trip: crateGroup "label" survives (CL1)', () => {
  const parsed = parsePrefs(serializePrefs(fakeS({ crateGroup: 'label' })));
  assert.equal(parsed.crateGroup, 'label');
});

test('round trip: the slipmat flags survive with non-default values (CEREMONY §6)', () => {
  const parsed = parsePrefs(serializePrefs(fakeS({ slipmatCustom: true, slipmatWordmark: false, slipmatDim: false })));
  assert.equal(parsed.slipmatCustom, true);
  assert.equal(parsed.slipmatWordmark, false);
  assert.equal(parsed.slipmatDim, false);
});

test('old saved data: no slipmat fields (saved before CEREMONY §6) leaves them out, so felt stays the default', () => {
  const raw = serializePrefs(fakeS());
  delete raw.slipmatCustom; delete raw.slipmatWordmark; delete raw.slipmatDim;
  const parsed = parsePrefs(raw);
  assert.equal('slipmatCustom' in parsed, false);
  assert.equal('slipmatWordmark' in parsed, false);
  assert.equal('slipmatDim' in parsed, false);
});

test('bad values are ignored: non-boolean slipmat flags', () => {
  const parsed = parsePrefs({ slipmatCustom: 'yes', slipmatWordmark: 1, slipmatDim: null });
  assert.deepEqual(parsed, {});
});

// "Decided" (docs/13_CRATE.md, CR7): the paper-label switch.
test('round trip: paperLabelOnLossy survives when on', () => {
  const parsed = parsePrefs(serializePrefs(fakeS({ paperLabelOnLossy: true })));
  assert.equal(parsed.paperLabelOnLossy, true);
});

test('old saved data: no paperLabelOnLossy field (saved before CR7) leaves it out, so amber stays the default', () => {
  const raw = serializePrefs(fakeS());
  delete raw.paperLabelOnLossy;
  const parsed = parsePrefs(raw);
  assert.equal('paperLabelOnLossy' in parsed, false);
});

test('bad values are ignored: non-boolean paperLabelOnLossy', () => {
  const parsed = parsePrefs({ paperLabelOnLossy: 'yes' });
  assert.deepEqual(parsed, {});
});

test('round trip: theme survives as light and as dark, not just the default auto', () => {
  const lightParsed = parsePrefs(serializePrefs(fakeS({ theme: 'light' })));
  assert.equal(lightParsed.theme, 'light');
  const darkParsed = parsePrefs(serializePrefs(fakeS({ theme: 'dark' })));
  assert.equal(darkParsed.theme, 'dark');
});

// DA4 (docs/DAY_ARC.md): the fourth theme value, same enum, no new field.
test('round trip: theme survives as nychthemeron', () => {
  const parsed = parsePrefs(serializePrefs(fakeS({ theme: 'nychthemeron' })));
  assert.equal(parsed.theme, 'nychthemeron');
});

// D2 (docs/DESKTOP_LAYOUT.md): a saved object without `theme` at all (every
// device before D2) loads as if it had been Auto — the doc's own default
// for that open question, applied the same way scratch's missing-means-On
// default already is above.
test('old saved data: no theme (saved before D2) leaves it out, so the default (Auto) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.theme;
  const parsed = parsePrefs(raw);
  assert.equal('theme' in parsed, false);
});

test('round trip: charDrift survives as off and as full, not just the default subtle', () => {
  const offParsed = parsePrefs(serializePrefs(fakeS({ charDrift: 'off' })));
  assert.equal(offParsed.charDrift, 'off');
  const fullParsed = parsePrefs(serializePrefs(fakeS({ charDrift: 'full' })));
  assert.equal(fullParsed.charDrift, 'full');
});

// DA2 (docs/DAY_ARC.md): a saved object without `charDrift` at all (every
// device before DA2) loads as if it had been Subtle — the doc's own
// stated default, applied the same way theme's own D2 default already is.
test('old saved data: no charDrift (saved before DA2) leaves it out, so the default (Subtle) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.charDrift;
  const parsed = parsePrefs(raw);
  assert.equal('charDrift' in parsed, false);
});

test('bad values are ignored: an unlisted charDrift value is ignored', () => {
  const parsed = parsePrefs({ charDrift: 'maximum' });
  assert.deepEqual(parsed, {});
});

test('round trip: shuffle true and repeat non-off also survive (falsy-looking values are real values here)', () => {
  const S = fakeS({ shuffle: true, repeat: 'all' });
  const parsed = parsePrefs(serializePrefs(S));
  assert.equal(parsed.shuffle, true);
  assert.equal(parsed.repeat, 'all');
});

test('old saved data: no char.scratch (saved before F2) leaves it out, so the default (On) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.char.scratch; // simulates a prefs object saved before F2 existed
  const parsed = parsePrefs(raw);
  assert.equal(parsed.char.scratch, undefined);
  assert.equal(parsed.char.wow, 0.30); // the rest of char still comes through
});

test('old saved data: missing newer fields (shareStyle, playInFullPlayer) are left out, nothing throws', () => {
  const raw = serializePrefs(fakeS());
  delete raw.shareStyle;
  delete raw.playInFullPlayer;
  const parsed = parsePrefs(raw);
  assert.equal('shareStyle' in parsed, false);
  assert.equal('playInFullPlayer' in parsed, false);
  // the rest of the object is unaffected
  assert.equal(parsed.mode, 'vinyl');
});

test('old saved data: a prefs object with only a handful of fields (a very early save) loads without throwing', () => {
  const parsed = parsePrefs({ mode: 'pure', target: 0.75 });
  assert.deepEqual(parsed, { mode: 'pure', target: 0.75 });
});

test('bad values are ignored: wrong types for scalar fields', () => {
  const parsed = parsePrefs({
    target: '0.8',       // string, not a number
    auto: 'yes',         // string, not a boolean
    sleevePullEnabled: 1, // number, not a boolean
    bgAudio: null,
    launchIntro: 0,
  });
  assert.deepEqual(parsed, {});
});

test('bad values are ignored: unlisted enum values', () => {
  const parsed = parsePrefs({
    libraryLayout: 'grid',
    crateGroup: 'genre-but-misspelled',
    shareStyle: 'neon',
  });
  assert.deepEqual(parsed, {});
});

// SH1 (docs/18_SHARE.md): shareFormatByCard is now a per-card object, not a
// single enum -- a bad card value is dropped, a good one survives, and a
// not-even-an-object value drops the whole field.
test('bad values are ignored: shareFormatByCard with an unlisted per-card value', () => {
  const parsed = parsePrefs({
    shareFormatByCard: { nowPlaying: 'widescreen', crate: 'square' },
  });
  assert.deepEqual(parsed, { shareFormatByCard: { crate: 'square' } });
});

test('shareFormatByCard: the season video keeps its own choice, apart from the old season card\'s', () => {
  assert.deepEqual(parsePrefs({ shareFormatByCard: { season: 'square', seasonVideo: 'story', yearVideo: 'square' } }), { shareFormatByCard: { season: 'square', seasonVideo: 'story', yearVideo: 'square' } });
});

test('bad values are ignored: shareFormatByCard not an object at all', () => {
  const parsed = parsePrefs({ shareFormatByCard: 'square' });
  assert.deepEqual(parsed, {});
});

// WS4 (docs/33_WALL_AND_LABELS.md): the share sheet dropped the portrait
// format chip -- a value saved before that change lands on Square, the
// nearer of the two, rather than being dropped outright.
test('shareFormatByCard: a previously-saved "portrait" value maps to Square', () => {
  const parsed = parsePrefs({
    shareFormatByCard: { nowPlaying: 'portrait', crate: 'story' },
  });
  assert.deepEqual(parsed, { shareFormatByCard: { nowPlaying: 'square', crate: 'story' } });
});

// docs/DESKTOP_LAYOUT.md's own required test case, almost verbatim: "an
// unlisted value such as 'sepia' is ignored."
test('bad values are ignored: an unlisted theme value (e.g. "sepia") is ignored', () => {
  const parsed = parsePrefs({ theme: 'sepia' });
  assert.deepEqual(parsed, {});
});

test('bad values are ignored: non-numeric char sliders and a non-boolean scratch', () => {
  const parsed = parsePrefs({ char: { wow: '30', sat: 35, soft: null, comp: undefined, scratch: 'on' } });
  assert.deepEqual(parsed, { char: { sat: 35 } });
});

test('bad values are ignored: char present but entirely invalid is left out altogether', () => {
  const parsed = parsePrefs({ char: { wow: '30' }, mode: 'vinyl' });
  assert.equal('char' in parsed, false);
  assert.equal(parsed.mode, 'vinyl');
});

test('unknown fields are dropped', () => {
  const parsed = parsePrefs({ mode: 'vinyl', somethingThatDoesNotExist: 'whatever', char: { wow: 0.5, aFutureSlider: 99 } });
  assert.deepEqual(parsed, { mode: 'vinyl', char: { wow: 0.5 } });
});

test('null and undefined input are handled without throwing', () => {
  assert.deepEqual(parsePrefs(null), {});
  assert.deepEqual(parsePrefs(undefined), {});
});

// ---- RF17 (docs/12_REFINE.md, point 4): forward compatibility ----
// An old-version client must round-trip a pref key it doesn't recognize at
// all, untouched -- not silently drop it the moment it re-saves its own
// prefs. rememberUnknownPrefsKeys() is what sync/backup.js's
// applyPrefsPatch() calls on every pull, before parsePrefs() itself ever
// sees the merged object; serializePrefs() then echoes whatever's unknown
// back on every subsequent local save, verbatim, until a build that does
// understand the key changes it for real.
test('RF17: an old-version client round-trips a new pref untouched', () => {
  const S = fakeS();
  // a newer device's own pull brought back a pref key this build has never
  // heard of (e.g. a future setting) -- applyPrefsPatch() would call this
  // before ever calling parsePrefs()
  rememberUnknownPrefsKeys({ mode: 'vinyl', aFutureSetting: { deep: true } });
  const saved = serializePrefs(S);
  // every known field is still written normally...
  assert.equal(saved.mode, S.mode);
  assert.equal(saved.target, S.target);
  // ...and the unrecognized key is echoed back verbatim, not dropped
  assert.deepEqual(saved.aFutureSetting, { deep: true });
  // parsePrefs (reading it back into *this* build's own S) still drops it,
  // same as any other field this build doesn't understand -- it's
  // serializePrefs's echo, not parsePrefs's filtering, that keeps it alive
  // across a save/reload on an old build
  const parsed = parsePrefs(saved);
  assert.equal('aFutureSetting' in parsed, false);
  assert.equal(parsed.mode, 'vinyl');
  // reset the module-private cache so later tests in this file aren't
  // affected by this one's leftover state
  rememberUnknownPrefsKeys({});
});

test('pace, librarySort and crateAnchor are truthy-checked only, same as applyPrefs has always done', () => {
  assert.deepEqual(parsePrefs({ pace: 'moment' }), { pace: 'moment' });
  assert.deepEqual(parsePrefs({ pace: '' }), {});
  assert.deepEqual(parsePrefs({ librarySort: 'title' }), { librarySort: 'title' });
  assert.deepEqual(parsePrefs({ crateAnchor: 'abc' }), { crateAnchor: 'abc' });
});

// docs/15_SURFACE_NOISE.md §1: a saved object without these (every device
// before this feature) loads as the stated defaults -- Subtle, Normal and
// the under-the-music bed off -- the same "missing means the default"
// shape charDrift's own DA2 addition already established above.
test('round trip: surfaceNoise/surfaceNoiseUnderMusic survive every valid value', () => {
  const p1 = parsePrefs(serializePrefs(fakeS({ surfaceNoise: 'off', surfaceNoiseUnderMusic: true })));
  assert.equal(p1.surfaceNoise, 'off');
  assert.equal(p1.surfaceNoiseUnderMusic, true);
  const p2 = parsePrefs(serializePrefs(fakeS({ surfaceNoise: 'well-loved' })));
  assert.equal(p2.surfaceNoise, 'well-loved');
});

test('old saved data: no surfaceNoise/surfaceNoiseUnderMusic field at all leaves them out, so the defaults stay in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.surfaceNoise; delete raw.surfaceNoiseUnderMusic;
  const parsed = parsePrefs(raw);
  assert.equal('surfaceNoise' in parsed, false);
  assert.equal('surfaceNoiseUnderMusic' in parsed, false);
});

// GS5 (docs/30_GROOVES_AND_SHELF.md): runoutLength itself is gone -- a
// saved object from before this PR still carries the old field, and
// parsePrefs now just ignores it rather than reading it back into S.
test('old runoutLength value is ignored, never resurfacing as a live field', () => {
  const parsed = parsePrefs({ surfaceNoise: 'subtle', runoutLength: 'short', surfaceNoiseUnderMusic: false });
  assert.equal('runoutLength' in parsed, false);
});

test('bad values are ignored: an unlisted surfaceNoise value, a non-boolean surfaceNoiseUnderMusic', () => {
  const parsed = parsePrefs({ surfaceNoise: 'deafening', surfaceNoiseUnderMusic: 'yes' });
  assert.equal('surfaceNoise' in parsed, false);
  assert.equal('surfaceNoiseUnderMusic' in parsed, false);
});

// docs/15_SURFACE_NOISE.md §4: a saved object without this field (every
// device before this PR) loads as On -- the stated default and today's
// behavior -- the same "missing means the default" shape every setting
// above already follows.
test('round trip: autoFlip survives both On and Off', () => {
  const p1 = parsePrefs(serializePrefs(fakeS({ autoFlip: true })));
  assert.equal(p1.autoFlip, true);
  const p2 = parsePrefs(serializePrefs(fakeS({ autoFlip: false })));
  assert.equal(p2.autoFlip, false);
});

test('old saved data: no autoFlip field at all leaves it out, so the default (On) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.autoFlip;
  const parsed = parsePrefs(raw);
  assert.equal('autoFlip' in parsed, false);
});

test('bad values are ignored: a non-boolean autoFlip', () => {
  const parsed = parsePrefs({ autoFlip: 'on' });
  assert.equal('autoFlip' in parsed, false);
});

// GS6 (docs/30_GROOVES_AND_SHELF.md): a saved object without this (every
// device before this PR) loads as 'slowed' -- the stated default and
// today's behavior -- same "missing means the default" shape as autoFlip.
test('round trip: nightPitch survives both Slowed and Keep pitch', () => {
  const p1 = parsePrefs(serializePrefs(fakeS({ nightPitch: 'slowed' })));
  assert.equal(p1.nightPitch, 'slowed');
  const p2 = parsePrefs(serializePrefs(fakeS({ nightPitch: 'true' })));
  assert.equal(p2.nightPitch, 'true');
});

test('old saved data: no nightPitch field at all leaves it out, so the default (Slowed) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.nightPitch;
  const parsed = parsePrefs(raw);
  assert.equal('nightPitch' in parsed, false);
});

test('bad values are ignored: a nightPitch outside Slowed/Keep pitch', () => {
  const parsed = parsePrefs({ nightPitch: 'kept' });
  assert.equal('nightPitch' in parsed, false);
});

// BD6 (docs/38_BEFORE_THE_DOMAIN.md): a saved object without this (every
// device before this PR) loads as false, the stated default.
test('round trip: sundownExplained survives both true and false', () => {
  const p1 = parsePrefs(serializePrefs(fakeS({ sundownExplained: true })));
  assert.equal(p1.sundownExplained, true);
  const p2 = parsePrefs(serializePrefs(fakeS({ sundownExplained: false })));
  assert.equal(p2.sundownExplained, false);
});

test('old saved data: no sundownExplained field at all leaves it out, so the default (false) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.sundownExplained;
  const parsed = parsePrefs(raw);
  assert.equal('sundownExplained' in parsed, false);
});

test('bad values are ignored: a non-boolean sundownExplained', () => {
  const parsed = parsePrefs({ sundownExplained: 'yes' });
  assert.equal('sundownExplained' in parsed, false);
});

// RW3 (docs/23_RHYTHM_AND_WEAR.md): a saved object without this (every
// device before this PR) loads as off -- the stated default.
test('round trip: stopAtTurns survives both On and Off', () => {
  const p1 = parsePrefs(serializePrefs(fakeS({ stopAtTurns: true })));
  assert.equal(p1.stopAtTurns, true);
  const p2 = parsePrefs(serializePrefs(fakeS({ stopAtTurns: false })));
  assert.equal(p2.stopAtTurns, false);
});

test('old saved data: no stopAtTurns field at all leaves it out, so the default (Off) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.stopAtTurns;
  const parsed = parsePrefs(raw);
  assert.equal('stopAtTurns' in parsed, false);
});

test('bad values are ignored: a non-boolean stopAtTurns', () => {
  const parsed = parsePrefs({ stopAtTurns: 'on' });
  assert.equal('stopAtTurns' in parsed, false);
});

// RW6 (docs/23_RHYTHM_AND_WEAR.md): a saved object without this (every
// device before this PR) loads as on -- the stated default.
test('round trip: seasonalSky survives both On and Off', () => {
  const p1 = parsePrefs(serializePrefs(fakeS({ seasonalSky: true })));
  assert.equal(p1.seasonalSky, true);
  const p2 = parsePrefs(serializePrefs(fakeS({ seasonalSky: false })));
  assert.equal(p2.seasonalSky, false);
});

test('old saved data: no seasonalSky field at all leaves it out, so the default (On) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.seasonalSky;
  const parsed = parsePrefs(raw);
  assert.equal('seasonalSky' in parsed, false);
});

test('bad values are ignored: a non-boolean seasonalSky', () => {
  const parsed = parsePrefs({ seasonalSky: 'on' });
  assert.equal('seasonalSky' in parsed, false);
});

// RW7 (docs/23_RHYTHM_AND_WEAR.md): a saved object without this (every
// device before this PR) loads as on -- the stated default.
test('round trip: showWear survives both On and Off', () => {
  const p1 = parsePrefs(serializePrefs(fakeS({ showWear: true })));
  assert.equal(p1.showWear, true);
  const p2 = parsePrefs(serializePrefs(fakeS({ showWear: false })));
  assert.equal(p2.showWear, false);
});

test('old saved data: no showWear field at all leaves it out, so the default (On) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.showWear;
  const parsed = parsePrefs(raw);
  assert.equal('showWear' in parsed, false);
});

test('bad values are ignored: a non-boolean showWear', () => {
  const parsed = parsePrefs({ showWear: 'on' });
  assert.equal('showWear' in parsed, false);
});

// AU5 (docs/16_AUDIO.md §4): a saved object without this field (every
// device before this PR) loads as Auto -- the stated default -- the same
// "missing means the default" shape every setting above already follows.
test('round trip: loudnessMode survives all four values', () => {
  for(const mode of ['off', 'track', 'album', 'auto']){
    const parsed = parsePrefs(serializePrefs(fakeS({ loudnessMode: mode })));
    assert.equal(parsed.loudnessMode, mode);
  }
});

test('old saved data: no loudnessMode field at all leaves it out, so the default (Auto) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.loudnessMode;
  const parsed = parsePrefs(raw);
  assert.equal('loudnessMode' in parsed, false);
});

test('bad values are ignored: an unrecognized loudnessMode', () => {
  const parsed = parsePrefs({ loudnessMode: 'max' });
  assert.equal('loudnessMode' in parsed, false);
});

// AU6 (docs/16_AUDIO.md §3): a saved object without this field (every
// device before this PR) loads off and flat -- the stated default.
test('round trip: eq survives with every field intact', () => {
  const eq = {
    enabled: true, mode: 'parametric', tilt: 3,
    // index 9 is the 16 kHz band (PL8 item 3: boosts up there cap at +6 dB),
    // so this fixture's own top band stays at the cap's own ceiling to still
    // round-trip exactly.
    graphicBands: [1,2,3,4,5,6,7,8,9,6],
    parametricBands: [{ type: 'peak', freq: 500, gainDb: 4, q: 0.9 }],
    autoPreamp: false, preampDb: -2,
    savedPresets: { 'my preset': { mode: 'graphic', tilt: 1, graphicBands: [0,0,0,0,0,0,0,0,0,1], parametricBands: [] } },
  };
  const parsed = parsePrefs(serializePrefs(fakeS({ eq })));
  assert.deepEqual(parsed.eq, eq);
});

test('old saved data: no eq field at all leaves it out, so the default (off, flat) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.eq;
  const parsed = parsePrefs(raw);
  assert.equal('eq' in parsed, false);
});

test('bad values in eq are clamped or dropped, never left to throw or escape their own range', () => {
  const parsed = parsePrefs({
    eq: {
      enabled: 'yes', mode: 'bogus', tilt: 999,
      graphicBands: [999, -999, 'nope'],
      parametricBands: [{ type: 'peak', freq: 50, gainDb: 999, q: 0.7 }, { type: 'nope' }],
      autoPreamp: 1, preampDb: 999,
      savedPresets: { ok: { tilt: 999, graphicBands: [999] }, bad: 'nope' },
    },
  });
  // enabled/mode/autoPreamp all fail their own type/enum check, so none of
  // them appear in the cleaned object at all.
  assert.equal('enabled' in parsed.eq, false);
  assert.equal('mode' in parsed.eq, false);
  assert.equal('autoPreamp' in parsed.eq, false);
  assert.equal(parsed.eq.tilt, 6);
  assert.deepEqual(parsed.eq.graphicBands, [12, -12, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(parsed.eq.parametricBands.length, 1);
  assert.equal(parsed.eq.parametricBands[0].gainDb, 12);
  // PL8 item 1: manual preamp caps at 0 dB now, not +12.
  assert.equal(parsed.eq.preampDb, 0);
  assert.equal(parsed.eq.savedPresets.ok.tilt, 6);
  assert.deepEqual(parsed.eq.savedPresets.ok.graphicBands, [12,0,0,0,0,0,0,0,0,0]);
  assert.equal('bad' in parsed.eq.savedPresets, false);
});

test('an eq value that is not an object at all is simply left out', () => {
  const parsed = parsePrefs({ eq: 'nope' });
  assert.equal('eq' in parsed, false);
});

// AU7 (docs/16_AUDIO.md §6): mono/balance/deviceVolume round-trip, old-data
// default and bad-value coverage, the same three-test shape loudnessMode's
// own entries above already establish.
test('round trip: mono/balance/deviceVolume survive non-default values', () => {
  const parsed = parsePrefs(serializePrefs(fakeS({ mono: true, balance: -0.6, deviceVolume: 0.4 })));
  assert.equal(parsed.mono, true);
  assert.equal(parsed.balance, -0.6);
  assert.equal(parsed.deviceVolume, 0.4);
});

test('old saved data: no mono/balance/deviceVolume fields at all leave them out, so the defaults (off, centered, full) stay in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.mono; delete raw.balance; delete raw.deviceVolume;
  const parsed = parsePrefs(raw);
  assert.equal('mono' in parsed, false);
  assert.equal('balance' in parsed, false);
  assert.equal('deviceVolume' in parsed, false);
});

test('bad values are ignored: a non-boolean mono, an out-of-range balance/deviceVolume', () => {
  const parsed = parsePrefs({ mono: 'yes', balance: 5, deviceVolume: -2 });
  assert.equal('mono' in parsed, false);
  // balance/deviceVolume are clamped rather than dropped, the same
  // defensive posture engine.js's own clampBalance/clampDeviceVolume use —
  // a malformed-but-numeric saved value can never read back as something
  // the UI itself could never reach.
  assert.equal(parsed.balance, 1);
  assert.equal(parsed.deviceVolume, 0);
});

// Follow-up to PRESSINGS_110 PR7 (Ken, 2026-10-26, "an option in the
// settings to turn off zoetropes earned"): round-trip, old-data default and
// bad-value coverage, the same three-test shape every other boolean toggle
// in this file already establishes.
test('round trip: zoetropesEnabled survives a non-default value', () => {
  const parsed = parsePrefs(serializePrefs(fakeS({ zoetropesEnabled: false })));
  assert.equal(parsed.zoetropesEnabled, false);
});

test('old saved data: no zoetropesEnabled field at all leaves it out, so the default (on) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.zoetropesEnabled;
  const parsed = parsePrefs(raw);
  assert.equal('zoetropesEnabled' in parsed, false);
});

// FR1 (docs/51_FREE.md): Deluxe is gone. Nothing writes it any more, and
// an old saved value is ignored rather than applied.
test('deluxe is no longer saved', () => {
  assert.equal('deluxe' in serializePrefs(fakeS()), false);
});

// LA1 (docs/36A_LIBRARY_AND_LAUNCH.md): lastLaunchAt round-trip, old-data
// default and bad-value coverage, the same three-test shape every other
// field in this file already establishes. Device-only (stripped from the
// uploaded backup copy in src/sync/backup.js, not here -- same as theme/
// deviceVolume) doesn't change how it round-trips through a *local* save.
test('round trip: lastLaunchAt survives a non-default value', () => {
  const parsed = parsePrefs(serializePrefs(fakeS({ lastLaunchAt: 1700000000000 })));
  assert.equal(parsed.lastLaunchAt, 1700000000000);
});

test('old saved data: no lastLaunchAt field at all leaves it out, so the default (null, "never") stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.lastLaunchAt;
  const parsed = parsePrefs(raw);
  assert.equal('lastLaunchAt' in parsed, false);
});

test('bad values are ignored: a non-numeric lastLaunchAt', () => {
  const parsed = parsePrefs({ lastLaunchAt: 'yesterday' });
  assert.equal('lastLaunchAt' in parsed, false);
});

test('an old synced deluxe value is dropped, not echoed back', () => {
  rememberUnknownPrefsKeys({ deluxe: true });
  assert.equal('deluxe' in serializePrefs(fakeS()), false);
  rememberUnknownPrefsKeys({});
});

test('old saved data: a deluxe field from before is ignored', () => {
  const raw = serializePrefs(fakeS());
  raw.deluxe = true;
  const parsed = parsePrefs(raw);
  assert.equal('deluxe' in parsed, false);
});

// ST3 (docs/32_SHELF_AND_TURNTABLES.md): the shelf finish -- same
// three-test shape as every other saved enum in this file (theme, pace).
test('round trip: shelfFinish survives every room there is, the city rooms included', () => {
  assert.ok(SHELF_FINISHES.length > 7);
  for(const { id: v } of SHELF_FINISHES){
    const parsed = parsePrefs(serializePrefs(fakeS({ shelfFinish: v })));
    assert.equal(parsed.shelfFinish, v);
  }
});

test('old saved data: no shelfFinish field at all leaves it out, so the default (walnut) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.shelfFinish;
  const parsed = parsePrefs(raw);
  assert.equal('shelfFinish' in parsed, false);
});

test('bad value: an unrecognized shelfFinish is dropped, so the default stays in place', () => {
  const raw = serializePrefs(fakeS());
  raw.shelfFinish = 'mahogany';
  const parsed = parsePrefs(raw);
  assert.equal('shelfFinish' in parsed, false);
});

// PS10 (docs/50_PROFILE_SIDES.md): the shelf wood -- same three-test shape
// as shelfFinish above.
test('round trip: shelfWood survives each of its three valid values', () => {
  for(const v of ['maple', 'oak', 'walnut']){
    const parsed = parsePrefs(serializePrefs(fakeS({ shelfWood: v })));
    assert.equal(parsed.shelfWood, v);
  }
});

test('old saved data: no shelfWood field at all leaves it out, so the default (oak) stays in place', () => {
  const raw = serializePrefs(fakeS({ shelfWood: 'maple' }));
  delete raw.shelfWood;
  const parsed = parsePrefs(raw);
  assert.equal('shelfWood' in parsed, false);
});

test('bad value: an unrecognized shelfWood is dropped, so the default stays in place', () => {
  const raw = serializePrefs(fakeS({ shelfWood: 'maple' }));
  raw.shelfWood = 'mahogany';
  const parsed = parsePrefs(raw);
  assert.equal('shelfWood' in parsed, false);
});

// ST4 (docs/32_SHELF_AND_TURNTABLES.md): the selected turntable -- same
// three-test shape as shelfFinish above.
test('round trip: turntable survives each of its eleven valid values', () => {
  for(const v of ['standard', 'console', 'linear', 'deck', 'clear', 'broadcast', 'upright', 'radiogram', 'slate', 'lathe', 'horn']){
    const parsed = parsePrefs(serializePrefs(fakeS({ turntable: v })));
    assert.equal(parsed.turntable, v);
  }
});

// BD8 (docs/38_BEFORE_THE_DOMAIN.md): a saved 'suitcase' from before this
// PR removed the model falls through to the default, same as any other
// unrecognized value -- not a special case of its own.
test('bad value: a saved suitcase turntable is dropped, so the default (standard) stays in place', () => {
  const raw = serializePrefs(fakeS());
  raw.turntable = 'suitcase';
  const parsed = parsePrefs(raw);
  assert.equal('turntable' in parsed, false);
});

test('old saved data: no turntable field at all leaves it out, so the default (standard) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.turntable;
  const parsed = parsePrefs(raw);
  assert.equal('turntable' in parsed, false);
});

test('bad value: an unrecognized turntable is dropped, so the default stays in place', () => {
  const raw = serializePrefs(fakeS());
  raw.turntable = 'jukebox';
  const parsed = parsePrefs(raw);
  assert.equal('turntable' in parsed, false);
});

test('bad values are ignored: a non-boolean zoetropesEnabled', () => {
  const parsed = parsePrefs({ zoetropesEnabled: 'yes' });
  assert.equal('zoetropesEnabled' in parsed, false);
});

// TY5 (docs/22_TYPE.md): the "Larger text" switch — same three-test shape
// as every other boolean toggle in this file.
test('round trip: largerText survives a non-default value', () => {
  const parsed = parsePrefs(serializePrefs(fakeS({ largerText: true })));
  assert.equal(parsed.largerText, true);
});

test('old saved data: no largerText field at all leaves it out, so the default (off) stays in place', () => {
  const raw = serializePrefs(fakeS());
  delete raw.largerText;
  const parsed = parsePrefs(raw);
  assert.equal('largerText' in parsed, false);
});

test('bad values are ignored: a non-boolean largerText', () => {
  const parsed = parsePrefs({ largerText: 'yes' });
  assert.equal('largerText' in parsed, false);
});

// WX2 (docs/53_WEATHER.md): Live sky's switch, off until turned on.
test('WX2: liveSky round-trips; missing or not a boolean leaves the default (off)', () => {
  assert.equal(parsePrefs(serializePrefs(fakeS({ liveSky: true }))).liveSky, true);
  const raw = serializePrefs(fakeS());
  delete raw.liveSky;
  assert.equal('liveSky' in parsePrefs(raw), false);
  assert.equal('liveSky' in parsePrefs({ liveSky: 'on' }), false);
});

test('LR3 (docs/54_LIBRARY_ROOM.md): the library Room colour switch is saved and read back, off included; anything else is left out', () => {
  assert.equal(parsePrefs(serializePrefs(fakeS({ libraryRoomColour: false }))).libraryRoomColour, false);
  assert.equal(parsePrefs(serializePrefs(fakeS({ libraryRoomColour: true }))).libraryRoomColour, true);
  const raw = serializePrefs(fakeS());
  raw.libraryRoomColour = 'yes';
  assert.equal('libraryRoomColour' in parsePrefs(raw), false);
  delete raw.libraryRoomColour;
  assert.equal('libraryRoomColour' in parsePrefs(raw), false);
});

test('docs/20_CONNECTED.md: the Connected shelf view is saved and read back; anything else is left out', () => {
  for(const v of ['albums', 'artists', 'labelmates'])
    assert.equal(parsePrefs(serializePrefs(fakeS({ connectedView: v }))).connectedView, v);
  const raw = serializePrefs(fakeS());
  raw.connectedView = 'people';
  assert.equal('connectedView' in parsePrefs(raw), false);
  delete raw.connectedView;
  assert.equal('connectedView' in parsePrefs(raw), false);
});

// SR1 (docs/56_SHARE_ROOM.md): Room replaced Night as the default share
// style, so a share style saved as Night loads as Room
test('old saved data: a Night share style loads as Room; an unknown one is left out', () => {
  assert.equal(parsePrefs({ shareStyle: 'night' }).shareStyle, 'room');
  assert.equal(parsePrefs({ shareStyle: 'paper' }).shareStyle, 'paper');
  assert.equal('shareStyle' in parsePrefs({ shareStyle: 'neon' }), false);
});

// TH5 (docs/71_THREADS.md): the Bins sheet's switched-off bins and orders.
test('crateHidden: only known keys survive, once each, and an old save without it keeps the default', () => {
  assert.deepEqual(parsePrefs({ crateHidden: ['new', 'az', 'new', 'nonsense', 'label'] }).crateHidden, ['new', 'label']);
  assert.equal(parsePrefs({}).crateHidden, undefined);
  assert.equal(parsePrefs({ crateHidden: 'new' }).crateHidden, undefined);
});
