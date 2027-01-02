import { S, current } from '../state.js';
import { $ } from '../util/dom.js';
import { clamp } from '../util/math.js';
import { setPathNote } from '../ui/path-note.js';
import { ensureContext } from '../audio/engine.js';
import { play, pause, seek } from './transport.js';
import { currentPos } from './clock.js';
import { prevTrack, nextTrack } from './controls.js';
import { queueSave } from '../storage/meta.js';
import { openLayer, closeLayer } from '../shell/nav-stack.js';
import { peekLockscreenArtwork, ensureLockscreenArtwork } from '../library/thumbs.js';

/* ================= background playback (optional) =================
   Off by default, and when it is off none of this runs: audio goes master ->
   destination exactly as before. When on, the output goes master -> a
   MediaStreamDestination -> a hidden <audio> element instead. Browsers treat
   an <audio> element as real media playback, so the OS keeps it running when
   the app is left or the screen locks, and shows lock-screen controls through
   the Media Session API. The Pure/Vinyl chain (Sundown's rate included,
   in Vinyl) sits in front of that destination, so none of it changes.
   Trade-offs: the browser's media pipeline may resample to the device's output
   rate, and iOS/Android can still end playback for their own reasons (a call,
   battery saver). If the element cannot start, output falls back to the normal
   path rather than going silent. */
const BG_SUPPORTED = (function(){
  try{
    const AC = window.AudioContext || window.webkitAudioContext;
    return !!(AC && AC.prototype && typeof AC.prototype.createMediaStreamDestination === 'function'
      && typeof HTMLMediaElement !== 'undefined' && 'srcObject' in HTMLMediaElement.prototype);
  }catch(_e){ return false; }
})();

export function bgRouteActive(){ return BG_SUPPORTED && S.bgAudio && !S.bg.failed; }

function bgEl(){
  if(S.bg.el) return S.bg.el;
  const el = document.createElement('audio');
  el.setAttribute('playsinline', ''); el.setAttribute('aria-hidden', 'true');
  el.preload = 'auto'; el.style.display = 'none';
  // something outside Miziki paused the stream (a call, a headset button, the OS) — follow it
  el.addEventListener('pause', () => {
    if(S.bg.swapping || !S.playing || !bgRouteActive()) return;
    pause();
  });
  document.body.appendChild(el);
  S.bg.el = el;
  return el;
}

