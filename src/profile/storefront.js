import { S, current } from '../state.js';
import { $, el } from '../util/dom.js';
import { makeSwitch } from '../ui/switch.js';
import { normKey } from '../util/text.js';
import { albumKey, trackTier, albumPressingTrack, SOLID_IDS, EFFECT_IDS, RARE_IDS, ZOETROPE_IDS, SIGN_IDS, KONGO_IDS, VARIANT_DEFS, variantBackground, selectVariant, selectVariantForAlbum, getVariantDef } from '../record-art/tiers.js';
import { albumMetalFor } from '../record-art/metals.js';
import { discLook } from '../record-art/looks.js';
import { mostRecentlySpunAlbum, crateFlatAlbumOrder, crateLetterFor, decadeKeyFor } from '../crate/model.js';
import { DB } from '../storage/idb.js';
import { persistProfile, formatDisplayName, renderProfile } from './screens.js';
import { beginSocialSignIn } from './settings.js';
// The Records screen (records + unlocked pressings/metals) — see
// records.js's own header. BD19 moved the cross-screen nav into Records
// (this file's own openRecords(), below) so only this file still imports
// renderProfile() back from screens.js; records.js no longer does.
import { storePressingsTeaserRow, metalDisc, pressingDisc, libraryRecords, recordsCountLine } from './records.js';
import { thumbURL } from '../library/thumbs.js';
import { buildHouseSleeve, houseSleeveKind } from '../ui/house-sleeve.js';
import { achievementsList, topAlbums, topTracks } from '../history/achievements.js';
import { PHASE_CAPS } from '../sundown/spin-wording.js';
// CR11 point 3: "tapping a chip jumps the crate to the first record in
// that pressing" — a real, one-directional import each (neither imports
// anything back from this file), widening the already-circular
// screens.js pair above rather than creating a new one.
import { showRoute } from '../shell/routes.js';
import { openPlayer } from '../shell/player-overlay.js';
import { albumFormatFor } from '../shell/ceremony-timing.js';
import { renderTracks } from '../library/view.js';
import { libClear } from '../library/trail.js';
import { renderShelfUnit, shelfUnitCubes, CUBE_CAPACITY, dedupeCrateItems, shelfBays, shelfBayLabel, shelfBayAspect } from './shelf-unit.js';
import { displayShelfFinish } from './shelf-finish.js';
import { liveSkyOn } from './room-finds.js';
import { displayTurntable, setTurntableArm } from './turntable.js';
import { recordSides, recordTracks } from '../pressing/test-pressing.js';
import { RPM_33 } from '../record-art/format.js';
import { wearStage } from '../record-art/wear.js';
import { stickerBadge } from '../social/sticker.js';
import { shelfWoodInfo } from './shelf-wood.js';
import { profileSides, mountSideControl } from './sides.js';
import { findNote } from './find-note.js';
import { albumTracks } from '../library/model.js';
import { queueSave } from '../storage/meta.js';
import { renderRecordSide } from './record-side.js';
import { socialFeaturesOn } from '../social/social-on.js';

// Shared card-building primitives (frame 01/04 of the social spec) — each
// is used both here, in "my own storefront," and in the friend-store
// screens (src/social/screens/friend-store.js), since a friend's crate is
// drawn with the same stats/picks/awning/time-ago vocabulary as your own.
export const STORE_TIER_LABEL = {1:'LOSSY', 2:'LOSSLESS', 3:'HI-RES'};
export const STORE_VIS_LABEL = {private:'Only you', friends:'Friends only', public:'Everyone'};

// The shared "open Records on a given tab" nav, formerly records.js's own
// openRecords() — moved here since only this file still needs to reach
// renderProfile() to do it (storeShelfUnitSection's "Browse all" and
// storePressingsTeaserRow's own row, both below).
// PS3: side B's host for whichever profile render is current -- set by
// renderStorefrontSection(), filled by fillRecordSide().
let recordHost = null;

function openRecords(filter){
  S.profileView.screen = 'records';
  S.profileView.recordsFilter = filter;
  renderProfile();
}

function wallDayMonth(ms){
  const d = new Date(ms);
  return d.getDate() + ' ' + d.toLocaleDateString('en-US', {month:'short'}).toUpperCase();
}
function wallMonth(ms){
  return new Date(ms).toLocaleDateString('en-US', {month:'short'}).toUpperCase();
}

// GS7 (docs/30_GROOVES_AND_SHELF.md): replaces the old striped awning +
// "Crate of [name]" card (and its colourway hash) with a paper sign taped
// above the crate, matching docs/design/grooves-shelf/HomeShelf.dc.html --
// stock-card paper, two tape strips, the handle in var(--hand) and "'s
// crate" in var(--hand) at a smaller weight/size. A friend's crate
// (social/screens/friend-store.js) gets the same sign with their handle --
// there's no colourway left to tell them apart by.
// `handle` is omitted while there's no username yet (renderLocalStorefront,
// before S.profile.username is set) -- nothing to letter onto a sign, so
// this returns an empty wrap.
export function storeSign(handle){
  const wrap = el('div','store-sign-wrap');
  if(!handle) return wrap;
  const sign = el('div','store-sign');
  const tape1 = el('span','store-sign-tape store-sign-tape--1'); tape1.setAttribute('aria-hidden','true');
  const tape2 = el('span','store-sign-tape store-sign-tape--2'); tape2.setAttribute('aria-hidden','true');
  sign.appendChild(tape1); sign.appendChild(tape2);
  // TY4-style step-down for a long handle -- same three-size ladder the
  // old .store-awning-name used, just against the hand-lettered sizes.
  const nameSize = handle.length > 22 ? 'sm' : handle.length > 14 ? 'md' : 'lg';
  sign.appendChild(el('span', 'store-sign-name store-sign-name--' + nameSize, handle));
  sign.appendChild(el('span','store-sign-suffix','’s crate'));
  wrap.appendChild(sign);
  return wrap;
}

// UN12 (docs/36_UNIFORMITY.md point 12): "the profile has one header" --
// the plate that now fills #hdrProfilePlate (miziki.html), replacing
// storeSign()'s old job of being the first thing drawn in the profile
// body. A smaller, untaped twin of storeSign() above (same hand-lettered
// "{handle}'s crate" idea, 01-header.css's own sizing) -- kept as a
// separate function rather than a storeSign() size param, since this one
// also has to cover the signed-out case storeSign() deliberately leaves
// blank: "Signed out with no username, the plate reads 'your crate'."
export function profileHeaderPlate(handle){
  const card = el('div','hdr-profile-plate-card');
  if(handle){
    card.appendChild(el('span','hdr-profile-plate-name', handle));
    card.appendChild(el('span','hdr-profile-plate-suffix','’s crate'));
  } else {
    card.appendChild(el('span','hdr-profile-plate-name','your crate'));
  }
  return card;
}

// Fills #hdrProfilePlate with the current handle's plate -- called by both
// renderLocalStorefront() and renderStorefront() below (the only two
// places that know the live handle), rather than from renderProfile()'s
// own top-of-function pass, since a username/handle can change from a
// plain input `change` event that re-renders only the body host, not the
// whole profile screen. #hdrProfilePlate doesn't exist outside the
// Profile route's own header markup, so this no-ops everywhere else.
function updateHeaderPlate(handle){
  const host = $('#hdrProfilePlate');
  if(!host) return;
  host.innerHTML = '';
  host.appendChild(profileHeaderPlate(handle || ''));
}

// FS3 (docs/25_FROM_SCRATCH.md): the one switch component for the whole
// app now lives in ui/switch.js -- this stays as a thin wrapper so every
// existing call site (profile/privacy.js, profile/screens.js,
// profile/slipmat-editor.js, this file's own storefront/social rows)
// keeps working unchanged. `row`, when passed, is the whole settings-row
// element the switch sits in, so tapping the row's label also toggles it.
export function storeSwitch(label, checked, onToggle, row){
  return makeSwitch({checked, label, onChange: onToggle, row});
}

export function storeStat(label, value, accent){
  const s = el('div','store-stat' + (accent ? ' accent' : ''));
  s.appendChild(el('b', null, String(value)));
  s.appendChild(el('span', null, label));
  return s;
}


// RF11 (docs/12_REFINE.md, "Profile is your crate"): the one row every
// storefront state links into the new Listening sub-screen (top album/song,
// metals, collection, the rhythm card — src/profile/screens.js's
// renderListeningScreen()). Since PS3 (docs/50_PROFILE_SIDES.md) it sits
// at the bottom of side B in every storefront state.
export function storeListeningRow(){
  const row = el('button','store-listening-row');
  row.appendChild(el('span', null, 'Listening'));
  row.appendChild(el('span','g-chev','›'));
  row.addEventListener('click', ()=>{ S.profileView.screen = 'listening'; S.profileView.seasonOffset = 0; renderProfile(); });
  return row;
}

