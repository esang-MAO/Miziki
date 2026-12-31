// SV4 (docs/78_SEASON_VIDEOS.md): a song in a season's or a year's video --
// which are offered, which part plays and when, and the sound itself.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const read = [];
mock.module(new URL('../../src/storage/repo.js', import.meta.url).href, {
  namedExports: { tracks: { audio: async id => { read.push(id); return id === 'gone' ? null : { arrayBuffer: async () => id }; } } },
});
const { S } = await import('../../src/state.js');
const { trackIdentityKey } = await import('../../src/record-art/tiers.js');
const { albumKey } = await import('../../src/library/album-key.js');
const { canRecordSong, songChoices, seasonSongs, songParts, songStart, songMenu, mixSong, liveSound } = await import('../../src/share/clip-song.js');

const track = (title, album, more) => Object.assign({ id: title, stored: true, duration: 200, details: {}, tags: { title, album, artist: 'Ivy', albumArtist: 'Ivy' } }, more);
const key = trackIdentityKey, names = list => list.map(t => t && t.tags.title);
let one, two, three, far, cloud, long;
beforeEach(() => {
  one = track('One', 'Red'); two = track('Two', 'Red'); three = track('Three', 'Blue'); far = track('Far', 'Green');
  cloud = track('Cloud', 'Red', { stored: false }); long = track('Long', 'Red', { duration: 3000 });
  Object.assign(S, { tracks: [one, two, three, far, cloud, long], trackPlayCounts: { [key(two)]: 9, [key(one)]: 2, [key(far)]: 50 }, playing: false });
  read.length = 0;
});
const recordsOf = (...tracks) => tracks.map(t => ({ albumId: albumKey(t) }));

test('songChoices: the most played first, then songs from the records, only ones on this phone', () => {
  assert.deepEqual(names(songChoices({ songKeys: ['no|such|song', key(three), key(cloud), key(long)], records: recordsOf(one) })), ['Three', 'Two', 'One']);
  assert.deepEqual(names(songChoices({ songKeys: [key(three), key(two)], records: recordsOf(one) }, 2)), ['Three', 'Two']);
  assert.deepEqual(songChoices({}), []);
  S.tracks.push(track('One', 'Red', { id: 'copy' }));
  assert.deepEqual(names(songChoices({ songKeys: [key(one)], records: recordsOf(one) })), ['One', 'Two'], 'a second copy is the same song');
});

test('seasonSongs: one a season, none twice, and null when it comes to one song', () => {
  const season = (songKeys, ...of) => ({ songKeys, records: recordsOf(...of) });
  assert.deepEqual(names(seasonSongs([season([key(two)]), season([key(two), key(three)]), season([]), season([key(far)])])), ['Two', 'Three', 'Three', 'Far']);
  assert.deepEqual(names(seasonSongs([season([]), season([key(two)]), season([key(one)])])), ['Two', 'Two', 'One'], 'a first season with none');
  assert.equal(seasonSongs([season([key(two)]), season([])]), null);
  assert.equal(seasonSongs([season([]), season([])]), null);
});

test('songMenu: a year can change songs at each side; a season is one song', () => {
  const season = k => ({ songKeys: [k], records: [] });
  const year = songMenu({ seasons: [season(key(one)), season(key(three))], songKeys: [key(three)], records: [] });
  assert.deepEqual(year.map(c => [c.label, names(c.songs)]), [['Each season’s own', ['One', 'Three']], ['Three', ['Three']]]);
  assert.deepEqual(songMenu({ songKeys: [key(two)], records: [] }).map(c => [c.label, c.by]), [['Two', 'Ivy']]);
  assert.deepEqual(songMenu({}), []);
});

test('songParts: each song fades under the next, and the last runs to the end', () => {
  assert.deepEqual(songParts([one], [0, 14, 26], 50).map(p => [p.track.id, p.at, p.lasts]), [['One', 0, 50]]);
  const parts = songParts([one, one, two], [0, 14, 26], 50);
  assert.deepEqual(parts.map(p => [p.track.id, p.at]), [['One', 0], ['Two', 26]], 'the same song goes on');
  assert.ok(parts[0].lasts > 26 && parts[0].lasts < 28);
  assert.equal(parts[1].lasts, 24);
});

