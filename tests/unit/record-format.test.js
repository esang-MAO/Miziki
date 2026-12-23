// AU9 (docs/16_AUDIO.md §5): the pure 45 RPM leaf -- side splitting, the
// format table, the personal override, and the rotation helper. No
// imports in the module under test, so none in this file either.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RPM_33, RPM_45, SEVEN_INCH_MAX_SEC, TEN_INCH_MAX_SEC, TWELVE_SINGLE_MAX_SEC,
  bestSideCut, bestSideCuts, DOUBLE_LP_SIDE_CAP_SEC, sideLengthsFromDurations, formatForLongestSide, recordFormat,
  albumRecordFormat, rotationHz,
  formatRecordName, formatChipText, formatSpeedText, sideCapacitySec, sideFullness,
  formatWireCode, formatFromWireCode, platterSizeAttr, platterSpeedAttr,
} from '../../src/record-art/format.js';

test('bestSideCut: fewer than two durations has no meaningful cut', () => {
  assert.equal(bestSideCut([]), 0);
  assert.equal(bestSideCut([400]), 1);
});

test('bestSideCut: two durations always cut at 1', () => {
  assert.equal(bestSideCut([600, 60]), 1);
  assert.equal(bestSideCut([10, 600]), 1);
});

test('bestSideCut: three durations balance by time', () => {
  // k=1: |100-400|=300; k=2: |200-300|=100
  assert.equal(bestSideCut([100, 100, 300]), 2);
});

test('bestSideCut: an even number of equal tracks cuts in the middle', () => {
  assert.equal(bestSideCut([600, 600, 600, 600]), 2);
});

test('bestSideCut: a very uneven set of lengths still finds the closest split', () => {
  // k=1:|10-520|=510; k=2:|510-20|=490; k=3:|520-10|=510
  assert.equal(bestSideCut([10, 500, 10, 10]), 2);
});

test('bestSideCut: an exact tie keeps the earlier cut', () => {
  // five equal tracks: k=2 and k=3 both give a diff of one unit
  assert.equal(bestSideCut([1, 1, 1, 1, 1]), 2);
});

// CC5 (docs/34_CARE_AND_CONTROL.md point 1/6): bestSideCuts() generalizes
// bestSideCut() to more than two sides, minimizing Σ(side − mean)² while
// keeping track order, with a heavy penalty on any side over
// DOUBLE_LP_SIDE_CAP_SEC so the DP avoids one wherever a split can.
test('bestSideCuts: two sides gives the identical cut bestSideCut() picks', () => {
  assert.deepEqual(bestSideCuts([100, 100, 300], 2), [bestSideCut([100, 100, 300])]);
  assert.deepEqual(bestSideCuts([10, 500, 10, 10], 2), [bestSideCut([10, 500, 10, 10])]);
  assert.deepEqual(bestSideCuts([1, 1, 1, 1, 1], 2), [bestSideCut([1, 1, 1, 1, 1])]);
});

test('bestSideCuts: four sides balance by time, keeping track order', () => {
  // eight equal 300s tracks: the balanced 4-way split is two tracks a side.
  const cuts = bestSideCuts(new Array(8).fill(300), 4);
  assert.deepEqual(cuts, [2, 4, 6]);
});

test('bestSideCuts: an empty list or fewer than two sides returns no cuts', () => {
  assert.deepEqual(bestSideCuts([], 4), []);
  assert.deepEqual(bestSideCuts([100, 200], 1), []);
  assert.deepEqual(bestSideCuts([100, 200], 0), []);
});

function sideSums(durations, cuts){
  const sums = [];
  let prev = 0;
  for(const c of [...cuts, durations.length]){
    sums.push(durations.slice(prev, c).reduce((s, d) => s + d, 0));
    prev = c;
  }
  return sums;
}