export function storeRequestsCard(requests, onChange){
  const wrap = el('div','store-requests-wrap');
  const card = el('button','store-card store-card-btn');
  card.appendChild(el('div','store-card-count', String(requests.length)));
  const text = el('div','store-card-text');
  text.appendChild(el('b', null, requests.length === 1 ? '1 person wants to browse' : requests.length + ' people want to browse'));
  text.appendChild(el('em', null, 'Review follow requests'));
  card.appendChild(text);
  card.appendChild(el('span','store-chev','›'));
  const list = el('div','store-requests-list');
  list.style.display = 'none';
  card.setAttribute('aria-expanded','false');
  card.addEventListener('click', ()=>{
    const open = list.style.display === 'none';
    list.style.display = open ? 'block' : 'none';
    card.setAttribute('aria-expanded', String(open));
  });
  requests.forEach(r => {
    const prof = r.profiles || {};
    const row = el('div','store-dig-row store-request-row');
    const rtext = el('div','store-dig-text');
    rtext.appendChild(el('b', null, prof.display_name || prof.handle || 'Someone'));
    if(prof.handle) rtext.appendChild(el('em', null, prof.handle));
    row.appendChild(rtext);
    const accept = document.createElement('button');
    accept.type = 'button'; accept.className = 'store-dig-remove'; accept.textContent = '✓';
    accept.setAttribute('aria-label','Accept follow request from ' + (prof.handle || 'this person'));
    accept.addEventListener('click', async ()=>{ await MizikiSocial.respondToRequest(r.follower_id, true); onChange(); });
    row.appendChild(accept);
    const decline = document.createElement('button');
    decline.type = 'button'; decline.className = 'store-dig-remove'; decline.textContent = '✕';
    decline.setAttribute('aria-label','Decline follow request from ' + (prof.handle || 'this person'));
    decline.addEventListener('click', async ()=>{ await MizikiSocial.respondToRequest(r.follower_id, false); onChange(); });
    row.appendChild(decline);
    list.appendChild(row);
  });
  wrap.appendChild(card);
  wrap.appendChild(list);
  return wrap;
}

// Staff picks are always the viewer's own records when isMe, so the art
// already sits in the local library even though it never synced to the
// server (art/audio/filenames never leave the device, per the social spec).
export function localAlbumArt(title, artist){
  const ta = normKey(title), aa = normKey(artist);
  const t = S.tracks.find(x => normKey(x.tags.album) === ta && normKey(x.tags.albumArtist || x.tags.artist) === aa);
  return t ? t.art : null;
}

// UN16 (docs/36_UNIFORMITY.md point 3): a friend's own cover art never
// reaches this device — a shared fallback for every place a friend's
// record can show with nothing to draw (the wall, the shelf, Fresh for
// you, the digging list, Held for you): a printed title card in the
// record's own pressing colour, same artist+title+tier lookup CR11's
// pressingLineFor()/friendPressingSection() already use for a friend's
// pressing (never a new RPC). `tier` is whichever quality_tier the
// caller has on hand; several of these rows carry none at all (Held for
// you's releases, the digging list) — null just reads as a plain muted
// card instead of a wrong colour, never a thrown error.
export function noArtCover(title, artist, tier){
  const cover = el('div','store-no-art-cover');
  let color = null;
  if(tier != null){
    try{ color = getVariantDef(selectVariantForAlbum(artist, title, tier).variant).colors[1]; }catch(_e){ /* stays muted */ }
  }
  // backgroundColor, not the background shorthand -- the shorthand would
  // reset .store-no-art-cover's own CSS background-image scrim (05-parts/
  // 18-storefront.css), which is what keeps the title/artist text legible
  // over any pressing colour.
  cover.style.backgroundColor = color || 'var(--panel)';
  cover.appendChild(el('span','store-no-art-title', title));
  cover.appendChild(el('span','store-no-art-artist', artist));
  return cover;
}

export function timeAgoShort(ms){
  const s = Math.max(0, Math.round(ms / 1000));
  if(s < 60) return 'just now';
  const m = Math.round(s / 60);
  if(m < 60) return m + ' min' + (m === 1 ? '' : 's') + ' ago';
  const h = Math.round(m / 60);
  if(h < 24) return h + ' hour' + (h === 1 ? '' : 's') + ' ago';
  const d = Math.round(h / 24);
  return d + ' day' + (d === 1 ? '' : 's') + ' ago';
}

// The one avatar button, reused by every storefront state (local-only,
// not-yet-signed-in, signed-in) so there's exactly one identity picture
// shown and edited — never a second one further down the page. Always
// edits S.profile.art, which, once signed in, also doubles as the account's
// public avatar (step 07, B4 — see CLAUDE.md's "Backup: what gets synced").
function storeAvatarButton(){
  const avatar = el('button','store-avatar'); avatar.setAttribute('aria-label','Change your picture');
  if(S.profile.art){
    const im = document.createElement('img'); im.src = S.profile.art; im.alt = '';
    avatar.appendChild(im);
  } else {
    const label = el('div','store-avatar-label');
    label.style.background = MizikiSocial.labelColor(S.profile.username || S.profile.name || 'me');
    avatar.appendChild(label);
  }
  avatar.addEventListener('click', ()=> $('#profilePicFile').click());
  return avatar;
}

// The one name editor, reused the same way as storeAvatarButton() above —
// appended into whichever .store-id is already showing. Always edits
// S.profile.name (the same name used on share cards).
function appendNameEditor(idBox){
  const nameDisplay = el('button','store-displayname-btn', formatDisplayName(S.profile.name) || 'Add your name');
  nameDisplay.setAttribute('aria-label','Edit your name');
  const nameIn = document.createElement('input');
  nameIn.className = 'store-displayname-input'; nameIn.type = 'text'; nameIn.placeholder = 'Your name'; nameIn.maxLength = 50;
  nameIn.value = S.profile.name || ''; nameIn.style.display = 'none';
  nameDisplay.addEventListener('click', ()=>{ nameDisplay.style.display = 'none'; nameIn.style.display = ''; nameIn.focus(); });
  const commitName = ()=>{
    S.profile.name = nameIn.value.trim(); persistProfile();
    nameDisplay.textContent = formatDisplayName(S.profile.name) || 'Add your name';
    nameIn.style.display = 'none'; nameDisplay.style.display = '';
  };
  nameIn.addEventListener('blur', commitName);
  nameIn.addEventListener('keydown', e => { if(e.key === 'Enter') nameIn.blur(); });
  idBox.appendChild(nameDisplay); idBox.appendChild(nameIn);
}

export function renderStoreError(host, error, retry){
  host.innerHTML = '';
  const wrap = el('div','store-error');
  // not_found covers both a genuinely nonexistent handle and a blocked
  // viewer -- these must look identical (no retry affordance either way),
  // or blocking would leak information just by comparing the two states.
  if(error && error.code === 'not_found'){
    wrap.appendChild(el('p', null, 'No such crate.'));
    host.appendChild(wrap);
    return;
  }
  const offline = error && error.code === 'offline';
  wrap.appendChild(el('p', null, offline
    ? "You're offline — your crate will load when you're back."
    : "Couldn't load your crate."));
  const btn = el('button','cta ghost','Try again');
  btn.addEventListener('click', retry);
  wrap.appendChild(btn);
  host.appendChild(wrap);
}

// FR2b: a record's tracks in its own order, by the album key a metal is
// kept under -- empty once the record has left the library.
function foundRecordTracks(albumId){
  const sample = S.tracks.find(t => albumKey(t) === albumId);
  if(!sample) return [];
  return albumTracks(sample.tags.album).filter(i => albumKey(S.tracks[i]) === albumId);
}

