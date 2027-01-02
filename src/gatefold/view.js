/* ================= S3: gatefold album view (opens from the crate) =========
   Three flat planes in one 3D stage (the cover, its own backface-hidden
   back face as the inside-left panel, and the tracklist sitting behind it
   at the same spot) — see GATEFOLD spec §A2. GF12 (docs/29_GATEFOLD.md):
   this is the one album view everywhere — the crate, the Albums tab and
   an artist's own album drill-down (library/view.js's openAlbumFromLibrary())
   all open it through the same sealed -> single -> gatefold routing
   (crate/view.js's openCrateAlbum()).

   Only the gatefold itself lives here — a sealed record's own sealed
   front (GF8, docs/29_GATEFOLD.md), which shares gatefoldTrackIndices/
   gatefoldItemFormat with it, lives in the sibling module
   src/gatefold/sealed-front.js. */
import { S, current, touchBackupKey } from '../state.js';
import { $, el } from '../util/dom.js';
import { gatefoldSelectLabel, gatefoldCanUnfold, gatefoldTallHeight } from './select-list.js';
import { sheetHeader } from '../ui/parts.js';
import { sleep } from '../util/async.js';
import { clamp } from '../util/math.js';
import { REDUCED } from '../util/motion.js';
import { albumKey, trackIdentityKey, albumPressingTrack, selectVariant, getVariantDef } from '../record-art/tiers.js';
import { discLook, paintDiscLook, hasLookChoice, openLookPicker } from '../record-art/looks.js';
import { wearStage, wearCopy, wearPhaseWord } from '../record-art/wear.js';
import { recallLineFor } from '../history/recall.js';
import { formatRecordName, formatSpeedText, formatSizeText, platterSizeAttr, RPM_45 } from '../record-art/format.js';
import { etchingFor } from '../record-art/etchings.js';
import { paintCompanyRing, companyOfRecord } from '../record-art/company-ring.js';
import { buildBackCoverEl, buildBackCoverImageEl, getAlbumBackCoverBlob, backCoverMenuRowsVisible } from './back-cover.js';
import { albumTracks, albumOrderKey, idOf, idxOf } from '../library/model.js';
import { albumLinerNotes, albumLinerNoteIsOverride, albumLinerNotesSource, setAlbumLinerNoteOverride, clearAlbumLinerNoteOverride, albumDynamicsNote, buildDynamicsNoteEl, openPerson, openThread, openCreditsSheet, trackHasCreditsContent } from '../library/credits.js';
import { albumCreditPeople } from '../library/threads.js';
import { appendCreditGroups } from '../library/credit-rows.js';
import { prefetchStageNames } from '../library/stage-names.js';
import { leadArtistNamed } from '../library/lead-artist.js';
import { appendGatefoldThreads } from './threads.js';
import { isFavorite, toggleFavorite } from '../library/favorites.js';
import { thumbURL } from '../library/thumbs.js';
import { getCrateArtURL } from '../crate/tiers.js';
import { buildHouseSleeve, houseSleeveKind } from '../ui/house-sleeve.js';
// UN6 (docs/36_UNIFORMITY.md): the gatefold's interior takes its colour
// from the cover.
import { loadImageEl, shareDominantColor, artTint } from '../ui/art-color.js';
import { fmt } from '../util/text.js';
import { setQueue, playNext, addToQueue } from '../player/queue.js';
import { play } from '../player/transport.js';
import { hapticTick } from '../ui/haptic.js';
import { runStartSequence } from '../shell/start-sequence.js';
import { openPlayerViaSheet } from '../shell/player-overlay.js';
import { currentDayPosition } from '../sundown/solar.js';
import { isAfterSunset } from '../sundown/day.js';
import { KEPT_FOR_PHASES } from '../sundown/spin-wording.js';
import { persistAlbumKeptFor } from '../history/sessions.js';
import { runGatefoldHandoff } from '../shell/handoff.js';
import { splitSides, albumFormatFor, discGroupsFor, sideLengthsFor, albumRecordParts, companionRecordsFor, recordOfTrack } from '../shell/ceremony-timing.js';
import { albumSingles, singleOrderText } from '../library/singles.js';
import { discographyFor, loadDiscography } from '../library/discography.js';
import { FORMAT_VERSION } from '../format/plan.js';
import { openLayer, closeLayer, closeLayerThen, forceCloseLayer } from '../shell/nav-stack.js';
import { gatefoldGeometry, gatefoldRowLayout } from './geometry.js';
import { queueSave } from '../storage/meta.js';
import { openConfirmDelete, renderTracks, moverCtl, syncQueueOrder } from '../library/view.js';
import { countForAlbum, deleteAlbum, deleteTracks } from '../library/delete.js';
import { openEditSheet } from '../library/edit.js';
import { anchoredMenuTop } from '../util/menu-position.js';
import { closeDragCommits, scrolledToTop, canPullClose, startsPull, backButtonText, backButtonName,
  snapshotOriginList, recordNeighbours, canStepRecord, stepButtonState, swipeStep } from './exits.js';
import { isAlbumSealed } from '../library/sealed.js';
import { isPulledAlbum, clearPulledAlbum } from '../crate/pick.js';

// GATEFOLD spec §A3 — total ~950ms open, ~600ms close, independent of
// SLEEVE_ANIM (opening the gatefold never touches playback or the sleeve)
const GATEFOLD_ANIM = {
  liftMs: 200, swingMs: 420, holdMs: 80, pushMs: 250,   // open: 200+420+80+250 = 950
  closeMs: 600, skipMs: 120, leftPanelMs: 250,
  swingEasing: 'cubic-bezier(.4,0,.2,1)', liftEasing: 'ease-out'
};
document.documentElement.style.setProperty('--gatefold-lift-duration', GATEFOLD_ANIM.liftMs + 'ms');
document.documentElement.style.setProperty('--gatefold-swing-duration', GATEFOLD_ANIM.swingMs + 'ms');
document.documentElement.style.setProperty('--gatefold-push-duration', GATEFOLD_ANIM.pushMs + 'ms');
document.documentElement.style.setProperty('--gatefold-close-duration', GATEFOLD_ANIM.closeMs + 'ms');
document.documentElement.style.setProperty('--gatefold-swing-easing', GATEFOLD_ANIM.swingEasing);

// GF2 point 1's drag-down-to-close thresholds moved to ./exits.js (GX2),
// shared with the pull on the panel: closeDragCommits().

// GF2/GF3 (docs/29_GATEFOLD.md point 2): the one place that reads
// gatefoldGeometry() and publishes it as CSS custom properties, the same
// "compute once, push as a var" shape GATEFOLD_ANIM already uses just
// above -- 11-gatefold.css's .gf-camera/.gf-right/.gf-cover/.gf-left-cue/
// .gf-sleeve-disc-wrap/.gf-sleeve-paper read these instead
// of their own copies of the same literals. Called once at module load
// with the 12" fallback (so the vars exist before any gatefold has ever
// opened) and again from openGatefold() with the open record's own
// format (GF3) -- every GF_GEOM.* read elsewhere in this file was
// replaced by GF.geom.*, the per-open record's own resolved geometry.
function pushGatefoldGeometryVars(geom){
  document.documentElement.style.setProperty('--gf-ref-w', geom.referenceWidth + 'px');
  document.documentElement.style.setProperty('--gf-ref-h', geom.referenceHeight + 'px');
  document.documentElement.style.setProperty('--gf-panel-size', geom.panelSize + 'px');
  document.documentElement.style.setProperty('--gf-pan', geom.panDistance + 'px');
  document.documentElement.style.setProperty('--gf-pocket-size', geom.pocketSize + 'px');
  document.documentElement.style.setProperty('--gf-disc-size', geom.discDiameter + 'px');
}
pushGatefoldGeometryVars(gatefoldGeometry());

export let GF = null;   // ephemeral render state for the open gatefold; null when closed

export function isGatefoldOpen(){ return !!GF; }
// GX2 (docs/47_GATEFOLD_EXITS.md decision 9): both back buttons name where
// the record was opened from -- "‹ Crate", "‹ Albums", an artist, "‹ Search".
// The artist's name is user data, so it goes in by textContent only.
function gatefoldSetBackLabel(origin){
  for(const id of ['gfBack', 'gfFlatBack']){
    const b = document.getElementById(id);
    if(!b) continue;
    b.textContent = backButtonText(origin);
    b.setAttribute('aria-label', backButtonName(origin));
  }
}
// GX1 (docs/47_GATEFOLD_EXITS.md): the app's own chrome that stays live
// over an open record -- both direct children of body#app, alongside
// #gatefold itself, so nav-stack's applyInert() leaves them reachable.
export const GATEFOLD_LIVE_CHROME_IDS = ['miniPlayer', 'sidebar'];

// UN6 point 2: the cover's tint, worked out once per album and cached in
// memory only (never persisted — it's cheap to redo, and the underlying
// art can change via an edit). The plan calls for the crate's "M" art
// tier, but only 'S' and 'L' tiers actually exist (src/crate/tiers.js) —
// 'L' is used since getCrateArtURL() below already fetches that same
// tier for other on-screen art, so this reuses real art already being
// loaded here rather than adding a third tier.
const gfTintCache = new Map();
async function resolveGatefoldTint(albumId){
  if(gfTintCache.has(albumId)) return gfTintCache.get(albumId);
  let tint = null;
  try{
    const url = (await getCrateArtURL(albumId, 'L').catch(() => null)) || thumbURL['album:' + albumId] || null;
    if(url){
      const img = await loadImageEl(url);
      const dom = shareDominantColor(img);
      if(dom) tint = artTint(dom);
    }
  }catch(_e){ tint = null; } // falls back to CSS's own plum default below
  gfTintCache.set(albumId, tint);
  return tint;
}

function applyGatefoldTint(overlay, albumId, seq){
  resolveGatefoldTint(albumId).then(tint => {
    if(!GF || GF.seq !== seq) return; // closed/reopened to a different album meanwhile
    if(tint){
      overlay.style.setProperty('--gf-tint-from', tint.from);
      overlay.style.setProperty('--gf-tint-to', tint.to);
    } else {
      overlay.style.removeProperty('--gf-tint-from');
      overlay.style.removeProperty('--gf-tint-to');
    }
  });
}

function gatefoldViewportMode(){
  const w = window.innerWidth, h = window.innerHeight;
  if(w >= 700 && h >= 500) return 'wide';
  if(h < 640) return 'short';
  return 'normal';
}

export function updateGatefoldScale(){
  if(!GF) return;
  const s = GF.mode === 'wide' ? 1 : Math.min(window.innerWidth / GF.geom.referenceWidth, window.innerHeight / GF.geom.referenceHeight);
  document.documentElement.style.setProperty('--gf-page-scale', s);
  if(GF.tall) gatefoldMeasureTall();
  else gatefoldUpdateUnfold();
}

// GS2: the taller track list. The folded panel is the square jacket (about
// seven rows); "All N tracks" at its foot unfolds it down to just above
// the mini player (or the tab bar, with nothing loaded), hiding the info
// lines, the sleeves and the buttons under the cover while it's open, and
// "Fold up" puts it back. A record always opens folded. Only the phone
// layout has it: wide mode already shows the whole list, short mode is
// already a flat list.
// The pure parts (when it can unfold, how tall) are in select-list.js.
function gatefoldMeasureTall(){
  if(!GF) return;
  const panel = $('.gf-right');
  if(!panel) return;
  const r = panel.getBoundingClientRect();
  const h = gatefoldTallHeight(r.top, r.width, GF.geom.panelSize, gatefoldSleeveRowBudget().bottom);
  $('#gatefold').style.setProperty('--gf-tall-h', h + 'px');
}
export function gatefoldSetTall(on){
  if(!GF) return;
  const tall = !!on && gatefoldCanUnfold(GF);
  GF.tall = tall;
  const overlay = $('#gatefold');
  if(tall) gatefoldMeasureTall();
  overlay.classList.toggle('gf-tall', tall);
  if(!tall){ const list = $('#gfTracklist'); if(list) list.scrollTop = 0; }
  gatefoldUpdateUnfold();
}
export function gatefoldToggleTall(){
  if(GF) gatefoldSetTall(!GF.tall);
}
// The button shows only where it does something: folded with more tracks
// than fit, or unfolded. Select and Track order unfold the list
// themselves and fold it back on Done, so it hides while either is on
// (it would sit under their own bottom bar).
function gatefoldUpdateUnfold(){
  const btn = $('#gfUnfold');
  if(!btn) return;
  const list = $('#gfTracklist');
  const busy = !GF || GF.selecting || GF.reordering;
  const overflows = !!list && list.scrollHeight > list.clientHeight + 4;
  const shown = !busy && gatefoldCanUnfold(GF) && (GF.tall || overflows);
  btn.hidden = !shown;
  const panel = $('.gf-right');
  if(panel) panel.classList.toggle('gf-has-unfold', shown);
  if(!shown) return;
  const n = GF.trackIdx.length;
  btn.setAttribute('aria-expanded', String(!!GF.tall));
  const label = btn.querySelector('.gf-unfold-label');
  if(label) label.textContent = GF.tall ? 'Fold up' : 'All ' + n + ' tracks';
  btn.classList.toggle('gf-unfold-up', !!GF.tall);
}

// same ordering albumTracks() has always returned (spec §A4)
export function gatefoldTrackIndices(item){ return albumTracks(item.albumId); }

// null (no split) or an ordered list of {label, idx:[...]} — multi-disc
// splits by disc, a single disc of 4+ tracks splits at the midpoint, 3 or
// fewer never splits (spec §A5); track numbers still count straight through.
// Exported for its own unit test (step 7e), same precedent as angleDelta
// (scrub.js, step 3c) and computeFlickPosition (launch/intro.js, step 7c).
export function gatefoldSideSplits(trackIdx){
  // the split rule itself lives in shell/ceremony-timing.js so the side flip
  // (CEREMONY §3) reads exactly the same sides the gatefold shows
  return splitSides(trackIdx, S.tracks, S.albumSides);
}

// GX4 (docs/47_GATEFOLD_EXITS.md decision 17): a side heading's Play pill,
// only on a record with two or more sides. Each starts its side's first
// track, named "Play side A".
export function gatefoldSidePlayTargets(sides){
  if(!Array.isArray(sides) || sides.length < 2) return [];
  return sides.map(side => ({ name: 'Play side ' + side.label.replace('SIDE ', ''), first: side.idx[0] }));
}

function gatefoldNowGlyph(){
  const span = el('span','gf-now-glyph');
  span.innerHTML = '<span></span><span></span><span></span>';
  return span;
}

// GF9 (docs/29_GATEFOLD.md point 2): a long press (~450ms) opens the track
// menu instead of playing; a tap still plays exactly as before. Direction-
// locked the same ~8px way gatefoldWireGestures()'s own panel swipe is
// below, so scrolling the tracklist never also starts (or interrupts) a
// press. Exported for its own unit test, same precedent as angleDelta
// (scrub.js) and computeFlickPosition (launch/intro.js).
export const GF_LONG_PRESS_MS = 450;
export function wireGatefoldTrackLongPress(row, i, trackIdx, playHandler){
  let timer = null, start = null, longPressed = false;
  const clearTimer = () => { if(timer){ clearTimeout(timer); timer = null; } };
  row.addEventListener('pointerdown', e => {
    longPressed = false;
    start = { x: e.clientX, y: e.clientY };
    clearTimer();
    timer = setTimeout(() => {
      timer = null; longPressed = true; start = null;
      hapticTick();
      openGatefoldTrackMenu(i, trackIdx);
    }, GF_LONG_PRESS_MS);
  });
  row.addEventListener('pointermove', e => {
    if(!start) return;
    if(Math.abs(e.clientX - start.x) > 8 || Math.abs(e.clientY - start.y) > 8){ clearTimer(); start = null; }
  });
  row.addEventListener('pointerup', () => { clearTimer(); start = null; });
  row.addEventListener('pointercancel', () => { clearTimer(); start = null; });
  row.addEventListener('click', e => {
    if(longPressed){ longPressed = false; if(e.preventDefault) e.preventDefault(); return; }
    (playHandler || gatefoldPlayTrack)(trackIdx, i);
  });
}

