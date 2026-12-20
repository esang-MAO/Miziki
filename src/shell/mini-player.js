import { S, current } from '../state.js';
import { $ } from '../util/dom.js';
import { clamp } from '../util/math.js';
import { albumKey } from '../record-art/tiers.js';
import { isTestPressing, recordKey, playingJacket } from '../pressing/test-pressing.js';
import { fmt } from '../util/text.js';
import { REDUCED } from '../util/motion.js';
import { bgSync } from '../player/background.js';
import { isLibraryRouteVisible } from './routes.js';
import { applyCrateMiniInset, centerEmptyState } from '../crate/view.js';
import { isDesktopShell } from '../util/viewport.js';
import { updateLibBodyInset } from '../library/view.js';

/* ================= navigation shell: mini-player, full-player overlay, sleeve pull =================
   Library is the landing route; Sundown and Character are peer routes reached
   via the tab bar. The full player is not a fourth tab — it only exists as an
   overlay, reached through the mini-player strip, once something is loaded. */
/* Two ways into the full player, chosen by whether a record is already on
   the platter: picking a track from Library always arrives via the SHEET
   (something is being started); tapping the mini-player always arrives via
   the MORPH (returning to what's already there). The sheet settles fully
   before any disc transition begins; the morph itself IS the disc arriving,
   so nothing else runs alongside it. Durations/easing live in one object so
   the return-to-sleeve/pull/morph ratio can be tuned without touching any
   trigger logic below. */
export const SLEEVE_ANIM = {
  sheetMs: 350,      // sheet settles fully before any disc transition begins
  arriveMs: 1000,    // sleeve slides in from the right
  holdCapMs: 2000,   // longest the sleeve sits static waiting on the buffer
  emergeMs: 2000,    // disc emerges + sleeve exits, concurrently (~3s total pull)
  returnMs: 1200,    // putting a record away — quicker than pulling one out
  morphMs: 420,
  // put-away: the queue ends, the sleeve comes to collect the disc (see
  // PRESENTATION spec, put-away sequence). Shorter than the pull (2.0s total).
  putSpinMs: 500, putInMs: 700, putSlideDelayMs: 600, putSlideMs: 800, putOutMs: 600,
  // the seal peel, inserted into a sealed album's first pull only (SEALED spec §6)
  peelTearMs: 300, peelOffMs: 400,
  easing: 'cubic-bezier(.3,.66,.35,1)'   // morph only; sleeve/disc easing lives in CSS per-phase
};
document.documentElement.style.setProperty('--sheet-duration', SLEEVE_ANIM.sheetMs + 'ms');
document.documentElement.style.setProperty('--arrive-duration', SLEEVE_ANIM.arriveMs + 'ms');
document.documentElement.style.setProperty('--emerge-duration', SLEEVE_ANIM.emergeMs + 'ms');
document.documentElement.style.setProperty('--return-duration', SLEEVE_ANIM.returnMs + 'ms');
document.documentElement.style.setProperty('--putaway-in-duration', SLEEVE_ANIM.putInMs + 'ms');
document.documentElement.style.setProperty('--putaway-slide-duration', SLEEVE_ANIM.putSlideMs + 'ms');
document.documentElement.style.setProperty('--putaway-out-duration', SLEEVE_ANIM.putOutMs + 'ms');
document.documentElement.style.setProperty('--sleeve-peel-tear-duration', SLEEVE_ANIM.peelTearMs + 'ms');
document.documentElement.style.setProperty('--sleeve-peel-off-duration', SLEEVE_ANIM.peelOffMs + 'ms');

