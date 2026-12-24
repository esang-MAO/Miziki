import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// LY2 (docs/43_LYRICS.md): Lyrics mode in the full player. util/dom.js is
// mocked to a small fake DOM (classes, dataset, children, the two
// querySelector shapes view.js uses, closest), util/motion.js to
// REDUCED=true (no crossfade timer), and read.js to a controllable reader.
function fakeEl(tag = 'div', cls = '', text = ''){
  const classes = new Set(String(cls).split(/\s+/).filter(Boolean));
  const attrs = {};
  const e = {
    tag, textContent: text, dataset: {}, kids: [], parent: null, scrollTop: 0,
    offsetTop: 0, offsetHeight: 20, clientHeight: 600, scrolledTo: null,
    style: { props: {}, setProperty(k, v){ this.props[k] = v; } },
    classList: {
      add(...cs){ cs.forEach(c => classes.add(c)); },
      remove(...cs){ cs.forEach(c => classes.delete(c)); },
      contains(c){ return classes.has(c); },
      toggle(c, on){ if(on === undefined) on = !classes.has(c); if(on) classes.add(c); else classes.delete(c); return on; },
    },
    setAttribute(k, v){ attrs[k] = String(v); },
    removeAttribute(k){ delete attrs[k]; },
    getAttribute(k){ return k in attrs ? attrs[k] : null; },
    appendChild(c){ c.parent = e; e.kids.push(c); return c; },
    replaceChildren(){ e.kids = []; },
    scrollTo(o){ e.scrolledTo = o; },
    all(){ return e.kids.flatMap(k => [k, ...k.all()]); },
    querySelector(sel){
      const di = /^\[data-i="(-?\d+)"\]$/.exec(sel);
      if(di) return e.all().find(k => k.dataset.i === di[1]) || null;
      if(sel === '.lyrics-line.is-current') return e.all().find(k => k.classList.contains('lyrics-line') && k.classList.contains('is-current')) || null;
      throw new Error('unexpected selector ' + sel);
    },
    closest(sel){
      if(sel === '.lyrics-lookup'){
        for(let n = e; n; n = n.parent) if(n.classList.contains('lyrics-lookup')) return n;
        return null;
      }
      if(sel !== '.lyrics-line[data-t]') throw new Error('unexpected selector ' + sel);
      for(let n = e; n; n = n.parent) if(n.classList.contains('lyrics-line') && n.dataset.t !== undefined) return n;
      return null;
    },
  };
  return e;
}
const elCache = new Map();
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: {
    $(sel){ if(!elCache.has(sel)) elCache.set(sel, fakeEl()); return elCache.get(sel); },
    el(tag, cls, text){ return fakeEl(tag, cls || '', text === undefined ? '' : text); },
  },
});
mock.module(new URL('../../src/util/motion.js', import.meta.url).href, {
  namedExports: { REDUCED: true },
});
let reader = async () => null;
mock.module(new URL('../../src/lyrics/read.js', import.meta.url).href, {
  namedExports: { readLyrics: (id) => reader(id) },
});

let lookup = async () => ({status: 'notfound'});
const lookups = [], lookupOpts = [];
mock.module(new URL('../../src/lyrics/lrclib.js', import.meta.url).href, {
  namedExports: { lookUpLyrics: (t, _fetch, opts) => { lookups.push(t); lookupOpts.push(opts || {}); return lookup(t, opts); } },
});

const { S } = await import('../../src/state.js');
const { toggleLyrics, exitLyrics, syncLyrics, lyricsShown, lyricsLineTime, lyricsLookupTap, updateLyricsUI,
  lyricsHand, lyricsScrolled, lyricsAimTime, lyricsBackToNow, lyricsIsBrowsing, previewLyricsAt, endLyricsPreview } =
  await import('../../src/lyrics/view.js');

const TIMED = {timed: true, lines: [{t: 1, text: 'one'}, {t: 5, text: ''}, {t: 9, text: 'three'}]};
// view.js keeps what it last showed by track id (reopening on the same
// track doesn't read the file again), so each test gets ids of its own.
let uid = 0;
const track = (id, title = 'Song') => ({id: id + '#' + (++uid), tags: {title, artist: 'Artist'}});
const flush = () => new Promise(r => setImmediate(r));
const host = () => elCache.get('#lyricsView');
const lines = () => host().all().filter(k => k.classList.contains('lyrics-line'));

