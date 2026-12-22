// SO1 (docs/52_SOCIAL_OFF.md): with the social side switched off,
// MizikiSocial still signs in and creates the account (so backup keeps
// working), but publishes nothing and answers every friend read "off"
// without a server call. Driven against a small recording stand-in for
// the Supabase client, so every call that would reach the server is seen.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// sticker.js's own imports are about the sheet and the night dimming,
// not about whether a badge exists -- stopped at the door.
mock.module(new URL('../../src/shell/nav-stack.js', import.meta.url).href, {
  namedExports: { openLayer(){}, closeLayer(){} },
});
mock.module(new URL('../../src/sundown/solar.js', import.meta.url).href, {
  namedExports: { currentDayPosition(){ return { phase: 'midday' }; } },
});
mock.module(new URL('../../src/sundown/day.js', import.meta.url).href, {
  namedExports: { isAfterSunset(){ return false; } },
});

const UID = '00000000-0000-0000-0000-000000000001';
const calls = [];          // every call that would reach the server
let profileRow = null;

function table(name){
  let row = null;
  const b = {
    select(){ return b; }, eq(){ return b; }, neq(){ return b; }, in(){ return b; },
    gt(){ return b; }, ilike(){ return b; }, limit(){ return b; }, order(){ return b; },
    insert(r){ calls.push(['insert', name, r]); row = r; return b; },
    update(r){ calls.push(['update', name, r]); row = r; return b; },
    upsert(r){ calls.push(['upsert', name, r]); return b; },
    delete(){ calls.push(['delete', name]); return b; },
    maybeSingle(){ calls.push(['read', name]); return Promise.resolve({ data: name === 'profiles' ? profileRow : null, error: null }); },
    single(){
      if(name === 'profiles' && row) profileRow = { id: UID, visibility: 'friends', ...(profileRow || {}), ...row };
      return Promise.resolve({ data: profileRow, error: null });
    },
    then(res, rej){ calls.push(['read', name]); return Promise.resolve({ data: [], error: null }).then(res, rej); },
  };
  return b;
}
const sb = {
  from(name){ return table(name); },
  rpc(name, args){ calls.push(['rpc', name, args]); return Promise.resolve({ data: null, error: null }); },
  auth: {
    onAuthStateChange(){},
    getSession(){ return Promise.resolve({ data: { session: { user: { id: UID } } } }); },
  },
  storage: { from(){ return { list: async () => ({ data: [] }), remove: async () => ({}) }; } },
};
const adapter = {
  load: async () => null, save: async () => {},
  listAlbums: () => [{ id: 'a1', title: 'Kind of Blue', artist: 'Miles Davis', tier: 1, addedAt: 1, sessions: 9, metal: 'bronze', lastPlayed: null, credits: [], format: null }],
  albumInfo: () => ({ id: 'a1', title: 'Kind of Blue', artist: 'Miles Davis' }),
};

await import('../../src/miziki-social.js');
const M = globalThis.MizikiSocial;
await M.init({ sb, adapter, socialOn: false,
  timing: { syncDebounce: 5, backoff: [10], spinDebounce: 5, spinHeartbeat: 10000, spinPausedClear: 10, spinTtlSeconds: 600 } });
const wait = ms => new Promise(r => setTimeout(r, ms));
const published = () => calls.filter(c => c[0] !== 'read');

test('status says the social side is off, while the account itself still signs in', () => {
  const s = M.status();
  assert.equal(s.enabled, true);
  assert.equal(s.socialOn, false);
  assert.equal(s.auth, 'needsProfile');
});

test('the backup engine still gets the signed-in client', () => {
  assert.equal(M.getClient(), sb);
});

test('creating the account writes only the handle and name, and starts no crate sync', async () => {
  calls.length = 0;
  const r = await M.createProfile({ handle: 'kenspins', displayName: 'Ken' });
  assert.equal(r.ok, true);
  assert.equal(M.status().auth, 'ready');
  M.libraryLoaded(); M.libraryChanged(); M.listeningChanged();
  await wait(40);
  assert.deepEqual(published(), [['insert', 'profiles', { id: UID, handle: 'kenspins', display_name: 'Ken' }]]);
});