// a quarter second of silence, used only to let the element start inside the tap
// before the real stream exists — browsers allow later source swaps on an element
// that has already played from a user gesture
function bgSilentURL(){
  if(S.bg.silentURL) return S.bg.silentURL;
  const rate = 8000, n = 2000, buf = new ArrayBuffer(44 + n), dv = new DataView(buf);
  const wr = (o, s) => { for(let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  wr(0, 'RIFF'); dv.setUint32(4, 36 + n, true); wr(8, 'WAVE'); wr(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
  wr(36, 'data'); dv.setUint32(40, n, true);
  for(let i = 0; i < n; i++) dv.setUint8(44 + i, 128);
  S.bg.silentURL = URL.createObjectURL(new Blob([buf], {type:'audio/wav'}));
  return S.bg.silentURL;
}

function bgStartEl(){
  const p = bgEl().play();
  if(p && typeof p.catch === 'function') p.catch(err => {
    if(err && err.name === 'AbortError') return;   // a source swap interrupted it; the swap restarts it
    bgFallback();
  });
}

function bgFallback(){
  if(S.bg.failed) return;
  S.bg.failed = true;
  applyOutputRoute();
  bgUpdateUI();
  setPathNote('Background playback could not start on this device, so Miziki is playing normally. Turn it off and on again in Character to retry.', true);
}

// call from inside a tap that is about to start playback
export function bgPrime(){
  if(!bgRouteActive()) return;
  const el = bgEl();
  if(el.srcObject){ if(el.paused) bgStartEl(); return; }
  if(!el.paused) return;
  el.src = bgSilentURL(); el.loop = true;
  bgStartEl();
}

// A crate preview (audio/hook-preview.js) comes out of the same element while
// no song is playing, so it has to run for that long too. Turn it on inside
// the tap that asks for the preview, before any await, like bgPrime().
export function bgPreview(on){
  S.bg.preview = on;
  if(on) bgPrime();
  else bgSync();
}

function bgSwapGuard(){
  S.bg.swapping = true;
  setTimeout(() => { S.bg.swapping = false; }, 400);
}

// AU3 (docs/16_AUDIO.md §1): the output stage now ends at n.out (master ->
// limiter -> out), not n.master -- applyOutputRoute() moves to n.out;
// everything else about background routing is unchanged.
export function applyOutputRoute(){
  if(!S.ctx || !S.nodes) return;
  const n = S.nodes, want = bgRouteActive();
  if(want && !n.bgDest){
    try{
      n.bgDest = S.ctx.createMediaStreamDestination();
      n.out.disconnect();
      n.out.connect(n.bgDest);
    }catch(_e){
      try{ n.out.connect(S.ctx.destination); }catch(_){} // last-resort fallback to the normal destination; its own failure means the context itself is gone -- expected, not logged
      n.bgDest = null;
      bgFallback();
      return;
    }
    const el = bgEl();
    bgSwapGuard();
    el.loop = false; el.removeAttribute('src');
    el.srcObject = n.bgDest.stream;
    if(S.playing || S.bg.preview) bgStartEl();
  } else if(!want && n.bgDest){
    try{ n.out.disconnect(); }catch(_e){} // already disconnected -- expected, not logged
    n.out.connect(S.ctx.destination);
    try{ n.bgDest.disconnect(); }catch(_e){} // already disconnected -- expected, not logged
    n.bgDest = null;
    bgTeardown();
  }
}

function bgTeardown(){
  clearTimeout(S.bg.idleTimer);
  const el = S.bg.el;
  if(el){ bgSwapGuard(); el.pause(); el.srcObject = null; el.removeAttribute('src'); }
  bgRemoveHandlers();
}

// load() calls stop() and then play() a moment later, so a track change looks like a
// brief pause. Only treat it as really paused if nothing starts again quickly — that
// keeps the lock screen from flickering and the media element running across tracks
// (iOS is touchy about restarting an element outside a tap).
//
// navigator.mediaSession is a plain JS API independent of the hidden
// <audio> element (what actually lets playback survive a real
// background/lock) — it's exactly as cheap to keep populated whether or
// not Background playback (the opt-in "keep playing when the screen
// locks" toggle) is on. So mediaSessionSync()/bgPosition() are NOT gated
// on bgRouteActive() here (or in applyBgAudioSetting()): leaving them
// unset would mean Control Center/the lock screen fall back to iOS's own
// generic widget (the page's bare hostname for a title, and its default
// ±10s skip buttons instead of real previous/next — see
// bgInstallHandlers()'s own comment on that default) for as long as the
// page happens to still be alive without it. The <audio> element itself
// stays gated on bgRouteActive().
export function bgSync(){
  if(bgRouteActive()){
    clearTimeout(S.bg.idleTimer);
    if(S.playing || S.bg.preview){
      const el = bgEl();
      if(el.srcObject && el.paused) bgStartEl();
    } else {
      S.bg.idleTimer = setTimeout(() => { if(!S.playing) bgIdleNow(); }, 1500);
    }
  }
  mediaSessionSync();
}

export function bgIdleNow(){
  const el = S.bg.el;
  if(el && el.srcObject && !el.paused && !S.bg.preview) el.pause();
  if('mediaSession' in navigator){ try{ navigator.mediaSession.playbackState = 'paused'; }catch(_e){} } // mediaSession unsupported or playbackState rejected -- expected, not logged
}

export function mediaSessionSync(){
  if(!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession, t = current();
  if(!t) return;
  // iOS silently ignores a Media Session handler registered before the
  // page is genuinely the active "Now Playing" item (the lock screen then
  // shows the default ±10s skip buttons instead of previous/next, even
  // though they're registered), with no event that tells the page this
  // happened so it can retry. An "install once, ever" guard risks
  // registering too early -- well before the hidden background-audio
  // element, or even real playback, actually exists. Re-asserting on
  // every sync (cheap -- just setActionHandler calls) instead of once
  // ever means every real play/pause/track-change (bgSync() runs on
  // each, via renderMiniPlayer()) is another chance for iOS to pick the
  // registration up for real.
  bgInstallHandlers();
  const key = [t.id, t.tags.title, t.tags.artist, t.tags.album, t.art || ''].join('|');
  if(key !== S.bg.msKey){
    const base = {title:t.tags.title, artist:t.tags.artist, album:t.tags.album};
    // PL7 item 1: whatever lock-screen artwork is already cached for this
    // exact track+source goes in immediately; a cache miss means an empty
    // array for now (not t.art itself — that's a blob: URL, the one thing
    // this is specifically avoiding) and ensureLockscreenArtwork() below
    // patches it in once the data URLs are ready.
    const cachedArt = peekLockscreenArtwork(t);
    let assigned = false;
    try{
      ms.metadata = new MediaMetadata(Object.assign({}, base, {artwork: cachedArt || []}));
      assigned = true;
    }catch(_e){
      try{ ms.metadata = new MediaMetadata(base); assigned = true; }catch(_){} // MediaMetadata construction failing even without artwork is a deeper browser issue -- still expected, not logged
    }
    // Only remember this key once a MediaMetadata assignment actually
    // succeeded — committing the key on a failed attempt would mean a
    // single transient MediaMetadata/artwork error permanently skips
    // every future retry for that same track, since the key comparison
    // above would never see a change again until the track itself
    // changes.
    if(assigned) S.bg.msKey = key;
    if(assigned && !cachedArt && t.art){
      ensureLockscreenArtwork(t).then(entries => {
        // the track (or its art) may have moved on by the time this
        // resolves — only patch the metadata back in if it hasn't
        if(!entries.length || S.bg.msKey !== key) return;
        try{ ms.metadata = new MediaMetadata(Object.assign({}, base, {artwork: entries})); }catch(_e){} // mediaSession/MediaMetadata unsupported, or the session has since moved on -- expected, not logged
      });
    }
  }
  // PL4 (docs/19_PLAYER.md, "interruptions and coming back"): set on both
  // routes, not only while the background-audio element is active -- this
  // already runs on every play/pause/track-change (bgSync() via
  // renderMiniPlayer()), so the lock screen's own playbackState agrees
  // with S.playing whether or not Background playback is on.
  try{ ms.playbackState = S.playing ? 'playing' : 'paused'; }catch(_e){} // mediaSession unsupported -- expected, not logged
  bgPosition();
}

function bgInstallHandlers(){
  const ms = navigator.mediaSession;
  const set = (action, fn) => { try{ ms.setActionHandler(action, fn); }catch(_e){} }; // this action name isn't a supported MediaSessionAction on this browser -- expected, not logged
  set('play', async () => { if(!S.ctx) await ensureContext(); if(!S.playing) play(); });
  set('pause', () => { if(S.playing) pause(); });
  set('stop', () => { if(S.playing) pause(); });
  set('previoustrack', prevTrack);
  set('nexttrack', nextTrack);
  set('seekto', d => { if(d && typeof d.seekTime === 'number') seek(d.seekTime); });
  // Left unset, iOS supplies its own default ±10s skip for these on the
  // lock screen, which takes over the Now Playing widget instead of the
  // previoustrack/nexttrack buttons above. Registering them as null
  // explicitly turns that default off.
  set('seekforward', null);
  set('seekbackward', null);
  S.bg.handlers = true;
}

function bgRemoveHandlers(){
  S.bg.msKey = '';
  if(!('mediaSession' in navigator) || !S.bg.handlers) return;
  const ms = navigator.mediaSession;
  ['play', 'pause', 'stop', 'previoustrack', 'nexttrack', 'seekto', 'seekforward', 'seekbackward'].forEach(a => { try{ ms.setActionHandler(a, null); }catch(_e){} }); // same per-action feature detection as bgInstallHandlers() above -- expected, not logged
  try{ ms.metadata = null; ms.playbackState = 'none'; }catch(_e){} // mediaSession unsupported -- expected, not logged
  S.bg.handlers = false;
}

export function bgPosition(){
  if(!('mediaSession' in navigator) || typeof navigator.mediaSession.setPositionState !== 'function') return;
  const t = current(); if(!t || !t.duration) return;
  // PL2 (docs/19_PLAYER.md, "one clock"): the anchor-derived position, not
  // the possibly-stale S.pos — same reasoning as every other reader this
  // PR moved onto currentPos().
  try{
    navigator.mediaSession.setPositionState({duration:t.duration, playbackRate:S.rate > 0 ? S.rate : 1,
      position:clamp(currentPos(), 0, t.duration)});
  }catch(_e){} // setPositionState unsupported, or duration not yet known -- expected, not logged
}

export function bgUpdateUI(){
  const b = $('#bgAudioBtn'), note = $('#bgAudioNote');
  if(!b || !note) return;
  if(!BG_SUPPORTED){
    b.style.display = 'none';
    note.textContent = "This browser can't route audio this way, so music pauses when you leave the app.";
    note.hidden = false;
    return;
  }
  b.style.display = '';
  b.setAttribute('aria-checked', String(S.bgAudio));
  // The row explains nothing by default; it speaks up only when
  // background playback couldn't start.
  note.textContent = (S.bgAudio && S.bg.failed)
    ? "It couldn't start on this device this session, so Miziki is playing normally. Toggle it off and on to retry."
    : '';
  note.hidden = !note.textContent;
}

export function applyBgAudioSetting(){
  // on iOS this also lets Web Audio play with the silent switch on
  try{ if('audioSession' in navigator) navigator.audioSession.type = bgRouteActive() ? 'playback' : 'auto'; }catch(_e){} // audioSession unsupported outside iOS Safari -- expected, not logged
  // applyOutputRoute() already tears down the hidden <audio> element on
  // an on->off transition (its own else branch, bgTeardown()) — that's
  // the real, audio-element-specific cleanup this toggle controls.
  // Media Session metadata/handlers are kept either way (see bgSync()'s
  // own comment above): bgTeardown() still wipes them as a side effect of
  // that transition, so re-sync right after to put them straight back.
  applyOutputRoute();
  mediaSessionSync();
}

export function toggleBgAudio(){
  S.bgAudio = !S.bgAudio;
  S.bg.failed = false;
  if(S.bgAudio) bgPrime();   // still inside the tap, which is what lets the element start later
  applyBgAudioSetting();
  bgUpdateUI();
  queueSave();
}

// RF7 (docs/12_REFINE.md): the "keep it playing in the background?" offer,
// shown once on return from backgrounding — never at boot, never more than
// once total. docs/design/refine/ReturnCard.dc.html is the design source
// for its wording; its own markup lives in miziki.html as #bgOfferCard.
const BG_OFFER_ANSWERED_KEY = 'miziki-bg-offer-answered';

function bgOfferAnswered(){
  try{ return localStorage.getItem(BG_OFFER_ANSWERED_KEY) === '1'; }catch(_e){ return false; }
}
function markBgOfferAnswered(){
  try{ localStorage.setItem(BG_OFFER_ANSWERED_KEY, '1'); }catch(_e){} // private browsing/quota -- expected, not logged
}

// Call on visibilitychange -> hidden. Remembers whether losing playback
// during this hide would actually mean something — a track was genuinely
// playing, and Background playback is off, so the OS is free to suspend it
// — so the matching return check (below) can tell "it stopped because we
// left" from "it was already paused anyway."
export function bgNoteHidden(){
  S.bg.awaitingReturnOffer = S.playing && !bgRouteActive();
}

// Call on visibilitychange -> visible, after the usual foreground work. If
// this return matches the scenario bgNoteHidden() flagged, and playback
// really did stop while hidden, show the one-time offer card — never
// again once either of its buttons has been tapped.
export function bgCheckReturnOffer(){
  const awaiting = S.bg.awaitingReturnOffer;
  S.bg.awaitingReturnOffer = false;
  if(!awaiting || !BG_SUPPORTED || bgOfferAnswered()) return;
  // Without a background route, the OS is free to suspend the whole
  // AudioContext while hidden — nothing in this app resumes it on its
  // own, so a suspended context (not just a stale S.playing) is the
  // reliable sign that this is exactly the silence the offer is for.
  const stoppedWhileHidden = !S.playing || (S.ctx && S.ctx.state === 'suspended');
  if(!stoppedWhileHidden) return;
  const card = $('#bgOfferCard');
  if(!card) return;
  card.classList.add('open');
  card.setAttribute('aria-hidden', 'false');
  openLayer('bg-offer', closeBgOfferCardInstant, { container: card });
}

function closeBgOfferCardInstant(){
  const card = $('#bgOfferCard');
  if(card){ card.classList.remove('open'); card.setAttribute('aria-hidden', 'true'); }
}

// What the card's own two buttons call — Back/Escape closing it the same
// way resolves as "Not now" (answered, not turned on), the same default a
// dismissed confirm dialog gets everywhere else in this app.
export function resolveBgOffer(turnOn){
  markBgOfferAnswered();
  if(turnOn && !S.bgAudio) toggleBgAudio();
  closeLayer('bg-offer');
}
