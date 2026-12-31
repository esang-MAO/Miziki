import { S, touchBackupField } from '../state.js';
import { el, $ } from '../util/dom.js';
import { fmtCount } from '../util/text.js';
import { meta, profile } from '../storage/repo.js';
import { topAlbums, topTracks, achievementsList, topAlbumsFromCounts, topTracksFromCounts } from '../history/achievements.js';
import { renderStorefrontSection, openAlbumInCrate } from './storefront.js';
import { pushProfilePage, popProfilePage, clearProfilePages } from '../shell/nav-stack.js';
import { opensInCrate } from './opens-in-crate.js';
// The Records screen (All / Pressings) — the Collection screen and the
// pressing chart moved there; see records.js's own header.
import { renderRecordsScreen } from './records.js';
import { seasonVerdict, renderBestPerPhaseList, phaseColors } from './rhythm-card.js';
import { grooveEntries, seasonGroove } from './season-groove.js';
import { seasonOnShow, showSeasonRoom } from './season-room.js';
import { seasonShareData, yearShareData } from './season-share.js';
import { renderSocialSettingsScreen } from './settings.js';
import { wirePrivacyLink } from './privacy-link.js';
import { legalLinksRow } from './legal-links.js';
import { refreshLibraryTools, openLibraryToolsPanel } from '../shell/header.js';
import { toggleRow, navRow, emptyNote, backHeader } from '../ui/parts.js';
import { openLibraryCrate } from '../library/view.js';
import { queueAvatarUpload } from '../sync/backup.js';
import { setTheme, setLargerText, setSeasonalSky, setShowWear } from '../ui/theme.js';
import { renderSlipmatRow } from './slipmat-editor.js';
import { openSundownSheet } from '../shell/sundown-sheet.js';
import { eqStateLabel } from '../player/eq-label.js';
import { shelfFinishInfo, displayShelfFinish } from './shelf-finish.js';
import { turntableInfo, displayTurntable } from './turntable.js';
import {
  RHYTHM_WINDOW_DAYS, windowedCounts,
  seasonLabelFor, seasonAtOffset, sumBucketsInRange, mergeCounts,
} from '../sundown/rhythm.js';
import { PHASE_NAME, KEPT_FOR_PHASES, KEPT_FOR_LABEL } from '../sundown/spin-wording.js';
import { albumKey, getVariantDef, trackIdentityKey } from '../record-art/tiers.js';
import { albumTracks } from '../library/model.js';
import { albumFormatFor } from '../shell/ceremony-timing.js';
import { RPM_45 } from '../record-art/format.js';

/* ================= profile tab =================
   Everything here reads from existing counters — session records, track
   play counts, variant assignments. No new tracking, per the spec's build
   notes. Achievements and Collection do persist lightweight pointer+tier
   records, since "has this album reached Gold" can't assume the source
   track is still in the library to read a display name/cover off of —
   albumDisplay is the one place that snapshot lives, shared by both.
   Timestamps double as the recency tie-break and, per §11, keep every
   record ready for a future account system: stable ids, no device-keyed
   identifiers, no absolute paths. persistAlbumLastPlayed lives in
   src/history/sessions.js — its only writer, sessionTrackComplete, is
   there too. */
export async function persistTrackLastPlayed(){ await meta.put('trackLastPlayed', S.trackLastPlayed); }

/* ================= profile tab rendering =================
   A stat sheet, not the app's center of gravity. Earned/discovered items
   only — no locked slots, no progress bars, no "X more until Y", no
   general listening stats. See PROFILE spec §1. */
export async function persistProfile(){
  await profile.put({k:'me', name:S.profile.name, username:S.profile.username, pictureBlob:S.profile.artBlob || undefined});
  touchBackupField('profileName');
  // The profile picture doubles as the account's public avatar once
  // signed in — re-encode/hash is idempotent and cheap, so
  // this runs on every save (including a name-only change) rather than
  // tracking separately whether the picture itself actually changed;
  // the real network upload is deduped by hash in queueAvatarUpload's
  // own flush cycle regardless.
  if(S.profile.artBlob) queueAvatarUpload(S.profile.artBlob);
}

// "John Smith" -> "John S."; a single word (or nothing) passes through as-is
export function formatDisplayName(name){
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if(!parts.length) return '';
  if(parts.length === 1) return parts[0];
  return parts[0] + ' ' + parts[parts.length - 1][0].toUpperCase() + '.';
}

// NV4 (docs/11_SMOOTH_NAVIGATION.md): "build once; on later visits, update
// only the parts whose data changed" for the Profile home screen.
// profileHomeHosts persists the storefront's own host element across
// refreshes, so a refresh (pull-to-refresh, or any other "just redraw with
// current data" call) never wipes the whole #profileBody — only a genuine
// screen change does (including entering the home screen from somewhere
// else, since the old host is detached once the body is wiped for a
// different screen anyway). Navigating to a sub-screen (Listening,
// Settings, …) and back still does a full rebuild of the home screen
// itself the first time it's entered again — this only changes what
// happens on a *refresh while already looking at it*. Avoiding re-creating
// unchanged <img> elements inside the storefront's own avatar (its header
// always rebuilds internally once called) would be a deeper change to
// src/profile/storefront.js itself, deliberately out of scope here.
// RF11 (docs/12_REFINE.md, "Profile is your crate") moved the rhythm card
// off this home screen onto the new Listening sub-screen alongside the
// rest of renderListeningScreen()'s own content, so there's only the one
// host to track here now.
let profileHomeHosts = null;
let lastProfileScreen = null;

