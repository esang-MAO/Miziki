import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayEvents, dayPosition } from '../../src/sundown/day.js';
import { angleDegAt, angleDeltaMinutes, nextSunEvent, hearOffset, dialStateAt, soundCardsAt } from '../../src/sundown/dial.js';
import { PHASE_NAME } from '../../src/sundown/spin-wording.js';

// src/sundown/dial.js has no DOM/`S`-mutating top level — no mocking
// needed, same precedent as arc.test.js/day.test.js/solar.test.js.

const COLUMBIA = { lat: 39.20, lon: -76.86 };
const DATE = new Date('2025-03-20T12:00:00Z');
const SUN = dayEvents(DATE, COLUMBIA.lat, COLUMBIA.lon);
const plus = (t, min) => new Date(t.getTime() + min * 60000);
const settings = (over = {}) => ({ mode: 'vinyl', auto: true, target: 0.85, paceMode: 'window', ...over });

test('angleDegAt: 0 at noon (top), 90 at 18:00, 180 at midnight, wraps for the early morning', () => {
  assert.equal(angleDegAt(new Date('2025-01-01T12:00:00')), 0);
  assert.equal(angleDegAt(new Date('2025-01-01T18:00:00')), 90);
  assert.ok(Math.abs(angleDegAt(new Date('2025-01-01T23:59:59')) - 180) < 0.01);
  // 6:00 AM -> minutesOfDay 360 -> 360/1440*360-180 = -90 -> wraps to 270
  assert.equal(angleDegAt(new Date('2025-01-01T06:00:00')), 270);
});

test('nextSunEvent: whichever of sunrise and sunset comes next, wrapping past midnight when both have already happened today', () => {
  const at = ms => nextSunEvent(new Date(ms), SUN);
  assert.equal(at(SUN.rise.getTime() - 30 * 60000), 'sunrise');
  assert.equal(at(SUN.rise.getTime() + 60000), 'sunset');
  assert.equal(at(SUN.set.getTime() - 60000), 'sunset');
  assert.equal(at(SUN.set.getTime() + 5 * 3600000), 'sunrise');
});

test('nextSunEvent: turning the dial can push `now` days past both transits, which still count from there', () => {
  const days = 3 * 24 * 3600000;
  assert.equal(nextSunEvent(new Date(SUN.rise.getTime() + days + 60000), SUN), 'sunset');
  assert.equal(nextSunEvent(new Date(SUN.set.getTime() + days + 60000), SUN), 'sunrise');
});

test('nextSunEvent: no usable sun returns null', () => {
  assert.equal(nextSunEvent(new Date(), {}), null);
  assert.equal(nextSunEvent(new Date(), null), null);
});

test('angleDeltaMinutes: converts a small clockwise angle change into forward minutes', () => {
  // 90deg (18:00) -> 100deg is +10deg forward = +40 minutes (4 min/deg).
  assert.equal(angleDeltaMinutes(100, 90), 40);
  // the reverse is exactly the negative.
  assert.equal(angleDeltaMinutes(90, 100), -40);
});

test('angleDeltaMinutes: takes the short way around a wrap, never the long way (PR 5\'s drag gesture depends on this for every pointermove sample)', () => {
  // 350deg -> 10deg is a short +20deg hop across the 0/360 seam (not -340).
  assert.equal(angleDeltaMinutes(10, 350), 80);
  // and the reverse crosses the same seam the other way.
  assert.equal(angleDeltaMinutes(350, 10), -80);
});

test('angleDeltaMinutes: exactly half a turn (180deg) is never ambiguous either direction — both signs are valid, but the magnitude must be the max, 720 minutes', () => {
  assert.equal(Math.abs(angleDeltaMinutes(270, 90)), 720);
});

test('dialStateAt: assembles the Pre-dawn state from §5\'s own table (platter rising, tone warm, phase still night)', () => {
  const t = new Date(SUN.rise.getTime() - 56 * 60000); // well within the recovery leg (which, RW1, now starts at solar midnight)
  const st = dialStateAt(t, SUN, settings());
  assert.equal(st.phase, 'night');
  assert.equal(st.trend, 'Rising');
  assert.ok(st.platterPct > 85 && st.platterPct <= 100, `platter ${st.platterPct}% is rising, between floor and full`);
  assert.ok(st.risingArc && typeof st.risingArc.fromDeg === 'number' && typeof st.risingArc.toDeg === 'number');
});