function reset(tracks = [track('a')]){
  S.tracks = tracks; S.index = 0; S.pos = 0; S.focus = false;
  if(S.lyricsOpen) exitLyrics();
  elCache.clear();
  reader = async () => TIMED;
}

test('LY2: the pill turns Lyrics on and off: .lyrics-on and aria-pressed follow', async () => {
  reset();
  toggleLyrics();
  assert.equal(S.lyricsOpen, true);
  assert.ok(elCache.get('#playerOverlay').classList.contains('lyrics-on'));
  assert.equal(elCache.get('#lyricsPill').getAttribute('aria-pressed'), 'true');
  assert.ok(elCache.get('#focusPill').classList.contains('lyrics-hidden'));
  await flush();
  toggleLyrics();
  assert.equal(S.lyricsOpen, false);
  assert.equal(elCache.get('#playerOverlay').classList.contains('lyrics-on'), false);
  assert.equal(elCache.get('#lyricsPill').getAttribute('aria-pressed'), 'false');
});

test('LY2: Lyrics will not open with nothing playing, or while Focus is on', () => {
  reset([]);
  toggleLyrics();
  assert.equal(S.lyricsOpen, false);
  reset();
  S.focus = true;
  toggleLyrics();
  assert.equal(S.lyricsOpen, false);
  updateLyricsUI();
  assert.ok(elCache.get('#lyricsPill').classList.contains('lyrics-hidden'));
});

test('LY2: timed lyrics render as tappable lines, and the highlight follows S.pos', async () => {
  reset();
  toggleLyrics();
  assert.equal(lyricsShown().state, 'loading');
  await flush();
  assert.equal(lyricsShown().state, 'timed');
  assert.equal(host().dataset.state, 'timed');
  const rows = lines();
  assert.equal(rows.length, 3);
  assert.equal(rows[0].textContent, 'one');
  assert.equal(rows[0].dataset.t, '1');
  assert.ok(rows[1].classList.contains('lyrics-gap'));
  assert.equal(rows[1].dataset.t, undefined);
  assert.equal(elCache.get('#lyricsMetaSong').textContent, 'Song · Artist');
  assert.equal(elCache.get('#lyricsMetaSource').textContent, 'Lyrics from the file');
  // before the first line, nothing is current
  assert.equal(lines().filter(k => k.classList.contains('is-current')).length, 0);
  S.pos = 9.5; syncLyrics();
  assert.ok(rows[2].classList.contains('is-current'));
  assert.equal(rows[2].getAttribute('aria-current'), 'true');
  S.pos = 2; syncLyrics();
  assert.ok(rows[0].classList.contains('is-current'));
  assert.equal(rows[2].classList.contains('is-current'), false);
  assert.equal(rows[2].getAttribute('aria-current'), null);
  exitLyrics();
});

test('LY2: a tap on a line gives its time; anywhere else gives null', async () => {
  reset();
  toggleLyrics();
  await flush();
  const rows = lines();
  assert.equal(lyricsLineTime(rows[2]), 9);
  assert.equal(lyricsLineTime(rows[1]), null);   // a gap has no time
  assert.equal(lyricsLineTime(host()), null);
  assert.equal(lyricsLineTime(null), null);
  exitLyrics();
});

test('LY2: a track change loads the new track, and a stale read is ignored', async () => {
  reset([track('a', 'First'), track('b', 'Second')]);
  let releaseA;
  reader = (id) => id.startsWith('a#')
    ? new Promise(r => { releaseA = () => r(TIMED); })
    : Promise.resolve({timed: false, lines: [{t: null, text: 'plain words'}]});
  toggleLyrics();
  assert.ok(lyricsShown().id.startsWith('a#'));
  S.index = 1; syncLyrics();
  await flush();
  assert.ok(lyricsShown().id.startsWith('b#'));
  assert.equal(lyricsShown().state, 'untimed');
  releaseA();   // the first track's read finishes late
  await flush();
  assert.ok(lyricsShown().id.startsWith('b#'));
  assert.equal(lyricsShown().state, 'untimed');
  exitLyrics();
});

