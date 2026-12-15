import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc, lineAt, hasWords } from '../../src/lyrics/lrc.js';

test('parseLrc reads [mm:ss], [mm:ss.xx] and [mm:ss.xxx] stamps as seconds', () => {
  const r = parseLrc('[00:05]one\n[00:12.34]two\n[01:02.500]three\n[00:20.5]four');
  assert.equal(r.timed, true);
  assert.deepEqual(r.lines, [
    {t: 5, text: 'one'}, {t: 12.34, text: 'two'}, {t: 20.5, text: 'four'}, {t: 62.5, text: 'three'},
  ]);
});

test('parseLrc gives each of several stamps on one line its own copy, in time order', () => {
  const r = parseLrc('[00:10.00][00:40.00]chorus\n[00:20.00]verse');
  assert.deepEqual(r.lines, [
    {t: 10, text: 'chorus'}, {t: 20, text: 'verse'}, {t: 40, text: 'chorus'},
  ]);
});

test('parseLrc skips header tags and keeps bracketed words that are not tags', () => {
  const r = parseLrc('[ar:Ada Kintu]\n[ti:Night Bus Home]\n[al:Late]\n[length:03:21]\n[by:someone]\n[00:01.00][Chorus]\n[00:02.00]words');
  assert.deepEqual(r.lines, [{t: 1, text: '[Chorus]'}, {t: 2, text: 'words'}]);
});

test('parseLrc applies [offset:] in milliseconds: positive shows lines sooner, negative later', () => {
  assert.deepEqual(parseLrc('[offset:+500]\n[00:10.00]a').lines, [{t: 9.5, text: 'a'}]);
  assert.deepEqual(parseLrc('[offset:-250]\n[00:10.00]a').lines, [{t: 10.25, text: 'a'}]);
  // never before the start of the track
  assert.deepEqual(parseLrc('[offset:2000]\n[00:01.00]a').lines, [{t: 0, text: 'a'}]);
});

test('parseLrc drops word-level <mm:ss.xx> stamps and keeps the words', () => {
  const r = parseLrc('[00:03.00]<00:03.00>Night <00:03.40>bus <00:03.90>home');
  assert.deepEqual(r.lines, [{t: 3, text: 'Night bus home'}]);
});

test('parseLrc keeps a stamped blank line (it ends the line before) and ignores unstamped rows in timed text', () => {
  const r = parseLrc('[00:01.00]a\nstray row\n[00:04.00]\n[00:09.00]b');
  assert.deepEqual(r.lines, [{t: 1, text: 'a'}, {t: 4, text: ''}, {t: 9, text: 'b'}]);
});

test('parseLrc returns text with no stamps as untimed lines, keeping one blank between verses', () => {
  const r = parseLrc('\n\nFirst line\r\nSecond line\n\n\n\nThird line\n\n');
  assert.equal(r.timed, false);
  assert.deepEqual(r.lines, [
    {t: null, text: 'First line'}, {t: null, text: 'Second line'}, {t: null, text: ''}, {t: null, text: 'Third line'},
  ]);
});

test('parseLrc of nothing has no words', () => {
  for(const v of ['', '   \n  ', null, undefined, '[ar:x]\n[ti:y]', '[00:01.00]\n[00:02.00]']){
    assert.equal(hasWords(parseLrc(v)), false, JSON.stringify(v));
  }
  assert.equal(hasWords(parseLrc('words')), true);
});

test('lineAt finds the line playing at a time: at, between and past the lines', () => {
  const lines = [{t: 2, text: 'a'}, {t: 5, text: 'b'}, {t: 5, text: 'b2'}, {t: 9, text: 'c'}];
  assert.equal(lineAt(lines, 0), -1);       // before the first line
  assert.equal(lineAt(lines, 2), 0);        // exactly at
  assert.equal(lineAt(lines, 3.9), 0);      // between
  assert.equal(lineAt(lines, 5), 2);        // two lines at one time: the later one
  assert.equal(lineAt(lines, 8.99), 2);
  assert.equal(lineAt(lines, 9), 3);
  assert.equal(lineAt(lines, 600), 3);      // past the last line
  assert.equal(lineAt([], 3), -1);
  assert.equal(lineAt([{t: null, text: 'untimed'}], 3), -1);
  assert.equal(lineAt(lines, NaN), -1);
});
