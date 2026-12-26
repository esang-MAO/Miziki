/* ================= Day Arc v2: Day view dial rendering (PR 4, gesture PR 5) =================
   The DOM-painting half of dial.js's dialStateAt() — renderDialView()
   reads S, computes the state once via dialStateAt(), and writes it into
   the new markup miziki.html's #sundownDayView carries (§4.1/§4.2). Called
   from player/clock.js's drawSun(), the one place already recomputing the
   day position on a steady ~220ms cadence while the app is visible — no
   new timer, same "reuse the loop that's already ticking" precedent
   skyGradientStops()/syncNychthemeronTheme() already follow there; also
   called directly from dial-gesture.js's setPreviewMinutes() on every
   drag/keyboard change, so a preview update never waits for the next
   tick.

   Always paints nowClock() (real clock, or real clock + S.previewMin
   while previewing — the same single state every other Sundown readout
   already follows), never a half-dragged intermediate angle: the drag
   gesture (dial-gesture.js) writes S.previewMin first, then calls this to
   repaint from that new, settled value, so there's exactly one source of
   truth for "what time is the dial showing" at any instant. The old
   day-arc SVG/phase-block/"Now playing at" row this view's dial replaced
   visually is gone outright now (TR4, docs/19_PLAYER.md) — player/
   clock.js's drawSun() writes the sidebar's own mirror ids
   (#sidePhaseName etc.) directly instead. */
import { S } from '../state.js';
import { $ } from '../util/dom.js';
import { nowClock } from './solar.js';
import { dialStateAt, soundCardsAt } from './dial.js';

// The dial's own ring sits at the outer 17% of its radius (§4.1) — the
// sun-record marker and the sunrise/sunset ticks are drawn at the ring's
// own mid-radius, a fraction of the dial's half-size, kept here as a
// named constant rather than repeated at each call site below.
const RING_MID_RADIUS_FRAC = 0.915;

function polarOffset(angleDeg, radiusPx) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: radiusPx * Math.sin(rad), y: -radiusPx * Math.cos(rad) };
}

function paintMarker(el, dial, angleDeg) {
  if (!el || angleDeg === null) return;
  const r = (dial.clientWidth / 2) * RING_MID_RADIUS_FRAC;
  const { x, y } = polarOffset(angleDeg, r);
  el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
}

// SD2 (docs/74_SUNDOWN.md): one layer, its colours worked out from the time
// on every paint (arc.js's skyStopsAt()), so the sky is never behind the
// dial. Written only when it changes, since a new gradient is a full
// repaint of the layer.
let lastSky = null;
function paintSky(stops) {
  const layer = $('#sdSky');
  const next = verticalGradient(stops);
  if (!layer || next === lastSky) return;
  lastSky = next;
  layer.style.background = next;
}

function verticalGradient(stops) {
  // §3.5B's own stop positions: 0, 28, 50, 66, 82, 100%.
  const pct = [0, 28, 50, 66, 82, 100];
  return 'linear-gradient(180deg, ' + stops.map((c, i) => c + ' ' + pct[i] + '%').join(', ') + ')';
}

function conicGradientFromRingStops(stops) {
  if (!stops || !stops.length) return null;
  // skyRingStops() already returns {min, color} sorted by minute-of-day
  // (0..1440); `from 180deg` rotates the gradient's own 0% so min=0
  // (midnight) lands at the bottom and min=720 (noon) lands at the top —
  // the same mapping dial.js's angleDegAt() uses, so the ring and the
  // marker/ticks always agree on where "now" sits.
  const parts = stops.map(s => s.color + ' ' + ((s.min / 1440) * 100).toFixed(2) + '%');
  return 'conic-gradient(from 180deg at 50% 50%, ' + parts.join(', ') + ')';
}

// RW1 (docs/23_RHYTHM_AND_WEAR.md): the thin amber arc that overlays the
// ring from solar midnight to now while the platter is rising —
// st.risingArc is null the rest of the time (dial.js), which just clears
// this layer back to transparent.
export function risingArcGradient(arc) {
  if (!arc) return 'none';
  // No `from`: these angles are angleDegAt()'s own, already 0 at noon, the
  // top, like CSS's. (The ring below counts minutes from midnight instead,
  // which is what its `from 180deg` is for. Sharing it drew this arc over
  // the afternoon.)
  const from = ((arc.fromDeg % 360) + 360) % 360, to = ((arc.toDeg % 360) + 360) % 360;
  // angleDegAt() only ever moves forward through the night (it never
  // wraps backward across this short a span), but a wrapped pair
  // (fromDeg just before 360, toDeg just after 0) still needs its `to`
  // pushed a full turn ahead so the gradient sweeps the short, correct
  // way instead of the long way around.
  const toAdj = to < from ? to + 360 : to;
  return 'conic-gradient(at 50% 50%, transparent ' + from.toFixed(2) + 'deg, var(--amber) ' + from.toFixed(2) + 'deg, var(--amber) ' + toAdj.toFixed(2) + 'deg, transparent ' + toAdj.toFixed(2) + 'deg)';
}