test('LY2: untimed lyrics show as a sheet with a note; no lyrics shows the empty state', async () => {
  reset();
  reader = async () => ({timed: false, lines: [{t: null, text: 'plain words'}, {t: null, text: ''}]});
  toggleLyrics();
  await flush();
  const all = host().all();
  assert.ok(all.some(k => k.classList.contains('lyrics-note')));
  assert.deepEqual(all.filter(k => k.classList.contains('lyrics-plain')).map(k => k.textContent), ['plain words', '']);
  assert.equal(lines().length, 0);
  assert.equal(elCache.get('#lyricsMetaSource').textContent, 'Lyrics from the file · not timed');
  exitLyrics();

  reset();
  reader = async () => { throw new Error('unreadable'); };
  lookup = async () => ({status: 'notfound'});
  toggleLyrics();
  await flush();
  assert.equal(lyricsShown().state, 'none');
  const title = host().all().find(k => k.classList.contains('lyrics-empty-title'));
  assert.equal(title.textContent, 'No lyrics for this song');
  const hint = host().all().find(k => k.classList.contains('lyrics-empty-hint'));
  assert.equal(hint.textContent, 'You can also add a .lrc file next to the song when you import it.');
  assert.equal(elCache.get('#lyricsMetaSource').textContent, '');
  exitLyrics();
});

test('LY2: closing Lyrics stops syncLyrics from doing anything', async () => {
  reset();
  toggleLyrics();
  await flush();
  exitLyrics();
  const before = lyricsShown();
  S.index = 0; S.tracks = [track('z')];
  syncLyrics();
  assert.equal(lyricsShown(), before);
});

// LY3: the bottom strip says when the words came from a .lrc file
test('LY3: lyrics from a .lrc file say so in the bottom strip', async () => {
  reset();
  reader = async () => ({...TIMED, source: 'lrc'});
  toggleLyrics();
  await flush();
  assert.equal(elCache.get('#lyricsMetaSource').textContent, 'Lyrics from the .lrc file');
  exitLyrics();
  reset();
  reader = async () => ({timed: false, lines: [{t: null, text: 'words'}], source: 'lrc'});
  toggleLyrics();
  await flush();
  assert.equal(elCache.get('#lyricsMetaSource').textContent, 'Lyrics from the .lrc file · not timed');
  exitLyrics();
});

// LY4: "Look up on LRCLIB" on the no-lyrics screen
const find = (cls) => host().all().find(k => k.classList.contains(cls));

// LY5 (Dec 19, 2026): the lookup runs as soon as Lyrics shows a song
// with none, instead of waiting for a tap
test('LY5: a song with no lyrics is looked up on LRCLIB as soon as Lyrics opens, and the screen says what is sent', async () => {
  reset();
  lookups.length = 0; lookupOpts.length = 0;
  let release;
  reader = async () => null;
  lookup = () => new Promise(r => { release = () => r({status: 'notfound'}); });
  toggleLyrics();
  await flush();
  assert.equal(lookups.length, 1);
  assert.equal(lookups[0].id, S.tracks[0].id);
  assert.equal(lookupOpts[0].timedOnly, false);
  assert.equal(find('lyrics-empty-title').textContent, 'Looking up lyrics on LRCLIB…');
  assert.equal(find('lyrics-lookup'), undefined, 'no button while it runs');
  assert.equal(find('lyrics-lookup-note').textContent,
    'Songs without lyrics are looked up on LRCLIB, a free lyrics library. Only the artist, title, album and length are sent.');
  release();
  await flush();
  assert.equal(find('lyrics-empty-title').textContent, 'No lyrics for this song');
  exitLyrics();
});

test('LY5: nothing is sent while Lyrics is closed', async () => {
  reset();
  lookups.length = 0;
  reader = async () => null;
  syncLyrics(true);
  await flush();
  assert.equal(lookups.length, 0);
});

test('LY5: a found lookup reloads the screen with the saved lyrics, labelled LRCLIB', async () => {
  reset();
  lookups.length = 0;
  let saved = false, release;
  reader = async () => saved ? {...TIMED, source: 'lrclib'} : null;
  lookup = () => new Promise(r => { release = () => { saved = true; r({status: 'found', timed: true}); }; });
  toggleLyrics();
  await flush();
  assert.equal(lookups.length, 1);
  release();
  await flush(); await flush();
  assert.equal(lyricsShown().state, 'timed');
  assert.equal(lyricsShown().source, 'lrclib');
  assert.equal(elCache.get('#lyricsMetaSource').textContent, 'Lyrics from LRCLIB');
  exitLyrics();
});

