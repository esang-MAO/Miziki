import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// read.js reaches a track's file only through storage/repo.js's
// tracks.audio() -- stopped at that door, so no IndexedDB is needed here.
const files = new Map();
// LY3: readLyrics() also reads the `lyrics` store (saved .lrc text) first.
const saved = new Map();
mock.module(new URL('../../src/storage/repo.js', import.meta.url).href, {
  namedExports: {
    tracks: { audio: async id => files.get(id) || null },
    lyrics: { get: async id => saved.get(id) || null },
  },
});
const { readEmbeddedLyrics, readLyricsFromBlob, readLyrics } = await import('../../src/lyrics/read.js');

// -- byte-fixture builders (same approach as tags.test.js: nothing real is
// committed, every file is synthesized to the smallest real shape) --------
function cat(chunks){
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0; for(const c of chunks){ out.set(c, o); o += c.length; }
  return out;
}
const ascii = s => new TextEncoder().encode(s);
const latin1 = s => Uint8Array.from([...s].map(c => c.charCodeAt(0)));
const utf16le = s => cat([new Uint8Array([0xFF, 0xFE]), new Uint8Array(new Uint16Array([...s].map(c => c.charCodeAt(0))).buffer)]);
const u32be = n => new Uint8Array([(n>>>24)&255, (n>>>16)&255, (n>>>8)&255, n&255]);
const u32le = n => new Uint8Array([n&255, (n>>>8)&255, (n>>>16)&255, (n>>>24)&255]);
const u24be = n => new Uint8Array([(n>>>16)&255, (n>>>8)&255, n&255]);
const synchsafe = n => new Uint8Array([(n>>>21)&127, (n>>>14)&127, (n>>>7)&127, n&127]);
const audio = n => new Uint8Array(n).fill(0x55);   // stands in for the music

function frame(id, payload){ return cat([ascii(id), u32be(payload.length), new Uint8Array(2), payload]); }
function uslt(text, enc = 0){
  const body = enc === 1 ? utf16le(text) : latin1(text);
  const desc = enc === 1 ? new Uint8Array([0xFF, 0xFE, 0, 0]) : new Uint8Array([0]);
  return frame('USLT', cat([new Uint8Array([enc]), ascii('eng'), desc, body]));
}
function sylt(entries, {enc = 0, format = 2} = {}){
  const str = s => enc === 1 ? cat([utf16le(s), new Uint8Array([0, 0])]) : cat([latin1(s), new Uint8Array([0])]);
  const parts = [new Uint8Array([enc]), ascii('eng'), new Uint8Array([format, 1]), str('')];
  for(const [ms, text] of entries) parts.push(str(text), u32be(ms));
  return frame('SYLT', cat(parts));
}
function id3(frames){
  const body = cat(frames);
  return cat([ascii('ID3'), new Uint8Array([3, 0, 0]), synchsafe(body.length), body]);
}
const mp3 = (frames, tail = 4096) => cat([id3(frames), audio(tail)]);

function flac(comments, {picture = 0, tail = 4096} = {}){
  const streamInfo = new Uint8Array(34);
  const vc = cat([u32le(4), ascii('test'), u32le(comments.length),
    ...comments.flatMap(c => { const b = ascii(c); return [u32le(b.length), b]; })]);
  const blocks = [cat([new Uint8Array([0]), u24be(34)]), streamInfo];
  if(picture) blocks.push(cat([new Uint8Array([6]), u24be(picture)]), audio(picture));
  blocks.push(cat([new Uint8Array([0x80 | 4]), u24be(vc.length)]), vc);
  return cat([ascii('fLaC'), ...blocks, audio(tail)]);
}

const box = (type, ...kids) => { const body = cat(kids); return cat([u32be(8 + body.length), latin1(type), body]); };
function m4a(lyrics, {tail = 4096} = {}){
  const items = [box('\xA9nam', box('data', u32be(1), new Uint8Array(4), ascii('Title')))];
  if(lyrics != null) items.push(box('\xA9lyr', box('data', u32be(1), new Uint8Array(4), ascii(lyrics))));
  const meta = box('meta', new Uint8Array(4), box('hdlr', new Uint8Array(25)), box('ilst', ...items));
  // the music ('mdat') before 'moov', as many encoders write it
  return cat([box('ftyp', ascii('M4A '), new Uint8Array(4)), box('mdat', audio(tail)), box('moov', box('mvhd', new Uint8Array(100)), box('udta', meta))]);
}

