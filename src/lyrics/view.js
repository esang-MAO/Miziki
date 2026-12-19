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

   LY6 (Dec 19, 2026): the words sit centered; the playing line grows a
   little (a transform, so nothing reflows) and fills in as it's sung;
   lines already sung fade back; a long instrumental break, and a long
   intro, show three dots that fill. Scrolling the words by hand stops
   them following ("browsing"): the line at the aim point shows its time
   and a jump button, and "Back to now" brings them back
   (lyricsScrolled(), lyricsAimTime(), lyricsBackToNow()). Dragging the
   progress bar moves the words with it and shows the line you'll land
   on (previewLyricsAt()/endLyricsPreview()), and ticks on the bar mark
   where each line starts.

   LY4/LY5: a song with no lyrics anywhere is looked up on LRCLIB as
   soon as Lyrics shows it (src/lyrics/lrclib.js), and so is a song whose
   file has only untimed lyrics, for a timed version. Only while Lyrics is
   open, one song at a time; what LRCLIB said is remembered for the
   session, so a song it doesn't have isn't asked about again. After an
   error or offline, "Try again" (lyricsLookupTap()) asks once more.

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
import { fmt } from '../util/text.js';

const FADE_MS = 320;
// LY6: where the playing line sits, and the aim point while browsing, as a
// share of the words' height from the top
const AIM = 0.38;
const LONG_GAP_S = 6;          // a break this long gets the three dots
const BROWSE_IDLE_MS = 6000;   // browsing ends on its own after this
const HAND_MS = 1200;          // a scroll this soon after a hand counts as the hand's

// what #lyricsView is showing: the track it's for, and
// 'loading' | 'timed' | 'untimed' | 'none'
let shown = {id: null, state: 'none', lines: [], at: -1, source: null};
let loadGen = 0;
let fadeTimer = null;
// LY6: the rows on screen by line index (-1 is the intro dots), the
// progress bar's preview time, and browsing state
let rows = new Map();
let previewPos = null;
let browsing = false, touching = false, handAt = 0, autoUntil = 0;
let browseTimer = null, aimEl = null, aimT = null;
let lookupFor = null;   // the track id a LRCLIB lookup is running for (LY4)
// LY5: what LRCLIB answered this session, by track id -- only answers that
// won't change on a second ask (not found, instrumental, no timed version,
// no title or artist); offline and errors are asked again next time
const answered = new Map();
const SETTLED = new Set(['notfound', 'instrumental', 'missing', 'untimed']);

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
  if(S.lyricsOpen) syncLyrics(true);
  else { endBrowsing(false); endLyricsPreview(); }
}

export function exitLyrics(){
  if(!S.lyricsOpen) return;
  endBrowsing(false);
  endLyricsPreview();
  S.lyricsOpen = false;
  updateLyricsUI();
}

export function syncLyrics(force){
  if(!S.lyricsOpen) return;
  const t = current();
  const id = t ? t.id : null;
  if(id !== shown.id){ loadLyricsFor(t); return; }
  if(shown.state !== 'timed') return;
  const pos = previewPos === null ? S.pos : previewPos;
  const i = displayIndex(pos);
  if(i !== shown.at || force) highlight(i, !!force);
  fill(pos);
}

// LY6: a stamped blank is a break between lines; a long one is shown as
// dots (and has a time), a short one keeps the line before it lit
function gapIsLong(i){
  const next = nextTime(i);
  const from = i < 0 ? 0 : shown.lines[i].t;
  return next !== null && next - from >= LONG_GAP_S;
}
function nextTime(i){
  for(let k = i + 1; k < shown.lines.length; k++) if(shown.lines[k].t != null) return shown.lines[k].t;
  const t = current();
  return t && t.duration ? t.duration : null;
}
function displayIndex(pos){
  let i = lineAt(shown.lines, pos);
  while(i >= 0 && !shown.lines[i].text && !gapIsLong(i)) i--;
  return i;
}

