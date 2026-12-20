import { S } from '../state.js';
import { el } from '../util/dom.js';
import { groupBy } from '../library/model.js';
import { albumKey, getVariantDef, variantBackground, albumPressingTrack, selectVariant } from '../record-art/tiers.js';
import { buildHouseSleeve, houseSleeveKind } from '../ui/house-sleeve.js';
import { metalBackground } from '../record-art/metals.js';
import { thumbURL } from '../library/thumbs.js';
import { peekBackgroundFor } from '../record-art/peek.js';
import { achievementsList, ownedPressingIds, ownedRarePressingIds, ownedZoetropePressingIds, ownedSignPressingIds, ownedKongoPressingIds } from '../history/achievements.js';
import { navRow, segmented } from '../ui/parts.js';
// BD19: this file no longer imports back from screens.js (it used to, for
// renderProfile() -- see CLAUDE.md's src/profile/ entry for the remaining
// storefront.js<->screens.js knot). storefront.js still imports
// storePressingsTeaserRow() from here; screens.js still imports
// renderRecordsScreen().
import { renderPressingCard, openAlbumInCrate } from './storefront.js';

/* ================= profile records + pressings =================
   The Records screen itself: All (every record, A–Z) or Pressings (the
   pressing chart, then unlocked Colors, Effects and Metals). A record with
   an unlocked pressing (the Collection) or an earned metal has its disc
   peeking out of the top of its sleeve, in that pressing — the same
   drawing as the crate's pull and the launch intro (record-art/peek.js's
   .peek-disc). GS11 (docs/30_GROOVES_AND_SHELF.md, Ken: "'the shelves'
   should replace the 'records' menu on the profile"): the profile home no
   longer shows its own records preview grid here — storeShelvesSection()
   (storefront.js) is the one crate-browsing entry point there now, with
   its own "Browse all" opening straight into this screen's All tab. This
   screen is still the one place a record's earned pressing/metal, and the
   pressing chart, are actually shown. */

const METAL_NAME = {rare:'Rare', platinum:'Platinum', gold:'Gold', silver:'Silver', bronze:'Bronze'};
const RARE_FALLBACK_BG = 'linear-gradient(155deg,#2A2018,#171310)';

function plural(n, one, many){ return n + ' ' + (n === 1 ? one : many); }

function firstTrackFor(albumId){
  for(const t of S.tracks) if(albumKey(t) === albumId) return t;
  return null;
}

// The album thumbnail, else the given art, else the album's own embedded
// art when it's still in the library (a Collection/achievement record's
// saved art pointer doesn't survive a reload).
function albumArt(albumId, fallback){
  if(thumbURL['album:' + albumId]) return thumbURL['album:' + albumId];
  if(fallback) return fallback;
  const t = firstTrackFor(albumId);
  return (t && t.art) || null;
}

// A rare has no metal gradient of its own — its disc is the album's own
// rare look, read through the same resolver the platter uses.
export function metalDisc(rec){
  if(rec.tier === 'rare'){
    const t = firstTrackFor(rec.albumId);
    return t ? peekBackgroundFor(t) : RARE_FALLBACK_BG;
  }
  return metalBackground(rec.tier) || RARE_FALLBACK_BG;
}

export function pressingDisc(rec){
  return variantBackground(getVariantDef(rec.variant)) || RARE_FALLBACK_BG;
}

export function pressingName(rec){
  const def = getVariantDef(rec.variant);
  return def ? def.name : 'Pressing';
}

// What an album has earned, metal first (the same precedence as the
// platter: rare > metal > pressing). null when nothing is unlocked yet.
export function earnedFor(albumId){
  const ach = S.achievements[albumId];
  if(ach && METAL_NAME[ach.tier]) return {kind:'metal', label:METAL_NAME[ach.tier], bg:metalDisc(ach)};
  const rec = S.collection[albumId];
  if(rec) return {kind:'pressing', label:pressingName(rec), bg:pressingDisc(rec)};
  return null;
}

// One entry per album in the library, A–Z by album name.
export function libraryRecords(){
  return groupBy('album').map(([name, idxs]) => {
    const t = S.tracks[idxs[0]];
    const albumId = albumKey(t);
    return {albumId, name: name || 'Unknown album',
      artist: t.tags.albumArtist || t.tags.artist || '', art: albumArt(albumId, t.art)};
  });
}

// QC1 (docs/24_QUIET_COUNTS.md): the Records header is just the record
// count — no pressing/metal totals.
export function recordsCountLine(nRecords){
  return plural(nRecords, 'record', 'records');
}