export function renderMiniPlayer(){
  // every play, pause, stop and track change passes through here, so the
  // profile's shelf turntable listens for this to move its tonearm
  // (profile/storefront.js's syncShelfTurntable())
  document.dispatchEvent(new CustomEvent('miziki-playback'));
  const t = current();
  const mini = $('#miniPlayer');
  // nothing loaded is the rest state: the empty slipmat (CEREMONY §2)
  const ov = $('#playerOverlay');
  if(ov) ov.classList.toggle('at-rest', !t);
  // a primed but empty platter shows the felt under where the record lands
  if(ov) ov.classList.toggle('platter-empty', !!t && S.platterEmpty);
  if(!t){ mini.style.display = 'none'; updateChromeInset(); return; }
  mini.style.display = 'flex';
  $('#miniTitle').textContent = t.tags ? t.tags.title : t.name;
  // AU1 (docs/16_AUDIO.md §2.1): "the mini player shows a progress
  // hairline... PAUSED AT 2:14 OF 4:31" -- only for the record
  // restoreResume() (src/player/resume.js) just paused on launch, and
  // only until Play actually runs (S.resumePending's own clearing point,
  // player/transport.js's play()). An ordinary pause later in the
  // session never sets S.resumePending, so this never fires then.
  const resuming = S.resumePending && !S.playing;
  mini.classList.toggle('resuming', resuming);
  if(resuming && t.duration){
    // FS15 (docs/25_FROM_SCRATCH.md): sentence case, not the all-caps
    // "PAUSED AT 2:14 OF 4:31" AU1's own mockup copy used.
    $('#miniArtist').textContent = 'Paused at ' + fmt(S.pos) + ' of ' + fmt(t.duration);
    const bar = $('#miniProgressBar');
    if(bar) bar.style.width = clamp(S.pos / t.duration, 0, 1) * 100 + '%';
  } else {
    $('#miniArtist').textContent = t.tags ? t.tags.artist : '';
  }
  $('#miniSquare').classList.toggle('has-art', !!t.art);
  const art = $('#miniArt');
  if(t.art) art.src = t.art; else art.removeAttribute('src');
  $('#miniIndicator').classList.toggle('playing', S.playing);
  // the mini disc surface stays plain black regardless of tier — only this
  // tiny inset label carries artwork
  const discArt = $('#miniDiscArt');
  // the put-away leaves the disc put away — the tiny indicator shows idle,
  // even though the title/artist text above it still names the track
  if(t.art && !S.platterEmpty){ discArt.src = t.art; $('#miniDisc').classList.add('has-art'); }
  else { discArt.removeAttribute('src'); $('#miniDisc').classList.remove('has-art'); }
  const btn = $('#miniPlay');
  btn.textContent = S.playing ? '❚❚' : '▶';
  btn.setAttribute('aria-label', S.playing ? 'Pause' : 'Play');
  updateChromeInset();
  bgSync();
}

// Scrollable content needs bottom padding equal to the chrome's actual
// rendered height, not a fixed guess — the mini-player strip comes and
// goes with playback, so this is re-measured every time renderMiniPlayer()
// runs rather than baked into CSS once (see LIBRARY spec §3). The tab bar's
// own box already includes its safe-area padding, so nothing is added here.
let chromeInsetRAF = null;
export function updateChromeInset(){
  if(chromeInsetRAF) return;
  chromeInsetRAF = requestAnimationFrame(() => {
    chromeInsetRAF = null;
    const tabbar = $('#tabbar'), mini = $('#miniPlayer');
    // D3 (docs/DESKTOP_LAYOUT.md): on desktop the tab bar is a vertical
    // sidebar (full viewport height, not a fixed strip at the bottom of
    // .wrap), so its own offsetHeight is no longer a bottom-chrome
    // measurement at all — including it here would inflate --chrome-inset
    // to roughly the sidebar's own height. The mini-player is hidden on
    // desktop until D4's player bar replaces it (its own "visible" check
    // below already yields 0 for it once hidden, with no change needed
    // here), so this collapses to the flat 16px fallback below on
    // desktop — moot in practice, since src/styles/23-desktop.css
    // overrides .wrap's padding outright there and never reads this
    // property at all, but a small, accurate number here beats a wildly
    // wrong one in case something else ever comes to depend on it.
    const tabH = (tabbar && !isDesktopShell()) ? tabbar.offsetHeight : 0;
    const miniVisible = mini && getComputedStyle(mini).display !== 'none';
    const miniH = miniVisible ? mini.offsetHeight : 0;
    document.documentElement.style.setProperty('--chrome-inset', (tabH + miniH + 16) + 'px');
    // FT4 (docs/41_FIT.md): where the crate's record row docks on phones
    // -- right on top of the mini player, or of the tab bar while nothing
    // has played yet (10-crate.css .crate-info).
    document.documentElement.style.setProperty('--dock-bottom', (tabH + miniH) + 'px');
    // CG1 (docs/58_CRATE_GATEFOLD_POLISH.md, Ken Dec 19): the mini player
    // sits on the tab bar's measured height (08-shell.css), not a fixed
    // 58px guess -- the bar measures ~54px, so a strip showed between
    // them (about 2px with Larger text). Removed with no tab bar to sit
    // on (desktop, Focus) so the CSS fallback applies as before.
    if(tabH) document.documentElement.style.setProperty('--tabbar-h', tabH + 'px');
    else document.documentElement.style.removeProperty('--tabbar-h');
    if(typeof applyCrateMiniInset === 'function') applyCrateMiniInset();
    if(typeof centerEmptyState === 'function' && !S.tracks.length && isLibraryRouteVisible()) centerEmptyState();
    // #libBody's own internal-scroll height (the Library scroll lock,
    // shell/routes.js's showRoute()) depends on --chrome-inset, just
    // written above -- recompute it here too so a resize (or the mini
    // player showing/hiding) keeps it accurate, not just the one-time call
    // showRoute() itself makes on a route switch.
    updateLibBodyInset();
  });
}

