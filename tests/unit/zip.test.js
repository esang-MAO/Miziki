// docs/75_ZIP_IMPORT.md: library/zip.js reads a zip where it lies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readZip, openEntry, crc32, isZipName, audioType, zipTitle, tagsFromNames } from '../../src/library/zip.js';
import { zipFile, buildZip } from './zip-fixture.js';

const ALBUM = [['Nala - Tide - 01 Salt.flac', 'fLaC salt'], ['Nala - Tide - 02 Lamp.flac', 'fLaC lamp'], ['cover.jpg', 'jpeg']];
const textOf = async (zip, e) => (await openEntry(zip, e)).text();
const refuses = (file, code) => assert.rejects(readZip(file), e => e.code === code);

for(const [kind, opts] of [['stored', {}], ['squashed', { squash: true }], ['over-4 GB (zip64)', { zip64: true }]]){
  test(`a ${kind} zip gives back every file whole`, async () => {
    const zip = zipFile('a.zip', ALBUM, opts), entries = await readZip(zip);
    assert.deepEqual(entries.map(e => e.path), ALBUM.map(f => f[0]));
    for(const [i, e] of entries.entries()){
      assert.equal(await textOf(zip, e), ALBUM[i][1]);
      assert.equal(crc32(new TextEncoder().encode(ALBUM[i][1])), e.crc);
    }
  });
}

test('a stored song is read as a slice, never the whole zip', async () => {
  const zip = zipFile('a.zip', [['1.flac', 'x'.repeat(200000)], ['2.flac', 'y'.repeat(50)]]);
  const reads = [], slice = zip.slice.bind(zip);
  zip.slice = (a, b, t) => { reads.push(b - a); return slice(a, b, t); };
  const [, second] = await readZip(zip);
  await textOf(zip, second);
  assert.ok(Math.max(...reads) < 70000, `largest read was ${Math.max(...reads)} bytes`);
});

test('folders and the hidden copies a Mac adds are left out', async () => {
  const entries = await readZip(zipFile('a.zip', [['Tide/', ''], ['Tide/1.flac', 'a'], ['__MACOSX/Tide/._1.flac', 'b'], ['Tide/.DS_Store', 'c']]));
  assert.deepEqual(entries.map(e => e.path), ['Tide/1.flac']);
});

test('a download that stopped early, and a file that isn\'t a zip, are damaged', async () => {
  const whole = buildZip(ALBUM);
  await refuses(new File([whole.subarray(0, whole.length - 60)], 'a.zip'), 'damaged');
  await refuses(new File(['not a zip at all'], 'a.zip'), 'damaged');
  await refuses(new File(['x'], 'a.zip'), 'damaged');
});

test('a zip with a password says so', () => refuses(zipFile('a.zip', ALBUM, { locked: true }), 'locked'));

test('a squashed file that swells past its stated size is stopped', async () => {
  const zip = zipFile('a.zip', [['1.flac', 'x'.repeat(5000)]], { squash: true, lieAbout: '1.flac' });
  const [e] = await readZip(zip);
  await assert.rejects(openEntry(zip, e), err => err.code === 'damaged');
});

test('zip and song names are told apart by their endings', () => {
  assert.ok(isZipName('Nala - Tide.ZIP'));
  assert.equal(isZipName('zip.flac'), false);
  for(const n of ['a.flac', 'a.WAV', 'a.aiff', 'a.m4a', 'a.mp3', 'a.ogg']) assert.ok(audioType(n), n);
  assert.equal(audioType('Booklet.pdf'), null);
});

test('the zip\'s name gives the artist and album, a second download\'s number aside', () => {
  assert.deepEqual(zipTitle('Nala Sorel - Low Tide.zip'), { artist: 'Nala Sorel', album: 'Low Tide' });
  assert.deepEqual(zipTitle('Nala Sorel - Low Tide (1).zip'), { artist: 'Nala Sorel', album: 'Low Tide' });
  assert.deepEqual(zipTitle('album.zip'), { artist: '', album: 'album' });
});

test('Bandcamp\'s file names give a song its title, artist and number', () => {
  const zip = { artist: 'Nala', album: 'Tide' };
  assert.deepEqual(tagsFromNames('Nala - Tide - 03 Salt - Hour.aiff', zip), { title: 'Salt - Hour', artist: 'Nala', album: 'Tide', track: 3 });
  assert.deepEqual(tagsFromNames('07 Lamp.wav', zip), { title: 'Lamp', artist: 'Nala', album: 'Tide', track: 7 });
  assert.deepEqual(tagsFromNames('Lamp.wav', zip), { title: 'Lamp', artist: 'Nala', album: 'Tide', track: 0 });
});