// GF12 (docs/29_GATEFOLD.md) point 2: in reorder mode the row is a plain
// div, not a button -- a mover control (library/view.js's own moverCtl())
// sits inside it, and a button can't nest another button. No play/long-
// press wiring either; tapping a row does nothing until Track order is
// left again. GF15: select mode stays a button (no nested control) --
// tapping toggles the pick (gatefoldToggleTrackSelect()) instead of
// playing, same "one interaction while a mode is active" shape.
function gatefoldTrackRow(i, pos, trackIdx, playHandler, reorderCtl, selecting){
  const t = S.tracks[i];
  const row = document.createElement(reorderCtl ? 'div' : 'button');
  row.className = 'gf-track-row';
  row.setAttribute('role','listitem');
  row.dataset.pos = pos;
  row.dataset.idx = String(i);
  const isNow = i === S.index;
  row.classList.toggle('gf-now-playing', isNow);
  if(selecting){
    const picked = !!(GF && GF.selection.has(t.id));
    row.classList.toggle('picked', picked);
    row.setAttribute('aria-pressed', String(picked));
    // GS1 (docs/65_GATEFOLD_SELECT_LIST.md): a round check before the
    // number, empty until the row is picked, so every row shows it can be
    // picked before any of them is.
    const check = el('span','gf-check');
    check.setAttribute('aria-hidden','true');
    row.appendChild(check);
  }
  const num = el('span','gf-tn');
  if(isNow) num.appendChild(gatefoldNowGlyph()); else num.textContent = gatefoldRowNumber(pos);
  row.appendChild(num);
  row.appendChild(el('span','gf-tt', t.tags.title));
  if(reorderCtl) row.appendChild(reorderCtl);
  else if(selecting) row.addEventListener('click', () => gatefoldToggleTrackSelect(t.id));
  else{
    row.appendChild(el('span','gf-td', fmt(t.duration)));
    wireGatefoldTrackLongPress(row, i, trackIdx, playHandler);
  }
  return row;
}

// GF9: the small action sheet a long press opens — title, side and length,
// then Play next/Add to queue/Favorite (player/queue.js's and library/
// favorites.js's existing exports, nothing new in either) and this one
// track's own read-only credits (library/credits.js's existing
// openCreditsSheet/trackHasCreditsContent, same role rows/ISRC/person-view
// links the full credits sheet already shows — no new builder needed).
let gfTrackMenuCtx = null;
// UN3 (docs/36_UNIFORMITY.md): rebuilt on sheetHeader()+the list-menu
// look (src/ui/parts.js, 05-parts.css), with "Play from here" added
// (plays the album from this track on, same ordering a tap on the row
// itself uses). BD11 (docs/38_BEFORE_THE_DOMAIN.md) removed the "Share"
// row this menu used to carry -- it only ever reused the gatefold's own
// Share record button, which is gone. See miziki.html's own comment on
// #gfTrackMenuOverlay for the z-index/stacking-context bug this also
// fixes by moving the overlay out of #gatefold's own subtree.
// Exported for its own unit test, same precedent as angleDelta
// (scrub.js)/computeFlickPosition (launch/intro.js) above -- the label/
// grouping logic (which items show, in what order, what each says) is
// what's worth asserting on directly, not the DOM the menu paints it
// into.
export function gfTrackMenuGroups(t){
  return [
    [
      { label: 'Play from here', onClick: gatefoldTrackMenuPlayFromHere },
      { label: 'Play next', onClick: gatefoldTrackMenuPlayNext },
      { label: 'Add to queue', onClick: gatefoldTrackMenuAddToQueue },
    ],
    [
      { label: isFavorite(t.id) ? 'Remove from Favorites' : 'Add to Favorites', onClick: gatefoldTrackMenuToggleFavorite },
      ...(trackHasCreditsContent(t) ? [{ label: 'Credits', onClick: gatefoldTrackMenuOpenCredits }] : []),
    ],
  ];
}
export function openGatefoldTrackMenu(i, trackIdx){
  const t = S.tracks[i];
  if(!t) return;
  gfTrackMenuCtx = { i, trackIdx };
  const head = $('#gfTrackMenuHead');
  head.innerHTML = '';
  const built = sheetHeader(t.tags.title);
  built.closeBtn.addEventListener('click', () => closeLayer('gf-track-menu'));
  head.appendChild(built);
  const sides = gatefoldSideSplits(trackIdx);
  const side = sides && sides.find(s => s.idx.includes(i));
  $('#gfTrackMenuMeta').textContent = (side ? side.label + ' · ' : '') + fmt(t.duration);
  const body = $('#gfTrackMenuBody');
  body.innerHTML = '';
  gfTrackMenuGroups(t).forEach((group, idx) => {
    if(idx > 0) body.appendChild(el('div', 'p-list-menu-divider'));
    group.forEach(item => {
      const btn = el('button', 'p-list-menu-item', item.label);
      btn.type = 'button';
      btn.setAttribute('role', 'menuitem');
      btn.addEventListener('click', item.onClick);
      body.appendChild(btn);
    });
  });
  const overlay = $('#gfTrackMenuOverlay');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden','false');
  overlay.setAttribute('aria-label', t.tags.title);
  openLayer('gf-track-menu', closeGatefoldTrackMenu, { container: overlay });
}
export function closeGatefoldTrackMenu(){
  gfTrackMenuCtx = null;
  $('#gfTrackMenuOverlay').classList.remove('open');
  $('#gfTrackMenuOverlay').setAttribute('aria-hidden','true');
}
export function gatefoldTrackMenuPlayFromHere(){
  if(!gfTrackMenuCtx) return;
  const { i, trackIdx } = gfTrackMenuCtx;
  closeLayer('gf-track-menu');
  const rec = recordOfTrack(trackIdx, i, S.tracks);
  setQueue(rec, rec.indexOf(i), true);
}
export function gatefoldTrackMenuPlayNext(){
  if(!gfTrackMenuCtx) return;
  const { i } = gfTrackMenuCtx;
  closeLayer('gf-track-menu');
  playNext(i);
}
export function gatefoldTrackMenuAddToQueue(){
  if(!gfTrackMenuCtx) return;
  const { i } = gfTrackMenuCtx;
  closeLayer('gf-track-menu');
  addToQueue(i);
}
export function gatefoldTrackMenuToggleFavorite(){
  if(!gfTrackMenuCtx) return;
  const t = S.tracks[gfTrackMenuCtx.i];
  closeLayer('gf-track-menu');
  if(t) toggleFavorite(t.id);
}
export function gatefoldTrackMenuOpenCredits(){
  if(!gfTrackMenuCtx) return;
  const t = S.tracks[gfTrackMenuCtx.i];
  // not skipHistory: the entry it would leave behind sits over the record's
  // own, so closing the credits landed on it and shut the record too
  closeLayerThen('gf-track-menu', () => { if(t) openCreditsSheet(t, gatefoldReturn); });
}
// RW7 (docs/23_RHYTHM_AND_WEAR.md): pure per-side play-count sums, from
// trackPlayCounts summed over each side's own track indices -- pulled out
// of buildGatefoldTracklist below purely for testability (the same
// precedent gatefoldSideSplits itself already sets), since the DOM half
// of that function can't run under node:test's plain-object document
// stub. null when wear is off. The bar's width is each side's share of
// the album's total plays, so an album with no plays yet (every side at
// 0) carries no share to draw a bar from at all.
export function gatefoldSideWearShares(sides){
  if(!sides) return null;
  const plays = sides.map(side => side.idx.reduce((s,i) =>
    s + (S.trackPlayCounts[trackIdentityKey(S.tracks[i])] || 0), 0));
  const total = plays.reduce((s,n) => s + n, 0);
  return plays.map(n => ({ plays: n, pct: total > 0 ? Math.round(n / total * 100) : 0 }));
}

// playHandler lets the sealed sheet reuse this exact rendering (order, rows,
// sides) while running a different play path (SEALED spec §5) — the
// gatefold's own default stays fully quiet, no ceremony (GATEFOLD spec §A6).
// GF12 (docs/29_GATEFOLD.md) point 2: opts.reorder turns this into the
// "Track order" reorder mode -- a flat list (side splits don't make sense
// once tracks can be dragged across them) with a mover control per row,
// same moveIn()/queueSave()/renderTracks() path library/view.js's own
// playlist reordering already uses (moverCtl(), reused rather than
// duplicated), plus the album-order bookkeeping that path doesn't need:
// S.albumOrder is kept in id form (same as S.albumSort's
// lazy seeding in library/model.js's albumTracks()), touchBackupKey'd and
// synced into the live queue when this album is what's playing.
// UN5 point 6: Track order's and Select's shared mode-bar shape -- the
// mode's own label, left, and a primary Done, right. sheetHeader() isn't
// quite this (its right side is a × close icon, not a text "Done"), so
// this is its own small builder rather than bending that one to fit.
// GS1: Select puts its Select all/Select none on the bar's left (lead),
// so the bottom bar keeps only the two actions that change anything.
function gatefoldModeBar(label, onDone, lead){
  const bar = el('div','gf-mode-bar');
  if(lead) bar.appendChild(lead);
  bar.appendChild(el('span','p-sheet-title', label));
  const done = el('button','p-btn p-btn--primary','Done');
  done.type = 'button';
  done.addEventListener('click', onDone);
  bar.appendChild(done);
  return bar;
}

// GS1: Edit N / Remove N, each with its own small icon. Both stay in
// place (dimmed, disabled) until a track is picked, so the bar doesn't
// jump when the first one is. Each icon is a fixed markup literal.
function gatefoldSelectAction(cls, icon, word, n, onClick){
  const b = el('button', cls);
  b.type = 'button';
  b.disabled = n === 0;
  if(icon === 'edit') b.innerHTML = '<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M11.3 2.3l2.4 2.4-8 8L2.5 13.5l.8-3.2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  else b.innerHTML = '<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  b.appendChild(document.createTextNode(n > 0 ? word + ' ' + n : word));
  b.addEventListener('click', onClick);
  return b;
}

export function buildGatefoldTracklist(item, trackIdx, playHandler, opts){
  const host = document.createDocumentFragment();
  // GS2 (docs/65_GATEFOLD_SELECT_LIST.md): one line -- the album, then
  // the artist smaller beside it -- so the list starts higher and the
  // folded panel shows about two more tracks.
  const title = el('h2','gf-tl-title', item.album);
  title.appendChild(el('span','gf-tl-by', item.artist));
  host.appendChild(title);
  if(opts && opts.reorder){
    const album = albumOrderKey(item.albumId);
    // UN5 point 6: the mode bar's label + primary Done -- gf-reorder-bar/
    // gf-reorder-done had no CSS of their own before this (plain unstyled
    // text/button), so this is new, not a restyle of something that
    // already looked like anything.
    host.appendChild(gatefoldModeBar('Reordering tracks', gatefoldExitReorderMode));
    trackIdx.forEach((i, k) => {
      const fullPos = S.albumOrder[album].indexOf(idOf(i));
      const ctl = moverCtl(S.albumOrder[album], fullPos, ord => {
        touchBackupKey('albumOrder', album);
        syncQueueOrder(ord.map(idxOf).filter(x => x >= 0));
        refreshGatefoldTracklist();
      });
      host.appendChild(gatefoldTrackRow(i, k + 1, trackIdx, playHandler, ctl));
    });
    return host;
  }
  // GF15: "Select" -- a flat list, same reasoning as Track order's own
  // flattening just above (a batch selection spanning sides doesn't need
  // the side splits at all).
  // UN5 point 6: the top bar is now just the mode label + primary Done
  // (gatefoldModeBar, shared with Track order above); Select all/Edit/
  // Remove move to a bottom bar, sticky to the bottom of this panel's own
  // scroll area (.gf-tracklist/.gf-flat-body, both already overflow-y:
  // auto) -- as close to "a bar above the mini-player" as this gatefold
  // can safely get: the panel sits inside a 3D-transformed stage
  // (.gf-camera/.gf-right, 11-gatefold.css), so a true position:fixed
  // bar would be pinned to that transform's own box, not the viewport,
  // and never actually reach above the real mini-player. Flagged in the
  // PR body.
  if(opts && opts.select){
    const n = GF.selection.size;
    // GF16 (Ken, 2026-11-06): the library's own select bar has a Select
    // all/Select none toggle (library/view.js's selectAllVisible()) --
    // this mirrors it for the gatefold's own GF.selection, scoped to this
    // album's trackIdx rather than the library's visibleTrackIds().
    // GS1: it now sits on the mode bar's left as a text button.
    const allPicked = trackIdx.length > 0 && trackIdx.every(i => GF.selection.has(S.tracks[i].id));
    const allBtn = el('button','gf-mode-lead', allPicked ? 'Select none' : 'Select all');
    allBtn.type = 'button';
    allBtn.addEventListener('click', () => gatefoldToggleSelectAll(trackIdx));
    host.appendChild(gatefoldModeBar(gatefoldSelectLabel(n), gatefoldExitSelectMode, allBtn));
    trackIdx.forEach((i, k) => {
      host.appendChild(gatefoldTrackRow(i, k + 1, trackIdx, playHandler, null, true));
    });
    const bar = el('div','gf-select-actions');
    bar.appendChild(gatefoldSelectAction('p-btn', 'edit', 'Edit', n, gatefoldSelectEdit));
    bar.appendChild(gatefoldSelectAction('p-btn p-btn--danger', 'bin', 'Remove', n, gatefoldSelectDelete));
    host.appendChild(bar);
    return host;
  }
  // GS12 (docs/30_GROOVES_AND_SHELF.md): a sleeve note pinned to a track
  // (side.idx's own 1-based position within its side, not gatefoldTrackRow's
  // global pos badge -- see MizikiSocial.setNoteAnchor()'s own comment).
  // Sides off (or too few tracks to split) still needs a side to match
  // against -- "SIDE A" for the whole album, same fallback
  // gatefoldSocialControlsHTML()'s own anchor picker already uses.
  const anchorSocial = MizikiSocial.getAlbumSocial(item.albumId);
  const anchor = anchorSocial.noteAnchor;
  const sides = gatefoldSideSplits(trackIdx);
  if(sides){
    const showWear = S.showWear !== false;
    const shares = showWear ? gatefoldSideWearShares(sides) : null;
    const totalPlays = shares ? shares.reduce((s,x) => s + x.plays, 0) : 0;
    // GF4 point 2: a "DISC N" eyebrow above each disc's own first side,
    // only once this album actually spans more than one disc -- a
    // single-disc album's sides (even A/B) stay exactly as before.
    // Track numbers (gatefoldTrackRow's own k+1 below) keep counting
    // straight through regardless.
    const discGroups = discGroupsFor(trackIdx, S.tracks);
    const discStartIdx = discGroups.length > 1 ? new Set(discGroups.map(g => g.idx[0])) : null;
    const sidePlays = gatefoldSidePlayTargets(sides);
    sides.forEach((side, si) => {
      if(discStartIdx && discStartIdx.has(side.idx[0])){
        const group = discGroups.find(g => g.idx[0] === side.idx[0]);
        host.appendChild(el('div','gf-disc-eyebrow', 'DISC ' + group.disc));
      }
      const total = side.idx.reduce((s,i) => s + (S.tracks[i].duration || 0), 0);
      const head = el('div','gf-side-head');
      head.appendChild(el('b', null, side.label));
      head.appendChild(el('span', null, side.idx.length + (side.idx.length===1?' track · ':' tracks · ') + fmt(total)));
      // GX4 decision 17: "▶ Play" starts the side the way a tap on its
      // first row does -- the same handler, so the queue (the whole record
      // from there), the hand-off and the sleeve flourish all match. Track
      // order and select mode return above, before any side heading, so
      // the pill never shows there (decision 16).
      if(sidePlays.length){
        const target = sidePlays[si];
        const play = el('button', 'gf-side-play');
        play.type = 'button';
        play.setAttribute('aria-label', target.name);
        play.appendChild(el('span', 'gf-side-play-pill', '▶ Play'));
        play.addEventListener('click', () => (playHandler || gatefoldPlayTrack)(trackIdx, target.first));
        head.appendChild(play);
      }
      host.appendChild(head);
      if(showWear && totalPlays > 0){
        // QC4 (docs/24_QUIET_COUNTS.md point 2): the bar still shows each
        // side's share of the record's plays (shares[si].pct), but nothing
        // is ever written next to it: the side's own heading is just above.
        const wrap = el('div','gf-side-wear');
        const bar = el('div','gf-side-wear-bar');
        const fill = el('div','gf-side-wear-fill');
        fill.style.width = shares[si].pct + '%';
        bar.appendChild(fill);
        wrap.appendChild(bar);
        host.appendChild(wrap);
      }
      const sideLetter = side.label.replace('SIDE ', '');
      side.idx.forEach((i, k) => {
        host.appendChild(gatefoldTrackRow(i, trackIdx.indexOf(i) + 1, trackIdx, playHandler));
        if(anchor && anchor.side === sideLetter && anchor.track === k + 1){
          host.appendChild(el('div','gf-anchor-note', anchorSocial.note));
        }
      });
    });
  } else {
    albumRecordParts(trackIdx, S.tracks).main.forEach((i,k) => {
      host.appendChild(gatefoldTrackRow(i, trackIdx.indexOf(i) + 1, trackIdx, playHandler));
      if(anchor && anchor.side === 'A' && anchor.track === k + 1){
        host.appendChild(el('div','gf-anchor-note', anchorSocial.note));
      }
    });
  }
  companionRecordsFor(trackIdx, S.tracks).forEach(rec => gatefoldCompanionSection(host, rec, trackIdx, playHandler));
  return host;
}