// PN1 (docs/62_RECORDS_LISTENING.md, Ken: "improve navigation across the
// various menus in the profile"): the way you came. Opening a screen from
// another pushes a step (shell/nav-stack.js's pushProfilePage(), one
// history entry), so Back and the phone's back swipe go back one screen
// at a time, and Back is named after the screen it returns to. `trail`
// holds the Profile view each step returns to, in step with nav-stack's
// own list. `navMode` tells the next renderProfile() how it was reached:
// 'push' (the default, for every existing "set the screen, then
// renderProfile()" call site), 'back' (a step undone), 'switch' (the
// Listening and Records chips: a sibling, no new step) or 'home' (start
// over). `lastProfileView` is the view as the last render left it.
const trail = [];
let navMode = 'push';
let lastProfileView = null;
const viewOf = v => ({screen: v.screen, from: v.from, recordsFilter: v.recordsFilter, seasonOffset: v.seasonOffset});

// PN1: back to Profile home in one step (the Profile tab, tapped on any
// Profile screen). Returns false, doing nothing, when already home.
export function goProfileHome(){
  if(S.profileView.screen === 'home') return false;
  navMode = 'home';
  S.profileView.screen = 'home';
  S.profileView.from = null;
  renderProfile();
  return true;
}

// PN1: the Listening and Records chips -- a sibling, so no new step.
function switchProfileScreen(screen, setup){
  navMode = 'switch';
  S.profileView.screen = screen;
  if(setup) setup();
  renderProfile();
}

// PN1: the chips at the top of Listening and Records
function profileChips(current){
  const row = el('div','profile-jump');
  row.setAttribute('role','tablist');
  row.setAttribute('aria-label','Profile screens');
  [['listening','Listening', () => { S.profileView.seasonOffset = 0; }],
   ['records','Records', null]].forEach(([screen, label, setup]) => {
    const on = screen === current;
    const b = el('button', 'profile-jump-chip' + (on ? ' on' : ''), label);
    b.type = 'button';
    b.setAttribute('role','tab');
    b.setAttribute('aria-selected', String(on));
    if(!on) b.addEventListener('click', () => switchProfileScreen(screen, setup));
    row.appendChild(b);
  });
  return row;
}

// PN1: records the step into a new screen, or forgets them all on the way
// home. Called by renderProfile() before it draws.
function stepProfile(screen, mode){
  if(screen === lastProfileScreen || lastProfileScreen === null) return;
  if(screen === 'home'){
    if(mode !== 'back'){ clearProfilePages(); trail.length = 0; }
    return;
  }
  if(mode !== 'push' || !lastProfileView) return;
  const prev = lastProfileView;
  trail.push(prev);
  pushProfilePage(() => {
    trail.pop();
    navMode = 'back';
    Object.assign(S.profileView, prev);
    renderProfile();
  });
}

