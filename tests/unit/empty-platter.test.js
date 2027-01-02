// The one empty player screen, shared by the end of the queue, the last
// song removed and Forget library (src/shell/empty-platter.js).
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const els = new Map();
function fakeEl(){
  const classes = new Set();
  return { textContent: 'old', style: {display: ''}, attrs: {src: 'blob:x'},
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    removeAttribute(n){ delete this.attrs[n]; } };
}
const $ = sel => { if(!els.has(sel)) els.set(sel, fakeEl()); return els.get(sel); };
const url = p => new URL('../../src/' + p, import.meta.url).href;
const log = [];
mock.module(url('util/dom.js'), { namedExports: { $, el: () => fakeEl() } });
mock.module(url('record-art/etchings.js'), { namedExports: { applyDeadWaxEtching: t => log.push(['etching', t]) } });
mock.module(url('record-art/company-ring.js'), { namedExports: { paintCompanyRing(){}, companyOfRecord(){ return {}; } } });
mock.module(url('player/marks-ui.js'), { namedExports: { renderMarks: t => log.push(['marks', t]) } });
// closing the player lands the record, which shows the disc and sleeve again
mock.module(url('shell/nav-stack.js'), { namedExports: { forceCloseLayer: id => {
  log.push(['close', id]);
  $('#platterBox').classList.remove('disc-hidden'); $('#sleeve').style.display = 'flex';
} } });
const { showEmptyPlatter } = await import('../../src/shell/empty-platter.js');

const CONTROLS = ['#playerShareIconBtn', '#queueBtn', '#playerQueueBtn', '#sleepTimerBtn', '#trackInfoBtn', '#playerFavBtn'];

test('every trace of the last song goes, even after closing the player shows the disc again', () => {
  $('#label').classList.add('has-art');
  showEmptyPlatter();
  assert.equal($('#trackName').textContent, 'Nothing on the platter');
  for(const s of ['#trackBy', '#trackSpec', '#nowSideKicker', '#labelTitle']) assert.equal($(s).textContent, '', s);
  assert.equal($('#label').classList.contains('has-art'), false);
  assert.equal('src' in $('#labelArt').attrs, false);
  assert.equal($('#platterBox').classList.contains('disc-hidden'), true);
  assert.equal($('#sleeve').style.display, 'none');
  for(const s of CONTROLS) assert.equal($(s).style.display, 'none', s);
  assert.deepEqual(log, [['etching', null], ['close', 'player'], ['marks', null]]);
});

test('desktop keeps the player open on the empty slipmat', () => {
  log.length = 0;
  showEmptyPlatter({ keepPlayerOpen: true });
  assert.equal(log.some(([what]) => what === 'close'), false);
  assert.equal($('#platterBox').classList.contains('disc-hidden'), true);
});

test('nothing else writes the empty player by hand', () => {
  for(const f of ['shell/runout.js', 'library/delete.js']){
    assert.doesNotMatch(readFileSync(new URL('../../src/' + f, import.meta.url), 'utf8'), /Nothing on the platter/, f);
  }
});