async function loadLyricsFor(t){
  const gen = ++loadGen;
  shown = {id: t ? t.id : null, state: t ? 'loading' : 'none', lines: [], at: -1, source: null};
  endBrowsing(false);
  endLyricsPreview();
  render(t);
  if(!t) return;
  let found = null;
  try{ found = await readLyrics(t.id); }catch(_e){}  // unreadable reads as none
  if(gen !== loadGen) return;   // the track changed while this one was reading
  shown.state = !found ? 'none' : (found.timed ? 'timed' : 'untimed');
  shown.lines = found ? found.lines : [];
  shown.source = found ? found.source : null;
  // LY5: no lyrics, or only untimed ones inside the file -- ask LRCLIB
  // straight away (a .lrc file the user imported is theirs, left alone)
  const want = shown.state === 'none' ? 'any' : (shown.state === 'untimed' && shown.source === 'file') ? 'timed' : null;
  if(want && answered.has(t.id)) shown.lookup = answered.get(t.id);
  render(t);
  syncLyrics(true);
  if(want && !answered.has(t.id) && lookupFor !== t.id) runLookup(t, want === 'timed');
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
  rows = new Map();
  renderTicks(t);
  if(shown.state === 'timed'){
    const list = el('div', 'lyrics-lines');
    // LY6: a long wait before the first line gets the dots too
    if(shown.lines.length && shown.lines[0].t >= LONG_GAP_S) list.appendChild(dotsRow(-1, 0));
    shown.lines.forEach((l, i) => {
      let row;
      if(l.text){
        row = el('button', 'lyrics-line', l.text);
        row.type = 'button';
        row.dataset.t = String(l.t);
      } else if(gapIsLong(i)){
        row = dotsRow(i, l.t);
      } else {
        // a short stamped blank: the break between two sung lines
        row = el('div', 'lyrics-line lyrics-gap');
        row.setAttribute('aria-hidden', 'true');
      }
      row.dataset.i = String(i);
      rows.set(i, row);
      list.appendChild(row);
    });
    host.appendChild(list);
  } else if(shown.state === 'untimed'){
    // LY5: while LRCLIB is asked for a timed version, the note says so
    const seeking = lookupFor === (t && t.id);
    host.appendChild(el('p', 'lyrics-note', seeking ? 'Looking for a timed version on LRCLIB…'
      : "These lyrics aren't timed, so they don't follow along."));
    const sheet = el('div', 'lyrics-sheet');
    shown.lines.forEach(l => sheet.appendChild(el('p', l.text ? 'lyrics-plain' : 'lyrics-plain lyrics-gap', l.text)));
    host.appendChild(sheet);
  } else if(shown.state === 'none'){
    host.appendChild(renderEmpty(t));
  }
}

// LY6: three dots for a long break; they fill as it passes, and a tap
// jumps to its start like a line
function dotsRow(i, t){
  const row = el('div', 'lyrics-line lyrics-gap lyrics-dots');
  row.setAttribute('aria-hidden', 'true');
  row.dataset.i = String(i);
  row.dataset.t = String(t);
  row.dots = [0, 1, 2].map(() => row.appendChild(el('i', 'lyrics-dot')));
  rows.set(i, row);
  return row;
}

// LY6: a tick on the progress bar where each sung line starts
function renderTicks(t){
  const box = $('#lyricsTicks');
  if(!box) return;
  box.replaceChildren();
  const dur = t && t.duration;
  if(shown.state !== 'timed' || !dur) return;
  for(const l of shown.lines){
    if(!l.text || !(l.t >= 0) || l.t > dur) continue;
    const tick = box.appendChild(el('i', 'lyrics-tick'));
    if(tick.style) tick.style.left = (l.t / dur * 100).toFixed(2) + '%';
  }
}