test('songStart: a little before the hook, and never so late that it runs out', () => {
  assert.equal(songStart({ hookStart: 60 }, 200, 50), 55);
  assert.equal(songStart({ hookStart: 60 }, 200, 12), 57, 'a short part gets to it sooner');
  assert.equal(songStart({ hookStart: 180 }, 200, 50), 150);
  assert.equal(songStart({ hookStart: 2 }, 200, 50), 0);
  assert.equal(songStart({ headSilenceSec: 3 }, 200, 50), 3, 'not measured: from the first note');
  assert.equal(songStart(null, 20, 50), 0, 'shorter than the video');
});

const buffer = (seconds, rate = 100) => ({ sampleRate: rate, numberOfChannels: 2, length: seconds * rate, duration: seconds, getChannelData: () => Float32Array.from({ length: seconds * rate }, (_, i) => i) });
// the mixer's own context, writing down what it is asked for
const mixes = [];
let silent = false;
class Offline {
  constructor(channels, length, rate){ this.log = { channels, seconds: length / rate, sources: [], ramps: [] }; mixes.push(this.log); this.destination = {}; }
  createBuffer(_c, n, rate){ const b = { duration: n / rate, copyToChannel(d){ b.first = d[0]; } }; return b; }
  createGain(){ const { ramps } = this.log; return { connect: to => to, gain: { setValueAtTime(){}, linearRampToValueAtTime(v, t){ ramps.push([Number(v.toFixed(3)), Number(t.toFixed(2))]); } } }; }
  createBufferSource(){ const { sources } = this.log, s = { connect: to => to, start(t){ sources.push([s.buffer.first, s.buffer.duration, t]); } }; return s; }
  async startRendering(){ return { mixed: this.log, getChannelData: () => Float32Array.of(0, silent ? 0 : .5) }; }
}
globalThis.OfflineAudioContext = Offline;
const engine = { ensureContext: async () => {}, decodeAudioFile: async () => buffer(200) };

test('mixSong: only the seconds it needs of each song, as long as the video, silent at the end', async () => {
  one.details = { hookStart: 60, loudness: { lufs: -8, truePeakDb: 0 } };
  const { mixed } = await mixSong(songParts([one, two], [0, 14], 50), 50, engine);
  assert.deepEqual(read, ['One', 'Two']);
  assert.deepEqual([mixed.channels, mixed.seconds], [2, 50]);
  assert.deepEqual(mixed.sources.map(([from, , at]) => [from, at]), [[5620, 0], [0, 14]]);
  assert.ok(mixed.ramps[0][0] < 1, 'a loud song comes down to the level the player gives it');
  assert.deepEqual(mixed.ramps.at(-1), [0, 50]);
});

test('mixSong: uses a song that is already decoded, and leaves it as it was', async () => {
  one.buffer = buffer(100);
  await mixSong(songParts([one], [0], 15), 15, engine);
  assert.deepEqual(read, []);
  assert.equal(one.buffer.length, 10000);
});

test('mixSong: a missing file or one that will not decode is a SongError', async () => {
  await assert.rejects(mixSong(songParts([track('gone', 'Red')], [0], 15), 15, engine), { name: 'SongError' });
  await assert.rejects(mixSong(songParts([one], [0], 15), 15, { ensureContext: async () => {}, decodeAudioFile: async () => { throw new Error('no'); } }), { name: 'SongError' });
  silent = true;
  await assert.rejects(mixSong(songParts([one], [0], 15), 15, engine), { name: 'SongError' }, 'a song that comes out silent is said, not shared');
  silent = false;
});

test('liveSound: into a stream of its own, never the speakers', () => {
  let started = 0, stopped = 0, ended = 0;
  const out = { stop(){ ended++; } }, dest = { stream: { getAudioTracks: () => [out], getTracks: () => [out] } }, to = [];
  const ctx = { state: 'running', createMediaStreamDestination: () => dest, createBufferSource: () => ({ connect: n => to.push(n), disconnect(){}, start(){ started++; }, stop(){ stopped++; } }) };
  S.ctx = ctx;
  const sound = liveSound({});
  assert.deepEqual(to, [dest]); assert.equal(sound.tracks.length, 1); assert.equal(started, 0);
  sound.start(); assert.equal(sound.running(), true);
  sound.stop();
  assert.deepEqual([started, stopped, ended], [1, 1, 1]);
  ctx.state = 'interrupted';
  assert.equal(sound.running(), false);
});

test('canRecordSong: needs Web Audio that can feed a recorder', () => {
  assert.equal(canRecordSong({}), false);
  class AC { createMediaStreamDestination(){} }
  assert.equal(canRecordSong({ AudioContext: AC, MediaStream: class {} }), true);
  assert.equal(canRecordSong({ AudioContext: class {}, MediaStream: class {} }), false);
});
