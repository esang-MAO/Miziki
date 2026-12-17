import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// Tap the turntable to open the player (shelf-unit.js's makeTurntableTap()
// and renderShelfUnit()'s onTapTurntable). node:test has no document, so
// util/dom.js's el() is mocked to a small fake that keeps its listeners,
// the same approach cube-spine.test.js takes.
function fakeEl(){
  const classes = new Set();
  const listeners = {};
  return {
    tagName: '', className: '', textContent: '',
    style: { setProperty(){}, getPropertyValue(){} },
    classList: {
      add(...cs){ cs.forEach(c => classes.add(c)); },
      remove(...cs){ cs.forEach(c => classes.delete(c)); },
      toggle(c, on){ if(on) classes.add(c); else classes.delete(c); },
      contains(c){ return classes.has(c); },
    },
    children: [],
    appendChild(child){ this.children.push(child); return child; },
    setAttribute(k, v){ this['attr_' + k] = v; },
    getAttribute(k){ return this['attr_' + k]; },
    addEventListener(type, fn){ (listeners[type] = listeners[type] || []).push(fn); },
    fire(type, ev){ (listeners[type] || []).forEach(fn => fn(ev)); },
  };
}
mock.module(new URL('../../src/util/dom.js', import.meta.url).href, {
  namedExports: {
    el(tag, cls, text){ const e = fakeEl(); e.tagName = tag; if(cls) e.className = cls; if(text !== undefined) e.textContent = text; return e; },
    $(){ return fakeEl(); },
  },
});
mock.module(new URL('../../src/ui/art-color.js', import.meta.url).href, {
  namedExports: {
    loadImageEl: async () => { throw new Error('no real image loading under node:test'); },
    shareDominantColor: () => null,
    spineColor: () => null,
  },
});

const { renderShelfUnit, makeTurntableTap } = await import('../../src/profile/shelf-unit.js');

function findByClass(node, cls, out = []){
  if(node.className && node.className.split(' ').includes(cls)) out.push(node);
  (node.children || []).forEach(c => findByClass(c, cls, out));
  return out;
}

function render(opts){
  return renderShelfUnit(Object.assign({
    items: [], faceOutIds: [], onTapAlbum(){}, model: 'standard',
    turntableInfo: { hasRecord: true, tapLabel: 'Open the player: Harbor Lights' },
    sleeveArt: null, sleeveName: 'Harbor Lights', finish: 'walnut', stickers: null,
  }, opts));
}

test('makeTurntableTap(): a labelled button that answers a click, Enter and Space', () => {
  const node = fakeEl();
  let taps = 0;
  makeTurntableTap(node, 'Open the player', () => { taps++; });
  assert.equal(node.getAttribute('role'), 'button');
  assert.equal(node.getAttribute('tabindex'), '0');
  assert.equal(node.getAttribute('aria-label'), 'Open the player');
  assert.equal(node.classList.contains('shelf-unit-tap'), true);
  node.fire('click');
  let prevented = 0;
  node.fire('keydown', { key: 'Enter', preventDefault(){ prevented++; } });
  node.fire('keydown', { key: ' ', preventDefault(){ prevented++; } });
  node.fire('keydown', { key: 'a', preventDefault(){ prevented++; } });
  assert.equal(taps, 3);
  assert.equal(prevented, 2);
});

test('renderShelfUnit(): with onTapTurntable, both the turntable and the sleeve open the player', () => {
  let taps = 0;
  const unit = render({ onTapTurntable(){ taps++; } });
  const deck = findByClass(unit, 'shelf-unit-tt-holder')[0];
  const sleeve = findByClass(unit, 'shelf-unit-sleeve')[0];
  assert.equal(deck.getAttribute('role'), 'button');
  assert.equal(deck.getAttribute('aria-label'), 'Open the player: Harbor Lights');
  assert.equal(sleeve.getAttribute('role'), 'button');
  deck.fire('click');
  sleeve.fire('click');
  assert.equal(taps, 2);
});

test('renderShelfUnit(): without onTapTurntable (a friend, the sheet previews) the deck is scenery', () => {
  const unit = render({});
  assert.equal(findByClass(unit, 'shelf-unit-tap').length, 0);
  assert.equal(findByClass(unit, 'shelf-unit-tt-holder')[0].getAttribute('role'), undefined);
});

test('renderShelfUnit(): an empty deck (nothing ever spun) is not a tap target', () => {
  const unit = render({ onTapTurntable(){}, turntableInfo: { hasRecord: false }, sleeveName: null });
  assert.equal(findByClass(unit, 'shelf-unit-tap').length, 0);
});

test('renderShelfUnit(): a later bay draws its brass plate and no turntable', () => {
  const unit = render({ plaque: 'E – J', cubes: [], onTapTurntable(){} });
  const plate = findByClass(unit, 'shelf-unit-plaque')[0];
  assert.ok(plate, 'expected a plaque');
  assert.equal(plate.textContent, 'E – J');
  assert.equal(findByClass(unit, 'shelf-unit-tt-holder').length, 0);
  assert.equal(findByClass(unit, 'shelf-unit-tap').length, 0);
});
