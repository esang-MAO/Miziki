/* ================= crate view (opens from within the "S3" header) ==========
   This is crate-shelf rendering, not gatefold code.
   `renderCrate()`/`applyCrateMiniInset()`/`centerEmptyState()` are
   exported for `renderTracks()` (`src/library/view.js`) and
   `src/shell/mini-player.js` to call; `openCrateAlbum()` is the crate's
   own entry point into the gatefold/sealed sheet. */
import { S } from '../state.js';
import { $, el } from '../util/dom.js';
import { pressable } from '../ui/press.js';
import { clamp } from '../util/math.js';
import { REDUCED } from '../util/motion.js';
import { isDesktopShell } from '../util/viewport.js';
import { CRATE_ORIGIN_Y, CRATE_PALETTE, CRATE_VISIBLE_A, CRATE_DPR, CRATE_DEPTH_SPREAD } from './constants.js';
import { cardSizeForStage, flowPose, flowZIndex } from './geometry.js';
import { isAlbumSealed, buildSealOverlay, sealedQuietPlay } from '../library/sealed.js';
import { thumbURL } from '../library/thumbs.js';
import { setQueue } from '../player/queue.js';
import { crateCountLabel } from '../library/model.js';
import { queueSave } from '../storage/meta.js';
import { isLibraryRouteVisible } from '../shell/routes.js';
import { getCrateArtURL, prewarmCrateAnchorL, smallCover, warmSmallCovers } from './tiers.js';
import { flickTarget, settleMove, withEndGive } from './settle.js';
import { createSideStacks } from './side-stacks.js';
import { runCrateColourPass } from './colour.js';
import { METAL_COLORS } from '../record-art/metals.js';
import { buildPeekDisc } from '../record-art/peek.js';
import { wearStage } from '../record-art/wear.js';
import { buildRailTicks } from '../ui/letter-rail.js';
import { dividerArtEl } from './divider-art.js';
import { buildHouseSleeve, houseSleeveKind } from '../ui/house-sleeve.js';
import {
  ensureCrateModel, invalidateCrateModel, crateLatelyStale, isNowPlayingAlbum, onPlatterLabel, persistCrateAnchor,
  crateRailJumpTarget, crateVariantJumpTarget, crateAlbumJumpTarget, libraryHasGenres, libraryHasLabels, CRATE_GROUP_LABELS, stickerFor, stickerAriaLabel, crate45ChipFor, crateLpCountFor, catalogLineFor, playedLineFor, eraTintFor,
  classifyCratePointerTrace, cratePullProgress, cratePendingTraceMoved, cratePeekRise, CRATE_PULL_HOLD_MS, CRATE_PULL_COMMIT_FRACTION,
  CRATE_PULL_REVERSAL_PX, CRATE_SWIPE_MS,
  sectionIndexAt, clampToSection, isHorizontalCrateDrag, crateSectionDragCommits, crateLetterFor, recordPlayIdx, crateDividerRecords, shuffledRecordsIdx, crateHidden,
} from './model.js';
import { resolveLastPlayedAlbum } from '../launch/intro.js';
import { libGo } from '../library/trail.js';
import { openGatefold } from '../gatefold/view.js';
import { openSealedFront } from '../gatefold/sealed-front.js';
import { makeOrigin } from '../gatefold/exits.js';
import { isSingleRecord, openPictureSleeve } from '../gatefold/picture-sleeve.js';
import { playNext, addToQueue } from '../player/queue.js';
import { openLayer, closeLayer, closeLayerThen } from '../shell/nav-stack.js';
import { updateTicker } from './ticker.js';
import { trackIdentityKey, selectVariant, getVariantDef } from '../record-art/tiers.js';
import { fmt } from '../util/text.js';
import { realDayPosition } from '../sundown/solar.js';
import { pickCandidates, pickRecord, rememberPick, pickTarget, riffleDurationMs, rifflePosAt, riffleSpeed,
  PULLED_TAG_TEXT, isPulledAlbum, setPulledAlbum, clearPulledAlbum, onPulledChange } from './pick.js';
import {
  playHookPreview, stopHookPreview, hookPreviewInfo, hookPreviewElapsedSec, hookPreviewAnalyser,
} from '../audio/hook-preview.js';

// D5 (docs/DESKTOP_LAYOUT.md): flowPose()'s own pixel offsets (170, 34, 70…)
// were tuned against this exact card edge length — reading the live
// --crate-card-size (src/styles/10-crate.css, overridden larger at
// 1024px+ by src/styles/23-desktop.css) and scaling flowPose()'s existing
// opts.spread lever by the ratio keeps a bigger desktop card from
// overlapping its neighbours any more tightly than this baseline already
// does on a phone — no change needed to flowPose() itself, since spread
// already exists for exactly this (launch/intro.js's own flourish already
// uses it the same way).
// LB5 (docs/36A_LIBRARY_AND_LAUNCH.md decision 12): the now-playing chip's
// three-bar icon and chevron are built as real SVG nodes (etchings.js's
// own createElementNS() pattern) rather than a literal innerHTML string,
// so there's nothing here for the no-restricted-syntax ESLint rule to
// even consider.
const SVGNS = 'http://www.w3.org/2000/svg';
// LA4 (docs/36A_LIBRARY_AND_LAUNCH.md decision 20): the empty crate's own
// still sleeve (#emptyCrateSleeve, miziki.html) -- BD14b (docs/38_BEFORE_
// THE_DOMAIN.md) repaints its face with a fresh plain house sleeve every
// time the empty state shows (src/library/view.js's renderTracks()),
// rather than a fixed Miziki mark set once at module load.
const BASE_CRATE_CARD_SIZE = 278;
// MO1 (docs/85_MOTION.md): how many records round the front one keep a small
// cover ready (a hard flick runs about 15), how long a section takes to slide
// across, and how long the opening gatefold takes to cover the crate
const WARM_RECORDS = 60, SECTION_SLIDE_MS = 300, GATEFOLD_COVERS_MS = 620;
function currentCardSize(){
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--crate-card-size'));
  return (v > 0) ? v : BASE_CRATE_CARD_SIZE;
}

// CR3 point 1: a small matte dot, not the full plated-finish band
// metalBackground() draws for the platter itself — "14px, radial
// highlight" per the design doc, reusing METAL_COLORS as the one source
// of truth for which hex means which metal.
// CO7 (docs/37_COLOUR.md, recommendation 8): drawn under 48px, so it must
// still use METAL_COLORS' own three real stops (shadow/mid/highlight) as
// a gradient — this used to fake the highlight/shadow with a flat white/
// black overlay over `mid` alone, which drew every metal's dot with the
// same two overlay tones instead of that metal's own (Adams 4: a metal
// needs its own highlight and shadow to read as metal, not just any
// light/dark).
function metalDotBackground(name){
  const m = METAL_COLORS[name];
  if(!m) return 'radial-gradient(circle at 35% 30%, rgba(255,255,255,.65) 0%, #999 55%, rgba(0,0,0,.35) 100%)';
  return 'radial-gradient(circle at 35% 30%, ' + m.highlight + ' 0%, ' + m.mid + ' 55%, ' + m.shadow + ' 100%)';
}

// CR3 point 1/2: one .crate-sticker element for whichever kind
// stickerFor() returned — never called for 'sealed' (that's still the
// existing film+chip, CR6's own job to redesign) or null.
function buildStickerEl(sticker){
  if(sticker.kind === 'metal'){
    const dot = document.createElement('div');
    dot.className = 'crate-sticker crate-sticker-metal';
    dot.style.background = metalDotBackground(sticker.metal);
    dot.setAttribute('aria-label', sticker.metal + ' metal');
    return dot;
  }
  const tag = document.createElement('div');
  tag.className = 'crate-sticker crate-sticker-' + sticker.kind;
  tag.textContent = sticker.kind === 'pulled' ? PULLED_TAG_TEXT
    : sticker.kind === 'new' ? 'New'
    : sticker.kind === 'edition' ? 'New edition'
    : sticker.kind === 'friends' ? (sticker.count || 1) + (sticker.count === 1 ? ' friend' : ' friends')
    : sticker.kind === 'hires' ? (sticker.bits || '') + '/' + Math.round((sticker.rate || 0) / 1000)
    : '';
  // AC6 (docs/39_ACCESSIBILITY.md, finding 10): unlike the metal dot above
  // (an `aria-label` already since its own info is only ever a colour, not
  // text), these three kinds' own bare textContent reads out of context on
  // a VoiceOver swipe -- "New" alone, a bare count, or a bare "24/96" with
  // no unit words. None of this is said anywhere else on the card, so it
  // gets a fuller label here instead (stickerAriaLabel(), crate/model.js).
  const label = stickerAriaLabel(sticker);
  if(label) tag.setAttribute('aria-label', label);
  return tag;
}

// PK3 (docs/45_PICK_A_RECORD.md decisions 3, 16): (re)draws a card's one
// sticker from stickerFor(), so the "Pulled for you" tag can land and
// clear on the cards already in the stack. A sealed card keeps its film
// and only gets a sticker when it's the pulled one; .crate-card-pulled
// hides the film's own SEALED date tag while the pulled tag covers it.
function syncCardSticker(card, item){
  if(!item || item.type !== 'rec') return;
  const old = card.querySelector(':scope > .crate-sticker');
  if(old) old.remove();
  const sticker = stickerFor(item, isAlbumSealed(item.albumId));
  card.classList.toggle('crate-card-pulled', !!sticker && sticker.kind === 'pulled');
  if(sticker && sticker.kind !== 'sealed') card.appendChild(buildStickerEl(sticker));
}

// The crate's records, in the order on screen, as next/previous reads them.
function crateOrigin(){
  return makeOrigin('crate', 'Crate', () => ensureCrateModel().items.filter(it => it.type === 'rec'));
}

// GF12 (docs/29_GATEFOLD.md): exported now that library/view.js's own
// Albums-tab and artist-album drill-downs open through it too, the same
// sealed -> single -> gatefold order the crate has always used — one
// implementation of that branch, not three.
// GX2 (docs/47_GATEFOLD_EXITS.md): `opts.origin` (gatefold/exits.js's
// makeOrigin()) names where the record was opened from, for the gatefold's
// back button and, from GX3, its next/previous. With none given, the record
// came from the crate itself: crateOrigin().
// LN1: what tapping the artist's name on the crate card does, handed in by
// wiring/library-view.js (library/credits.js's openPersonOrArtist()) so
// this module doesn't import credits.js and close an import cycle.
let onArtist = null;
export function onCrateArtist(fn){ onArtist = fn; }

export function openCrateAlbum(item, opts){
  opts = { ...opts, origin: (opts && opts.origin) || crateOrigin() };
  // PK3 decision 15: opening another record takes the tag off the pulled
  // one; opening the pulled record itself keeps it for the way back.
  if(!isPulledAlbum(item.albumId)) clearPulledAlbum();
  if(item.kind === 'loose'){
    // LN1: a library page, so Back returns to this spot in the crate.
    libGo(w => {
      w.mode = 'crateLoose'; w.crateLooseArtist = item.artist; w.crateLooseIdx = item.idx.slice();
      w.group = null; w.playlist = null; w.person = null; w.artistAlbum = null;
    });
    return;
  }
  // GF8 (docs/29_GATEFOLD.md): a sealed record opens its sealed front
  // instead of the gatefold — peeling the wrap there is what unlocks the
  // real gatefold and its left panel. Unchanged on desktop too — a
  // sealed record still opens the sealed front there, same as on a
  // phone.
  if(isAlbumSealed(item.albumId)){ openSealedFront(item, { origin: opts.origin }); return; }
  // docs/17_SINGLES.md: a single — one side, one track — opens the flat,
  // fading picture sleeve instead of the gatefold's two-panel swing.
  // Sealing (above) takes precedence over this check.
  if(isSingleRecord(item)){ openPictureSleeve(item, { origin: opts.origin }); return; }
  // CR10 (docs/13_CRATE.md) point 1: "Tap still opens the gatefold" — the
  // side panel follows the front record on its own (onSettled(), below)
  // with nothing to tap first, so a tap's only job is what it's always
  // been on a phone: open the gatefold.
  openGatefold(item, opts);
}

// CR2 point 4 / CR10 point 1: the one-line description a divider's own
// catalog card shows — the bins get their own sentence, everything else
// keeps the existing panelSub. Used by the below-stage info panel
// (updateInfoPanel, inside renderCrate()).
function dividerDescFor(item){
  return item.kind === 'bin' && item.key === 'new' ? 'Added in the last two weeks'
    : item.kind === 'bin' && item.key === 'lately' ? 'Played in the last two weeks'
    : item.kind === 'bin' && item.key === 'picks' ? 'Pinned to in rotation'
    : (item.panelSub || '');
}

