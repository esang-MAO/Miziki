import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { companyName, companyOfRecord, fitLine } from '../../src/record-art/company-ring.js';
import { ownHueTint, contrastRatio } from '../../src/ui/art-color.js';
import { S } from '../../src/state.js';

// FB3 (docs/81_FIVE_BOOKS.md): the record company around the cover.

test('companyName: the company alone, without a rights notice or the others it shares with', () => {
  assert.equal(companyName('Quay Records'), 'Quay Records');
  assert.equal(companyName('℗ 2015 Red Door'), 'Red Door');
  assert.equal(companyName('(P) 1998 Sahel Sound Co.'), 'Sahel Sound Co.');
  assert.equal(companyName('2004, Tidewater'), 'Tidewater');
  assert.equal(companyName('Tidewater; Red Door'), 'Tidewater');
  assert.equal(companyName('Tidewater / Red Door'), 'Tidewater');
  assert.equal(companyName('A&M/Octone'), 'A&M/Octone');
  assert.equal(companyName('4AD'), '4AD');
  assert.equal(companyName('1965 Records'), 'Records');
});

test('companyName: nothing to print when there is no company', () => {
  for(const s of ['', null, undefined, '[no label]', 'No Label', 'None', 'Self-Released', 'Self Released', 'Not On Label (Ona self-released)', 'Unknown', '--', '℗ 2015'])
    assert.equal(companyName(s), '', String(s));
});

test('companyOfRecord: the song\'s own first, else the first on its record', () => {
  S.tracks = [{ details: {} }, { details: { label: 'Quay', catalog: 'QY 014' } }, { details: { label: 'Red Door' } }, {}];
  assert.deepEqual(companyOfRecord([0, 1, 2], 2), { company: 'Red Door', catalog: '' });
  assert.deepEqual(companyOfRecord([0, 1, 2], 0), { company: 'Quay', catalog: 'QY 014' });
  assert.deepEqual(companyOfRecord([0, 3]), { company: '', catalog: '' });
  assert.deepEqual(companyOfRecord(null, 3), { company: '', catalog: '' });
  S.tracks = [];
});

test('fitLine: a long name gets smaller letters, then is cut', () => {
  assert.deepEqual(fitLine('Quay', 228), { text: 'QUAY', size: 13.5 });
  const long = fitLine('The Extraordinary Recording Co', 228);
  assert.ok(long.size < 13.5 && long.size >= 9.5 && !long.text.endsWith('…'));
  const cut = fitLine('x'.repeat(80), 228);
  assert.ok(cut.text.endsWith('…') && cut.text.length * 9.5 * .74 <= 228);
});

test('the ring keeps the cover\'s own hue and always carries the cream words', () => {
  for(let h = 0; h < 360; h += 15) for(const l of [.15, .4, .8]){
    const { from } = ownHueTint({ h, s: .8, l });
    assert.ok(contrastRatio('#EFE9DF', from) >= 7, h + ' ' + from);
  }
  assert.ok(contrastRatio('#EFE9DF', ownHueTint(null).from) >= 7);
  const [r, g, b] = [1, 3, 5].map(i => parseInt(ownHueTint({ h: 10, s: .6, l: .45 }).from.slice(i, i + 2), 16));
  assert.ok(r > g && r > b);
});

test('the back cover reads the company where the files put it', () => {
  const src = readFileSync(new URL('../../src/gatefold/back-cover.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('tags.label'));
});