export function renderStorefrontSection(body){
  const soc = (typeof MizikiSocial === 'undefined') ? {enabled:false} : MizikiSocial.status();
  // UN12 (docs/36_UNIFORMITY.md point 12): "the profile has one header" --
  // the Settings gear lives in the shared #appHeader now
  // (#hdrProfileSettingsBtn, wired once in src/wiring/account.js), and the
  // plate (#hdrProfilePlate) is filled by renderLocalStorefront()/
  // renderStorefront() below via updateHeaderPlate() -- the gear-icon
  // dropdown this function used to build fresh on every render is gone;
  // nothing to append here any more.
  // RF11 (docs/12_REFINE.md, "Profile is your crate") moved the Top
  // Album/Achievements/Collection/Share content out to its own routed
  // Listening screen (src/profile/screens.js), reached by the
  // storeListeningRow() every storefront state below appends right after
  // its own stats row.
  // PS3 (docs/50_PROFILE_SIDES.md): side A, the room, and side B, the
  // record, sit in one .profile-sides holder (src/profile/sides.js), and
  // the Room/Record control in #appHeader turns between them. Each
  // storefront state below fills side B through fillRecordSide(). PS5:
  // on desktop the two sides stand side by side instead (23-desktop.css),
  // replacing the old .profile-desktop-grid wall-left, shelf-right grid.
  const sideA = el('div','profile-side profile-side--a');
  // FR2 (docs/51_FREE.md): a newly found room colour, turntable (FR2b),
  // record metal (FR2b) or Live sky (WX2) gets one quiet note above the
  // room. Try it
  // switches the room or the turntable the same way their sheets do; Play
  // it starts the record from the top.
  const note = findNote({rooms: S.roomsFound, turntables: S.turntablesFound, achievements: S.achievements}, {
    onTryRoom: id => {
      S.shelfFinish = id;
      queueSave();
      pushShelfChoice({shelfFinish: id});
      renderProfile();
    },
    // WX2 (docs/53_WEATHER.md): Turn it on switches Live sky on and the
    // room to Night sky, so it shows straight away.
    onLiveSky: () => {
      S.liveSky = true;
      S.shelfFinish = 'sky';
      queueSave();
      pushShelfChoice({shelfFinish: 'sky'});
      renderProfile();
    },
    onTryTurntable: id => {
      S.turntable = id;
      queueSave();
      pushShelfChoice({turntable: id});
      renderProfile();
    },
    canPlay: albumId => foundRecordTracks(albumId).length > 0,
    // player/queue.js is loaded on the tap, not up front, so the profile
    // doesn't pull the whole player in just to draw the note.
    onPlay: async albumId => {
      const idx = foundRecordTracks(albumId);
      if(!idx.length) return;
      const { setQueue } = await import('../player/queue.js');
      setQueue(idx, 0, true);
    },
    discBg: metalDisc,
  });
  if(note) sideA.appendChild(note);
  const host = el('div','store-host');
  sideA.appendChild(host);
  recordHost = el('div','profile-side profile-side--b');
  body.appendChild(profileSides(sideA, recordHost, displayShelfFinish(S.shelfFinish, S.roomsFound), shelfWoodInfo(S.shelfWood).id,
    {liveSky: liveSkyOn(S.roomsFound, S.liveSky)}));
  mountSideControl();
  // everything a storefront needs for staff picks, ratings, notes and the
  // crate preview already lives on this device (Step A's local engine never
  // touched the network) — so the storefront shell shows up right away,
  // with only the genuinely server-shaped pieces (followers, friend
  // requests, digging from others, sharing now-spinning) gated behind a
  // configured + signed-in account. This is the WHOLE profile screen, one
  // continuous view in every state. GS8 follow-up (Ken: "the profile view
  // [should be] uniform whether signed in or out"): local-only and
  // not-yet-signed-in are now the exact same renderLocalStorefront() call
  // (its own `cta` argument is the only thing that varies between them),
  // so there's no longer a separate renderOpenStoreCard() to drift out of
  // sync. Signed-in (renderStorefront()) keeps the same
  // turntable/wall/shelves/records order and shares the one identity
  // header (storeAvatarButton()/appendNameEditor()); signing in only adds
  // the extra server-shaped pieces into that same view, never a second
  // "profile" section of its own. GS11 (Ken: "'the shelves' should replace
  // the 'records' menu on the profile"): the shelves cube grid is now the
  // one crate-browsing entry point here -- see storeShelvesSection()'s own
  // header for what replaced the old records-preview-grid section.
  // SO1 (docs/52_SOCIAL_OFF.md): with the social side off nothing is
  // published, so the server has no crate to show -- a signed-in profile
  // is the same local room as everyone else's, minus the sign-in card.
  if(!soc.enabled){
    renderLocalStorefront(host);
  } else if(!socialFeaturesOn()){
    renderLocalStorefront(host, soc.auth === 'ready' ? null : soc.auth);
  } else if(soc.auth === 'ready'){
    loadAndRenderStorefront(host);
  } else {
    renderLocalStorefront(host, soc.auth);
  }
}

// Local albumId -> social metadata, by way of the same pure adapter the
// vendored client builds internally — none of this touches the network.
function localStaffPicks(){
  // DB (not the repo.js interface) is what MizikiSocial.mizikiAdapter's own
  // signature expects — the one deliberate exception to "no DB calls
  // outside src/storage/," since the adapter is social-client code, not
  // this app's own storage access.
  const adapter = MizikiSocial.mizikiAdapter({S, DB, albumKey, trackTier, albumMetalFor});
  return MizikiSocial.getPins().map(albumId => {
    const info = adapter.albumInfo(albumId);
    if(!info) return null;
    const social = MizikiSocial.getAlbumSocial(albumId);
    return {release_id: albumId, title: info.title, artist: info.artist, quality_tier: info.tier,
      rating: social.rating, sleeve_note: social.note, note_anchor: social.noteAnchor, pin_rank: social.pinRank};
  }).filter(Boolean);
}

// GS8 follow-up: the one signed-out storefront, shown identically whether
// social is configured at all or not -- Ken: "the profile view [should be]
// uniform whether signed in or out." Used to be two near-duplicate
// functions (a "local preview" with no account configured, and a bare
// turntable + sign-in card once social was configured but not signed into)
// that drifted out of sync with each other and with the signed-in layout
// below. Now it's the one function, with `cta` the only thing that varies:
// null (social never configured) shows the quiet "local preview" note;
// 'signIn'/'needsProfile' (social configured, not signed in) shows the
// sign-in prompt in that same footer spot instead. Everything else --
// identity header, the editable @username row (S.profile.username, local
// regardless of sign-in state), turntable, wall, shelves, records -- is
// identical either way, same order the signed-in storefront
// (renderStorefront() below) uses for its own turntable/wall/shelves/records
// run.
function renderLocalStorefront(host, cta){
  host.innerHTML = '';
  updateHeaderPlate(S.profile.username || '');

  // FS7 (docs/25_FROM_SCRATCH.md point 3): the plate above (now in the
  // header -- UN12) already shows "{username}'s crate" (GS7 superseded
  // the old "Crate of {username}" wording) -- this input still sets that
  // same S.profile.username, just demoted out of the identity row's own
  // primary text (the display name takes that spot now) into a small
  // secondary line under the name, same "@handle" shape a social handle
  // gets once one exists.
  const userIn = document.createElement('input');
  userIn.className = 'store-username-input'; userIn.type = 'text'; userIn.placeholder = 'yourname'; userIn.maxLength = 30;
  userIn.setAttribute('aria-label','Your crate username');
  userIn.value = S.profile.username || '';
  userIn.addEventListener('change', ()=>{ S.profile.username = userIn.value.trim(); persistProfile(); renderLocalStorefront(host, cta); });

  const header = el('div','store-header');
  header.appendChild(storeAvatarButton());
  const idBox = el('div','store-id');
  appendNameEditor(idBox);
  const userRow = el('div','store-username-row');
  userRow.appendChild(el('span','store-username-at','@'));
  userRow.appendChild(userIn);
  idBox.appendChild(userRow);
  header.appendChild(idBox);
  const editBtn = el('button','store-edit-btn','Edit');
  editBtn.setAttribute('aria-label','Edit your crate username');
  editBtn.addEventListener('click', ()=>{ userIn.focus(); });
  header.appendChild(editBtn);
  host.appendChild(header);

  const picks = localStaffPicks();
  host.appendChild(storeWallSection(picks));
  host.appendChild(storeShelfUnitSection(shelfItemsFromCrate(crateFlatAlbumOrder(S.crateGroup)), picks.map(p => p.release_id), null));
  fillRecordSide({name: S.profile.username || formatDisplayName(S.profile.name) || 'Your crate', picks, extras: [storeListeningRow()]});

  if(cta){
    const needsProfile = cta === 'needsProfile';
    host.appendChild(signInCard(needsProfile));
  }
  // UN12 point 15: the plain "local preview" note this branch used to show
  // here is gone -- wirePrivacyLink() (profile/privacy-link.js, called
  // once per Profile-tab visit from screens.js's renderProfileHome) now
  // builds its replacement (a Privacy navRow + one muted line) right after
  // this same !soc.enabled state, so there's no empty gap left behind.
}

// The card itself, on the profile and on the Account page
// (profile/settings.js).
export function signInCard(needsProfile){
  const copy = signInCardCopy(needsProfile, socialFeaturesOn());
  const card = el('div','store-open-card');
  card.appendChild(el('h3', null, copy.title));
  card.appendChild(el('p', null, copy.body));
  const btn = el('button','cta', needsProfile ? 'Finish setup' : 'Sign in');
  btn.addEventListener('click', beginSocialSignIn);
  card.appendChild(btn);
  return card;
}

// The profile's sign-in card. SO1 (docs/52_SOCIAL_OFF.md): while the
// social side is off, signing in is for backup, so the card says that.
export function signInCardCopy(needsProfile, social){
  if(social) return needsProfile
    ? { title: 'Finish setting up your crate', body: 'Pick a handle to start your crate — friends will find you there.' }
    : { title: 'Add social features', body: 'Sign in to pin staff picks, see what friends are spinning, and share your crate.' };
  return needsProfile
    ? { title: 'Finish signing in', body: 'Pick a handle to finish signing in and start backing up your crate.' }
    : { title: 'Back up your crate', body: 'Sign in with your email to keep your listening, finds and settings safe, and to bring them to another phone.' };
}