test('nothing is published: crate sync, now spinning, rhythm and room choices', async () => {
  calls.length = 0;
  const sync = await M.syncNow();
  assert.equal(sync.error.code, 'social_off');
  M.setSetting('shareNowSpinning', true);
  M.nowSpinning('a1', 'So What', 'night');
  await wait(30);
  const rhythm = await M.setListeningRhythm({ verdict: 'night owl', shares: { night: 1 } });
  assert.equal(rhythm.error.code, 'social_off');
  const room = await M.updateProfile({ turntable: 'console', shelfFinish: 'teak', visibility: 'public', showDiggingList: true });
  assert.equal(room.ok, true);
  assert.equal(room.skipped, true);
  assert.deepEqual(published(), []);
});

test('the display name can still be changed', async () => {
  calls.length = 0;
  const r = await M.updateProfile({ displayName: 'Kenneth', turntable: 'console' });
  assert.equal(r.ok, true);
  assert.deepEqual(published(), [['update', 'profiles', { display_name: 'Kenneth' }]]);
});

test('every friend read and write answers "off" without calling the server', async () => {
  calls.length = 0;
  const answers = await Promise.all([
    M.searchProfiles('ma'), M.follow('x'), M.listRequests(), M.listFollowers(), M.listFollowing(),
    M.listBlocked(), M.loadProfile('someone'), M.crate('x'), M.creditFriends('quincy', 'Producer'),
    M.homeFeed(), M.addToDigging('r', 'x'), M.listDigging(), M.nowSpinningForFriends(['x']),
    M.friendsStickerCounts(['r']), M.friendsStickerDetail('r'), M.friendsStickerCountsByKeys(['k']),
    M.getCountInStickers(), M.setCountInStickers(false), M.getListeningRhythm(UID), M.report({}),
  ]);
  answers.forEach(a => assert.equal(a.error.code, 'social_off'));
  assert.deepEqual(calls, []);
});

test('friend stickers stay hidden while the social side is off', async () => {
  const { stickerBadge } = await import('../../src/social/sticker.js');
  assert.equal(stickerBadge('r1', 3), null);
});

test('the account screen and privacy wording come from one switch', async () => {
  const { socialFeaturesOn } = await import('../../src/social/social-on.js');
  assert.equal(socialFeaturesOn(), false);
});

test('showSocialOnly: marked controls are hidden while social is off, and back when it is on', async () => {
  const { showSocialOnly } = await import('../../src/social/social-on.js');
  const marked = [{ style: {} }, { style: {} }];
  const asked = [];
  const root = { querySelectorAll(sel){ asked.push(sel); return marked; } };
  const real = M.status;
  try{
    M.status = () => ({ socialOn: false });
    showSocialOnly(root);
    assert.deepEqual(marked.map(n => n.style.display), ['none', 'none']);
    M.status = () => ({ socialOn: true });
    showSocialOnly(root);
    assert.deepEqual(marked.map(n => n.style.display), ['', '']);
  }finally{ M.status = real; }
  assert.deepEqual([...new Set(asked)], ['[data-social-only]']);
});

test('the page marks every control that is only about friends', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../../miziki.html', import.meta.url), 'utf8');
  assert.match(html, /id="privateSpinRow" data-social-only/);
  assert.match(html, /data-social-only>Friends still see Auto\./);
});

// WX1 sends a rounded location to Open-Meteo, so Privacy can't say that
// location never leaves the device.
test('Privacy says what the weather lookup is sent', () => {
  const text = readFileSync(new URL('../../src/profile/privacy.js', import.meta.url), 'utf8');
  assert.doesNotMatch(text, /your location never leave/);
  assert.match(text, /rounded to about 10 km/);
});

test('the Account page offers sign-in while signed out', () => {
  const text = readFileSync(new URL('../../src/profile/settings.js', import.meta.url), 'utf8');
  const page = text.slice(text.indexOf('export function renderSocialSettingsScreen('));
  assert.match(page, /status\.enabled && status\.auth !== 'ready'\) body\.appendChild\(signInCard\(/);
});