// QC1: one disc per metal tier reached, highest tier last — the dashed-off
// Metals row on renderPressingCard's own card, resolved here (not in
// storefront.js) since it needs metalDisc()/METAL_NAME, which already live
// in this file alongside achievementsList().
const METAL_TIER_ORDER = ['bronze', 'silver', 'gold', 'platinum', 'rare'];
export function reachedMetals(){
  const byTier = {};
  achievementsList().forEach(rec => { if(!byTier[rec.tier]) byTier[rec.tier] = rec; });
  return METAL_TIER_ORDER.filter(tier => byTier[tier])
    .map(tier => ({tier, label: METAL_NAME[tier], bg: metalDisc(byTier[tier])}));
}

// "A"–"Z", or "#" for anything that doesn't start with a plain letter.
export function recordLetter(name){
  const c = String(name || '').normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').charAt(0).toUpperCase();
  return /^[A-Z]$/.test(c) ? c : '#';
}

// SH4 (docs/18_SHARE.md), QC2 (docs/24_QUIET_COUNTS.md): the Pressings
// share card's own data — gathered here (the Records screen), same "the
// calling screen hands the composer pre-resolved data" shape SH3's Record
// card already established. QC2 drops the "N of 110"/family-counts
// figures the card used to draw, so this only needs the merged owned-id
// set (the card groups it into families itself, the same order
// storefront.js's renderPressingCard() uses) and the record grid data.
// TR2 (docs/19_PLAYER.md): async since this is only ever called from the
// Share button below, which already dynamically imports share/sheet.js --
// sortPressingsNewestFirst (share/pressings-card.js) rides along with it
// instead of pulling that file into a static import here.
async function pressingsShareData(owned){
  const { sortPressingsNewestFirst } = await import('../share/pressings-card.js');
  return {
    records: sortPressingsNewestFirst(Object.values(S.collection)),
    ownedIds: owned,
    ownerName: S.profile && S.profile.name,
  };
}

function buildDisc(bg){
  const d = el('span','peek-disc rec-disc');
  d.setAttribute('aria-hidden','true');
  d.style.background = bg;
  d.appendChild(el('span','peek-disc-grooves'));
  d.appendChild(el('span','peek-disc-sheen'));
  // WS2 (docs/33_WALL_AND_LABELS.md): this screen's own disc -- a pressing
  // or metal shown as a disc, same as the wall cubby -- gets the shared
  // paper label (18-storefront.css's .paper-label-sm). The crate pull/
  // launch-intro .peek-disc (record-art/peek.js's own buildPeekDisc(),
  // a live preview of whatever's loaded, not a specific pressing/metal
  // being shown off) stays bare. A zoetrope's own background is its
  // disc artwork itself (variantBackground()'s only `url(...)` case,
  // record-art/tiers.js) -- it keeps that art, no label on top of it.
  if(typeof bg !== 'string' || !bg.includes('url(')) d.appendChild(el('span','paper-label-sm'));
  return d;
}

// BD14c (docs/38_BEFORE_THE_DOMAIN.md): a record's own house sleeve for
// this grid's no-art cells -- plain (no sticker), since the cell already
// shows the name/artist as its own text. Own-device records only (the
// Records/Pressings screens never show a friend's); a friend's own
// no-art record keeps storefront.js's pressing-colour noArtCover() per
// UN16, deliberately untouched here.
function recordSleeveHouseFace(opts){
  const t = opts.albumId ? albumPressingTrack(opts.albumId) : null;
  const pressingDef = t ? getVariantDef(selectVariant(t).variant) : null;
  const kind = houseSleeveKind(opts.artist, opts.name, pressingDef);
  return buildHouseSleeve(kind, { pressingDef, plain: true });
}