// MZF-1 rules 1 and 2 (docs/70_MIZIKI_FORMAT.md): the album's bonus
// material and its other versions, each on a record of its own under the
// main LP's sides: its size from the 45 table, its rows numbered by their
// place on it ("A", "B", or "A1", "A2" when a side holds more than one),
// and a Play that plays it on its own.
const GF_COMPANION_NAMES = { extras: ['EXTRAS', 'Play the extras'], versions: ['VERSIONS', 'Play the versions'] };
function gatefoldCompanionSection(host, rec, trackIdx, playHandler){
  const [heading, playName] = GF_COMPANION_NAMES[rec.kind];
  const total = rec.idx.reduce((s, i) => s + (S.tracks[i].duration || 0), 0);
  const head = el('div','gf-side-head gf-extras-head');
  head.appendChild(el('b', null, heading + ' · ' + formatSizeText(rec.format.size) + ' AT ' + formatSpeedText(rec.format.speed)));
  head.appendChild(el('span', null, fmt(total)));
  const play = el('button', 'gf-side-play');
  play.type = 'button';
  play.setAttribute('aria-label', playName);
  play.appendChild(el('span', 'gf-side-play-pill', '▶ Play'));
  play.addEventListener('click', () => (playHandler || gatefoldPlayTrack)(trackIdx, rec.idx[0]));
  head.appendChild(play);
  host.appendChild(head);
  rec.sides.forEach(side => {
    const letter = side.label.replace('SIDE ', '');
    side.idx.forEach((i, k) => {
      host.appendChild(gatefoldTrackRow(i, side.idx.length > 1 ? letter + (k + 1) : letter, trackIdx, playHandler));
    });
  });
}

// RF22 (docs/12_REFINE.md, "words that invite", point 1): the empty
// sleeve note rotates through one of these four prompts rather than
// always showing the same generic line — a nudge toward something worth
// writing, never saved into the note itself (it's the textarea's own
// `placeholder`, not its `value` — MizikiSocial.setNote() is only ever
// called from the `change` listener below, which only fires on real
// input). Picked deterministically from the album's own id (a small
// string hash, not Math.random()) so the same record shows the same
// prompt on every repaint of this same session rather than flickering
// between prompts each time paint() re-runs, and so the gatefold and the
// desktop crate detail panel (which both call this one builder, per its
// own doc comment below) show the same prompt for the same record.
const SLEEVE_NOTE_PROMPTS = [
  'First heard it…',
  'Best side and why',
  'Play it when…',
  'The sound that hooked me',
  // LI4 (docs/35_LEAD_IN.md point 3): a fifth prompt. Widens the hash's
  // own modulus, so some records' prompt changes once -- acceptable,
  // since a prompt is placeholder text, never the saved note itself.
  'Reminds me of…',
];
function sleeveNotePromptFor(albumId){
  const s = String(albumId || '');
  let h = 0;
  for(let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return SLEEVE_NOTE_PROMPTS[Math.abs(h) % SLEEVE_NOTE_PROMPTS.length];
}

// Rating stars, sleeve note and pin toggle for YOUR OWN copy of this record
// — local-first (MizikiSocial.setRating/setNote/pin work with no server
// configured at all), published by the sync engine once signed in. Lives at
// the end of the gatefold's "Inside" panel — today's closest thing to an
// album detail view — so it's reachable from both the normal left panel and
// the short-viewport flat "Inside" tab, which both call this same builder.
// Exported so the picture sleeve (src/gatefold/picture-sleeve.js) can reuse
// the exact same rating/sleeve-note/pin controls instead of a second
// implementation.
// GF3: the one place that resolves an open (or about-to-open) item's real
// format -- the album's own track lengths through the personal Auto/33/45
// override, exactly as every other format reader here already read it
// inline. Shared by gatefoldFormatLines() and openGatefold()'s own
// gatefoldGeometry()/platterSizeAttr() calls (GF3 point 1), so there's one
// override lookup, not three copies of it.
// GF8 (docs/29_GATEFOLD.md): also used by sealed-front.js's own format
// line, before the gatefold itself has ever opened for this album.
export function gatefoldItemFormat(item){
  const override = (S.albumFormat && S.albumFormat[item.albumId]) || 'auto';
  return albumFormatFor(item.idx, S.tracks, override);
}

export function gatefoldSocialControlsHTML(item){
  const wrap = el('div','gf-social');
  wrap.appendChild(el('p','gf-social-caption','Your copy'));

  const stars = el('div','gf-stars');
  stars.setAttribute('role','radiogroup');
  stars.setAttribute('aria-label','Your rating');
  for(let i = 1; i <= 5; i++){
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'gf-star-btn'; b.dataset.star = String(i);
    b.setAttribute('aria-label', i + (i === 1 ? ' star' : ' stars'));
    stars.appendChild(b);
  }
  wrap.appendChild(stars);

  const note = document.createElement('textarea');
  note.className = 'gf-note-input'; note.maxLength = 140; note.rows = 2;
  note.placeholder = sleeveNotePromptFor(item.albumId);
  note.setAttribute('aria-label', 'Sleeve note');
  note.addEventListener('change', () => MizikiSocial.setNote(item.albumId, note.value));
  wrap.appendChild(note);

  // GS12 (docs/30_GROOVES_AND_SHELF.md): "optionally pin it to a side and
  // track" -- track is 1-based *within its side* (B1, B2... the physical
  // vinyl convention), not the tracklist's own global pos badge.
  const trackIdx = gatefoldTrackIndices(item);
  const anchorSides = gatefoldSideSplits(trackIdx) || (trackIdx.length ? [{label:'SIDE A', idx: trackIdx}] : []);
  const anchorSel = document.createElement('select');
  anchorSel.className = 'gf-note-anchor-select';
  anchorSel.setAttribute('aria-label','Pin this note to a track');
  const noneOpt = document.createElement('option');
  noneOpt.value = ''; noneOpt.textContent = 'Not pinned to a track';
  anchorSel.appendChild(noneOpt);
  anchorSides.forEach(side => {
    const sideLetter = side.label.replace('SIDE ', '');
    side.idx.forEach((i, k) => {
      const opt = document.createElement('option');
      opt.value = sideLetter + ':' + (k + 1);
      opt.textContent = side.label + ' · ' + (k + 1) + ' — ' + S.tracks[i].tags.title;
      anchorSel.appendChild(opt);
    });
  });
  anchorSel.addEventListener('change', () => {
    if(!anchorSel.value){ MizikiSocial.setNoteAnchor(item.albumId, null); return; }
    const [side, track] = anchorSel.value.split(':');
    MizikiSocial.setNoteAnchor(item.albumId, {side, track: Number(track)});
  });
  wrap.appendChild(anchorSel);

  const pinBtn = document.createElement('button');
  pinBtn.type = 'button'; pinBtn.className = 'gf-pin-btn';
  wrap.appendChild(pinBtn);

  function paint(){
    const s = MizikiSocial.getAlbumSocial(item.albumId);
    stars.querySelectorAll('.gf-star-btn').forEach(b => {
      const i = Number(b.dataset.star), on = s.rating != null && i <= s.rating;
      b.textContent = on ? '★' : '☆';
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    if(document.activeElement !== note) note.value = s.note || '';
    if(document.activeElement !== anchorSel) anchorSel.value = s.noteAnchor ? (s.noteAnchor.side + ':' + s.noteAnchor.track) : '';
    const pinned = s.pinRank != null;
    pinBtn.setAttribute('aria-pressed', String(pinned));
    pinBtn.textContent = pinned ? 'Pinned to crate · #' + s.pinRank : 'Pin to crate';
  }
  stars.querySelectorAll('.gf-star-btn').forEach(b => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.star);
      const cur = MizikiSocial.getAlbumSocial(item.albumId).rating;
      MizikiSocial.setRating(item.albumId, cur === i ? null : i);   // tap the lit star again to clear
      paint();
    });
  });
  pinBtn.addEventListener('click', () => {
    const pinned = MizikiSocial.getAlbumSocial(item.albumId).pinRank != null;
    if(pinned) MizikiSocial.unpin(item.albumId);
    else if(!MizikiSocial.pin(item.albumId)){
      pinBtn.textContent = 'In rotation full — unpin one first';
      setTimeout(paint, 1800);
      return;
    }
    paint();
  });

  paint();
  return wrap;
}

// Exported (docs/17_SINGLES.md) so the picture-sleeve view can reuse the
// gatefold's own left-panel content wholesale (liner notes/credits, the
// meta line, and the shared social controls) rather than a second copy.
// GF7 (docs/29_GATEFOLD.md): the "Liner notes · yours" heading + Edit
// button at the top of the panel, every reader's one entry point into
// openLinerEditSheet() below. Lives inside buildGatefoldLeftPanel's own
// .gf-left-panel wrapper, not a fixed row like gatefoldSocialControlsHTML
// (GF1 point 6) -- it scrolls with the notes it labels.
function buildLinerNotesHeading(item){
  const row = el('div','gf-liner-head');
  const label = el('p','gf-liner-label');
  label.appendChild(document.createTextNode('Liner notes'));
  if(albumLinerNoteIsOverride(item.albumId)){
    label.appendChild(document.createTextNode(' · '));
    label.appendChild(el('span','gf-liner-yours','yours'));
  }
  row.appendChild(label);
  const editBtn = el('button', 'gf-liner-edit-btn', 'Edit');
  editBtn.type = 'button';
  editBtn.setAttribute('aria-label', 'Edit liner notes');
  editBtn.addEventListener('click', () => openLinerEditSheet(item));
  row.appendChild(editBtn);
  return row;
}

// GC9 (docs/72_GATEFOLD_CREDITS.md): Back from a page opened inside a record
// comes back to that record as it was left: the same side, scrolled to the
// same place, with the same groups unfolded. openPerson()'s and
// openThread()'s `opts`, read at the tap, before the record closes.
const GF_SCROLLERS = ['#gfTracklist', '#gfLeft', '#gfFlatBody'];
const foldPills = () => [...$('#gatefold').querySelectorAll('.credit-more')];
function gatefoldReturn(){
  if(!GF) return {};
  const {item, origin, panel} = GF;
  const place = { panel, tops: GF_SCROLLERS.map(sel => $(sel).scrollTop), unfolded: foldPills().map(b => b.getAttribute('aria-expanded') === 'true') };
  return { label: item.album, reopen: () => openGatefold(item, { origin, place }) };
}
// The picture sleeve shows the same panel; it hands in its own way back,
// since it imports this file.
let sleeveReturn = () => ({});
export function setSleeveReturn(fn){ sleeveReturn = fn; }
const recordReturn = () => GF ? gatefoldReturn() : sleeveReturn();

export function buildGatefoldLeftPanel(item){
  const host = el('div', 'gf-left-panel');
  host.appendChild(buildLinerNotesHeading(item));
  const liner = albumLinerNotes(item.albumId);
  const credits = albumCreditPeople(item.albumId, albumTracks(item.albumId));
  if(!liner && !credits.length){
    host.appendChild(el('h3', null, item.album));
    const metaBits = [item.year || null, item.genre || null,
      item.trackCount + (item.trackCount===1?' track':' tracks'), fmt(item.idx.reduce((s,i)=>s+(S.tracks[i].duration||0),0))].filter(Boolean);
    host.appendChild(el('p','gf-meta-line', metaBits.join(' · ')));
    // GF7: the same empty state, now a call to action since the heading
    // right above it carries the one way in to add any.
    host.appendChild(el('p','gf-minimal-note','Add liner notes.'));
    // GF1 (docs/29_GATEFOLD.md point 3): "THE MASTER block... now on the
    // phone too" -- shown whenever the album has been measured, regardless
    // of whether it has liner notes/credits of its own.
    const minimalNote = albumDynamicsNote(item.albumId);
    if(minimalNote) host.appendChild(buildDynamicsNoteEl(minimalNote));
    gatefoldInsideFormat(host, item);
    host.appendChild(gatefoldSocialControlsHTML(item));
    return host;
  }
  if(liner) host.appendChild(el('p','gf-liner', liner));
  // GC2 (docs/72_GATEFOLD_CREDITS.md): each person once, in the credits
  // page's own groups and rows. openPerson() closes the gatefold
  // itself, then opens the page once that close has left history (LN1).
  if(credits.length){
    const section = el('div', 'gf-credits');
    section.appendChild(el('p', 'gf-liner-label', 'Credits'));
    appendCreditGroups(section, credits, { open: name => openPerson(name, recordReturn()), fold: true });
    host.appendChild(section);
    prefetchStageNames(credits.flatMap(g => g.people.map(p => p.name)), name => !!leadArtistNamed(name));
  }
  // GF1 point 3: THE MASTER block, under the credits.
  const dynamicsNote = albumDynamicsNote(item.albumId);
  if(dynamicsNote) host.appendChild(buildDynamicsNoteEl(dynamicsNote));
  const metaBits = [item.year || null, item.genre || null,
    item.trackCount + (item.trackCount===1?' track':' tracks')].filter(Boolean);
  host.appendChild(el('p','gf-meta-line', metaBits.join(' · ')));
  gatefoldInsideFormat(host, item);
  host.appendChild(gatefoldSocialControlsHTML(item));
  return host;
}

// MZF-1 (docs/70_MIZIKI_FORMAT.md): what Inside adds under the credits --
// the singles pocket (rule 6) and the record line.
function gatefoldInsideFormat(host, item){
  // TH1 (docs/71_THREADS.md): what this record shares with the rest of
  // your crate, under the credits and above the singles and the record.
  appendGatefoldThreads(host, item.albumId, {
    openPerson: name => openPerson(name, recordReturn()),
    openThread: (kind, name) => openThread(kind, name, recordReturn()),
    thumbFor: albumId => thumbURL['album:' + albumId] || '',
  });
  const trackIdx = albumTracks(item.albumId);
  const main = albumRecordParts(trackIdx, S.tracks).main;
  const singles = albumSingles(item.albumId, main);
  if(singles.length){
    host.appendChild(el('p', 'gf-liner-label gf-inside-head', 'THE SINGLES ' + singles.length));
    const row = el('div', 'gf-singles');
    singles.forEach(single => row.appendChild(gatefoldSingleSleeve(single)));
    host.appendChild(row);
    // PR 8: once the artist's release dates arrive (library/discography.js),
    // the same singles are put in release order.
    const artist = item.artist;
    if(!discographyFor(artist)) loadDiscography(artist).then(items => {
      if(!items || !row.isConnected) return;
      row.replaceChildren(...albumSingles(item.albumId, main).map(gatefoldSingleSleeve));
    });
  } else if(!discographyFor(item.artist)){
    // Rule 8: what MusicBrainz lists the album as (album or EP) decides
    // its size from the next time it's drawn, once this answer is in.
    loadDiscography(item.artist).catch(() => null);
  }
  host.appendChild(el('p', 'gf-liner-label gf-inside-head', 'THE RECORD'));
  gatefoldRecordLines(item, trackIdx).forEach(line => host.appendChild(el('p', 'gf-meta-line gf-record-line', line)));
}

// Rule 6: a single you own, as its own small sleeve; a tap plays it, B-side
// and all.
function gatefoldSingleSleeve(single){
  const btn = el('button', 'gf-single');
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Play ' + single.title + ', the ' + singleOrderText(single.order));
  const art = el('span', 'gf-single-sleeve');
  const src = thumbURL['album:' + single.albumId] || (S.tracks[single.idx[0]] && S.tracks[single.idx[0]].art) || '';
  if(src){ const img = el('img'); img.src = src; img.alt = ''; art.appendChild(img); }
  btn.appendChild(art);
  btn.appendChild(el('span', 'gf-single-order', singleOrderText(single.order)));
  btn.appendChild(el('span', 'gf-single-title', single.song));
  btn.addEventListener('click', () => {
    const order = albumTracks(single.albumId);
    if(order.length) setQueue(order, 0, true);
  });
  return btn;
}

// "2 LP · 33⅓ · 4 sides", then "Extras 7″ · 45 · Versions 12″ · 45" when
// it has companion records, then "Miziki format MZF-1".
export function gatefoldRecordLines(item, trackIdx){
  const format = gatefoldItemFormat(item);
  const lps = discGroupsFor(trackIdx, S.tracks).length;
  const sides = sideLengthsFor(trackIdx, S.tracks).length;
  const name = format.speed === RPM_45 ? formatSizeText(format.size) : (lps > 1 ? lps + ' LP' : 'LP');
  const lines = [name + ' · ' + formatSpeedText(format.speed) + ' · ' + sides + (sides === 1 ? ' side' : ' sides')];
  const companions = companionRecordsFor(trackIdx, S.tracks);
  if(companions.length){
    lines.push(companions.map(c => (c.kind === 'extras' ? 'Extras ' : 'Versions ') + formatSizeText(c.format.size) + ' · ' + formatSpeedText(c.format.speed)).join(' · '));
  }
  lines.push('Miziki format ' + FORMAT_VERSION);
  return lines;
}

