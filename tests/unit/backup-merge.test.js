import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc, fromDocs, resolveIdentityKey, SCHEMA_VERSION, canonicalStringify, validateDoc, toWire, fromWire } from '../../src/sync/backup-doc.js';
import { mergeRows } from '../../src/sync/merge.js';
import { trackIdentityKey } from '../../src/record-art/tiers.js';

// B2 (step 03): pure merge logic for the account backup. No DB, no DOM, no
// network — every row below is a plain object shaped the way toDoc()
// produces it, or the way a later PR will fetch it from the server.

function mkTrack(id, title, artist, album){
  return { id, tags: { title, artist, album, albumArtist: artist } };
}

function baseLocal(deviceId, overrides){
  return Object.assign({
    deviceId, historyClearedAt: 0, tracks: [],
    playlists: [], albumOrder: {}, albumSort: {},
    albumDisplay: {}, trackDisplay: {}, albumEdge: {}, albumLookPref: {},
    prefs: {}, profileName: '', picture: null,
    trackPlayCounts: {}, sessionCounts: {}, metalEligibleSessions: {}, trackMetalEligiblePlays: {},
    trackLastPlayed: {}, albumLastPlayed: {}, albumFirstPlayed: {}, rareUnlocked: {}, achievements: {}, collection: {},
    // PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8)
    zoetropeUnlocked: {}, zoetropeDayProgress: {},
    // GS2 (docs/30_GROOVES_AND_SHELF.md)
    playedThrough: {},
    sealedIds: [], brokenSealIds: [], overlaysRaw: [], updatedAt: {},
    // RF17 (docs/12_REFINE.md): add-wins playlist membership, local-id
    // keyed (state.js's S.playlistMembershipAt) — see toDoc()'s own
    // convertPlaylistMembership() for how it's converted to identityKey.
    playlistMembershipAt: {},
  }, overrides);
}

test('toDoc stamps the current schema version', () => {
  assert.equal(toDoc(baseLocal('a')).schemaVersion, SCHEMA_VERSION);
});

// ---- point 3: counters without double counting ----

test('counter invariant: the merged total is the sum of every device\'s own contribution', () => {
  const a = baseLocal('a', { trackPlayCounts: { k1: 3 } });
  const b = toDoc(baseLocal('b', { trackPlayCounts: { k1: 2 } }));
  const c = toDoc(baseLocal('c', { trackPlayCounts: { k1: 5 } }));
  const result = fromDocs(a, [b, c]);
  assert.equal(result.totals.counters.trackPlayCounts.k1, 10);
});

test('counter invariant: three devices, interleaved sync order never changes the total', () => {
  const docs = [
    toDoc(baseLocal('a', { trackPlayCounts: { k1: 3 } })),
    toDoc(baseLocal('b', { trackPlayCounts: { k1: 2 } })),
    toDoc(baseLocal('c', { trackPlayCounts: { k1: 5 } })),
  ];
  const orders = [[0,1,2], [2,1,0], [1,2,0], [0,2,1]];
  const totals = orders.map(order => mergeRows(order.map(i => docs[i])).totals.counters.trackPlayCounts.k1);
  assert.deepEqual(totals, [10, 10, 10, 10]);
});

// ---- RW7 (docs/23_RHYTHM_AND_WEAR.md): albumFirstPlayed is a min merge,
// the mirror of albumLastPlayed's existing max merge ----

test('RW7: albumFirstPlayed merges as the earliest first-play across devices', () => {
  const a = baseLocal('a', { albumFirstPlayed: { alb1: 5000 } });
  const b = toDoc(baseLocal('b', { albumFirstPlayed: { alb1: 2000 } }));
  const c = toDoc(baseLocal('c', { albumFirstPlayed: { alb1: 9000 } }));
  const result = fromDocs(a, [b, c]);
  assert.equal(result.totals.minFields.albumFirstPlayed.alb1, 2000);
});

test('RW7: albumFirstPlayed, interleaved sync order never changes the result', () => {
  const docs = [
    toDoc(baseLocal('a', { albumFirstPlayed: { alb1: 5000 } })),
    toDoc(baseLocal('b', { albumFirstPlayed: { alb1: 2000 } })),
    toDoc(baseLocal('c', { albumFirstPlayed: { alb1: 9000 } })),
  ];
  const orders = [[0,1,2], [2,1,0], [1,2,0], [0,2,1]];
  const totals = orders.map(order => mergeRows(order.map(i => docs[i])).totals.minFields.albumFirstPlayed.alb1);
  assert.deepEqual(totals, [2000, 2000, 2000, 2000]);
});

test('RW7: an album only one device has ever played keeps that device\'s own first-play time', () => {
  const a = baseLocal('a', { albumFirstPlayed: { alb1: 5000 } });
  const b = toDoc(baseLocal('b', { albumFirstPlayed: {} }));
  const result = fromDocs(a, [b]);
  assert.equal(result.totals.minFields.albumFirstPlayed.alb1, 5000);
});

// ---- DA5 (docs/DAY_ARC.md): phasePlayCounts/albumPhaseCounts are per-
// device counters, the exact same rule as trackPlayCounts above —
// phasePlayCounts flat (sumCounters), albumPhaseCounts one level deeper
// (sumNestedCounters) ----

test('DA5: phasePlayCounts sums across devices, the same shape as trackPlayCounts', () => {
  const a = baseLocal('a', { phasePlayCounts: { night: 3, morning: 1 } });
  const b = toDoc(baseLocal('b', { phasePlayCounts: { night: 2, golden: 1 } }));
  const result = fromDocs(a, [b]);
  assert.deepEqual(result.totals.counters.phasePlayCounts, { night: 5, morning: 1, golden: 1 });
});

test('DA5: albumPhaseCounts sums per album, per phase, across devices', () => {
  const a = baseLocal('a', { albumPhaseCounts: { alb1: { night: 2 }, alb2: { morning: 1 } } });
  const b = toDoc(baseLocal('b', { albumPhaseCounts: { alb1: { night: 1, dawn: 1 } } }));
  const result = fromDocs(a, [b]);
  assert.deepEqual(result.totals.counters.albumPhaseCounts, {
    alb1: { night: 3, dawn: 1 },
    alb2: { morning: 1 },
  });
});

test('DA5: albumPhaseCounts repeated/duplicate syncs never inflate the total', () => {
  const a = baseLocal('a', { albumPhaseCounts: { alb1: { night: 2 } } });
  const b = toDoc(baseLocal('b', { albumPhaseCounts: { alb1: { night: 1 } } }));
  const first = fromDocs(a, [b]);
  const second = fromDocs(a, [b, b]);
  assert.deepEqual(first.totals.counters.albumPhaseCounts, { alb1: { night: 3 } });
  assert.deepEqual(second.totals.counters.albumPhaseCounts, { alb1: { night: 3 } });
});

// ---- GS1 (docs/30_GROOVES_AND_SHELF.md): phasePlayCountsByDay/
// albumPlayCountsByDay are the day-bucketed twins of phasePlayCounts/
// albumPhaseCounts above, the exact same {outerKey: {innerKey: count}}
// shape sumNestedCounters already sums (dayKey in place of albumId);
// seasonSummaries is one level deeper still (sumSeasonSummaries) ----

test('GS1: phasePlayCountsByDay sums per day bucket, per phase, across devices', () => {
  const a = baseLocal('a', { phasePlayCountsByDay: { '2026-06-01': { night: 2 }, '2026-06-02': { morning: 1 } } });
  const b = toDoc(baseLocal('b', { phasePlayCountsByDay: { '2026-06-01': { night: 1, dawn: 1 } } }));
  const result = fromDocs(a, [b]);
  assert.deepEqual(result.totals.counters.phasePlayCountsByDay, {
    '2026-06-01': { night: 3, dawn: 1 },
    '2026-06-02': { morning: 1 },
  });
});

test('GS1: albumPlayCountsByDay sums per day bucket, per album, across devices', () => {
  const a = baseLocal('a', { albumPlayCountsByDay: { '2026-06-01': { alb1: 2 } } });
  const b = toDoc(baseLocal('b', { albumPlayCountsByDay: { '2026-06-01': { alb1: 1, alb2: 1 } } }));
  const result = fromDocs(a, [b]);
  assert.deepEqual(result.totals.counters.albumPlayCountsByDay, { '2026-06-01': { alb1: 3, alb2: 1 } });
});

