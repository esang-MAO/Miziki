import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// PX5 (docs/48_PRESSINGS_REDESIGN.md decision 14): the still layer of
// grooves and light over the zoetrope ring. These check the markup and
// the stylesheet directly: where the layer sits, that it is masked to the
// ring's own band at every size, and that nothing makes it move.
const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const html = read('miziki.html');
const css = read('src/styles/02-stage-platter.css');

function rule(selector){
  const i = css.indexOf(selector + '{');
  assert.ok(i >= 0, 'missing rule ' + selector);
  return css.slice(i, css.indexOf('}', i) + 1);
}
const maskOf = r => (r.match(/(?:^|[;{\s])mask-image:([^;]+);/) || [])[1];

test('the finish layer sits between the zoetrope ring and the metal light', () => {
  const ring = html.indexOf('id="discZoetropeRing"');
  const finish = html.indexOf('id="discZoetropeFinish"');
  const metal = html.indexOf('id="discMetalLight"');
  assert.ok(ring > 0 && finish > ring && metal > finish);
  assert.match(html, /<div class="disc-zoetrope-finish" id="discZoetropeFinish" aria-hidden="true"><\/div>/);
});

test('the finish layer is a sibling of #disc, not inside it', () => {
  const discOpen = html.indexOf('<div class="disc" id="disc">');
  const ringAt = html.indexOf('<div class="disc-zoetrope-ring"');
  const finishAt = html.indexOf('<div class="disc-zoetrope-finish"');
  // #disc closes before the ring starts, the same as for the ring
  const between = html.slice(discOpen, ringAt);
  const opens = (between.match(/<div\b/g) || []).length;
  const closes = (between.match(/<\/div>/g) || []).length;
  assert.equal(opens, closes);
  assert.ok(finishAt > ringAt);
});

for(const [label, prefix] of [['LP', ''], ['45', '.platter-stage[data-speed="45"] '], ['7″', '.platter-stage[data-size="7"] ']]){
  test('the ' + label + ' finish layer is masked to exactly the ring band', () => {
    const ringMask = maskOf(rule(prefix + '.disc-zoetrope-ring'));
    const finishMask = maskOf(rule(prefix + '.disc-zoetrope-finish'));
    assert.ok(ringMask);
    assert.equal(finishMask, ringMask);
  });
}

test('the finish layer is off by default, on with .on, and fades like the ring', () => {
  const base = rule('.disc-zoetrope-finish');
  assert.match(base, /opacity:0;/);
  assert.match(base, /transition:opacity \.5s/);
  assert.match(base, /pointer-events:none/);
  assert.match(rule('.disc-zoetrope-finish.on'), /opacity:1/);
});

test('the finish layer draws grooves and a sheen, and never moves', () => {
  const all = css.split('.disc-zoetrope-finish').slice(1).map(s => s.slice(0, s.indexOf('}'))).join('');
  assert.match(all, /repeating-radial-gradient/);
  assert.match(all, /conic-gradient/);
  assert.doesNotMatch(all, /animation|transform|@keyframes/);
  // nothing in the player loop writes onto it
  for(const f of ['src/player/clock.js', 'src/player/scrub.js', 'src/record-art/zoetrope-motion.js']){
    assert.doesNotMatch(read(f), /discZoetropeFinish|disc-zoetrope-finish/, f);
  }
});