test('LY5: each empty answer gets its own plain line; only offline and errors offer "Try again"', async () => {
  const says = {
    notfound: "LRCLIB doesn't have lyrics for this song.",
    instrumental: 'LRCLIB lists this song as instrumental.',
    offline: "You're offline. Try again once you're connected.",
    error: "LRCLIB didn't answer. Try again in a moment.",
    missing: 'This song needs a title and artist before it can be looked up on LRCLIB.',
  };
  for(const [status, line] of Object.entries(says)){
    reset();
    reader = async () => null;
    lookup = async () => ({status});
    toggleLyrics();
    await flush();
    assert.equal(lyricsShown().state, 'none', status);
    assert.equal(find('lyrics-lookup-status').textContent, line, status);
    const retry = status === 'offline' || status === 'error';
    assert.equal(!!find('lyrics-lookup'), retry, status);
    if(retry) assert.equal(find('lyrics-lookup').textContent, 'Try again');
    exitLyrics();
  }
});

test('LY5: "Try again" asks once more; a settled answer is not asked again this session', async () => {
  reset();
  lookups.length = 0;
  reader = async () => null;
  lookup = async () => ({status: 'error'});
  toggleLyrics();
  await flush();
  assert.equal(lookups.length, 1);
  lookup = async () => ({status: 'notfound'});
  assert.equal(lyricsLookupTap(find('lyrics-lookup')), true);
  await flush();
  assert.equal(lookups.length, 2);
  assert.equal(find('lyrics-lookup-status').textContent, "LRCLIB doesn't have lyrics for this song.");
  // a tap anywhere else is not the button
  assert.equal(lyricsLookupTap(find('lyrics-empty-title')), false);
  exitLyrics();
  // reopening on the same song shows LRCLIB's answer without asking again
  S.lyricsOpen = false;
  toggleLyrics();
  await flush();
  assert.equal(lookups.length, 2);
  exitLyrics();
});

test('LY5: untimed lyrics inside the file ask LRCLIB for a timed version, and show it when found', async () => {
  reset();
  lookups.length = 0; lookupOpts.length = 0;
  let saved = false, release;
  reader = async () => saved ? {...TIMED, source: 'lrclib'} : {timed: false, lines: [{t: null, text: 'plain words'}], source: 'file'};
  lookup = () => new Promise(r => { release = () => { saved = true; r({status: 'found', timed: true}); }; });
  toggleLyrics();
  await flush();
  assert.equal(lookups.length, 1);
  assert.equal(lookupOpts[0].timedOnly, true);
  assert.equal(lyricsShown().state, 'untimed');
  assert.equal(find('lyrics-note').textContent, 'Looking for a timed version on LRCLIB…');
  release();
  await flush(); await flush();
  assert.equal(lyricsShown().state, 'timed');
  assert.equal(lyricsShown().source, 'lrclib');
  exitLyrics();
});

test('LY5: no timed version keeps the file\'s words; untimed lyrics from a .lrc file are left alone', async () => {
  reset();
  lookups.length = 0;
  reader = async () => ({timed: false, lines: [{t: null, text: 'plain words'}], source: 'file'});
  lookup = async () => ({status: 'untimed'});
  toggleLyrics();
  await flush();
  assert.equal(lookups.length, 1);
  assert.equal(lyricsShown().state, 'untimed');
  assert.equal(find('lyrics-note').textContent, "These lyrics aren't timed, so they don't follow along.");
  exitLyrics();

  reset();
  lookups.length = 0;
  reader = async () => ({timed: false, lines: [{t: null, text: 'mine'}], source: 'lrc'});
  toggleLyrics();
  await flush();
  assert.equal(lookups.length, 0);
  exitLyrics();
});

test('LY5: a lookup that finishes after the song changed leaves the new song alone', async () => {
  reset([track('a', 'First'), track('b', 'Second')]);
  reader = async (id) => id.startsWith('b#') ? {timed: true, lines: [{t: 1, text: 'b words'}]} : null;
  let release;
  lookup = () => new Promise(r => { release = () => r({status: 'notfound'}); });
  toggleLyrics();
  await flush();
  S.index = 1; syncLyrics();
  await flush();
  assert.ok(lyricsShown().id.startsWith('b#'));
  release();
  await flush();
  assert.ok(lyricsShown().id.startsWith('b#'));
  assert.equal(lyricsShown().state, 'timed');
  assert.equal(lyricsShown().lookup, undefined);
  exitLyrics();
});

// LY6 (Dec 19, 2026): centered lines, the playing line leads, browsing
// by hand and the progress bar's preview
const SONG = {timed: true, lines: [
  {t: 10, text: 'first'}, {t: 14, text: 'second'}, {t: 18, text: ''}, {t: 19, text: 'third'},
  {t: 23, text: ''}, {t: 40, text: 'fourth'}, {t: 44, text: 'fifth'}, {t: 48, text: 'sixth'}]};
