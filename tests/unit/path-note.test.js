// ui/path-note.js: messages used to go only into a note inside Library
// tools, which is closed while you use the rest of the app, so nobody saw
// import progress, a file that couldn't be read, or the sleep timer.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const els = {};
function reset(){
  for(const id of ['#pathNote', '#pathToast', '#pathToastText']){
    els[id] = { textContent: '', className: '', style: { display: 'none' }, attrs: {},
      setAttribute(k, v){ this.attrs[k] = v; } };
  }
}
reset();
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: { $: sel => els[sel] || null },
});
const { setPathNote, noticeMs } = await import('../../src/ui/path-note.js');

beforeEach(t => { reset(); mock.timers.reset(); mock.timers.enable({ apis: ['setTimeout'] }); void t; });
const shown = () => els['#pathToast'].style.display !== 'none';

test('a message shows on screen as well as in Library tools, then goes', () => {
  setPathNote('Sleeping in 30 min');
  assert.equal(els['#pathNote'].textContent, 'Sleeping in 30 min');
  assert.equal(els['#pathToastText'].textContent, 'Sleeping in 30 min');
  assert.ok(shown());
  mock.timers.tick(noticeMs('Sleeping in 30 min'));
  assert.equal(shown(), false);
});

test('import progress stays up between files, isn\'t read aloud each time, and goes when the import ends', () => {
  setPathNote('Importing 1 of 2 — a.wav', false, 'progress');
  assert.equal(els['#pathToast'].attrs['aria-live'], 'off');
  mock.timers.tick(60000);
  assert.ok(shown());
  setPathNote();   // a library redraw partway through
  assert.ok(shown());
  setPathNote('', false, 'done');
  assert.equal(shown(), false);
  assert.equal(els['#pathNote'].textContent, '');
});

test('a problem at the end of an import replaces the progress and outlives a redraw', () => {
  setPathNote('Importing 2 of 2 — b.mp3', false, 'progress');
  setPathNote('Imported 1 of 2. Could not decode: b.mp3', true);
  assert.equal(els['#pathToast'].attrs['aria-live'], 'polite');
  setPathNote();
  setPathNote('', false, 'done');
  assert.ok(shown());
  mock.timers.tick(20000);
  assert.equal(shown(), false);
});

test('a routine step stays in the note only', () => {
  setPathNote('Decoding Song…', false, 'quiet');
  assert.equal(els['#pathNote'].textContent, 'Decoding Song…');
  assert.equal(shown(), false);
});

test('a problem stays up longer than a notice, and never past 20 seconds', () => {
  assert.ok(noticeMs('Could not decode x.', true) > noticeMs('Could not decode x.'));
  assert.equal(noticeMs('x'.repeat(5000), true), 20000);
});
