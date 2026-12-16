// TP3 (docs/44_TEST_PRESSINGS.md): the playlist page's white jacket. The
// front is ui/house-sleeve.js's 'test' kind (the name by textContent, never
// markup); the back lists every present song under the side the player
// will play it on (pressingSides(), the split TP2 plays), with its time;
// the caption's side count matches; tapping turns it over and back; Sides
// off is one side. A small fake DOM stands in for the browser's own.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { matchMedia(){ return { matches: false, addEventListener(){} }; } };

class FakeEl {
  constructor(tag){
    this.tagName = tag.toUpperCase();
    this.children = []; this.attrs = {}; this.listeners = {};
    this.className = ''; this.textContent = ''; this.type = '';
    const self = this;
    this.classList = {
      _set(){ return new Set(self.className.split(/\s+/).filter(Boolean)); },
      add(...cs){ const s = this._set(); cs.forEach(c => s.add(c)); self.className = [...s].join(' '); },
      remove(...cs){ const s = this._set(); cs.forEach(c => s.delete(c)); self.className = [...s].join(' '); },
      contains(c){ return this._set().has(c); },
      toggle(c, on){ if(on === undefined) on = !this.contains(c); if(on) this.add(c); else this.remove(c); return on; },
    };
  }
  appendChild(c){ this.children.push(c); return c; }
  setAttribute(k, v){ this.attrs[k] = String(v); }
  getAttribute(k){ return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(type, fn){ (this.listeners[type] ||= []).push(fn); }
  click(){ (this.listeners.click || []).forEach(fn => fn()); }
  all(){ return [this, ...this.children.flatMap(c => c.all ? c.all() : [])]; }
  querySelector(sel){ return this.all().slice(1).find(n => n.classList && n.classList.contains(sel.replace(/^\./, ''))) || null; }
  byClass(cls){ return this.all().filter(n => n.classList && n.classList.contains(cls)); }
  get innerHTML(){ throw new Error('innerHTML is never read or written here'); }
  set innerHTML(_v){ throw new Error('innerHTML is never read or written here'); }
}
globalThis.document = { createElement(tag){ return new FakeEl(tag); } };

// house-sleeve.js imports two Vite-only ?raw SVG modules (see
// house-sleeve.test.js); the 'test' kind uses neither.
mock.module(new URL('../../src/ui/wordmark.js', import.meta.url).href, {
  namedExports: { wordmarkEl(){ return new FakeEl('svg'); }, wordmarkMarkup(){ return '<svg></svg>'; } },
});
mock.module(new URL('../../src/ui/sleeve-fermata.js', import.meta.url).href, {
  namedExports: { sleeveFermataEl(){ return new FakeEl('svg'); }, sleeveFermataGroupEl(){ return new FakeEl('g'); } },
});

const { buildHouseSleeve } = await import('../../src/ui/house-sleeve.js');
const { buildTestJacket, jacketSides, jacketCaption, jacketBackData, turnJacket, sidesWord } = await import('../../src/pressing/test-jacket.js');
const { pressingSides } = await import('../../src/pressing/test-pressing.js');
const { S } = await import('../../src/state.js');

function song(k, dur){
  return { id: 's' + k, tags: { title: 'Song ' + k, artist: 'Artist ' + k, album: 'Album ' + (k % 3) }, duration: dur };
}

function reset(n, dur, sides){
  S.tracks = Array.from({ length: n }, (_, k) => song(k, dur));
  S.albumSides = sides;
}

test('TP3: the test jacket front writes the name and sides by textContent, with the stamp', () => {
  const name = '<b>Late Drive</b>';
  const sleeve = buildHouseSleeve('test', { title: name, sub: '2 sides · 33⅓' });
  assert.ok(sleeve.classList.contains('house-sleeve-test'));
  assert.equal(sleeve.byClass('house-sleeve-test-title')[0].textContent, name);
  assert.equal(sleeve.byClass('house-sleeve-test-sub')[0].textContent, '2 sides · 33⅓');
  assert.equal(sleeve.byClass('house-sleeve-test-stamp')[0].textContent, 'TEST PRESSING');
  // the name is on the jacket itself: no title/artist sticker
  assert.equal(sleeve.byClass('house-sleeve-sticker').length, 0);
});

test('TP3: the back lists every present song under the side it plays on, with its time', () => {
  reset(14, 225, true);
  const present = [13, 0, 5, 2, 9, 1, 3, 4, 6, 7, 8, 10, 11, 12];
  const sides = jacketSides(present);
  assert.deepEqual(sides, pressingSides(present, true));
  const data = jacketBackData('Sunday Kitchen', present, sides);
  assert.equal(data.sides.length, sides.length);
  const listed = data.sides.flatMap((side, k) => side.rows.map((row, pos) => {
    assert.equal(row.num, String.fromCharCode(65 + k) + (pos + 1));
    assert.equal(row.time, '3:45');
    return row.title;
  }));
  assert.deepEqual(listed, present.map(i => 'Song ' + i));
  assert.equal(data.sides[0].heading, 'Side A');
  assert.equal(data.footer, '12″ · 33⅓ · 53 min');
});

test('TP3: the caption counts the sides the player will play', () => {
  reset(14, 225, true);
  const present = S.tracks.map((_, k) => k);
  const sides = jacketSides(present);
  assert.equal(jacketCaption(present, sides), '14 songs · 53 min · plays as one record, ' + sidesWord(pressingSides(present, true).length));
  // a long playlist presses to a double LP
  reset(16, 300, true);
  const long = S.tracks.map((_, k) => k);
  assert.equal(jacketCaption(long, jacketSides(long)), '16 songs · 80 min · plays as one record, 4 sides');
});

test('TP3: with Sides off the jacket shows one side holding every song', () => {
  reset(6, 200, false);
  const present = [5, 4, 3, 2, 1, 0];
  const sides = jacketSides(present);
  assert.equal(sides.length, 1);
  assert.deepEqual(sides[0].idx, present);
  assert.match(jacketCaption(present, sides), /plays as one record, one side$/);
  const jacket = buildTestJacket({ name: 'Mix' }, present);
  assert.equal(jacket.byClass('house-sleeve-test-sub')[0].textContent, 'one side · 33⅓');
  assert.equal(jacket.byClass('tp-back-side').length, 1);
});

test('TP3: tapping the jacket turns it over to the back and tapping again turns it back', () => {
  reset(4, 200, true);
  const jacket = buildTestJacket({ name: 'Mix' }, [0, 1, 2, 3]);
  const turn = jacket.querySelector('.tp-jacket-turn');
  assert.equal(turn.tagName, 'BUTTON');
  assert.equal(jacket.classList.contains('is-back'), false);
  assert.match(turn.getAttribute('aria-label'), /front/);
  turnJacket(jacket, false);
  assert.equal(jacket.classList.contains('is-back'), true);
  assert.match(turn.getAttribute('aria-label'), /back/);
  assert.equal(turn.getAttribute('aria-pressed'), 'true');
  turnJacket(jacket, false);
  assert.equal(jacket.classList.contains('is-back'), false);
  assert.equal(turn.getAttribute('aria-pressed'), 'false');
  // the back's songs are real text in the page, outside the button
  assert.equal(turn.children.length, 0);
  assert.equal(jacket.byClass('tp-back-row').length, 4);
});

test('TP3: with motion the jacket swaps faces at the edge-on moment of the turn', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  reset(4, 200, true);
  const jacket = buildTestJacket({ name: 'Mix' }, [0, 1, 2, 3]);
  jacket.querySelector('.tp-jacket-turn').click();
  assert.equal(jacket.classList.contains('tp-turn-out'), true);
  assert.equal(jacket.classList.contains('is-back'), false);
  t.mock.timers.tick(140);
  assert.equal(jacket.classList.contains('is-back'), true);
  assert.equal(jacket.classList.contains('tp-turn-in'), true);
  t.mock.timers.tick(140);
  assert.equal(jacket.classList.contains('is-turning'), false);
});
