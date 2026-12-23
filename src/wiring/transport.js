/* ================= wiring: transport controls =================
   The play/next/prev/shuffle/repeat buttons, the scrub slider, the
   Pure/Vinyl mode buttons, the sleep timer, the favorite buttons
   (player + mini-player), and the mini-player/full-player
   open/close/interrupt wiring. */
import { leadArtistOf } from '../library/lead-artist.js';
import { S, current } from '../state.js';
import { $ } from '../util/dom.js';
import { bgPrime } from '../player/background.js';
import { ensureContext, applyDeviceVolume } from '../audio/engine.js';
import { pauseWithSpinDown, play, seek, toggleTrackSpecState } from '../player/transport.js';
import { nextTrack, prevTrack, toggleShuffle, cycleRepeat } from '../player/controls.js';
import { continueFromResting, restingSecondaryAction, playAgainFromResting, toggleFocus } from '../player/queue.js';
import { toggleLyrics, lyricsLineTime, lyricsLookupTap, lyricsHand, lyricsScrolled, lyricsAimTime, lyricsBackToNow, previewLyricsAt, endLyricsPreview } from '../lyrics/view.js';
import { setMode } from '../audio/mode.js';
import { queueSave } from '../storage/meta.js';
import { wireSpinToScrub } from '../player/scrub.js';
import { openSleepSheet } from '../player/sleep-timer.js';
import { renderMarkRows } from '../player/marks-ui.js';
import { toggleFavorite } from '../library/favorites.js';
import { touchActiveSession } from '../history/sessions.js';
import { updateShellAlbum } from '../shell/mini-player.js';
import {
  openPlayer, morphInFlight, interruptMorph,
  openPlayerOverflowMenu, isPlayerOverflowMenuOpen,
} from '../shell/player-overlay.js';
import { runStartSequence, interruptStartSequence, isShrinkWrapTarget, syncRestingSleeve } from '../shell/start-sequence.js';
import { gfHandoffInFlight, interruptGatefoldHandoff } from '../shell/handoff.js';
import { renderPlayerSidePanel } from '../shell/player-side-panel.js';
import { showRoute } from '../shell/routes.js';
import { libClear } from '../library/trail.js';
import { onTrackByArtist } from '../player/track-by.js';
import { openPersonOrArtist } from '../library/credits.js';
import { renderTracks } from '../library/view.js';
import { closeLayer, closeLayerThen } from '../shell/nav-stack.js';
import { performPendingFlip, putAwayFromWait } from '../shell/runout.js';

