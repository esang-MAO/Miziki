/* ================= listening rhythm (DA5, docs/DAY_ARC.md; windowed RF22) =================
   What the Listening screen and a friend's crate say about when a listener
   plays: the time-of-day colours, the season's one-line verdict
   (seasonVerdict()), the "record for each part of the day" list
   (renderBestPerPhaseList()), and a friend's shared ring.

   The season's own ring, percentages and play count are gone from the
   Listening screen (docs/77_SEASON_GROOVE.md): profile/season-groove.js
   draws the season there now. The ring lives on only in
   renderSharedRhythmCard(), a friend's already-shared {verdict, shares}
   snapshot, which has no records to draw a groove from (src/sync/backup.js's
   buildRhythmPayload()).

   The verdict is counted from S.phasePlayCountsByDay over the season on
   screen, by the real clock only (src/history/played.js's
   incrementTrackPlay()), so previewing the day never moves it. */
import { S } from '../state.js';
import { el } from '../util/dom.js';
import {
  PHASES, RHYTHM_MIN_PLAYS, RHYTHM_WINDOW_DAYS, computeRhythmShares, rhythmVerdictLabel,
  bestAlbumPerPhase, windowedPhaseCounts, seasonAtOffset, sumBucketsInRange, mergeCounts,
} from '../sundown/rhythm.js';
import { PHASE_NAME } from '../sundown/spin-wording.js';

// docs/design/day-arc/README.md's own "Phase colours (DA5 ring, legend
// and phase accents)" table, dark theme only — every other phase-colored
// surface this engagement has shipped (the day arc itself, DA3) already
// stays dark-theme-only in both app themes too, since none of
// src/styles/22-theme.css's light-theme overrides touch phase colors
// either; the README's own "darken until >=3:1" instruction for light
// theme was noted here, not acted on, until CR8 below.
// CR8 (docs/13_CRATE.md point 3): Golden's own #FFB85E -> #F2B35C, the
// same fix and the same reason as player/clock.js's own duplicate of this
// table (see that file's comment) -- kept in sync by hand, same as every
// other value these two tables already share.
// Exported (SH6, docs/18_SHARE.md): the season share card's own ring
// reuses this exact table rather than a second copy — "a seven-wedge
// conic ring in PHASE_COLOR order from rhythm-card.js (export the
// table)." Dark-theme values only, same as every other reader of this
// table (see the comment above) — a share card has no light/dark theme
// of its own to react to.
export const PHASE_COLOR = {
  night: '#8E7CC3', dawn: '#E7A7B8', morning: '#9FD8E8', midday: '#EFE9DF',
  afternoon: '#D9C7A0', golden: '#F2B35C', twilight: '#FF9E2C',
};

// Light's own seven (docs/77_SEASON_GROOVE.md): it had four colours for the
// seven times of day, fine for a ring that names each one beside it, but
// night and morning would be the same groove. Each keeps its dark twin's
// hue and clears 3:1 on light's darkest sky (tests/unit/season-groove.test.js).
// Hex, not var(): these go into a conic-gradient() string and SVG strokes.
export const PHASE_COLOR_LIGHT = {
  night: '#5A4A94', dawn: '#A64B6A', morning: '#22718C', midday: '#7A736A',
  afternoon: '#7C6A2E', golden: '#A8650F', twilight: '#B4451C',
};

function isLightTheme(){
  // Defensive against a test harness's own minimal document stub (no
  // documentElement/matchMedia at all) -- the same "no document.documentElement
  // means no theme, read as dark" default every other document-dependent
  // check in this codebase already falls back to.
  try{
    const pinned = document.documentElement.dataset.theme;
    if(pinned === 'light') return true;
    if(pinned === 'dark') return false;
    // Auto, nothing pinned -- the same device-scheme check 22-theme.css's
    // own @media (prefers-color-scheme: light) block already keys off.
    return matchMedia('(prefers-color-scheme: light)').matches;
  }catch(_e){ return false; }
}

export function phaseColors(){
  return isLightTheme() ? PHASE_COLOR_LIGHT : PHASE_COLOR;
}

// A plain conic-gradient built from each phase's own share, in PHASES'
// fixed order — pure CSS, no SVG/canvas needed for a ring this simple.
function ringGradient(shares){
  const colors = phaseColors();
  let acc = 0;
  const stops = PHASES.map(p => {
    const start = acc * 360;
    acc += shares[p] || 0;
    return `${colors[p]} ${start}deg ${acc * 360}deg`;
  });
  return `conic-gradient(${stops.join(', ')})`;
}