function paintDayView(dial, st) {
  const ring = $('#dayDialRing');
  if (ring) ring.style.background = conicGradientFromRingStops(st.ringStops) || '';

  const risingArc = $('#dayDialRisingArc');
  if (risingArc) risingArc.style.background = risingArcGradient(st.risingArc);

  paintSky(st.skyStops);

  // SD1 (docs/74_SUNDOWN.md): the label is the time and the way back to it:
  // amber "Now" while live, cream "Back to now" while previewing, when it's
  // the button dial-gesture.js wires. Live, it has nothing to do, so it's
  // left out of the tab order and VoiceOver.
  const previewing = S.previewMin !== 0;
  const wrap = $('#dayDialWrap'), label = $('#dayDialNow');
  const time = $('#dayDialTime'), ampm = $('#dayDialAmPm'), live = $('#dayDialLive');
  if (time) time.textContent = st.timeBig;
  if (ampm) ampm.textContent = st.timeAmPm;
  if (live) live.textContent = previewing ? 'Back to now' : 'Now';
  if (wrap) wrap.classList.toggle('previewing', previewing);
  if (label) {
    label.setAttribute('aria-hidden', String(!previewing));
    label.setAttribute('tabindex', previewing ? '0' : '-1');
  }

  const phaseWordEl = $('#sdPhaseWord');
  if (phaseWordEl) phaseWordEl.textContent = st.phaseWord;
  const trendWordEl = $('#sdTrendWord'), rateWordEl = $('#sdRateWord');
  if (trendWordEl) trendWordEl.textContent = st.trend;
  if (rateWordEl) rateWordEl.textContent = st.rateText;

  // §4.4a: "the dial exposes role='slider' with aria-valuetext" — role
  // and the static valuemin/valuemax live on the element itself
  // (miziki.html); only the live value changes here, same as every other
  // per-tick text write in this function.
  dial.setAttribute('aria-valuenow', String(st.ariaValueNow));
  dial.setAttribute('aria-valuetext', st.ariaValueText);

  paintMarker($('#dayDialMarker'), dial, st.markerAngleDeg);
  paintMarker($('#dayDialSunriseTick'), dial, st.sunriseAngleDeg);
  paintMarker($('#dayDialSunsetTick'), dial, st.sunsetAngleDeg);
  // FS12 point 2: "four small cream ticks at sunrise, noon, sunset and
  // solar midnight" — noon/midnight sit at fixed angles (the dial's own
  // "noon at the top" orientation, §4.1), unlike the sun-driven pair above.
  paintMarker($('#dayDialNoonTick'), dial, 0);
  paintMarker($('#dayDialMidnightTick'), dial, 180);

  paintSunTimes(st);
}

// SD3 (docs/74_SUNDOWN.md): the row under the dial. With a real location,
// both times, the next one bold. Without one the sunset is worked out from
// the clock's time zone, so it reads "about", and the button takes
// sunrise's place. S.sun.ask is location.js's own state.
function paintSunTimes(st) {
  const sunset = $('#sdSunset'), sunrise = $('#sdSunrise'), ask = $('#useLocationBtn');
  const known = S.sun.lat !== null;
  const askable = !known && (S.sun.ask === 'ask' || S.sun.ask === 'asking');
  if (sunset) {
    sunset.textContent = 'Sunset ' + (known ? '' : 'about ') + st.sunsetLabel;
    sunset.classList.toggle('next', !known || st.nextEvent === 'sunset');
  }
  if (sunrise) {
    sunrise.hidden = askable;
    sunrise.textContent = S.sun.ask === 'off' && !known ? 'Location is off' : 'Sunrise ' + (known ? '' : 'about ') + st.sunriseLabel;
    sunrise.classList.toggle('next', known && st.nextEvent === 'sunrise');
  }
  if (ask) {
    ask.hidden = !askable;
    ask.disabled = S.sun.ask === 'asking';
  }
}

const CARD_ID = { wow: 'sdCharWow', sat: 'sdCharSat', soft: 'sdCharSoft', comp: 'sdCharComp' };

// §4.3 item 4: "The white tick is the user's own Character setting. The
// amber fill is where the time of day has moved it." — paints each of
// soundCardsAt()'s four cards' word + track.
function paintCharCards(now) {
  const intensity = S.mode === 'pure' ? 'off' : S.charDrift;
  const cards = soundCardsAt(S.char, now, S.sun, intensity);
  for (const c of cards) {
    const idBase = CARD_ID[c.key];
    const wordEl = $('#' + idBase + 'Word'), fillEl = $('#' + idBase + 'Fill'), tickEl = $('#' + idBase + 'Tick');
    if (wordEl) wordEl.textContent = c.word;
    if (fillEl) fillEl.style.width = c.nowPct + '%';
    if (tickEl) tickEl.style.left = c.userPct + '%';
  }
}

// renderDialView() — null-guarded on #dayDial the same way every other
// optional id in drawSun() already is, since the Sundown route's own
// markup (and this dial with it) isn't in every test harness that loads
// player/clock.js. RF9 (docs/12_REFINE.md) removed the Sound view's own
// second dial — paintCharCards() paints unconditionally now (it already
// null-guards on its own ids) rather than behind that dial's own
// existence, since it isn't dial-dependent. Ken (2026-12-17) removed the
// "Tone today" chart that used to paint alongside it.
export function renderDialView() {
  const dayDial = $('#dayDial');
  if (!dayDial) return;

  const settings = { mode: S.mode, auto: S.auto, target: S.target, paceMode: S.pace };
  const now = nowClock();
  const st = dialStateAt(now, S.sun, settings);

  paintDayView(dayDial, st);
  paintCharCards(now);
}
