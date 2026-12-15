/* ================= lyrics: Lyrics mode in the full player (docs/43_LYRICS.md, LY2) =================
   S.lyricsOpen (per session, never saved, so the player always opens on
   the record) turns the full player over to the words of whatever is
   playing: .lyrics-on on #playerOverlay hides the platter and everything
   Focus hides (33-lyrics.css), and #lyricsView fills the space.

   Three things keep it current, none of them in the playback path:
     - toggleLyrics()/exitLyrics(): the pill, Done and the swipe down
       (src/wiring/transport.js, src/wiring/swipe-close.js).
     - syncLyrics(): called from player/clock.js's drawTime() on every
       tick, track change and seek. It loads the new track's lyrics when
       current() changes (decision 7: Lyrics stays on across tracks) and
       moves the highlight with S.pos -- the music's own position, so a
       record Sundown has slowed reads slower too (decision 12).
     - lyricsLineTime(): what a tap on a line seeks to.

   LY4: a song with no lyrics anywhere gets a "Look up on LRCLIB" button
   (lyricsLookupTap(), src/lyrics/lrclib.js). Nothing is sent until it's
   tapped.

   Focus and Lyrics are one or the other (decision 7): Lyrics won't open
   while Focus is on, and player/queue.js's toggleFocus() closes Lyrics
   before Focus opens. Words from a file only ever go in with textContent
   (el(), util/dom.js). */
import { S, current } from '../state.js';
import { $, el } from '../util/dom.js';
import { REDUCED } from '../util/motion.js';
import { lineAt } from './lrc.js';
import { readLyrics } from './read.js';
import { lookUpLyrics } from './lrclib.js';

const FOLLOW_PAUSE_MS = 4000;   // how long a hand on the words stops them following
const FADE_MS = 320;

// what #lyricsView is showing: the track it's for, and
// 'loading' | 'timed' | 'untimed' | 'none'
let shown = {id: null, state: 'none', lines: [], at: -1, source: null};
let loadGen = 0;
let followPausedUntil = 0;
let fadeTimer = null;
let lookupFor = null;   // the track id a LRCLIB lookup is running for (LY4)

export function lyricsShown(){ return shown; }

export function updateLyricsUI(){
  const on = !!S.lyricsOpen;
  const ov = $('#playerOverlay');
  if(ov) ov.classList.toggle('lyrics-on', on);
  const pill = $('#lyricsPill');
  if(pill){
    pill.setAttribute('aria-pressed', on ? 'true' : 'false');
    pill.classList.toggle('lyrics-hidden', !!S.focus);
  }
  // decision 7: each hides the other's pill (the bottom row is hidden in
  // both modes anyway; this keeps the rule true wherever the row shows)
  const focusPill = $('#focusPill');
  if(focusPill) focusPill.classList.toggle('lyrics-hidden', on);
}

function crossfade(){
  const ov = $('#playerOverlay');
  if(!ov || REDUCED) return;
  ov.classList.remove('lyrics-fade');
  // restart the animation on a quick second toggle
  void ov.offsetWidth;
  ov.classList.add('lyrics-fade');
  clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => ov.classList.remove('lyrics-fade'), FADE_MS);
}

export function toggleLyrics(){
  if(!S.lyricsOpen && (S.focus || !current())) return;
  S.lyricsOpen = !S.lyricsOpen;
  crossfade();
  updateLyricsUI();
  if(S.lyricsOpen){ followPausedUntil = 0; syncLyrics(true); }
}

export function exitLyrics(){
  if(!S.lyricsOpen) return;
  S.lyricsOpen = false;
  updateLyricsUI();
}

export function syncLyrics(force){
  if(!S.lyricsOpen) return;
  const t = current();
  const id = t ? t.id : null;
  if(id !== shown.id){ loadLyricsFor(t); return; }
  if(shown.state !== 'timed') return;
  const i = lineAt(shown.lines, S.pos);
  if(i !== shown.at || force) highlight(i, !!force);
}

async function loadLyricsFor(t){
  const gen = ++loadGen;
  shown = {id: t ? t.id : null, state: t ? 'loading' : 'none', lines: [], at: -1, source: null};
  render(t);
  if(!t) return;
  let found = null;
  try{ found = await readLyrics(t.id); }catch(_e){}  // unreadable reads as none
  if(gen !== loadGen) return;   // the track changed while this one was reading
  shown.state = !found ? 'none' : (found.timed ? 'timed' : 'untimed');
  shown.lines = found ? found.lines : [];
  shown.source = found ? found.source : null;
  render(t);
  syncLyrics(true);
}

// where the words on screen came from (decision 8), for the bottom strip
const SOURCE_LABEL = {
  file: 'Lyrics from the file',
  lrc: 'Lyrics from the .lrc file',
  lrclib: 'Lyrics from LRCLIB',
};

function renderMeta(t){
  const song = $('#lyricsMetaSong'), src = $('#lyricsMetaSource');
  if(song) song.textContent = t && t.tags ? [t.tags.title, t.tags.artist].filter(Boolean).join(' · ') : (t ? t.name || '' : '');
  if(src){
    const from = SOURCE_LABEL[shown.source] || SOURCE_LABEL.file;
    src.textContent = shown.state === 'timed' ? from
      : shown.state === 'untimed' ? from + ' · not timed' : '';
  }
}