test('GS1: seasonSummaries sums both phases and albums, per season, across devices', () => {
  const a = baseLocal('a', { seasonSummaries: { '2026-spring': { phases: { night: 4 }, albums: { alb1: 2 } } } });
  const b = toDoc(baseLocal('b', { seasonSummaries: { '2026-spring': { phases: { night: 1, dawn: 1 }, albums: { alb1: 1 } } } }));
  const result = fromDocs(a, [b]);
  assert.deepEqual(result.totals.counters.seasonSummaries, {
    '2026-spring': { phases: { night: 5, dawn: 1 }, albums: { alb1: 3 } },
  });
});

test('GS1: seasonSummaries keeps independent seasons separate and never cross-contaminates', () => {
  const a = baseLocal('a', { seasonSummaries: { '2026-spring': { phases: { night: 2 }, albums: {} } } });
  const b = toDoc(baseLocal('b', { seasonSummaries: { '2026-winter': { phases: { morning: 3 }, albums: {} } } }));
  const result = fromDocs(a, [b]);
  assert.deepEqual(result.totals.counters.seasonSummaries, {
    '2026-spring': { phases: { night: 2 }, albums: {} },
    '2026-winter': { phases: { morning: 3 }, albums: {} },
  });
});

test('SV1: a season\'s songs sum across devices, and a device that never counted any adds nothing', () => {
  const a = baseLocal('a', { seasonSummaries: { '2026-winter': { phases: {}, albums: {}, tracks: { x: 3, y: 1 } }, '2026-autumn': { phases: { night: 1 }, albums: {} } } });
  const b = toDoc(baseLocal('b', { seasonSummaries: { '2026-winter': { phases: {}, albums: {}, tracks: { x: 2 } } } }));
  const c = toDoc(baseLocal('c', { seasonSummaries: { '2026-winter': { phases: { dawn: 1 }, albums: {} } } }));
  assert.equal(validateDoc(b), true);
  assert.deepEqual(fromDocs(a, [b, c]).totals.counters.seasonSummaries, {
    '2026-winter': { phases: { dawn: 1 }, albums: {}, tracks: { x: 5, y: 1 } },
    '2026-autumn': { phases: { night: 1 }, albums: {} },
  });
});

test('GS1: repeated/duplicate syncs never inflate phasePlayCountsByDay/albumPlayCountsByDay/seasonSummaries', () => {
  const a = baseLocal('a', {
    phasePlayCountsByDay: { '2026-06-01': { night: 2 } },
    albumPlayCountsByDay: { '2026-06-01': { alb1: 2 } },
    seasonSummaries: { '2026-spring': { phases: { night: 2 }, albums: { alb1: 2 } } },
  });
  const b = toDoc(baseLocal('b', {
    phasePlayCountsByDay: { '2026-06-01': { night: 1 } },
    albumPlayCountsByDay: { '2026-06-01': { alb1: 1 } },
    seasonSummaries: { '2026-spring': { phases: { night: 1 }, albums: { alb1: 1 } } },
  }));
  const first = fromDocs(a, [b]);
  const second = fromDocs(a, [b, b]);
  assert.deepEqual(first.totals.counters.phasePlayCountsByDay, { '2026-06-01': { night: 3 } });
  assert.deepEqual(second.totals.counters.phasePlayCountsByDay, { '2026-06-01': { night: 3 } });
  assert.deepEqual(first.totals.counters.seasonSummaries, { '2026-spring': { phases: { night: 3 }, albums: { alb1: 3 } } });
  assert.deepEqual(second.totals.counters.seasonSummaries, { '2026-spring': { phases: { night: 3 }, albums: { alb1: 3 } } });
});

test('GS1: a doc from before these fields existed merges as empty, not thrown on', () => {
  const a = baseLocal('a');
  const b = toDoc(baseLocal('b'));
  delete b.counters.phasePlayCountsByDay; delete b.counters.albumPlayCountsByDay; delete b.counters.seasonSummaries;
  const merged = fromDocs(a, [b]);
  assert.deepEqual(merged.totals.counters.phasePlayCountsByDay, {});
  assert.deepEqual(merged.totals.counters.albumPlayCountsByDay, {});
  assert.deepEqual(merged.totals.counters.seasonSummaries, {});
});

test('validateDoc: a real toDoc() output carrying phasePlayCountsByDay/albumPlayCountsByDay/seasonSummaries still validates', () => {
  const doc = toDoc(baseLocal('a', {
    phasePlayCountsByDay: { '2026-06-01': { night: 2 } },
    albumPlayCountsByDay: { '2026-06-01': { alb1: 2 } },
    seasonSummaries: { '2026-spring': { phases: { night: 2 }, albums: { alb1: 2 } } },
  }));
  assert.equal(validateDoc(doc), true);
});

test('validateDoc: rejects a doc whose phasePlayCountsByDay/albumPlayCountsByDay holds a negative or non-integer count', () => {
  const base = toDoc(baseLocal('a', { phasePlayCountsByDay: { '2026-06-01': { night: 1 } } }));
  const negative = Object.assign({}, base, { counters: Object.assign({}, base.counters, { phasePlayCountsByDay: { '2026-06-01': { night: -1 } } }) });
  const fractional = Object.assign({}, base, { counters: Object.assign({}, base.counters, { albumPlayCountsByDay: { '2026-06-01': { alb1: 1.5 } } }) });
  assert.equal(validateDoc(negative), false);
  assert.equal(validateDoc(fractional), false);
});

test('validateDoc: rejects a doc whose seasonSummaries entry is malformed', () => {
  const base = toDoc(baseLocal('a'));
  const badPhases = Object.assign({}, base, { counters: Object.assign({}, base.counters, { seasonSummaries: { '2026-spring': { phases: { night: -1 }, albums: {} } } }) });
  const notAnObject = Object.assign({}, base, { counters: Object.assign({}, base.counters, { seasonSummaries: { '2026-spring': 'nope' } }) });
  const badSongs = Object.assign({}, base, { counters: Object.assign({}, base.counters, { seasonSummaries: { '2026-spring': { phases: {}, albums: {}, tracks: { x: 1.5 } } } }) });
  assert.equal(validateDoc(badPhases), false);
  assert.equal(validateDoc(badSongs), false);
  assert.equal(validateDoc(notAnObject), false);
});

test('validateDoc: a missing phasePlayCountsByDay/albumPlayCountsByDay/seasonSummaries field at all (pre-GS1 doc) still validates', () => {
  const doc = toDoc(baseLocal('a'));
  const bad = Object.assign({}, doc, { counters: Object.assign({}, doc.counters) });
  delete bad.counters.phasePlayCountsByDay; delete bad.counters.albumPlayCountsByDay; delete bad.counters.seasonSummaries;
  assert.equal(validateDoc(bad), true);
});

// One play puts a month number in the Console turntable's progress. A check
// that took only strings turned that whole backup away on every other device.
test('a backup holding the Console turntable\'s month numbers is read, and the months union', () => {
  const months = list => ({ turntableProgress: { 'console:2026-winter': list, slate: ['winter'] } });
  const b = toDoc(baseLocal('b', Object.assign({ trackPlayCounts: { k1: 3 } }, months([11, 0]))));
  assert.equal(validateDoc(b), true);
  const merged = fromDocs(baseLocal('a', months([11])), [b]);
  assert.equal(merged.unreadableRows, 0);
  assert.equal(merged.totals.counters.trackPlayCounts.k1, 3);
  assert.deepEqual(merged.totals.turntableProgress['console:2026-winter'], [0, 11]);
});

test('a progress set holding anything but strings and whole numbers is still refused, and counted', () => {
  [[{}], [null], [1.5], [-1], 'nope'].forEach(bad => {
    const b = toDoc(baseLocal('b', { turntableProgress: { linear: bad } }));
    assert.equal(validateDoc(b), false, JSON.stringify(bad));
    assert.equal(fromDocs(baseLocal('a'), [b]).unreadableRows, 1);
  });
});

// ---- GS2 (docs/30_GROOVES_AND_SHELF.md): the played-through log --------
// unionById by the entry's own id, the same shape rareUnlocked/achievements/
// collection above already get, just one level deeper (a flat id-keyed map
// at the top of totals, not under totals.counters).

function entry(overrides){
  return Object.assign({ id:'x', albumId:'al1', side:'A', whole:false, phase:'night', at:1 }, overrides);
}

