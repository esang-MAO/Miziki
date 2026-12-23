// MZF-1 (docs/70_MIZIKI_FORMAT.md): the record format's engine against its
// test set. Each case in tests/fixtures/format-corpus.json is an album
// shape and the record it must make; a change that alters one of them
// changes the format, and bumps its version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { planRecord, FORMAT_VERSION, baseSongTitle, editionBaseTitle, isNewEditionOf, singleBaseTitle } =
  await import('../../src/format/plan.js');
const { formatWireCode } = await import('../../src/record-art/format.js');
const corpus = JSON.parse(readFileSync(new URL('../fixtures/format-corpus.json', import.meta.url), 'utf8'));

const sec = s => { const [m, x] = s.split(':').map(Number); return m * 60 + x; };
const fmt = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
const rec = r => r && { format: formatWireCode(r.format), sides: r.sides.map(s => [s.label, s.idx.map(i => i + 1), fmt(s.sec)]) };

test('MZF-1: the test set is for this version of the format', () => {
  assert.equal(FORMAT_VERSION, 'MZF-1');
  assert.equal(corpus.version, FORMAT_VERSION);
  assert.ok(corpus.cases.length >= 30);
});

for(const c of corpus.cases){
  test('MZF-1 test set: ' + c.name, () => {
    const tracks = c.tracks.map(([title, len, disc, head, tail]) => ({ title, duration: sec(len), disc, headSilenceSec: head, tailSilenceSec: tail }));
    const p = planRecord(tracks);
    assert.deepEqual({ main: rec(p.main), extras: rec(p.extras), versions: rec(p.versions) }, c.expect);
  });
}

test('MZF-1: the same tracks always give the same record', () => {
  const c = corpus.cases.find(x => x.name.startsWith('Deluxe with bonus tracks and versions'));
  const tracks = c.tracks.map(([title, len, disc, head, tail]) => ({ title, duration: sec(len), disc, headSilenceSec: head, tailSilenceSec: tail }));
  assert.deepEqual(planRecord(tracks), planRecord(tracks.map(t => ({ ...t }))));
});

test('MZF-1: no side runs past 22:00 where another split exists', () => {
  for(const c of corpus.cases){
    const tracks = c.tracks.map(([title, len, disc]) => ({ title, duration: sec(len), disc }));
    const p = planRecord(tracks);
    if(!p.main) continue;
    p.main.sides.forEach(s => {
      if(s.idx.length > 1) assert.ok(s.sec <= 22 * 60, c.name + ': side ' + s.label + ' is ' + fmt(s.sec));
    });
  }
});

test('baseSongTitle sets version words aside', () => {
  assert.equal(baseSongTitle('Lagos Rain (Club Mix)'), 'lagos rain');
  assert.equal(baseSongTitle('Lagos Rain - Radio Edit'), 'lagos rain');
  assert.equal(baseSongTitle('Lagos Rain [Extended]'), 'lagos rain');
  assert.equal(baseSongTitle('Rain - Lagos'), 'rain lagos', 'a dash that names no version stays');
});

test('New editions: the title without its edition words, by the same album artist', () => {
  assert.equal(editionBaseTitle('Golden Hour (Deluxe Edition)'), 'golden hour');
  assert.equal(editionBaseTitle('Golden Hour - 10th Anniversary'), 'golden hour');
  assert.equal(editionBaseTitle('Golden Hour [Remastered]'), 'golden hour');
  assert.equal(editionBaseTitle('Golden Hour (Live in Lagos)'), 'golden hour live in lagos', 'not an edition word');
  assert.equal(isNewEditionOf('Golden Hour (Deluxe)', 'Ade Okonkwo', 'Golden Hour', 'Ade Okonkwo'), true);
  assert.equal(isNewEditionOf('Golden Hour (Deluxe)', 'Someone Else', 'Golden Hour', 'Ade Okonkwo'), false);
  assert.equal(isNewEditionOf('Golden Hour', 'Ade Okonkwo', 'Golden Hour', 'Ade Okonkwo'), false, 'the same title is the same record already');
  assert.equal(isNewEditionOf('Golden Hours', 'Ade Okonkwo', 'Golden Hour', 'Ade Okonkwo'), false);
});

test('Singles pocket: the song a single is named for', () => {
  assert.equal(singleBaseTitle('Ocean Floor - Single'), 'ocean floor');
  assert.equal(singleBaseTitle('Ocean Floor (Radio Edit) - EP'), 'ocean floor');
  assert.equal(singleBaseTitle('Ocean Floor'), 'ocean floor');
});