test('bestSideCuts: avoids a side over the cap whenever a split can', () => {
  // 70 minutes over 4 roughly-equal tracks: an even 4-way split keeps
  // every side at ~17.5 min, under DOUBLE_LP_SIDE_CAP_SEC (22 min) --
  // the DP should land there rather than on some other partition.
  const durations = [17.5 * 60, 17.5 * 60, 17.5 * 60, 17.5 * 60];
  assert.ok(sideSums(durations, bestSideCuts(durations, 4)).every(s => s <= DOUBLE_LP_SIDE_CAP_SEC));
});

test("bestSideCuts: unavoidable overage still picks the balanced split, not fewer-but-bigger violations", () => {
  // Four equal 700s tracks split 2 ways: total 2800s, so *some* side has
  // to be at least 1400s -- over the 1320s cap either way, unavoidably.
  // The balanced cut (1400/1400, two sides a little over) must still
  // beat an unbalanced one (700/2100, one side a lot over, the other
  // comfortably under) -- a flat per-violation penalty would get this
  // backwards, since 700/2100 has only one violating side.
  const durations = [700, 700, 700, 700];
  assert.deepEqual(bestSideCuts(durations, 2), [2]);
});

test('sideLengthsFromDurations: empty, one, two and several tracks', () => {
  assert.deepEqual(sideLengthsFromDurations([]), [0]);
  assert.deepEqual(sideLengthsFromDurations([250]), [250]);
  assert.deepEqual(sideLengthsFromDurations([600, 60]), [600, 60]);
  assert.deepEqual(sideLengthsFromDurations([100, 100, 300]), [200, 300]);
});

test('formatForLongestSide: the table\'s four boundaries', () => {
  assert.deepEqual(formatForLongestSide(0), { size: '7"', speed: RPM_45 });
  // FL1 (docs/69_SHORTER_45_LIMITS.md): the middle figures Ken chose
  assert.equal(SEVEN_INCH_MAX_SEC, 5 * 60);
  assert.equal(TEN_INCH_MAX_SEC, 9 * 60);
  assert.equal(TWELVE_SINGLE_MAX_SEC, 13 * 60);
  assert.deepEqual(formatForLongestSide(SEVEN_INCH_MAX_SEC), { size: '7"', speed: RPM_45 });
  assert.deepEqual(formatForLongestSide(SEVEN_INCH_MAX_SEC + 1), { size: '10"', speed: RPM_45 });
  assert.deepEqual(formatForLongestSide(TEN_INCH_MAX_SEC), { size: '10"', speed: RPM_45 });
  assert.deepEqual(formatForLongestSide(TEN_INCH_MAX_SEC + 1), { size: '12"', speed: RPM_45 });
  assert.deepEqual(formatForLongestSide(TWELVE_SINGLE_MAX_SEC), { size: '12"', speed: RPM_45 });
  assert.deepEqual(formatForLongestSide(TWELVE_SINGLE_MAX_SEC + 1), { size: '12"', speed: RPM_33 });
});

test('recordFormat: auto reads straight off the table', () => {
  assert.deepEqual(recordFormat(100, 'auto'), { size: '7"', speed: RPM_45 });
  assert.deepEqual(recordFormat(1000, undefined), { size: '12"', speed: RPM_33 });
});

test('recordFormat: 33 is always a 12", skipping the table\'s own speed', () => {
  assert.deepEqual(recordFormat(100, '33'), { size: '12"', speed: RPM_33 });
  assert.deepEqual(recordFormat(1000, '33'), { size: '12"', speed: RPM_33 });
});

test('recordFormat: 45 still sizes itself from the table, including the 10" band', () => {
  assert.deepEqual(recordFormat(100, '45'), { size: '7"', speed: RPM_45 });
  assert.deepEqual(recordFormat(SEVEN_INCH_MAX_SEC + 1, '45'), { size: '10"', speed: RPM_45 });
  assert.deepEqual(recordFormat(TEN_INCH_MAX_SEC, '45'), { size: '10"', speed: RPM_45 });
  assert.deepEqual(recordFormat(1000, '45'), { size: '12"', speed: RPM_45 });
});