function gatefoldOnPlatter(item){
  return S.shellAlbumId === item.albumId && !S.platterEmpty;
}

// GF4 point 1: which disc the currently-loaded track belongs to -- the
// one disc whose pocket should read empty ("on the platter") while this
// album is the one playing. CC5 point 4: reads the same discGroupsFor()
// mapping gatefoldBuildSleevePockets() built the pockets from, rather
// than the raw tag, so a computed double LP's virtual disc 1/2 numbers
// line up too -- an untagged single-disc track has no group to match
// (discGroupsFor() returns one entry whose own `disc` already falls
// back to 0 the same way), so the plain tag read below still covers it.
function gatefoldDiscOf(trackIndex){
  if(GF && GF.discGroups){
    const group = GF.discGroups.find(g => g.idx.includes(trackIndex));
    if(group) return group.disc;
  }
  const t = S.tracks[trackIndex];
  return (t && t.tags && t.tags.disc) || 0;
}

// GF4 point 1/3: every sleeve pocket currently in the DOM, pocket 1
// (#gfSleeveDiscWrap, keeping its fixed id for shell/handoff.js's own
// read and every other function below) first, each later disc's own
// cloned pocket after it in the same order gatefoldBuildSleevePockets()
// appended them.
function gatefoldSleevePocketEls(){
  return Array.from(document.querySelectorAll('#gfSleevePockets .gf-sleeve-disc-wrap'));
}

// GF4 point 1/3: one pocket per disc, side by side once an album spans
// more than one -- built fresh on every open rather than kept around
// between them, same as the tracklist/left-panel content just above.
// Only #gfSleeveDiscWrap itself is real markup (miziki.html); every
// later disc's pocket is a clone of it with its id (and every id of its
// own descendants) stripped, found afterward through the shared
// .gf-sleeve-disc-wrap class and its own [data-disc] instead.
// Every disc count, 1 and up, now runs through the same generic
// gatefoldRowLayout()-driven positioning below (the earlier two-disc
// flex layout and .gf-sleeve-paper thumb-cut mask are both retired --
// see the "Third-square follow-up" comment above
// gatefoldSleeveRowBudget()).
// Box-set follow-up to CC5 (docs/34_CARE_AND_CONTROL.md point 5, Ken
// 2026-11-09): #gfSleeve's default CSS position/height (11-gatefold.css,
// top:570px/height:252px, bottom edge at 822px) are plain real device
// px -- #gfSleeve and #gfInfo are both siblings of .gf-camera (the 3D
// flip stage), not descendants of it, so neither is affected by
// --gf-page-scale or the camera's own push/pan transform; confirmed by
// measuring both at viewport heights where that scale isn't 1 and
// seeing the same literal numbers either way. Growing only the height
// from a fixed top pushed the bottom edge further down for each extra
// row, clipped under a real phone's own screen bounds (#391). Anchoring
// the bottom edge at a hardcoded 822 (assuming an ~844-tall viewport)
// fixed that on the device it was measured against, but Ken then hit
// the same "can't see every row" symptom again on his own phone --
// meaning his real `window.innerHeight` is shorter than 844, so the
// hardcoded anchor still overshot it. A first attempt at fixing that
// also stopped the sleeve at the mini-player's own top edge, but the
// mini-player overlapping part of the sleeve has always been accepted
// (true for the existing 1-2 disc design too, which already overlaps
// it) -- treating it as a hard wall left too little real room and
// compressed deeper box sets into a near-total overlap, hiding the
// back row behind the front one instead of just under the mini-player.
// gatefoldSleeveRowBudget() now anchors the bottom at the real
// `window.innerHeight` (never past it, whatever that number actually
// is on this device) and the top at .gf-info's own real rendered
// bottom edge (never past that, so rows can't cover the album text).
// gatefoldLayoutSleeveRows() fits however many rows exist into exactly
// that measured gap, shrinking the per-row step below the proven 78px
// (half the disc diameter) only when the uncompressed stack wouldn't
// fit -- "stacking the rows tighter is fine" (Ken) -- so every disc
// stays visible and distinguishable on whatever device is real, not
// just the one this was tested on.
// Design-mockup follow-up (Ken, 2026-11-09): the sleeve rack sits flush
// against the mini-player's own top edge (or, with nothing loaded and
// the mini-player hidden, the tab bar's) -- no overlap, by design.
// Third-square follow-up (Ken, 2026-11-09): "For any size disc the
// sleeve should be flush with the top of the mini player. Instead of a
// half square make it a third of a square with the upper third of the
// circle sticking out of it" -- approved via an Artifact mockup (1-6
// discs) before landing. Every disc at every count (not just 3+) now
// runs through this same budget/row-layout code: gatefoldBuildSleevePockets()
// below no longer branches on disc count, and a 1- or 2-disc album gets
// the same flush positioning and scaled --gf-row-disc-size a box set
// already had, instead of the old fixed-position/fixed-156px path.
// Each disc only ever shows its own top THIRD (11-gatefold.css's
// .disc clip-path) over its own sleeve's middle THIRD
// (.gf-disc-own-sleeve) -- the wrap's own bottom third is blank, so
// GF_SLEEVE_FRONT_VISIBLE_RATIO (the front row's visible fraction of
// one disc's height) is 2/3, not a full disc the way the half/half
// look's front row used to read. A later row still only costs
// GF_SLEEVE_ROW_STEP_RATIO's own fraction peeking above the row in
// front of it, just rescaled to a third instead of a half.
const GF_SLEEVE_ROW_GAP = 16; // matches CLAUDE.md's --sp-4
const GF_SLEEVE_MIN_DISC = 90;
const GF_SLEEVE_MAX_DISC = 190;
const GF_SLEEVE_ROW_TOP_MARGIN = 12; // clearance kept below the info text
const GF_SLEEVE_FRONT_VISIBLE_RATIO = 2 / 3; // disc-third + sleeve-third
const GF_SLEEVE_ROW_STEP_RATIO = 1 / 3; // a third of a disc's height peeks above the row in front of it

function gatefoldSleeveRowBudget(){
  const info = $('.gf-info');
  const infoRect = info ? info.getBoundingClientRect() : null;
  const top = infoRect && infoRect.height > 0 ? infoRect.bottom + GF_SLEEVE_ROW_TOP_MARGIN : 0;
  // flush against whichever of the mini-player/tab bar is actually the
  // top of the bottom chrome right now -- the mini-player is display:none
  // with nothing loaded (mini-player.js's renderMiniPlayer()), so this
  // falls back to the tab bar's own top edge rather than the mini-
  // player's stale (collapsed) rect.
  const mini = $('.mini-player');
  const miniVisible = mini && getComputedStyle(mini).display !== 'none';
  const chrome = miniVisible ? mini : $('#tabbar');
  const chromeRect = chrome ? chrome.getBoundingClientRect() : null;
  const bottom = chromeRect && chromeRect.height > 0 ? chromeRect.top : window.innerHeight;
  return { top, bottom };
}

function gatefoldLayoutSleeveRows(layout){
  const gfSleeve = $('#gfSleeve');
  const numRows = layout.reduce((max, l) => Math.max(max, l.row), 0) + 1;
  const rowCounts = new Array(numRows).fill(0);
  layout.forEach(l => { rowCounts[l.row]++; });
  const maxCount = Math.max(...rowCounts);

  const budget = gatefoldSleeveRowBudget();
  const available = Math.max(0, budget.bottom - budget.top);
  const width = (GF && GF.geom ? GF.geom.panelSize : 350);
  const widthCap = maxCount > 1 ? (width - (maxCount - 1) * GF_SLEEVE_ROW_GAP) / maxCount : width;
  const heightCap = available / (GF_SLEEVE_FRONT_VISIBLE_RATIO + GF_SLEEVE_ROW_STEP_RATIO * (numRows - 1));
  const size = Math.max(GF_SLEEVE_MIN_DISC, Math.min(GF_SLEEVE_MAX_DISC, widthCap, heightCap));

  const rowStep = size * GF_SLEEVE_ROW_STEP_RATIO;
  // A small phone (375x667) has less room than even the smallest row, so
  // the sleeves step aside instead of covering the format lines.
  gfSleeve.style.visibility = heightCap < GF_SLEEVE_MIN_DISC ? 'hidden' : '';
  const sleeveHeight = size * GF_SLEEVE_FRONT_VISIBLE_RATIO + (numRows - 1) * rowStep;
  gfSleeve.style.height = sleeveHeight + 'px';
  gfSleeve.style.top = (budget.bottom - sleeveHeight) + 'px';
  gfSleeve.style.setProperty('--gf-row-disc-size', size + 'px');
  gatefoldSleevePocketEls().forEach(wrap => {
    const row = Number(wrap.dataset.gfRow || 0);
    // each wrap's own box is a full disc-size square (so the disc inside
    // it keeps correct proportions), but only its top two-thirds ever
    // paints (disc-third + sleeve-third) -- its blank bottom third is
    // subtracted here so the painted content, not the blank box, sits
    // flush against the row in front of it / the mini-player.
    wrap.style.bottom = ((row - 1) * rowStep) + 'px';
  });
}

// The sleeve pockets: one per LP (discGroupsFor()), then, MZF-1, one for
// each companion record, marked with its size ('x' the extras, 'v' the
// versions), drawn smaller unless it's a 12″.
function gatefoldPocketGroups(trackIdx){
  const groups = discGroupsFor(trackIdx, S.tracks);
  companionRecordsFor(trackIdx, S.tracks).forEach(rec => {
    groups.push({ disc: rec.kind === 'extras' ? 'x' : 'v', idx: rec.idx, size: rec.format.size });
  });
  return groups;
}

function gatefoldBuildSleevePockets(discGroups){
  const pockets = $('#gfSleevePockets');
  const layout = gatefoldRowLayout(discGroups.length);
  pockets.querySelectorAll('.gf-sleeve-disc-wrap-extra').forEach(n => n.remove());
  const first = $('#gfSleeveDiscWrap');
  first.classList.remove('gf-disc-out');
  first.setAttribute('data-disc', String(discGroups[0] ? discGroups[0].disc : 0));
  first.classList.toggle('gf-pocket-small', !!(discGroups[0] && discGroups[0].size && discGroups[0].size !== '12"'));
  const applyRow = (wrap, i) => {
    const pos = layout[i];
    if(!pos) { delete wrap.dataset.gfRow; wrap.style.bottom = ''; wrap.style.removeProperty('--gf-row-x'); wrap.style.removeProperty('--gf-row'); return; }
    wrap.style.setProperty('--gf-row', String(pos.row));
    wrap.style.setProperty('--gf-row-x', String(pos.x));
    wrap.dataset.gfRow = String(pos.row);
  };
  applyRow(first, 0);
  for(let k = 1; k < discGroups.length; k++){
    const clone = first.cloneNode(true);
    clone.removeAttribute('id');
    clone.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    clone.classList.add('gf-sleeve-disc-wrap-extra');
    clone.classList.remove('gf-disc-out', 'gf-disc-empty');
    clone.setAttribute('data-disc', String(discGroups[k].disc));
    clone.classList.toggle('gf-pocket-small', !!discGroups[k].size && discGroups[k].size !== '12"');
    applyRow(clone, k);
    pockets.appendChild(clone);
  }
  // CG4: each sleeve's disc number, in reading order, only when there's
  // more than one to tell apart.
  // MZF-1: a companion record's pocket says its size instead ("7″", "12″").
  const lps = discGroups.filter(g => !g.size).length;
  gatefoldSleevePocketEls().forEach((wrap, k) => {
    const pencil = wrap.querySelector('.gf-disc-pencil');
    const g = discGroups[k];
    if(pencil) pencil.textContent = g && g.size ? formatSizeText(g.size) : (lps > 1 ? 'Disc ' + (k + 1) : '');
  });
  gatefoldLayoutSleeveRows(layout);
}

// CG3 (docs/58_CRATE_GATEFOLD_POLISH.md, Ken Dec 19): a tap on a sleeve
// plays that disc from its first track -- exactly a tap on that track's
// own row (gatefoldPlayTrack(): the same pull-out, or the same hand-off
// to the full player when that's on and a different record is playing).
// The empty sleeve of the disc already on the platter does nothing, and
// neither does any sleeve while Track order or Select is open.
export function gatefoldPlaySleeve(wrap){
  if(!GF || GF.reordering || GF.selecting || !wrap || wrap.classList.contains('gf-disc-empty')) return;
  const disc = wrap.getAttribute('data-disc');
  const group = (GF.discGroups || []).find(g => String(g.disc) === disc);
  if(!group || !group.idx.length) return;
  gatefoldPlayTrack(GF.trackIdx, group.idx[0]);
}

// CG5: the sleeves rise into place from behind the mini player once, as
// the spread settles -- a one-shot class (11-gatefold.css), so pockets
// rebuilt later (the next record, GX3) don't rise again on their own.
const GF_SLEEVE_RISE_MS = 700;
function gatefoldChromeIn(overlay){
  if(overlay.classList.contains('gf-chrome-in')) return;
  overlay.classList.add('gf-chrome-in', 'gf-sleeves-rise');
  setTimeout(() => overlay.classList.remove('gf-sleeves-rise'), GF_SLEEVE_RISE_MS);
}

// gatefoldBuildSleevePockets() runs before the overlay is visible
// (display:none until .open is added), so its own layout pass measures
// against a zeroed-out .gf-info/mini-player and has to be redone once
// there's something real on screen to measure -- openGatefold() calls
// this right after adding .open.
function gatefoldRelayoutSleeveRows(){
  if(!GF) return;
  gatefoldLayoutSleeveRows(gatefoldRowLayout(GF.discGroups.length));
}

const GF_WEAR_STAGES = ['light', 'worn', 'loved'];
function updateGatefoldSleeveState(){
  if(!GF) return;
  const onPlatter = gatefoldOnPlatter(GF.item);
  const playingDisc = onPlatter ? gatefoldDiscOf(S.index) : null;
  gatefoldSleevePocketEls().forEach(wrap => {
    wrap.classList.toggle('gf-disc-empty', onPlatter && wrap.getAttribute('data-disc') === String(playingDisc));
  });
  // RW7 (docs/23_RHYTHM_AND_WEAR.md): the gatefold's own sleeve/disc, the
  // same CSS layer the crate card and player sleeve use. GF5 point 4: the
  // back cover carries the same stage too -- the front cover face stays
  // pristine, so #gfCoverArt is never touched here.
  const gfSleeve = $('#gfSleeve'), backCover = $('#gfBackCover .gf-back-cover');
  GF_WEAR_STAGES.forEach(s => { gfSleeve.classList.remove('wear-' + s); if(backCover) backCover.classList.remove('wear-' + s); });
  if(S.showWear !== false){
    const stage = wearStage(S.sessionCounts[GF.item.albumId], S.albumFirstPlayed[GF.item.albumId], Date.now());
    if(stage !== 'new'){ gfSleeve.classList.add('wear-' + stage); if(backCover) backCover.classList.add('wear-' + stage); }
  }
}

// decorative only: the disc peeks out as if pulled from the pocket, then the
// pocket settles into its normal (now-empty, since this album is playing)
// state — never touches S.shellAlbumId, the pull, or the full player (§A6).
// GF4: discNumber picks which disc's own pocket flourishes (the one the
// played track is actually on); omitted, it falls back to the first.
function gatefoldSleeveFlourish(discNumber){
  const pockets = gatefoldSleevePocketEls();
  const wrap = (discNumber != null && pockets.find(w => w.getAttribute('data-disc') === String(discNumber))) || pockets[0];
  if(!wrap) return;
  wrap.classList.add('gf-disc-out');
  setTimeout(() => { wrap.classList.remove('gf-disc-out'); updateGatefoldSleeveState(); }, 400);
}