async function loadAndRenderStorefront(host){
  host.innerHTML = '';
  host.appendChild(el('div','store-loading','Loading your crate…'));
  const bHost = recordHost;
  if(bHost){ bHost.innerHTML = ''; bHost.appendChild(el('div','store-loading','Loading your crate…')); }
  const failed = error => {
    const retry = ()=>loadAndRenderStorefront(host);
    renderStoreError(host, error, retry);
    if(bHost) renderStoreError(bHost, error, retry);
  };
  const me = await MizikiSocial.getMyProfile();
  if(!me.ok){ failed(me.error); return; }
  if(!me.profile){ renderLocalStorefront(host, 'needsProfile'); return; }
  const [full, reqs] = await Promise.all([
    MizikiSocial.loadProfile(me.profile.handle),
    MizikiSocial.listRequests()
  ]);
  if(!full.ok){ failed(full.error); return; }
  renderStorefront(host, full, (reqs.ok && reqs.requests) || []);
}

// ST6 (docs/32_SHELF_AND_TURNTABLES.md point 2): "the client writes them
// when S.shelfFinish/S.turntable change (signed in only)." Exported so
// shelf-finish-sheet.js/turntable-sheet.js (where the only two picks
// actually happen) can call it right after their own local S.*/queueSave()
// write, without either sheet needing its own MizikiSocial.status() gate
// -- fire-and-forget, same as this file's cycleStoreVisibility() above:
// a failed/offline push leaves the local choice intact (it just stays
// unpublished until the next successful pick or sign-in), never blocks
// the sheet's own instant-apply UI.
export function pushShelfChoice(patch){
  if(typeof MizikiSocial === 'undefined') return;
  const soc = MizikiSocial.status();
  if(!soc.enabled || soc.auth !== 'ready') return;
  if(!socialFeaturesOn()) return;   // SO1: room choices stay on the device
  MizikiSocial.updateProfile(patch);
}

async function cycleStoreVisibility(profile, host){
  const order = ['private','friends','public'];
  const next = order[(order.indexOf(profile.visibility) + 1) % order.length];
  const r = await MizikiSocial.updateProfile({visibility: next});
  if(r.ok) loadAndRenderStorefront(host);
}

// ST2: storeNowSpinningCard() is removed -- the shelf unit's own caption
// (shelfUnitTurntableInfo() above) now shows what's spinning, and the
// "Share what you're spinning" setting it also carried already has its
// own home on the Privacy screen (src/profile/privacy.js), unchanged.

// WS1 (docs/33_WALL_AND_LABELS.md), superseding GS8 (docs/30_GROOVES_AND_
// SHELF.md point 2): "On the wall" -- your pins (storeLedge() below).
// Since PS2 (docs/50_PROFILE_SIDES.md) the wall is flat: the pins sit on
// the room with a soft shadow above one flat rail, and the room colour
// comes from the one `data-finish` attribute
// set on the section itself (--room-* custom properties, 18-storefront.
// css). The hand-lettered captions are gone (decision 8), and since PS3
// the found pressings live on side B. `picks` is
// the caller's own pin-rank-ordered staffPicks list (localStaffPicks()
// or full.staffPicks) -- only picks[0..2] stand on the wall; picks[3]/[4]
// are drawn face-out on the shelves instead (storeShelvesSection() below).
//
// PS4: a friend's crate draws the same wall from their picks. `opts.finish`
// is their room colour (friendRoomColour()), `opts.fillCover` draws a
// pick's cover (a friend's art never reaches this device, so noArtCover()
// stands in), and `opts.onTapPick` opens the record sheet.
export function storeWallSection(picks, opts = {}){
  const section = el('div','store-section store-wall');
  section.setAttribute('data-finish', opts.finish || displayShelfFinish(S.shelfFinish, S.roomsFound));
  const head = el('div','store-section-head');
  head.appendChild(el('h2', 'p-label', 'On the wall'));
  head.appendChild(wallLamp());
  section.appendChild(head);
  if(picks.length){
    section.appendChild(storeLedge(picks.slice(0, 3), opts));
  } else {
    section.appendChild(el('p','store-loading','Pin a record to put it on the wall.'));
  }
  // PS3: the found pressings moved to side B's inner sleeve
  // (recordSleeveItems() below).
  section.appendChild(wallLight());
  return section;
}

// The wall lamp (profile room, idea 4): since PS6 the Dec 17 sketch's
// pendant at the end of the wall's heading -- a cord, a dome shade in the
// room's darker shape colour and a warm bulb that is always on.
export function wallLamp(){
  const lamp = el('span', 'store-wall-lamp');
  lamp.setAttribute('aria-hidden', 'true');
  ['cord', 'shade', 'bulb'].forEach(part => lamp.appendChild(el('span', 'store-wall-lamp-' + part)));
  return lamp;
}

// The lamp's warm glow across the wall, on top of it and never in the way
// of a tap. It is always lit (PS6); 18-storefront.css makes it fuller at
// dusk and night from <html>'s data-day-phase, written by player/clock.js.
export function wallLight(){
  const light = el('div', 'store-wall-light');
  light.setAttribute('aria-hidden', 'true');
  light.appendChild(el('span', 'store-wall-light-glow'));
  return light;
}

// The pins: up to three covers sitting flat on the room with a soft
// shadow, above one flat rail in the room's shape colour (PS2, replacing
// the tilted covers on a wooden ledge). Pin 1 keeps the "must hear"
// sticker. Empty pins (fewer than 3 picks) just leave the ledge bare --
// no placeholders, per docs/24_QUIET_COUNTS.md.
function storeLedge(picks, { fillCover, onTapPick } = {}){
  const ledge = el('div','store-wall-ledge');
  const pins = el('div','store-ledge-pins');
  picks.forEach((pick, i) => {
    const pin = el('div','store-ledge-pin');
    const cover = el('div','store-ledge-cover');
    if(fillCover) fillCover(cover, pick);
    else fillOwnCover(cover, pick.release_id, pick.title, pick.artist, localAlbumArt(pick.title, pick.artist));
    pin.appendChild(cover);
    if(onTapPick){
      pin.setAttribute('role', 'button');
      pin.setAttribute('tabindex', '0');
      pin.setAttribute('aria-label', pick.title);
      pin.addEventListener('click', ()=> onTapPick(pick, i));
      pin.addEventListener('keydown', ev => {
        if(ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); onTapPick(pick, i); }
      });
    }
    if(i === 0) pin.appendChild(el('span','store-ledge-sticker','must hear'));
    pins.appendChild(pin);
  });
  ledge.appendChild(pins);
  ledge.appendChild(el('div','store-wall-rail'));
  // names sit below the rail, clear of it (WS1 point 1).
  const names = el('div','store-ledge-names');
  picks.forEach(pick => names.appendChild(el('span','store-ledge-name', pick.title)));
  ledge.appendChild(names);
  return ledge;
}

// BD14c (docs/38_BEFORE_THE_DOMAIN.md): one of your own records
// (`albumId` is a local albumId, not a friend's record) with no art of its
// own gets the same house sleeve as the Records screen -- plain, since its
// title already shows beside it wherever it's drawn. A friend's record
// keeps noArtCover() elsewhere, untouched.
function fillOwnCover(cover, albumId, title, artist, art){
  if(art){ const im = document.createElement('img'); im.src = art; im.alt = ''; cover.appendChild(im); return cover; }
  const t = albumId ? albumPressingTrack(albumId) : null;
  const pressingDef = t ? getVariantDef(selectVariant(t).variant) : null;
  cover.appendChild(buildHouseSleeve(houseSleeveKind(artist, title, pressingDef), { pressingDef, plain: true }));
  return cover;
}

// The last pressings or metals found (UN14, docs/36_UNIFORMITY.md): the
// list side B's inner sleeve draws (PS3, docs/50_PROFILE_SIDES.md).
export function wallFoundList(collection, achievements){
  return [
    ...Object.values(collection).map(rec => ({rec, kind:'pressing', date: rec.discoveredAt})),
    ...achievements.map(rec => ({rec, kind:'metal', date: rec.updatedAt})),
  ].sort((a, b) => b.date - a.date).slice(0, 3);
}

// Pure: the mono readout under a wall frame. UN14 point 3 — no phase
// saved (older finds) means just the date, never a leading "· " dangling
// off a blank phase word.
export function wallFoundCaption(kind, phase, date){
  if(kind === 'metal') return 'METAL · ' + wallMonth(date);
  const phaseLabel = PHASE_CAPS[phase];
  return phaseLabel ? phaseLabel + ' · ' + wallDayMonth(date) : wallDayMonth(date);
}