test('albumRecordFormat: picks the longest of the given side lengths', () => {
  assert.deepEqual(albumRecordFormat([100, 1000], 'auto'), { size: '12"', speed: RPM_33 });
  assert.deepEqual(albumRecordFormat([], 'auto'), { size: '7"', speed: RPM_45 });
});

test('rotationHz: 33⅓ and 45, at full speed and a Sundown rate', () => {
  assert.ok(Math.abs(rotationHz(RPM_33, 1) - 0.5556) / 0.5556 < 0.01);
  assert.ok(Math.abs(rotationHz(RPM_45, 1) - 0.75) / 0.75 < 0.01);
  assert.ok(Math.abs(rotationHz(RPM_45, 0.8) - 0.6) / 0.6 < 0.01);
});

test('rotationHz: falls back to 33⅓ for a falsy rpm, and rate 1 for a falsy rate', () => {
  assert.equal(rotationHz(0, 1), rotationHz(RPM_33, 1));
  assert.equal(rotationHz(RPM_45, 0), rotationHz(RPM_45, 1));
});

// AU10 (docs/16_AUDIO.md §5): text and the dead-wax radius, both derived
// from the same table above.
test('formatRecordName: one name per cell, "unremarkable" 33⅓ reads LP', () => {
  assert.equal(formatRecordName({size:'7"', speed:RPM_45}), '7″ SINGLE');
  assert.equal(formatRecordName({size:'10"', speed:RPM_45}), '10″ EP');
  assert.equal(formatRecordName({size:'12"', speed:RPM_45}), '12″ EP');
  assert.equal(formatRecordName({size:'12"', speed:RPM_33}), '12″ LP');
  assert.equal(formatRecordName(null), '');
});

test('formatSpeedText: 45 or 33⅓, nothing else', () => {
  assert.equal(formatSpeedText(RPM_45), '45');
  assert.equal(formatSpeedText(RPM_33), '33⅓');
});

test('formatChipText: "size · speed", empty for no format', () => {
  assert.equal(formatChipText({size:'7"', speed:RPM_45}), '7" · 45');
  assert.equal(formatChipText({size:'12"', speed:RPM_33}), '12" · 33⅓');
  assert.equal(formatChipText(null), '');
});

test('sideCapacitySec: the table\'s own four capacities, falling back to an LP\'s own 22 minutes', () => {
  assert.equal(sideCapacitySec({size:'7"', speed:RPM_45}), SEVEN_INCH_MAX_SEC);
  assert.equal(sideCapacitySec({size:'10"', speed:RPM_45}), TEN_INCH_MAX_SEC);
  assert.equal(sideCapacitySec({size:'12"', speed:RPM_45}), TWELVE_SINGLE_MAX_SEC);
  assert.equal(sideCapacitySec({size:'12"', speed:RPM_33}), 22 * 60);
  assert.equal(sideCapacitySec(null), TWELVE_SINGLE_MAX_SEC);
});

test('sideFullness: 0..1, clamped, matching the format\'s own capacity', () => {
  const lp = {size:'12"', speed:RPM_33};
  assert.equal(sideFullness(0, lp), 0);
  assert.equal(sideFullness(22 * 60, lp), 1);
  assert.equal(sideFullness(44 * 60, lp), 1); // clamped, never past full
  assert.ok(Math.abs(sideFullness(11 * 60, lp) - 0.5) < 0.001);
});

// AU11 (docs/16_AUDIO.md §5): the short wire code a record's own
// automatic format is published as -- one code per table cell, round-
// tripping through formatFromWireCode() back to the same {size, speed}
// shape every other reader in this file already uses.
test('formatWireCode: one code per table cell', () => {
  assert.equal(formatWireCode({size:'7"', speed:RPM_45}), '7-45');
  assert.equal(formatWireCode({size:'10"', speed:RPM_45}), '10-45');
  assert.equal(formatWireCode({size:'12"', speed:RPM_45}), '12-45');
  assert.equal(formatWireCode({size:'12"', speed:RPM_33}), '12-33');
  assert.equal(formatWireCode(null), null);
});