// A tap on a track already in the open gatefold's own album either changes
// nothing but the song (same album as whatever's playing — just a plain,
// quiet play, exactly as before) or hands the record off to the main player
// (a different album — Part 2 §1). "Different" here compares the open
// gatefold's album against whatever is CURRENTLY PLAYING, not against the
// tapped track's album (every row in this tracklist is the same album as
// the open gatefold by construction).
function gatefoldPlayTrack(trackIdx, i){
  const albumId = GF && GF.item && GF.item.albumId;
  const curr = current();
  const sameAlbum = !!albumId && !!curr && albumKey(curr) === albumId;
  // MZF-1 rule 1: the main LP and the extras record each play on their own.
  const rec = recordOfTrack(trackIdx, i, S.tracks);
  if(sameAlbum || !S.playInFullPlayer){
    setQueue(rec, rec.indexOf(i), false);
    play();
    gatefoldSleeveFlourish(gatefoldDiscOf(i));
    return;
  }
  const playedDisc = gatefoldDiscOf(i);
  const startWrap = gatefoldSleevePocketEls().find(w => w.getAttribute('data-disc') === String(playedDisc)) || $('#gfSleeveDiscWrap');
  const startRect = startWrap.getBoundingClientRect();
  setQueue(rec, rec.indexOf(i), false);
  if(REDUCED){
    // no flight — the player opens with the record already seated, then audio.
    // {skipHistory:true}: forceCloseLayer's own history.go() is asynchronous,
    // and the openLayer('player', ...) call right below (inside
    // openPlayerViaSheet, when the player wasn't already open) pushes a new
    // history entry in this same synchronous tick — without skipHistory, the
    // still-pending go() would land on that new entry instead of the one it
    // was meant for, and close the player we just opened (see nav-stack.js's
    // own comment on finishClose() for the full race).
    forceCloseLayer('gatefold', { skipHistory: true });
    if(S.playerOpen) runStartSequence(current(), S.pendingShellInfo, play);
    else openPlayerViaSheet(current(), S.pendingShellInfo);
    return;
  }
  runGatefoldHandoff(startRect, current(), S.pendingShellInfo, play);
}

// GF12 (docs/29_GATEFOLD.md) point 3: desktop's wide spread's own "Play
// the record" primary button, under the pocket -- plays the album from
// its first track, through the exact same gatefoldPlayTrack() hand-off
// every track row already uses, rather than a second play path.
export function gatefoldPlayRecord(){
  if(!GF || !GF.trackIdx.length) return;
  gatefoldPlayTrack(GF.trackIdx, GF.trackIdx[0]);
}

function gatefoldRestoreRowNumber(row){
  const num = row.querySelector('.gf-tn');
  if(num) num.textContent = gatefoldRowNumber(row.dataset.pos);
}
// A main-LP row shows the file's own track number ("04"); an extras row
// shows its place on the extras record ("A", "A1"), passed as a letter.
function gatefoldRowNumber(pos){
  return /^[A-Z]/.test(String(pos)) ? String(pos) : String(pos).padStart(2,'0');
}

// live-updates the now-playing marker without rebuilding the whole panel —
// called from load() on every track change while the gatefold is open (§A4).
// Rows are built in the same order as GF.trackIdx (sides only insert divider
// headers between them, never reorder the tracks), so position maps directly.
export function updateGatefoldNowPlaying(){
  if(!GF) return;
  updateGatefoldSleeveState();
  document.querySelectorAll('.gf-track-row.gf-now-playing').forEach(row => {
    row.classList.remove('gf-now-playing');
    gatefoldRestoreRowNumber(row);
  });
  const t = current();
  if(!t || albumKey(t) !== GF.item.albumId) return;
  // MZF-1: rows are found by their track, since the extras record's rows
  // follow the main LP's rather than the file order.
  const row = Array.from(document.querySelectorAll('.gf-track-row')).find(r => r.dataset.idx === String(S.index));
  if(!row) return;
  row.classList.add('gf-now-playing');
  const num = row.querySelector('.gf-tn');
  if(num){ num.innerHTML = ''; num.appendChild(gatefoldNowGlyph()); }
}

// UN8 (docs/36_UNIFORMITY.md): two centred caption lines under the flip
// button, replacing the old single run-on line -- record facts (name,
// speed, track count, length; not shared with crate/model.js's own
// catalogLineFor(), the crate catalog card's uppercase label/catalog-
// number wording built from no file-level data at all) on one line, and
// the file's own year/label/codec/rate/lossy word on a second, with no
// bit-depth or mono/stereo (the plan's own example line carries neither).
// GF_LINE_MAX is a judgment call, not from the plan (no character count
// was given): long enough for the plan's own example line (41 chars) with
// a little room, short enough that a real long label still forces a drop
// on an ordinary phone width.
const GF_LINE_MAX = 46;

// "A line never starts with ·. If a line is too long, drop the label,
// then lossy/lossless" -- tried with every part, then with the label
// dropped, then with the lossy word dropped too; filter(Boolean) means a
// leading null part never leaves a stray leading "· ".
function gatefoldFileLine({ year, label, core, lossyWord }){
  const build = (withLabel, withLossy) =>
    [year, withLabel ? label : null, core, withLossy ? lossyWord : null].filter(Boolean).join(' · ');
  let line = build(true, true);
  if(line.length > GF_LINE_MAX) line = build(false, true);
  if(line.length > GF_LINE_MAX) line = build(false, false);
  return line;
}

export function gatefoldFormatLines(item){
  const format = gatefoldItemFormat(item);
  const t = S.tracks[item.idx[0]];
  const m = t ? t.meta : null;
  const record = [
    formatRecordName(format) + ' · ' + formatSpeedText(format.speed) + ' RPM',
    item.trackCount + (item.trackCount===1?' track':' tracks'),
    fmt(item.idx.reduce((s,i)=>s+(S.tracks[i].duration||0),0)),
  ].filter(Boolean).join(' · ');
  const core = [m ? m.codec : null, m && m.rate ? (m.rate/1000).toFixed(1)+' kHz' : null].filter(Boolean).join(' · ');
  const file = gatefoldFileLine({
    year: item.year ? String(item.year) : null,
    label: (t && t.details && t.details.label) || null,
    core: core || null,
    lossyWord: m ? (m.lossless ? null : 'lossy') : null,
  });
  return [record, file];
}

// GF11 (docs/29_GATEFOLD.md), generalized by GF12 into an always-present
// "record options" menu, then GF14: Share/Pin moved in for good (daytime
// used to show their own always-on pill buttons instead) -- "a ··· button"
// (#gfMoreBtn, a fixed top-corner control, miziki.html) that forwards to
// the real Share/Pin buttons buildGatefoldLeftPanel() already built (those
// stay in the DOM, just never shown inline any more -- see .gf-left/
// .gf-flat-body in 11-gatefold.css -- so this menu needs no rating/note/
// pin logic of its own, only a paint-and-forward), plus "Track order" and
// "Remove album", every one of them shown every time, day or night.
export function openGatefoldMoreMenu(){
  const btn = $('#gfMoreBtn');
  // UN10 (docs/36_UNIFORMITY.md point 2): the back cover's own rows only
  // make sense turned over -- re-checked fresh every open, same posture
  // as every other row below that depends on current GF state.
  const showBackCoverRows = backCoverMenuRowsVisible(GF && GF.turnedOver);
  ['gfBackCoverChooseBtn', 'gfBackCoverPhotoBtn', 'gfBackCoverDefaultBtn', 'gfBackCoverMenuDivider'].forEach(id =>
    $('#' + id).style.display = showBackCoverRows ? '' : 'none');
  if(showBackCoverRows){
    const albumId = currentGatefoldAlbumId();
    getAlbumBackCoverBlob(albumId).then(blob =>
      $('#gfBackCoverDefaultBtn').setAttribute('aria-checked', String(!blob)));
  }
  const pinSrc = document.querySelector('.gf-pin-btn');
  if(pinSrc){
    $('#gfMorePinBtn').style.display = '';
    $('#gfMorePinBtn').textContent = pinSrc.textContent;
  } else $('#gfMorePinBtn').style.display = 'none';
  // PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR B.3.3 point 1):
  // re-checked fresh every time the menu opens -- earning a rare/metal/
  // zoetrope mid-listen makes the row (and its swatch) show with no reload.
  const pressingTrack = GF ? (albumPressingTrack(GF.item.albumId) || S.tracks[GF.item.idx[0]]) : null;
  const lookBtn = $('#gfMoreLookBtn');
  lookBtn.style.display = (pressingTrack && hasLookChoice(pressingTrack)) ? '' : 'none';
  if(pressingTrack){
    const d = discLook(pressingTrack);
    lookBtn.querySelector('.look-row-disc').style.background = d.bg || '';
  }
  const r = btn.getBoundingClientRect(), menu = $('#gfMoreMenu');
  menu.style.top = gatefoldMenuTop(menu, r) + 'px';
  menu.style.right = Math.round(window.innerWidth - r.right) + 'px';
  $('#gfMoreMenuScrim').classList.add('open');
  menu.classList.add('open');
  btn.setAttribute('aria-expanded', 'true');
  openLayer('gf-more-menu', closeGatefoldMoreMenu, { container: [menu, $('#gfMoreMenuScrim')] });
}
// FT1 (docs/41_FIT.md): both of the gatefold's ⋯ menus used to open 8px
// under the button at any height, so on a short phone with every row
// showing the last rows could run past the screen. Same measure-then-place
// shape the player's own ⋯ menu uses (shell/player-overlay.js): a
// laid-out-but-invisible pass for the real height, then anchoredMenuTop()
// keeps it on screen.
function gatefoldMenuTop(menu, r){
  menu.style.visibility = 'hidden';
  menu.style.display = 'flex';
  const menuHeight = menu.offsetHeight;
  menu.style.display = '';
  menu.style.visibility = '';
  return anchoredMenuTop({
    buttonTop: r.top, buttonBottom: r.bottom, menuHeight,
    viewportHeight: window.innerHeight, scrollY: window.scrollY, margin: 8,
  });
}
export function isGatefoldMoreMenuOpen(){ return $('#gfMoreMenu').classList.contains('open'); }
export function closeGatefoldMoreMenu(){
  $('#gfMoreMenuScrim').classList.remove('open');
  $('#gfMoreMenu').classList.remove('open');
  $('#gfMoreBtn').setAttribute('aria-expanded', 'false');
}
export function gatefoldMoreMenuPin(){
  closeLayer('gf-more-menu');
  const btn = document.querySelector('.gf-pin-btn');
  if(btn) btn.click();
}
// GS10 (docs/30_GROOVES_AND_SHELF.md point 1): "Keep for…" opens a second,
// static overflow menu (miziki.html's #gfKeepForMenu) off the same button
// the first menu's row closes -- same two-level pattern as the back-cover
// menu's own Choose/Photograph rows opening a hidden file input, just a
// second menu instead of a file picker. Paints which of the five slots
// (or "Not kept") is currently checked each time it opens, since the
// static rows have no other way to reflect S.albumKeptFor.
export function gatefoldMoreMenuKeepFor(){
  closeLayerThen('gf-more-menu', openGatefoldKeepForMenu);   // same reason as gatefoldMoreMenuLook()
}
function openGatefoldKeepForMenu(){
  if(!GF) return;
  const kept = S.albumKeptFor[GF.item.albumId] || null;
  KEPT_FOR_PHASES.forEach(p => $('#gfKeepFor' + keptForBtnSuffix(p) + 'Btn').setAttribute('aria-checked', String(p === kept)));
  $('#gfKeepForNoneBtn').setAttribute('aria-checked', String(!kept));
  const btn = document.querySelector('.gf-more-btn'), menu = $('#gfKeepForMenu');
  if(btn){
    const r = btn.getBoundingClientRect();
    menu.style.top = gatefoldMenuTop(menu, r) + 'px';
    menu.style.right = Math.round(window.innerWidth - r.right) + 'px';
  }
  $('#gfKeepForMenuScrim').classList.add('open');
  menu.classList.add('open');
  openLayer('gf-keep-for-menu', closeGatefoldKeepForMenu, { container: [menu, $('#gfKeepForMenuScrim')] });
}
export function closeGatefoldKeepForMenu(){
  $('#gfKeepForMenuScrim').classList.remove('open');
  $('#gfKeepForMenu').classList.remove('open');
}
// 'firstLight' -> 'FirstLight', matching the static button ids above
function keptForBtnSuffix(phase){ return phase[0].toUpperCase() + phase.slice(1); }
export function gatefoldKeepForPick(phase){
  closeLayer('gf-keep-for-menu');
  if(!GF) return;
  const albumId = GF.item.albumId;
  if(phase) S.albumKeptFor[albumId] = phase;
  else delete S.albumKeptFor[albumId];
  persistAlbumKeptFor(albumId);
}
// GF12 point 2: "Track order" turns the tracklist into the reorder mode
// buildGatefoldTracklist()'s own opts.reorder builds -- seeding
// S.albumOrder/S.albumSort through albumTracks()'s own lazy, id-based
// seeding (library/model.js) rather than re-implementing that here, the
// same bug-prone shortcut library/view.js's retired sortBar() took.
// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR B.3.3 point 2): the
// gatefold's own way into the look picker, for this album rather than
// whatever's on the platter. Uses closeLayerThen(), not a bare
// closeLayer()-then-openLayer() two-step -- opening 'look' in the very
// same tick as closing 'gf-more-menu' would push its own history entry
// before 'gf-more-menu's own closing history.go(-1) actually lands
// (finishClose()'s own documented hazard, nav-stack.js), which pops the
// just-opened look sheet shut again moments later instead of the stale
// menu entry (confirmed live: the sheet built its options then closed
// itself within the same tick). closeLayerThen() waits for that real
// navigation to finish first. onPicked crossfades the pocket disc (and
// the platter, if this album happens to be loaded) the moment a choice is
// made, same "applies immediately, no confirmation" rule the picker has
// always followed.
export function gatefoldMoreMenuLook(){
  const item = GF && GF.item;
  closeLayerThen('gf-more-menu', () => {
    if(!item) return;
    const pressingTrack = albumPressingTrack(item.albumId) || S.tracks[item.idx[0]];
    openLookPicker(pressingTrack, { onPicked: () => GF && applyGatefoldDiscVariant(item, true) });
  });
}
export function gatefoldMoreMenuTrackOrder(){
  closeLayer('gf-more-menu');
  if(!GF) return;
  const album = albumOrderKey(GF.item.albumId);
  S.albumSort[album] = 'manual';
  albumTracks(GF.item.albumId); // seeds S.albumOrder[album] with ids if unset
  touchBackupKey('albumSort', album);
  touchBackupKey('albumOrder', album);
  queueSave();
  GF.reordering = true;
  gatefoldModeUnfold();
  refreshGatefoldTracklist();
}
export function gatefoldExitReorderMode(){
  if(!GF) return;
  GF.reordering = false;
  refreshGatefoldTracklist();
  gatefoldModeRefold();
}
// GS2: Select and Track order want the whole list in view, so they open
// it out, and Done puts it back the way it was.
function gatefoldModeUnfold(){
  GF.tallBeforeMode = !!GF.tall;
  gatefoldSetTall(true);
}
function gatefoldModeRefold(){
  if(!GF) return;
  gatefoldSetTall(!!GF.tallBeforeMode);
  GF.tallBeforeMode = false;
}
// GF15: "Select" re-homed from the retired renderAlbumDetail() (which
// read the library header's own global S.view.editSelecting/
// S.editSelection) into its own, album-scoped state on GF -- picking a
// track here never touches the library screen's own select mode
// underneath. Edit/Remove hand the picked ids straight to the existing
// batch paths (library/edit.js's openEditSheet(), library/delete.js's
// deleteTracks()) -- the same two things the old select bar's own
// Edit/Remove buttons called.
export function gatefoldMoreMenuSelect(){
  closeLayer('gf-more-menu');
  if(!GF) return;
  GF.selecting = true;
  GF.selection.clear();
  gatefoldModeUnfold();
  refreshGatefoldTracklist();
}
export function gatefoldExitSelectMode(){
  if(!GF) return;
  GF.selecting = false;
  GF.selection.clear();
  refreshGatefoldTracklist();
  gatefoldModeRefold();
}
function gatefoldToggleTrackSelect(id){
  if(!GF) return;
  if(GF.selection.has(id)) GF.selection.delete(id); else GF.selection.add(id);
  refreshGatefoldTracklist();
}
// GF16: Select all/Select none, the same toggle-the-whole-list shape
// library/view.js's own selectAllVisible() already uses -- a second tap
// undoes the first. Scoped to this album's own trackIdx (every track the
// select bar is currently showing), not the library's visible tracks.
function gatefoldToggleSelectAll(trackIdx){
  if(!GF || !trackIdx.length) return;
  const allPicked = trackIdx.every(i => GF.selection.has(S.tracks[i].id));
  if(allPicked) trackIdx.forEach(i => GF.selection.delete(S.tracks[i].id));
  else trackIdx.forEach(i => GF.selection.add(S.tracks[i].id));
  refreshGatefoldTracklist();
}
export function gatefoldSelectEdit(){
  if(!GF) return;
  const ids = Array.from(GF.selection);
  if(!ids.length) return;
  gatefoldExitSelectMode();
  openEditSheet(ids);
}
export function gatefoldSelectDelete(){
  if(!GF) return;
  const ids = Array.from(GF.selection);
  if(!ids.length) return;
  const albumId = GF.item.albumId;
  openConfirmDelete('batch', ids.length, null, async () => {
    await deleteTracks(ids);
    if(countForAlbum(albumId) === 0){ forceCloseLayer('gatefold'); renderTracks(); return; }
    gatefoldExitSelectMode();
  });
}
// GF12 point 4: "Remove Album" re-homed here now that the Albums-tab/
// artist album-detail screens it used to live on (library/view.js) no
// longer exist -- same openConfirmDelete()/countForAlbum()/deleteAlbum()
// calls that crumb button made.
export function gatefoldMoreMenuRemoveAlbum(){
  closeLayer('gf-more-menu');
  if(!GF) return;
  const { albumId, album } = GF.item;
  openConfirmDelete('album', countForAlbum(albumId), album, async () => {
    deleteAlbum(albumId);
    forceCloseLayer('gatefold');
    renderTracks();
  }, albumId);
}

