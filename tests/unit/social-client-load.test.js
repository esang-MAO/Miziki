// supabase-js loads only when something needs it: at launch with a saved
// sign-in, otherwise on the first call that reaches the server.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../../src/miziki-social.js', import.meta.url), 'utf8');
const URL_ = 'https://abc123.supabase.co', KEY = 'sb-abc123-auth-token';
const UID = '00000000-0000-0000-0000-000000000001';
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null };
const adapter = { load: async () => null, save: async () => {}, listAlbums: () => [], albumInfo: () => null };

let loads, calls, failNext, session;
function fakeLib(){
  return { createClient(url, key, opts){
    calls.push(['create', url, key, opts.auth.storageKey]);
    return {
      auth: {
        // the real one reports the saved session to the listener first
        onAuthStateChange(fn){ queueMicrotask(() => fn('INITIAL_SESSION', session)); },
        getSession: async () => ({ data: { session } }),
        signInWithOtp: async ({ email }) => { calls.push(['otp', email]); return { error: null }; },
        verifyOtp: async () => ({ data: { session: { user: { id: UID } } }, error: null }),
      },
      from: () => { const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data: { id: UID, handle: 'ken' }, error: null }) }; return b; },
      rpc: async name => { calls.push(['rpc', name]); return { data: [], error: null }; },
    };
  } };
}
const loadSupabase = async () => {
  loads++;
  if(failNext){ failNext = false; throw new TypeError('Importing a module script failed.'); }
  return fakeLib();
};
let n = 0;
async function fresh(opts = {}){
  // a new copy each time, the way every launch starts from nothing (the
  // file has no imports, so it can be loaded from its own text)
  await import('data:text/javascript,' + encodeURIComponent(SRC + '\n// launch ' + (++n)));
  const M = globalThis.MizikiSocial;
  const r = await M.init({ url: URL_, anonKey: 'pk', adapter, socialOn: false, loadSupabase, ...opts });
  return [M, r];
}
beforeEach(() => { store.clear(); loads = 0; calls = []; failNext = false; session = null; });

test('signed out: launch, Profile and the backup leave it alone', async () => {
  const [M, r] = await fresh();
  assert.equal(r.ok, true);
  assert.equal(M.status().enabled, true);
  assert.equal(M.status().auth, 'signedOut');
  assert.deepEqual(await M.getMyProfile(), { ok: true, profile: null });
  assert.equal(M.getClient(), null);
  M.libraryLoaded(); M.libraryChanged(); M.nowSpinning('a', 'b', 'night');
  assert.equal(loads, 0);
});

test('a saved sign-in loads it at launch and signs in', async () => {
  store.set(KEY, '{}'); session = { user: { id: UID } };
  const [M] = await fresh();
  assert.equal(loads, 1);
  assert.deepEqual(calls[0], ['create', URL_, 'pk', KEY]);
  assert.equal(M.status().auth, 'ready');
  assert.ok(M.getClient());
});

test('signing in loads it once, then signs in', async () => {
  const [M] = await fresh();
  const [a, b] = await Promise.all([M.sendCode('a@b.co'), M.sendCode('a@b.co')]);
  assert.equal(a.ok && b.ok, true);
  assert.equal(loads, 1);
  assert.equal((await M.verifyCode('a@b.co', '123456')).ok, true);
  assert.equal(loads, 1);
  assert.equal(M.status().auth, 'ready');
});

test('a failed load says so in plain words, and trying again works', async () => {
  const [M] = await fresh();
  failNext = true;
  const bad = await M.sendCode('a@b.co');
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'offline');
  assert.match(bad.error.message, /Check your connection/);
  assert.equal((await M.sendCode('a@b.co')).ok, true);
});

test('a failed load at launch leaves the app running without an account', async () => {
  store.set(KEY, '{}'); failNext = true;
  const [M, r] = await fresh();
  assert.equal(r.ok, false);
  assert.equal(M.status().enabled, false);
});

test('no keys: nothing to load, and every call answers "not configured"', async () => {
  const [M] = await fresh({ loadSupabase: undefined });
  assert.equal(M.status().enabled, false);
  assert.equal((await M.getMyProfile()).error.code, 'disabled');
  assert.equal(loads, 0);
});