const has = (row, c) => row.classList.contains(c);
const rowAt = (i) => host().all().find(k => k.dataset.i === String(i));
function openSong(lines = SONG){
  reset([{...track('s'), duration: 60}]);
  reader = async () => lines;
  toggleLyrics();
  return flush();
}

test('LY6: a long intro and a long break show three dots with a time; a short break has none', async () => {
  await openSong();
  const intro = rowAt(-1);
  assert.ok(has(intro, 'lyrics-dots'));
  assert.equal(intro.dataset.t, '0');
  assert.equal(intro.dots.length, 3);
  assert.ok(has(rowAt(4), 'lyrics-dots'), '17 seconds before "fourth"');
  assert.equal(rowAt(4).dataset.t, '23');
  assert.ok(has(rowAt(2), 'lyrics-gap'));
  assert.equal(has(rowAt(2), 'lyrics-dots'), false, 'one second before "third"');
  assert.equal(rowAt(2).dataset.t, undefined);
  // a song that starts singing straight away has no intro dots
  await openSong(TIMED);
  assert.equal(rowAt(-1), undefined);
  exitLyrics();
});

test('LY6: the playing line, the two after it and the sung ones each get their class', async () => {
  await openSong();
  S.pos = 14.5; syncLyrics();
  assert.ok(has(rowAt(1), 'is-current'));
  assert.ok(has(rowAt(0), 'is-past'));
  assert.ok(has(rowAt(-1), 'is-past'));
  assert.ok(has(rowAt(3), 'is-next1'), 'the short break is skipped when counting');
  assert.ok(has(rowAt(4), 'is-next2'), 'the dots count as a line');
  assert.equal(has(rowAt(5), 'is-next1') || has(rowAt(5), 'is-next2'), false);
  // inside a short break the line before stays lit
  S.pos = 18.5; syncLyrics();
  assert.ok(has(rowAt(1), 'is-current'));
  assert.equal(has(rowAt(2), 'is-current'), false);
  // inside a long break the dots are current
  S.pos = 30; syncLyrics();
  assert.ok(has(rowAt(4), 'is-current'));
  exitLyrics();
});

test('LY6: the playing line fills as it is sung, and the dots fill through a break', async () => {
  await openSong();
  S.pos = 10; syncLyrics();
  assert.equal(rowAt(0).style.props['--fill'], '0.0%');
  S.pos = 12; syncLyrics();   // half of 4 seconds, against 85% of the line
  assert.equal(rowAt(0).style.props['--fill'], '58.8%');
  S.pos = 13.9; syncLyrics();
  assert.equal(rowAt(0).style.props['--fill'], '100.0%');
  S.pos = 23.5; syncLyrics();
  assert.deepEqual(rowAt(4).dots.map(d => has(d, 'on')), [false, false, false]);
  S.pos = 33; syncLyrics();
  assert.deepEqual(rowAt(4).dots.map(d => has(d, 'on')), [true, true, false]);
  exitLyrics();
});

test('LY6: a tick on the bar for each sung line, placed by its time', async () => {
  await openSong();
  const ticks = elCache.get('#lyricsTicks').all();
  assert.equal(ticks.length, 6);
  assert.equal(ticks[0].style.left, '16.67%');
  // no ticks for untimed words
  reset([{...track('u'), duration: 60}]);
  reader = async () => ({timed: false, lines: [{t: null, text: 'plain'}], source: 'lrc'});
  toggleLyrics();
  await flush();
  assert.equal(elCache.get('#lyricsTicks').all().length, 0);
  exitLyrics();
});

test('LY6: only a hand scrolling the words starts browsing; the follow-along scroll does not', async () => {
  await openSong();
  lyricsScrolled();
  assert.equal(lyricsIsBrowsing(), false);
  lyricsHand('start');
  lyricsScrolled();
  assert.equal(lyricsIsBrowsing(), true);
  assert.ok(has(elCache.get('#lyricsFrame'), 'is-browsing'));
  lyricsHand('end');
  exitLyrics();
  assert.equal(lyricsIsBrowsing(), false);
  assert.equal(has(elCache.get('#lyricsFrame'), 'is-browsing'), false);
});