export function renderProfile(opts = {}){
  const crumb = $('#profileCrumb');
  const screen = S.profileView.screen;
  // UN12 point 13: sentence case everywhere ("Top Albums" -> "Top albums",
  // "Privacy Policy" -> "Privacy policy") -- the rest were already
  // sentence case.
  const labels = {listening:'Listening', topAlbums:'Top albums', topSongs:'Top songs', playedThrough:'Played through',
    records:'Records', collection:'Records', socialSettings:'Account', privacy:'Privacy',
    privacyPolicy:'Privacy policy', termsOfUse:'Terms of use', settings:'Settings', playback:'Playback'};
  // FT6 (docs/41_FIT.md): Back is named after the page you came from.
  // Settings' own rows set S.profileView.from = 'settings'; landing on
  // Profile home or on Settings itself clears it, so a later way in from
  // Profile (e.g. the storefront's Edit -> Account) says "Profile" again.
  if(screen === 'home' || screen === 'settings') S.profileView.from = null;
  const mode = navMode;
  navMode = 'push';
  stepProfile(screen, mode);
  // PN1: Back returns to the screen you came from, by name; with no step
  // to undo (Profile opened straight onto a screen) it goes where FT6 sent
  // it.
  const prevStep = trail[trail.length - 1];
  const backTo = prevStep ? prevStep.screen : (S.profileView.from === 'settings' ? 'settings' : 'home');
  crumb.style.display = screen === 'home' ? 'none' : 'block';
  if(screen !== 'home'){
    crumb.innerHTML = '';
    // UN12 point 2: "#profileCrumb becomes backHeader('Profile',
    // labels[screen])" -- the shared parts back header (src/ui/parts.js),
    // same one every other sub-screen in the app already uses, replacing
    // the hand-built .crumb-back/.crumb-label pair (still used by the
    // library route's own #crumb -- a UN18 cleanup, not this PR's).
    const header = backHeader(backTo === 'home' ? 'Profile' : (labels[backTo] || 'Profile'), labels[screen] || '');
    header.backBtn.addEventListener('click', ()=>{
      if(trail.length && popProfilePage()) return; // nav-stack runs the step's own back
      navMode = 'back';
      S.profileView.screen = backTo;
      renderProfile();
    });
    crumb.appendChild(header);
    // PN1: Listening and Records (with its Pressings tab) side by side
    const jumpTo = screen === 'collection' ? 'records' : screen;
    if(jumpTo === 'listening' || jumpTo === 'records') crumb.appendChild(profileChips(jumpTo));
  }
  // UN12 point 1's second half ("renderProfile() hides the top bar
  // whenever screen !== 'home'"): #appHeader's own .on-profile gate
  // (shell/routes.js) covers the whole Profile route; this second class
  // narrows it to just the home screen within that route.
  $('#appHeader').classList.toggle('on-profile-sub', screen !== 'home');
  const body = $('#profileBody');
  // UN17 point 2: "Settings, Listening, Records, Privacy, Account and
  // Terms centre in a max-width column" on desktop (23-desktop.css) --
  // Records gets the wider of the two caps, the rest share the narrower
  // one; every other screen (home, Top albums/songs, Played through,
  // Privacy policy) stays full width, unchanged.
  const NARROW_SCREENS = ['settings', 'playback', 'listening', 'privacy', 'socialSettings', 'termsOfUse'];
  body.classList.toggle('profile-content-narrow', NARROW_SCREENS.includes(screen));
  body.classList.toggle('profile-content-wide', screen === 'records' || screen === 'collection');
  parkPlaybackSettings();
  // RT1 (docs/61_PROFILE_SCREENS.md, Ken: opening "pressings & metals/
  // records" and "listening" "should snap to the top"): the Profile route
  // scrolls with the page, so a screen opened from far down Profile home
  // (Listening sits at the bottom of side B) used to open part way down.
  // Every sub-screen now opens at the top. Re-rendering the screen already
  // showing (a tab, a season step) keeps its place, and coming back to
  // Profile home is left as it was.
  if(screen !== 'home' && screen !== lastProfileScreen && typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, 0);
  const refreshingHome = !!opts.refresh && screen === 'home' && lastProfileScreen === 'home';
  if(!refreshingHome) body.innerHTML = '';
  if(screen !== 'listening') showSeasonRoom(null);
  if(screen === 'listening') renderListeningScreen(body);
  else if(screen === 'topAlbums') renderTopAlbumsScreen(body);
  else if(screen === 'topSongs') renderTopSongsScreen(body);
  else if(screen === 'playedThrough') renderPlayedThroughScreen(body);
  else if(screen === 'records') renderRecordsScreen(body);
  // the old Collection screen's route now opens Records on its Pressings tab
  else if(screen === 'collection'){ S.profileView.screen = 'records'; S.profileView.recordsFilter = 'pressings'; renderRecordsScreen(body); }
  else if(screen === 'settings') renderAppSettingsScreen(body);
  else if(screen === 'playback') renderPlaybackScreen(body);
  else if(screen === 'socialSettings'){ renderSocialSettingsScreen(body); body.appendChild(legalLinksRow(renderProfile)); }
  // TR2 (docs/19_PLAYER.md): privacy.js's full Privacy screen and legal.js's
  // Privacy Policy/Terms of use text are real weight nobody needs until one
  // of these three screens is actually opened -- dynamically imported here,
  // fire-and-forget the same way renderSocialSection (privacy.js) already
  // builds its own async content into a passed-in body.
  else if(screen === 'privacy'){
    import('./privacy.js').then(({ renderPrivacyScreen }) => {
      renderPrivacyScreen(body);
      body.appendChild(legalLinksRow(renderProfile));
    });
  }
  else if(screen === 'privacyPolicy'){
    import('./legal.js').then(({ renderPrivacyPolicyScreen }) => renderPrivacyPolicyScreen(body));
  }
  else if(screen === 'termsOfUse'){
    import('./legal.js').then(({ renderTermsScreen }) => renderTermsScreen(body));
  }
  else renderProfileHome(body, refreshingHome);
  lastProfileScreen = S.profileView.screen;
  lastProfileView = viewOf(S.profileView);
  refreshLibraryTools();
}

// NV4: refreshes the Profile tab's own home screen in place (re-fetches the
// storefront/stats), without rebuilding #profileBody — a no-op when a
// different screen (Listening, Settings, …) is currently showing, since
// there's nothing "home" to refresh there. Never starts a restore, merge,
// or anything that writes library data — renderStorefrontSection() only
// ever reads from S and re-fetches the signed-in storefront's own
// already-read-only profile data.
export function refreshProfileHome(){
  if(S.profileView.screen !== 'home') return;
  renderProfile({ refresh: true });
}

function renderProfileHome(body, refresh){
  if(!refresh || !profileHomeHosts){
    const storefrontHost = el('div', null);
    body.appendChild(storefrontHost);
    profileHomeHosts = { storefrontHost };
    // reachable from Profile regardless of sign-in state — the privacy
    // screen itself shows the calm "sign in to use this" row for the
    // social-only sections when signed out (step 06, B3). Static across
    // refreshes, so only built the first time, like the host above.
    wirePrivacyLink(body, renderProfile);
  }
  profileHomeHosts.storefrontHost.innerHTML = '';
  renderStorefrontSection(profileHomeHosts.storefrontHost);
}