test('GS2: playedThrough unions by the entry\'s own id across devices', () => {
  const a = baseLocal('a', { playedThrough: { e1: entry({ id:'e1' }) } });
  const b = toDoc(baseLocal('b', { playedThrough: { e2: entry({ id:'e2', albumId:'al2', side:'B' }) } }));
  const result = fromDocs(a, [b]);
  assert.deepEqual(result.totals.playedThrough, {
    e1: entry({ id:'e1' }),
    e2: entry({ id:'e2', albumId:'al2', side:'B' }),
  });
});

// A real played-through id is albumId\u0000at\u0000side, and Postgres
// refuses \u0000 anywhere in jsonb (error 22P05), so one finished side
// used to fail every backup upload from then on.
test('backup doc: a played-through id with NUL separators never reaches the wire, and comes back exact', () => {
  const id = 'al1\u0000' + 1734550000000 + '\u0000A';
  const id2 = 'al2\u0000' + 1734550001000 + '\u0000B';
  const a = baseLocal('a', { playedThrough: { [id]: entry({ id }) } });
  const b = toDoc(baseLocal('b', { playedThrough: { [id2]: entry({ id: id2, albumId:'al2', side:'B' }) } }));
  const wire = JSON.stringify(toDoc(a)) + JSON.stringify(b);
  assert.ok(!wire.includes('\\u0000'), 'no NUL escape in what gets uploaded');
  assert.ok(validateDoc(b), 'the escaped doc still validates');
  const result = fromDocs(a, [JSON.parse(JSON.stringify(b))]);
  assert.deepEqual(result.totals.playedThrough, {
    [id]: entry({ id }),
    [id2]: entry({ id: id2, albumId:'al2', side:'B' }),
  });
});

test('backup doc: toWire/fromWire round-trip NUL and the escape character itself, in keys and values', () => {
  const doc = { 'k\u0000\u001f': ['a\u0000b', 'c\u001f0d', { 'x\u001f1': 'y\u0000' }], n: 3, z: null, t: true };
  const wire = toWire(doc);
  assert.ok(!JSON.stringify(wire).includes('\\u0000'));
  assert.deepEqual(fromWire(wire), doc);
  assert.deepEqual(toWire({ plain: ['text'] }), { plain: ['text'] }, 'ordinary text is untouched');
});

test('GS2: repeated/duplicate syncs never duplicate a playedThrough entry (collisions are effectively impossible, but the union is id-keyed either way)', () => {
  const a = baseLocal('a', { playedThrough: { e1: entry({ id:'e1' }) } });
  const b = toDoc(baseLocal('b', { playedThrough: { e1: entry({ id:'e1' }) } }));
  const first = fromDocs(a, [b]);
  const second = fromDocs(a, [b, b]);
  assert.deepEqual(first.totals.playedThrough, { e1: entry({ id:'e1' }) });
  assert.deepEqual(second.totals.playedThrough, { e1: entry({ id:'e1' }) });
});

test('GS2: a doc from before playedThrough existed merges as empty, not thrown on', () => {
  const a = baseLocal('a');
  const b = toDoc(baseLocal('b'));
  delete b.playedThrough;
  const merged = fromDocs(a, [b]);
  assert.deepEqual(merged.totals.playedThrough, {});
});

test('validateDoc: a real toDoc() output carrying playedThrough still validates, found included or omitted', () => {
  const withFound = toDoc(baseLocal('a', { playedThrough: { e1: entry({ id:'e1', found:'red-swirl' }) } }));
  const withoutFound = toDoc(baseLocal('a', { playedThrough: { e1: entry({ id:'e1' }) } }));
  assert.equal(validateDoc(withFound), true);
  assert.equal(validateDoc(withoutFound), true);
});

test('validateDoc: rejects a doc whose playedThrough entry is malformed', () => {
  const base = toDoc(baseLocal('a', { playedThrough: { e1: entry({ id:'e1' }) } }));
  const missingField = Object.assign({}, base, { playedThrough: { e1: { id:'e1', albumId:'al1', side:'A', phase:'night', at:1 } } }); // whole missing
  const badWhole = Object.assign({}, base, { playedThrough: { e1: entry({ id:'e1', whole:'yes' }) } });
  const badAt = Object.assign({}, base, { playedThrough: { e1: entry({ id:'e1', at:-1 }) } });
  const badFound = Object.assign({}, base, { playedThrough: { e1: entry({ id:'e1', found:42 }) } });
  const notAnObject = Object.assign({}, base, { playedThrough: { e1: 'nope' } });
  assert.equal(validateDoc(missingField), false);
  assert.equal(validateDoc(badWhole), false);
  assert.equal(validateDoc(badAt), false);
  assert.equal(validateDoc(badFound), false);
  assert.equal(validateDoc(notAnObject), false);
});

test('validateDoc: a missing playedThrough field at all (pre-GS2 doc) still validates', () => {
  const doc = toDoc(baseLocal('a'));
  const bad = Object.assign({}, doc);
  delete bad.playedThrough;
  assert.equal(validateDoc(bad), true);
});

test('counter invariant: syncing any number of times by itself never changes the total', () => {
  const a = baseLocal('a', { trackPlayCounts: { k1: 3 } });
  const b = toDoc(baseLocal('b', { trackPlayCounts: { k1: 2 } }));
  const first = fromDocs(a, [b]);
  const second = fromDocs(a, [b]);
  const third = fromDocs(a, [b, b]); // even a duplicated remote row must not double count
  assert.equal(first.totals.counters.trackPlayCounts.k1, 5);
  assert.equal(second.totals.counters.trackPlayCounts.k1, 5);
  assert.equal(third.totals.counters.trackPlayCounts.k1, 5);
});

test('counter invariant: a play on device A and a play on device B both count, neither lost nor doubled', () => {
  const a = baseLocal('a', { trackPlayCounts: { k1: 1 } });
  const b = toDoc(baseLocal('b', { trackPlayCounts: { k1: 1 } }));
  assert.equal(fromDocs(a, [b]).totals.counters.trackPlayCounts.k1, 2);
});

test('counter invariant: this device\'s own local data never ends up containing other devices\' counts', () => {
  const a = baseLocal('a', { trackPlayCounts: { k1: 3 } });
  const b = toDoc(baseLocal('b', { trackPlayCounts: { k1: 2 } }));
  const c = toDoc(baseLocal('c', { trackPlayCounts: { k1: 5 } }));
  fromDocs(a, [b, c]);
  // fromDocs must not mutate its input, and toDoc on the same localState
  // again must still report only this device's own 3 -- never the merged
  // 10 -- or the *next* upload would double count what was already synced
  assert.deepEqual(a.trackPlayCounts, { k1: 3 });
  assert.equal(toDoc(a).counters.trackPlayCounts.k1, 3);
});

// ---- overlays: last edit wins by timestamp; a revert is a tombstone ----

test('overlays: a later revert on another device wins over an earlier edit', () => {
  const t = mkTrack('local-a', 'Song', 'Artist', 'Album');
  const key = trackIdentityKey(t);
  const a = baseLocal('a', { tracks: [t], overlaysRaw: [{ id: 'local-a', fields: { title: 'Edited' }, editedAt: 100 }] });
  const b = toDoc(baseLocal('b', { tracks: [t], overlaysRaw: [{ id: 'local-a', reverted: true, revertedAt: 200 }] }));
  const merged = fromDocs(a, [b]);
  assert.equal(merged.overlays[key].tombstone, true);
  assert.equal(merged.overlays[key].at, 200);
});

test('overlays: a later edit on another device wins over an earlier revert', () => {
  const t = mkTrack('local-a', 'Song', 'Artist', 'Album');
  const key = trackIdentityKey(t);
  const a = baseLocal('a', { tracks: [t], overlaysRaw: [{ id: 'local-a', reverted: true, revertedAt: 100 }] });
  const b = toDoc(baseLocal('b', { tracks: [t], overlaysRaw: [{ id: 'local-a', fields: { title: 'Edited' }, editedAt: 200 }] }));
  const merged = fromDocs(a, [b]);
  assert.equal(merged.overlays[key].tombstone, false);
  assert.deepEqual(merged.overlays[key].fields, { title: 'Edited' });
});

test('overlays: an unresolvable local id (track not currently present) is skipped, not crashed on', () => {
  const a = baseLocal('a', { tracks: [], overlaysRaw: [{ id: 'ghost', fields: { title: 'x' }, editedAt: 1 }] });
  assert.deepEqual(toDoc(a).overlays, []);
});