test('LY6: while browsing, the line at the aim point shows its time, and the jump button seeks there', async () => {
  await openSong();
  [-1, 0, 1, 2, 3, 4, 5, 6, 7].forEach((i, n) => { rowAt(i).offsetTop = n * 50; });
  S.pos = 11; syncLyrics();
  const view = host();
  const scrolled = view.scrolledTo;
  view.scrollTop = 72;   // aim point: 72 + 600 * 0.38 = 300, the "fourth" row's middle is 310
  lyricsHand('start');
  lyricsScrolled();
  assert.ok(has(rowAt(5), 'is-aim'));
  assert.equal(elCache.get('#lyricsAimTime').textContent, '0:40');
  // the playing line moves on but the words stay where the hand left them
  S.pos = 15; syncLyrics();
  assert.ok(has(rowAt(1), 'is-current'));
  assert.equal(view.scrolledTo, scrolled);
  lyricsHand('end');
  assert.equal(lyricsAimTime(), 40);
  assert.equal(lyricsIsBrowsing(), false);
  assert.equal(has(rowAt(5), 'is-aim'), false);
  exitLyrics();
});

test('LY6: "Back to now" ends browsing and scrolls back to the playing line', async () => {
  await openSong();
  rowAt(1).offsetTop = 400;
  S.pos = 15; syncLyrics();
  lyricsHand('start');
  lyricsScrolled();
  host().scrolledTo = null;
  lyricsBackToNow();
  assert.equal(lyricsIsBrowsing(), false);
  assert.equal(host().scrolledTo.top, 400 - 600 * 0.38 + 10);
  assert.equal(lyricsAimTime(), null, 'nothing to jump to once browsing ends');
  lyricsHand('end');
  exitLyrics();
});

test('LY6: dragging the bar moves the words and shows the line it would land on, without seeking', async () => {
  await openSong();
  S.pos = 11; syncLyrics();
  previewLyricsAt(45);
  assert.equal(S.pos, 11);
  assert.ok(has(rowAt(6), 'is-current'));
  const bubble = elCache.get('#lyricsBubble');
  assert.ok(has(bubble, 'on'));
  assert.equal(elCache.get('#lyricsBubbleTime').textContent, '0:45');
  assert.equal(elCache.get('#lyricsBubbleText').textContent, 'fifth');
  assert.equal(bubble.style.props['--at'], '75.00%');
  previewLyricsAt(3);
  assert.equal(elCache.get('#lyricsBubbleText').textContent, 'Intro');
  previewLyricsAt(30);
  assert.equal(elCache.get('#lyricsBubbleText').textContent, 'third', 'a break shows the line before it');
  endLyricsPreview();
  assert.equal(has(bubble, 'on'), false);
  syncLyrics();
  assert.ok(has(rowAt(0), 'is-current'), 'back to S.pos');
  exitLyrics();
});

test('LY6: a track change ends browsing and the preview', async () => {
  reset([{...track('a'), duration: 60}, {...track('b'), duration: 60}]);
  reader = async () => SONG;
  toggleLyrics();
  await flush();
  lyricsHand('start');
  lyricsScrolled();
  previewLyricsAt(20);
  S.index = 1; syncLyrics();
  assert.equal(lyricsIsBrowsing(), false);
  assert.equal(has(elCache.get('#lyricsBubble'), 'on'), false);
  lyricsHand('end');
  exitLyrics();
});

// LY7 (Ken, Dec 23): with timed words, no seek bar in Lyrics
test('LY7: timed lyrics hide the seek bar, its marks and ticks; plain lyrics keep it', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../src/styles/33-lyrics.css', import.meta.url), 'utf8');
  const rule = css.match(/([^{}]*)\{display:none\}\s*\.player-overlay\.lyrics-on:has\(#lyricsView\[data-state="timed"\]\) \.times/);
  assert.ok(rule, 'the LY7 rule is there');
  for(const sel of ['#scrub', '#markFlags', '.lyrics-scrub-aid'])
    assert.ok(rule[1].includes(':has(#lyricsView[data-state="timed"]) ' + sel), sel + ' hides with timed words');
  assert.ok(!/data-state="untimed"\][^{]*#scrub/.test(css), 'plain words keep the bar');
});

// LY8 (Ken, Dec 23): the words never show below the song line
test('LY8: the lyrics frame clips the words to its own box', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../src/styles/33-lyrics.css', import.meta.url), 'utf8');
  const rule = css.match(/\.player-overlay\.lyrics-on \.lyrics-frame\{([^}]*)\}/);
  assert.ok(rule);
  for(const d of ['overflow:hidden', 'contain:paint', 'clip-path:inset(0)']) assert.ok(rule[1].includes(d), d);
});