// DA3 (docs/DAY_ARC.md, artboard ProfileSettings): the Appearance control's
// one home, phone and desktop alike, reached via the Settings button
// renderStorefrontSection() adds at the top of every profile-home state —
// see storefront.js's own comment for why that needed to move there
// rather than staying only on the signed-in storefront's own gear button.
// This screen's own buttons are built fresh on every render, so each gets
// its own click listener right here rather than relying on
// wireCharacter()'s boot-time querySelectorAll pass; setTheme() still
// syncs aria-pressed on every [data-theme-choice] button in the document
// whenever any one of them is actually clicked.
//
// DA4 (docs/DAY_ARC.md, docs/design/day-arc/README.md): Nychthemeron is
// the fourth choice — the mockup's own 2×2 grid (settings-appearance's
// own CSS, src/styles/17-profile.css) gives the long word room at this
// screen's 320–390px width. Only this one button gets an aria-label — the
// other three's own visible text already says everything their
// aria-pressed state needs to convey; Nychthemeron's doesn't
// ("Nychthemeron" alone says nothing about what it does).
// The playback toggles (Scratch, Sleeve Pull, Launch intro, Background
// playback) are static markup in miziki.html so the listeners
// src/wiring/character.js attached at boot, and the ids bgUpdateUI()/
// applyPrefs() look up, survive every render. They sit hidden in
// #playbackSettingsStash; Settings borrows them, and renderProfile()
// hands them back before #profileBody is wiped.
function parkPlaybackSettings(){
  const panel = $('#playbackSettings'), stash = $('#playbackSettingsStash');
  if(panel && stash && panel.parentNode !== stash) stash.appendChild(panel);
}
// UN4 (docs/36_UNIFORMITY.md point 4): the settings-order rewrite. One
// navRow()-shaped link row for each tappable settings destination (Shelf
// finish, Turntable, Library tools, EQ, Account, Privacy) -- a one-to-one
// swap for the old hand-built .settings-link-row shape, since navRow()
// already builds the same label+value+chevron button. The on/off and
// choice controls inside #playbackSettings stay static markup (miziki.html)
// visually restyled onto toggleRow()/segmented()'s own CSS classes --
// moving their real DOM/wiring into this file would mean re-wiring every
// listener src/wiring/character.js attaches at boot, out of scope here.
function renderAppSettingsScreen(body){
  const appearance = el('div','settings-section');
  appearance.appendChild(el('div','settings-section-head', 'Appearance'));
  // UN4 point 6: four equal segments, Auto · Light · Dark · Sun (decision
  // 9) -- "Sun" is just this row's own display label for the existing
  // 'nychthemeron' stored value/mode; nothing else about it changes.
  const seg = el('div','p-seg settings-appearance');
  [['auto','Auto'], ['light','Light'], ['dark','Dark'], ['nychthemeron','Sun']].forEach(([value, label]) => {
    const b = el('button', null, label);
    b.dataset.themeChoice = value;
    b.setAttribute('aria-pressed', String(S.theme === value));
    if(value === 'nychthemeron') b.setAttribute('aria-label', 'Sun: follows sunrise and sunset');
    b.addEventListener('click', () => setTheme(value));
    seg.appendChild(b);
  });
  appearance.appendChild(seg);
  // UN4 point 3: every on/off row uses toggleRow()'s shape -- Larger
  // text/Sky follows the seasons/Show wear are built fresh on every
  // render already (this file's own header comment above), so these
  // three move onto the real helper outright, in place of the old
  // .social-setting-row + separate caption-paragraph shape.
  appearance.appendChild(toggleRow({
    label: 'Larger text', checked: S.largerText, onChange: v => setLargerText(v),
  }));
  appearance.appendChild(toggleRow({
    label: 'Sky follows the seasons',
    checked: S.seasonalSky, onChange: v => setSeasonalSky(v),
  }));
  // RW7: on by default -- off shows every record new, but the data
  // keeps counting, so turning it back on later shows the true stage
  // with no gap.
  appearance.appendChild(toggleRow({
    label: 'Show wear',
    checked: S.showWear, onChange: v => setShowWear(v),
  }));
  body.appendChild(appearance);

  // UN4 point 4: "Your shelf" is new -- Slipmat (CEREMONY §6, was under
  // Appearance), Shelf finish and Turntable (ST3/ST4, were under
  // Library) move here together, since all three are the same kind of
  // thing: a cosmetic pick for the shelf unit/platter, not an app
  // setting or a library behavior.
  const shelf = el('div','settings-section');
  shelf.appendChild(el('div','settings-section-head', 'Your shelf'));
  // CEREMONY §6: the Slipmat row. Filled once the saved image (if any)
  // has been read; placed now so the screen order is fixed.
  const slipmat = el('div','settings-slipmat');
  shelf.appendChild(slipmat);
  renderSlipmatRow(slipmat, () => { if(S.profileView.screen === 'settings') renderProfile(); });
  // ST3 (docs/32_SHELF_AND_TURNTABLES.md): "Edit crate › Shelf finish",
  // "Room colour" since PS1 (docs/50_PROFILE_SIDES.md) --
  // the one way in. The value shown is what actually displays
  // (displayShelfFinish()'s own not-found fallback to Sundown), not
  // necessarily the saved id. Dynamically imported -- shelf-finish-
  // sheet.js reaches storage/meta.js's own queueSave(), real weight
  // (the audio engine, Sundown, the launch intro) nobody needs until this
  // one row is actually tapped. Same shape for Turntable (ST4) below.
  shelf.appendChild(navRow({
    label: 'Room colour', value: shelfFinishInfo(displayShelfFinish(S.shelfFinish, S.roomsFound)).label,
    onClick: async () => { const { openShelfFinishSheet } = await import('./shelf-finish-sheet.js'); openShelfFinishSheet(); },
  }));
  shelf.appendChild(navRow({
    label: 'Turntable', value: turntableInfo(displayTurntable(S.turntable, S.turntablesFound)).label,
    onClick: async () => { const { openTurntableSheet } = await import('./turntable-sheet.js'); openTurntableSheet(); },
  }));
  body.appendChild(shelf);

  // FT6 (docs/41_FIT.md): Playback, EQ, Sundown and Library tools share
  // one section. Sundown and Library used to be one-row sections with
  // their own headings, and Playback's nine controls with their helper
  // text made Settings about three screens long -- they move to their own
  // Playback page (renderPlaybackScreen() below), reached by one row here.
  const more = el('div','settings-section');
  more.appendChild(el('div','settings-section-head', 'Sound & library'));
  more.appendChild(navRow({
    label: 'Playback',
    onClick: () => { S.profileView.screen = 'playback'; S.profileView.from = 'settings'; renderProfile(); },
  }));
  // AU6 (docs/16_AUDIO.md §3): "an EQ row in Settings that
  // shows the current preset and state (CUSTOM · ON)" -- a navRow(), same
  // as every other settings link row now. TR2 (docs/19_PLAYER.md):
  // eq-sheet.js's heavy sheet-rendering code is only ever needed once
  // this row is tapped, so it's fetched here instead of statically
  // imported -- eqStateLabel() above comes from the tiny eq-label.js leaf
  // instead, so the Settings screen itself never pulls in the full sheet
  // module just to show the state text.
  more.appendChild(navRow({
    label: 'EQ', value: eqStateLabel(),
    onClick: async () => { const { openEqSheet } = await import('../player/eq-sheet.js'); openEqSheet(); },
  }));
  // RF26 (docs/12_REFINE.md): "Settings › Sundown, for when nothing has
  // played yet" — the one way in that doesn't depend on a record being on
  // the platter (the knob) or loaded in the mini-player (its sun button).
  more.appendChild(navRow({ label: 'Sundown', onClick: () => openSundownSheet() }));
  // UN3 (docs/36_UNIFORMITY.md point 6): the same Library tools sheet the
  // library header's "···" opens (shell/header.js), one row here.
  more.appendChild(navRow({ label: 'Library tools', onClick: () => openLibraryToolsPanel() }));
  body.appendChild(more);

  const links = el('div','settings-section');
  links.appendChild(el('div','settings-section-head', 'Account & privacy'));
  links.appendChild(navRow({ label: 'Account', onClick: () => { S.profileView.screen = 'socialSettings'; S.profileView.from = 'settings'; renderProfile(); } }));
  links.appendChild(navRow({ label: 'Privacy', onClick: () => { S.profileView.screen = 'privacy'; S.profileView.from = 'settings'; renderProfile(); } }));
  body.appendChild(links);
  body.appendChild(legalLinksRow(renderProfile));

  // BD13 (docs/38_BEFORE_THE_DOMAIN.md): "a 'Copy error log' row at the
  // foot of Settings" -- replaces needing `?debug=1` and a console to see
  // an error (src/util/debug-log.js). Dynamically imported, same reason as
  // EQ/Shelf finish/Turntable above: nothing this pulls in is needed until
  // the row is actually tapped.
  const support = el('div','settings-section');
  support.appendChild(el('div','settings-section-head', 'Support'));
  support.appendChild(navRow({
    label: 'Copy error log',
    onClick: async () => { const { openDebugLogSheet } = await import('./debug-log-sheet.js'); openDebugLogSheet(); },
  }));
  body.appendChild(support);
}