// GF12 point 2: rebuilds the tracklist in place -- #gfTracklist always,
// plus #gfFlatBody when the short layout's flat tab is the tracklist
// (not the left panel) -- after a reorder move or a Track order/Done
// toggle. GF.trackIdx is re-read from gatefoldTrackIndices() since a
// manual move (or entering manual mode fresh) changes the order itself.
// GF15: also re-read after a select-mode pick or a batch delete, so a
// shrunk album (or a picked/unpicked row) repaints from the real list.
function refreshGatefoldTracklist(){
  if(!GF) return;
  GF.trackIdx = gatefoldTrackIndices(GF.item);
  const opts = { reorder: GF.reordering, select: GF.selecting };
  $('#gfTracklist').innerHTML = '';
  $('#gfTracklist').appendChild(buildGatefoldTracklist(GF.item, GF.trackIdx, undefined, opts));
  // GS4: a column while Select is on, so its bar sits at the panel's foot
  $('#gfTracklist').classList.toggle('gf-selecting', !!GF.selecting);
  const flat = $('#gfFlatBody');
  if(GF.mode === 'short' && GF.panel === 'right'){
    flat.innerHTML = '';
    flat.appendChild(buildGatefoldTracklist(GF.item, GF.trackIdx, undefined, opts));
  }
  if(flat) flat.classList.toggle('gf-selecting', !!GF.selecting && GF.mode === 'short' && GF.panel === 'right');
  // GX3 decision 16: entering or leaving track order/select mode hides or
  // brings back next and previous.
  updateGatefoldStepButtons();
  gatefoldUpdateUnfold();
}

function gatefoldInfoAndSleeveHTML(item){
  const info = $('#gfInfo'); info.innerHTML = '';
  const night = !!(GF && GF.night);
  // GF14: "record options" (Share, Pin, Keep for…, Track order, Remove
  // album) is now a fixed top-corner button (#gfMoreBtn, miziki.html),
  // wired once in src/wiring/gatefold.js -- not rebuilt into this title
  // row every open the way it used to be.
  // UN8 (docs/36_UNIFORMITY.md): no title or artist here -- the tracklist
  // panel already shows both, beside or above this caption in every mode.
  // GF11 point 1: "hides ... the format line and the wear line" after
  // sunset -- "fewer lines under the panel: just the record" (the design
  // mock's own wording). GF.night is computed once when the gatefold
  // opens (point 2), not read live here, so it can't change out from
  // under someone already looking at it.
  if(night) return;
  // QC4 (docs/24_QUIET_COUNTS.md): "Worn · since Month YYYY" / "Well loved ·
  // since Month YYYY" under the artist line -- no play count, and nothing
  // at all for new/light (wearCopy returns null for those stages). GF1
  // point 7: the phase this record has been played in most, from
  // S.albumPhaseCounts, once it has at least five counted plays.
  let wearCopyShownPhrase = false;
  if(S.showWear !== false){
    const stage = wearStage(S.sessionCounts[item.albumId], S.albumFirstPlayed[item.albumId], Date.now());
    const phraseWord = wearPhaseWord(S.albumPhaseCounts[item.albumId]);
    const copy = wearCopy(stage, S.albumFirstPlayed[item.albumId], phraseWord);
    if(copy) info.appendChild(el('p','gf-info-wear', copy));
    wearCopyShownPhrase = !!(copy && phraseWord);
  }
  // LI4 (docs/35_LEAD_IN.md): one quiet "remembers" line right under the
  // wear line -- still inside this same `if(night) return` gate above, so
  // it's shown day only (decision 4), same posture as the wear/format
  // lines it sits beside. S.mergedStats, when signed in, carries the
  // cross-device merged twin of both maps below (same "merged in place of
  // the per-device counter" rule every other reader of it already uses).
  const recallPlayCountsByDay = S.mergedStats ? S.mergedStats.albumPlayCountsByDay : S.albumPlayCountsByDay;
  const recallPhaseCounts = S.mergedStats ? S.mergedStats.albumPhaseCounts : S.albumPhaseCounts;
  const recall = recallLineFor(recallPlayCountsByDay, recallPhaseCounts[item.albumId], item.albumId, Date.now(), wearCopyShownPhrase);
  if(recall) info.appendChild(el('p','gf-info-recall', recall));
  const [record, file] = gatefoldFormatLines(item);
  info.appendChild(el('p','gf-info-meta', record));
  info.appendChild(el('p','gf-info-meta', file));
}

// The gatefold's own disc, pulled from the sleeve pocket, shows the same
// pressing (color/pattern/rare/metal) the platter will once the record
// rises into the full player — see record-art/looks.js's discLook() for
// the shared precedence. Resolved off the album's own pressing, not
// whichever side happens to be loaded — see albumPressingTrack()'s own
// comment (record-art/tiers.js), same as discLook()'s other callers.
// GF4 point 1: "the same pressing for every disc of one album" -- every
// pocket (gatefoldSleevePocketEls()) gets the identical look, not just
// the first disc's own.
// `crossfade` (PRESSING_DRAW, PR B.3.3 point 3): true only when a look is
// actually being switched by the user (gatefoldMoreMenuLook()'s onPicked,
// above) -- every other caller (initial open, cover-art resolving) wants
// the instant paint it's always had, since there's nothing yet for a
// crossfade to cover. A plain opacity fade on each pocket's own disc, not
// setDiscBackground()'s #discFade (that element is the platter's alone,
// and a multi-disc album has more than one pocket to fade at once).
function applyGatefoldDiscVariant(item, crossfade){
  const t = albumPressingTrack(item.albumId) || S.tracks[item.idx[0]];
  const d = t ? discLook(t) : null;
  gatefoldSleevePocketEls().forEach(wrap => {
    const disc = wrap.querySelector('.disc'), label = wrap.querySelector('.label');
    if(!disc || !label) return;
    const paint = () => {
      if(!d){
        disc.classList.remove('rare');
        label.classList.remove('rare', 'paper-label', 'metal-invert', 'metal-silver');
        disc.style.background = '';
        return;
      }
      paintDiscLook(disc, label, d);
      disc.style.background = d.bg || '';
    };
    const bg = d ? (d.bg || '') : '';
    if(crossfade && !REDUCED && disc.style.background && disc.style.background !== bg){
      disc.style.transition = 'opacity .18s ease';
      disc.style.opacity = '0';
      setTimeout(() => { paint(); disc.style.opacity = '1'; }, 180);
    } else {
      disc.style.transition = '';
      paint();
    }
  });
}

// GF3 point 3: "when the disc is out ... draw its run-out etching from
// etchingFor(releaseId, side) along the dead-wax ring, in var(--data) at
// the 11px physical-detail size." The pocket disc isn't committed to one
// playing side the way the platter is (applyDeadWaxEtching's own caller,
// player/transport.js's load(), reads whichever side is actually loaded)
// -- it's the sleeve's generic look at the record, so side 'A' always,
// same "every copy of an album shows the same etching" determinism
// etchingFor() already gives. Shown only via CSS, keyed off
// .gf-sleeve-disc-wrap.gf-disc-out -- this just needs the text in place
// once per open, not re-applied on every flourish.
// GF4: every pocket shows the same etching (same pressing, same record) --
// one lookup, copied into each pocket's own text spans.
function gatefoldApplyPocketDeadWax(item){
  const t = albumPressingTrack(item.albumId) || S.tracks[item.idx[0]];
  const text = t ? etchingFor(albumKey(t), 'A') : { matrix: '', message: '' };
  gatefoldSleevePocketEls().forEach(wrap => {
    const matrixEl = wrap.querySelector('.gf-deadwax-matrix'), messageEl = wrap.querySelector('.gf-deadwax-message');
    if(matrixEl) matrixEl.textContent = text.matrix;
    if(messageEl) messageEl.textContent = text.message;
  });
}

// BD14c (docs/38_BEFORE_THE_DOMAIN.md): the main cover and its inside-left
// cue strip get the same house sleeve as every other no-art face when the
// album has no art at all -- getCrateArtURL() only ever upgrades existing
// art to a bigger tier, it never produces art from nothing, so "no
// fallback" here means there truly is none and no later upgrade will
// change that.
function gatefoldHouseSleeveFor(item){
  const t = albumPressingTrack(item.albumId) || S.tracks[item.idx[0]];
  const pressingDef = t ? getVariantDef(selectVariant(t).variant) : null;
  const kind = houseSleeveKind(item.artist, item.album, pressingDef);
  return buildHouseSleeve(kind, { pressingDef, plain: true });
}

async function gatefoldSetCoverArt(item){
  const img = $('#gfCoverArt');
  // UN7 point 2: the cover-strip art (#gfLeftCueArt) is the same cover,
  // just cropped to its own left edge by 11-gatefold.css's
  // object-position:left -- set alongside #gfCoverArt, not a second fetch.
  const cueImg = $('#gfLeftCueArt');
  const coverFace = $('#gfCoverNoArtFace'), cueFace = $('#gfLeftCueNoArtFace');
  const fallback = thumbURL['album:' + item.albumId] || (S.tracks[item.idx[0]] && S.tracks[item.idx[0]].art) || '';
  // BD14c close-out: the pocket disc's own label (.label, the small round
  // record label peeking through the sleeve's die-cut window) isn't a
  // sleeve face -- a house sleeve's rectangular fermata-cut shape has no
  // place on a circular record label. It already has its own no-art
  // fallback (.label-arc/.label-body, the same plain paper-label design
  // transport.js's own #label uses), gated on a .has-art class this
  // pocket markup never toggled -- so a no-art pocket showed a blank
  // circle instead of that fallback. Fixed here the same way transport.js
  // already does for the main platter's own #label.
  const company = companyOfRecord(item.idx);
  const setDiscArt = src => gatefoldSleevePocketEls().forEach(wrap => {
    const discArt = wrap.querySelector('.art'), label = wrap.querySelector('.label');
    if(discArt){ if(src) discArt.src = src; else discArt.removeAttribute('src'); }
    if(label) label.classList.toggle('has-art', !!src);
    const disc = Number(wrap.getAttribute('data-disc')) || 1;
    paintCompanyRing(label, discArt, { ...company, side: String.fromCharCode(63 + disc * 2) });
  });
  if(fallback){
    img.src = fallback; if(cueImg) cueImg.src = fallback; setDiscArt(fallback);
    if(coverFace) coverFace.replaceChildren();
    if(cueFace) cueFace.replaceChildren();
  } else {
    img.removeAttribute('src'); if(cueImg) cueImg.removeAttribute('src'); setDiscArt(null);
    if(coverFace){ coverFace.replaceChildren(); coverFace.appendChild(gatefoldHouseSleeveFor(item)); }
    if(cueFace){ cueFace.replaceChildren(); cueFace.appendChild(gatefoldHouseSleeveFor(item)); }
  }
  applyGatefoldDiscVariant(item);
  const url = await getCrateArtURL(item.albumId, 'L');
  if(url && GF && GF.item === item){ img.src = url; if(cueImg) cueImg.src = url; setDiscArt(url); }
}

// GF5 point 2 / GF6: the back cover, built fresh per open off the album's
// own data (trackIdx/format) -- or, once the user's set one, their own
// stored photo instead (GF6 point 4: "a user back image replaces the
// default everywhere the back shows"). Async (the artwork-store read),
// same "fire from openGatefold(), re-check GF is still this open" guard
// gatefoldSetCoverArt() already uses, since the gatefold can close (or
// reopen on a different album) while this is still in flight.
async function gatefoldSetBackCover(item, trackIdx, format){
  const host = $('#gfBackCover');
  if(!host) return;
  const blob = await getAlbumBackCoverBlob(item.albumId).catch(() => null);
  if(!GF || GF.item !== item) return;
  host.innerHTML = '';
  host.appendChild(blob ? buildBackCoverImageEl(blob, item) : buildBackCoverEl(item, trackIdx, format));
  updateBackCoverMenuState(!!blob);
}
// GF6: re-draws the currently-open gatefold's back cover -- called after
// the "···" menu/edit-sheet row actually changes the stored image, so the
// turned-over face updates in place without a full re-open.
export function refreshGatefoldBackCover(){
  if(!GF) return;
  gatefoldSetBackCover(GF.item, GF.trackIdx, gatefoldItemFormat(GF.item)).catch(() => {});
}
// GF6: which album the open gatefold's back-cover menu/edit-sheet row acts
// on -- null when no gatefold is open, so wiring/gatefold.js's handlers can
// no-op cleanly instead of guessing.
export function currentGatefoldAlbumId(){
  return GF ? GF.item.albumId : null;
}

// GF7 (docs/29_GATEFOLD.md): the liner-notes editing sheet. `item` comes
// straight from whichever buildLinerNotesHeading() Edit button was
// tapped (the gatefold, its short-mode flat body, or a picture sleeve --
// buildGatefoldLeftPanel() is shared by all three), not from GF, so this
// works from any of them, not just the gatefold proper.
let linerEditItem = null;
export function openLinerEditSheet(item){
  linerEditItem = item;
  $('#linerEditArtist').textContent = item.artist;
  $('#linerEditAlbum').textContent = item.album;
  $('#linerEditText').value = albumLinerNotes(item.albumId);
  const source = albumLinerNotesSource(item.albumId);
  const box = $('#linerEditSourceBox');
  if(source){
    box.style.display = '';
    $('#linerEditSourceText').textContent = source.text;
    $('#linerEditSourceFile').textContent = 'COMMENT · ' + source.fileName;
  } else {
    box.style.display = 'none';
  }
  $('#linerEditRevert').style.display = albumLinerNoteIsOverride(item.albumId) ? '' : 'none';
  const overlay = $('#linerEditOverlay');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  openLayer('liner-edit', closeLinerEditSheet, { container: overlay });
}
export function closeLinerEditSheet(){
  $('#linerEditOverlay').classList.remove('open');
  $('#linerEditOverlay').setAttribute('aria-hidden', 'true');
  linerEditItem = null;
}
// re-draws whichever host currently shows the panel (#gfLeft, the short-
// mode flat body, or a picture sleeve) by replacing its .gf-left-panel
// wrapper wholesale -- a DOM swap, not a rebuild of the host itself,
// since #pictureSleeveBody has its own play-row sibling to leave alone.
export function refreshLinerPanel(item){
  const panelEl = document.querySelector('.gf-left-panel');
  if(panelEl) panelEl.replaceWith(buildGatefoldLeftPanel(item));
}
export function saveLinerEditSheet(){
  if(!linerEditItem) return;
  const item = linerEditItem;
  setAlbumLinerNoteOverride(item.albumId, $('#linerEditText').value);
  refreshLinerPanel(item);
  closeLayer('liner-edit');
}
export function revertLinerEditSheet(){
  if(!linerEditItem) return;
  const item = linerEditItem;
  clearAlbumLinerNoteOverride(item.albumId);
  refreshLinerPanel(item);
  closeLayer('liner-edit');
}
function updateBackCoverMenuState(usingCustomImage){
  const btn = $('#gfBackCoverDefaultBtn');
  if(btn) btn.setAttribute('aria-checked', String(!usingCustomImage));
}

// GF5 point 1: "a horizontal swipe on the closed sleeve... turns it over
// with a short Y-axis flip; two dots under the sleeve show Front/Back."
// turnedOver lives on GF (reset on every open) since it's purely this
// open's own transient view state, same lifetime as GF.panel.
function gatefoldSetTurnedOver(on){
  if(!GF) return;
  GF.turnedOver = !!on;
  if(GF.turnedOver && GF.tall) gatefoldSetTall(false);
  $('#gatefold').classList.toggle('gf-turned-over', GF.turnedOver);
  document.querySelectorAll('#gfFlipDots span').forEach((dot, i) =>
    dot.classList.toggle('active', (i === 1) === GF.turnedOver));
  const btn = $('#gfTurnOver');
  if(btn) btn.setAttribute('aria-pressed', String(GF.turnedOver));
  // UN17 point 4: the desktop spread's own text twin of the button above
  const textBtn = $('#gfTurnOverText');
  if(textBtn) textBtn.setAttribute('aria-pressed', String(GF.turnedOver));
}

export function gatefoldToggleTurnedOver(){
  if(GF) gatefoldSetTurnedOver(!GF.turnedOver);
}