// LY4/LY5: the "none" state. LRCLIB is asked as soon as it shows; the
// line under it says what goes to LRCLIB. "Try again" only after an
// error or offline.
function renderEmpty(t){
  const empty = el('div', 'lyrics-empty');
  const busy = !!t && lookupFor === t.id;
  empty.appendChild(el('p', 'lyrics-empty-title', busy ? 'Looking up lyrics on LRCLIB…' : 'No lyrics for this song'));
  if(t){
    const status = el('p', 'lyrics-lookup-status', busy ? '' : (LOOKUP_SAYS[shown.lookup] || ''));
    status.setAttribute('aria-live', 'polite');
    empty.appendChild(status);
    if(!busy && (shown.lookup === 'offline' || shown.lookup === 'error')){
      const btn = el('button', 'p-btn lyrics-lookup', 'Try again');
      btn.type = 'button';
      empty.appendChild(btn);
    }
    empty.appendChild(el('p', 'lyrics-lookup-note',
      'Songs without lyrics are looked up on LRCLIB, a free lyrics library. Only the artist, title, album and length are sent.'));
  }
  empty.appendChild(el('p', 'lyrics-empty-hint', 'You can also add a .lrc file next to the song when you import it.'));
  return empty;
}

// one plain line for each way a lookup can come back empty (LY4)
const LOOKUP_SAYS = {
  missing: 'This song needs a title and artist before it can be looked up on LRCLIB.',
  notfound: "LRCLIB doesn't have lyrics for this song.",
  instrumental: 'LRCLIB lists this song as instrumental.',
  offline: "You're offline. Try again once you're connected.",
  error: "LRCLIB didn't answer. Try again in a moment.",
};

// A tap on "Try again" (wiring/transport.js). True when the tap
// was on the button, so the caller doesn't also treat it as a line tap.
export function lyricsLookupTap(target){
  const btn = target && target.closest ? target.closest('.lyrics-lookup') : null;
  if(!btn) return false;
  const t = current();
  if(!btn.disabled && t && shown.state === 'none' && shown.id === t.id && lookupFor !== t.id) runLookup(t, false);
  return true;
}

async function runLookup(t, timedOnly){
  lookupFor = t.id;
  shown.lookup = null;
  render(t);
  const res = await lookUpLyrics(t, undefined, { timedOnly });
  if(lookupFor === t.id) lookupFor = null;
  if(SETTLED.has(res.status)) answered.set(t.id, res.status);
  // the song changed, or Lyrics closed, while LRCLIB was answering: what
  // was found is saved and shows next time; there's nothing to redraw
  if(shown.id !== t.id) return;
  if(res.status === 'found'){ shown.id = null; syncLyrics(true); return; }
  shown.lookup = res.status;
  render(t);
}

// LY6: the playing line, the two after it, and those already sung each
// get a class; 33-lyrics.css sets how bright each is
function highlight(i, jump){
  shown.at = i;
  const host = $('#lyricsView');
  if(!host) return;
  let ahead = 0;
  for(const [k, row] of rows){
    const isCur = k === i;
    const shows = !row.classList.contains('lyrics-gap') || row.dots;
    if(k > i && shows) ahead++;
    row.classList.toggle('is-current', isCur);
    row.classList.toggle('is-past', k < i);
    row.classList.toggle('is-next1', k > i && shows && ahead === 1);
    row.classList.toggle('is-next2', k > i && shows && ahead === 2);
    if(isCur) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current');
  }
  if(browsing) return;
  // before the first line (and no intro dots), the top of the song sits in place
  const cur = rows.get(i) || null;
  const top = cur ? cur.offsetTop - host.clientHeight * AIM + cur.offsetHeight / 2 : 0;
  autoUntil = Date.now() + (jump || REDUCED ? 300 : 900);
  if(typeof host.scrollTo === 'function') host.scrollTo({top: Math.max(0, top), behavior: (REDUCED || jump) ? 'auto' : 'smooth'});
}

// LY6: how far through the playing line (or break) the music is
function fill(pos){
  const row = rows.get(shown.at);
  if(!row) return;
  const from = shown.at < 0 ? 0 : shown.lines[shown.at].t;
  const to = nextTime(shown.at);
  const p = to === null || to <= from ? 1 : Math.min(1, Math.max(0, (pos - from) / ((to - from) * 0.85)));
  if(row.dots) row.dots.forEach((d, k) => d.classList.toggle('on', p > k / 3 + 0.05));
  else if(row.style) row.style.setProperty('--fill', (p * 100).toFixed(1) + '%');
}