// opts: {name, artist, art, albumId, disc, label, pulled, showText, pressingFirst, onOpen}
// RT2 (docs/61_PROFILE_SCREENS.md): with `onOpen`, the cell is a button
// (tap, Enter or Space) that calls it.
function recordCell(opts){
  const cell = el('div','rec-cell' + (opts.pulled ? ' pulled' : ''));
  if(opts.onOpen){
    cell.setAttribute('role','button');
    cell.setAttribute('tabindex','0');
    cell.setAttribute('aria-label', 'Open ' + opts.name + (opts.artist ? ', ' + opts.artist : '') + ' in the library');
    cell.addEventListener('click', () => opts.onOpen());
    cell.addEventListener('keydown', e => {
      if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); opts.onOpen(); }
    });
  }
  const artBox = el('div','rec-art');
  if(opts.disc) artBox.appendChild(buildDisc(opts.disc));
  const sleeve = el('div','rec-sleeve');
  if(opts.art){
    const im = document.createElement('img');
    im.src = opts.art; im.alt = ''; im.loading = 'lazy'; im.decoding = 'async';
    sleeve.appendChild(im);
  } else {
    sleeve.appendChild(recordSleeveHouseFace(opts));
  }
  artBox.appendChild(sleeve);
  cell.appendChild(artBox);
  if(opts.showText){
    const label = opts.label ? el('span','rec-label') : null;
    if(label){
      const dot = el('span','rec-dot');
      dot.setAttribute('aria-hidden','true');
      dot.style.background = opts.disc;
      label.appendChild(dot);
      label.appendChild(el('span', null, opts.label));
    }
    if(opts.pressingFirst){
      if(label) cell.appendChild(label);
      cell.appendChild(el('span','rec-artist', opts.name));
    } else {
      cell.appendChild(el('span','rec-name', opts.name));
      cell.appendChild(el('span','rec-artist', opts.artist));
      if(label) cell.appendChild(label);
    }
  } else {
    sleeve.setAttribute('role','img');
    sleeve.setAttribute('aria-label', opts.name + (opts.artist ? ', ' + opts.artist : '') + (opts.label ? ' — ' + opts.label : ''));
  }
  return cell;
}

// GS11 (docs/30_GROOVES_AND_SHELF.md, Ken: "'the shelves' should replace
// the 'records' menu on the profile"): the old storeRecordsSection() here
// -- a second, 10-record preview grid with its own "See all," right below
// the shelves cube grid storefront.js already draws -- was a duplicate
// entry point into this same screen. One in, one out: that preview grid
// is gone (storeShelvesSection()'s own "Browse all" opens the All tab in
// its place); this row is the one piece of it worth keeping on its own --
// nothing else on the profile home points at the pressing chart/metals.
// UN12 (docs/36_UNIFORMITY.md point 14, decision 14): a navRow (shared
// parts, src/ui/parts.js) -- the little disc-dots chip row is the one
// thing kept from the old custom row, spliced in before navRow()'s own
// label, since navRow() itself has no concept of a leading icon. The
// value is now the fixed "Everything you've found, newest first" --
// no counts, same as the Records screen's own tabs now (UN13 point 4),
// so the pressingCounts() helper that used to feed both went away too.
// onOpenPressings: the caller's own cross-screen nav into the Pressings
// tab (BD19 -- this file no longer imports renderProfile() to do that
// itself; see the file header).
export function storePressingsTeaserRow(onOpenPressings){
  const chips = el('span','store-records-chips');
  chips.setAttribute('aria-hidden','true');
  Object.values(S.collection).slice(0, 4).forEach(rec => {
    const c = el('span'); c.style.background = pressingDisc(rec); chips.appendChild(c);
  });
  const topMetal = achievementsList()[0];
  if(topMetal){ const c = el('span'); c.style.background = metalDisc(topMetal); chips.appendChild(c); }
  const row = navRow({
    label: 'Pressings & metals',
    value: 'Everything you’ve found, newest first',
    onClick: onOpenPressings,
  });
  row.className += ' store-records-pressings';
  if(chips.childNodes.length) row.insertBefore(chips, row.firstChild);
  return row;
}