// CR3 point 3 / CR10 point 1: the catalog card — cream stock, an aubergine
// head rule, title/artist/catalog-number line, a second "PLAYED N TIMES ·
// LAST SPUN TUE" line once the record has actually been played, and a
// solid accent play disc at the right. Used by the below-stage info
// panel. CR6 moved the SEALED·[date] tag onto
// the film itself (buildSealOverlay, library/sealed.js, lower-left, on
// the cover) — this card carries no text chip of its own for it, just
// the sr-only note (the film's own tag is aria-hidden, same as every
// other seal-wrap child).
function buildCrateCatalogCard(item, sealed){
  const playing = isNowPlayingAlbum(item);
  // FT4 (docs/41_FIT.md): .is-playing lets the docked phone row show
  // "Now playing" in place of Play (10-crate.css).
  const card = el('div', playing ? 'crate-catalog-card is-playing' : 'crate-catalog-card');
  card.appendChild(el('div','crate-catalog-rule'));
  const body = el('div','crate-catalog-body');
  if(playing) body.dataset.platter = onPlatterLabel();   // the docked phone row's own words (10-crate.css)
  const text = el('div');
  const h3 = el('h3', null, item.album);
  if(playing) h3.appendChild(el('span','crate-now-chip','● ' + onPlatterLabel()));
  text.appendChild(h3);
  // FT4: artist and catalog line share a wrapper so the docked phone row
  // can run them as one line ending in "…"; stacked as before elsewhere.
  const lines = el('div','crate-info-lines');
  // LN1 (docs/55_LIBRARY_NAV.md): the artist's name opens their page.
  const sub = el('p','crate-info-sub');
  if(item.artist && onArtist){
    const link = el('button','gf-credit-link crate-artist-link', item.artist);
    link.type = 'button';
    link.addEventListener('click', e => { e.stopPropagation(); onArtist(item.artist); });
    sub.appendChild(link);
  } else sub.textContent = item.artist;
  lines.appendChild(sub);
  lines.appendChild(el('p','crate-info-meta', catalogLineFor(item)));
  text.appendChild(lines);
  const played = playedLineFor(item);
  if(played) text.appendChild(el('p','crate-info-played', played));
  if(sealed) text.appendChild(el('span','sr-only','Sealed, not played yet'));
  body.appendChild(text);
  const playBtn = el('button','crate-catalog-play','▶');
  playBtn.setAttribute('aria-label','Play ' + item.album);
  // a sealed album plays quietly from track 1, same first-play rules as
  // the sealed sheet — no sheet/overlay opens from here either (§5)
  playBtn.addEventListener('click', e => {
    e.stopPropagation();
    const order = recordPlayIdx(item);
    if(sealed){ sealedQuietPlay(order, order[0]); } else setQueue(order, 0, true);
  });
  body.appendChild(playBtn);
  card.appendChild(body);
  return card;
}

function updateCrateGroupToggleUI(){
  const hasGenres = libraryHasGenres();
  if(!hasGenres && S.crateGroup === 'genre'){ S.crateGroup = 'az'; invalidateCrateModel(); queueSave(); }
  if(S.crateGroup === 'label' && !libraryHasLabels()){ S.crateGroup = 'az'; invalidateCrateModel(); queueSave(); }
  // TH5 (docs/71_THREADS.md): an order switched off in the Bins sheet
  if(S.crateGroup !== 'az' && crateHidden(S.crateGroup)){ S.crateGroup = 'az'; invalidateCrateModel(); queueSave(); }
  // RF8 (docs/12_REFINE.md): one home for this control (#crateGroupToggleTab),
  // shown on every platform, not gated on isDesktopShell(). renderTracks()
  // already hides it by default on every render; this is the one place
  // (crate mode's own re-render hook) that turns it back on.
  const tabToggle = $('#crateGroupToggleTab');
  if(tabToggle){
    // FS6 (docs/25_FROM_SCRATCH.md point 2): the chip's row is shown/hidden
    // as a unit now (it also carries #crateRecordCount) rather than the
    // chip alone.
    const sortRow = $('#crateSortRow');
    if(sortRow) sortRow.style.display = 'flex';
    // FT3 (docs/41_FIT.md): the pill reads just "Sort"; the order in use
    // is said to screen readers here and ticked in the list it opens.
    const label = CRATE_GROUP_LABELS[S.crateGroup] || CRATE_GROUP_LABELS.az;
    tabToggle.setAttribute('aria-label', `Sort the crate. Now ${label}.`);
    // FT3: the Now playing pill lives in this row now. renderCrate() puts
    // a fresh one in the slot after this runs; the reduced-motion flat
    // list has none, so the slot starts empty either way.
    const slot = $('#crateNowSlot');
    if(slot) slot.replaceChildren();
  }
}

// CR14 (docs/14_CRATE_SECTIONS.md PR 2): the section header shared by both
// the 3D stage (renderCrate(), below) and the reduced-motion flat list
// (renderCrateFlat(), just below) — previous arrow · name + one dot per
// section · next arrow. `onNav(dir)` gets -1/+1; the caller decides what
// "switch section" means for its own rendering (an animated slide on the
// stage, an instant list swap here).
function buildSectionHeader(sections, activeIdx, onNav){
  const header = el('div','crate-section-header');
  if(sections.length <= 1) return header;   // "a sort with only one section shows no arrows and no dots"
  const prevBtn = el('button','crate-section-arrow','‹');
  prevBtn.setAttribute('aria-label','Previous section');
  prevBtn.disabled = activeIdx <= 0;
  prevBtn.addEventListener('click', () => onNav(-1));
  const mid = el('div','crate-section-mid');
  mid.appendChild(el('span','crate-section-name', sections[activeIdx].label));
  const dots = el('div','crate-section-dots');
  sections.forEach((s, i) => {
    const dot = el('span', 'crate-section-dot' + (i === activeIdx ? ' current' : ''));
    dots.appendChild(dot);
  });
  mid.appendChild(dots);
  const nextBtn = el('button','crate-section-arrow','›');
  nextBtn.setAttribute('aria-label','Next section');
  nextBtn.disabled = activeIdx >= sections.length - 1;
  nextBtn.addEventListener('click', () => onNav(1));
  header.appendChild(prevBtn); header.appendChild(mid); header.appendChild(nextBtn);
  return header;
}

// LB6 (docs/36A_LIBRARY_AND_LAUNCH.md decision 13): genre/decade's own
// section indicator — a sideways-scrolling row of chips, one per section
// in the crate model's own order (model.sections, built by buildCrateModel()
// in crate/model.js), replacing the arrows/name/dots buildSectionHeader()
// draws above — A-Z keeps that header (it still needs the arrows to cross
// into the trailing bin sections) and keeps its own letter line (LB5,
// .crate-header/updateAzLine(), untouched by this). "The current section
// is filled (--paper)" per the decision: a weight/fill change, never amber
// (CLAUDE.md's "amber never signals state"). `onJump(idx)` is called with
// the tapped chip's own section index; the caller (switchToSectionIndex())
// already handles jumping to an arbitrary index, not just ±1, so no
// separate "jump" path is needed here. The active chip scrolls into view
// whenever `activeIdx` moves — including when a swipe (not a chip tap)
// is what moved it, so the row tracks the crate instead of just driving it.
function buildSectionChips(sections, activeIdx, onJump){
  const wrap = el('div','crate-section-chips');
  if(sections.length <= 1) return wrap;   // same "nothing to show" rule as buildSectionHeader
  const scroller = el('div','crate-section-chips-scroll');
  scroller.setAttribute('role','tablist');
  scroller.setAttribute('aria-label','Jump to section');
  let activeChip = null;
  sections.forEach((s, i) => {
    const chip = el('button','crate-section-chip' + (i === activeIdx ? ' current' : ''), s.label);
    // CL6: a colour section's chip carries its swatch, so the chip row
    // reads as a strip of colour
    if(s.swatch){ chip.classList.add('has-swatch'); chip.style.setProperty('--chip-swatch', s.swatch); }
    chip.setAttribute('role','tab');
    chip.setAttribute('aria-selected', i === activeIdx ? 'true' : 'false');
    chip.addEventListener('click', () => onJump(i));
    scroller.appendChild(chip);
    if(i === activeIdx) activeChip = chip;
  });
  wrap.appendChild(scroller);
  if(activeChip) activeChip.scrollIntoView({block:'nearest', inline:'center', behavior: REDUCED ? 'auto' : 'smooth'});
  return wrap;
}

// flat, non-3D fallback for prefers-reduced-motion: a plain scrollable list,
// snap-scroll instead of momentum, cross-fade instead of the pull-to-camera
// (CRATE spec §6). CR14: "no sliding. Show the section header with arrows;
// arrows swap the flat list to that section instantly" — the list itself
// is sliced to the active section's own [start,end) span.
// PK2 (docs/45_PICK_A_RECORD.md): "Pull one for me" in the Sort list
// (crate/sort-menu.js) reaches whichever crate is on screen through this
// handle, the same way the Sort list already reaches renderTracks(). Each
// render sets it (the 3D stage or the reduced-motion flat list) and an
// empty crate clears it. Nothing here plays anything (decision 5).
let crateHandle = null;

// Play and pause change what the crate calls the record on the platter,
// without a redraw. Set by each render, like crateHandle.
let onPlatterChange = null;
if(typeof document !== 'undefined' && document.addEventListener){
  document.addEventListener('miziki-playback', () => { if(onPlatterChange) onPlatterChange(); });
}
function relabelPlatterCard(root){
  const body = root.querySelector('.is-playing .crate-catalog-body');
  if(!body || body.dataset.platter === onPlatterLabel()) return;
  body.dataset.platter = onPlatterLabel();
  body.querySelector('.crate-now-chip').textContent = '● ' + onPlatterLabel();
}

function pullCandidatesFor(model){
  const playing = model.items.find(isNowPlayingAlbum);
  return {nowMs: Date.now(), phase: realDayPosition().phase,
    playingAlbumId: playing ? playing.albumId : null, recent: S.crate.recentPicks};
}

// CL4 (docs/68_CRATE_IDEAS.md): Flip to searches the crate as it's drawn
// now and moves to a match the way "Pull one for me" does, without the
// pulled tag.
export function crateFlipModel(){ return crateHandle ? crateHandle.model : null; }
export function flipCrateTo(itemIdx){
  if(!crateHandle) return false;
  const {model, moveTo} = crateHandle;
  const sectionIdx = sectionIndexAt(model.sections, itemIdx);
  if(sectionIdx < 0) return false;
  clearPulledAlbum();
  moveTo({idx: itemIdx, sectionIdx, albumId: null});
  return true;
}

// Decision 11: the row shows only when there's a record to pull.
export function crateCanPull(){
  if(!crateHandle) return false;
  return pickCandidates(crateHandle.model, pullCandidatesFor(crateHandle.model)).length > 0;
}

// Picks a record and moves the crate to it; its album id, or null.
export function pullRecordFromCrate(){
  if(!crateHandle) return null;
  const {model, sectionIdx, moveTo} = crateHandle;
  const albumId = pickRecord(model, pullCandidatesFor(model));
  if(!albumId) return null;
  const target = pickTarget(model, albumId, sectionIdx());
  if(!target) return null;
  rememberPick(albumId);
  clearPulledAlbum();
  moveTo({idx: target.idx, sectionIdx: target.sectionIdx, albumId});
  return albumId;
}

function renderCrateFlat(host, model){
  updateCrateGroupToggleUI();
  let activeIdx = Math.max(0, sectionIndexAt(model.sections, S.crate.pos || 0));
  const wrap = el('div','crate-flat-wrap');
  const headerSlot = el('div');
  wrap.appendChild(headerSlot);
  const listSlot = el('div');
  wrap.appendChild(listSlot);
  host.appendChild(wrap);

  function renderList(){
    headerSlot.innerHTML = '';
    const jumpTo = toIdx => {
      clearPulledAlbum();
      activeIdx = clamp(toIdx, 0, model.sections.length - 1);
      S.crate.pos = model.sections[activeIdx].start;
      renderList();
    };
    // LB6: genre/decade gets the chip row here too (the reduced-motion flat
    // list shares this same header slot with the 3D stage) -- A-Z keeps
    // the arrows/name/dots header, since it still needs the arrows to step
    // into the trailing bin sections (new/sealed/picks) after the letter run.
    headerSlot.appendChild(model.group === 'genre' || model.group === 'decade' || model.group === 'label' || model.group === 'colour'
      ? buildSectionChips(model.sections, activeIdx, jumpTo)
      : buildSectionHeader(model.sections, activeIdx, dir => jumpTo(activeIdx + dir)));
    listSlot.innerHTML = '';
    renderFlatList(listSlot, model, model.sections[activeIdx]);
    // FS6 (docs/25_FROM_SCRATCH.md point 2): the shared sort-row's count
    // (#crateRecordCount) is now outside this view's own markup, so the
    // reduced-motion flat list has to keep it current too, same as the 3D
    // stage's updateHeaderLeft() does on every section switch.
    const section = model.sections[activeIdx];
    const count = model.items.slice(section.start, section.end).filter(it => it.type === 'rec').length;
    const countEl = $('#crateRecordCount');
    if(countEl) countEl.textContent = crateCountLabel(count, section);
  }
  renderList();
  // PK2 decision 14: Reduce Motion has no flip-through to show, so the
  // pull crossfades the list (the same 150ms fade a row tap uses) to the
  // record's section and brings its row into view, focused so VoiceOver
  // reads it.
  crateHandle = {model, sectionIdx: () => activeIdx, moveTo: target => {
    const body = $('#libBody');
    if(body){ body.style.transition = 'opacity 150ms ease'; body.style.opacity = '0'; }
    setTimeout(() => {
      activeIdx = target.sectionIdx;
      S.crate.pos = target.idx;
      setPulledAlbum(target.albumId);
      renderList();
      const row = listSlot.querySelector('[data-crate-idx="' + target.idx + '"]');
      if(row){ row.tabIndex = -1; row.scrollIntoView({block:'center'}); row.focus({preventScroll:true}); }
      if(body) body.style.opacity = '1';
    }, 150);
  }};
  // PK3: the flat list's rows carry the tag in their title line; it lands
  // and clears in place so the focused row keeps focus.
  onPulledChange(() => syncFlatPulledTags(listSlot, model));
}

function flatPulledTag(){
  return el('span','crate-sticker crate-sticker-pulled crate-flat-pulled', PULLED_TAG_TEXT);
}
function syncFlatPulledTags(host, model){
  host.querySelectorAll('[data-crate-idx]').forEach(row => {
    const item = model.items[Number(row.dataset.crateIdx)];
    const title = row.querySelector('.t-name b');
    if(!item || !title) return;
    const tag = title.querySelector('.crate-flat-pulled');
    const want = isPulledAlbum(item.albumId);
    if(want && !tag) title.appendChild(flatPulledTag());
    else if(!want && tag) tag.remove();
  });
}