// PS3 (docs/50_PROFILE_SIDES.md decision 9): side B's cover. Your first
// four wall picks, then your most played albums for any gap, never the
// same record twice. PS7: only records with artwork go on the cover (the
// sketch's collage is real sleeves, and a house sleeve read as an orange
// tile there), so a pick with no art stays on the wall and the next record
// takes its place; fewer than four leaves the rest of the grid in the
// room colour. Nothing with art leaves an empty list, which
// renderRecordSide() draws as a plain sleeve with your name. `artOf(item)`
// finds an item's art (localAlbumArt() on the device); pure otherwise.
export function recordCoverAlbums(picks, played, artOf = item => item.art){
  const out = [];
  const seen = new Set();
  const offer = item => {
    if(out.length >= 4 || seen.has(item.albumId)) return;
    const art = artOf(item);
    if(!art) return;
    seen.add(item.albumId);
    out.push({...item, art});
  };
  (picks || []).forEach(p => offer({albumId: p.release_id, title: p.title, artist: p.artist, art: null}));
  (played || []).forEach(a => offer({albumId: a.albumId, title: a.display.name, artist: a.display.artist, art: a.display.art}));
  return out;
}

function recordCoverNode(item){
  const cover = el('div','record-front-sleeve');
  cover.setAttribute('aria-label', item.title);
  const im = document.createElement('img');
  im.src = item.art;
  im.alt = '';
  cover.appendChild(im);
  return cover;
}

// "14 records · 3 pressings" -- the pressings part only once one is found.
function recordCounts(){
  const nRecords = libraryRecords().length;
  const nPressings = Object.keys(S.collection).length;
  const parts = [recordsCountLine(nRecords)];
  if(nPressings) parts.push(nPressings + (nPressings === 1 ? ' pressing' : ' pressings'));
  return parts.join(' · ');
}

function recordSleeveItems(){
  return wallFoundList(S.collection, achievementsList()).map(({rec, kind, date}) => {
    const disc = el('div','store-pressing-disc');
    const discBg = kind === 'metal' ? metalDisc(rec) : pressingDisc(rec);
    disc.style.background = discBg;
    disc.setAttribute('aria-label', rec.name);
    // WS2: zoetropes keep their own artwork (variantBackground()'s only
    // `url(...)` case, record-art/tiers.js) -- no label on top of it.
    disc.appendChild(el('span','paper-label-sm')); // LH1: every disc, zoetropes too
    return {disc, title: rec.name, sub: wallFoundCaption(kind, rec.phase, date)};
  });
}

// Fills side B (recordHost, set by renderStorefrontSection()) for your own
// profile, signed in or not: the cover, your four most played tracks, the
// inner sleeve with today's pressings row under it, then `extras` (the
// Listening row last, and the digging list above it when signed in).
function fillRecordSide({name, picks, extras}){
  if(!recordHost) return;
  recordHost.innerHTML = '';
  const tracks = topTracks(4);
  recordHost.appendChild(renderRecordSide({
    name,
    counts: recordCounts(),
    covers: recordCoverAlbums(picks, topAlbums(8), item => item.art || localAlbumArt(item.title, item.artist)).map(recordCoverNode),
    list: {
      title: 'Side B',
      onAll: ()=>{ S.profileView.screen = 'topSongs'; renderProfile(); },
      rows: tracks.map(t => ({title: t.title, sub: t.artist, count: t.count + (t.count === 1 ? ' play' : ' plays')})),
      empty: 'Nothing played yet.',
    },
    sleeve: {
      title: 'Inner sleeve',
      items: recordSleeveItems(),
      empty: 'Play an album start to finish…',
      footer: storePressingsTeaserRow(()=> openRecords('pressings')),
    },
    extras,
  }));
}

// ST2 (docs/32_SHELF_AND_TURNTABLES.md point 2): "this absorbs plan 30's
// 'On the turntable' row: one caption line above the shelves remains."
// Replaces GS8 point 3's storeTurntableSection() (removed) — follows the
// player (current(), src/state.js) when something's loaded this session,
// falling back to the last album ever spun (mostRecentlySpunAlbum(),
// same source storeLastSpunRow() used) so the turntable/sleeve-stand/
// caption still show something after a fresh launch. null fields mean
// "nothing on" (ST2 point 3: empty library, or nothing ever played) —
// renderShelfUnit() reads hasRecord/sleeveArt as the "stand empty, no
// stand" signal.
function shelfUnitTurntableInfo(){
  const t = current();
  if(t){
    const playing = !!S.playing;
    const album = t.tags.album || '';
    const title = t.tags.title || '';
    // ST5 (docs/32_SHELF_AND_TURNTABLES.md point 2): the exact same live
    // rate/format the main player's own platter already tracks (player/
    // clock.js's currentBaseRpm()/S.platterRate — already bakes in
    // Sundown's Slowed-vs-Keep-pitch rule), just read once per render
    // rather than every frame, since the shelf's own spin is a plain CSS
    // animation (ST5 point 5's "one CSS animation"), not a second rAF loop.
    const rpm = (S.recordFormat && S.recordFormat.speed) || RPM_33;
    const turnSeconds = 60 / (rpm * (S.platterRate || 1));
    // ST5 follow-up (Ken, 2026-11-07): the shelf turntable's own record
    // must show the album's actual pressing -- the same shared
    // discLook().bg every other disc-showing surface (the full player's
    // #disc, the gatefold's sleeve-pocket disc, the gatefold-to-player
    // hand-off ghost) already paints with, not a plain album-art image.
    const discBg = pressingBgFor(t);
    return {
      hasRecord: true, art: discBg, spinning: playing, turnSeconds,
      arm: liveArm(t, playing),
      sleeveArt: t.art, sleeveName: album,
      caption: playing ? 'Now spinning: ' + album + ' · ' + title : 'On the turntable: ' + album + ' · paused',
      tapLabel: 'Open the player' + (album ? ': ' + album : ''),
    };
  }
  const spun = mostRecentlySpunAlbum();
  const none = {hasRecord: false, art: null, spinning: false, arm: {state: 'rest', p: 0, remainSec: 0}, sleeveArt: null, sleeveName: null, caption: null};
  if(!spun) return none;
  const adapter = MizikiSocial.mizikiAdapter({S, DB, albumKey, trackTier, albumMetalFor});
  const info = adapter.albumInfo(spun.albumId);
  if(!info) return none;
  const art = localAlbumArt(info.title, info.artist);
  // Same pressing-look resolution as the playing branch above, off
  // whatever track of this album is still in the library (it may well be
  // a different physical file than whatever was last spun, but it's the
  // same pressing either way -- albumPressingTrack()'s own "one pressing
  // per album" rule, record-art/tiers.js).
  const repTrack = albumPressingTrack(spun.albumId);
  const discBg = repTrack ? pressingBgFor(repTrack) : null;
  return {
    hasRecord: true, art: discBg, spinning: false, arm: {state: 'rest', p: 0, remainSec: 0}, sleeveArt: art, sleeveName: info.title,
    caption: 'On the turntable: ' + info.title + ' · paused',
    albumId: spun.albumId, tapLabel: 'Open ' + (info.title || 'this album') + ' in your records',
  };
}

// The live tonearm (turntable.js's setTurntableArm()): down while the
// record plays, lifted where it stopped while paused, and how far it is
// across this side -- the side the playing track is on (recordSides(),
// Sides on or off, the same grouping the dead-wax etching measures), or
// the whole record when it doesn't split. `remainSec` is real seconds
// left on the side at the current rate, so the arm can creep to the
// run-out on its own.
function liveArm(t, playing){
  const i = S.index;
  let idx = null;
  try{
    const splits = recordSides(t, i, true);
    const side = splits && splits.find(s => s.idx.includes(i));
    idx = side ? side.idx : recordTracks(t, i);
  }catch(_e){ idx = null; }
  if(!idx || !idx.includes(i)) idx = [i];
  let before = 0, total = 0;
  idx.forEach(k => {
    if(k === i) before = total;
    total += (S.tracks[k] && S.tracks[k].duration) || 0;
  });
  // S.pos is kept current by the clock's own tick while playing
  const pos = S.pos || 0;
  const done = before + Math.min(pos, (t.duration || 0));
  const p = total > 0 ? Math.min(1, done / total) : 0;
  const rate = (S.anchor && S.anchor.rate) || 1;
  return {state: playing ? 'down' : 'lifted', p, remainSec: Math.max(0, (total - done) / rate)};
}