export function gatefoldSwitchPanel(panel){
  if(!GF) return;
  GF.panel = panel;
  if(panel !== 'right' && GF.tall) gatefoldSetTall(false);
  const overlay = $('#gatefold');
  overlay.classList.toggle('gf-panel-left', panel === 'left');
  overlay.classList.toggle('gf-panel-right', panel === 'right');
  overlay.classList.remove('gf-panel-dragging');
  const camera = $('#gfCamera');
  if(GF.mode !== 'wide'){
    camera.style.transition = 'transform ' + GATEFOLD_ANIM.leftPanelMs + 'ms ease';
    camera.style.setProperty('--gf-cx', (panel === 'left' ? -GF.geom.panDistance : GF.geom.panDistance) + 'px');
  }
  document.querySelectorAll('#gfPanelToggle [data-panel], #gfFlatSeg [data-panel]').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.panel === panel)));
  if(GF.mode === 'short'){
    $('#gfFlatBody').innerHTML = '';
    $('#gfFlatBody').classList.remove('gf-selecting');
    if(panel === 'left') $('#gfFlatBody').appendChild(buildGatefoldLeftPanel(GF.item));
    else $('#gfFlatBody').appendChild(buildGatefoldTracklist(GF.item, GF.trackIdx));
  } else {
    // GF13 fix 2: preventScroll -- #gfLeft/#gfTracklist sit inside
    // #gfCamera's live 3D perspective transform (translate+scale, this
    // function's own --gf-cx write above), so a plain .focus() has the
    // browser try to scroll the focused element into view using its
    // static (pre-transform) layout box, which it judges off-screen --
    // that permanently sets #gatefold's own scrollLeft (it's
    // overflow:hidden, not overflow:visible, so it's still a real
    // scroll container) and visibly shifts every sibling positioned off
    // #gatefold itself (#gfSleeve, #gfBack, ...), not just the camera's
    // own contents. This was Ken's "the paper sleeve still shifts
    // position" report: the camera pan itself was never the bug.
    (panel === 'left' ? $('#gfLeft') : $('#gfTracklist')).focus({ preventScroll: true });
  }
}

let gfSkipHandler = null, gfDragCleanup = null;

function gatefoldTeardownGestures(){
  if(gfSkipHandler){ $('#gatefold').removeEventListener('pointerdown', gfSkipHandler, {capture:true}); gfSkipHandler = null; }
  if(gfDragCleanup){ gfDragCleanup(); gfDragCleanup = null; }
}

// swipe right/left between the tracklist and the inside-left panel in both
// normal mode (live camera pan over #gfStage) and short mode (plain panel
// swap over #gfFlatBody, since #gfFlatTracks sits on top of #gfStage there
// and would otherwise swallow the gesture) — a direction lock after ~8px
// keeps a vertical scroll from also triggering a panel switch — plus a
// drag-down on the info strip to close (§A3, §A7)
function gatefoldWireGestures(){
  const stage = $('#gfStage');
  const flatBody = $('#gfFlatBody');
  const info = $('#gfInfo');

  // GF2 point 1: drag the info strip down and the whole overlay follows the
  // finger live (translateY + a matching opacity fade). Release past
  // GF_CLOSE_DRAG_DISTANCE *or* GF_CLOSE_DRAG_VELOCITY (a flick, even a
  // short one) commits: the drag transform clears and closeLayer('gatefold')
  // takes over with its own close animation (the swing/fade §A3 already
  // plays). Short of either threshold, it springs back to rest with a plain
  // transition instead. REDUCED skips the live follow (no transform writes
  // while dragging) but still decides commit-vs-spring-back on release from
  // the same distance/velocity the finger actually moved.
  // GX2 (docs/47_GATEFOLD_EXITS.md decisions 3, 11): the same close drag
  // now also runs from a pull on the panel (#gfStage, #gfFlatBody) that
  // starts with the list at its top -- one implementation, three places.
  let closeDrag = null;
  const beginCloseDrag = y => { closeDrag = { lastY: y, startY: y, lastT: performance.now(), dy: 0, v: 0 }; };
  const resetCloseDragTransform = () => {
    const overlay = $('#gatefold');
    overlay.style.transition = 'transform 200ms ease, opacity 200ms ease';
    overlay.style.transform = '';
    overlay.style.opacity = '';
  };
  const moveCloseDrag = y => {
    if(!closeDrag) return;
    const dy = Math.max(0, y - closeDrag.startY);
    const now = performance.now();
    const dt = now - closeDrag.lastT;
    if(dt > 0) closeDrag.v = (y - closeDrag.lastY) / dt;
    closeDrag.lastY = y; closeDrag.lastT = now; closeDrag.dy = dy;
    if(REDUCED || !dy) return;
    const overlay = $('#gatefold');
    overlay.style.transition = 'none';
    overlay.style.transform = 'translateY(' + dy + 'px)';
    overlay.style.opacity = String(Math.max(0.4, 1 - dy / 500));
  };
  // `cancelled`: the browser took the gesture (pointercancel), so it never
  // commits, only springs back.
  const endCloseDrag = cancelled => {
    if(!closeDrag) return;
    const { dy, v } = closeDrag;
    closeDrag = null;
    if(!cancelled && closeDragCommits(dy, v)){
      $('#gatefold').style.transform = ''; $('#gatefold').style.opacity = '';
      closeLayer('gatefold');
    } else if(dy > 0){
      resetCloseDragTransform();
    }
  };

  // GX2 decision 12: a pull starts only with every scroller under the
  // finger at its top, outside track order/select mode, and never from a
  // mouse (a mouse drag there selects text; the back button and Escape
  // cover the desktop). Decided at pointer-down, committed on the first
  // locked move if that move goes down (startsPull()).
  const pullAllowedAt = (e, root) => e.pointerType !== 'mouse' && canPullClose(GF) && scrolledToTop(e.target, root);
  const maybeStartPull = (g, e, dx, dy, host) => {
    if(g.locked !== 'v' || g.pulling || g.pullChecked) return;
    g.pullChecked = true;
    if(!startsPull(g.atTop, dx, dy)) return;
    g.pulling = true;
    beginCloseDrag(g.y);
    host.setPointerCapture?.(e.pointerId);
  };

  let start = null;
  const onDown = e => { start = {x:e.clientX, y:e.clientY, locked:null, t:performance.now(), atTop: pullAllowedAt(e, stage), pulling:false, pullChecked:false}; };
  const onMove = e => {
    if(!start || !GF || GF.mode === 'short') return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if(!start.locked && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) start.locked = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
    maybeStartPull(start, e, dx, dy, stage);
    if(start.pulling){ moveCloseDrag(e.clientY); return; }
    if(start.locked === 'h' && GF.mode !== 'wide'){
      $('#gatefold').classList.add('gf-panel-dragging');
      const base = GF.panel === 'left' ? -GF.geom.panDistance : GF.geom.panDistance;
      const next = clamp(base + dx * 0.5, -GF.geom.panDistance, GF.geom.panDistance);
      $('#gfCamera').style.transition = 'none';
      $('#gfCamera').style.setProperty('--gf-cx', next + 'px');
    }
  };
  const onUp = e => {
    if(!start) return;
    const dx = e.clientX - start.x;
    if(start.pulling){
      stage.releasePointerCapture?.(e.pointerId);
      endCloseDrag(e.type === 'pointercancel');
    } else if(start.locked === 'h' && GF && GF.mode !== 'wide'){
      if(Math.abs(dx) > 60) gatefoldSwitchPanel(dx < 0 ? 'left' : (GF.panel === 'left' && dx > 0 ? 'right' : GF.panel));
      else gatefoldSwitchPanel(GF.panel);
    }
    start = null;
  };
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);

  // short mode shows #gfFlatTracks as an opaque full-cover sibling of
  // #gfStage, so the stage's own listeners above never fire there — swipe
  // needs its own (simpler: no live camera pan, just swap panels on release)
  let flatStart = null;
  const onFlatDown = e => { flatStart = {x:e.clientX, y:e.clientY, locked:null, atTop: pullAllowedAt(e, flatBody), pulling:false, pullChecked:false}; };
  const onFlatMove = e => {
    if(!flatStart || !GF || GF.mode !== 'short') return;
    const dx = e.clientX - flatStart.x, dy = e.clientY - flatStart.y;
    if(!flatStart.locked && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) flatStart.locked = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
    maybeStartPull(flatStart, e, dx, dy, flatBody);
    if(flatStart.pulling) moveCloseDrag(e.clientY);
  };
  const onFlatUp = e => {
    if(!flatStart) return;
    const dx = e.clientX - flatStart.x;
    if(flatStart.pulling){
      flatBody.releasePointerCapture?.(e.pointerId);
      endCloseDrag(e.type === 'pointercancel');
    } else if(flatStart.locked === 'h' && GF && GF.mode === 'short' && Math.abs(dx) > 60)
      gatefoldSwitchPanel(dx < 0 ? 'left' : (GF.panel === 'left' && dx > 0 ? 'right' : GF.panel));
    flatStart = null;
  };
  flatBody.addEventListener('pointerdown', onFlatDown);
  flatBody.addEventListener('pointermove', onFlatMove);
  flatBody.addEventListener('pointerup', onFlatUp);
  flatBody.addEventListener('pointercancel', onFlatUp);

  // GX2 decision 12, iPhone: the tracklist scrolls natively (no
  // touch-action is set), so Safari would take a downward drag at the top
  // as an overscroll and cancel the pointer stream. A non-passive
  // touchmove cancels the native scroll only when the gesture started at
  // the top and its first move goes down; everything else scrolls as
  // before, untouched.
  let touchPull = null;
  const onTouchStart = e => {
    const t = e.touches[0];
    touchPull = e.touches.length === 1 && canPullClose(GF) && scrolledToTop(e.target, e.currentTarget)
      ? { x: t.clientX, y: t.clientY, decided: false, pull: false } : null;
  };
  const onTouchMove = e => {
    if(!touchPull) return;
    const t = e.touches[0];
    const dx = t.clientX - touchPull.x, dy = t.clientY - touchPull.y;
    if(!touchPull.decided){
      if(!dx && !dy) return;
      touchPull.decided = true;
      touchPull.pull = startsPull(true, dx, dy);
    }
    if(touchPull.pull && e.cancelable) e.preventDefault();
  };
  const onTouchEnd = () => { touchPull = null; };
  for(const host of [stage, flatBody]){
    host.addEventListener('touchstart', onTouchStart, { passive: true });
    host.addEventListener('touchmove', onTouchMove, { passive: false });
    host.addEventListener('touchend', onTouchEnd);
    host.addEventListener('touchcancel', onTouchEnd);
  }

  // The info strip's drag (GF2 point 1), with pointer capture so a fast
  // drag that leaves #gfInfo's own bounds still delivers its move/up here.
  // GX3: the same strip, the area below the cover, also takes a sideways
  // swipe to the next or previous record. A direction lock after ~8px
  // decides which; nothing follows the finger before it, so a sideways
  // swipe never nudges the record down. The cover's own sideways pan
  // between panels (#gfStage, above) is untouched.
  let infoGesture = null;
  const onInfoDown = e => {
    infoGesture = { x: e.clientX, y: e.clientY, locked: null };
    beginCloseDrag(e.clientY); info.setPointerCapture?.(e.pointerId);
  };
  const onInfoMove = e => {
    if(!infoGesture) return;
    const dx = e.clientX - infoGesture.x, dy = e.clientY - infoGesture.y;
    if(!infoGesture.locked && (Math.abs(dx) > 8 || Math.abs(dy) > 8)){
      infoGesture.locked = Math.abs(dx) > Math.abs(dy) && canStepRecord(GF) ? 'h' : 'v';
      if(infoGesture.locked === 'h') endCloseDrag(true);
    }
    if(infoGesture.locked === 'v') moveCloseDrag(e.clientY);
  };
  const onInfoUp = e => {
    if(!infoGesture) return;
    const gest = infoGesture; infoGesture = null;
    info.releasePointerCapture?.(e.pointerId);
    if(gest.locked === 'h'){
      const dir = swipeStep(e.clientX - gest.x);
      if(dir && e.type !== 'pointercancel') gatefoldStepRecord(dir);
      return;
    }
    endCloseDrag(false);
  };
  info.addEventListener('pointerdown', onInfoDown);
  info.addEventListener('pointermove', onInfoMove);
  info.addEventListener('pointerup', onInfoUp);
  info.addEventListener('pointercancel', onInfoUp);

  // GF13 point 3: the back-cover flip is reachable only via the
  // "Flip cover" button (#gfTurnOver, wired in src/wiring/gatefold.js) --
  // a swipe here used to also trigger it, which collided with the
  // tracklist/inside-left panel swipe wired on #gfStage/#gfFlatBody
  // above. #gfCover sits inside #gfStage, so any drag starting there is
  // already handled (and correctly ignored while on the cover) by that
  // gesture; no separate listener is wired here anymore.

  gfDragCleanup = () => {
    stage.removeEventListener('pointerdown', onDown);
    stage.removeEventListener('pointermove', onMove);
    stage.removeEventListener('pointerup', onUp);
    stage.removeEventListener('pointercancel', onUp);
    flatBody.removeEventListener('pointerdown', onFlatDown);
    flatBody.removeEventListener('pointermove', onFlatMove);
    flatBody.removeEventListener('pointerup', onFlatUp);
    flatBody.removeEventListener('pointercancel', onFlatUp);
    for(const host of [stage, flatBody]){
      host.removeEventListener('touchstart', onTouchStart);
      host.removeEventListener('touchmove', onTouchMove);
      host.removeEventListener('touchend', onTouchEnd);
      host.removeEventListener('touchcancel', onTouchEnd);
    }
    info.removeEventListener('pointerdown', onInfoDown);
    info.removeEventListener('pointermove', onInfoMove);
    info.removeEventListener('pointerup', onInfoUp);
    info.removeEventListener('pointercancel', onInfoUp);
    const overlay = $('#gatefold');
    overlay.style.transform = ''; overlay.style.transition = ''; overlay.style.opacity = '';
  };
}

function gatefoldSettledState(mode){
  const camera = $('#gfCamera'), cover = $('#gfCover');
  camera.style.transition = 'none';
  camera.style.setProperty('--gf-s', mode === 'wide' ? '1' : '.55');
  camera.style.setProperty('--gf-cx', mode === 'wide' ? GF.geom.panDistance + 'px' : '0px');
  cover.style.transition = 'none';
  cover.style.transform = 'rotateY(-180deg)';
  $('#gfShadow').style.opacity = '0';
}

// tapping anywhere during the opening jumps straight to the settled spread,
// with a short fade, so repeat opens never feel slow (§A3)
function gatefoldSkipToSettled(mode){
  const overlay = $('#gatefold');
  overlay.style.transition = 'opacity ' + GATEFOLD_ANIM.skipMs + 'ms linear';
  gatefoldSettledState(mode);
  gatefoldChromeIn(overlay);
  requestAnimationFrame(() => { $('#gfTracklist').focus({ preventScroll: true }); });
}

async function runGatefoldOpen(mode){
  const overlay = $('#gatefold'), camera = $('#gfCamera'), cover = $('#gfCover');
  const seq = GF.seq;
  // GF9 fix: no stopPropagation -- this only jumps the opening animation to
  // its settled state; the same tap must still reach the track row under it
  // so a long-press started during the opening swing still arms its timer
  // instead of silently eating that first touch.
  const skip = () => { gatefoldSkipToSettled(mode); };
  gfSkipHandler = skip;
  overlay.addEventListener('pointerdown', skip, {capture:true, once:true});

  if(REDUCED || mode === 'short'){
    // no cover swings open here, so nothing else lifts its shadow off the
    // tracklist
    $('#gfShadow').style.transition = 'none';
    $('#gfShadow').style.opacity = '0';
    overlay.style.opacity = '0';
    overlay.style.transition = 'opacity 150ms linear';
    void overlay.offsetWidth;
    overlay.style.opacity = '1';
    await sleep(150);
  } else {
    camera.style.transition = 'none';
    camera.style.setProperty('--gf-s', '1');
    camera.style.setProperty('--gf-cx', GF.geom.panDistance + 'px');
    cover.style.transition = 'none';
    cover.style.transform = 'rotateY(0deg)';
    overlay.style.opacity = '0';
    void overlay.offsetWidth;
    overlay.style.transition = 'opacity ' + GATEFOLD_ANIM.liftMs + 'ms ' + GATEFOLD_ANIM.liftEasing;
    overlay.style.opacity = '1';
    await sleep(GATEFOLD_ANIM.liftMs);
    if(!GF || GF.seq !== seq) return;

    if(mode !== 'wide'){
      camera.style.transition = 'transform ' + GATEFOLD_ANIM.swingMs + 'ms ' + GATEFOLD_ANIM.swingEasing;
      camera.style.setProperty('--gf-s', '.55'); camera.style.setProperty('--gf-cx', '0px');
    }
    cover.style.transition = 'transform ' + GATEFOLD_ANIM.swingMs + 'ms ' + GATEFOLD_ANIM.swingEasing;
    cover.style.transform = 'rotateY(-180deg)';
    $('#gfShadow').style.transition = 'opacity ' + GATEFOLD_ANIM.swingMs + 'ms linear';
    $('#gfShadow').style.opacity = '0';
    await sleep(GATEFOLD_ANIM.swingMs);
    if(!GF || GF.seq !== seq) return;

    await sleep(GATEFOLD_ANIM.holdMs);
    if(!GF || GF.seq !== seq) return;

    if(mode !== 'wide'){
      camera.style.transition = 'transform ' + GATEFOLD_ANIM.pushMs + 'ms ' + GATEFOLD_ANIM.swingEasing;
      camera.style.setProperty('--gf-s', '1'); camera.style.setProperty('--gf-cx', GF.geom.panDistance + 'px');
    }
    gatefoldChromeIn(overlay);
    await sleep(GATEFOLD_ANIM.pushMs);
    if(!GF || GF.seq !== seq) return;
  }
  overlay.removeEventListener('pointerdown', skip, {capture:true});
  gfSkipHandler = null;
  gatefoldChromeIn(overlay);
  $('#gfTracklist').focus({ preventScroll: true });
}