// ---- point 2: a playlist referencing a track only on another device survives, and attaches ----

test('playlist portability: an item for a track only present on another device survives the merge', () => {
  const x = mkTrack('a-local-id', 'Only On A', 'Band', 'Album X');
  const keyX = trackIdentityKey(x);
  const a = toDoc(baseLocal('a', {
    tracks: [x],
    playlists: [{ name: 'Mix', items: ['a-local-id'], system: undefined }],
    updatedAt: {
      playlistDefs: { Mix: { seq: 1, at: 500 } },
      playlistOrder: { Mix: { seq: 1, at: 500 } },
    },
  }));
  // B has no track to resolve and no claim of its own for 'Mix' at all —
  // A's own def/order/membership for it simply has nothing to compete with.
  const b = baseLocal('b', { tracks: [], playlists: [] });
  const merged = fromDocs(b, [a]);
  assert.deepEqual(merged.itemWrites.playlistOrder.Mix, [keyX]);
  assert.deepEqual(merged.playlistMembership.Mix, [keyX]);
});

test('playlist portability: the surviving identity key attaches once a matching track is imported', () => {
  const x = mkTrack('a-local-id', 'Only On A', 'Band', 'Album X');
  const keyX = trackIdentityKey(x);
  assert.equal(resolveIdentityKey(keyX, []), null);
  const reimported = mkTrack('b-local-id-after-import', 'Only On A', 'Band', 'Album X');
  assert.equal(resolveIdentityKey(keyX, [reimported]), reimported);
});

// ---- point 4: a clear has to win everywhere ----

test('history clear: a clear on device B wipes device A\'s stats once A syncs', () => {
  const a = baseLocal('a', { trackPlayCounts: { k1: 5 }, historyClearedAt: 0 });
  const b = toDoc(baseLocal('b', { trackPlayCounts: {}, historyClearedAt: 1000 }));
  const merged = fromDocs(a, [b]);
  assert.equal(merged.historyClearedAt, 1000);
  assert.equal(merged.ownReset, true);
  assert.deepEqual(merged.totals.counters.trackPlayCounts, {}); // A's pre-clear 5 is ignored, not summed in
});

test('history clear: after resetting to the newer clear, later plays on A count again from zero', () => {
  const bDoc = toDoc(baseLocal('b', { trackPlayCounts: {}, historyClearedAt: 1000 }));
  // A adopts the clear locally (per ownReset above) and then registers one new play
  const aAfterReset = baseLocal('a', { trackPlayCounts: { k1: 1 }, historyClearedAt: 1000 });
  const merged = fromDocs(aAfterReset, [bDoc]);
  assert.equal(merged.ownReset, false); // A is caught up now
  assert.deepEqual(merged.totals.counters.trackPlayCounts, { k1: 1 });
});

test('history clear: achievements/Collection/rareUnlocked from a stale row are ignored the same way', () => {
  const a = baseLocal('a', {
    historyClearedAt: 0,
    rareUnlocked: { al1: true },
    achievements: { al1: { tier: 'gold', updatedAt: 10 } },
    collection: { al1: { tier: 2, variant: 'solid-red', pattern: 'solid', discoveredAt: 10 } },
  });
  const b = toDoc(baseLocal('b', { historyClearedAt: 1000 }));
  const merged = fromDocs(a, [b]);
  assert.deepEqual(merged.totals.rareUnlocked, {});
  assert.deepEqual(merged.totals.achievements, {});
  assert.deepEqual(merged.totals.collection, {});
});

// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, A.3.4): a chartVersion
// migration deliberately leaves discoveredAt unchanged, so a stale,
// not-yet-migrated collection row and a freshly re-drawn one tie on
// discoveredAt -- unionEarliest() must prefer the higher chartVersion on
// that tie, in either row order, rather than letting row order decide.
test('unionEarliest (collection): on an equal discoveredAt, the higher chartVersion wins, regardless of row order', () => {
  const a = baseLocal('a', {
    collection: { al1: { tier: 2, variant: 'jet', pattern: 'solid', discoveredAt: 100, chartVersion: 2 } },
  });
  const b = toDoc(baseLocal('b', {
    collection: { al1: { tier: 2, variant: 'oxblood', pattern: 'solid', discoveredAt: 100, chartVersion: 3 } },
  }));
  const forward = fromDocs(a, [b]);
  assert.equal(forward.totals.collection.al1.chartVersion, 3);
  assert.equal(forward.totals.collection.al1.variant, 'oxblood');

  const reversed = fromDocs(b, [toDoc(a)]);
  assert.equal(reversed.totals.collection.al1.chartVersion, 3);
  assert.equal(reversed.totals.collection.al1.variant, 'oxblood');
});

test('unionEarliest (collection): a missing chartVersion reads as 1, so a stamped row still beats it on a discoveredAt tie', () => {
  const a = baseLocal('a', {
    collection: { al1: { tier: 2, variant: 'jet', pattern: 'solid', discoveredAt: 50 } },
  });
  const b = toDoc(baseLocal('b', {
    collection: { al1: { tier: 2, variant: 'oxblood', pattern: 'solid', discoveredAt: 50, chartVersion: 2 } },
  }));
  const merged = fromDocs(a, [b]);
  assert.equal(merged.totals.collection.al1.variant, 'oxblood');
});

test('history clear: zoetropeUnlocked/zoetropeDayProgress from a stale row are ignored the same way as rareUnlocked', () => {
  const a = baseLocal('a', {
    historyClearedAt: 0,
    zoetropeUnlocked: { al1: true },
    zoetropeDayProgress: { al1: ['2020-01-01', '2020-01-02', '2020-01-03'] },
  });
  const b = toDoc(baseLocal('b', { historyClearedAt: 1000 }));
  const merged = fromDocs(a, [b]);
  assert.deepEqual(merged.totals.zoetropeUnlocked, {});
  assert.deepEqual(merged.totals.zoetropeDayProgress, {});
});

// ---- PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8): zoetropeDayProgress's
// own merge primitive, unionDaySets() -- a per-album union of calendar-day
// keys across devices, deduplicated and sorted, the same class of
// primitive as unionFlags()/mergeSealed() just above it, for a shape
// neither of those fit exactly (one level of per-album nesting, holding a
// *set* of strings rather than a flat flag or a single boolean). ----

test('zoetropeDayProgress: two devices\' day-progress for the same album union, deduplicated', () => {
  const a = baseLocal('a', { zoetropeDayProgress: { al1: ['2020-01-01', '2020-01-02'] } });
  const b = toDoc(baseLocal('b', { zoetropeDayProgress: { al1: ['2020-01-02', '2020-01-03'] } }));
  const merged = fromDocs(a, [b]);
  assert.deepEqual(merged.totals.zoetropeDayProgress.al1, ['2020-01-01', '2020-01-02', '2020-01-03']);
});

test('zoetropeDayProgress: the union is sorted regardless of each device\'s own insertion order', () => {
  const a = baseLocal('a', { zoetropeDayProgress: { al1: ['2020-03-01'] } });
  const b = toDoc(baseLocal('b', { zoetropeDayProgress: { al1: ['2020-01-01'] } }));
  const c = toDoc(baseLocal('c', { zoetropeDayProgress: { al1: ['2020-02-01'] } }));
  const merged1 = fromDocs(a, [b, c]);
  const merged2 = fromDocs(a, [c, b]);
  assert.deepEqual(merged1.totals.zoetropeDayProgress.al1, ['2020-01-01', '2020-02-01', '2020-03-01']);
  assert.deepEqual(merged2.totals.zoetropeDayProgress.al1, ['2020-01-01', '2020-02-01', '2020-03-01']);
});

test('zoetropeDayProgress: a different album\'s day-progress is tracked independently, and an empty/missing map merges as {}', () => {
  const a = baseLocal('a', { zoetropeDayProgress: { al1: ['2020-01-01'] } });
  const b = toDoc(baseLocal('b', { zoetropeDayProgress: { al2: ['2020-01-01'] } }));
  const merged = fromDocs(a, [b]);
  assert.deepEqual(merged.totals.zoetropeDayProgress, { al1: ['2020-01-01'], al2: ['2020-01-01'] });

  const soloMerged = fromDocs(baseLocal('solo'), []);
  assert.deepEqual(soloMerged.totals.zoetropeDayProgress, {});
});