// Keeps the profile's own shelf turntable in step with playback without a
// re-render: shell/mini-player.js announces every play, pause, stop and
// track change ('miziki-playback'), and this moves the arm and starts or
// stops the record's turn on whatever home shelf is on screen.
function syncShelfTurntable(){
  const tt = document.querySelector('.store-shelf-unit-section .tt[data-model]');
  if(!tt) return;
  const info = shelfUnitTurntableInfo();
  if(!info.hasRecord) return;
  tt.classList.toggle('tt-paused', !info.spinning);
  if(info.turnSeconds) tt.style.setProperty('--tt-turn-dur', info.turnSeconds + 's');
  setTurntableArm(tt, info.arm);
  // the tap targets' labels follow what's on (the tap itself reads
  // current() at tap time, so it never needs rewiring)
  if(info.tapLabel) document.querySelectorAll('.store-shelf-unit-section .shelf-unit-tap').forEach(n => n.setAttribute('aria-label', info.tapLabel));
}
if(typeof document !== 'undefined') document.addEventListener('miziki-playback', syncShelfTurntable);

// discLook() can throw for a track missing fields a never-played, oddly-
// tagged file might lack (format/tier lookups it assumes are already
// resolved) -- caught the same defensive way record-art/peek.js's own
// peekBackgroundFor() already guards the identical call, so a resolution
// miss falls back to no background (renderTurntable()'s plain generic
// disc) rather than breaking the whole shelf unit's render.
function pressingBgFor(t){
  try{ return discLook(t, undefined, 'small').bg; }catch(_e){ return null; }
}

// ST2 point 2-4: the one rendered shelf unit, replacing both
// storeTurntableSection() and storeShelvesSection()'s own maxCubes preview
// for this file's two profile-home call sites (friend-store.js's own
// unbounded "browse all" crate grid keeps calling storeShelvesSection()
// below, untouched). `pinIds` is the same pin-rank-ordered id list
// storeWallSection() takes -- only ranks 4-5 (pinIds[3]/[4]) draw face-out
// here, same as storeShelvesSection() always did.
function storeShelfUnitSection(items, pinIds, onTapAlbum){
  const section = el('div','store-section store-shelf-unit-section');
  const head = el('div','store-shelf-head');
  head.appendChild(el('h2', 'p-label', 'The shelves'));
  const faceOutIds = (pinIds || []).slice(3, 5);
  const bays = shelfBays(shelfUnitCubes(items, faceOutIds));
  if(bays.length > 1){
    const browseAll = el('button','store-chev-link','Browse all ›');
    browseAll.addEventListener('click', ()=> openRecords('all'));
    head.appendChild(browseAll);
  }
  section.appendChild(head);
  const info = shelfUnitTurntableInfo();
  if(!items.length && !info.hasRecord){
    section.appendChild(el('p','store-loading','Nothing in the crate yet.'));
    return section;
  }
  if(info.caption) section.appendChild(el('span','store-shelf-caption', info.caption));
  const finish = displayShelfFinish(S.shelfFinish, S.roomsFound);
  const tapAlbum = id => shelfAlbumTap(id, onTapAlbum);
  const first = renderShelfUnit({
    items, faceOutIds, onTapAlbum: tapAlbum, cubes: bays[0] || [],
    model: displayTurntable(S.turntable, S.turntablesFound),
    turntableInfo: {hasRecord: info.hasRecord, art: info.art, spinning: info.spinning, turnSeconds: info.turnSeconds, arm: info.arm, tapLabel: info.tapLabel},
    sleeveArt: info.sleeveArt, sleeveName: info.sleeveName,
    finish,
    onTapTurntable: () => shelfTurntableTap(onTapAlbum),
  });
  if(bays.length > 1) section.appendChild(wholeLibraryShelf(bays, first, {onTapAlbum: tapAlbum, finish}, items.length));
  else section.appendChild(first);
  hintTurntableTap(section);
  return section;
}

// The whole library on the shelves (profile room, idea 3): one shelf unit
// ("bay") for every SHELF_UNIT_CUBES cubes, side by side in a row you
// swipe through, the first with the turntable on top and every other one
// with a brass plate naming its range ("E – J"). A row of jump buttons
// under it goes straight to a bay. Swiping is the browser's own scroll
// with snapping, so nothing here tracks a finger. Only the bays near the
// one in view are drawn -- a big library would otherwise load every
// cover on the profile at once -- and each keeps its own size until then.
function wholeLibraryShelf(bays, firstUnit, unitOpts, albumCount){
  const wrap = el('div', 'shelf-library');
  wrap.appendChild(el('span', 'store-shelf-count', albumCount + ' albums · swipe for the rest'));
  const row = el('div', 'shelf-bays');
  const labels = bays.map(shelfBayLabel);
  const bayEls = [];
  const drawn = new Set([0]);
  const draw = i => {
    if(drawn.has(i)) return;
    drawn.add(i);
    const bay = bayEls[i];
    bay.textContent = '';
    bay.style.removeProperty('--bay-aspect');
    bay.classList.remove('shelf-bay--waiting');
    bay.appendChild(renderShelfUnit({cubes: bays[i], items: [], faceOutIds: [], onTapAlbum: unitOpts.onTapAlbum,
      finish: unitOpts.finish, plaque: labels[i] || ''}));
  };
  bays.forEach((_cubes, i) => {
    const bay = el('div', 'shelf-bay');
    bay.setAttribute('role', 'group');
    bay.setAttribute('aria-label', labels[i] ? 'Albums ' + labels[i] : 'Shelf ' + (i + 1));
    if(i === 0) bay.appendChild(firstUnit);
    else {
      bay.classList.add('shelf-bay--waiting');
      bay.style.setProperty('--bay-aspect', shelfBayAspect(bays[i].length));
    }
    bayEls.push(bay);
    row.appendChild(bay);
  });
  wrap.appendChild(row);

  const jumps = el('div', 'shelf-jumps');
  const buttons = labels.map((label, i) => {
    const b = el('button', 'shelf-jump', label || String(i + 1));
    b.setAttribute('aria-label', 'Jump to ' + (label ? 'albums ' + label : 'shelf ' + (i + 1)));
    b.addEventListener('click', () => {
      draw(i);
      row.scrollTo({left: i * row.clientWidth}); // smooth unless reduced motion (CSS)
    });
    jumps.appendChild(b);
    return b;
  });
  wrap.appendChild(jumps);

  let current = -1;
  const mark = i => {
    if(i === current) return;
    current = i;
    buttons.forEach((b, k) => {
      b.classList.toggle('on', k === i);
      b.setAttribute('aria-pressed', k === i ? 'true' : 'false');
    });
    // keep the pressed jump button in view when there are more than fit
    // (sideways only -- never moves the page itself)
    const b = buttons[i];
    if(b && jumps.scrollWidth > jumps.clientWidth){
      const left = b.offsetLeft, right = left + b.offsetWidth;
      if(left < jumps.scrollLeft || right > jumps.scrollLeft + jumps.clientWidth){
        jumps.scrollLeft = left - (jumps.clientWidth - b.offsetWidth) / 2;
      }
    }
  };
  mark(0);
  row.addEventListener('scroll', () => {
    const w = row.clientWidth || 1;
    const i = Math.max(0, Math.min(bays.length - 1, Math.round(row.scrollLeft / w)));
    mark(i);
    draw(i);
    if(i + 1 < bays.length) draw(i + 1);
  }, {passive: true});

  if(typeof IntersectionObserver === 'function'){
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if(e.isIntersecting){ const i = bayEls.indexOf(e.target); if(i >= 0){ draw(i); io.unobserve(e.target); } } });
    }, {root: row, rootMargin: '0px 100% 0px 100%'});
    bayEls.forEach((b, i) => { if(i > 0) io.observe(b); });
  } else {
    // no observer (an old browser, or node:test): just draw the next one
    if(bays.length > 1) draw(1);
  }
  return wrap;
}

// Tapping the home shelf's turntable or its sleeve stand: the record
// that's on opens in the full player (the same morph as tapping the
// mini-player, shell/player-overlay.js's openPlayer()). After a fresh
// launch nothing is loaded yet -- the deck only shows the album last
// spun -- so the tap opens that album in your records, the same place
// tapping it on the shelf goes, one tap from spinning it.
function shelfTurntableTap(onTapAlbum){
  if(current()) return openPlayer();
  const info = shelfUnitTurntableInfo();
  if(info.albumId) shelfAlbumTap(info.albumId, onTapAlbum);
}

// A soft outline that glows twice around the deck, once per launch, the
// first time the shelf shows with a record on -- just enough to say the
// turntable can be tapped. Nothing is saved: it simply doesn't repeat
// until the app is opened again.
let turntableHintShown = false;
function hintTurntableTap(section){
  if(turntableHintShown || !current()) return;
  const holder = section.querySelector && section.querySelector('.shelf-unit-tt-holder.shelf-unit-tap');
  if(!holder) return;
  turntableHintShown = true;
  holder.classList.add('shelf-unit-tap--hint');
}

