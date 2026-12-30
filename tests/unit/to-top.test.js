// RL5 (docs/62_RECORDS_LISTENING.md): the Records screen's Back to top button.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

function fakeEl(tag){
  const classes = new Set(), attrs = {}, on = {};
  return {
    tag, isConnected: true, attrs, style: {},
    set className(v){ v.split(' ').forEach(c => classes.add(c)); },
    classList: { toggle(c, want){ if(want) classes.add(c); else classes.delete(c); }, contains: c => classes.has(c) },
    setAttribute(k, v){ attrs[k] = v; },
    addEventListener(type, fn){ on[type] = fn; },
    click(){ on.click(); },
  };
}
const motion = { matches: false, addEventListener(_t, fn){ motion.change = fn; } };
let listeners, scrolledTo;
globalThis.document = { createElement: fakeEl };
globalThis.requestAnimationFrame = fn => { fn(); return 1; };
globalThis.window = {
  scrollY: 0, innerHeight: 800,
  matchMedia: () => motion,
  addEventListener(_t, fn){ listeners.add(fn); },
  removeEventListener(_t, fn){ listeners.delete(fn); },
  scrollTo(o){ scrolledTo = o; },
};
const { addToTop, shouldShowToTop } = await import('../../src/ui/to-top.js');

const scroll = y => { globalThis.window.scrollY = y; [...listeners].forEach(fn => fn()); };
const host = () => ({ appendChild(){} });
beforeEach(() => { listeners = new Set(); scrolledTo = null; globalThis.window.scrollY = 0; });

test('shows as soon as the list is scrolled down, and goes at the top', () => {
  assert.equal(shouldShowToTop(0), false);
  assert.equal(shouldShowToTop(-60), false, 'the bounce past the top');
  assert.equal(shouldShowToTop(20), true);
  const b = addToTop(host());
  assert.equal(b.attrs['aria-label'], 'Back to top');
  assert.equal(b.classList.contains('on'), false);
  scroll(20);
  assert.equal(b.classList.contains('on'), true);
  scroll(0);
  assert.equal(b.classList.contains('on'), false);
});

test('a list redrawn part way down has it at once', () => {
  globalThis.window.scrollY = 2000;
  const b = addToTop(host());
  assert.equal(b.classList.contains('on'), true);
  assert.equal(b.style.transition, '', 'and fades as usual from then on');
});

test('a tap glides to the top, or jumps with Reduce Motion on', () => {
  const b = addToTop(host());
  b.click();
  assert.deepEqual(scrolledTo, { top: 0, behavior: 'smooth' });
  motion.change({ matches: true });
  b.click();
  assert.deepEqual(scrolledTo, { top: 0, behavior: 'auto' });
  motion.change({ matches: false });
});

test('once its screen is gone, the scroll listener takes itself off', () => {
  const b = addToTop(host());
  assert.equal(listeners.size, 1);
  b.isConnected = false;
  scroll(900);
  assert.equal(listeners.size, 0);
});