// each untagged file gets its own identity here (never a shared "Unknown Album"
// bucket) purely so state stays coherent once a real, tagged album shows up
// next — untagged tracks are excluded from the pull/return ceremony entirely,
// see updateShellAlbum()
// TP2 (docs/44_TEST_PRESSINGS.md): every song of a playing test pressing
// is on one record, so it shares one identity -- no sleeve swap, new disc
// or crossfade between its songs, whichever albums they come from. The
// current song is always S.index (load() sets it before calling in, and
// the other callers pass current()).
function shellAlbumIdentity(t){
  if(!t) return null;
  if(isTestPressing(S.index)) return recordKey(t, S.index);
  if(t.tags.album === 'Unknown Album') return 'single:' + t.id;
  return albumKey(t);
}

// Always updates "what's on the platter" bookkeeping, even while the player
// is closed or shuffled, so state stays correct for whenever it's next
// shown. Returns what the disc SHOULD do, without running anything —
// callers decide whether it's currently visible/safe to actually play it.
export function updateShellAlbum(t){
  const newId = shellAlbumIdentity(t);
  const prevId = S.shellAlbumId, prevArt = S.outgoingArt, prevHasArt = S.outgoingHasArt;
  // BD14b (docs/38_BEFORE_THE_DOMAIN.md): the departing track's own
  // identity, captured the same way prevArt/prevHasArt already are --
  // showOutgoingSleeve() (shell/start-sequence.js) needs artist+album to
  // pick that album's own house sleeve kind when it has no art, and by
  // the time a swap info object is read there, S.index already points at
  // the *new* track, so there's no other way back to this one.
  const prevArtist = S.outgoingArtist, prevAlbumTitle = S.outgoingAlbumTitle;
  // TP4: a test pressing leaves in its white jacket -- the jacket's words
  // are kept here, since by the next swap S.testPressing may already be
  // cleared by whatever was started instead.
  const prevJacket = S.outgoingJacket;
  // distinct from type:'none' below — that also covers shuffle/untagged
  // suppression, where the album may genuinely have changed. This is
  // specifically "still the same album", which is what the metal-tier
  // crossfade needs (see METAL spec §4): a real sleeve pull already covers
  // any background change when the album is actually different.
  const sameAlbum = prevId !== null && prevId === newId;
  S.shellAlbumId = newId;
  S.outgoingArt = t.art; S.outgoingHasArt = !!t.art;
  S.outgoingArtist = t.tags && t.tags.artist; S.outgoingAlbumTitle = t.tags && t.tags.album;
  S.outgoingJacket = playingJacket(t);
  // the sleeve is physically sitting over an empty platter — always pull,
  // regardless of album identity/shuffle/reduced-motion, or the disc stays
  // stuck hidden behind it with nothing left to bring it back out
  if(S.platterEmpty) return {type:'pull', sameAlbum};
  // untagged tracks don't get the ceremony — an untagged file hasn't
  // established a release identity yet, so it silently occupies the
  // platter without a pull until a genuinely tagged one arrives
  if(t.tags.album === 'Unknown Album' && !isTestPressing(S.index)) return {type:'none', sameAlbum};
  if(S.shuffle || REDUCED || prevId === newId) return {type:'none', sameAlbum};
  if(prevId === null) return {type:'pull', sameAlbum};
  // RC2 (docs/57_RECORD_CHANGE.md): with the full player closed there's
  // no ceremony, so the mini-player shows a short one of its own. Purely
  // visual -- nothing waits on it, and the music starts as it always has.
  if(!S.playerOpen && S.sleevePullEnabled && typeof document !== 'undefined' && !document.hidden) runMiniChange(prevHasArt ? prevArt : null);
  return {type:'swap', outgoingArt:prevArt, outgoingHasArt:prevHasArt,
    outgoingArtist:prevArtist, outgoingAlbumTitle:prevAlbumTitle, outgoingJacket:prevJacket, sameAlbum};
}