function wav(frames){
  const tag = id3(frames);
  const chunk = (id, b) => cat([ascii(id), u32le(b.length), b, b.length % 2 ? new Uint8Array(1) : new Uint8Array(0)]);
  const body = cat([ascii('WAVE'), chunk('fmt ', new Uint8Array(16)), chunk('data', audio(4097)), chunk('id3 ', tag)]);
  return cat([ascii('RIFF'), u32le(body.length), body]);
}

// A Blob that remembers how many bytes were read out of it.
function counted(bytes){
  const blob = new Blob([bytes]);
  const stats = {read: 0};
  return {stats, blob: {
    size: blob.size,
    slice(a, b){ const s = blob.slice(a, b); stats.read += s.size; return s; },
  }};
}

const LRC = '[00:01.00]Night bus home\n[00:04.50]Lights go by';

test('an MP3 with USLT reads as untimed lines', async () => {
  const r = await readLyricsFromBlob(new Blob([mp3([uslt('First line\nSecond line')])]));
  assert.deepEqual(r, {timed: false, lines: [{t: null, text: 'First line'}, {t: null, text: 'Second line'}]});
});

test('an MP3 with UTF-16 USLT holding LRC text reads as timed', async () => {
  const r = await readLyricsFromBlob(new Blob([mp3([uslt(LRC, 1)])]));
  assert.deepEqual(r, {timed: true, lines: [{t: 1, text: 'Night bus home'}, {t: 4.5, text: 'Lights go by'}]});
});

test('an MP3 with SYLT reads as timed, one line per entry, and beats a USLT in the same file', async () => {
  const file = mp3([uslt('Plain words'), sylt([[1000, 'Night bus home'], [4500, 'Lights go by']])]);
  const r = await readLyricsFromBlob(new Blob([file]));
  assert.deepEqual(r, {timed: true, lines: [{t: 1, text: 'Night bus home'}, {t: 4.5, text: 'Lights go by'}]});
});

test('a UTF-16 SYLT written a syllable at a time joins back into lines', async () => {
  const file = mp3([sylt([[1000, 'Night '], [1400, 'bus '], [1800, 'home'], [4500, '\nLights '], [5000, 'go by']], {enc: 1})]);
  const r = await readLyricsFromBlob(new Blob([file]));
  assert.deepEqual(r.lines, [{t: 1, text: 'Night bus home'}, {t: 4.5, text: 'Lights go by'}]);
});

test('a SYLT counted in MPEG frames is left out, and its USLT is used instead', async () => {
  const file = mp3([sylt([[10, 'x']], {format: 1}), uslt('Plain words')]);
  const r = await readLyricsFromBlob(new Blob([file]));
  assert.deepEqual(r, {timed: false, lines: [{t: null, text: 'Plain words'}]});
});

test('a FLAC with LRC text in LYRICS reads as timed, past a picture block', async () => {
  const r = await readLyricsFromBlob(new Blob([flac(['TITLE=x', 'LYRICS=' + LRC], {picture: 2048})]));
  assert.deepEqual(r, {timed: true, lines: [{t: 1, text: 'Night bus home'}, {t: 4.5, text: 'Lights go by'}]});
});

test('a FLAC prefers timed LYRICS over untimed UNSYNCEDLYRICS, whatever the order', async () => {
  const r = await readLyricsFromBlob(new Blob([flac(['UNSYNCEDLYRICS=Plain words', 'LYRICS=' + LRC])]));
  assert.equal(r.timed, true);
});

test('an M4A with (c)lyr reads its lyrics, with the music before the tags', async () => {
  const r = await readLyricsFromBlob(new Blob([m4a('Verse one\n\nVerse two')]));
  assert.deepEqual(r, {timed: false, lines: [{t: null, text: 'Verse one'}, {t: null, text: ''}, {t: null, text: 'Verse two'}]});
});

