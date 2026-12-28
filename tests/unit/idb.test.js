import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { DB } from '../../src/storage/idb.js';

// This file protects the most important rule in CLAUDE.md: an IndexedDB
// upgrade must never lose data. Each test gets its own fresh IDBFactory
// instance, assigned to the bare `indexedDB` global idb.js reads, so tests
// can't see each other's databases.
function freshIndexedDB(){
  const factory = new IDBFactory();
  globalThis.indexedDB = factory;
  return factory;
}

// DB is a singleton module export, reused across tests — reset its own
// open-connection state so a previous test's database handle is never
// mistaken for the current one.
function resetDB(){
  DB.db = null;
  DB.ok = false;
}

function openAtVersion(factory, name, version, upgrade){
  return new Promise((resolve, reject) => {
    const r = factory.open(name, version);
    r.onupgradeneeded = () => upgrade(r.result);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function reqProm(r){
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}

const ALL_STORES = ['achievements', 'artwork', 'collection', 'lyrics', 'meta', 'overlays', 'profile', 'sessions', 'tracks'];
const KEY_PATHS = { tracks:'id', meta:'k', sessions:'albumId', overlays:'id', artwork:'id', profile:'k', achievements:'albumId', collection:'albumId', lyrics:'id' };

test('fresh install: DB.open() creates database "miziki" at version 5 with all nine stores and key paths', async () => {
  freshIndexedDB();
  resetDB();
  const ok = await DB.open();
  assert.equal(ok, true);
  assert.equal(DB.ok, true);
  assert.equal(DB.db.version, 5);
  assert.deepEqual(Array.from(DB.db.objectStoreNames).sort(), ALL_STORES.slice().sort());
  for (const [name, keyPath] of Object.entries(KEY_PATHS)){
    const store = DB.db.transaction(name, 'readonly').objectStore(name);
    assert.equal(store.keyPath, keyPath, `${name} should have key path "${keyPath}"`);
  }
  DB.db.close();
});

test('upgrade from an older version keeps every existing record and adds only the missing stores', async () => {
  const factory = freshIndexedDB();
  resetDB();

  // seed a v3-shaped database — only tracks/meta/sessions existed back then — with real data in each
  const oldDb = await openAtVersion(factory, 'miziki', 3, (d) => {
    d.createObjectStore('tracks', { keyPath: 'id' });
    d.createObjectStore('meta', { keyPath: 'k' });
    d.createObjectStore('sessions', { keyPath: 'albumId' });
  });
  await reqProm(oldDb.transaction('tracks', 'readwrite').objectStore('tracks').put({ id: 't1', name: 'Song One' }));
  await reqProm(oldDb.transaction('meta', 'readwrite').objectStore('meta').put({ k: 'prefs', v: { mode: 'vinyl' } }));
  await reqProm(oldDb.transaction('sessions', 'readwrite').objectStore('sessions').put({ albumId: 'a1', count: 3 }));
  oldDb.close();

  const ok = await DB.open();
  assert.equal(ok, true);
  assert.equal(DB.db.version, 5);
  assert.deepEqual(Array.from(DB.db.objectStoreNames).sort(), ALL_STORES.slice().sort());

  // the records from before the upgrade are still exactly there
  assert.deepEqual(await DB.get('tracks', 't1'), { id: 't1', name: 'Song One' });
  assert.deepEqual(await DB.get('meta', 'prefs'), { k: 'prefs', v: { mode: 'vinyl' } });
  assert.deepEqual(await DB.get('sessions', 'a1'), { albumId: 'a1', count: 3 });

  // the newly-added stores exist and are usable (empty, not missing)
  assert.deepEqual(await DB.all('overlays'), []);
  assert.deepEqual(await DB.all('artwork'), []);
  assert.deepEqual(await DB.all('profile'), []);
  assert.deepEqual(await DB.all('achievements'), []);
  assert.deepEqual(await DB.all('collection'), []);
  assert.deepEqual(await DB.all('lyrics'), []);

  DB.db.close();
});

// LY3 (docs/43_LYRICS.md): version 4 -> 5 adds only the `lyrics` store. A
// real version-4 database, all eight of its stores holding data, keeps
// every row.
test('upgrade from version 4 to 5 adds the lyrics store and keeps every row of all eight version-4 stores', async () => {
  const factory = freshIndexedDB();
  resetDB();
  const v4 = { tracks:'id', meta:'k', sessions:'albumId', overlays:'id', artwork:'id', profile:'k', achievements:'albumId', collection:'albumId' };
  const oldDb = await openAtVersion(factory, 'miziki', 4, (d) => {
    for(const [name, keyPath] of Object.entries(v4)) d.createObjectStore(name, { keyPath });
  });
  const rows = {};
  for(const [name, keyPath] of Object.entries(v4)){
    rows[name] = { [keyPath]: name + '-1', note: 'kept ' + name };
    await reqProm(oldDb.transaction(name, 'readwrite').objectStore(name).put(rows[name]));
  }
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/flac' });
  await reqProm(oldDb.transaction('tracks', 'readwrite').objectStore('tracks').put({ id: 'song|1|1', blob }));
  oldDb.close();

  assert.equal(await DB.open(), true);
  assert.equal(DB.db.version, 5);
  assert.deepEqual(Array.from(DB.db.objectStoreNames).sort(), ALL_STORES.slice().sort());
  for(const name of Object.keys(v4)) assert.deepEqual(await DB.get(name, name + '-1'), rows[name], name + ' kept its row');
  const song = await DB.get('tracks', 'song|1|1');
  assert.equal(song.blob.size, 3);
  assert.deepEqual(await DB.all('lyrics'), []);
  assert.equal(await DB.put('lyrics', { id: 'song|1|1', text: '[00:01.00]hi', timed: true, source: 'lrc' }), true);
  assert.equal((await DB.get('lyrics', 'song|1|1')).text, '[00:01.00]hi');
  DB.db.close();
});

test('storage unavailable: indexedDB undefined makes every call a safe no-op, nothing throws', async () => {
  const saved = globalThis.indexedDB;
  delete globalThis.indexedDB;
  resetDB();
  try {
    assert.equal(typeof indexedDB, 'undefined');
    assert.equal(await DB.open(), false);
    assert.equal(DB.ok, false);
    assert.equal(await DB.put('tracks', { id: 'x' }), false);
    assert.equal(await DB.get('tracks', 'x'), null);
    assert.deepEqual(await DB.all('tracks'), []);
    assert.equal(await DB.del('tracks', 'x'), false);
    await DB.clear('tracks'); // resolves with no value; must not throw
  } finally {
    globalThis.indexedDB = saved;
  }
});

// RF5 (docs/12_REFINE.md, point 3): DB.blocked distinguishes "another tab
// already has this database open at an older version" (onblocked) from
// every other reason open() can fail -- it's the one case storage genuinely
// isn't unavailable, just unreachable from this tab for now.
test('DB.blocked is true when another connection blocks this open() (onblocked)', async () => {
  const factory = freshIndexedDB();
  resetDB();
  // simulate a second tab: an older-version connection left open
  const staleConn = await openAtVersion(factory, 'miziki', 3, (d) => {
    d.createObjectStore('tracks', { keyPath: 'id' });
  });
  const ok = await DB.open();
  assert.equal(ok, false);
  assert.equal(DB.ok, false);
  assert.equal(DB.blocked, true);
  staleConn.close();
});

test('DB.blocked resets to false on the next, unblocked open()', async () => {
  const factory = freshIndexedDB();
  resetDB();
  const staleConn = await openAtVersion(factory, 'miziki', 3, (d) => {
    d.createObjectStore('tracks', { keyPath: 'id' });
  });
  assert.equal(await DB.open(), false);
  assert.equal(DB.blocked, true);
  staleConn.close();
  assert.equal(await DB.open(), true);
  assert.equal(DB.blocked, false);
  DB.db.close();
});

// RF5, point 3: onversionchange -- another tab upgrading the database while
// this tab still holds an open connection to the old version. Closing this
// connection (rather than leaving it open) is what lets that other tab's
// own open() actually proceed instead of hanging on its own onblocked.
test('DB.open() installs an onversionchange handler that closes the connection, flags staleVersion, and notifies', async () => {
  const factory = freshIndexedDB();
  resetDB();
  assert.equal(await DB.open(), true);
  assert.equal(DB.ok, true);

  let notifiedKind = null;
  const unsubscribe = DB.onNotice(kind => { notifiedKind = kind; });

  // "another tab" starts an upgrade -- this fires this connection's own
  // onversionchange per the IndexedDB spec, since both opens share one
  // underlying database (same factory, same name).
  const newDb = await new Promise((resolve, reject) => {
    const r = factory.open('miziki', 6);
    r.onupgradeneeded = () => {};
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('unexpected onblocked -- the old connection should have closed itself'));
  });

  assert.equal(DB.ok, false, 'this connection must stop being usable once another tab is upgrading past it');
  assert.equal(DB.staleVersion, true);
  assert.equal(notifiedKind, 'staleVersion');

  // every DB.* method already treats ok:false as a safe no-op -- confirms
  // nothing here can fork data by writing against the stale connection
  assert.equal(await DB.put('tracks', { id: 'x' }), false);

  unsubscribe();
  newDb.close();
});

test('put/get/all/del/clear round-trip, including storing and reading back a Blob', async () => {
  freshIndexedDB();
  resetDB();
  await DB.open();

  await DB.put('tracks', { id: 't1', name: 'A' });
  await DB.put('tracks', { id: 't2', name: 'B' });
  assert.deepEqual(await DB.get('tracks', 't1'), { id: 't1', name: 'A' });
  assert.equal((await DB.all('tracks')).length, 2);

  const blob = new Blob(['hello'], { type: 'text/plain' });
  await DB.put('artwork', { id: 'art1', blob });
  const got = await DB.get('artwork', 'art1');
  assert.ok(got.blob instanceof Blob);
  assert.equal(await got.blob.text(), 'hello');

  assert.equal(await DB.del('tracks', 't1'), true);
  assert.equal(await DB.get('tracks', 't1'), undefined); // a real miss on an open store resolves undefined, not DB's own synthetic null
  assert.equal((await DB.all('tracks')).length, 1);

  await DB.clear('tracks');
  assert.deepEqual(await DB.all('tracks'), []);

  DB.db.close();
});

// Boot-time memory fix: main.js's restoreLibrary() reads 'tracks' via
// eachCursor() instead of all()/getAll(), so a large library's blobs are
// never all resident in memory at once. This proves the cursor walk visits
// every row exactly once, through mapFn, same as all() would show.
test('update changes a stored row in place, and never brings back one that is gone', async () => {
  freshIndexedDB();
  resetDB();
  await DB.open();
  await DB.put('tracks', { id: 'a', n: 1, kept: true });
  assert.equal(await DB.update('tracks', 'a', rec => { rec.n = 2; }), true);
  assert.deepEqual(await DB.get('tracks', 'a'), { id: 'a', n: 2, kept: true });
  const late = DB.update('tracks', 'a', rec => { rec.n = 3; });   // asked for first, so the delete wins
  await DB.del('tracks', 'a');
  await late;
  assert.equal(await DB.update('tracks', 'a', () => assert.fail('nothing to change')), false);
  assert.deepEqual(await DB.all('tracks'), []);
  DB.db.close(); DB.ok = false;
  assert.equal(await DB.update('tracks', 'a', () => {}), false);
});

test('eachCursor visits every row exactly once through mapFn, same data as all()', async () => {
  freshIndexedDB();
  resetDB();
  await DB.open();

  await DB.put('tracks', { id: 't1', name: 'A', blob: new Blob(['a']) });
  await DB.put('tracks', { id: 't2', name: 'B', blob: new Blob(['b']) });
  await DB.put('tracks', { id: 't3', name: 'C', blob: new Blob(['c']) });

  const seen = [];
  const mapped = await DB.eachCursor('tracks', row => { seen.push(row.id); return row.name; });

  assert.deepEqual(seen.sort(), ['t1', 't2', 't3']);
  assert.deepEqual(mapped.sort(), ['A', 'B', 'C']);
  assert.equal(mapped.length, (await DB.all('tracks')).length);

  DB.db.close();
});

test('eachCursor on storage-unavailable/empty store resolves [] rather than throwing', async () => {
  freshIndexedDB();
  resetDB();
  assert.deepEqual(await DB.eachCursor('tracks', row => row.id), []); // DB.ok is still false here

  await DB.open();
  assert.deepEqual(await DB.eachCursor('tracks', row => row.id), []); // open, but store is empty

  DB.db.close();
});

// BD9 (docs/38_BEFORE_THE_DOMAIN.md point 3): the booklet viewer is gone,
// but a device that had booklet pages before this PR keeps them, unread,
// in rows keyed 'booklet:<albumId>:<NNNN>' -- no IndexedDB version bump,
// no migration. This proves the artwork store still opens and reads a
// custom cover row exactly as before with leftover booklet rows sitting
// alongside it.
test('artwork store: opens and reads a custom cover row with leftover booklet rows alongside it', async () => {
  freshIndexedDB();
  resetDB();
  await DB.open();

  await DB.put('artwork', { id: 'booklet:al1:0000', blob: new Blob(['page0'], { type: 'image/jpeg' }) });
  await DB.put('artwork', { id: 'booklet:al1:0001', blob: new Blob(['page1'], { type: 'image/jpeg' }) });
  await DB.put('artwork', { id: 'cover:al1', blob: new Blob(['cover'], { type: 'image/jpeg' }) });

  const cover = await DB.get('artwork', 'cover:al1');
  assert.ok(cover.blob instanceof Blob);
  assert.equal(await cover.blob.text(), 'cover');

  const all = await DB.all('artwork');
  assert.equal(all.length, 3);

  DB.db.close();
});
