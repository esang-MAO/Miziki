// Settings › Account and the sign-in sheet (src/profile/settings.js), with
// the social side off, as it ships.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakePage, fakeEl } from './fake-dom.js';

const { $, el } = fakePage();
const url = p => new URL('../../src/' + p, import.meta.url).href;
const did = [];
let status, profile, devices, backup, answers;
const api = name => async (...args) => { did.push([name, ...args]); return answers[name] || { ok: true }; };
globalThis.MizikiSocial = {
  status: () => status,
  getMyProfile: async () => ({ ok: true, profile }),
  getClient: () => ({ auth: { getUser: async () => ({ data: { user: { email: 'ken@example.com' } } }) } }),
  checkHandle: api('checkHandle'), sendCode: api('sendCode'), verifyCode: api('verifyCode'),
  createProfile: api('createProfile'), signOut: api('signOut'), signOutEverywhere: api('signOutEverywhere'),
  deleteAccount: api('deleteAccount'),
};
mock.module(url('util/dom.js'), { namedExports: { $, el } });
mock.module(url('profile/storefront.js'), { namedExports: { signInCard: () => el('div', 'sign-in-card') } });
mock.module(url('profile/screens.js'), { namedExports: { renderProfile: () => did.push(['renderProfile']) } });
mock.module(url('social/screens/home.js'), { namedExports: { renderHome(){}, clearHomeFeedCache: () => did.push(['clearFeed']) } });
mock.module(url('social/social-on.js'), { namedExports: { socialFeaturesOn: () => false } });
mock.module(url('profile/privacy-link.js'), { namedExports: { wirePrivacyLink(){} } });
mock.module(url('profile/legal-links.js'), { namedExports: { legalLinksRow: () => el('div') } });
mock.module(url('sync/backup.js'), { namedExports: {
  getBackupStatus: () => backup, listBackupDevices: async () => devices,
  removeBackupDevice: async id => { did.push(['removeDevice', id]); devices = devices.filter(d => d.deviceId !== id); return true; },
  dismissStaleDeviceNotice: async () => true,
} });
mock.module(url('shell/nav-stack.js'), { namedExports: {
  openLayer(){}, forceCloseLayer(){}, closeLayer: id => { did.push(['close', id]); closeSocialAuth(); },
} });
const { S } = await import('../../src/state.js');
const { renderSocialSettingsScreen, beginSocialSignIn, closeSocialAuth } = await import('../../src/profile/settings.js');

const MIN = 60e3, DAY = 24 * 60 * MIN;
const settle = () => new Promise(r => setTimeout(r, 5));
const names = () => did.map(d => d[0]);
async function screen(){ const body = fakeEl(); renderSocialSettingsScreen(body); await settle(); return body; }
beforeEach(() => {
  did.length = 0; answers = {}; devices = [];
  backup = { waiting: false, lastSyncedAt: Date.now() - 3 * MIN };
  status = { enabled: true, auth: 'ready', sync: 'idle' };
  profile = { handle: 'kenspins' };
  S.profile = { ...S.profile, username: '' }; S.profileView = { screen: 'account' };
});

test('signed out: the sign-in card, and nothing that needs an account', async () => {
  status.auth = 'signedOut'; profile = null;
  const body = await screen();
  assert.equal(body.all('.sign-in-card').length, 1);
  assert.equal(body.button('Sign out'), null);
  assert.doesNotMatch(body.textContent, /Devices|Delete account/);
});

test('signed in: handle, email and when it was last backed up, with one "ago"', async () => {
  const body = await screen();
  assert.equal(body.all('.sign-in-card').length, 0);
  assert.match(body.textContent, /@kenspins/);
  assert.match(body.textContent, /ken@example\.com/);
  assert.match(body.textContent, /Backed up · 3 mins ago(?! ago)/);
  assert.doesNotMatch(body.textContent, /Followers/);
});

test('devices: each with its last sync, and one untouched for a year can be removed', async () => {
  devices = [
    { deviceId: 'a', label: 'iPhone', isThisDevice: true, updatedAt: Date.now() - 2 * DAY },
    { deviceId: 'b', label: 'Old iPad', isStale: true, updatedAt: Date.now() - 400 * DAY },
  ];
  const body = await screen();
  assert.match(body.textContent, /iPhone \(this device\)Synced 2 days ago(?! ago)/);
  assert.match(body.textContent, /Old iPad hasn’t synced since/);
  await body.button('Remove').click(); await settle();
  assert.deepEqual(did, [['removeDevice', 'b']]);
  assert.doesNotMatch(body.textContent, /Old iPad/);
});

test('sign out goes back to Profile and drops the saved feed', async () => {
  const body = await screen();
  await body.button('Sign out').click();
  assert.deepEqual(names(), ['signOut', 'clearFeed', 'renderProfile']);
  assert.equal(S.profileView.screen, 'home');
});

test('delete account waits for the handle to be typed, and a failure says why', async () => {
  const body = await screen();
  const btn = body.button('Delete account'), box = body.all('input')[0];
  assert.equal(btn.disabled, true);
  await box.enter('@ken');
  assert.equal(btn.disabled, true);
  await box.enter('@KenSpins');
  assert.equal(btn.disabled, false);
  answers.deleteAccount = { ok: false, error: { message: 'No connection.' } };
  await btn.click();
  assert.match(body.textContent, /No connection\./);
  assert.deepEqual(names(), ['deleteAccount']);
});

test('signing in: email, code, handle, then done', async () => {
  status.auth = 'signedOut';
  const sheet = $('#socialAuthBody');
  const input = () => sheet.all('input')[0];
  beginSocialSignIn();
  answers.sendCode = { ok: false, error: { message: 'Enter a valid email address.' } };
  input().value = 'ken'; await sheet.button('Send code').click();
  assert.match(sheet.textContent, /Enter a valid email address\./);
  answers.sendCode = null;
  input().value = 'ken@example.com'; await sheet.button('Send code').click();
  assert.equal($('#socialAuthTitle').textContent, 'Check your email');
  answers.verifyCode = { ok: true, status: { auth: 'needsProfile' } };
  input().value = '123456'; await sheet.button('Verify').click();
  assert.deepEqual(did.at(-1), ['verifyCode', 'ken@example.com', '123456']);
  assert.equal($('#socialAuthTitle').textContent, 'Pick a handle');
  answers.checkHandle = { ok: true, available: false, reason: 'taken' };
  input().value = 'Taken'; await sheet.button('Finish').click();
  assert.match(sheet.textContent, /That handle is taken\./);
  answers.checkHandle = { ok: true, available: true };
  input().value = 'KenSpins'; await sheet.button('Finish').click();
  assert.deepEqual(did.find(d => d[0] === 'createProfile'), ['createProfile', { handle: 'kenspins', displayName: '' }]);
  assert.deepEqual(names().slice(-2), ['close', 'renderProfile']);
  assert.equal($('#socialAuthOverlay').classList.contains('open'), false);
});