// LY6: a hand on the words. Touches and the wheel are marked here, so a
// scroll that follows them is the hand's and not the follow-along's.
export function lyricsHand(kind){
  if(kind === 'start') touching = true;
  else { touching = false; handAt = Date.now(); }
}

// LY6: the words scrolled. A hand's scroll starts (or keeps up) browsing:
// the words stop following, and the line at the aim point shows its time
// and a jump button. It ends after a quiet spell, on "Back to now", on a
// jump, on a track change and when Lyrics closes.
export function lyricsScrolled(){
  if(!S.lyricsOpen || shown.state !== 'timed') return;
  const now = Date.now();
  if(!touching && (now - handAt > HAND_MS || now < autoUntil)) return;
  if(!browsing){
    browsing = true;
    const frame = $('#lyricsFrame');
    if(frame) frame.classList.add('is-browsing');
  }
  aim();
  clearTimeout(browseTimer);
  browseTimer = setTimeout(() => endBrowsing(true), BROWSE_IDLE_MS);
}

function aim(){
  const host = $('#lyricsView');
  if(!host) return;
  const mid = host.scrollTop + host.clientHeight * AIM;
  let best = null, gap = Infinity;
  for(const row of rows.values()){
    if(row.dataset.t === undefined) continue;
    const d = Math.abs(row.offsetTop + row.offsetHeight / 2 - mid);
    if(d < gap){ gap = d; best = row; }
  }
  if(aimEl && aimEl !== best) aimEl.classList.remove('is-aim');
  aimEl = best;
  aimT = best ? Number(best.dataset.t) : null;
  if(best) best.classList.add('is-aim');
  const label = $('#lyricsAimTime');
  if(label) label.textContent = aimT === null ? '' : fmt(aimT);
}

function endBrowsing(refollow){
  clearTimeout(browseTimer);
  browseTimer = null;
  if(aimEl) aimEl.classList.remove('is-aim');
  aimEl = null;
  if(!browsing) return;
  browsing = false;
  const frame = $('#lyricsFrame');
  if(frame) frame.classList.remove('is-browsing');
  if(refollow && S.lyricsOpen && shown.state === 'timed') highlight(shown.at, false);
}

export function lyricsIsBrowsing(){ return browsing; }

// LY6: "Back to now" -- the words go back to the playing line
export function lyricsBackToNow(){ endBrowsing(true); }

// LY6: the jump button while browsing: the time to seek to, or null
export function lyricsAimTime(){
  if(!browsing || aimT === null) return null;
  const t = aimT;
  endBrowsing(false);
  shown.at = -2;   // so the seek's next sync scrolls to the line
  return t;
}

// The time a tap on a line should seek to, or null for anywhere else.
export function lyricsLineTime(target){
  const row = target && target.closest ? target.closest('.lyrics-line[data-t]') : null;
  if(!row) return null;
  const t = Number(row.dataset.t);
  if(!Number.isFinite(t)) return null;
  handAt = 0;
  endBrowsing(false);
  shown.at = -2;
  return t;
}

// LY6: while the progress bar is dragged, the words move with it and a
// bubble over the bar shows the line the song would land on
export function previewLyricsAt(sec){
  if(!S.lyricsOpen || shown.state !== 'timed' || !Number.isFinite(sec)) return;
  endBrowsing(false);
  previewPos = sec;
  syncLyrics();
  const bubble = $('#lyricsBubble');
  if(!bubble) return;
  let line = null;
  for(let k = lineAt(shown.lines, sec); k >= 0; k--) if(shown.lines[k].text){ line = shown.lines[k].text; break; }
  const time = $('#lyricsBubbleTime'), text = $('#lyricsBubbleText');
  if(time) time.textContent = fmt(sec);
  if(text) text.textContent = line || 'Intro';
  const t = current();
  const dur = t && t.duration;
  if(bubble.style && dur) bubble.style.setProperty('--at', Math.min(100, Math.max(0, sec / dur * 100)).toFixed(2) + '%');
  bubble.classList.add('on');
}

export function endLyricsPreview(){
  if(previewPos === null) return;
  previewPos = null;
  const bubble = $('#lyricsBubble');
  if(bubble) bubble.classList.remove('on');
}