function legendRow(phase, share){
  const row = el('div', 'rhythm-legend-row');
  const dot = el('span', 'rhythm-dot');
  dot.style.background = phaseColors()[phase];
  row.appendChild(dot);
  row.appendChild(el('span', 'rhythm-legend-label', PHASE_NAME[phase]));
  row.appendChild(el('span', 'rhythm-legend-pct', Math.round(share * 100) + '%'));
  return row;
}

// disp.name/disp.artist trace back to a file's own embedded tag text
// (the same snapshot history/achievements.js's topAlbums() already
// reads) — built with el()/textContent throughout, never innerHTML, the
// same rule every other tag-derived string in this app already follows.
function recordRow(phase, albumId){
  const disp = S.albumDisplay[albumId] || { name: albumId, artist: '', art: null };
  const row = el('div', 'rhythm-record-row');
  const art = el('span', 'rhythm-record-art');
  if(disp.art){ const im = document.createElement('img'); im.src = disp.art; im.alt = ''; art.appendChild(im); }
  row.appendChild(art);
  const text = el('div', 'rhythm-record-text');
  text.appendChild(el('b', null, PHASE_NAME[phase]));
  text.appendChild(el('span', null, disp.name + (disp.artist ? ' — ' + disp.artist : '')));
  row.appendChild(text);
  return row;
}

// The ring, its legend and the verdict: a friend's shared snapshot only.
function buildCard(verdict, shares, centerLines){
  const card = el('div', 'rhythm-card');
  card.appendChild(el('div', 'rhythm-card-head', 'Listening rhythm'));

  const top = el('div', 'rhythm-top');
  const ring = el('div', 'rhythm-ring');
  ring.style.background = ringGradient(shares);
  const center = el('div', 'rhythm-ring-center');
  centerLines.forEach(([tag, text]) => center.appendChild(el(tag, null, text)));
  ring.appendChild(center);
  top.appendChild(ring);

  const legend = el('div', 'rhythm-legend');
  PHASES.forEach(p => { if(shares[p] > 0) legend.appendChild(legendRow(p, shares[p])); });
  top.appendChild(legend);
  card.appendChild(top);

  card.appendChild(el('div', 'rhythm-verdict', verdict));
  return card;
}

// The season's verdict in a sentence, or '' for a season with fewer than 20
// counted plays (QC3, docs/24_QUIET_COUNTS.md: nothing is drawn below the
// gate). `offset` is the Listening screen's own ‹ › position (GS9,
// docs/30_GROOVES_AND_SHELF.md): 0 is RF22's rolling 90 days, anything else
// the calendar season that many back, its day buckets still in range summed
// with what has already been folded into S.seasonSummaries.
export function seasonVerdict(offset = 0){
  let counts;
  if(offset === 0){
    counts = windowedPhaseCounts(S.phasePlayCountsByDay, Date.now(), RHYTHM_WINDOW_DAYS);
  } else {
    const season = seasonAtOffset(Date.now(), -offset);
    const summary = (S.seasonSummaries[season.key] && S.seasonSummaries[season.key].phases) || {};
    counts = mergeCounts(sumBucketsInRange(S.phasePlayCountsByDay, season.startMs, season.endMs), summary);
  }
  const { total, shares } = computeRhythmShares(counts);
  return total < RHYTHM_MIN_PLAYS ? '' : rhythmVerdictLabel(shares);
}

// GS9 point 3: "a record for each part of the day (existing
// bestAlbumPerPhase, phases with plays only)" — lifetime S.albumPhaseCounts,
// never windowed/season-scoped, shown "below a divider" on the Listening
// screen. Returns false when there's nothing
// to show (no phase has a best album yet) so the caller can skip the
// divider too, the same "skip the row entirely" shape storeLastSpunRow()
// uses elsewhere.
export function renderBestPerPhaseList(host){
  const best = bestAlbumPerPhase(S.albumPhaseCounts);
  const withRecords = PHASES.filter(p => best[p]);
  if(!withRecords.length) return false;
  const list = el('div', 'rhythm-records');
  withRecords.forEach(p => list.appendChild(recordRow(p, best[p])));
  host.appendChild(list);
  return true;
}

// A friend's own shared rhythm, read straight off whatever
// MizikiSocial.loadProfile()'s own get_listening_rhythm() call already
// fetched (src/social/screens/friend-store.js) — `rhythm` is exactly
// {verdict, shares}, the one payload shape DA5 point 3 allows a device to
// ever publish: no raw play counts (so the ring's own centre carries no
// number here, unlike the local card's), and no per-phase "best record"
// list (that's never part of what gets shared at all — see
// src/sync/backup.js's buildRhythmPayload()). `rhythm` itself is already
// null-checked by the one caller before this is ever invoked.
export function renderSharedRhythmCard(host, rhythm){
  host.innerHTML = '';
  host.appendChild(buildCard(rhythm.verdict, rhythm.shares, [['span', '♪']]));
}