// what a screen reader calls a record or a divider
function cardLabel(item){
  return item.type === 'div' ? 'Divider ' + item.label + ', ' + item.meta.toLowerCase()
    : item.album + ', ' + item.artist + ', ' + item.trackCount + (item.trackCount===1?' track':' tracks');
}

function renderFlatList(host, model, section){
  const list = el('div','crate-flat-list');
  model.items.slice(section.start, section.end).forEach((item, j) => {
    if(item.type === 'div'){
      list.appendChild(el('div','crate-flat-divider', item.label + ' — ' + item.meta));
      return;
    }
    const row = el('div','crate-flat-item');
    row.dataset.crateIdx = String(section.start + j);
    if(isNowPlayingAlbum(item)) row.classList.add('crate-flat-current');
    const sealed = isAlbumSealed(item.albumId);
    const art = thumbURL['album:' + item.albumId] || (S.tracks[item.idx[0]] && S.tracks[item.idx[0]].art);
    if(art){
      // NV6 (docs/11_SMOOTH_NAVIGATION.md): this is a plain scrolling list
      // of thumbnails (the reduced-motion fallback crate), the same "list
      // thumbnail" case library/view.js's songRow/groupRow already cover —
      // lazy/async plus the fixed size .crate-flat-item img already has in
      // CSS (10-crate.css, 56x56). The animated 3D crate stage just below
      // this function is a different, bounded-count case and is untouched.
      const im = document.createElement('img');
      im.src = art; im.alt = '';
      im.loading = 'lazy'; im.decoding = 'async';
      im.width = 56; im.height = 56;
      row.appendChild(im);
    }
    else { const flat = el('span','crate-flat-flat'); flat.style.background = CRATE_PALETTE[row.childElementCount % CRATE_PALETTE.length]; row.appendChild(flat); }
    const text = pressable(el('span','t-name'), cardLabel(item));
    const titleEl = el('b', null, item.album);
    if(sealed) titleEl.appendChild(el('span','new-tag','NEW'));
    if(isPulledAlbum(item.albumId)) titleEl.appendChild(flatPulledTag());
    text.appendChild(titleEl);
    text.appendChild(el('em', null, item.artist + ' · ' + item.trackCount + (item.trackCount===1?' track':' tracks')));
    row.appendChild(text);
    const playBtn = el('button','t-edit','▶');
    playBtn.setAttribute('aria-label','Play ' + item.album);
    playBtn.addEventListener('click', e => {
      e.stopPropagation();
      const order = recordPlayIdx(item);
      if(sealed){ sealedQuietPlay(order, order[0]); } else setQueue(order, 0, true);
    });
    row.appendChild(playBtn);
    row.addEventListener('click', () => {
      persistCrateAnchor(item);
      const host2 = $('#libBody');
      host2.style.transition = 'opacity 150ms ease'; host2.style.opacity = '0';
      setTimeout(() => { openCrateAlbum(item); $('#libBody').style.opacity = '1'; }, 150);
    });
    list.appendChild(row);
  });
  host.appendChild(list);
}

// On a short phone the stage is shorter than a full-size record, so the
// record gets smaller instead of losing its bottom half.
let onCardSize = null;   // the drawn crate's own redraw, set by renderCrate()
function fitCrateCard(stageH){
  const root = document.documentElement.style, was = currentCardSize();
  root.removeProperty('--crate-card-size');
  const full = currentCardSize(), size = isDesktopShell() ? full : cardSizeForStage(stageH, full, CRATE_ORIGIN_Y);
  if(size < full) root.setProperty('--crate-card-size', size + 'px');
  if(size !== was && onCardSize) onCardSize();
}

// the stage is a fixed height regardless of viewport, so on a short screen
// it (plus the info panel below it) can run into the (fixed-position) mini
// player — shrink the stage by however much the mini player + tabbar
// actually take up, rather than overlapping them (CRATE spec addendum,
// "Mini player"). Fewer distant neighbours show on a short screen; the
// centre record and info panel are unaffected. Called at mount time and
// again from updateChromeInset() whenever the mini player's own visibility
// changes later, since that happens after the crate has already rendered.
export function applyCrateMiniInset(){
  // The empty crate has no records to fit: its stage keeps the short height
  // from 10-crate.css, so its card isn't pushed under the mini-player.
  if(document.querySelector('.crate-empty')) return;
  const stage = document.querySelector('.crate-stage'), info = document.querySelector('.crate-info');
  const wrap = document.querySelector('.crate-wrap');
  if(!stage || !wrap) return;
  const miniEl = $('#miniPlayer'), tabbarEl = $('#tabbar');
  const miniH = (miniEl && getComputedStyle(miniEl).display !== 'none') ? miniEl.getBoundingClientRect().height : 0;
  // D3 (docs/DESKTOP_LAYOUT.md): same reasoning as updateChromeInset()'s
  // own guard (src/shell/mini-player.js) — on desktop the tab bar is a
  // full-height vertical sidebar, not bottom chrome, so its height has
  // nothing to do with this budget. Full desktop crate sizing is D5's
  // job; this is strictly "don't let the sidebar's own height break the
  // pre-existing phone-layout math" ahead of that.
  const tabbarH = (tabbarEl && !isDesktopShell()) ? tabbarEl.getBoundingClientRect().height : 0;
  // FT4 (docs/41_FIT.md): on phones .crate-info is the record row docked
  // on the mini player (position:fixed, 10-crate.css), not a card in flow.
  // It still takes its own height off the bottom of the screen, so it's
  // reserved the same way; only the 12px margin-top the "28" below counts
  // for it no longer exists, so it comes back off here.
  const infoDocked = !!info && getComputedStyle(info).position === 'fixed';
  const infoReserve = info ? info.getBoundingClientRect().height - (infoDocked ? 12 : 0) : 84;
  // CR1 (docs/13_CRATE.md): the header row occupies its own line above the
  // stage (empty when there's nothing to show it, LB5's A-Z letter/artist
  // line otherwise) — its height has to come out of this same budget every
  // render, not just conditionally.
  const headerEl = document.querySelector('.crate-header');
  const headerReserve = headerEl
    ? headerEl.getBoundingClientRect().height + (parseFloat(getComputedStyle(headerEl).marginBottom) || 0)
    : 0;
  // FT3 (docs/41_FIT.md): the now-playing pill used to take its own row
  // here and reserve its height; it sits in #crateSortRow now, above
  // .crate-wrap, so wrapTop below already accounts for it.
  // CR14 (docs/14_CRATE_SECTIONS.md PR 2): the new section header (prev
  // arrow · name + dots · next arrow) sits above .crate-stage too, same
  // "its height has to come out of this same budget every render" reasoning
  // as .crate-header just above — it renders empty (no arrows/dots at all)
  // for a sort with only one section, so its own real height already
  // collapses to ~0 there with no extra branch needed here.
  const sectionHeaderEl = document.querySelector('.crate-section-header');
  const sectionHeaderReserve = sectionHeaderEl
    ? sectionHeaderEl.getBoundingClientRect().height + (parseFloat(getComputedStyle(sectionHeaderEl).marginBottom) || 0)
    : 0;
  const wrapTop = wrap.getBoundingClientRect().top;
  // .wrap itself already reserves tabbarH + miniH + 16px as its own
  // bottom padding (--chrome-inset, set by updateChromeInset() for every
  // route so a normally-scrolling list's last item doesn't hide under the
  // fixed tabbar/mini player) — that padding lands right after this route's
  // content regardless of what's inside it, stacking on top of whatever
  // margin this function leaves. 28 here, not just the 16 that padding
  // already covers, so after .crate-info's own 12px margin-top cancels
  // part of it, the two reservations land flush with zero net overflow —
  // verified against the actual rendered page height, not just by eye.
  const available = window.innerHeight - wrapTop - miniH - tabbarH - infoReserve - headerReserve - sectionHeaderReserve - 28;
  // the stage always claims all available room instead of capping and
  // banking the rest as dead space below the info panel — the info panel
  // sits flush just above the mini player, and the crate itself (the thing
  // people are actually here to flip through) gets whatever room that frees up.
  // Crucially this must never be pushed ABOVE "available": on a short
  // screen that would make the stage (plus the info panel still sitting
  // right below it) taller than the room between the header and the fixed
  // mini player/tabbar, overflowing the route and forcing the whole PAGE
  // to scroll — the one thing this layout exists to prevent. A previous
  // version enforced a floor here so the focal card wouldn't clip too much
  // against the stage's own overflow:hidden; that floor could exceed
  // "available" and is exactly what caused the page-scroll regression, so
  // on a truly cramped screen the card clips a little more instead.
  const stageHeight = Math.max(0, available);
  stage.style.height = stageHeight + 'px';
  fitCrateCard(stageHeight);
  // the rail is a sibling of the stage, absolutely positioned against
  // .crate-wrap rather than sized to the stage, so it has to be sized and
  // positioned here explicitly to track a dynamic stage height — otherwise
  // it can poke out past the stage's own bottom edge and inflate the
  // page's scrollable height. Keep it inset the same 10px top and bottom
  // as the stage always has.
  const railEl = document.querySelector('.crate-rail');
  if(railEl){
    railEl.style.height = Math.max(0, stageHeight - 20) + 'px';
    // Trap: the rail's CSS top:10px is a fixed offset against .crate-wrap.
    // .crate-header and (CR14) .crate-section-header can both sit above
    // .crate-stage in the wrap (zero, one, or both rows depending on
    // sort), pushing the stage down by a variable amount that a fixed
    // 10px can't account for. Setting the rail's own top to the stage's
    // *actual* offset within the wrap (plus the same 10px inset) makes it
    // track whatever's above it instead of a number authored for one case.
    railEl.style.top = (stage.offsetTop + 10) + 'px';
  }
}

