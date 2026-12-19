import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// LY4 (docs/43_LYRICS.md): the LRCLIB lookup. repo.js is mocked so the
// saved row can be checked; fetch is a stub passed in, so nothing here
// touches the network.
const puts = [];
mock.module(new URL('../../src/storage/repo.js', import.meta.url).href, {
  namedExports: { lyrics: { put: async (rec) => { puts.push(rec); }, get: async () => null, del: async () => {} } },
});
const { lookUpLyrics, lrclibUrl, pickLyrics, LRCLIB_GET, LRCLIB_CLIENT } = await import('../../src/lyrics/lrclib.js');

const SONG = {id: 'trk1', duration: 233.6, tags: {title: 'Bésame Mucho', artist: 'Cesária Évora', album: 'Mar Azul'}};
const reply = (status, body) => ({status, ok: status >= 200 && status < 300, json: async () => body});
function stub(res){
  const calls = [];
  const f = async (url, opts) => { calls.push({url, opts}); return typeof res === 'function' ? res(url, opts) : res; };
  f.calls = calls;
  return f;
}

test('LY4: the request is exactly one GET to /api/get with the four song fields', async () => {
  puts.length = 0;
  const f = stub(reply(404, {name: 'TrackNotFound'}));
  await lookUpLyrics(SONG, f);
  assert.equal(f.calls.length, 1);
  const u = new URL(f.calls[0].url);
  assert.equal(u.origin + u.pathname, LRCLIB_GET);
  assert.equal(u.origin, 'https://lrclib.net');
  assert.deepEqual([...u.searchParams.keys()].sort(), ['album_name', 'artist_name', 'duration', 'track_name']);
  assert.equal(u.searchParams.get('artist_name'), 'Cesária Évora');
  assert.equal(u.searchParams.get('track_name'), 'Bésame Mucho');
  assert.equal(u.searchParams.get('album_name'), 'Mar Azul');
  assert.equal(u.searchParams.get('duration'), '234');
  const o = f.calls[0].opts;
  assert.equal(o.method, 'GET');
  assert.equal(o.credentials, 'omit');
  assert.equal(o.referrerPolicy, 'no-referrer');
  assert.deepEqual(o.headers, {'Lrclib-Client': LRCLIB_CLIENT});
  assert.equal(o.body, undefined);
});

test('LY4: no album and an unusable length leave those fields out; no title or artist sends nothing', async () => {
  const u = new URL(lrclibUrl({id: 'x', duration: 0, tags: {title: ' Song ', artist: 'Artist'}}));
  assert.deepEqual([...u.searchParams.keys()].sort(), ['artist_name', 'track_name']);
  assert.equal(u.searchParams.get('track_name'), 'Song');
  assert.equal(lrclibUrl({id: 'x', duration: 9999, tags: {title: 'S', artist: 'A'}}).includes('duration'), false);
  assert.equal(lrclibUrl({id: 'x', tags: {title: 'S'}}), null);
  assert.equal(lrclibUrl({id: 'x'}), null);
  const f = stub(reply(200, {}));
  assert.deepEqual(await lookUpLyrics({id: 'x', tags: {artist: 'A'}}, f), {status: 'missing'});
  assert.equal(f.calls.length, 0);
});

test('LY4: synced lyrics win over plain, and are saved as timed with source lrclib', async () => {
  puts.length = 0;
  const synced = '[00:12.00] first line\n[00:15.50] second line';
  const f = stub(reply(200, {instrumental: false, plainLyrics: 'first line\nsecond line', syncedLyrics: synced}));
  assert.deepEqual(await lookUpLyrics(SONG, f), {status: 'found', timed: true});
  assert.deepEqual(puts, [{id: 'trk1', text: synced, timed: true, source: 'lrclib'}]);
});

test('LY4: plain lyrics alone are saved untimed', async () => {
  puts.length = 0;
  const f = stub(reply(200, {instrumental: false, plainLyrics: 'just words\nmore words', syncedLyrics: null}));
  assert.deepEqual(await lookUpLyrics(SONG, f), {status: 'found', timed: false});
  assert.deepEqual(puts, [{id: 'trk1', text: 'just words\nmore words', timed: false, source: 'lrclib'}]);
  assert.equal(pickLyrics({syncedLyrics: '   ', plainLyrics: ''}), null);
});

test('LY5: timedOnly saves synced lyrics but not plain ones, and says untimed', async () => {
  puts.length = 0;
  const plain = stub(reply(200, {instrumental: false, plainLyrics: 'just words', syncedLyrics: null}));
  assert.deepEqual(await lookUpLyrics(SONG, plain, {timedOnly: true}), {status: 'untimed'});
  assert.deepEqual(puts, []);
  const synced = '[00:12.00] first line';
  const timed = stub(reply(200, {instrumental: false, plainLyrics: 'first line', syncedLyrics: synced}));
  assert.deepEqual(await lookUpLyrics(SONG, timed, {timedOnly: true}), {status: 'found', timed: true});
  assert.deepEqual(puts, [{id: 'trk1', text: synced, timed: true, source: 'lrclib'}]);
});

test('LY4: not found, instrumental, refusals and empty replies save nothing', async () => {
  puts.length = 0;
  assert.deepEqual(await lookUpLyrics(SONG, stub(reply(404, {name: 'TrackNotFound'}))), {status: 'notfound'});
  assert.deepEqual(await lookUpLyrics(SONG, stub(reply(200, {instrumental: true, plainLyrics: null, syncedLyrics: null}))), {status: 'instrumental'});
  assert.deepEqual(await lookUpLyrics(SONG, stub(reply(200, {instrumental: false, plainLyrics: null, syncedLyrics: null}))), {status: 'notfound'});
  assert.deepEqual(await lookUpLyrics(SONG, stub(reply(429, {}))), {status: 'error'});
  assert.deepEqual(await lookUpLyrics(SONG, stub(reply(500, {}))), {status: 'error'});
  assert.deepEqual(await lookUpLyrics(SONG, stub(() => { throw new TypeError('Failed to fetch'); })), {status: 'error'});
  assert.deepEqual(await lookUpLyrics(SONG, stub({status: 200, ok: true, json: async () => { throw new SyntaxError('bad'); }})), {status: 'error'});
  assert.equal(puts.length, 0);
});

test('LY4: no answer within 8 seconds is given up on, and saves nothing', async () => {
  puts.length = 0;
  mock.timers.enable({apis: ['setTimeout']});
  try{
    const f = stub((url, opts) => new Promise((_r, reject) => {
      opts.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));
    const p = lookUpLyrics(SONG, f);
    await Promise.resolve();
    mock.timers.tick(7999);
    let settled = false;
    p.then(() => { settled = true; });
    await Promise.resolve();
    assert.equal(settled, false);
    mock.timers.tick(1);
    assert.deepEqual(await p, {status: 'error'});
  }finally{ mock.timers.reset(); }
  assert.equal(puts.length, 0);
});

test('LY4: offline sends nothing and says so', async () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {value: {onLine: false}, configurable: true, writable: true});
  try{
    const f = stub(reply(200, {}));
    assert.deepEqual(await lookUpLyrics(SONG, f), {status: 'offline'});
    assert.equal(f.calls.length, 0);
  }finally{
    if(desc) Object.defineProperty(globalThis, 'navigator', desc); else delete globalThis.navigator;
  }
});