/* ---------- the Records screen ---------- */
export function renderRecordsScreen(body){
  const filter = S.profileView.recordsFilter === 'pressings' ? 'pressings' : 'all';
  const records = libraryRecords();
  const wrap = el('div','records-screen');
  // UN13 point 4: the "14 records" line stays only on "All records" now
  // (it used to show on both tabs), in Archivo 13 muted.
  if(filter === 'all') wrap.appendChild(el('div','records-count-line', recordsCountLine(records.length)));

  // UN13 point 4: a plain segmented() (shared parts, src/ui/parts.js)
  // with no counts, in place of the old hand-built "All · 14 / Pressings
  // · 1" tab row.
  wrap.appendChild(segmented(
    [{value:'all', label:'All records'}, {value:'pressings', label:'Pressings'}],
    filter,
    key => {
      if(key === filter) return;
      S.profileView.recordsFilter = key;
      // Re-render this screen in place (same screen, just the tab) rather
      // than round-tripping through renderProfile() -- BD19, this file no
      // longer imports that back from screens.js.
      body.innerHTML = '';
      renderRecordsScreen(body);
    },
  ));

  // SH1 (docs/18_SHARE.md): "Profile › Records › Pressings: a Share
  // button in the screen header." Only on the Pressings tab -- All
  // records has no card of its own to share.
  if(filter === 'pressings'){
    const ownedSolidEffect = ownedPressingIds(), ownedRare = ownedRarePressingIds(), ownedZoetrope = ownedZoetropePressingIds();
    const owned = new Set([...ownedSolidEffect, ...ownedRare, ...ownedZoetrope, ...ownedSignPressingIds(), ...ownedKongoPressingIds()]);
    // SH4 item 6: hidden, not just disabled, until the first pressing is
    // discovered -- nothing to share yet.
    if(owned.size){
      const shareBtn = el('button','cta ghost store-records-share','Share');
      shareBtn.type = 'button';
      shareBtn.addEventListener('click', async () => {
        const [{ openShareSheet }, data] = await Promise.all([
          import('../share/sheet.js'),
          pressingsShareData(owned),
        ]);
        openShareSheet({ card:'pressings', data });
      });
      wrap.appendChild(shareBtn);
    }
  }

  if(filter === 'all') renderAllRecords(wrap, records);
  else renderPressings(wrap);
  body.appendChild(wrap);
}

function renderAllRecords(wrap, records){
  if(!records.length){
    const empty = el('div','profile-empty'); empty.appendChild(el('p', null, 'Nothing in the crate yet.'));
    wrap.appendChild(empty); return;
  }
  let letter = null, grid = null;
  records.forEach(r => {
    const l = recordLetter(r.name);
    if(l !== letter){
      letter = l;
      wrap.appendChild(el('div','records-letter', l));
      grid = el('div','records-grid');
      wrap.appendChild(grid);
    }
    const earned = earnedFor(r.albumId);
    grid.appendChild(recordCell({name:r.name, artist:r.artist, art:r.art, albumId:r.albumId, showText:true,
      disc: earned ? earned.bg : null, label: earned ? earned.label : null}));
  });
}

function pressingsGroup(wrap, title, items){
  if(!items.length) return;
  const head = el('div','records-group-head');
  head.appendChild(el('h3', null, title));
  head.appendChild(el('span','store-records-count', String(items.length)));
  wrap.appendChild(head);
  const grid = el('div','records-grid');
  // RT2 (docs/61_PROFILE_SCREENS.md, Ken: "Clicking a record in the
  // pressing menu should take you to its location in the library"): a
  // record still in the library opens the crate at its place; one whose
  // files are gone stays a picture.
  items.forEach(item => {
    const inLibrary = item.albumId && firstTrackFor(item.albumId);
    const onOpen = inLibrary ? () => openAlbumInCrate(item.albumId) : null;
    grid.appendChild(recordCell(Object.assign({pulled:true, showText:true, pressingFirst:true, onOpen}, item)));
  });
  wrap.appendChild(grid);
}

function renderPressings(wrap){
  // PRESSINGS_110 PR8 (§7): the chart card's own owned set grew from
  // solid/effect alone to all four families — merge the three counters
  // that each own one family rather than teaching any of them the others.
  const owned = new Set([...ownedPressingIds(), ...ownedRarePressingIds(), ...ownedZoetropePressingIds(), ...ownedSignPressingIds(), ...ownedKongoPressingIds()]);
  wrap.appendChild(renderPressingCard(owned, {interactive: true, metals: reachedMetals()}));
  const coll = Object.values(S.collection).sort((a, b) => pressingName(a).localeCompare(pressingName(b)));
  const asItem = rec => ({name: rec.name, artist: rec.artist, art: albumArt(rec.albumId, rec.art), albumId: rec.albumId,
    disc: pressingDisc(rec), label: pressingName(rec)});
  const colors = coll.filter(rec => rec.pattern === 'solid').map(asItem);
  const effects = coll.filter(rec => rec.pattern !== 'solid').map(asItem);
  const metals = achievementsList().map(rec => ({name: rec.name, artist: rec.artist, albumId: rec.albumId,
    art: albumArt(rec.albumId, rec.art), disc: metalDisc(rec), label: METAL_NAME[rec.tier] || rec.tier}));
  if(!colors.length && !effects.length && !metals.length){
    const empty = el('div','profile-empty');
    empty.appendChild(el('p', null, 'Pressings and metals show up here as you listen.'));
    wrap.appendChild(empty);
    return;
  }
  pressingsGroup(wrap, 'Colors', colors);
  pressingsGroup(wrap, 'Effects', effects);
  pressingsGroup(wrap, 'Metals', metals);
}