/* RC2 (docs/57_RECORD_CHANGE.md): the mini-player's record change. The
   old record's sleeve comes over it, the sleeve drops away with the
   record inside, and the new record rises into place. A stand-in
   (.mini-change) carries the old record, so whatever renderMiniPlayer()
   has already drawn for the new one stays as it is underneath. */
export const MINI_CHANGE = { collectMs: 260, dropMs: 320, riseMs: 340 };
let miniChangeAnims = [];
export function runMiniChange(oldArt){
  let ind = null;
  try{ ind = $('#miniIndicator'); }catch(_e){} // no page to draw on (a test) -- nothing to show
  if(!ind || typeof ind.animate !== 'function' || typeof document.createElement !== 'function') return;
  miniChangeAnims.forEach(a => { try{ a.cancel(); }catch(_e){} }); // an earlier change still running gives way
  miniChangeAnims = [];
  const prior = ind.querySelector('.mini-change');
  if(prior) prior.remove();

  const ghost = document.createElement('span');
  ghost.className = 'mini-change';
  ghost.setAttribute('aria-hidden', 'true');
  const disc = document.createElement('span');
  disc.className = 'mini-change-disc';
  const sleeve = document.createElement('span');
  sleeve.className = 'mini-change-sleeve';
  if(oldArt){
    const label = document.createElement('img'); label.alt = ''; label.src = oldArt; disc.appendChild(label);
    const art = document.createElement('img'); art.alt = ''; art.src = oldArt; sleeve.appendChild(art);
  }
  ghost.appendChild(disc); ghost.appendChild(sleeve);
  ind.appendChild(ghost);
  ind.classList.add('mini-changing');

  const { collectMs, dropMs, riseMs } = MINI_CHANGE;
  const run = (el, kf, opts) => { const a = el.animate(kf, Object.assign({ fill: 'forwards' }, opts)); miniChangeAnims.push(a); return a; };
  run(sleeve, [{ transform: 'translateX(-45%)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: collectMs, easing: 'ease-out' });
  run(ghost, [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(130%)', opacity: 0 }],
    { duration: dropMs, delay: collectMs, easing: 'ease-in' });
  // transform only, so the indicator's own record/sleeve opacity (playing or not) stands
  const rise = [{ transform: 'translateY(110%)' }, { transform: 'translateY(0)' }];
  const opts = { duration: riseMs, delay: collectMs + dropMs, easing: 'ease-out', fill: 'backwards' };
  const parts = [$('#miniSquare'), $('#miniDisc')].filter(Boolean);
  parts.forEach(p => { const a = p.animate(rise, opts); miniChangeAnims.push(a); });
  const last = miniChangeAnims[miniChangeAnims.length - 1];
  const done = () => { ghost.remove(); ind.classList.remove('mini-changing'); };
  if(last && last.finished) last.finished.then(done, done);
  else setTimeout(done, collectMs + dropMs + riseMs + 50);
}