// FT6 (docs/41_FIT.md): the Playback page. Borrows the static
// #playbackSettings panel the same way Settings did (parkPlaybackSettings()
// above hands it back before every render).
function renderPlaybackScreen(body){
  const playback = el('div','settings-section');
  const panel = $('#playbackSettings');
  if(panel) playback.appendChild(panel);
  body.appendChild(playback);
}

// GS9 (docs/30_GROOVES_AND_SHELF.md): the season a given ‹ › position names
// -- 0 is the current rolling-90-day window (unchanged from RF22/QC2: the
// same window seasonVerdict()'s own offset-0 branch reads), a negative offset is that many calendar
// seasons back (sundown/rhythm.js's seasonAtOffset()), merging whatever of
// that season's day buckets haven't aged into S.seasonSummaries yet with
// the summary itself. S.playedThrough is filtered by entry.at against the
// same window either way, never a third counting scheme.
function seasonDataFor(offset){
  const now = Date.now();
  if(!offset){
    const label = seasonLabelFor(now, RHYTHM_WINDOW_DAYS);
    const cutoff = now - RHYTHM_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    return {
      // the last 90 days, not the calendar's season: in December it runs back to September
      name: 'Last ' + RHYTHM_WINDOW_DAYS + ' days', range: label.range, canGoForward: false,
      whole: 'the last ' + RHYTHM_WINDOW_DAYS + ' days', during: 'in the last ' + RHYTHM_WINDOW_DAYS + ' days',
      albumCounts: windowedCounts(S.albumPlayCountsByDay, now, RHYTHM_WINDOW_DAYS),
      playedThrough: Object.values(S.playedThrough).filter(e => e.at >= cutoff),
    };
  }
  const season = seasonAtOffset(now, -offset);
  const summary = S.seasonSummaries[season.key] || {};
  return {
    name: season.name, range: season.range, canGoForward: true,
    whole: season.name, during: 'this season',
    albumCounts: mergeCounts(sumBucketsInRange(S.albumPlayCountsByDay, season.startMs, season.endMs), summary.albums),
    playedThrough: Object.values(S.playedThrough).filter(e => e.at >= season.startMs && e.at < season.endMs),
  };
}

// UN13 point 2: "Archivo 13 muted, sentence case, one line" -- in place
// of the old all-caps mono readout. The weekday/month names are proper
// nouns, so they stay capitalized; only the opening letter of the whole
// line otherwise needs capitalizing (done once, in playedThroughLine()).
const WEEKDAY_NAME = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MONTH_NAME = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function playedThroughDate(ms){
  const d = new Date(ms);
  return WEEKDAY_NAME[d.getDay()] + ' ' + d.getDate() + ' ' + MONTH_NAME[d.getMonth()];
}