test('zoetropeUnlocked: a union of flags across devices, same as rareUnlocked', () => {
  const a = baseLocal('a', { zoetropeUnlocked: { al1: true } });
  const b = toDoc(baseLocal('b', { zoetropeUnlocked: { al2: true } }));
  const merged = fromDocs(a, [b]);
  assert.deepEqual(merged.totals.zoetropeUnlocked, { al1: true, al2: true });
});

test('history clear: sealed records are untouched by a clear (SEALED spec §2 stays true across devices too)', () => {
  const a = baseLocal('a', { historyClearedAt: 0, sealedIds: ['al1'] });
  const b = toDoc(baseLocal('b', { historyClearedAt: 1000 }));
  const merged = fromDocs(a, [b]);
  assert.deepEqual(merged.sealed.sealed, ['al1']);
});

// ---- sealed records: broken anywhere stays broken everywhere ----

test('sealed: a seal broken on one device stays broken after merging with a device that still has it sealed', () => {
  const a = baseLocal('a', { sealedIds: ['al1'] });
  const b = toDoc(baseLocal('b', { sealedIds: [], brokenSealIds: ['al1'] }));
  const merged = fromDocs(a, [b]);
  assert.deepEqual(merged.sealed.sealed, []);
  assert.deepEqual(merged.sealed.broken, ['al1']);
});

// ---- RF17 (docs/12_REFINE.md): per-key last write wins ----

test('RF17: an unrelated, later change to one field never clobbers an earlier change to another field', () => {
  const a = toDoc(baseLocal('a', {
    albumSort: { 'Album X': 'manual' },
    updatedAt: { albumSort: { 'Album X': { seq: 1, at: 100 } }, prefs: { crateAnchor: { seq: 1, at: 100 } } },
    prefs: { crateAnchor: 'a1' },
  }));
  const b = toDoc(baseLocal('b', {
    prefs: { crateAnchor: 'b1' },
    updatedAt: { prefs: { crateAnchor: { seq: 2, at: 500 } } },
  }));
  const merged = mergeRows([a, b]);
  // B's crateAnchor pref is newer and wins, but A's albumSort (a different
  // field, and one B never claims a write for at all) must survive untouched
  assert.deepEqual(merged.itemWrites.prefs, { crateAnchor: 'b1' });
  assert.deepEqual(merged.itemWrites.albumSort, { 'Album X': 'manual' });
});