test('dialStateAt: midday matches §5\'s own Midday row (100%, Full speed, BRIGHT, AZURE)', () => {
  const st = dialStateAt(SUN.noon, SUN, settings());
  assert.equal(st.phase, dayPosition(SUN.noon, SUN).phase);
  assert.equal(st.platterPct, 100);
  assert.equal(st.trend, 'Full speed');
  assert.equal(st.tone, 'BRIGHT');
  assert.equal(st.paletteName, 'AZURE');
});

test('dialStateAt: ariaValueNow/ariaValueText (§4.4a\'s own "5:58 PM, dusk" shape) track minutes-of-day and the readable time+phase, not the raw (possibly multi-day) preview offset', () => {
  const st = dialStateAt(SUN.noon, SUN, settings());
  const expectedMinutes = Math.round(SUN.noon.getHours() * 60 + SUN.noon.getMinutes() + SUN.noon.getSeconds() / 60);
  assert.equal(st.ariaValueNow, expectedMinutes);
  assert.equal(st.ariaValueText, st.timeBig + ' ' + st.timeAmPm + ', ' + st.phaseWord.toLowerCase());
  // a multi-day-forward preview (the drag gesture's own unbounded
  // S.previewMin) must still read as a plain today's-clock value, not
  // something like "1,845 PM" — same wrap this field exists for.
  const farFuture = new Date(SUN.noon.getTime() + 5 * 24 * 3600000 + 10 * 60000);
  const farSt = dialStateAt(farFuture, SUN, settings());
  assert.ok(farSt.ariaValueNow >= 0 && farSt.ariaValueNow < 1440);
});

test('dialStateAt: night matches §5\'s own Night row (floor, Slowest, WARM, INDIGO)', () => {
  const t = new Date(SUN.set.getTime() + 6 * 3600000);
  const st = dialStateAt(t, SUN, settings());
  assert.equal(st.phase, 'night');
  assert.equal(st.platterPct, 85);
  assert.equal(st.trend, 'Slowest');
  assert.equal(st.tone, 'WARM');
  assert.equal(st.paletteName, 'INDIGO');
  assert.equal(st.risingArc, null, 'no ring arc while still at the floor');
});

test('dialStateAt: risingArc is null outside the rising trend', () => {
  const midday = dialStateAt(SUN.noon, SUN, settings());
  assert.equal(midday.risingArc, null);
});

test('dialStateAt: carries sunrise/sunset labels and ring/sky stops straight from arc.js, with no usable sun falling back cleanly', () => {
  const st = dialStateAt(SUN.noon, SUN, settings());
  assert.ok(/^\d{1,2}:\d{2} [AP]M$/.test(st.sunriseLabel));
  assert.ok(Array.isArray(st.ringStops) && st.ringStops.length > 0);
  assert.ok(Array.isArray(st.skyStops) && st.skyStops.length > 0);

  const noData = dialStateAt(new Date(), {}, settings());
  assert.equal(noData.sunriseLabel, '—');
  assert.equal(noData.nextEvent, null);
  assert.deepEqual(noData.ringStops, []);
});

// SD6 (docs/74_SUNDOWN.md): the sheet says what the player's pill says
test('dialStateAt: names the same phase the player does, all day long', () => {
  const words = new Set();
  for (let m = 0; m < 1440; m += 10) {
    const t = plus(SUN.noon, m - 719);
    const st = dialStateAt(t, SUN, settings());
    assert.equal(st.phaseWord, PHASE_NAME[dayPosition(t, SUN).phase]);
    words.add(st.phaseWord);
  }
  assert.deepEqual([...words].sort(), Object.values(PHASE_NAME).sort());
});

// SD2 (docs/74_SUNDOWN.md)
test('dialStateAt: in Pure the word beside the rate is Pure, day and night, never a claim about slowing', () => {
  for (const t of [SUN.noon, new Date(SUN.set.getTime() + 6 * 3600000)]) {
    const st = dialStateAt(t, SUN, settings({ mode: 'pure' }));
    assert.equal(st.trend, 'Pure');
    assert.equal(st.platterPct, 100);
  }
});