// ST3 (docs/32_SHELF_AND_TURNTABLES.md): the Shelf finish sheet's own live
// preview (src/profile/shelf-finish-sheet.js) wants the same real crate/
// turntable data the home unit renders, just with its own finish/model
// overrides -- exported rather than duplicated so both stay in sync with
// whatever the crate actually holds. Always reads the local crate (not a
// friend's), since the sheet only ever edits this account's own finish.
export function shelfUnitRenderProps(){
  const items = shelfItemsFromCrate(crateFlatAlbumOrder(S.crateGroup));
  const faceOutIds = localStaffPicks().map(p => p.release_id).slice(3, 5);
  const info = shelfUnitTurntableInfo();
  return {
    items, faceOutIds,
    turntableInfo: {hasRecord: info.hasRecord, art: info.art, spinning: info.spinning, turnSeconds: info.turnSeconds, arm: info.arm},
    sleeveArt: info.sleeveArt, sleeveName: info.sleeveName,
  };
}

// GS8 point 4-5: "a cube-shelving view of your crate (2 columns), records
// spines-out by the crate's current order; pins 4-5 face-out... A friend's
// crate: same layout." The one shared shelf component, reused by both
// this file's own profile (fed crateFlatAlbumOrder()'s local, idx-based
// items) and a friend's (social/screens/friend-store.js's own
// MizikiSocial.crate() rows, which carry no idx into S.tracks at all) --
// so `items` is each caller's own small, already-resolved {id, name,
// artist, art} list, never either source's own richer shape. `pinIds` is
// the same pin-rank-ordered id list storeWallSection() takes (only ranks
// 4-5, i.e. pinIds[3]/[4], are drawn face-out here -- 1-3 already hang on
// the wall). `onTapAlbum`, when given, replaces the default "open the
// library crate at that spot" tap with the caller's own (a friend's shelf
// opens the record sheet instead).
// GS11 (docs/30_GROOVES_AND_SHELF.md, Ken: "the shelves should replace the
// records menu on the profile... limited to 6 shelves and when a user
// clicks browse all it then shows all the records they own"): `opts.
// maxCubes`, when given, caps how many cube rows this draws and appends a
// "Browse all" button calling `opts.onBrowseAll` once there's more than
// that to show -- used by this file's own two profile-home call sites
// only; friend-store.js's call (no opts) is untouched, since it already
// has its own paged "Browse all N records" button outside this function.
// The same capacity as shelf-unit.js's own shelf unit (CO5 took it from
// 10 to 7; Shelf spines, docs/37_COLOUR.md, made it 9).
const SHELF_CUBE_CAPACITY = CUBE_CAPACITY, SHELF_FACE_WIDTH = 3;
export function storeShelvesSection(items, pinIds, onTapAlbum, opts = {}){
  const faceOut = new Set((pinIds || []).slice(3, 5));
  const section = el('div','store-section store-shelves');
  const head = el('div','store-section-head');
  head.appendChild(el('h2', 'p-label', 'The shelves'));
  section.appendChild(head);
  if(!items.length){
    section.appendChild(el('p','store-loading','Nothing in the crate yet.'));
    return section;
  }
  const cubes = [];
  let cube = el('div','cube'), used = 0;
  const pushCube = ()=>{ cubes.push(cube); cube = el('div','cube'); used = 0; };
  items.forEach(item => {
    const isFace = faceOut.has(item.id);
    const width = isFace ? SHELF_FACE_WIDTH : 1;
    if(used && used + width > SHELF_CUBE_CAPACITY) pushCube();
    cube.appendChild(isFace ? shelfFaceCover(item, onTapAlbum, opts.stickers) : shelfSpine(item, onTapAlbum));
    used += width;
  });
  if(used) pushCube();
  const truncated = opts.maxCubes && cubes.length > opts.maxCubes;
  const shown = truncated ? cubes.slice(0, opts.maxCubes) : cubes;
  const grid = el('div','shelf-grid');
  shown.forEach(c => grid.appendChild(c));
  if(!truncated && grid.childElementCount % 2 === 1){
    const empty = el('div','cube cube-empty');
    empty.appendChild(el('span','cube-empty-label','room to grow'));
    grid.appendChild(empty);
  }
  section.appendChild(grid);
  if(truncated && opts.onBrowseAll){
    const browseAll = el('button','cta ghost store-shelves-browse-all','Browse all');
    browseAll.addEventListener('click', opts.onBrowseAll);
    section.appendChild(browseAll);
  }
  return section;
}

function shelfAlbumTap(albumId, onTapAlbum){
  if(onTapAlbum) return onTapAlbum(albumId);
  openAlbumInCrate(albumId);
}

// Opens the Library on the crate, moved to this record's place in it (the
// crate's one-shot pendingJumpAlbum). A shelf tap does this, and since
// RT2 (docs/61_PROFILE_SCREENS.md) so does a record on the Records
// screen's Pressings tab.
export function openAlbumInCrate(albumId){
  libClear(); // LN1: the crate starts a fresh trail
  S.view.mode = 'crate'; S.view.group = null; S.view.artistAlbum = null; S.view.playlist = null;
  S.view.person = null; S.view.crateLooseIdx = null; S.view.picking = false;
  S.crate.pendingJumpAlbum = albumId;
  showRoute('library');
  renderTracks();
}

// GS11 (Ken: "cover art should be rendered for the shelves as well"): a
// spine is only 10px wide (18-storefront.css's own .sp), too narrow for
// its cover to read as a picture, but cropped-and-stretched real art still
// reads as that record's own color rather than an arbitrary per-id hash --
// falls back to the old hashed label color only for an item with no art at
// all (a friend's crate row this device has no local file for).
function shelfSpine(item, onTapAlbum){
  const sp = el('button','sp');
  // Quoted, not a bare url(...) -- a real track's art is always a simple
  // blob: URL with nothing CSS would choke on, but an unquoted value still
  // breaks (silently, same failure shape as grooves.js's own CSS-stops
  // bug, PR #346) the moment any art URL ever contains a "(" or ")".
  if(item.art) sp.style.backgroundImage = 'url("' + item.art + '")';
  else sp.style.background = MizikiSocial.labelColor(item.id);
  sp.setAttribute('aria-label', item.name + (item.artist ? ', ' + item.artist : ''));
  sp.addEventListener('click', ()=> shelfAlbumTap(item.id, onTapAlbum));
  return sp;
}

// CC3 (docs/34_CARE_AND_CONTROL.md): `stickers` -- a {releaseId: owners}
// map -- only ever passed by friend-store.js's own "Browse all" grid
// (storeShelvesSection's one other caller, the local profile home, never
// has one: every item there is already owned). Same face-only reasoning
// as shelf-unit.js's own cubeFace().
function shelfFaceCover(item, onTapAlbum, stickers){
  const face = el('button','shelf-face');
  if(item.art){ const im = document.createElement('img'); im.src = item.art; im.alt = ''; face.appendChild(im); }
  face.setAttribute('aria-label', item.name + (item.artist ? ', ' + item.artist : ''));
  face.addEventListener('click', ()=> shelfAlbumTap(item.id, onTapAlbum));
  if(stickers){
    const badge = stickerBadge(item.id, stickers[item.id]);
    if(badge) face.appendChild(badge);
  }
  return face;
}

// GS8 point 4: crateFlatAlbumOrder()'s own item shape (albumId/idx/album/
// artist, see crate/model.js) resolved down to storeShelvesSection()'s
// generic {id, name, artist, art} -- kept here rather than inside
// storeShelvesSection so a friend's shelf (which resolves its own items
// from social/screens/friend-store.js's MizikiSocial.crate() rows instead)
// never has to know this file's crate-model-specific shape at all.
// UN15 point 1: crateFlatAlbumOrder() walks the crate's sections in a row
// (A-Z, New arrivals, In rotation), so an album that belongs to more than
// one section -- any album newly added, or any that's currently spinning
// -- appears once per section. dedupeCrateItems() (shelf-unit.js) drops the
// repeats by albumId, keeping the first appearance, so the shelf draws one
// spine per album rather than one per section membership -- split out
// there, pure, rather than inline here, so it's unit-testable without this
// file's own DOM/state-heavy import web.
// What a whole-library shelf bay's letter plaque goes by: the crate's own
// current sort (S.crateGroup) -- an artist's letter for A-Z, the decade
// for Decade, the genre for Genre.
function shelfBayKey(it){
  if(S.crateGroup === 'decade'){ const k = decadeKeyFor(it.year); return k === 'undated' ? 'Undated' : k; }
  if(S.crateGroup === 'genre') return it.genreGroup || it.genre || 'Unsorted';
  return crateLetterFor(it.artist);
}

function shelfItemsFromCrate(crateItems){
  return dedupeCrateItems(crateItems).map(it => {
    // UN15 point 2's spine-height-by-format reuses the same format
    // resolution the launch ceremony and the per-album edit sheet already
    // call -- albumFormatFor() takes the album's own override
    // (S.albumFormat), same as every other caller of it.
    const override = (S.albumFormat && S.albumFormat[it.albumId]) || 'auto';
    const format = albumFormatFor(it.idx, S.tracks, override);
    return {id: it.albumId, name: it.album, artist: it.artist,
      art: thumbURL['album:' + it.albumId] || (S.tracks[it.idx[0]] || {}).art || null,
      format: format ? format.size : null, bayKey: shelfBayKey(it), wear: shelfSpineWear(it.albumId)};
  });
}