export function renderCrate(host){
  // CL3: a record finished (or aged out) since the model was built
  if(crateLatelyStale(S.crate.model)) invalidateCrateModel();
  const model = ensureCrateModel();
  crateHandle = null; onPlatterChange = null; onCardSize = null;
  // CL6: sample any cover the colour crate hasn't seen yet, in the background
  if(model.group === 'colour') runCrateColourPass([...model.byAlbumId.keys()]);
  onPulledChange(null);
  // CR1 (docs/13_CRATE.md): an empty bin reads as a bin with nothing in it
  // yet, not a bare caption. library/view.js shows its own #empty screen
  // for an empty library, so this is reached when every song has neither
  // an album nor an artist (crate/model.js skips those): they're all in
  // Songs, so the card says so and goes there.
  if(!model.items.length){
    const empty = el('div','crate-wrap crate-empty');
    const stage = el('div','crate-stage');
    empty.appendChild(stage);
    const card = el('div','crate-empty-card');
    card.appendChild(el('p','crate-empty-title', 'No albums yet'));
    card.appendChild(el('p','crate-empty-sub', 'Your songs have no album or artist name, so they’re in Songs.'));
    const songsBtn = el('button','cta', 'Open Songs');
    songsBtn.addEventListener('click', () => $('[data-view="songs"]').click());
    card.appendChild(songsBtn);
    empty.appendChild(card);
    host.appendChild(empty);
    return;
  }
  updateCrateGroupToggleUI();
  if(REDUCED){ renderCrateFlat(host, model); return; }

  let startPos = S.crate.pos;
  // CR10 point 3: the desktop sidebar's BINS list sets pendingJumpKey right
  // before switching to this view, so the jump wins over whatever the
  // cold-start/anchor logic below would otherwise land on — consumed once,
  // same shape as S.crate.coldStartDone just below.
  if(S.crate.pendingJumpKey){
    const jumpTarget = crateRailJumpTarget(model, S.crate.pendingJumpKey);
    S.crate.pendingJumpKey = null;
    if(jumpTarget != null) startPos = jumpTarget;
  }
  // CR11 point 3: the pressing chart's chips set pendingJumpVariant the
  // same one-shot way — "tapping a chip jumps the crate to the first
  // record in that pressing."
  if(S.crate.pendingJumpVariant){
    const variantTarget = crateVariantJumpTarget(model, S.crate.pendingJumpVariant);
    S.crate.pendingJumpVariant = null;
    if(variantTarget != null) startPos = variantTarget;
  }
  // GS8 (docs/30_GROOVES_AND_SHELF.md point 4): the shelves' cube grid
  // sets pendingJumpAlbum the same one-shot way — "tapping a cube opens
  // the library crate at that spot."
  if(S.crate.pendingJumpAlbum){
    const albumTarget = crateAlbumJumpTarget(model, S.crate.pendingJumpAlbum);
    S.crate.pendingJumpAlbum = null;
    if(albumTarget != null) startPos = albumTarget;
  }
  if(startPos == null || isNaN(startPos) || startPos < 0 || startPos >= model.items.length){
    // cold start: the last-played album wins, falling back to the saved
    // anchor, then the first record. After this first resolution, the
    // (continuously updated) anchor takes over on any later rebuild
    // (CRATE spec addendum, "Cold-start anchor")
    const lastPlayedId = !S.crate.coldStartDone ? resolveLastPlayedAlbum() : null;
    if(lastPlayedId && model.byAlbumId.has(lastPlayedId)) startPos = model.byAlbumId.get(lastPlayedId);
    else if(S.crateAnchor && model.byAlbumId.has(S.crateAnchor)) startPos = model.byAlbumId.get(S.crateAnchor);
    else startPos = model.items.findIndex(it => it.type === 'rec');
    if(startPos < 0) startPos = 0;
    S.crate.coldStartDone = true;
  }
  S.crate.pos = startPos;
  // CR14 (docs/14_CRATE_SECTIONS.md PR 2): which side-by-side section
  // startPos actually falls in — a bin/letter jump already lands inside
  // its own section (crateRailJumpTarget()/crateVariantJumpTarget() never
  // cross a section boundary), so resolving this from the final startPos,
  // once, after every jump/cold-start branch above has had its say, is
  // "switch straight to that section" with no special-casing needed.
  let activeSectionIdx = Math.max(0, sectionIndexAt(model.sections, startPos));

  // resolved once per render — the playing album can't change while the
  // user is actively scrubbing the stage, so this doesn't need to be
  // recomputed every frame (CRATE spec §4, "Now playing")
  const nowPlayingIdx = model.items.findIndex(isNowPlayingAlbum);

  // D5 (docs/DESKTOP_LAYOUT.md): read once here and again when fitCrateCard()
  // changes it, not per frame.
  // CR1 (docs/13_CRATE.md): CRATE_DEPTH_SPREAD is crate-only — folded in
  // here, after the D5 desktop-card-size ratio, rather than into
  // flowPose() itself, so the launch intro's own call (which never reads
  // this constant) is untouched. See constants.js's own comment for why
  // this value, combined with CRATE_ORIGIN_Y and the taller --crate-stage-h,
  // is what keeps six receding record tops inside the stage instead of
  // clipped by its overflow:hidden.
  const readSpread = () => (currentCardSize() / BASE_CRATE_CARD_SIZE) * CRATE_DEPTH_SPREAD;
  let cardSpread = readSpread();

  const wrap = el('div','crate-wrap');
  // LB5 (docs/36A_LIBRARY_AND_LAUNCH.md decision 12): this header row no
  // longer carries the now-playing indicator (moved to its own row, see
  // nowPlayingBtn below) — in A-Z it now holds the current letter/artist
  // line instead (updateAzLine()), replacing the artist-divider card that
  // used to poke up out of the stack. Empty (no markup) in genre/decade and
  // on any non-A-Z section, same "costs nothing when empty" shape as
  // .crate-section-header just below.
  // FS6 (docs/25_FROM_SCRATCH.md point 2): "N records" lives in the
  // static sort row above the stage (#crateRecordCount, next to the sort
  // chip), not in this header. CR14 (docs/14_CRATE_SECTIONS.md PR 2): the
  // count is the active section's own record count, not the whole crate's
  // — updateHeaderLeft() recomputes it on every section switch.
  const header = el('div','crate-header');
  function updateHeaderLeft(){
    const section = curSection();
    const count = model.items.slice(section.start, section.end).filter(it => it.type === 'rec').length;
    const countEl = $('#crateRecordCount');
    if(countEl) countEl.textContent = crateCountLabel(count, section);
  }
  // LB5: the current letter · artist line, A-Z only — read straight off
  // model.items at the current position (crateLetterFor() on the nearest
  // record's own artist), not off a divider item, since the artist-kind
  // divider that used to carry this text is gone (crate/model.js).
  let lastAzLineKey = null;
  function updateAzLine(position){
    const section = curSection();
    let artist = null;
    if(model.group === 'az' && section.key === 'az'){
      const idx = clamp(Math.round(position), section.start, section.end - 1);
      // MO1: on a divider the line names the records it heads, not the last ones before it
      if(itemAt(idx).type === 'div' && idx + 1 < section.end && itemAt(idx + 1).type === 'rec') artist = itemAt(idx + 1).artist;
      for(let i = idx; i >= section.start && artist == null; i--){ const it = itemAt(i); if(it.type === 'rec') artist = it.artist; }
      if(artist == null) for(let i = idx + 1; i < section.end && artist == null; i++){ const it = itemAt(i); if(it.type === 'rec') artist = it.artist; }
    }
    const key = artist;
    if(key === lastAzLineKey) return;
    lastAzLineKey = key;
    header.innerHTML = '';
    if(artist == null) return;
    const line = el('div','crate-letter-line');
    line.appendChild(el('span','crate-letter-line-letter', crateLetterFor(artist)));
    line.appendChild(el('span','crate-letter-line-artist', '· ' + artist));
    header.appendChild(line);
  }
  // LB5: a --field pill for when the playing album has been scrolled away
  // from — tapping it jumps back, same as before. The "●" glyph is gone
  // and the text truncates with "…" instead of being left to overflow.
  // Ken (2026-11-10, from a real-device screenshot): LB5's spec called for
  // this to sit "centred under the card, not above the section header",
  // but the markup below instead appended it after .crate-info, which put
  // it below the stage/info panel, just above the mini-player — moved to
  // sit directly under the "{n} records" count line at the top of the
  // screen instead (see wrap.appendChild order below), which is what the
  // spec actually asked for.
  const nowPlayingBtn = el('button','crate-topbar');
  nowPlayingBtn.setAttribute('aria-label','Scroll to the record on the platter');
  const nowPlayingIcon = document.createElementNS(SVGNS, 'svg');
  nowPlayingIcon.setAttribute('class','crate-topbar-icon');
  nowPlayingIcon.setAttribute('viewBox','0 0 16 16');
  nowPlayingIcon.setAttribute('aria-hidden','true');
  [[2,5,3,6],[6.5,1,3,10],[11,6,3,5]].forEach(([x,y,w,h]) => {
    const rect = document.createElementNS(SVGNS, 'rect');
    rect.setAttribute('x', x); rect.setAttribute('y', y);
    rect.setAttribute('width', w); rect.setAttribute('height', h);
    rect.setAttribute('rx', 1);
    nowPlayingIcon.appendChild(rect);
  });
  nowPlayingBtn.appendChild(nowPlayingIcon);
  // FT3 (docs/41_FIT.md): .crate-topbar-text is the clip box and
  // .crate-topbar-run the text that scrolls inside it when it doesn't fit
  // (crate/ticker.js updateTicker()).
  const nowPlayingClip = el('span','crate-topbar-text');
  const nowPlayingText = el('span','crate-topbar-run');
  nowPlayingClip.appendChild(nowPlayingText);
  nowPlayingBtn.appendChild(nowPlayingClip);
  const nowPlayingChevron = document.createElementNS(SVGNS, 'svg');
  nowPlayingChevron.setAttribute('class','crate-topbar-chevron');
  nowPlayingChevron.setAttribute('viewBox','0 0 24 24');
  nowPlayingChevron.setAttribute('aria-hidden','true');
  const chevronPath = document.createElementNS(SVGNS, 'path');
  chevronPath.setAttribute('d','M9 6l6 6-6 6');
  nowPlayingChevron.appendChild(chevronPath);
  nowPlayingBtn.appendChild(nowPlayingChevron);
  // CR14: the playing album may sit in a different section than the one
  // currently centred (another genre/decade, or outside the A–Z section
  // entirely for a bin-only distance) — switch straight to its section
  // first, same as a sidebar BINS jump, then snap within it.
  nowPlayingBtn.addEventListener('click', () => {
    if(nowPlayingIdx < 0) return;
    const targetSectionIdx = sectionIndexAt(model.sections, nowPlayingIdx);
    if(targetSectionIdx >= 0 && targetSectionIdx !== activeSectionIdx) switchToSectionIndex(targetSectionIdx);
    snapTo(nowPlayingIdx);
  });
  // CR14: previous/next section arrows, section name, one dot per section
  // — above the stage, kept in sync (which arrows are enabled, which dot
  // is current) by refreshSectionHeaderUI() on every section switch.
  const sectionHeaderSlot = el('div');
  function refreshSectionHeaderUI(){
    sectionHeaderSlot.innerHTML = '';
    // LB6 (docs/36A_LIBRARY_AND_LAUNCH.md decision 13): genre/decade's chip
    // row replaces the arrows/name/dots header here -- tapping a chip jumps
    // straight to its own section index (switchToSectionIndex() already
    // handles an arbitrary target, not just ±1), and since this function
    // re-runs on every section switch (including one driven by a swipe,
    // via endHorizontalDrag() -> switchToSectionIndex()), the chip marked
    // current always matches activeSectionIdx, whatever moved it there.
    sectionHeaderSlot.appendChild(model.group === 'genre' || model.group === 'decade' || model.group === 'label' || model.group === 'colour'
      ? buildSectionChips(model.sections, activeSectionIdx, idx => switchToSectionIndex(idx, true))
      : buildSectionHeader(model.sections, activeSectionIdx, dir => switchToSection(dir)));
  }
  const stage = el('div','crate-stage');
  stage.tabIndex = 0;
  stage.setAttribute('role','listbox');
  stage.setAttribute('aria-label','Crate');
  const live = el('div','sr-only'); live.id = 'crateLive'; live.setAttribute('aria-live','polite');
  wrap.appendChild(live);   // beside the listbox, which holds only options
  // CR14: the two side-by-side neighbour crates, a clipped sliver at each
  // edge of the stage (the spec's own "accepted" ~30px peek) — static,
  // rebuilt only on a section switch, not animated frame-by-frame during a
  // drag; the sliding stack itself (via hDragX below) is what conveys
  // motion during the gesture.
  const peekPrev = el('div','crate-peek crate-peek-prev');
  const peekNext = el('div','crate-peek crate-peek-next');
  stage.appendChild(peekPrev); stage.appendChild(peekNext);
  // Ken (2026-10-31): the rail is a scroll affordance, not a permanent
  // fixture — hidden until the stack is actually moving, same debounce
  // shape as applyMovingClass below. Starts idle on mount, since nothing
  // has scrolled yet.
  const rail = el('div','crate-rail crate-rail-idle');
  const info = el('div','crate-info');
  // FT3 (docs/41_FIT.md, Ken Dec 15): the now-playing pill sits in the
  // sort row itself, between Sort and the record count, instead of taking
  // its own row above the crate.
  const nowSlot = $('#crateNowSlot');
  if(nowSlot) nowSlot.replaceChildren(nowPlayingBtn);
  wrap.appendChild(header); wrap.appendChild(sectionHeaderSlot); wrap.appendChild(stage); wrap.appendChild(rail); wrap.appendChild(info);

  // GF12 (docs/29_GATEFOLD.md): the desktop crate detail panel (D5) is
  // retired — the gatefold's own wide spread (opened by tapping a record)
  // replaces it, so .crate-wrap is host's own direct child again.
  host.appendChild(wrap);

  applyCrateMiniInset();

  const pool = new Map();      // item index -> element, only the visible window
  let animToken = 0, rafHandle = null;
  const cancelAnim = () => { animToken++; if(rafHandle){ cancelAnimationFrame(rafHandle); rafHandle = null; } };

  function itemAt(i){ return model.items[i]; }

  // CR14 (docs/14_CRATE_SECTIONS.md PR 2): the active side-by-side section
  // — model.items/pos/snapTo/etc. all stay index-based exactly as before
  // this PR, just clamped to curSection()'s own [start, end) span instead
  // of the whole model, via clampToSection() (crate/model.js).
  function curSection(){ return model.sections[activeSectionIdx]; }
  function sectionDefaultPos(section){
    for(let i = section.start; i < section.end; i++) if(model.items[i].type === 'rec') return i;
    return section.start;
  }
  // "first visit: the A–Z section uses today's cold-start/anchor logic;
  // any other section starts on its first record" — the A–Z half of that
  // is already satisfied by the existing cold-start block above (it runs
  // before activeSectionIdx is even resolved); this is the general rule
  // for every later switch, back into a section already visited this
  // session (S.crate.sectionPos) or into one that hasn't been yet.
  function sectionRestorePos(section){
    const saved = S.crate.sectionPos[section.key];
    if(saved != null && saved >= section.start && saved < section.end) return saved;
    return sectionDefaultPos(section);
  }

  function makeCardEl(i){
    const item = itemAt(i);
    const card = document.createElement('div');
    card.className = 'crate-card';
    if(item.type === 'div'){
      // CR2 point 3: a divider's own card is 12% taller than a sleeve, with
      // cream stock everywhere except a genre divider (manila) — see
      // 10-crate.css's own .crate-card-div/.crate-divider-genre comments.
      card.classList.add('crate-card-div');
      const d = document.createElement('div'); d.className = 'crate-divider';
      // CL1: a label's divider is the genre divider's manila stock
      // CL3: Lately has no drawn art, so its divider is manila stock too
      if(item.kind === 'genre' || item.kind === 'label' || item.kind === 'colour' || (item.kind === 'bin' && item.key === 'lately')) d.classList.add('crate-divider-genre');
      // CL6: a colour divider shows its band along the top
      if(item.swatch){ d.classList.add('crate-divider-colour'); d.style.setProperty('--divider-swatch', item.swatch); }
      // CR4 (docs/13_CRATE.md): "tinted by the README's era table (20-25%
      // over divider stock plus a 6px edge stripe)" — undated, and any
      // decade the table has no row for, stay plain cream (no tint class,
      // no custom properties set) rather than reaching for a default.
      if(item.kind === 'decade'){
        const tints = eraTintFor(item.decadeKey);
        if(tints){
          d.classList.add('crate-divider-decade');
          d.style.setProperty('--era-1', tints[0]);
          d.style.setProperty('--era-2', tints[1]);
          d.style.setProperty('--era-3', tints[2]);
        }
      }
      const tab = document.createElement('div'); tab.className = 'crate-divider-tab'; tab.textContent = item.label;
      const label = document.createElement('div'); label.className = 'crate-divider-label';
      // TY6: the four fixed bin words get pre-drawn hand-lettered art
      // instead of live Antonio text; every other divider (letter/genre/
      // decade/artist) is a word the library itself decides, so it stays
      // live text -- there's no art to draw for an artist name.
      const art = item.kind === 'bin' ? dividerArtEl(item.key) : null;
      if(art){ art.setAttribute('aria-label', item.label); label.appendChild(art); label.classList.add('crate-divider-label-art'); }
      else label.textContent = item.label;
      // FS6 (docs/25_FROM_SCRATCH.md point 4): "the current letter's
      // divider is a kraft card with the letter hand-lettered in Caveat
      // 700 (~58px) and its range in Caveat 500, a strip of tape, -1.5deg."
      // Scoped to kind:'letter' only -- genre/decade/bin/artist dividers
      // keep the Antonio/mono treatment the spec doesn't touch. The same
      // tab/label elements double as the neighbouring section's peek (this
      // function is shared, see rebuildPeeks()), so hand-lettering the tab
      // here covers that "peeks in with its name hand-lettered" case too.
      if(item.kind === 'letter'){
        d.classList.add('crate-divider-letter');
        tab.classList.add('crate-divider-tab-hand');
        label.classList.add('crate-divider-label-hand');
        const tape = document.createElement('div'); tape.className = 'crate-divider-tape';
        d.appendChild(tape);
      }
      const meta = document.createElement('div'); meta.className = 'crate-divider-meta';
      if(item.kind === 'letter' && item.range){
        meta.classList.add('crate-divider-meta-hand');
        meta.textContent = item.range;
      } else {
        meta.textContent = item.meta;
      }
      d.appendChild(tab); d.appendChild(label); d.appendChild(meta);
      card.appendChild(d);
    } else {
      const face = document.createElement('div'); face.className = 'crate-card-face';
      face.style.background = CRATE_PALETTE[i % CRATE_PALETTE.length];
      card.appendChild(face);
      addSmallCover(item, face);
      // CL2 (docs/68_CRATE_IDEAS.md): a double (or bigger) LP shows a
      // second sleeve's edge behind its cover, drawn once however many discs
      if(crateLpCountFor(item) >= 2) card.classList.add('crate-card-multi');
      if(isNowPlayingAlbum(item)){
        const dot = document.createElement('div'); dot.className = 'crate-now-dot'; card.appendChild(dot);
      }
      const sealed = isAlbumSealed(item.albumId);
      if(sealed) card.appendChild(buildSealOverlay(currentCardSize(), item.albumId, item.addedAt));
      else {
        // RW7 (docs/23_RHYTHM_AND_WEAR.md): wear sits alongside metals (it
        // doesn't replace them), is never shown on a sealed record (the
        // branch above), and can be switched off entirely without
        // touching the data it's computed from.
        if(S.showWear !== false){
          const stage = wearStage(S.sessionCounts[item.albumId], S.albumFirstPlayed[item.albumId], Date.now());
          if(stage !== 'new') card.classList.add('wear-' + stage);
        }
        // AU10 (docs/16_AUDIO.md §5): "stickers on sleeves in the crate
        // (7″ · 45, 12″ · 45)" — independent of the achievement sticker
        // below, since a record can carry both (a 45 that's also new).
        const fmtChip = crate45ChipFor(item);
        if(fmtChip){
          const chip = document.createElement('div');
          chip.className = 'crate-format-chip';
          chip.textContent = fmtChip;
          card.appendChild(chip);
        }
      }
      // CR3 point 1: "most sleeves are quiet; the few stickers mean
      // something" -- stickerFor() already returns null for most records.
      // PK3: the pulled tag goes through here too, sealed card or not.
      syncCardSticker(card, item);
    }
    return card;
  }
  // S tier for the pool (spec §B2); falls back to the existing album
  // thumbnail, then the first track's own art, while the tier builds
  // BD14b (docs/38_BEFORE_THE_DOMAIN.md): the album's own house sleeve,
  // with its real pressing drawn in for a die-cut -- the same
  // selectVariant(t)/getVariantDef() pair record-art/looks.js uses for the
  // platter itself, read off the album's first track the same way
  // albumPressingTrack() elsewhere resolves "the album's own pressing."
  function buildCardHouseSleeve(item){
    const t = S.tracks[item.idx[0]];
    const pressingDef = t ? getVariantDef(selectVariant(t).variant) : null;
    const kind = houseSleeveKind(item.artist, item.album, pressingDef);
    return buildHouseSleeve(kind, { title: item.album, artist: item.artist, pressingDef });
  }
  // MO1 (docs/85_MOTION.md): what a card wears from the moment it exists --
  // its 200px cover, or its house sleeve when it has no art. The sharper
  // tiers below go over it once the card is near the front and slow.
  const FULL_COVER = 'img:not(.crate-small)';
  function addSmallCover(item, face){
    const url = smallCover(item.albumId);
    if(url){
      const img = document.createElement('img');
      img.alt = ''; img.className = 'crate-small'; img.decoding = 'sync'; img.src = url;
      face.insertBefore(img, face.firstChild);
    } else if(!thumbURL['album:' + item.albumId] && !item.idx.some(i => S.tracks[i] && S.tracks[i].art)) face.appendChild(buildCardHouseSleeve(item));
  }
  // the covers this section needs next, nearest the front first
  function warmCovers(){
    const at = Math.round(S.crate.pos), section = curSection(), ids = new Set();
    for(let d = 0; d < section.end - section.start && ids.size < WARM_RECORDS; d++){
      for(const i of d ? [at + d, at - d] : [at]){
        if(i >= section.start && i < section.end && itemAt(i).type === 'rec') ids.add(itemAt(i).albumId);
      }
    }
    [activeSectionIdx + 1, activeSectionIdx - 1].forEach(s => {
      const near = model.sections[s];
      if(!near) return;
      const pos = Math.round(sectionRestorePos(near));
      for(let i = pos; i < Math.min(near.end, pos + CRATE_VISIBLE_A); i++) if(itemAt(i).type === 'rec') ids.add(itemAt(i).albumId);
    });
    warmSmallCovers([...ids], dressCards).catch(() => {});
  }
  // a small cover that arrives after its cards were made goes on them in place
  function dressCards(albumId){
    const dress = (item, card) => {
      const face = card && item && item.type === 'rec' && item.albumId === albumId && card.querySelector('.crate-card-face');
      if(face && !face.querySelector('.crate-small')) addSmallCover(item, face);
    };
    pool.forEach((card, i) => dress(itemAt(i), card));
    [peekPrev, peekNext].forEach(peek => dress(itemAt(+peek.dataset.pos), peek.querySelector('.crate-card')));
  }
  function setCardImage(i, card){
    const item = itemAt(i);
    if(item.type !== 'rec') return;
    const face = card.querySelector('.crate-card-face');
    if(!face || face.querySelector(FULL_COVER) || face.querySelector('.house-sleeve') || card.dataset.artPending) return;
    card.dataset.artPending = '1';
    getCrateArtURL(item.albumId, 'S').then(tierUrl => {
      delete card.dataset.artPending;
      if(pool.get(i) !== card) return;        // recycled while the lookup was in flight
      if(face.querySelector(FULL_COVER) || face.querySelector('.house-sleeve')) return;
      const art = tierUrl || thumbURL['album:' + item.albumId] || (S.tracks[item.idx[0]] && S.tracks[item.idx[0]].art);
      if(!art){ face.appendChild(buildCardHouseSleeve(item)); return; }
      const img = document.createElement('img');
      img.decoding = 'async'; img.alt = '';
      face.appendChild(img);
      img.src = art;
    });
  }
  function clearCardImage(card){
    const img = card.querySelector('.crate-card-face > ' + FULL_COVER); if(img) img.remove();
    delete card.dataset.artPending;
  }

  // 200ms after the stack settles, quietly decode and swap the centre
  // record's S image for the L tier — sharper at rest, nothing visibly
  // changes but the crispness (spec §B4, "swap S to L at rest")
  let largeSwapTimer = null;
  function scheduleLargeSwap(){
    clearTimeout(largeSwapTimer);
    largeSwapTimer = setTimeout(async () => {
      const idx = Math.round(S.crate.pos);
      const item = itemAt(idx);
      const card = pool.get(idx);
      if(!item || item.type !== 'rec' || !card) return;
      const url = await getCrateArtURL(item.albumId, 'L');
      if(!url || Math.round(S.crate.pos) !== idx || pool.get(idx) !== card) return;
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      try{ await img.decode(); }catch(_e){ return; }
      if(Math.round(S.crate.pos) !== idx || pool.get(idx) !== card) return;
      const face = card.querySelector('.crate-card-face');
      const liveImg = face && face.querySelector(FULL_COVER);
      if(liveImg) liveImg.src = url; else if(face){ img.alt = ''; face.appendChild(img); }
    }, 200);
  }

  // the info panel's rendered height isn't constant while scrolling: a
  // divider item renders shorter (no play-button row) than a record, and a
  // long album/artist name can wrap to an extra line. applyCrateMiniInset
  // sized the stage against whatever the info panel measured at mount (or
  // the last topbar toggle) — if the real height grows past that while
  // scrolling, the stage doesn't shrink to compensate, and the taller info
  // panel gets pushed down behind the (fixed-position) mini player.
  // Re-measured after every updateInfoPanel call below, and only when it
  // actually changed, so this doesn't force a layout pass every frame.
  let lastInfoH = null;
  function syncInfoReserve(){
    const h = info.getBoundingClientRect().height;
    if(h !== lastInfoH){ lastInfoH = h; applyCrateMiniInset(); }
  }

  // LB5 (docs/36A_LIBRARY_AND_LAUNCH.md decision 12): a pill for when the
  // playing album has been scrolled away from — tapping it scrolls back
  // (CRATE spec §4, "Now playing"). FT3 (docs/41_FIT.md): it sits in the
  // sort row, between Sort and the count, and its text scrolls as a ticker
  // only when it doesn't fit there (crate/ticker.js updateTicker()). The
  // row is the same height with or without it, so showing it no longer
  // changes the crate's height budget (applyCrateMiniInset()).
  let topbarShown = false, topbarText = '';
  function updateNowPlayingTopBar(position){
    const shouldShow = nowPlayingIdx >= 0 && Math.round(position) !== nowPlayingIdx;
    const changed = shouldShow !== topbarShown;
    topbarShown = shouldShow;
    if(shouldShow){
      const item = itemAt(nowPlayingIdx);
      const text = onPlatterLabel() + ': ' + item.album;
      nowPlayingBtn.classList.add('show');
      // called on every scroll frame, so only re-measure the ticker when
      // the pill appears or its text changes
      if(changed || text !== topbarText){
        topbarText = text;
        nowPlayingText.textContent = text;
        updateTicker(nowPlayingBtn);
      }
    } else {
      nowPlayingBtn.classList.remove('show');
    }
  }

  function updateInfoPanel(idx){
    const item = itemAt(idx);
    info.innerHTML = '';
    if(!item) return;
    if(item.type === 'div'){
      // CR2 point 4: the divider catalog card below the stage — title, a
      // one-line description, the count/year-span line, and PLAY ALL
      // (bin/artist/letter/genre — plays the whole group in order).
      info.appendChild(el('h3', null, item.label));
      info.appendChild(el('p','crate-info-sub', dividerDescFor(item)));
      info.appendChild(el('p','crate-info-meta', item.meta));
      if(item.idx && item.idx.length){
        const actions = el('div','crate-divider-actions');
        const playAllBtn = el('button','crate-divider-playall','Play all');
        playAllBtn.setAttribute('aria-label','Play all in ' + item.label);
        playAllBtn.addEventListener('click', e => { e.stopPropagation(); setQueue(item.idx, 0, true); });
        actions.appendChild(playAllBtn);
        // CL5 (docs/68_CRATE_IDEAS.md): beside Play all, the same records
        // in a random order, each one's tracks still in order
        const records = crateDividerRecords(model, idx);
        if(records.length >= 2){
          const shuffleBtn = el('button','crate-divider-playall crate-divider-shuffle','Shuffle');
          shuffleBtn.setAttribute('aria-label','Shuffle the records in ' + item.label);
          shuffleBtn.addEventListener('click', e => { e.stopPropagation(); setQueue(shuffledRecordsIdx(records), 0, true); });
          actions.appendChild(shuffleBtn);
        }
        info.appendChild(actions);
      }
      return;
    }
    const sealed = isAlbumSealed(item.albumId);
    info.appendChild(buildCrateCatalogCard(item, sealed));
  }

  // CR9 (docs/13_CRATE.md): the tick-building loop itself — spread entries
  // across the rail's own current measured height, one button per letter
  // — is now src/ui/letter-rail.js's buildRailTicks(), shared with the
  // library's own Artists/Songs rail (src/library/view.js). The crate's
  // own drag-to-scrub pointer handling on `rail` (below, pointerdown/
  // pointermove/the amber bubble) stays here untouched — it's the crate's
  // 3D flow-stage scrubbing, not tick building, and CLAUDE.md's refactor
  // rules (no behavior change) argue against moving it just to make this
  // extraction look more complete than the spec actually asked for.
  // CR14: the rail only exists in the A–Z section (docs/14_CRATE_SECTIONS.md
  // PR 2, "The letter rail moves to the left edge") — genre/decade sections,
  // and any A–Z-only bin, have no rail at all. CSS (.crate-rail-hidden)
  // fades it out and drops pointer-events, rather than removing/rebuilding
  // the element on every section switch.
  function updateRailUI(position){
    if(curSection().key !== 'az'){ rail.classList.add('crate-rail-hidden'); rail.innerHTML = ''; return; }
    rail.classList.remove('crate-rail-hidden');
    buildRailTicks(rail, model.railEntries, {
      itemClass: 'crate-rail-item', dimClass: 'crate-rail-dim', currentClass: 'crate-rail-current',
      isCurrent: e_ => {
        const target = crateRailJumpTarget(model, e_.key);
        return target != null && Math.abs(position - target) < 2;
      },
      onTap: e_ => {
        const target = crateRailJumpTarget(model, e_.key);
        if(target != null) snapTo(target);
      },
    });
  }

  // the crate is a listbox: its cards are the options in it
  function labelCard(card, i){
    card.id = 'crateCard' + i;
    card.setAttribute('role', 'option');
    card.setAttribute('aria-label', cardLabel(itemAt(i)));
  }
  function announceCurrent(){
    const item = itemAt(Math.round(S.crate.pos));
    if(!item) return;
    stage.setAttribute('aria-activedescendant', 'crateCard' + Math.round(S.crate.pos));
    // with the crate focused, the line above already reads the record out
    if(document.activeElement !== stage) live.textContent = cardLabel(item);
  }

  // will-change only while the stack is actually moving, dropped 150ms
  // after the last moving frame (spec §B4, "promote only while moving")
  let moveClassTimer = null;
  function applyMovingClass(speed){
    if(speed > 0.02){
      clearTimeout(moveClassTimer); moveClassTimer = null;
      pool.forEach(card => card.classList.add('crate-moving'));
    } else if(moveClassTimer == null){
      moveClassTimer = setTimeout(() => { pool.forEach(card => card.classList.remove('crate-moving')); moveClassTimer = null; }, 150);
    }
  }

  // Ken (2026-10-31): fades the rail back out ~150ms after the stack stops
  // moving, same threshold/debounce as applyMovingClass above — independent
  // of crate-rail-hidden (which stays the non-A-Z-section override and
  // wins regardless of this class, since there's no rail content there).
  let railIdleTimer = null;
  function applyRailIdleClass(speed){
    if(speed > 0.02){
      clearTimeout(railIdleTimer); railIdleTimer = null;
      rail.classList.remove('crate-rail-idle');
    } else if(railIdleTimer == null){
      railIdleTimer = setTimeout(() => { rail.classList.add('crate-rail-idle'); railIdleTimer = null; }, 150);
    }
  }

  function syncCards(position, speed){
    // CR14: the visible pool window never crosses into a neighbouring
    // section — cards from the next/prev crate must never show in this
    // one's own stack.
    const section = curSection();
    const lo = Math.max(section.start, Math.floor(position) - CRATE_VISIBLE_A), hi = Math.min(section.end - 1, Math.ceil(position) + CRATE_VISIBLE_A);
    for(const i of Array.from(pool.keys())) if(i < lo || i > hi){ pool.get(i).remove(); pool.delete(i); }
    for(let i = lo; i <= hi; i++) if(!pool.has(i)){ const c = makeCardEl(i); labelCard(c, i); stage.appendChild(c); pool.set(i, c); }
    pool.forEach((card, i) => {
      const d = i - position, a = Math.abs(d);
      const pose = flowPose(a, d, speed, {originY: CRATE_ORIGIN_Y, spread: cardSpread});
      // integer device pixels so edges don't smear at rest (spec §B4)
      const y = Math.round(pose.y * CRATE_DPR) / CRATE_DPR;
      // CR14: hDragX is the in-progress horizontal section-swipe offset
      // (0 outside a horizontal drag/slide) — folded into the same
      // transform string so the whole stack slides as one rigid body.
      card.style.transform = 'translateX(' + hDragX.toFixed(1) + 'px) translateY(' + y.toFixed(2) + 'px) translateZ(' + pose.z.toFixed(1) + 'px) '
        + 'rotateX(' + pose.rotX.toFixed(2) + 'deg) scale(' + pose.scale.toFixed(3) + ')';
      card.style.opacity = pose.opacity;
      card.style.zIndex = flowZIndex(a);
      card.classList.toggle('crate-current', a < 0.02);
      const selected = String(i === Math.round(position));
      if(card.getAttribute('aria-selected') !== selected) card.setAttribute('aria-selected', selected);
      if(a <= 2 && speed < 0.5) setCardImage(i, card);
      else if(a > 2) clearCardImage(card);
    });
    applyMovingClass(speed);
    applyRailIdleClass(speed);
    updateInfoPanel(Math.round(position));
    syncInfoReserve();
    updateRailUI(position);
    updateNowPlayingTopBar(position);
    updateAzLine(position);
  }
  function draw(speed){ syncCards(S.crate.pos, speed); }

  function onSettled(){
    const item = itemAt(Math.round(S.crate.pos));
    // PK3 decision 3: flipping away from the pulled record takes its tag off.
    if(!item || !isPulledAlbum(item.albumId)) clearPulledAlbum();
    if(item && item.type === 'rec') persistCrateAnchor(item);
    announceCurrent();
    scheduleLargeSwap();
    warmCovers();
  }

  // the animation loop is draw-on-demand: paused outright (not just slowed)
  // whenever the library route isn't visible or the page is hidden — the
  // next interaction (or a resize/visibility change) picks up normally,
  // so a stalled frame never leaves the pose stuck mid-animation
  function pausedNow(){ return document.hidden || !isLibraryRouteVisible(); }

  function snapTo(target, ms){
    cancelAnim();
    const token = ++animToken;
    target = clampToSection(curSection(), Math.round(target));
    const start = S.crate.pos, startTime = performance.now(), dur = ms || 250;
    function step(now){
      if(token !== animToken) return;
      if(pausedNow()){ S.crate.pos = target; draw(0); onSettled(); return; }
      const p = clamp((now - startTime) / dur, 0, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      S.crate.pos = start + (target - start) * eased;
      draw((1 - p) * 0.35);
      if(p < 1){ rafHandle = requestAnimationFrame(step); }
      else { S.crate.pos = target; draw(0); onSettled(); }
    }
    rafHandle = requestAnimationFrame(step);
  }

  // MO1: one move from the finger's speed into the record it rests on
  // (crate/settle.js), in place of a coast, a stop and a slide back
  function settleFlick(velocity){
    cancelAnim();
    const token = ++animToken, from = S.crate.pos;
    const target = flickTarget(from, velocity, curSection(), i => itemAt(i).type === 'div');
    const at = settleMove(from, target, velocity), t0 = performance.now();
    function step(now){
      if(token !== animToken) return;
      const { pos, speed, done } = pausedNow() ? { pos: target, speed: 0, done: true } : at(Math.max(0, now - t0));
      S.crate.pos = pos;
      draw(clamp(speed * 40, 0, 1));
      if(done) onSettled(); else rafHandle = requestAnimationFrame(step);
    }
    rafHandle = requestAnimationFrame(step);
  }

  // PK2 (docs/45_PICK_A_RECORD.md decisions 2, 13, 14): "Pull one for me"
  // -- move to the record's section first if it isn't this one (the same
  // sideways move a swipe makes), then flip through to it with
  // riffleDurationMs()/rifflePosAt() (crate/pick.js). A touch cancels it
  // where it is, as it cancels a flick (the pointerdown's cancelAnim()).
  function riffleTo(target){
    cancelAnim();
    if(target.sectionIdx !== activeSectionIdx){
      switchToSectionIndex(target.sectionIdx, !REDUCED, () => riffleWithin(target.idx, target.albumId));
      return;
    }
    riffleWithin(target.idx, target.albumId);
  }
  function riffleWithin(idx, albumId){
    cancelAnim();
    const token = ++animToken;
    const start = S.crate.pos, dur = riffleDurationMs(idx - start), t0 = performance.now();
    // PK3: the tag goes on as the flip lands, before onSettled() looks.
    const land = () => { S.crate.pos = idx; setPulledAlbum(albumId); draw(0); onSettled(); };
    if(REDUCED || start === idx){ land(); return; }
    function step(now){
      if(token !== animToken) return;
      if(pausedNow()){ land(); return; }
      const p = clamp((now - t0) / dur, 0, 1);
      S.crate.pos = rifflePosAt(start, idx, p);
      draw(clamp(riffleSpeed(start, idx, p, dur) * 40, 0, 1));
      if(p < 1) rafHandle = requestAnimationFrame(step);
      else land();
    }
    rafHandle = requestAnimationFrame(step);
  }
  crateHandle = {model, sectionIdx: () => activeSectionIdx, moveTo: riffleTo};
  onPlatterChange = () => { relabelPlatterCard(info); updateNowPlayingTopBar(S.crate.pos); };
  onPulledChange(() => pool.forEach((card, i) => syncCardSticker(card, itemAt(i))));

  // ---- CR14 (docs/14_CRATE_SECTIONS.md PR 2): horizontal section swipe ----
  // A pointerdown's axis isn't known until the first few pixels of
  // movement — hStartX/hStartY/hGestureT0 are stashed at every pointerdown
  // below (front-record or not), and the first pointermove on either the
  // flip-drag or the pull/hold path (whichever one this pointerdown landed
  // on) checks isHorizontalCrateDrag() before doing anything of its own;
  // once hActive flips true, that path's own vertical/pull state is torn
  // down and every further move/up on this pointer is routed here instead.
  let hStartX = null, hStartY = null, hGestureT0 = 0, hActive = false, hDragX = 0;
  const sides = createSideStacks({stage, sections: model.sections, restingPos: sectionRestorePos, makeCard: makeCardEl, spread: () => cardSpread});
  function slideTo(dx){ hDragX = dx; draw(0); sides.place(dx); }
  function rubberBandX(dx){
    if(dx > 0 && activeSectionIdx === 0) return dx * 0.35;
    if(dx < 0 && activeSectionIdx === model.sections.length - 1) return dx * 0.35;
    return dx;
  }
  // Takes over for *either* gesture path the instant a move is classified
  // horizontal — returns true once it has (so the caller can bail out of
  // its own vertical logic for this and every later move on this pointer).
  function maybeTakeOverHorizontal(e){
    if(hActive || model.sections.length <= 1) return hActive;
    const dx = e.clientX - hStartX, dy = e.clientY - hStartY;
    if(!isHorizontalCrateDrag(dx, dy)) return false;
    hActive = true; gestureConsumed = true;
    if(pullState){ clearHoldTimer(); pullState.cardEl.style.transform = pullState.baseTransform; dropPullPeek(pullState); pullState = null; }
    dragState = null;
    sides.show(activeSectionIdx, hDragX);
    return true;
  }
  function handleHorizontalMove(e){ slideTo(rubberBandX(e.clientX - hStartX)); }
  function rebuildPeeks(){
    [[peekPrev, -1], [peekNext, 1]].forEach(([container, dir]) => {
      container.innerHTML = '';
      const targetIdx = activeSectionIdx + dir;
      if(targetIdx < 0 || targetIdx >= model.sections.length) return;
      const pos = Math.round(sectionRestorePos(model.sections[targetIdx]));
      const card = makeCardEl(pos);
      card.classList.remove('crate-moving');
      container.appendChild(card);
      container.dataset.pos = pos;
    });
  }
  // The actual section switch, once a horizontal gesture (or an arrow/dot
  // tap, or the now-playing/sidebar-jump shortcuts below) commits:
  // snapshot this section's own position, slide the whole stack off one edge
  // with the next section's stack beside it (MO1), then swap the active
  // section's bounds and draw it for real at its own remembered (or default)
  // position, which is where the sliding stack showed it.
  function switchToSectionIndex(toIdx, animate, then){
    const fromSection = curSection();
    toIdx = clamp(toIdx, 0, model.sections.length - 1);
    if(toIdx === activeSectionIdx){ springBackHorizontal(); if(then) then(); return; }
    S.crate.sectionPos[fromSection.key] = S.crate.pos;
    const settle = () => {
      activeSectionIdx = toIdx;
      const section = curSection();
      pool.forEach(c => c.remove()); pool.clear();
      S.crate.pos = sectionRestorePos(section);
      hDragX = 0;
      sides.drop();
      refreshSectionHeaderUI();
      rebuildPeeks();
      updateHeaderLeft();
      draw(0);
      onSettled();
      if(then) then();
    };
    if(!animate){ settle(); return; }
    const dir = toIdx > activeSectionIdx ? -1 : 1;
    sides.show(activeSectionIdx, hDragX, toIdx);
    animateHDrag(hDragX, dir * (stage.clientWidth || 300), SECTION_SLIDE_MS, settle);
  }
  function switchToSection(delta){ switchToSectionIndex(activeSectionIdx + delta, true); }
  function springBackHorizontal(){ animateHDrag(hDragX, 0, 200, () => { hDragX = 0; draw(0); sides.drop(); }); }
  function animateHDrag(from, to, ms, cb){
    const start = performance.now();
    function step(now){
      const p = clamp((now - start) / ms, 0, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      slideTo(from + (to - from) * eased);
      if(p < 1) requestAnimationFrame(step);
      else { hDragX = to; cb && cb(); }
    }
    requestAnimationFrame(step);
  }
  function endHorizontalDrag(){
    const dx = hDragX, elapsedMs = performance.now() - hGestureT0;
    hActive = false;
    if(!crateSectionDragCommits(dx, elapsedMs)){ springBackHorizontal(); return; }
    switchToSectionIndex(activeSectionIdx + (dx < 0 ? 1 : -1), true);
  }

  // ---- pointer / touch drag ----
  let dragState = null;
  // Set true the moment any gesture on this pointerdown actually becomes
  // something other than a plain tap (a flip drag, a pull, or a long
  // hold) -- read at pointerup instead of dragState.moved/pullState.phase,
  // since stage has two separate pointerup listeners (this one and the
  // older endDrag registration just below) and the first one to run
  // already nulls dragState/pullState before the second ever sees them;
  // a flag set live, during the gesture, has no such ordering race.
  let gestureConsumed = false;
  function beginFlipDrag(e, moved){
    // raw: where the finger has asked for, past the ends included
    dragState = {startY:e.clientY, lastY:e.clientY, lastT:performance.now(), v:0, moved:!!moved, raw:S.crate.pos};
    if(moved) gestureConsumed = true;
  }
  stage.addEventListener('pointermove', e => {
    if(hActive){ handleHorizontalMove(e); e.preventDefault(); return; }
    if(!dragState) return;
    if(maybeTakeOverHorizontal(e)){ handleHorizontalMove(e); e.preventDefault(); return; }
    const now = performance.now();
    const dy = e.clientY - dragState.lastY;
    if(Math.abs(e.clientY - dragState.startY) > 3){ dragState.moved = true; gestureConsumed = true; }
    const dt = Math.max(1, now - dragState.lastT);
    const deltaPos = -dy / 70;
    dragState.raw += deltaPos;
    S.crate.pos = withEndGive(dragState.raw, curSection());
    const instV = deltaPos / dt;
    dragState.v = dragState.v * 0.7 + instV * 0.3;
    dragState.lastY = e.clientY; dragState.lastT = now;
    draw(clamp(Math.abs(dragState.v) * 60, 0, 1));
    e.preventDefault();
  });
  function endDrag(){
    // CR14: the horizontal gesture's own pointerup/pointercancel listeners
    // (further down) decide commit vs. spring-back directly — this older,
    // separately-registered listener (stage.addEventListener('pointerup',
    // endDrag) just below) must stay a no-op while hActive, not make its
    // own second commit decision.
    if(hActive) return;
    if(!dragState) return;
    const v = dragState.v, moved = dragState.moved;
    dragState = null;
    if(!moved) return;   // a plain tap — the click handler below deals with it
    if(S.crate.pos !== clampToSection(curSection(), S.crate.pos)) snapTo(Math.round(S.crate.pos), 320);
    else if(Math.abs(v) > 0.00035) settleFlick(v);
    else snapTo(Math.round(S.crate.pos));
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  // ---- pull-to-remove and hold-for-actions on the front record (CR5) ----
  // A small state machine layered in front of the flip drag above: a
  // pointerdown that lands on the currently-centred record is held as a
  // "pull candidate" (not yet a flip drag at all) until classifyCratePointer
  // Trace() (crate/model.js, the pure, unit-tested half of this gesture)
  // says which of pull/flip/hold it has become. Until then S.crate.pos is
  // left untouched — flip and pull would otherwise fight over the same
  // vertical drag for their first ~24px, per the README's own "the pull
  // never fights the vertical flip" rule.
  //
  // No REDUCED-motion branch is needed here at all: renderCrate() (above)
  // already bails into renderCrateFlat() — a plain scrollable list whose
  // own row click handlers open the gatefold directly, no gesture of any
  // kind — whenever REDUCED is true, so none of this pointer-handling code
  // (this whole block included) is ever attached in the first place. That
  // pre-existing fallback is what satisfies the spec's own "Reduced motion:
  // a pull is a tap" on its own, structurally, with nothing added here.
  let pullState = null;
  let holdTimer = null;
  // See the pointerdown handler's own comment -- the card index a tap
  // would open or snap to, resolved before pointer capture can retarget
  // anything.
  let tapCandidateIdx = null;
  function clearHoldTimer(){ if(holdTimer != null){ clearTimeout(holdTimer); holdTimer = null; } }

  // Shared by frontRecordAt() below and by the tap-candidate lookup at
  // pointerdown -- both need "which pooled card, if any, is e.target
  // inside" and nothing more.
  function cardIdxAt(e){
    const cardEl = e.target.closest('.crate-card');
    if(!cardEl) return null;
    let idx = null;
    pool.forEach((elC, i) => { if(elC === cardEl) idx = i; });
    return idx;
  }

  function frontRecordAt(e){
    const idx = cardIdxAt(e);
    if(idx == null || idx !== Math.round(S.crate.pos)) return null;
    const item = itemAt(idx);
    // a "loose tracks" pseudo-record (no real sleeve/gatefold to pull
    // open) and a sealed record (SEALED spec §1 — no "inside" to reveal
    // until the first play) are both pull/hold candidates in name only;
    // the pointerdown handler below falls back to the ordinary flip drag
    // for either, same as for any other non-centred card.
    if(!item || item.type !== 'rec' || item.kind === 'loose' || isAlbumSealed(item.albumId)) return null;
    return {item, cardEl: pool.get(idx)};
  }

  // Ken (2026-10-31): with the stack's own anchor raised (#306), the sleeve
  // rising in lockstep with its record left the two nearly overlapping —
  // the "slides out" effect barely read. The sleeve now moves opposite the
  // record (cover down, record up) so the two halves visibly separate
  // instead of travelling together.
  function setPullLift(ps, upPx){
    ps.lastUpPx = upPx;
    ps.cardEl.style.transform = ps.baseTransform + ' translateY(' + upPx.toFixed(1) + 'px)';
    setPullPeek(ps, upPx);
  }

  // The pressing peek (record-art/peek.js): as the front sleeve lowers, its
  // record rises out of the top in the album's own pressing — the "record
  // slides out of the sleeve as it rises" half of CR5's pull that the lift
  // alone never drew. Built lazily on the first real pull frame, a sibling
  // just behind the card (never a child: the card clips its own overflow),
  // and dropped on every way a pull ends.
  function setPullPeek(ps, upPx){
    const size = currentCardSize();
    if(!ps.peekEl){
      const t = S.tracks[ps.item.idx && ps.item.idx[0]] || null;
      const discSize = Math.round(size * 0.92);
      const disc = buildPeekDisc(t);
      disc.style.width = disc.style.height = discSize + 'px';
      disc.style.left = '50%';
      disc.style.marginLeft = (-discSize / 2) + 'px';
      disc.style.top = ((size - discSize) / 2) + 'px';
      disc.style.zIndex = String((parseInt(ps.cardEl.style.zIndex, 10) || 90) - 1);
      ps.cardEl.parentNode.insertBefore(disc, ps.cardEl);
      ps.peekEl = disc;
    }
    const extra = cratePeekRise(upPx, size);
    ps.peekEl.style.transform = ps.baseTransform + ' translateY(' + (-(upPx + extra)).toFixed(1) + 'px)';
  }
  function dropPullPeek(ps){
    if(ps && ps.peekEl){ ps.peekEl.remove(); ps.peekEl = null; }
  }

  function commitPull(ps){
    // MO1: the record stays where the finger left it until the gatefold has
    // covered it, in place of dropping back into the crate first
    setTimeout(() => { ps.cardEl.style.transform = ps.baseTransform; dropPullPeek(ps); }, GATEFOLD_COVERS_MS);
    // The README's "the gatefold opens with the disc already out" entrance
    // choreography: the gatefold's own sleeve-disc icon starts in its
    // pulled-out position (gatefoldSleeveFlourish's shape, reused via the
    // discAlreadyOut hook) so the hand-off continues straight from this
    // gesture's own peek-disc reveal rather than resetting to rest first.
    openCrateAlbum(ps.item, {discAlreadyOut: true});
  }

  function springBackPull(ps){
    const el = ps.cardEl, base = ps.baseTransform, from = ps.lastUpPx || 0;
    const start = performance.now(), dur = 220;
    function step(now){
      const p = clamp((now - start) / dur, 0, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      const up = from * (1 - eased);
      el.style.transform = base + ' translateY(' + up.toFixed(1) + 'px)';
      if(ps.peekEl) ps.peekEl.style.transform = base + ' translateY(' + (-(up + cratePeekRise(up, currentCardSize()))).toFixed(1) + 'px)';
      if(p < 1) requestAnimationFrame(step);
      else { el.style.transform = base; dropPullPeek(ps); }
    }
    requestAnimationFrame(step);
  }

  function endPullGesture(){
    if(!pullState) return;
    clearHoldTimer();
    const ps = pullState;
    pullState = null;
    if(ps.phase === 'pull'){
      const progress = cratePullProgress(ps.lastUpPx || 0, currentCardSize());
      if(progress >= CRATE_PULL_COMMIT_FRACTION) commitPull(ps);
      else springBackPull(ps);
      return;
    }
    if(ps.phase === 'hold') return;   // already handled by the hold timer
    // phase === 'pending': the gesture never crossed the pull or flip
    // threshold, and never held long enough either -- classifyCratePointer
    // Trace() (model.js) correctly keeps a steadily-rising sub-threshold
    // drag 'pending' right up to release, so it can't resolve this itself.
    // A trace with real movement here is an aborted drag, not a tap -- mark
    // it consumed and resolve the net displacement the same way the
    // ordinary flip drag would, rather than letting the stage's pointerup
    // handler fall through to opening the record.
    if(cratePendingTraceMoved(ps.trace)){
      gestureConsumed = true;
      const netDy = ps.trace[ps.trace.length - 1].dy;
      S.crate.pos = clampToSection(curSection(), S.crate.pos - netDy / 70);
      snapTo(Math.round(S.crate.pos));
    }
  }

  // AU12 (docs/16_AUDIO.md §7): "from its most-played track or track 1
  // if none has been played" — the same S.trackPlayCounts[trackIdentityKey
  // (t)] lookup history/achievements.js/library/search.js's own
  // played/unplayed checks already use, just picking a max instead of a
  // boolean.
  function hookPreviewTrackIdx(item){
    let best = item.idx[0], bestCount = -1;
    for(const i of item.idx){
      const t = S.tracks[i];
      if(!t) continue;
      const c = S.trackPlayCounts[trackIdentityKey(t)] || 0;
      if(c > bestCount){ bestCount = c; best = i; }
    }
    return best;
  }

  function openCrateHoldCard(item){
    // one hold can arrive twice, from the timer and from the browser's own
    // long-press contextmenu
    if(document.querySelector('.crate-hold-card[data-hold]')) return;
    const scrim = el('div', 'crate-hold-scrim');
    const card = el('div', 'crate-hold-card');
    card.setAttribute('role', 'menu');
    card.dataset.hold = '';   // sticker.js's sheet borrows these classes

    // The finger that opened this is still down, and lifting it sends a click
    // to whatever is under it now: the scrim, which closed the card again, or
    // one of the card's own buttons. Clicks count once that finger is up, or
    // from the next press. (A keyboard's click has detail 0.)
    let lifting = true;
    const lifted = () => setTimeout(() => { lifting = false; }, 400);
    ['pointerup', 'pointercancel'].forEach(t => window.addEventListener(t, lifted, {capture:true, once:true}));
    [scrim, card].forEach(part => {
      part.addEventListener('pointerdown', () => { lifting = false; }, true);
      part.addEventListener('click', e => {
        if(lifting && e.detail){ e.stopImmediatePropagation(); e.preventDefault(); }
      }, true);
    });

    // AU12 (docs/16_AUDIO.md §7): "a Preview button at the top of the
    // crate's hold card plays the album's hook... It fades in and out,
    // goes through the output stage, and stops when the card closes. It
    // never counts as a play or a session." playHookPreview()/
    // stopHookPreview() (audio/hook-preview.js) are a parallel, isolated
    // playback path; all they ask of the real transport is to pause a
    // playing song until the preview is over.
    const previewRow = el('div', 'crate-hold-preview');
    const previewBtn = document.createElement('button');
    previewBtn.type = 'button'; previewBtn.className = 'crate-hold-preview-btn';
    previewBtn.textContent = 'Preview';
    const previewStatus = el('div', 'crate-hold-preview-status');
    previewStatus.hidden = true;
    const previewLabel = el('p', 'crate-hold-preview-label');
    const previewBar = el('div', 'crate-hold-preview-bar');
    const previewBarFill = el('div', 'crate-hold-preview-bar-fill');
    previewBar.appendChild(previewBarFill);
    const previewMeter = el('div', 'crate-hold-preview-meter');
    const previewMeterFill = el('div', 'crate-hold-preview-meter-fill');
    previewMeter.appendChild(previewMeterFill);
    const previewStopBtn = document.createElement('button');
    previewStopBtn.type = 'button'; previewStopBtn.className = 'crate-hold-preview-stop';
    previewStopBtn.setAttribute('aria-label', 'Stop preview'); previewStopBtn.textContent = '■';
    previewStatus.appendChild(previewLabel);
    previewStatus.appendChild(previewBar);
    previewStatus.appendChild(previewMeter);
    previewStatus.appendChild(previewStopBtn);
    previewRow.appendChild(previewBtn);
    previewRow.appendChild(previewStatus);
    card.appendChild(previewRow);

    let previewRAF = null;
    function stopPreviewUI(){
      if(previewRAF != null) cancelAnimationFrame(previewRAF);
      previewRAF = null;
      previewStatus.hidden = true;
      previewBtn.hidden = false;
    }
    function tickPreviewUI(){
      const info = hookPreviewInfo();
      if(!info){ stopPreviewUI(); return; }
      if(S.playing){ stopHookPreview(); stopPreviewUI(); return; }   // Play on the lock screen or the headphones
      const elapsed = hookPreviewElapsedSec();
      previewBarFill.style.width = (clamp(elapsed / info.span, 0, 1) * 100) + '%';
      const an = hookPreviewAnalyser();
      if(an){
        const buf = new Uint8Array(an.fftSize);
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for(let i = 0; i < buf.length; i++){ const v = (buf[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / buf.length);
        previewMeterFill.style.width = (clamp(rms * 3, 0, 1) * 100) + '%';
      }
      previewRAF = requestAnimationFrame(tickPreviewUI);
    }
    previewBtn.addEventListener('click', async () => {
      const idx = hookPreviewTrackIdx(item);
      const t = S.tracks[idx];
      if(!t) return;
      previewBtn.hidden = true;
      previewStatus.hidden = false;
      previewLabel.textContent = 'Previewing the hook';
      const res = await playHookPreview(idx, stopPreviewUI);
      if(res === false) return;   // stopped while it was decoding, and the button is already back
      if(!res){ stopPreviewUI(); return; }
      previewLabel.textContent = 'Previewing the hook — FROM ' + (t.tags.title || 'Track').toUpperCase() +
        ' · ' + fmt(res.hookStart) + '–' + fmt(res.hookEnd);
      tickPreviewUI();
    });
    previewStopBtn.addEventListener('click', () => { stopHookPreview(); stopPreviewUI(); });

    card.appendChild(el('p', 'crate-hold-title', item.artist + ' — ' + item.album));
    function teardown(){ stopHookPreview(); stopPreviewUI(); scrim.remove(); card.remove(); }
    // `close`: closeLayerThen for an action that opens a layer of its own.
    // Opened in the same moment, that layer would be shut by this menu's
    // step back in history.
    function action(label, fn, close = (id, then) => { closeLayer(id); then(); }){
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'crate-hold-btn'; b.setAttribute('role', 'menuitem');
      b.textContent = label;
      b.addEventListener('click', () => close('crate-hold', fn));
      card.appendChild(b);
    }
    action('Play next', () => { recordPlayIdx(item).reverse().forEach(i => playNext(i)); });
    action('Add to queue', () => { recordPlayIdx(item).forEach(i => addToQueue(i)); });
    // local-first, same as the gatefold's own pin button (gatefold/view.js's
    // gatefoldSocialControlsHTML) — works with no server configured at all.
    const pinned = MizikiSocial.getAlbumSocial(item.albumId).pinRank != null;
    action(pinned ? 'Unpin from in rotation' : 'Pin to in rotation', () => {
      if(pinned) MizikiSocial.unpin(item.albumId);
      else MizikiSocial.pin(item.albumId);
    });
    // the note is the last thing on the record's Inside panel, so it opens there
    action('Sleeve note', () => openCrateAlbum(item, { place: { panel: 'left', tops: [0, 1e6, 1e6], unfolded: [] } }), closeLayerThen);
    document.body.appendChild(scrim);
    document.body.appendChild(card);
    scrim.addEventListener('click', () => closeLayer('crate-hold'));
    openLayer('crate-hold', teardown, {container: [scrim, card]});
  }

  stage.addEventListener('pointerdown', e => {
    if(e.button != null && e.button !== 0) return;
    cancelAnim();
    // Resolved from this pointerdown's own e.target -- the one event in
    // this whole gesture whose target setPointerCapture() below hasn't
    // touched yet (capture only retargets events *after* the call that
    // sets it). Every later pointer event, and the mouse's own trailing
    // "click" a tap ends in, gets retargeted to stage itself once capture
    // is set, which is why the stage's own click handler below can no
    // longer reliably resolve ".crate-card" from e.target -- see the
    // pointerup handler further down for the fix that actually opens or
    // snaps to this card on a plain tap, using this stashed index instead
    // of waiting on that click event.
    tapCandidateIdx = cardIdxAt(e);
    gestureConsumed = false;
    // CR14: stashed on every pointerdown, front-record or not, so whichever
    // path's pointermove runs first can classify the gesture's axis before
    // committing to a vertical flip/pull.
    hStartX = e.clientX; hStartY = e.clientY; hGestureT0 = performance.now();
    try{ stage.setPointerCapture(e.pointerId); }catch(_err){} // pointer may already be released/captured -- expected, not logged
    const front = frontRecordAt(e);
    if(!front){ beginFlipDrag(e, false); return; }
    pullState = {
      startY: e.clientY, startT: e.timeStamp,   // the finger's own clock, so a busy moment can't turn a swipe into a pull
      trace: [{dy:0, t:0}], phase: 'pending',
      item: front.item, cardEl: front.cardEl, baseTransform: front.cardEl.style.transform,
      lastUpPx: 0,
    };
    holdTimer = setTimeout(() => {
      if(pullState && pullState.phase === 'pending'){
        pullState.phase = 'hold';
        gestureConsumed = true;
        openCrateHoldCard(pullState.item);
        pullState = null;
      }
    }, CRATE_PULL_HOLD_MS + 20);
  });
  stage.addEventListener('pointermove', e => {
    if(hActive){ handleHorizontalMove(e); e.preventDefault(); return; }
    if(!pullState) return;
    if(pullState.phase === 'pending' && maybeTakeOverHorizontal(e)){ handleHorizontalMove(e); e.preventDefault(); return; }
    const dy = e.clientY - pullState.startY;
    pullState.trace.push({dy, t: e.timeStamp - pullState.startT});
    e.preventDefault();
    if(pullState.phase === 'pending'){
      const cls = classifyCratePointerTrace(pullState.trace);
      if(cls === 'pull'){ pullState.phase = 'pull'; gestureConsumed = true; clearHoldTimer(); }
      else if(cls === 'flip'){
        clearHoldTimer();
        pullState.cardEl.style.transform = pullState.baseTransform; dropPullPeek(pullState);
        const made = pullState.trace[pullState.trace.length - 1];
        pullState = null;
        beginFlipDrag(e, true);
        // MO1: a swipe may be over by now, so the flip starts with the way
        // it has already come and the speed it came at
        if(made.t <= CRATE_SWIPE_MS && Math.abs(made.dy) >= CRATE_PULL_REVERSAL_PX){
          dragState.v = -made.dy / 70 / Math.max(16, made.t);
          dragState.raw -= made.dy / 70;
          S.crate.pos = withEndGive(dragState.raw, curSection());
        }
        return;
      } else return;   // still pending — no visual change until it commits
    }
    setPullLift(pullState, Math.max(0, -dy));
  });
  function openOrSnapIdx(idx){
    if(idx === Math.round(S.crate.pos)){
      const item = itemAt(idx);
      if(item.type === 'rec') openCrateAlbum(item);
    } else snapTo(idx);
  }
  stage.addEventListener('pointerup', e => {
    // gestureConsumed, not a read of dragState/pullState here -- stage has
    // two separate pointerup listeners (this one and the older endDrag
    // registration a few lines up), and that one runs first and already
    // nulls dragState/pullState before this listener's body ever executes,
    // which would make a real flip-drag misread as "never moved." The flag
    // is set live, during the gesture itself, so it has no such race.
    if(hActive){ endHorizontalDrag(); tapCandidateIdx = null; return; }
    endPullGesture();
    endDrag(e);
    if(!gestureConsumed && tapCandidateIdx != null){
      openOrSnapIdx(tapCandidateIdx);
    }
    tapCandidateIdx = null;
  });
  stage.addEventListener('pointercancel', () => {
    if(hActive){ springBackHorizontal(); hActive = false; return; }
    if(pullState){ clearHoldTimer(); pullState.cardEl.style.transform = pullState.baseTransform; dropPullPeek(pullState); pullState = null; }
    endDrag();
  });

  // CR5 point 4, "Desktop: ... hold becomes right-click/context" — a mouse's
  // own context-menu gesture on the front record opens the exact same hold
  // card a 450ms touch/mouse dwell does, instead of (or on top of) the
  // browser's native context menu.
  stage.addEventListener('contextmenu', e => {
    const front = frontRecordAt(e);
    if(!front) return;
    e.preventDefault();
    if(pullState){ clearHoldTimer(); pullState.cardEl.style.transform = pullState.baseTransform; dropPullPeek(pullState); pullState = null; }
    openCrateHoldCard(front.item);
  });

  // ---- wheel / trackpad ----
  let wheelSnapTimer = null;
  // CR14: a trackpad's horizontal delta steps one section per notch
  // (debounced like the vertical one below, so a long two-finger swipe
  // doesn't fire a dozen section switches); whichever axis is larger wins
  // for a single wheel event, same "classify, then commit to one axis"
  // shape the pointer gestures use.
  let wheelHSnapTimer = null;
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    cancelAnim();
    if(Math.abs(e.deltaX) > Math.abs(e.deltaY) && model.sections.length > 1){
      clearTimeout(wheelHSnapTimer);
      wheelHSnapTimer = setTimeout(() => { switchToSection(e.deltaX > 0 ? 1 : -1); }, 60);
      return;
    }
    const section = curSection();
    const deltaPos = e.deltaY / 70;
    S.crate.pos = clampToSection(section, S.crate.pos + deltaPos);
    draw(clamp(Math.abs(deltaPos) * 3, 0, 1));
    clearTimeout(wheelSnapTimer);
    wheelSnapTimer = setTimeout(() => snapTo(Math.round(S.crate.pos)), 120);
  }, {passive:false});

  // ---- keyboard ----
  stage.addEventListener('keydown', e => {
    const cur = Math.round(S.crate.pos);
    const section = curSection();
    if(e.key === 'ArrowDown'){ snapTo(cur + 1); e.preventDefault(); }
    else if(e.key === 'ArrowUp'){ snapTo(cur - 1); e.preventDefault(); }
    else if(e.key === 'PageDown'){ snapTo(cur + 5); e.preventDefault(); }
    else if(e.key === 'PageUp'){ snapTo(cur - 5); e.preventDefault(); }
    else if(e.key === 'Home'){ snapTo(section.start); e.preventDefault(); }
    else if(e.key === 'End'){ snapTo(section.end - 1); e.preventDefault(); }
    else if(e.key === 'Enter'){ const item = itemAt(cur); if(item && item.type === 'rec') openCrateAlbum(item); e.preventDefault(); }
    else if(e.key === ' '){ const item = itemAt(cur); if(item && item.type === 'rec') setQueue(recordPlayIdx(item), 0, true); e.preventDefault(); }
    else if(e.key === 'ArrowLeft'){ switchToSection(-1); e.preventDefault(); }
    else if(e.key === 'ArrowRight'){ switchToSection(1); e.preventDefault(); }
    else if(section.key === 'az' && /^[a-zA-Z]$/.test(e.key)){
      const target = crateRailJumpTarget(model, e.key.toUpperCase());
      if(target != null){ snapTo(target); e.preventDefault(); }
    }
  });

  // ---- tap a card: centre one scrolls to it, the centred one opens ----
  // The actual dispatch now happens from the pointerup handler above
  // (tapCandidateIdx, resolved at pointerdown before pointer capture can
  // retarget anything) -- this click listener is kept only as a harmless
  // fallback for whatever synthetic/non-pointer-capture click might still
  // reach it with a correctly-targeted e.target.
  stage.addEventListener('click', e => {
    const idx = cardIdxAt(e);
    if(idx == null) return;
    openOrSnapIdx(idx);
  });

  // ---- rail drag-to-scrub, with the amber bubble ----
  let bubbleEl = null, scrubbing = false;
  function railEntryAtClientY(clientY){
    const entries = model.railEntries;
    if(!entries.length) return null;
    const rect = rail.getBoundingClientRect();
    const t = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    const k = Math.round(t * (entries.length - 1));
    return entries[k];
  }
  rail.addEventListener('pointerdown', e => {
    const entry = railEntryAtClientY(e.clientY);
    if(!entry) return;
    scrubbing = true;
    cancelAnim();
    try{ rail.setPointerCapture(e.pointerId); }catch(_err){} // pointer may already be released/captured -- expected, not logged
    bubbleEl = document.createElement('div');
    bubbleEl.className = 'crate-rail-bubble';
    document.body.appendChild(bubbleEl);
    scrubMove(e);
    e.preventDefault();
  });
  function scrubMove(e){
    if(!scrubbing) return;
    const entry = railEntryAtClientY(e.clientY);
    if(!entry) return;
    bubbleEl.textContent = entry.label;
    // CR14 (docs/14_CRATE_SECTIONS.md PR 2, "the rail moves to the left
    // edge"): the bubble opens to the right of the finger now, so it never
    // sits off the left edge of the screen — mirrored from the old
    // "60px to the left, centred" formula.
    bubbleEl.style.left = (e.clientX + 60 - 34) + 'px';
    bubbleEl.style.top = (e.clientY - 34) + 'px';
    if(entry.present && entry.itemIndex != null){ S.crate.pos = clampToSection(curSection(), entry.itemIndex); draw(0.9); }
    scrubMove.lastEntry = entry;
  }
  rail.addEventListener('pointermove', e => { if(scrubbing){ scrubMove(e); e.preventDefault(); } });
  function endScrub(){
    if(!scrubbing) return;
    scrubbing = false;
    if(bubbleEl){ bubbleEl.remove(); bubbleEl = null; }
    const entry = scrubMove.lastEntry;
    if(entry && entry.present){ const target = crateRailJumpTarget(model, entry.key); if(target != null) snapTo(target); }
  }
  rail.addEventListener('pointerup', endScrub);
  rail.addEventListener('pointercancel', endScrub);

  updateHeaderLeft();
  refreshSectionHeaderUI();
  rebuildPeeks();
  cardSpread = readSpread();
  draw(0);
  onCardSize = () => { cardSpread = readSpread(); draw(0); };
  // info started out empty when applyCrateMiniInset() first ran above, so
  // its height was measured at the CSS min-height floor rather than its
  // real content height (title + artist + meta, sometimes a wrapped "Now
  // playing" chip). Now that draw(0) has filled it in, remeasure so the
  // stage doesn't claim room the info panel actually needs — without this,
  // using all available space (rather than banking a safety margin of dead
  // space) let the info panel's true height push past the mini player.
  applyCrateMiniInset();
  announceCurrent();
  scheduleLargeSwap();
  warmCovers();
  prewarmCrateAnchorL().catch(() => {});
}

// vertically centres the empty-library placeholder in whatever room is left
// under the header and above the tab bar, rather than always hugging the
// top — a one-off static block, unlike the scrollable track lists.
// LA4 (docs/36A_LIBRARY_AND_LAUNCH.md decision 20): centres #emptyCrateState
// (the still Miziki sleeve plus the note below it) as one block now, rather
// than #empty alone, so the sleeve doesn't get pushed up out of its own
// "where the crate card will sit" spot relative to the note under it.
export function centerEmptyState(){
  const wrap = $('#emptyCrateState');
  wrap.style.marginTop = '0px';
  const tabbarEl = $('#tabbar');
  const tabbarH = tabbarEl ? tabbarEl.getBoundingClientRect().height : 0;
  const top = wrap.getBoundingClientRect().top;
  const available = window.innerHeight - top - tabbarH - 16;
  const slack = available - wrap.getBoundingClientRect().height;
  if(slack > 0) wrap.style.marginTop = Math.round(slack / 2) + 'px';
}