// FR1 (docs/51_FREE.md): room colours found on any device are found on
// all of them -- union by id, the earliest find wins, same as turntablesFound.
test('FR1: roomsFound unions across devices, earliest foundAt wins', () => {
  const a = toDoc(baseLocal('a', {
    roomsFound: { teak: { foundAt: 300, how: 'sunset' }, black: { foundAt: 100, how: 'focus' } },
  }));
  const b = toDoc(baseLocal('b', {
    roomsFound: { teak: { foundAt: 200, how: 'sunset' }, sky: { foundAt: 400, how: 'midnight' } },
  }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.totals.roomsFound, {
    teak: { foundAt: 200, how: 'sunset' },
    black: { foundAt: 100, how: 'focus' },
    sky: { foundAt: 400, how: 'midnight' },
  });
});

// WX2 (docs/53_WEATHER.md): the days counted toward Live sky on any device
// count on all of them -- the union of each room's days, the same day once.
test('WX2: roomDays unions each room\'s days across devices', () => {
  const a = toDoc(baseLocal('a', { roomDays: { weather: ['2026-12-02', '2026-12-01'], sky: ['2026-12-03'] } }));
  const b = toDoc(baseLocal('b', { roomDays: { weather: ['2026-12-01', '2026-12-04'] } }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.totals.roomDays, {
    weather: ['2026-12-01', '2026-12-02', '2026-12-04'],
    sky: ['2026-12-03'],
  });
});

test('WX2: a doc carries roomDays, and one with a malformed roomDays is refused', () => {
  const doc = toDoc(baseLocal('a', { roomDays: { sky: ['2026-12-03'] } }));
  assert.deepEqual(doc.roomDays, { sky: ['2026-12-03'] });
  assert.equal(validateDoc(doc), true);
  doc.roomDays = { sky: '2026-12-03' };
  assert.equal(validateDoc(doc), false);
});

// AU9 (docs/16_AUDIO.md §5): the personal per-album format override —
// same per-key last-write-wins shape as albumLookPref/albumSort, just a
// brand-new field (never existed pre-RF17, so no upconvertToV3 case).
test('AU9: albumFormat merges per album key, last write wins, same shape as albumLookPref', () => {
  const a = toDoc(baseLocal('a', {
    albumFormat: { 'Album X': '45' },
    updatedAt: { albumFormat: { 'Album X': { seq: 1, at: 100 } } },
  }));
  const b = toDoc(baseLocal('b', {
    albumFormat: { 'Album X': '33', 'Album Y': 'auto' },
    updatedAt: { albumFormat: { 'Album X': { seq: 2, at: 500 }, 'Album Y': { seq: 1, at: 100 } } },
  }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.itemWrites.albumFormat, { 'Album X': '33', 'Album Y': 'auto' });
});

test('AU9: a doc with no albumFormat field at all (pre-AU9) merges as an empty map, not a throw', () => {
  const a = toDoc(baseLocal('a'));
  delete a.itemWrites.albumFormat;
  const merged = mergeRows([a]);
  assert.deepEqual(merged.itemWrites.albumFormat, {});
});

// GF6 (docs/29_GATEFOLD.md): the back-cover claim — same per-album-key
// last-write-wins shape as albumFormat above, plus the "hash: null
// tombstone wins by timestamp" rule the spec calls for explicitly ("Use
// Miziki default").
test('GF6: albumBackCover merges per album key, last write wins, same shape as albumFormat', () => {
  const a = toDoc(baseLocal('a', {
    albumBackCover: { 'Album X': { hash: 'aaa', updatedAt: 100 } },
    updatedAt: { albumBackCover: { 'Album X': { seq: 1, at: 100 } } },
  }));
  const b = toDoc(baseLocal('b', {
    albumBackCover: { 'Album X': { hash: 'bbb', updatedAt: 500 }, 'Album Y': { hash: 'ccc', updatedAt: 100 } },
    updatedAt: { albumBackCover: { 'Album X': { seq: 2, at: 500 }, 'Album Y': { seq: 1, at: 100 } } },
  }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.itemWrites.albumBackCover, {
    'Album X': { hash: 'bbb', updatedAt: 500 },
    'Album Y': { hash: 'ccc', updatedAt: 100 },
  });
});

test('GF6: a later "Use Miziki default" tombstone (hash: null) beats an earlier back-cover claim', () => {
  const a = toDoc(baseLocal('a', {
    albumBackCover: { 'Album X': { hash: 'aaa', updatedAt: 100 } },
    updatedAt: { albumBackCover: { 'Album X': { seq: 1, at: 100 } } },
  }));
  const b = toDoc(baseLocal('b', {
    albumBackCover: {},
    updatedAt: { albumBackCover: { 'Album X': { seq: 2, at: 500 } } },
  }));
  const merged = mergeRows([a, b]);
  // the tombstone wins and the key disappears entirely -- the same "Use
  // Miziki default" result as if the album had never had a claim at all.
  assert.deepEqual(merged.itemWrites.albumBackCover, {});
});

test('GF6: a doc with no albumBackCover field at all merges as an empty map, not a throw', () => {
  const a = toDoc(baseLocal('a'));
  delete a.itemWrites.albumBackCover;
  const merged = mergeRows([a]);
  assert.deepEqual(merged.itemWrites.albumBackCover, {});
});

// GF7 (docs/29_GATEFOLD.md): the liner-notes override -- plain text,
// same per-key last-write-wins shape as albumFormat/albumBackCover above.
test('GF7: albumLinerNote merges per album key, last write wins, same shape as albumFormat', () => {
  const a = toDoc(baseLocal('a', {
    albumLinerNote: { 'Album X': 'first draft' },
    updatedAt: { albumLinerNote: { 'Album X': { seq: 1, at: 100 } } },
  }));
  const b = toDoc(baseLocal('b', {
    albumLinerNote: { 'Album X': 'second draft', 'Album Y': 'notes for Y' },
    updatedAt: { albumLinerNote: { 'Album X': { seq: 2, at: 500 }, 'Album Y': { seq: 1, at: 100 } } },
  }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.itemWrites.albumLinerNote, { 'Album X': 'second draft', 'Album Y': 'notes for Y' });
});

test('GF7: a later "Use the notes from the files" tombstone (value: null) beats an earlier liner-note override', () => {
  const a = toDoc(baseLocal('a', {
    albumLinerNote: { 'Album X': 'your own notes' },
    updatedAt: { albumLinerNote: { 'Album X': { seq: 1, at: 100 } } },
  }));
  const b = toDoc(baseLocal('b', {
    albumLinerNote: {},
    updatedAt: { albumLinerNote: { 'Album X': { seq: 2, at: 500 } } },
  }));
  const merged = mergeRows([a, b]);
  // the tombstone wins and the key disappears entirely -- the same "use
  // the notes from the files" result as if no override had ever existed.
  assert.deepEqual(merged.itemWrites.albumLinerNote, {});
});

test('GF7: a doc with no albumLinerNote field at all merges as an empty map, not a throw', () => {
  const a = toDoc(baseLocal('a'));
  delete a.itemWrites.albumLinerNote;
  const merged = mergeRows([a]);
  assert.deepEqual(merged.itemWrites.albumLinerNote, {});
});

// GS10 (docs/30_GROOVES_AND_SHELF.md): the "Keep for…" claim -- a phase
// word, same per-key last-write-wins shape as albumFormat/albumLinerNote
// above.
test('GS10: albumKeptFor merges per album key, last write wins, same shape as albumFormat', () => {
  const a = toDoc(baseLocal('a', {
    albumKeptFor: { 'Album X': 'night' },
    updatedAt: { albumKeptFor: { 'Album X': { seq: 1, at: 100 } } },
  }));
  const b = toDoc(baseLocal('b', {
    albumKeptFor: { 'Album X': 'sundown', 'Album Y': 'morning' },
    updatedAt: { albumKeptFor: { 'Album X': { seq: 2, at: 500 }, 'Album Y': { seq: 1, at: 100 } } },
  }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.itemWrites.albumKeptFor, { 'Album X': 'sundown', 'Album Y': 'morning' });
});

test('GS10: a later "Not kept" tombstone (value: null) beats an earlier Keep-for claim', () => {
  const a = toDoc(baseLocal('a', {
    albumKeptFor: { 'Album X': 'golden' },
    updatedAt: { albumKeptFor: { 'Album X': { seq: 1, at: 100 } } },
  }));
  const b = toDoc(baseLocal('b', {
    albumKeptFor: {},
    updatedAt: { albumKeptFor: { 'Album X': { seq: 2, at: 500 } } },
  }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.itemWrites.albumKeptFor, {});
});

test('GS10: a doc with no albumKeptFor field at all merges as an empty map, not a throw', () => {
  const a = toDoc(baseLocal('a'));
  delete a.itemWrites.albumKeptFor;
  const merged = mergeRows([a]);
  assert.deepEqual(merged.itemWrites.albumKeptFor, {});
});

test('RF17: a later change to one key of a map field never clobbers an earlier change to a different key of the same field', () => {
  const a = toDoc(baseLocal('a', {
    albumSort: { 'Album X': 'manual' },
    updatedAt: { albumSort: { 'Album X': { seq: 1, at: 100 } } },
  }));
  const b = toDoc(baseLocal('b', {
    albumSort: { 'Album Y': 'title' },
    updatedAt: { albumSort: { 'Album Y': { seq: 1, at: 900 } } },
  }));
  const merged = mergeRows([a, b]);
  // two different albums, two different keys -- both survive regardless of
  // which stamp is newer, since neither competes with the other's key
  assert.deepEqual(merged.itemWrites.albumSort, { 'Album X': 'manual', 'Album Y': 'title' });
});

test('RF17: a removed key (present as a stamp, absent from the current value map) becomes a tombstone that drops out of the merged map', () => {
  const a = toDoc(baseLocal('a', {
    albumOrder: { 'Album X': ['id1', 'id2'] },
    updatedAt: { albumOrder: { 'Album X': { seq: 1, at: 100 } } },
  }));
  // B deleted the album's own manual order entirely (e.g. the album lost
  // its last track) -- a later stamp, no current value for that key at all
  const b = toDoc(baseLocal('b', {
    albumOrder: {},
    updatedAt: { albumOrder: { 'Album X': { seq: 2, at: 200 } } },
  }));
  const merged = mergeRows([a, b]);
  assert.equal('Album X' in merged.itemWrites.albumOrder, false);
});

test('RF17: two offline hearts to the same playlist, on two different devices, both survive', () => {
  const x = mkTrack('a-local-x', 'Song X', 'Artist', 'Album X');
  const y = mkTrack('b-local-y', 'Song Y', 'Artist', 'Album Y');
  const keyX = trackIdentityKey(x), keyY = trackIdentityKey(y);
  // A hearts X while offline; B hearts Y while offline -- neither device
  // ever saw the other's edit, so their own membership map only has its own
  // addition, never a tombstone for the other device's pick.
  const a = toDoc(baseLocal('a', {
    tracks: [x],
    playlists: [{ name: 'Favorites', items: ['a-local-x'], system: 'favorites' }],
    playlistMembershipAt: { ['Favorites\u0000a-local-x']: { added: { seq: 1, at: 100 }, removed: null } },
    updatedAt: { playlistDefs: { Favorites: { seq: 1, at: 100 } }, playlistOrder: { Favorites: { seq: 1, at: 100 } } },
  }));
  const b = toDoc(baseLocal('b', {
    tracks: [y],
    playlists: [{ name: 'Favorites', items: ['b-local-y'], system: 'favorites' }],
    playlistMembershipAt: { ['Favorites\u0000b-local-y']: { added: { seq: 1, at: 150 }, removed: null } },
    updatedAt: { playlistDefs: { Favorites: { seq: 1, at: 150 } }, playlistOrder: { Favorites: { seq: 1, at: 150 } } },
  }));
  const merged = mergeRows([a, b]);
  const members = new Set(merged.playlistMembership.Favorites || []);
  assert.equal(members.has(keyX), true);
  assert.equal(members.has(keyY), true);
  assert.equal(members.size, 2);
});

// ---- RF17: forward compatibility -- a v2 (whole-blob) doc upgrades cleanly ----

test('RF17: a v2 doc (whole-blob lastWrite, no itemWrites/playlistMembership) upgrades cleanly through fromDocs', () => {
  const t = mkTrack('local-a', 'Old Title', 'Artist', 'Album');
  const key = trackIdentityKey(t);
  const v2Doc = {
    schemaVersion: 2, deviceId: 'old-device', historyClearedAt: 0,
    counters: { trackPlayCounts: {}, sessionCounts: {}, metalEligibleSessions: {}, trackMetalEligiblePlays: {}, phasePlayCounts: {}, albumPhaseCounts: {} },
    maxFields: {}, rareUnlocked: {}, achievements: {}, collection: {},
    sealed: { sealed: [], broken: [] },
    lastWrite: {
      albumSort: { seq: 3, at: 1000, deviceId: 'old-device', value: { 'Album': 'manual' } },
      prefs: { seq: 2, at: 900, deviceId: 'old-device', value: { crateAnchor: 'legacy' } },
      playlists: { seq: 1, at: 500, deviceId: 'old-device', value: [{ name: 'Mix', items: [key], system: undefined }] },
      profileName: { seq: 1, at: 500, deviceId: 'old-device', value: 'Old Name' },
    },
    overlays: [], covers: [],
  };
  const a = baseLocal('a', { tracks: [t] });
  const merged = fromDocs(a, [v2Doc]);
  // the whole-blob stamp explodes onto every key that field's value held,
  // so each key still merges through the one, current (per-key) path
  assert.deepEqual(merged.itemWrites.albumSort, { Album: 'manual' });
  assert.deepEqual(merged.itemWrites.prefs, { crateAnchor: 'legacy' });
  assert.deepEqual(merged.itemWrites.playlistOrder.Mix, [key]);
  assert.deepEqual(merged.playlistMembership.Mix, [key]);
  assert.equal(merged.lastWrite.profileName, 'Old Name');
});

// ---- RF16 (docs/12_REFINE.md): seq beats a slow clock, deviceId breaks ties ----

test('RF16: a device with a slow clock still wins after editing something it just pulled', () => {
  // B edits profileName first, at wall-clock time 1000, with seq 1 (its own
  // first-ever touch).
  const b = toDoc(baseLocal('b', { profileName: 'B wrote this', updatedAt: { profileName: { seq: 1, at: 1000 } } }));
  // A's clock is an hour behind: A pulls B's row (so its own backupSeq is
  // bumped to at least 1, per sync/backup.js's pullAndMergeBackup), then
  // makes its own edit "after" that -- seq 2 (one more than what it saw),
  // but at a wall-clock time *earlier* than B's own stamp.
  const a = toDoc(baseLocal('a', {
    profileName: 'A wrote this after seeing B',
    updatedAt: { profileName: { seq: 2, at: 1000 - 3600000 } },
  }));
  const merged = mergeRows([a, b]);
  // seq beats at: A's edit happened-after B's from A's own point of view,
  // regardless of whose wall clock reads later.
  assert.equal(merged.lastWrite.profileName, 'A wrote this after seeing B');
  // Order independence: the same answer regardless of which row comes first.
  const mergedReversed = mergeRows([b, a]);
  assert.equal(mergedReversed.lastWrite.profileName, 'A wrote this after seeing B');
});

test('RF16: equal seq and equal at give the same winner in every row order, via deviceId', () => {
  const a = toDoc(baseLocal('a', { profileName: 'From A', updatedAt: { profileName: { seq: 5, at: 1000 } } }));
  const b = toDoc(baseLocal('b', { profileName: 'From B', updatedAt: { profileName: { seq: 5, at: 1000 } } }));
  const c = toDoc(baseLocal('c', { profileName: 'From C', updatedAt: { profileName: { seq: 5, at: 1000 } } }));
  const winners = new Set();
  [[a, b, c], [b, a, c], [c, b, a], [b, c, a]].forEach(order => {
    winners.add(mergeRows(order).lastWrite.profileName);
  });
  assert.equal(winners.size, 1); // exactly one winner, regardless of row order
});

// ---- robustness ----

test('robustness: toDoc on an empty/old-format localState does not throw', () => {
  assert.doesNotThrow(() => toDoc({}));
  assert.doesNotThrow(() => toDoc(undefined));
});

test('robustness: fromDocs tolerates missing/malformed remote rows without throwing', () => {
  const a = baseLocal('a');
  assert.doesNotThrow(() => fromDocs(a, [{}, null, undefined, { deviceId: 'y' }]));
});

test('robustness: mergeRows on rows missing every optional field does not throw', () => {
  assert.doesNotThrow(() => mergeRows([{}, { deviceId: 'a' }]));
});

// ---- round trip ----

test('round trip: toDoc -> fromDocs with no other devices reproduces this device\'s own data exactly', () => {
  const t = mkTrack('local-a', 'Title', 'Artist', 'Album');
  const key = trackIdentityKey(t);
  const local = baseLocal('solo', {
    tracks: [t],
    trackPlayCounts: { [key]: 4 },
    sessionCounts: { Album: 2 },
    rareUnlocked: { Album: true },
    zoetropeUnlocked: { Album: true },
    zoetropeDayProgress: { Album: ['2020-01-01', '2020-01-02', '2020-01-03'] },
    playlists: [{ name: 'Mix', items: ['local-a'], system: undefined }],
    updatedAt: {
      playlistDefs: { Mix: { seq: 1, at: 1 } },
      playlistOrder: { Mix: { seq: 1, at: 1 } },
    },
  });
  const merged = fromDocs(local, []);
  assert.equal(merged.totals.counters.trackPlayCounts[key], 4);
  assert.equal(merged.totals.counters.sessionCounts.Album, 2);
  assert.deepEqual(merged.totals.rareUnlocked, { Album: true });
  assert.deepEqual(merged.totals.zoetropeUnlocked, { Album: true });
  assert.deepEqual(merged.totals.zoetropeDayProgress, { Album: ['2020-01-01', '2020-01-02', '2020-01-03'] });
  assert.deepEqual(merged.itemWrites.playlistOrder.Mix, [key]);
  assert.deepEqual(merged.playlistMembership.Mix, [key]);
});

// ---- step 07 (B4): custom-cover images, per-track last write wins ----

test('covers: a later cover change on another device wins over an earlier one', () => {
  const t = mkTrack('local-a', 'Song', 'Artist', 'Album');
  const key = trackIdentityKey(t);
  const a = baseLocal('a', { tracks: [t], overlaysRaw: [{ id: 'local-a', cover: { hash: 'old-hash', updatedAt: 100 } }] });
  const b = toDoc(baseLocal('b', { tracks: [t], overlaysRaw: [{ id: 'local-a', cover: { hash: 'new-hash', updatedAt: 200 } }] }));
  const merged = fromDocs(a, [b]);
  assert.equal(merged.covers[key].hash, 'new-hash');
  assert.equal(merged.covers[key].at, 200);
});

test('covers: an earlier cover change never beats a later one, regardless of row order', () => {
  const t = mkTrack('local-a', 'Song', 'Artist', 'Album');
  const a = toDoc(baseLocal('a', { tracks: [t], overlaysRaw: [{ id: 'local-a', cover: { hash: 'new-hash', updatedAt: 200 } }] }));
  const b = toDoc(baseLocal('b', { tracks: [t], overlaysRaw: [{ id: 'local-a', cover: { hash: 'old-hash', updatedAt: 100 } }] }));
  const key = trackIdentityKey(t);
  assert.equal(mergeRows([a, b]).covers[key].hash, 'new-hash');
  assert.equal(mergeRows([b, a]).covers[key].hash, 'new-hash');
});

test('covers: a revert tombstone (hash: null) wins over an earlier cover set, same as overlays', () => {
  const t = mkTrack('local-a', 'Song', 'Artist', 'Album');
  const key = trackIdentityKey(t);
  const a = baseLocal('a', { tracks: [t], overlaysRaw: [{ id: 'local-a', cover: { hash: 'some-hash', updatedAt: 100 } }] });
  const b = toDoc(baseLocal('b', { tracks: [t], overlaysRaw: [{ id: 'local-a', reverted: true, revertedAt: 200 }] }));
  const merged = fromDocs(a, [b]);
  assert.equal(merged.covers[key].hash, null);
  assert.equal(merged.covers[key].at, 200);
});

test('covers: a plain tag-only edit with no cover field makes no cover claim at all', () => {
  const t = mkTrack('local-a', 'Song', 'Artist', 'Album');
  const a = baseLocal('a', { tracks: [t], overlaysRaw: [{ id: 'local-a', fields: { title: 'Edited' }, editedAt: 100 }] });
  assert.deepEqual(toDoc(a).covers, []);
});

test('covers: an unresolvable local id (track not currently present) is skipped, not crashed on', () => {
  const a = baseLocal('a', { tracks: [], overlaysRaw: [{ id: 'ghost', cover: { hash: 'x', updatedAt: 1 } }] });
  assert.deepEqual(toDoc(a).covers, []);
});

// ---- step 07 (B4): profile picture / public avatar, last write wins ----

test('picture: a later profile-picture change on another device wins over an earlier one', () => {
  const a = toDoc(baseLocal('a', { picture: { hash: 'old', updatedAt: 1 }, updatedAt: { picture: { at: 1 } } }));
  const b = toDoc(baseLocal('b', { picture: { hash: 'new', updatedAt: 2 }, updatedAt: { picture: { at: 2 } } }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.lastWrite.picture, { hash: 'new', updatedAt: 2 });
});

test('picture: an unrelated, later change to a different field never clobbers an earlier picture change', () => {
  const a = toDoc(baseLocal('a', { picture: { hash: 'mine', updatedAt: 500 }, updatedAt: { picture: { at: 500 } } }));
  const b = toDoc(baseLocal('b', { prefs: { x: 1 }, updatedAt: { prefs: { at: 9999 } } }));
  const merged = mergeRows([a, b]);
  assert.deepEqual(merged.lastWrite.picture, { hash: 'mine', updatedAt: 500 });
});

// ---- schema v1 docs (pre-step-07, no covers/picture fields) must still load ----

test('schema v1 compatibility: a doc with no covers/picture fields at all merges without throwing', () => {
  const v1Doc = {
    schemaVersion: 1, deviceId: 'old-device', historyClearedAt: 0,
    counters: { trackPlayCounts: { k1: 3 } },
    maxFields: {}, rareUnlocked: {}, achievements: {}, collection: {},
    sealed: { sealed: [], broken: [] },
    lastWrite: { playlists: { at: 1, value: [] }, profileName: { at: 1, value: 'Old Name' } },
    overlays: [],
    // deliberately no `covers` key at all -- the pre-step-07 shape
  };
  const a = baseLocal('a', { trackPlayCounts: { k1: 1 } });
  assert.doesNotThrow(() => fromDocs(a, [v1Doc]));
  const merged = fromDocs(a, [v1Doc]);
  assert.equal(merged.totals.counters.trackPlayCounts.k1, 4);
  assert.deepEqual(merged.covers, {});          // no covers claimed by either side
  // ownLocal's own (current-schema) doc always contributes a lastWrite.picture
  // claim, even an unset one (value: null) -- the v1 remote row simply never
  // out-competes it, since it has no claim of its own to offer at all
  assert.equal(merged.lastWrite.picture, null);
  assert.equal(merged.lastWrite.profileName, 'Old Name');
  // DA5: a doc from before phasePlayCounts/albumPhaseCounts existed (this
  // same v1Doc has neither) still merges, reading back {} rather than
  // undefined or throwing
  assert.deepEqual(merged.totals.counters.phasePlayCounts, {});
  assert.deepEqual(merged.totals.counters.albumPhaseCounts, {});
});

test('schema v1 compatibility: mergeRows on a bare v1-shaped row never throws reading .covers/.picture', () => {
  assert.doesNotThrow(() => mergeRows([{ deviceId: 'x', lastWrite: {} }]));
});

// ---- F3 interaction ----

test('F3: Forget library on one device leaves its stats counting fully in the merged totals', () => {
  const t = mkTrack('local-a', 'Title', 'Artist', 'Album');
  const key = trackIdentityKey(t);
  // before Forget: the track is in the library, stats already accrued
  const beforeForget = baseLocal('a', { tracks: [t], trackPlayCounts: { [key]: 7 }, sessionCounts: { Album: 3 } });
  // forgetLibrary() only ever clears the tracks store (F3 spec) -- meta-backed
  // stats are untouched, so the same localState minus `tracks` is exactly
  // what a real caller would pass to toDoc() right after Forget
  const afterForget = Object.assign({}, beforeForget, { tracks: [] });
  assert.deepEqual(toDoc(afterForget).counters.trackPlayCounts, toDoc(beforeForget).counters.trackPlayCounts);

  const b = toDoc(baseLocal('b', { trackPlayCounts: { [key]: 1 } }));
  const merged = fromDocs(afterForget, [b]);
  assert.equal(merged.totals.counters.trackPlayCounts[key], 8);
});

/* ================= RF19 (docs/12_REFINE.md): verify, and keep a way back ================= */

test('canonicalStringify: key order never changes the output', () => {
  const a = { b: 1, a: { d: 2, c: 3 } };
  const b = { a: { c: 3, d: 2 }, b: 1 };
  assert.equal(canonicalStringify(a), canonicalStringify(b));
});

test('canonicalStringify: array order is preserved, never sorted', () => {
  const doc = { list: [3, 1, 2] };
  assert.equal(canonicalStringify(doc), '{"list":[3,1,2]}');
});

test('canonicalStringify: the same doc from toDoc() hashes identically regardless of object construction order', () => {
  const a = toDoc(baseLocal('a', { trackPlayCounts: { k1: 1, k2: 2 } }));
  // rebuild an equal object with keys inserted in a different order
  const shuffled = JSON.parse(JSON.stringify(a));
  assert.equal(canonicalStringify(a), canonicalStringify(shuffled));
});

test('validateDoc: a real toDoc() output always validates', () => {
  const t = mkTrack('local-a', 'Title', 'Artist', 'Album');
  const doc = toDoc(baseLocal('a', {
    tracks: [t],
    trackPlayCounts: { [trackIdentityKey(t)]: 3 },
    playlists: [{ name: 'Favorites', items: ['local-a'], system: 'favorites' }],
    overlaysRaw: [{ id: 'local-a', fields: { title: 'Edited' }, editedAt: 5 }],
  }));
  assert.equal(validateDoc(doc), true);
});

test('validateDoc: rejects a doc with a negative counter', () => {
  const doc = toDoc(baseLocal('a', { trackPlayCounts: { k1: -1 } }));
  assert.equal(validateDoc(doc), false);
});

test('validateDoc: rejects a doc with a non-integer counter', () => {
  const doc = toDoc(baseLocal('a', { trackPlayCounts: { k1: 1.5 } }));
  assert.equal(validateDoc(doc), false);
});

test('validateDoc: rejects a doc whose deviceId is missing or not a string', () => {
  const doc = toDoc(baseLocal('a'));
  assert.equal(validateDoc(Object.assign({}, doc, { deviceId: 42 })), false);
  assert.equal(validateDoc(Object.assign({}, doc, { deviceId: undefined })), false);
});

test('validateDoc: rejects a doc whose sealed list holds a non-string entry', () => {
  const doc = toDoc(baseLocal('a', { sealedIds: ['ok'] }));
  const bad = Object.assign({}, doc, { sealed: { sealed: [123], broken: [] } });
  assert.equal(validateDoc(bad), false);
});

test('validateDoc: rejects a doc whose zoetropeDayProgress entry is not an array of strings', () => {
  const doc = toDoc(baseLocal('a', { zoetropeDayProgress: { al1: ['2020-01-01'] } }));
  const bad = Object.assign({}, doc, { zoetropeDayProgress: { al1: 'not-an-array' } });
  assert.equal(validateDoc(bad), false);
  const bad2 = Object.assign({}, doc, { zoetropeDayProgress: { al1: [42] } });
  assert.equal(validateDoc(bad2), false);
});

test('validateDoc: a missing zoetropeDayProgress field at all (pre-PR7 doc) still validates', () => {
  const doc = toDoc(baseLocal('a'));
  const bad = Object.assign({}, doc);
  delete bad.zoetropeDayProgress;
  assert.equal(validateDoc(bad), true);
});

test('validateDoc: rejects a doc whose itemWrites entry is missing a numeric seq', () => {
  const doc = toDoc(baseLocal('a', { prefs: { x: 1 }, updatedAt: { prefs: { x: { seq: 1, at: 1 } } } }));
  const bad = Object.assign({}, doc, {
    itemWrites: Object.assign({}, doc.itemWrites, {
      prefs: [{ key: 'x', seq: 'not-a-number', at: 1, deviceId: 'a', value: 1 }],
    }),
  });
  assert.equal(validateDoc(bad), false);
});

test('validateDoc: rejects a doc whose playlistMembership entry has a malformed stamp', () => {
  const doc = toDoc(baseLocal('a'));
  const bad = Object.assign({}, doc, {
    playlistMembership: [{ playlist: 'Favorites', identityKey: 'k1', added: { seq: -1, at: 0 }, removed: null }],
  });
  assert.equal(validateDoc(bad), false);
});

test('validateDoc: accepts a v1 doc upconverted to v3 shape (no throw, structurally valid)', () => {
  const v1Doc = {
    schemaVersion: 1, deviceId: 'old-device', historyClearedAt: 0,
    counters: { trackPlayCounts: { k1: 3 } },
    maxFields: {}, rareUnlocked: {}, achievements: {}, collection: {},
    sealed: { sealed: [], broken: [] },
    lastWrite: { playlists: { at: 1, value: [] }, profileName: { at: 1, value: 'Old Name' } },
    overlays: [],
  };
  const a = baseLocal('a', { trackPlayCounts: { k1: 1 } });
  assert.doesNotThrow(() => fromDocs(a, [v1Doc]));
});

test('fromDocs: a structurally invalid remote row is dropped, never merged', () => {
  const a = baseLocal('a', { trackPlayCounts: { k1: 1 } });
  const validRemote = toDoc(baseLocal('b', { trackPlayCounts: { k1: 2 } }));
  const invalidRemote = Object.assign({}, toDoc(baseLocal('c', { trackPlayCounts: { k1: 100 } })), {
    counters: { trackPlayCounts: { k1: -100 } },
  });
  const merged = fromDocs(a, [validRemote, invalidRemote]);
  // only a (1) + b (2) count -- c's negative counter makes the whole row invalid
  assert.equal(merged.totals.counters.trackPlayCounts.k1, 3);
});