// Worn spines (profile room, idea 5): an album's RW7 wear stage
// (docs/23_RHYTHM_AND_WEAR.md) for its spine on the shelf -- the same
// stage, from the same full plays and age, that its sleeve shows in the
// crate, so the most-played records look it. Show wear off (Settings)
// keeps every spine new, the same as everywhere else.
export function shelfSpineWear(albumId){
  if(S.showWear === false) return 'new';
  return wearStage((S.sessionCounts || {})[albumId], (S.albumFirstPlayed || {})[albumId], Date.now());
}

function storeDiggingSection(full, host){
  // D7: the one modifier class this step adds, since store-section alone
  // (shared with the wall/shelves sections) gives
  // src/styles/23-desktop.css's own two-column grid no way to place this
  // one section differently from its siblings — "digging list" goes in
  // the left column, per the mockup's own mapping; the other two stay
  // full width.
  const section = el('div','store-section store-section-digging');
  const head = el('div','store-section-head');
  head.appendChild(el('h2', null, 'Digging list'));
  head.appendChild(storeSwitch('Show digging list on my crate', full.profile.show_digging_list !== false,
    on => MizikiSocial.updateProfile({showDiggingList: on})));
  section.appendChild(head);
  if(!full.digging.length){
    section.appendChild(el('p','store-loading','Nothing in your digging list yet.'));
    return section;
  }
  full.digging.forEach(item => {
    const row = el('div','store-dig-row');
    row.appendChild(el('div','store-dig-cover'));
    const text = el('div','store-dig-text');
    text.appendChild(el('b', null, item.title));
    text.appendChild(el('em', null, item.artist));
    text.appendChild(el('small', null, item.source_handle ? 'Spotted in @' + item.source_handle + '’s crate' : 'Added by you'));
    row.appendChild(text);
    const rm = document.createElement('button');
    rm.type = 'button'; rm.className = 'store-dig-remove'; rm.textContent = '−';
    rm.setAttribute('aria-label','Remove ' + item.title + ' from digging list');
    rm.addEventListener('click', async ()=>{ await MizikiSocial.removeFromDigging(item.release_id); loadAndRenderStorefront(host); });
    row.appendChild(rm);
    section.appendChild(row);
  });
  return section;
}

function renderStorefront(host, full, requests){
  host.innerHTML = '';
  updateHeaderPlate(full.profile.handle);
  const header = el('div','store-header');
  header.appendChild(storeAvatarButton());
  // FS7 (docs/25_FROM_SCRATCH.md point 3): "display name Archivo 20/600,
  // then your own short line (bio/name field) in --muted — nothing when
  // it's empty." The @handle moves out of this primary spot -- the plate
  // above (now in the header -- UN12) already shows "{handle}'s crate"
  // (GS7), so repeating it here would be the second big heading this
  // redesign's "one in one out" rule keeps dropping; it gets the same
  // small "@handle" secondary line the local-only state's own username
  // now does, right under the name (UN12 point 3).
  const idBox = el('div','store-id');
  idBox.appendChild(el('div','store-name', full.profile.display_name || full.profile.handle));
  const handleRow = el('div','store-username-row');
  handleRow.appendChild(el('span','store-username-at','@'));
  handleRow.appendChild(el('span', null, full.profile.handle));
  idBox.appendChild(handleRow);
  if(full.profile.bio) idBox.appendChild(el('p','store-bio', full.profile.bio));
  header.appendChild(idBox);
  // DA3: the signed-in storefront's own gear (which jumped straight to
  // Account) is gone — the new universal Settings button
  // renderStorefrontSection() now adds at the top of every profile-home
  // state covers this, one tap further (Settings -> Account). The header's
  // own Edit button (added alongside the mockup-matching restyle) is a
  // second, closer-at-hand way to the same screen.
  const editBtn = el('button','store-edit-btn','Edit');
  editBtn.setAttribute('aria-label','Edit your profile');
  editBtn.addEventListener('click', ()=>{ S.profileView.screen = 'socialSettings'; renderProfile(); });
  header.appendChild(editBtn);
  host.appendChild(header);
  const visRow = el('div','store-vis-row');
  const visChip = el('button','store-vis-chip', STORE_VIS_LABEL[full.profile.visibility] || 'Friends only');
  visChip.setAttribute('aria-label','Change who can see your crate — currently ' + (STORE_VIS_LABEL[full.profile.visibility] || 'Friends only'));
  visChip.addEventListener('click', ()=> cycleStoreVisibility(full.profile, host));
  visRow.appendChild(visChip);
  host.appendChild(visRow);
  if(requests && requests.length) host.appendChild(storeRequestsCard(requests, ()=> loadAndRenderStorefront(host)));
  host.appendChild(storeWallSection(full.staffPicks));
  host.appendChild(storeShelfUnitSection(shelfItemsFromCrate(crateFlatAlbumOrder(S.crateGroup)), full.staffPicks.map(p => p.release_id), null));
  fillRecordSide({name: full.profile.display_name || full.profile.handle, picks: full.staffPicks,
    extras: [full.diggingShared ? storeDiggingSection(full, host) : null, storeListeningRow()]});
}

// QC1 (docs/24_QUIET_COUNTS.md): pressings are found, never counted toward
// a total — one row per family (SOLID_IDS/EFFECT_IDS/RARE_IDS/ZOETROPE_IDS,
// already in family order — see their own export comments in
// record-art/tiers.js) that has at least one owned chip, and only the
// owned chips themselves; nothing missing is ever drawn. Shared between
// the profile's own chart (opts.interactive true: tap-to-jump, see CR11)
// and a friend's (opts.interactive false — point 4, nothing here compares
// two people). opts.metals, when given, is the caller's own pre-resolved
// {tier, label, bg} list (highest tier last) for the dashed-off Metals
// row; omitted or empty draws no Metals row at all. A friend's own owned
// set (social/screens/friend-store.js) only ever carries solid/effect
// ids, since quality_tier can't say whether a rare or zoetrope was
// earned, and passes no metals.
const PRESSING_FAMILIES = [
  {label:'Colors', ids:SOLID_IDS},
  {label:'Effects', ids:EFFECT_IDS},
  {label:'Rare', ids:RARE_IDS},
  {label:'Zoetropes', ids:ZOETROPE_IDS},
  {label:'Signs', ids:SIGN_IDS},   // PS2 (docs/59_PRESSINGS_250.md)
  {label:'Kongo', ids:KONGO_IDS},  // PS3
];
export function renderPressingCard(ownedIds, opts = {}){
  const interactive = !!opts.interactive;
  const metals = opts.metals || [];
  const card = el('div','pressing-card');
  const head = el('div','pressing-card-head-row');
  head.appendChild(el('h3','pressing-card-head','Pressings'));
  head.appendChild(el('span','pressing-card-found','found while listening'));
  card.appendChild(head);

  PRESSING_FAMILIES.forEach(({label, ids}) => {
    const owned = ids.filter(id => ownedIds.has(id));
    if(!owned.length) return;
    const row = el('div','pressing-family-row');
    row.appendChild(el('span','pressing-family-label', label));
    const strip = el('div','pressing-chip-strip');
    owned.forEach(id => {
      const def = VARIANT_DEFS[id];
      const chip = el(interactive ? 'button' : 'div', 'pressing-chip owned');
      chip.style.background = variantBackground(def, undefined, undefined, 'small');
      chip.setAttribute('aria-label', def.name);
      if(def.band === 'scarce') chip.appendChild(el('span','pressing-chip-dot'));
      if(interactive){
        chip.addEventListener('click', ()=>{
          libClear(); // LN1: the crate starts a fresh trail
          S.view.mode = 'crate'; S.view.group = null; S.view.artistAlbum = null; S.view.playlist = null;
          S.view.person = null; S.view.crateLooseIdx = null; S.view.picking = false;
          S.crate.pendingJumpVariant = id;
          showRoute('library');
          renderTracks();
        });
      }
      strip.appendChild(chip);
    });
    row.appendChild(strip);
    card.appendChild(row);
  });

  if(metals.length){
    const metalsBlock = el('div','pressing-metals');
    metalsBlock.appendChild(el('span','pressing-family-label','Metals'));
    const row = el('div','pressing-metals-row');
    metals.forEach(m => {
      const cell = el('div','pressing-metal-cell');
      const disc = el('span','pressing-metal-disc');
      disc.style.background = m.bg;
      disc.appendChild(el('span','paper-label-sm')); // LH1
      disc.setAttribute('aria-label', m.label);
      cell.appendChild(disc);
      cell.appendChild(el('span','pressing-metal-name', m.label));
      row.appendChild(cell);
    });
    metalsBlock.appendChild(row);
    card.appendChild(metalsBlock);
  }

  return card;
}