test('formatFromWireCode: decodes each known code back to its format', () => {
  assert.deepEqual(formatFromWireCode('7-45'), {size:'7"', speed:RPM_45});
  assert.deepEqual(formatFromWireCode('10-45'), {size:'10"', speed:RPM_45});
  assert.deepEqual(formatFromWireCode('12-45'), {size:'12"', speed:RPM_45});
  assert.deepEqual(formatFromWireCode('12-33'), {size:'12"', speed:RPM_33});
});

test('formatFromWireCode: an unrecognized or missing code reads as unknown, not a guess', () => {
  assert.equal(formatFromWireCode('garbage'), null);
  assert.equal(formatFromWireCode(null), null);
  assert.equal(formatFromWireCode(undefined), null);
});

test('formatWireCode/formatFromWireCode: round-trips every value formatForLongestSide can produce', () => {
  for(const longest of [0, 60, SEVEN_INCH_MAX_SEC, SEVEN_INCH_MAX_SEC + 1, TEN_INCH_MAX_SEC,
    TEN_INCH_MAX_SEC + 1, TWELVE_SINGLE_MAX_SEC, TWELVE_SINGLE_MAX_SEC + 1]){
    const f = formatForLongestSide(longest);
    assert.deepEqual(formatFromWireCode(formatWireCode(f)), f);
  }
});

// SZ1 (docs/26_SIZES_AND_ZOETROPES.md): the one size attribute every
// per-size platter/label/adapter CSS rule keys off, for each of the four
// format cells.
test('platterSizeAttr: bare digits, one per format cell', () => {
  assert.equal(platterSizeAttr({size:'7"', speed:RPM_45}), '7');
  assert.equal(platterSizeAttr({size:'10"', speed:RPM_45}), '10');
  assert.equal(platterSizeAttr({size:'12"', speed:RPM_45}), '12');
  assert.equal(platterSizeAttr({size:'12"', speed:RPM_33}), '12');
});

test('platterSizeAttr: a missing format reads as 12″, never a guess at a smaller size', () => {
  assert.equal(platterSizeAttr(null), '12');
  assert.equal(platterSizeAttr(undefined), '12');
  assert.equal(platterSizeAttr({}), '12');
});

// SZ2 (docs/26_SIZES_AND_ZOETROPES.md): the zoetrope ring's other key.
test('platterSpeedAttr: 45 for any 45, 33 for a 33⅓ LP or a missing format', () => {
  assert.equal(platterSpeedAttr({size:'7"', speed:RPM_45}), '45');
  assert.equal(platterSpeedAttr({size:'10"', speed:RPM_45}), '45');
  assert.equal(platterSpeedAttr({size:'12"', speed:RPM_45}), '45');
  assert.equal(platterSpeedAttr({size:'12"', speed:RPM_33}), '33');
  assert.equal(platterSpeedAttr(null), '33');
  assert.equal(platterSpeedAttr(undefined), '33');
});

test('MZF-1 rule 5: bestSideCuts steers its cuts off a forbidden one, and bestSideCut with no badCut is unchanged', async () => {
  const { bestSideCut, bestSideCuts } = await import('../../src/record-art/format.js');
  const d = [400, 400, 400, 400, 400, 400, 400, 400];
  assert.deepEqual(bestSideCuts(d, 4), [2, 4, 6]);
  const cuts = bestSideCuts(d, 4, k => k === 4);
  assert.ok(!cuts.includes(4), 'no cut between the 4th and 5th songs');
  assert.equal(cuts.length, 3);
  assert.equal(bestSideCut([1, 2, 3, 4]), bestSideCut([1, 2, 3, 4], () => false));
  assert.equal(bestSideCut([5, 5], () => true), 1, 'the only cut stands');
  assert.deepEqual(bestSideCuts([600, 600, 600, 600, 600, 600, 600, 600], 4, k => k === 4), [2, 4, 6], 'kept when every other split runs a side over 22:00');
});