// whole && a side letter both set means the completed track landed exactly
// on the album's own last side boundary -- true of any multi-side release
// played straight through, but only a two-sided 7" single (RPM_45, "7\"")
// gets the narrower "both sides" wording the spec asks for; every other
// multi-side release (an LP's two sides, a multi-disc set) still reads as
// one whole record. A sample track that's since left the library (the
// entry outlives the file, same as every other playedThrough field) just
// falls back to the plain "whole record" wording rather than guessing.
function playedThroughLabel(entry){
  if(entry.whole){
    if(entry.side){
      const sample = S.tracks.find(t => albumKey(t) === entry.albumId);
      if(sample && sample.tags && sample.tags.album){
        const idx = albumTracks(entry.albumId);
        const format = albumFormatFor(idx, S.tracks, (S.albumFormat && S.albumFormat[entry.albumId]) || 'auto');
        if(format && format.size === '7"' && format.speed === RPM_45) return '7″ · both sides';
      }
    }
    return 'whole record';
  }
  return 'side ' + (entry.side || '');
}

// The played-through log's own one-line caption -- "Whole record ·
// afternoon · Mon 9 Nov" / "Side B · night · …" / "7″ · both sides · …"
// (GS9 point 2; UN13 point 2 moved it off the mono whitelist to sentence
// case). The phase word is PHASE_NAME's, lower-cased.
export function playedThroughLine(entry){
  const line = [playedThroughLabel(entry), (PHASE_NAME[entry.phase] || '').toLowerCase(), playedThroughDate(entry.at)]
    .filter(Boolean).join(' · ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

function navLink(label, onTap){
  const b = el('button','settings-link-row listening-nav-link');
  b.appendChild(el('span', null, label));
  b.addEventListener('click', onTap);
  return b;
}

// SV2, SV3 (docs/78_SEASON_VIDEOS.md): a row that opens the share sheet on a
// season's or a year's video
const SHARE_RANKINGS = { topAlbums: topAlbumsFromCounts, topSongs: topTracksFromCounts };
function shareLink(label, card, data){
  return navLink(label, async ()=>{
    const { openShareSheet } = await import('../share/sheet.js');
    openShareSheet({ card, data });
  });
}

// RL3 (docs/62_RECORDS_LISTENING.md): every record on Listening, Top
// albums, Top songs and Played through opens in the library, like the
// Records screen's.
function opens(node, albumId, name, artist){
  return opensInCrate(node, {albumId, name, artist, open: openAlbumInCrate});
}

function spunTile(a){
  const tile = el('div','listening-spun-tile');
  if(a.art){ const im = document.createElement('img'); im.src = a.art; im.alt = ''; tile.appendChild(im); }
  else tile.appendChild(el('span','profile-empty-cover', '◍'));
  tile.appendChild(el('span','listening-spun-name', a.name));
  return opens(tile, a.albumId, a.name, a.artist);
}

// GS10 point 3: "Listening shows the kept list" -- lifetime, not
// season-scoped, like the per-phase best-record list it sits beside;
// grouped by KEPT_FOR_PHASES' own fixed five slots, a manual tag kept
// separate from PHASES' seven measured day-arc phases above. No section
// when nothing's kept, same quiet-list rule as Home's own "Kept for
// today" (CLAUDE.md, "Miziki never asks for attention"). Reuses
// rhythm-card.js's recordRow() styling (rhythm-records/rhythm-record-*)
// rather than a near-duplicate set of classes.
function renderKeptForList(host){
  const entries = KEPT_FOR_PHASES
    .map(phase => ({ phase, albums: Object.keys(S.albumKeptFor).filter(id => S.albumKeptFor[id] === phase) }))
    .filter(e => e.albums.length);
  if(!entries.length) return;
  const section = el('div','profile-section');
  const head = el('div','profile-section-head'); head.appendChild(el('span', null, 'Kept for a time of day'));
  section.appendChild(head);
  const list = el('div','rhythm-records');
  entries.forEach(({phase, albums}) => albums.forEach(id => list.appendChild(keptForRow(phase, id))));
  section.appendChild(list);
  host.appendChild(section);
}

function keptForRow(phase, albumId){
  const disp = S.albumDisplay[albumId] || { name: albumId, artist: '', art: null };
  const row = el('div', 'rhythm-record-row');
  const art = el('span', 'rhythm-record-art');
  if(disp.art){ const im = document.createElement('img'); im.src = disp.art; im.alt = ''; art.appendChild(im); }
  row.appendChild(art);
  const text = el('div', 'rhythm-record-text');
  text.appendChild(el('b', null, KEPT_FOR_LABEL[phase]));
  text.appendChild(el('span', null, disp.name + (disp.artist ? ' — ' + disp.artist : '')));
  row.appendChild(text);
  return opens(row, albumId, disp.name, disp.artist);
}

// GS9 point 2: "a 'found [pressing]' paper sticker or 'from [handle]'
// when present" -- entry.found is a VARIANT_DEFS key (history/played.js's
// checkTrackCompletion(), patched on only when a pressing was newly found
// this same play-through); entry.from (a friend's handle, GS11's "held
// stack") is never written yet -- handled defensively so this doesn't
// throw once GS11 starts populating it.
function playedThroughSticker(entry){
  if(entry.found){
    const def = getVariantDef(entry.found);
    return el('span','listening-played-sticker', 'found ' + (def ? def.name : entry.found));
  }
  if(entry.from) return el('span','listening-played-sticker', 'from ' + entry.from);
  return null;
}

function playedThroughRow(entry){
  const li = el('li','listening-played-row');
  const disp = S.albumDisplay[entry.albumId] || {name: entry.albumId, artist: '', art: null};
  if(disp.art){ const im = el('img','t-art'); im.src = disp.art; im.alt = ''; li.appendChild(im); }
  else li.appendChild(el('span','t-art'));
  const info = el('span','t-name');
  info.appendChild(el('b', null, disp.name));
  info.appendChild(el('em','listening-played-caption', playedThroughLine(entry)));
  const sticker = playedThroughSticker(entry);
  if(sticker) info.appendChild(sticker);
  li.appendChild(info);
  return opens(li, entry.albumId, disp.name, disp.artist);
}

// RF11 (docs/12_REFINE.md, "Profile is your crate"): formerly
// renderProfileExtras(), appended directly below the storefront's own
// identity header on every profile-home render. Point 1 ("a Listening
// sub-screen — top album/song, metals, collection, listening rhythm —
// linked from one row") moved it here instead, its own routed screen,
// reached from src/profile/storefront.js's storeListeningButton() in every
// storefront state (local-only, open-store card, signed-in) — the avatar/
// name identity itself stays exactly where it was, inline in whichever
// store-header is already showing.
//
// GS9 (docs/30_GROOVES_AND_SHELF.md): reworked around S.profileView.
// seasonOffset's own ‹ › browsing -- the season's verdict, its groove
// (docs/77_SEASON_GROOVE.md) and Most spun swap with the season; the per-phase
// "record for each part of the day" and the two Share buttons, below a
// divider (point 3), stay lifetime/unwindowed regardless of which season
// is showing. Point 4: the old Achievements grid (metals live on the
// wall, storefront.js's storeWallSection()) and the Top Album/Top Song
// tiles are gone outright, not relocated. "Kept for a time of day" (point
// 3's last item, GS10) lists every album in S.albumKeptFor, grouped by its
// own five-slot vocabulary (KEPT_FOR_PHASES) -- lifetime/unwindowed like
// the per-phase best-record list just above it.
function renderListeningScreen(body){
  const wrap = el('div','profile-extras');

  const albums = topAlbums(1), tracks = topTracks(1);
  const achList = achievementsList();
  const collList = Object.values(S.collection);
  // RF11 point 2: "a new profile with no stats shows one card... instead
  // of several 'nothing yet' boxes." Only for a genuinely fresh profile --
  // a lifetime-activity check, independent of whichever season is being
  // browsed (a real profile can browse back to a season with nothing in
  // it without being "new"). Once anything exists, each section still
  // shows its own ordinary state (including its own, more specific empty
  // copy).
  if(!albums.length && !tracks.length && !achList.length && !collList.length){
    wrap.appendChild(emptyNote({
      head: 'Nothing earned yet.',
      sub: 'Play an album start to finish to earn your first metal.',
      // UN5: clicks the real library tab button rather than importing
      // showRoute() directly — shell/routes.js already imports this file
      // (for renderProfile()), so importing it back here would make a new
      // profile<->shell mutual-import pair (scripts/cycles.mjs --check).
      action: { label: 'Open the crate', onClick: () => { $('.tabbar-btn[data-route="library"]')?.click(); openLibraryCrate(); } },
    }));
    body.appendChild(wrap);
    showSeasonRoom(null);
    return;
  }

  const offset = S.profileView.seasonOffset || 0;
  const season = seasonDataFor(offset);

  // RP2 (docs/80_ROOMS_REPAINTED.md): the season's own room behind it
  const room = seasonOnShow(offset, S.seasonalSky);
  showSeasonRoom(room);
  if(room) wrap.dataset.season = room; // the record behind the groove

  const header = el('div','listening-season-header');
  const backBtn = el('button','listening-season-nav','‹');
  backBtn.setAttribute('aria-label','Earlier season');
  backBtn.addEventListener('click', () => { S.profileView.seasonOffset = offset - 1; renderProfile(); });
  header.appendChild(backBtn);
  const titleWrap = el('div','listening-season-title');
  titleWrap.appendChild(el('b', null, season.name));
  titleWrap.appendChild(el('span','listening-season-range', season.range));
  header.appendChild(titleWrap);
  const fwdBtn = el('button','listening-season-nav','›');
  fwdBtn.setAttribute('aria-label','Later season');
  fwdBtn.disabled = offset === 0;
  fwdBtn.addEventListener('click', () => { if(offset < 0){ S.profileView.seasonOffset = offset + 1; renderProfile(); } });
  header.appendChild(fwdBtn);
  wrap.appendChild(header);

  // docs/77_SEASON_GROOVE.md: the season as one groove, in place of the
  // ring, its percentages and play count, and the four-row Played through
  // list. Local to this device, visible regardless of sign-in state; the
  // *sharing* switch (Privacy screen, src/profile/privacy.js) is separate.
  const verdict = seasonVerdict(offset);
  if(verdict) wrap.appendChild(el('p','rhythm-verdict listening-verdict', verdict));
  const played = grooveEntries(season.playedThrough);
  if(played.length){
    wrap.appendChild(seasonGroove(played, {
      colors: phaseColors(),
      caption: playedThroughLine,
      opens: (node, entry) => { const d = S.albumDisplay[entry.albumId] || {}; return opens(node, entry.albumId, d.name || entry.albumId, d.artist); },
    }));
    wrap.appendChild(navLink('All of ' + season.whole + ' ›', ()=>{ S.profileView.screen = 'playedThrough'; renderProfile(); }));
    // SV2 (docs/78_SEASON_VIDEOS.md): from the last 90 days, the season now
    const share = seasonShareData(-offset, SHARE_RANKINGS);
    if(share) wrap.appendChild(shareLink('Share ' + share.title + (offset ? '' : ' so far') + ' ›', 'seasonVideo', share));
  } else {
    const empty = el('div','profile-empty'); empty.appendChild(el('p', null, 'Nothing played through ' + season.during + '.'));
    wrap.appendChild(empty);
  }

  // SV3: through the Winter, the year that has just ended
  const year = offset ? null : yearShareData(SHARE_RANKINGS);
  if(year) wrap.appendChild(shareLink('Share ' + year.title + (year.discs === 1 ? ' on one record ›' : ' on two records ›'), 'yearVideo', year));

  const spunSection = el('div','profile-section');
  const spunHead = el('div','profile-section-head'); spunHead.appendChild(el('span', null, 'Most spun'));
  spunSection.appendChild(spunHead);
  const spunAlbums = topAlbumsFromCounts(season.albumCounts, 3);
  if(spunAlbums.length){
    const spunRow = el('div','listening-spun-row');
    spunAlbums.forEach(a => spunRow.appendChild(spunTile(a)));
    spunSection.appendChild(spunRow);
  } else {
    const empty = el('div','profile-empty'); empty.appendChild(el('p', null, 'Nothing played ' + season.during + '.'));
    spunSection.appendChild(empty);
  }
  // UN13 point 1: "Top albums" -- it used to say "Top records" while
  // opening a screen titled "Top Albums" (now "Top albums", UN12);
  // matching the destination's own name beats a generic "records" here.
  spunSection.appendChild(navLink('Top albums ›', ()=>{ S.profileView.screen = 'topAlbums'; renderProfile(); }));
  spunSection.appendChild(navLink('Top songs ›', ()=>{ S.profileView.screen = 'topSongs'; renderProfile(); }));
  wrap.appendChild(spunSection);

  // ---- below a divider: not season-scoped (point 3) ----
  wrap.appendChild(el('div','listening-divider'));

  const bestHost = el('div', null);
  wrap.appendChild(bestHost);
  renderBestPerPhaseList(bestHost);

  const keptHost = el('div', null);
  wrap.appendChild(keptHost);
  renderKeptForList(keptHost);

  // Collection (unlocked pressings) and the pressing chart moved to the
  // profile's Records section/screen (records.js), alongside the records
  // they belong to.

  body.appendChild(wrap);
}

// GS9 point 2: "All of [season] ›" -- the full season's played-through
// log as a list, a tap from the groove on the Listening screen. Reads the same
// S.profileView.seasonOffset the Listening screen left behind (not reset
// on this sub-screen's own entry, unlike storeListeningButton()'s reset on a
// fresh entry into Listening itself), so it always lists the season the
// person actually tapped through from.
function renderPlayedThroughScreen(body){
  const season = seasonDataFor(S.profileView.seasonOffset || 0);
  const list = season.playedThrough.slice().sort((a, b) => b.at - a.at);
  if(!list.length){
    const empty = el('div','profile-empty'); empty.appendChild(el('p', null, 'Nothing played through ' + season.during + '.'));
    body.appendChild(empty);
    return;
  }
  const ul = el('ul','tracklist listening-played-list');
  list.forEach(entry => ul.appendChild(playedThroughRow(entry)));
  body.appendChild(ul);
}

function renderTopAlbumsScreen(body){
  const list = topAlbums(5);
  if(!list.length){
    const empty = el('div','profile-empty'); empty.appendChild(el('p', null, 'Nothing in the crate yet.'));
    body.appendChild(empty); return;
  }
  const ul = el('ul','tracklist');
  list.forEach((a, pos) => {
    const li = el('li');
    li.appendChild(el('span','t-idx', String(pos + 1).padStart(2,'0')));
    if(a.display.art){ const im = el('img','t-art'); im.src = a.display.art; im.alt=''; li.appendChild(im); }
    else li.appendChild(el('span','t-art'));
    const name = el('span','t-name');
    name.appendChild(el('b', null, a.display.name));
    // UN13 point 3: "1 play" / "3 plays" (album plays), matching Top
    // songs' own copy pattern -- same a.count (S.sessionCounts) as
    // before, just the word "play" instead of "session".
    name.appendChild(el('em', null, a.display.artist + ' · ' + fmtCount(a.count, 'play', 'plays')));
    li.appendChild(name);
    ul.appendChild(opens(li, a.albumId, a.display.name, a.display.artist));
  });
  body.appendChild(ul);
}

function renderTopSongsScreen(body){
  const list = topTracks(5);
  if(!list.length){
    const empty = el('div','profile-empty'); empty.appendChild(el('p', null, 'Nothing in the sleeve yet.'));
    body.appendChild(empty); return;
  }
  const ul = el('ul','tracklist');
  // RL3: a song opens its record, found by the song's own key
  const albumOf = {};
  (S.tracks || []).forEach(tr => { if(tr && tr.tags) albumOf[trackIdentityKey(tr)] = albumKey(tr); });
  list.forEach((t, pos) => {
    const li = el('li');
    li.appendChild(el('span','t-idx', String(pos + 1).padStart(2,'0')));
    if(t.art){ const im = el('img','t-art'); im.src = t.art; im.alt=''; li.appendChild(im); }
    else li.appendChild(el('span','t-art'));
    const name = el('span','t-name');
    name.appendChild(el('b', null, t.title));
    name.appendChild(el('em', null, t.artist + ' · ' + fmtCount(t.count, 'play', 'plays')));
    li.appendChild(name);
    ul.appendChild(opens(li, albumOf[t.trackKey], t.title, t.artist));
  });
  body.appendChild(ul);
}
