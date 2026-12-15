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
const lookups = [];
mock.module(new URL('../../src/lyrics/lrclib.js', import.meta.url).href, {
  namedExports: { lookUpLyrics: (t) => { lookups.push(t); return lookup(t); } },
});

const { S } = await import('../../src/state.js');
const { toggleLyrics, exitLyrics, syncLyrics, lyricsShown, lyricsLineTime, lyricsLookupTap, updateLyricsUI } =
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
  toggleLyrics();
  await flush();
  assert.equal(lyricsShown().state, 'none');
  const title = host().all().find(k => k.classList.contains('lyrics-empty-title'));
  assert.equal(title.textContent, 'No lyrics in this file');
  const hint = host().all().find(k => k.classList.contains('lyrics-empty-hint'));
  assert.equal(hint.textContent, 'Add a .lrc file next to the song when you import it.');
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

test('LY4: the no-lyrics screen offers the lookup and says what it sends, and nothing is sent until the tap', async () => {
  reset();
  lookups.length = 0;
  reader = async () => null;
  toggleLyrics();
  await flush();
  const btn = find('lyrics-lookup');
  assert.equal(btn.tag, 'button');
  assert.equal(btn.textContent, 'Look up on LRCLIB');
  assert.equal(btn.disabled, false);
  assert.equal(find('lyrics-lookup-note').textContent,
    'Sends the artist, title, album and length to LRCLIB, a free lyrics library. Nothing is sent until you tap the button.');
  assert.equal(find('lyrics-lookup-status').textContent, '');
  assert.equal(lookups.length, 0);
  // a tap anywhere else on the screen is not the button
  assert.equal(lyricsLookupTap(find('lyrics-empty-title')), false);
  assert.equal(lookups.length, 0);
  exitLyrics();
});

test('LY4: a found lookup reloads the screen with the saved lyrics, labelled LRCLIB', async () => {
  reset();
  lookups.length = 0;
  let saved = false, release;
  reader = async () => saved ? {...TIMED, source: 'lrclib'} : null;
  lookup = () => new Promise(r => { release = () => { saved = true; r({status: 'found', timed: true}); }; });
  toggleLyrics();
  await flush();
  assert.equal(lyricsLookupTap(find('lyrics-lookup')), true);
  assert.equal(lookups.length, 1);
  assert.equal(lookups[0].id, S.tracks[0].id);
  // while it runs: the button says so and can't be tapped twice
  assert.equal(find('lyrics-lookup').textContent, 'Looking up…');
  assert.equal(find('lyrics-lookup').disabled, true);
  lyricsLookupTap(find('lyrics-lookup'));
  assert.equal(lookups.length, 1);
  release();
  await flush(); await flush();
  assert.equal(lyricsShown().state, 'timed');
  assert.equal(lyricsShown().source, 'lrclib');
  assert.equal(elCache.get('#lyricsMetaSource').textContent, 'Lyrics from LRCLIB');
  exitLyrics();
});

test('LY4: each empty answer gets its own plain line, and the button comes back', async () => {
  const says = {
    notfound: "LRCLIB doesn't have lyrics for this song.",
    instrumental: 'LRCLIB lists this song as instrumental.',
    offline: "You're offline. Try again once you're connected.",
    error: "LRCLIB didn't answer. Try again in a moment.",
    missing: 'This song needs a title and artist before it can be looked up.',
  };
  for(const [status, line] of Object.entries(says)){
    reset();
    reader = async () => null;
    lookup = async () => ({status});
    toggleLyrics();
    await flush();
    lyricsLookupTap(find('lyrics-lookup'));
    await flush();
    assert.equal(lyricsShown().state, 'none', status);
    assert.equal(find('lyrics-lookup-status').textContent, line, status);
    assert.equal(find('lyrics-lookup').disabled, false, status);
    assert.equal(find('lyrics-lookup').textContent, 'Look up on LRCLIB', status);
    exitLyrics();
  }
});

test('LY4: a lookup that finishes after the song changed leaves the new song alone', async () => {
  reset([track('a', 'First'), track('b', 'Second')]);
  reader = async (id) => id.startsWith('b#') ? {timed: false, lines: [{t: null, text: 'b words'}]} : null;
  let release;
  lookup = () => new Promise(r => { release = () => r({status: 'notfound'}); });
  toggleLyrics();
  await flush();
  lyricsLookupTap(find('lyrics-lookup'));
  S.index = 1; syncLyrics();
  await flush();
  assert.ok(lyricsShown().id.startsWith('b#'));
  release();
  await flush();
  assert.ok(lyricsShown().id.startsWith('b#'));
  assert.equal(lyricsShown().state, 'untimed');
  assert.equal(lyricsShown().lookup, undefined);
  exitLyrics();
});