test('a WAV with an ID3 chunk reads its lyrics', async () => {
  const r = await readLyricsFromBlob(new Blob([wav([uslt(LRC)])]));
  assert.equal(r.timed, true);
  assert.equal(r.lines.length, 2);
});

test('files with no lyrics read as null', async () => {
  const none = [
    mp3([frame('TIT2', cat([new Uint8Array([0]), ascii('Title')]))]),
    mp3([uslt('   \n  ')]),
    flac(['TITLE=x']),
    m4a(null),
    wav([]),
    audio(5000),
    new Uint8Array(0),
  ];
  for(const [i, f] of none.entries()) assert.equal(await readLyricsFromBlob(new Blob([f])), null, 'file ' + i);
  assert.equal(await readLyricsFromBlob(null), null);
});

test('a cut-off file reads as null or as lyrics, never throws', async () => {
  const full = mp3([sylt([[1000, 'Night bus home']]), uslt('Plain words')], 0);
  for(let cut = 0; cut <= full.length; cut++){
    const r = await readLyricsFromBlob(new Blob([full.slice(0, cut)]));
    assert.ok(r === null || Array.isArray(r.lines), 'cut at ' + cut);
  }
});

test('only the tag bytes are read, never the music', async () => {
  const big = 2 * 1024 * 1024;
  for(const [name, bytes] of [
    ['mp3', mp3([uslt('Words')], big)],
    ['flac', flac(['LYRICS=Words'], {tail: big})],
    ['m4a', m4a('Words', {tail: big})],
  ]){
    const {blob, stats} = counted(bytes);
    const r = await readLyricsFromBlob(blob);
    assert.equal(r.lines[0].text, 'Words', name);
    assert.ok(stats.read < 4096, name + ' read ' + stats.read + ' bytes');
  }
});

test('readEmbeddedLyrics reads the stored file for a track id, and null for none', async () => {
  files.set('t1', new Blob([mp3([uslt('Hello')])]));
  assert.deepEqual(await readEmbeddedLyrics('t1'), {timed: false, lines: [{t: null, text: 'Hello'}]});
  assert.equal(await readEmbeddedLyrics('missing'), null);
});

// -- LY3: readLyrics() weighs a saved .lrc file against the file's own
// lyrics, in decision 8's order ---------------------------------------------
test('LY3: a saved .lrc file wins over timed lyrics inside the file', async () => {
  files.set('s1', new Blob([mp3([uslt(LRC)])]));
  saved.set('s1', {id: 's1', text: '[00:02.00]From the sidecar', timed: true, source: 'lrc'});
  const r = await readLyrics('s1');
  assert.equal(r.source, 'lrc');
  assert.deepEqual(r.lines, [{t: 2, text: 'From the sidecar'}]);
});

test('LY3: with no .lrc saved, the file\'s own lyrics come back marked as from the file', async () => {
  files.set('s2', new Blob([mp3([uslt('Plain words')])]));
  const r = await readLyrics('s2');
  assert.deepEqual(r, {timed: false, lines: [{t: null, text: 'Plain words'}], source: 'file'});
});

test('LY3: a saved row with no words in it is ignored, and nothing anywhere reads as null', async () => {
  files.set('s3', new Blob([mp3([uslt(LRC)])]));
  saved.set('s3', {id: 's3', text: '[ar:Someone]\n[ti:Nothing]', timed: false, source: 'lrc'});
  assert.equal((await readLyrics('s3')).source, 'file');
  assert.equal(await readLyrics('nowhere'), null);
});

test('LY3: a saved lookup (LY4) sits between the file\'s timed and untimed lyrics', async () => {
  files.set('s4', new Blob([mp3([uslt('Plain words')])]));
  saved.set('s4', {id: 's4', text: '[00:01.00]Looked up', timed: true, source: 'lrclib'});
  assert.equal((await readLyrics('s4')).source, 'lrclib');
  files.set('s5', new Blob([mp3([uslt(LRC)])]));
  saved.set('s5', {id: 's5', text: '[00:01.00]Looked up', timed: true, source: 'lrclib'});
  assert.equal((await readLyrics('s5')).source, 'file');
});
