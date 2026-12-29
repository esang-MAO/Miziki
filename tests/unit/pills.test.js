// PL1-PL3 (docs/73_PILLS_AND_LETTERING.md): everything you tap is one of
// five shapes drawn once in 05-parts.css, and the lettering has one label,
// one set of figures and one printed line. A page's look needs a real
// browser, so these read the stylesheets: the shapes are the right size to
// tap, no screen's own file redraws one, and each kind of lettering stays
// where it belongs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { artTint, contrastRatio } from '../../src/ui/art-color.js';

const ROOT = new URL('../../', import.meta.url);
const read = p => readFileSync(new URL(p, ROOT), 'utf8');
const bare = p => read(p).replace(/\/\*[\s\S]*?\*\//g, '');
const STYLES = readdirSync(new URL('src/styles/', ROOT)).filter(f => f.endsWith('.css') && f !== 'fonts.css');
const PARTS = '05-parts.css';

// "a, b:is(c, d)" -> ["a", "b:is(c, d)"]
function list(selector){
  const out = [''];
  let depth = 0;
  for(const ch of selector){
    if(ch === '(') depth++;
    if(ch === ')') depth--;
    if(ch === ',' && !depth) out.push('');
    else out[out.length - 1] += ch;
  }
  return out.map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
const rules = file => [...bare('src/styles/' + file).matchAll(/([^{};]+)\{([^{}]*)\}/g)]
  .map(m => ({ file, selectors: list(m[1]), body: m[2] }));
const all = STYLES.flatMap(rules);
const parts = all.filter(r => r.file === PARTS);
const prop = (body, name) => (new RegExp('(?:^|;)\\s*' + name + '\\s*:([^;]*)').exec(body) || [])[1]?.trim();
const ruleOf = selector => {
  const r = parts.find(x => x.selectors.includes(selector));
  assert.ok(r, selector + ' is drawn in ' + PARTS);
  return r;
};

const PILL = ruleOf('.p-btn'), SMALL = ruleOf('.cta.small'), ROUND = ruleOf('.p-sheet-close');
const SWITCHER = ruleOf('.p-seg'), FIELD = ruleOf('.pl-input');
const SHAPES = [PILL, SMALL, ROUND, SWITCHER, FIELD];

test('PL1: one edge and one fill, and every shape is a pill or a circle', () => {
  for(const r of [PILL, SMALL, SWITCHER, FIELD]){
    assert.equal(prop(r.body, 'border'), '1px solid var(--ring)', r.selectors[0]);
    assert.equal(prop(r.body, 'background'), 'var(--pill-fill)', r.selectors[0]);
    assert.equal(prop(r.body, 'border-radius'), 'var(--radius-pill)', r.selectors[0]);
  }
  assert.equal(prop(ROUND.body, 'border-radius'), '50%');
  const ring = ruleOf('.p-sheet-close::before');
  assert.equal(prop(ring.body, 'border'), '1px solid var(--ring)');
  assert.equal(prop(ring.body, 'background'), 'var(--pill-fill)');
});

test('PL1: every shape is 44px to tap', () => {
  assert.equal(prop(PILL.body, 'min-height'), '44px');
  assert.equal(prop(SWITCHER.body, 'min-height'), '44px');
  assert.equal(prop(FIELD.body, 'height'), '44px');
  assert.match(ROUND.body, /width:44px; height:44px/);
  // the small pill: 36 drawn, 34 inside its edges, 5 more above and below
  assert.equal(prop(SMALL.body, 'min-height'), '36px');
  const reach = parts.find(r => r.selectors.some(s => /^button:is\(\.cta\.small/.test(s) && s.endsWith('::after')));
  assert.match(reach.body, /inset:-5px 0/);
  const reached = list(/^button:is\(([\s\S]*)\)::after$/.exec(reach.selectors[0])[1]);
  // the rest say why: a span inside a 44px button, a label, or a tap area of its own
  const others = new Set(['.gf-side-play-pill', '.crate-now-chip', '.sd-audition-btn:not(.sd-audition-pure)']);
  assert.deepEqual(SMALL.selectors.filter(s => !reached.includes(s) && !others.has(s)), []);
  // and nothing else: the reach is measured from the pill's own box, so on a
  // button that isn't positioned it spreads to whatever is around it. "Hear it
  // without Vinyl" covered all of Sundown's Sound side that way.
  assert.equal(prop(SMALL.body, 'position'), 'relative');
  assert.deepEqual(reached.filter(s => !SMALL.selectors.includes(s)), []);
});

test('PL1: no screen redraws a shape it shares: corners, type and height come from 05-parts.css', () => {
  const shared = new Set(SHAPES.flatMap(r => r.selectors).filter(s => /^[.#][\w-]+$/.test(s)));
  // a shape on a surface of its own, or a different object under one class
  const own = new Set(['.debug-log-text', '.crate-flip-bar']);
  const bad = [];
  for(const r of all){
    if(r.file === PARTS) continue;
    for(const s of r.selectors){
      if(s.includes('::')) continue;
      const last = s.split(' ').pop().replace(/[:[].*$/, '');
      if(!shared.has(last) || own.has(last)) continue;
      const hit = ['border-radius', 'font-family', 'font-size', 'letter-spacing', 'min-height'].filter(p => prop(r.body, p));
      if(hit.length) bad.push(`${r.file} ${s}: ${hit}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('PL1: what\'s on is filled with --paper and lettered in --on-paper', () => {
  for(const s of ['.p-btn--primary', '.crate-section-chip.current', '.p-seg button[aria-pressed="true"]']){
    const { body } = ruleOf(s);
    assert.equal(prop(body, 'background'), 'var(--paper)', s);
    assert.equal(prop(body, 'color'), 'var(--on-paper)', s);
  }
});

test('every class the shared parts list is really in the app', () => {
  const walk = dir => readdirSync(new URL(dir, ROOT), { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(dir + e.name + '/') : e.name.endsWith('.js') ? [dir + e.name] : []);
  const source = [read('miziki.html'), ...walk('src/').map(read)].join('\n');
  const gone = new Set();
  for(const r of parts) for(const s of r.selectors) for(const [, c] of s.matchAll(/\.([a-zA-Z][\w-]*)/g)){
    if(!new RegExp('(?<![\\w-])' + c + '(?![\\w-])').test(source)) gone.add(c);
  }
  assert.deepEqual([...gone], []);
});

test('the corners and tracking this replaced are gone', () => {
  const css = STYLES.map(f => bare('src/styles/' + f)).join('\n');
  assert.doesNotMatch(css, /--radius-control|--pill-edge|--track-display/);
  for(const name of ['--radius-pill', '--radius-panel', '--radius-card', '--radius-art', '--track-data']){
    assert.match(css, new RegExp(name + ':'), name + ' is defined');
    assert.match(css, new RegExp('var\\(' + name + '\\)'), name + ' is used');
  }
});

test('PL3: handwriting is on paper things only', () => {
  const paper = [
    'needle-drop-tag', 'label-title', 'label-side',                                  // the tag and label on the record
    'mark-flag-tag', 'credit-count', 'thread-sleeve-blank',                          // manila tags
    'crate-sticker', 'crate-divider', 'seal-sticker', 'sealed-front-sticker',        // the crate's stickers and dividers
    'house-sleeve', 'tp-back', 'gf-disc-on-platter', 'gf-disc-pencil', 'gf-anchor-note', // sleeves
    'p-empty-note-head', 'store-sign', 'hdr-profile-plate',                          // notes and signs
    'store-pick-sleeve-note', 'record-note', 'pressing-card-found', 'listening-played-sticker',
  ];
  const bad = all.filter(r => /var\(--hand\)/.test(r.body))
    .flatMap(r => r.selectors.map(s => r.file + ' ' + s))
    .filter(s => !paper.some(p => s.includes('.' + p)));
  assert.deepEqual(bad, []);
  // the three that were off paper, manila words on the page in Light
  for(const s of ['.linked-line', '.follow-why', '.family-arrow']){
    const r = all.find(x => x.file === '37-threads.css' && x.selectors.includes(s));
    assert.match(r.body, /var\(--body\)/, s);
    assert.match(r.body, /color:var\(--muted\)/, s);
  }
});

test('PL3: a section label is one style, whatever screen it is on', () => {
  const label = ruleOf('.p-label');
  assert.match(label.body, /font-family:var\(--body\); font-weight:600; font-size:var\(--fs-caption\)/);
  assert.match(label.body, /letter-spacing:var\(--track-caps\); text-transform:uppercase/);
  const names = new Set(label.selectors);
  const bad = [];
  for(const r of all){
    if(r.file === PARTS) continue;
    for(const s of r.selectors) if(names.has(s) && ['font-family', 'font-size', 'letter-spacing'].some(p => prop(r.body, p))) bad.push(r.file + ' ' + s);
  }
  assert.deepEqual(bad, []);
});

test('PL1: the gatefold\'s top bar reads on any record\'s tint, in both themes', () => {
  const bar = all.find(r => r.file === '11-gatefold.css' && r.selectors.join() === '.gf-back,.gf-panel-toggle,.gf-more-btn');
  const cream = prop(bar.body, '--paper');
  const [, share, mixed] = /var\(--gf-tint-to,#\w+\) (\d+)%,(#\w+)\)/.exec(prop(bar.body, '--pill-fill'));
  const ch = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const fill = to => '#' + ch(to).map((v, i) => Math.round(v * share / 100 + ch(mixed)[i] * (1 - share / 100)).toString(16).padStart(2, '0')).join('');
  const low = [];
  for(let h = 0; h < 360; h += 10) for(const s of [0, .1, .3, .6, 1]) for(const l of [.1, .3, .5, .7, .9]){
    const { to } = artTint({ h, s, l });
    const r = contrastRatio(cream, fill(to));
    if(r < 4.5) low.push(`${h}/${s}/${l} ${to}: ${r.toFixed(2)}`);
  }
  assert.deepEqual(low, []);
});