// GC9: straight to where the record was left, with no opening swing.
function gatefoldSettleAt(mode, place){
  gatefoldSettledState(mode);
  gatefoldChromeIn($('#gatefold'));
  gatefoldSwitchPanel(place.panel);
  $('#gfCamera').style.transition = 'none';
  $('#gfCamera').style.setProperty('--gf-s', '1');
  foldPills().forEach((b, i) => { if(place.unfolded[i]) b.click(); });
  GF_SCROLLERS.forEach((sel, i) => { $(sel).scrollTop = place.tops[i]; });
}

// GX3 (docs/47_GATEFOLD_EXITS.md decision 14): everything that fills the
// open overlay with one record -- geometry, tint, sleeve pockets,
// tracklist, inside-left panel, info strip, covers -- split out of
// openGatefold() so a step to the next or previous record rebuilds it in
// place, with no new layer and no history entry. GF must already hold
// this record's item/trackIdx/geom/discGroups/night/seq.
function gatefoldBuildRecord(item, trackIdx, format){
  pushGatefoldGeometryVars(GF.geom);
  const overlay = $('#gatefold');
  overlay.setAttribute('aria-label', item.album + ' by ' + item.artist);
  overlay.classList.toggle('gf-night', GF.night);
  // UN6 point 2: set once this open's own tint resolves (sync from cache
  // on a repeat visit, otherwise a beat after the sampling finishes) --
  // GF.seq guards against a fast close/reopen landing a stale album's
  // colour on the gatefold that's actually open by the time it resolves.
  applyGatefoldTint(overlay, item.albumId, GF.seq);

  gatefoldBuildSleevePockets(GF.discGroups);
  const sizeAttr = platterSizeAttr(format);
  gatefoldSleevePocketEls().forEach(wrap => wrap.setAttribute('data-size', sizeAttr));
  gatefoldApplyPocketDeadWax(item);

  $('#gfTracklist').innerHTML = ''; $('#gfTracklist').appendChild(buildGatefoldTracklist(item, trackIdx));
  $('#gfTracklist').scrollTop = 0;
  // GS4: a record always opens out of Select
  $('#gfTracklist').classList.remove('gf-selecting');
  const flatBody = $('#gfFlatBody');
  if(flatBody) flatBody.classList.remove('gf-selecting');
  $('#gfLeft').innerHTML = ''; $('#gfLeft').appendChild(buildGatefoldLeftPanel(item));
  gatefoldInfoAndSleeveHTML(item);
  gatefoldSetCoverArt(item).catch(() => {});
  gatefoldSetBackCover(item, trackIdx, format).catch(() => {});
  gatefoldSetTurnedOver(false);
  updateGatefoldSleeveState();
}

// The tracklist (and the short-mode list and inside-left panel) open at
// the top, on track 1. gatefoldBuildRecord() already sets scrollTop = 0,
// but on an open the overlay is still display:none at that point, where
// the write does nothing, and Safari then puts back the scroll position
// the list had when the last record closed. So it's set again here, once
// the overlay is shown.
function gatefoldScrollListsToTop(){
  ['#gfTracklist', '#gfFlatBody', '#gfLeft'].forEach(sel => { const n = $(sel); if(n) n.scrollTop = 0; });
}

// GX3 decision 13: what opens here rather than in another view -- not a
// loose-tracks card, a sealed record (its sealed front) or a single (the
// picture sleeve), the same order openCrateAlbum() routes by.
function opensInGatefold(it){
  return !!it && it.kind !== 'loose' && !isAlbumSealed(it.albumId) && gatefoldTrackIndices(it).length > 1;
}

export function gatefoldNeighbours(){
  if(!GF) return { prev: null, next: null };
  return recordNeighbours(GF.originList, GF.item.albumId, opensInGatefold);
}

// GX3 decisions 13, 15, 16: each button names its neighbour (as text),
// keeps its space but hides at an end, and is gone in short mode and in
// track order/select mode.
export function updateGatefoldStepButtons(){
  const n = gatefoldNeighbours();
  for(const dir of ['prev', 'next']){
    const btn = $(dir === 'prev' ? '#gfPrevRecord' : '#gfNextRecord');
    if(!btn) continue;
    const st = stepButtonState(GF, dir, n[dir]);
    btn.hidden = !st.shown;
    btn.classList.toggle('gf-step-none', !st.present);
    btn.setAttribute('aria-label', st.name);
    const title = btn.querySelector('.gf-step-title');
    if(title) title.textContent = st.title;
  }
}

const GF_STEP_SLIDE_MS = 100; // each half of the ~200ms swap (decision 14)
const GF_STEP_SLIDE_PX = 24;
function gatefoldStepParts(){
  return ['#gfStage', '#gfInfo', '#gfSleeve'].map(sel => $(sel)).filter(Boolean);
}
function gatefoldSlide(parts, fromX, toX, fromO, toO){
  return parts.map(p => typeof p.animate === 'function'
    ? p.animate([{ transform: 'translateX(' + fromX + 'px)', opacity: fromO }, { transform: 'translateX(' + toX + 'px)', opacity: toO }],
      { duration: GF_STEP_SLIDE_MS, easing: 'ease', fill: 'forwards' })
    : null);
}

let gfStepping = false;
// The next/previous buttons and the swipe below the cover (GX3).
export async function gatefoldStepRecord(dir){
  if(!GF || gfStepping || !canStepRecord(GF)) return;
  if(!$('#gatefold').classList.contains('gf-chrome-in')) return;
  const item = gatefoldNeighbours()[dir === 'prev' ? 'prev' : 'next'];
  if(!item) return;
  gfStepping = true;
  try { await gatefoldStepTo(item, dir); }
  finally { gfStepping = false; }
}

// GX3 decision 14: swap the open record for `item` in place. The nav stack
// and history are untouched, so back still closes to where the first
// record was opened from (GF.origin, and its list snapshot, stay); what's
// playing carries on. The new record opens on its tracklist side with
// its front cover showing: a short sideways slide, or with Reduce Motion
// an instant change.
export async function gatefoldStepTo(item, dir){
  const g = GF;
  const trackIdx = gatefoldTrackIndices(item);
  if(!g || !trackIdx.length) return;
  const seq = ++gfSeqCounter;
  g.seq = seq;
  const s = dir === 'prev' ? 1 : -1;
  const parts = gatefoldStepParts();
  let out = [];
  if(!REDUCED){
    out = gatefoldSlide(parts, 0, s * GF_STEP_SLIDE_PX, 1, 0);
    await sleep(GF_STEP_SLIDE_MS);
    if(GF !== g || g.seq !== seq){ out.forEach(a => a && a.cancel()); return; }
  }
  // PK3 decision 15, as openCrateAlbum() does: opening another record
  // takes the "Pulled for you" tag off the pulled one.
  if(!isPulledAlbum(item.albumId)) clearPulledAlbum();
  if(g.tall) gatefoldSetTall(false);
  const format = gatefoldItemFormat(item);
  Object.assign(g, { item, trackIdx, panel: 'right', turnedOver: false,
    geom: gatefoldGeometry(format, window.innerWidth),
    discGroups: gatefoldPocketGroups(trackIdx),
    night: isAfterSunset(currentDayPosition().phase) });
  g.selection.clear();
  const overlay = $('#gatefold');
  overlay.classList.add('gf-panel-right');
  overlay.classList.remove('gf-panel-left', 'gf-panel-dragging');
  gatefoldBuildRecord(item, trackIdx, format);
  // The opened, tracklist-side resting pose runGatefoldOpen() ends on:
  // full scale, panned to the tracklist, cover swung open.
  const camera = $('#gfCamera'), cover = $('#gfCover');
  camera.style.transition = 'none';
  camera.style.setProperty('--gf-s', '1');
  camera.style.setProperty('--gf-cx', g.geom.panDistance + 'px');
  cover.style.transition = 'none';
  cover.style.transform = 'rotateY(-180deg)';
  $('#gfShadow').style.opacity = '0';
  updateGatefoldStepButtons();
  gatefoldRelayoutSleeveRows();
  gatefoldUpdateUnfold();
  if(!REDUCED){
    const back = gatefoldSlide(parts, -s * GF_STEP_SLIDE_PX, 0, 0, 1);
    out.forEach(a => a && a.cancel());
    await sleep(GF_STEP_SLIDE_MS);
    back.forEach(a => a && a.cancel());
  }
}

let gfSeqCounter = 0;

export function openGatefold(item, opts){
  if(GF) return;
  const mode = gatefoldViewportMode();
  const trackIdx = gatefoldTrackIndices(item);
  if(!trackIdx.length) return;
  // GF3 point 1: the record's own format (12"/10"/7", through the
  // personal Auto/33/45 override, same as gatefoldFormatLines()/
  // gatherRecordShareData()) drives this open's own geometry -- panel/
  // pan/pocket/disc sizes, pushed as CSS vars below -- and the pocket
  // disc's own [data-size] label-inset scaling (point 2), the same
  // [data-size]-keyed convention SZ1 already uses for the platter.
  // isSingleRecord() routing to the picture sleeve instead of here is
  // unchanged, upstream in crate/view.js's openCrateAlbum().
  const format = gatefoldItemFormat(item);
  // UN7 point 1: fit the real phone -- panelSize now comes from the
  // actual viewport width, not a flat 350 literal that ran off the right
  // edge on a 390px phone. Read once here, same "doesn't change under
  // the user mid-look" posture GF11 point 2 already uses just below.
  const geom = gatefoldGeometry(format, window.innerWidth);
  // GF4 point 1/3: the discs this album actually spans -- one sleeve
  // pocket each, built fresh below (gatefoldBuildSleevePockets()).
  // Stored on GF since several later functions (flourish, the empty-
  // pocket toggle, the handoff start rect) need it for as long as this
  // open lasts, the same lifetime GF.geom already has.
  const discGroups = gatefoldPocketGroups(trackIdx);
  // GF11 point 2: "changes apply when the gatefold opens; an open
  // gatefold doesn't change under the user mid-look" -- read once here,
  // off the real wall-clock sky (currentDayPosition() folds in only the
  // Sundown preview slider, never Pure/Vinyl or the playback rate --
  // point 2's own "this is about time of day, not playback speed").
  const night = isAfterSunset(currentDayPosition().phase);
  const origin = (opts && opts.origin) || null;
  GF = {item, trackIdx, panel:'right', seq: ++gfSeqCounter, mode, returnFocus: document.activeElement, geom, discGroups, turnedOver: false, night, reordering: false, selecting: false, selection: new Set(),
    tall: false, tallBeforeMode: false, origin, originList: snapshotOriginList(origin)};
  gatefoldSetBackLabel(GF.origin);

  const overlay = $('#gatefold');
  overlay.classList.toggle('gf-wide', mode === 'wide');
  overlay.classList.toggle('gf-short', mode === 'short');
  overlay.classList.remove('gf-chrome-in', 'gf-tall');
  overlay.classList.add('gf-panel-right');
  overlay.classList.remove('gf-panel-left', 'gf-panel-dragging');
  overlay.style.opacity = '';

  gatefoldBuildRecord(item, trackIdx, format);
  // docs/13_CRATE.md's pull gesture: "the record slides out of the sleeve
  // ... then the gatefold opens with the disc already out" — a committed
  // crate pull (src/crate/view.js's commitPull()) passes {discAlreadyOut:true}
  // so the gatefold's own sleeve-disc icon continues straight from the
  // pull's own reveal instead of starting at rest, reusing the exact same
  // out-then-settle flourish a track play from inside the gatefold already
  // has (§A6).
  if(opts && opts.discAlreadyOut) gatefoldSleeveFlourish();

  if(mode === 'short'){
    $('#gfFlatTracks').classList.add('show');
    $('#gfFlatBody').innerHTML = ''; $('#gfFlatBody').appendChild(buildGatefoldTracklist(item, trackIdx));
    document.querySelectorAll('#gfFlatSeg [data-panel]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.panel === 'right')));
  } else {
    $('#gfFlatTracks').classList.remove('show');
  }
  updateGatefoldStepButtons();
  // GF1 point 2: the inside-left cue always shows now (no liner-notes/
  // credits gate) -- it opens Your copy (rating, sleeve note, pin, share),
  // which every record has, not just one with notes in its files.

  updateGatefoldScale();
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden','false');
  gatefoldScrollListsToTop();
  gatefoldRelayoutSleeveRows();
  gatefoldUpdateUnfold();
  gatefoldWireGestures();
  const place = opts && opts.place;
  if(!place) runGatefoldOpen(mode);
  // GX1 (docs/47_GATEFOLD_EXITS.md decision 1): the mini-player and the
  // tab bar/desktop sidebar are drawn over the open record (z-index 40 over
  // 30), so they stay reachable too rather than going inert with the rest
  // of the app. A tab tap closes the record (shell/routes.js's
  // routeFromTab()); the mini-player opens the player as the next layer up.
  openLayer('gatefold', closeGatefold, { instantClose: closeGatefoldInstant,
    container: [overlay, ...GATEFOLD_LIVE_CHROME_IDS.map(id => document.getElementById(id))] });
  if(place) gatefoldSettleAt(mode, place);   // after openLayer(), so the panel has the focus
}

export async function closeGatefold(){
  if(!GF) return;
  const g = GF; GF = null;
  gatefoldTeardownGestures();
  const overlay = $('#gatefold'), camera = $('#gfCamera'), cover = $('#gfCover');
  overlay.classList.remove('gf-chrome-in');
  if(REDUCED || g.mode === 'short'){
    overlay.style.transition = 'opacity 150ms linear';
    overlay.style.opacity = '0';
    await sleep(150);
  } else {
    if(g.mode !== 'wide'){
      camera.style.transition = 'transform ' + Math.round(GATEFOLD_ANIM.closeMs * 0.4) + 'ms ease-in';
      camera.style.setProperty('--gf-s', '.55'); camera.style.setProperty('--gf-cx', '0px');
    }
    cover.style.transition = 'transform ' + Math.round(GATEFOLD_ANIM.closeMs * 0.6) + 'ms ' + GATEFOLD_ANIM.swingEasing;
    cover.style.transform = 'rotateY(0deg)';
    await sleep(Math.round(GATEFOLD_ANIM.closeMs * 0.6));
    overlay.style.transition = 'opacity ' + Math.round(GATEFOLD_ANIM.closeMs * 0.4) + 'ms linear';
    overlay.style.opacity = '0';
    await sleep(Math.round(GATEFOLD_ANIM.closeMs * 0.4));
  }
  overlay.classList.remove('open','gf-wide','gf-night');
  overlay.classList.remove('gf-tall');
  $('#gfFlatTracks').classList.remove('show');
  overlay.style.opacity = ''; overlay.style.transition = '';
  overlay.setAttribute('aria-hidden','true');
  overlay.setAttribute('aria-label','');
  if(g.returnFocus && document.contains(g.returnFocus) && typeof g.returnFocus.focus === 'function') g.returnFocus.focus();
  else { const stage = $('.crate-stage'); if(stage) stage.focus(); }
}

// an immediate, non-animated close for when the gatefold is being replaced
// by real navigation (a credit link) rather than dismissed on its own
export function closeGatefoldInstant(){
  if(!GF) return;
  GF = null;
  gatefoldTeardownGestures();
  const overlay = $('#gatefold');
  overlay.classList.remove('open','gf-wide','gf-chrome-in','gf-night');
  overlay.classList.remove('gf-tall');
  $('#gfFlatTracks').classList.remove('show');
  overlay.style.opacity = ''; overlay.style.transition = '';
  overlay.setAttribute('aria-hidden','true');
  overlay.setAttribute('aria-label','');
}