// SD4 (docs/74_SUNDOWN.md): where tonight's depth is heard
test('hearOffset: by day it is 9:30 tonight, where the record is as slow as it goes', () => {
  for (const hour of [8, 13, 17]) {
    const now = new Date(SUN.noon); now.setHours(hour, 7, 0, 0);
    if (now < SUN.rise || now > SUN.set) continue; // the runner's own time zone may put this at night
    const there = plus(now, hearOffset(now, SUN, settings()));
    assert.equal(dialStateAt(there, SUN, settings()).trend, 'Slowest');
    assert.ok(there > now && there - now < 24 * 3600000);
  }
});

test('hearOffset: later than 9:30 where dusk is', () => {
  const late = new Date(2025, 5, 21, 12), at = (h, m) => new Date(2025, 5, 21, h, m);
  const sun = { rise: at(4, 43), noon: at(13, 2), set: at(21, 21), dusk: at(22, 9) };
  const there = plus(late, hearOffset(late, sun, settings()));
  assert.ok(there >= sun.dusk && there - sun.dusk <= 10 * 60000, String(there));
  const early = { rise: at(7, 0), noon: at(12, 0), set: at(17, 0), dusk: at(17, 30) };
  assert.equal(hearOffset(late, early, settings()), 9.5 * 60);
});

test('hearOffset: nothing to hear in Off, in Pure, at night, or with no sunset', () => {
  assert.equal(hearOffset(SUN.noon, SUN, settings({ auto: false })), null);
  assert.equal(hearOffset(SUN.noon, SUN, settings({ mode: 'pure' })), null);
  assert.equal(hearOffset(plus(SUN.set, 6 * 60), SUN, settings()), null);
  assert.equal(hearOffset(SUN.noon, {}, settings()), null);
});

// --- §4.3 (PR 6): the Sound view's cards ------------

const CHAR = { wow: 0.3, sat: 0.35, soft: 0.4, comp: 0.35 };

test('soundCardsAt: Off intensity never drifts — every card\'s word is its own lowest and nowPct equals userPct', () => {
  const cards = soundCardsAt(CHAR, SUN.set, SUN, 'off');
  assert.equal(cards.length, 4);
  for (const c of cards) {
    assert.equal(c.nowPct, c.userPct, c.key + ' should not have drifted at all');
  }
  assert.equal(cards.find(c => c.key === 'wow').word, 'SLIGHT');
  assert.equal(cards.find(c => c.key === 'sat').word, 'CLEAN');
  assert.equal(cards.find(c => c.key === 'soft').word, 'OPEN');
  assert.equal(cards.find(c => c.key === 'comp').word, 'STEADY');
});

test('soundCardsAt: Full intensity at solar midnight (max warmth) drifts wow/sat/soft to their highest word, never past 100%, and always leaves bus compression exactly at the user\'s own value', () => {
  const midnight = new Date(SUN.noon.getTime() + 12 * 3600000);
  const cards = soundCardsAt(CHAR, midnight, SUN, 'full');
  assert.equal(cards.find(c => c.key === 'wow').word, 'LOOSER');
  assert.equal(cards.find(c => c.key === 'sat').word, 'WARMER');
  assert.equal(cards.find(c => c.key === 'soft').word, 'SOFT');
  assert.equal(cards.find(c => c.key === 'comp').word, 'STEADY');
  for (const key of ['wow', 'sat', 'soft']) {
    const c = cards.find(x => x.key === key);
    assert.ok(c.nowPct >= c.userPct, key + ' only ever drifts upward, per arc.js\'s own driftOffsetsAt');
    assert.ok(c.nowPct <= 100);
  }
  const comp = cards.find(c => c.key === 'comp');
  assert.equal(comp.nowPct, comp.userPct, 'bus compression is unchanged by drift (§3.4\'s own table)');
});

test('soundCardsAt: missing userChar fields default to 0 rather than throwing', () => {
  assert.doesNotThrow(() => soundCardsAt({}, SUN.noon, SUN, 'subtle'));
  assert.doesNotThrow(() => soundCardsAt(null, SUN.noon, SUN, 'subtle'));
});