function render(t){
  renderMeta(t);
  const host = $('#lyricsView');
  if(!host) return;
  host.replaceChildren();
  host.dataset.state = shown.state;
  host.scrollTop = 0;
  if(shown.state === 'timed'){
    const list = el('div', 'lyrics-lines');
    shown.lines.forEach((l, i) => {
      let row;
      if(l.text){
        row = el('button', 'lyrics-line', l.text);
        row.type = 'button';
        row.dataset.t = String(l.t);
      } else {
        // a stamped blank line: the break between two sung lines
        row = el('div', 'lyrics-line lyrics-gap');
        row.setAttribute('aria-hidden', 'true');
      }
      row.dataset.i = String(i);
      list.appendChild(row);
    });
    host.appendChild(list);
  } else if(shown.state === 'untimed'){
    host.appendChild(el('p', 'lyrics-note', "These lyrics aren't timed, so they don't follow along."));
    const sheet = el('div', 'lyrics-sheet');
    shown.lines.forEach(l => sheet.appendChild(el('p', l.text ? 'lyrics-plain' : 'lyrics-plain lyrics-gap', l.text)));
    host.appendChild(sheet);
  } else if(shown.state === 'none'){
    host.appendChild(renderEmpty(t));
  }
}

// LY4: the "none" state. "Look up on LRCLIB" is the only thing in the app
// that sends anything about a song off the device, so the line under it
// says exactly what goes and when (decision 5).
function renderEmpty(t){
  const empty = el('div', 'lyrics-empty');
  empty.appendChild(el('p', 'lyrics-empty-title', 'No lyrics in this file'));
  if(t){
    const busy = lookupFor === t.id;
    const btn = el('button', 'p-btn lyrics-lookup', busy ? 'Looking up…' : 'Look up on LRCLIB');
    btn.type = 'button';
    btn.disabled = busy;
    empty.appendChild(btn);
    empty.appendChild(el('p', 'lyrics-lookup-note',
      'Sends the artist, title, album and length to LRCLIB, a free lyrics library. Nothing is sent until you tap the button.'));
    const status = el('p', 'lyrics-lookup-status', LOOKUP_SAYS[shown.lookup] || '');
    status.setAttribute('aria-live', 'polite');
    empty.appendChild(status);
  }
  empty.appendChild(el('p', 'lyrics-empty-hint', 'Add a .lrc file next to the song when you import it.'));
  return empty;
}

// one plain line for each way a lookup can come back empty (LY4)
const LOOKUP_SAYS = {
  missing: 'This song needs a title and artist before it can be looked up.',
  notfound: "LRCLIB doesn't have lyrics for this song.",
  instrumental: 'LRCLIB lists this song as instrumental.',
  offline: "You're offline. Try again once you're connected.",
  error: "LRCLIB didn't answer. Try again in a moment.",
};

// A tap on "Look up on LRCLIB" (wiring/transport.js). True when the tap
// was on the button, so the caller doesn't also treat it as a line tap.
export function lyricsLookupTap(target){
  const btn = target && target.closest ? target.closest('.lyrics-lookup') : null;
  if(!btn) return false;
  const t = current();
  if(!btn.disabled && t && shown.state === 'none' && shown.id === t.id && lookupFor === null) runLookup(t);
  return true;
}

async function runLookup(t){
  lookupFor = t.id;
  shown.lookup = null;
  render(t);
  const res = await lookUpLyrics(t);
  lookupFor = null;
  // the song changed, or Lyrics closed, while LRCLIB was answering: what
  // was found is saved and shows next time; there's nothing to redraw
  if(shown.id !== t.id) return;
  if(res.status === 'found'){ shown.id = null; syncLyrics(true); return; }
  shown.lookup = res.status;
  render(t);
}

function highlight(i, jump){
  shown.at = i;
  const host = $('#lyricsView');
  if(!host) return;
  const prev = host.querySelector('.lyrics-line.is-current');
  if(prev){ prev.classList.remove('is-current'); prev.removeAttribute('aria-current'); }
  // before the first line, the top of the song sits in place
  const cur = i >= 0 ? host.querySelector('[data-i="' + i + '"]') : null;
  if(cur){ cur.classList.add('is-current'); cur.setAttribute('aria-current', 'true'); }
  if(!jump && Date.now() < followPausedUntil) return;
  const top = cur ? cur.offsetTop - host.clientHeight / 3 + cur.offsetHeight / 2 : 0;
  if(typeof host.scrollTo === 'function') host.scrollTo({top: Math.max(0, top), behavior: (REDUCED || jump) ? 'auto' : 'smooth'});
}

// A hand on the words (a drag or the wheel) stops them following for a
// moment, so reading back a few lines isn't fought by the auto-scroll.
export function pauseLyricsFollow(){ followPausedUntil = Date.now() + FOLLOW_PAUSE_MS; }

// The time a tap on a line should seek to, or null for anywhere else.
export function lyricsLineTime(target){
  const row = target && target.closest ? target.closest('.lyrics-line[data-t]') : null;
  if(!row) return null;
  const t = Number(row.dataset.t);
  if(!Number.isFinite(t)) return null;
  followPausedUntil = 0;
  return t;
}