export function wireTransport(){
  // LN1 (docs/55_LIBRARY_NAV.md): the player's artist name opens their page,
  // and Back from it reopens the player.
  // MZF-1 rule 9: the playing song's lead artist, whose page the Artists
  // list has, even when the line names a featured artist too
  onTrackByArtist(name => {
    const i = S.tracks.indexOf(current());
    openPersonOrArtist((i >= 0 && leadArtistOf(i)) || name, { reopen: openPlayer });
  });
  $('#play').addEventListener('click', async ()=>{
    if(!S.playing) bgPrime();
    if(!S.ctx) await ensureContext();
    // SN5: the Play/Pause button's pause coasts to a stop (player/spin.js)
    if(S.playing) pauseWithSpinDown();
    // RW3 (docs/23_RHYTHM_AND_WEAR.md): resting at a record boundary --
    // Play continues the queue from where it stopped, same gesture as
    // every other case below.
    else if(S.resting) continueFromResting();
    // the sleeve is covering an empty platter — bring the disc back out
    // before playing, same ceremony as picking a track from the library
    else if(S.platterEmpty) runStartSequence(current(), updateShellAlbum(current()), play);
    else play();
  });
  $('#next').addEventListener('click', nextTrack);
  $('#prev').addEventListener('click', prevTrack);
  $('#shuffle').addEventListener('click', ()=>{ toggleShuffle(); queueSave(); });
  $('#repeat').addEventListener('click', ()=>{ cycleRepeat(); queueSave(); });

  // LY6 (docs/43_LYRICS.md): with Lyrics open, dragging the bar moves the
  // words with it and shows the line it would land on -- display only;
  // the seek itself still happens on 'change', exactly as before
  $('#scrub').addEventListener('input', e=>{
    S.scrubbing = true;
    const t = current(); if(t) previewLyricsAt((t.duration || 0) * e.target.value/1000);
  });
  $('#scrub').addEventListener('change', e=>{
    S.scrubbing = false;
    endLyricsPreview();
    const t = current(); if(t) seek((t.duration || 0) * e.target.value/1000);
  });
  wireSpinToScrub();

  // D4 (docs/DESKTOP_LAYOUT.md): the desktop player bar's own prev/next/
  // seek/mode controls — new ids (miziki.html), hidden below 1024px, but
  // wired unconditionally here since a hidden button's own listener
  // simply never fires. Each calls the exact same function its full-
  // player counterpart above does; nothing new is implemented twice.
  $('#barPrev').addEventListener('click', prevTrack);
  $('#barNext').addEventListener('click', nextTrack);
  $('#barScrub').addEventListener('input', ()=>{ S.scrubbing = true; });
  $('#barScrub').addEventListener('change', e=>{
    S.scrubbing = false;
    const t = current(); if(t) seek((t.duration || 0) * e.target.value/1000);
  });
  $('#barModeToggle').addEventListener('click', ()=>{ setMode(S.mode === 'vinyl' ? 'pure' : 'vinyl'); queueSave(); });

  // AU7 (docs/16_AUDIO.md §6): "Volume slider on desktop only, after the
  // limiter, saved per device." Mutates S.deviceVolume directly on
  // 'input' the same "no full re-render mid-drag" shape #balanceSlider
  // (wiring/character.js) and the EQ sheet's own sliders already use.
  $('#barVolume').addEventListener('input', e => {
    S.deviceVolume = parseFloat(e.target.value);
    if(Number.isNaN(S.deviceVolume)) S.deviceVolume = 1;
    applyDeviceVolume();
  });
  $('#barVolume').addEventListener('change', queueSave);

  // RF8: this button lives inside #playerOverflowMenu and opens a
  // different layer ('sleep') in its place -- closeLayerThen() (nav-
  // stack.js) waits for the menu's own close to actually land before
  // opening it, rather than racing that close's history.go() the way an
  // immediate openLayer() call would.
  $('#sleepTimerBtn').addEventListener('click', ()=>{
    closeLayerThen('player-overflow-menu', openSleepSheet);
  });
  // UN4 (docs/36_UNIFORMITY.md point 1): the close button is now built
  // lazily by sleep-timer.js's own openSleepSheet() (sheetHeader(),
  // src/ui/parts.js), which wires its own closeBtn there -- no static
  // #sleepClose exists any more.

  // AU6 (docs/16_AUDIO.md §3): the EQ sheet, same overflow-menu entry
  // point as Sleep timer just above. TR2 (docs/19_PLAYER.md): dynamically
  // imported -- launch never needs the sheet's own rendering code, only
  // a tap on this button does.
  $('#eqBtn').addEventListener('click', ()=>{
    closeLayerThen('player-overflow-menu', async () => {
      const { openEqSheet } = await import('../player/eq-sheet.js');
      openEqSheet();
    });
  });
  $('#eqClose').addEventListener('click', () => closeLayer('eq'));

  // PL8 item 10 (docs/19_PLAYER.md): tapping the spec line reveals its
  // own Untouched/Converted/Shaped state. role="button" (miziki.html)
  // needs its own Enter/Space handling -- a real <button> would get it
  // for free, but this sits inline in running text, not styled as one.
  $('#trackSpec').addEventListener('click', toggleTrackSpecState);
  $('#trackSpec').addEventListener('keydown', e => {
    if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); toggleTrackSpecState(); }
  });

  $('#playerFavBtn').addEventListener('click', ()=>{
    closeLayer('player-overflow-menu');
    const t = current(); if(t) toggleFavorite(t.id);
  });

  // FS10 (docs/25_FROM_SCRATCH.md): Focus (per-session, never saved) --
  // the pill is the way in, Done is the only way out from inside Focus
  // (the swipe-down override lives in wiring/swipe-close.js, since it has
  // to intercept the player's own swipe-to-close gesture) -- and the
  // resting card's own Flip to Side B. All three act straight on the
  // current queue, no overflow menu involved.
  $('#focusPill').addEventListener('click', toggleFocus);
  $('#focusDoneBtn').addEventListener('click', toggleFocus);
  // LY2 (docs/43_LYRICS.md): Lyrics mode -- the pill in, Done out (the
  // swipe down is in wiring/swipe-close.js); a tap on a timed line seeks
  // to it. LY4: "Try again" on the no-lyrics screen. LY6: a hand
  // scrolling the words starts browsing -- the jump button seeks to the
  // line at the aim point, "Back to now" returns to the playing line.
  $('#lyricsPill').addEventListener('click', toggleLyrics);
  $('#lyricsDoneBtn').addEventListener('click', toggleLyrics);
  const lyricsView = $('#lyricsView');
  lyricsView.addEventListener('click', (ev) => {
    if(lyricsLookupTap(ev.target)) return;
    const t = lyricsLineTime(ev.target);
    if(t !== null) seek(t);
  });
  lyricsView.addEventListener('wheel', () => lyricsHand('wheel'), { passive: true });
  lyricsView.addEventListener('touchstart', () => lyricsHand('start'), { passive: true });
  lyricsView.addEventListener('touchend', () => lyricsHand('end'), { passive: true });
  lyricsView.addEventListener('touchcancel', () => lyricsHand('end'), { passive: true });
  lyricsView.addEventListener('scroll', lyricsScrolled, { passive: true });
  $('#lyricsAimJump').addEventListener('click', () => {
    const t = lyricsAimTime();
    if(t !== null) seek(t);
  });
  $('#lyricsNowBtn').addEventListener('click', lyricsBackToNow);
  // FS10 point 4, frame 16 / UN11 point 3: the resting card's own explicit
  // "Play it again" (restarts side A) and one secondary button -- "Flip
  // to Side B" or "Back to the crate," whichever its current label
  // actually names (restingSecondaryAction(), player/queue.js) -- in
  // place of the old #restingNote instructional text and, before this
  // step, two separately-shown buttons for the same two actions.
  $('#restingPlayAgainBtn').addEventListener('click', playAgainFromResting);
  $('#restingBackBtn').addEventListener('click', restingSecondaryAction);

  // docs/15_SURFACE_NOISE.md §4 / GS5 (docs/30_GROOVES_AND_SHELF.md): the
  // player's own discoverable way to flip a waiting record (#flipPrompt,
  // shown only when there's a next side to turn to) or put it away
  // (#runoutPutAwayBtn, always shown while waiting) -- both only ever
  // shown while S.runout.kind === 'wait' (shell/runout.js's updateWaitUI()).
  $('#flipPrompt').addEventListener('click', performPendingFlip);
  $('#runoutPutAwayBtn').addEventListener('click', putAwayFromWait);

  // RF21 (docs/12_REFINE.md, "a quieter broadcast"): "Don't share this
  // session" -- a menuitemcheckbox in the player's own "···" menu, not a
  // saved pref (S.privateSpin is session-only, state.js). Turning it on
  // mid-track also clears whatever "now spinning" row is already live, the
  // same MizikiSocial.stopSpinning() call Privacy's own shareNowSpinning
  // switch already makes when switched off (miziki-social.js's
  // setSetting); turning it back off takes effect from the next play()
  // call only, same as that switch -- no row is proactively re-published.
  const privateSpinBtn = $('#privateSpinBtn');
  if(privateSpinBtn){
    privateSpinBtn.addEventListener('click', ()=>{
      S.privateSpin = !S.privateSpin;
      privateSpinBtn.setAttribute('aria-checked', String(S.privateSpin));
      if(S.privateSpin) MizikiSocial.stopSpinning();
      closeLayer('player-overflow-menu');
    });
  }

  // RF8 (docs/12_REFINE.md): the player's own "···" overflow, beside the
  // title. Edit info/Share/Queue each keep their own existing click
  // handler (src/wiring/edit.js/share.js/overlays.js) wherever they're
  // wired — only the menu's own open/close/position is new here. Each
  // row's handler closes the menu itself rather than a blanket listener
  // on every button: a row that opens a different layer right after
  // (Edit info/Credits and notes/Queue/Sleep timer above) needs
  // {skipHistory:true} on that close, since a blanket forceCloseLayer
  // firing *after* that row's own handler would otherwise close the
  // layer it had just opened (it's stacked above the menu); one firing
  // *before* it, with no skipHistory, would race the new layer's own
  // pushState and silently corrupt Back navigation instead (nav-stack.js's
  // own documented skipHistory rule). Favorite/EQ/Share/"Don't share this
  // session" don't have that hazard (no layer, or one opened on a later
  // task via dynamic import) and use a plain close at their own site.
  // BM2: the bookmark rows are refreshed before the menu measures itself,
  // so "Mark this spot" shows the position playing now.
  $('#playerOverflowBtn').addEventListener('click', ()=>{
    if(isPlayerOverflowMenuOpen()) closeLayer('player-overflow-menu');
    else { renderMarkRows(); openPlayerOverflowMenu(); }
  });
  $('#playerOverflowScrim').addEventListener('click', () => closeLayer('player-overflow-menu'));

  // backgrounding is the last reliable moment before the OS can kill the tab —
  // write the in-progress session synchronously, not on a timer
  document.addEventListener('visibilitychange', () => {
    if(document.visibilityState === 'hidden') touchActiveSession();
  });

  document.addEventListener('miziki-playback', syncRestingSleeve);
  $('#miniTap').addEventListener('click', openPlayer);
  $('#miniPlay').addEventListener('click', async ()=>{
    if(!S.playing) bgPrime();
    if(!S.ctx) await ensureContext();
    if(S.playing) pauseWithSpinDown();
    else if(S.resting) continueFromResting();
    else if(S.platterEmpty && S.playerOpen) runStartSequence(current(), updateShellAlbum(current()), play);
    else if(S.platterEmpty){
      // the full player isn't open to show the pull, so there's nothing to
      // animate — skip straight to the pulled-out end state, same as
      // advance() already does for an ordinary track change with the
      // player closed, rather than running an unseen ~3-5s ceremony first
      S.platterEmpty = false;
      $('#platterBox').classList.remove('disc-hidden');
      play();
    }
    else play();
  });
  $('#playerDismiss').addEventListener('click', () => closeLayer('player'));
  // CEREMONY §2: the desktop rest state's two ways back to a record.
  const openLibraryAt = mode => {
    closeLayer('player');
    if(mode){
      libClear(); // LN1: the library starts a fresh trail
      S.view.mode = mode; S.view.group = null; S.view.artistAlbum = null; S.view.playlist = null;
    }
    showRoute('library');
    renderTracks();
  };
  $('#restOpenCrate').addEventListener('click', () => openLibraryAt(S.libraryLayout === 'crate' ? 'crate' : 'albums'));
  $('#restOpenLibrary').addEventListener('click', () => openLibraryAt(null));
  $('#playerOverlay').addEventListener('pointerdown', (e)=>{
    // docs/15_SURFACE_NOISE.md §2: a pointerdown starting the shrink-wrap's
    // own drag-to-tear/long-press gesture must not also count as "tap
    // anywhere on the open player interrupts the ceremony" — same class of
    // bug PR3 (shell/runout.js) found for the auto-flip Flip/Lift-needle
    // buttons (this capture-phase listener runs before the gesture's own
    // pointerdown listener on the tab/wrap ever sees the event, so
    // stopPropagation there can't help — only excluding by target can).
    if(isShrinkWrapTarget(e.target)) return;
    interruptStartSequence();            // pull/return-to-sleeve: snap to end state
    if(morphInFlight()) interruptMorph(); // morph: reverse cleanly instead
    if(gfHandoffInFlight()) interruptGatefoldHandoff();   // hand-off flight: land instantly
  }, {capture:true});

  // D6 (docs/DESKTOP_LAYOUT.md): the desktop-only side panel's three tabs
  // (hidden below 1024px, same as the rest of #playerSidePanel) — each
  // click just flips which one is aria-selected and asks shell/player-
  // side-panel.js to repaint, the same render functions the phone's own
  // sheets use (player/queue.js's renderQueueSheet, library/credits.js's
  // renderCreditsSheet/renderLinerNotes), never a second implementation.
  document.querySelectorAll('#playerSideTabs [data-panel-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#playerSideTabs [data-panel-tab]')
        .forEach(b => b.setAttribute('aria-selected', String(b === btn)));
      renderPlayerSidePanel();
    });
  });
  renderPlayerSidePanel();   // initial paint — matches wireCharacter()'s own "initial bgUpdateUI() call" precedent
}
