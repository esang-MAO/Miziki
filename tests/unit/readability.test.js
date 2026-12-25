// TX1 (docs/63_READABILITY.md): text stays readable in light and dark, at
// every phase of the day, over every room colour. contrast.test.js checks
// the plain text tokens against the static sky tokens; this checks what
// moves through the day -- the sky's own phase anchors (player/clock.js),
// the player's after-dark dim, the phase-tinted text, the buttons that
// fill with ink when they're on, and the room skies that side A of the
// profile and the library draw behind their words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const STYLES = path.join(ROOT, 'src', 'styles');
const css = name => readFileSync(path.join(STYLES, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const allCss = readdirSync(STYLES).filter(f => f.endsWith('.css')).map(f => [f, css(f)]);

// ---- colour maths ----
function hex(h){
  let s = h.replace('#', '');
  if(s.length === 3) s = [...s].map(c => c + c).join('');
  return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16));
}
function rgba(v){
  const m = /^rgba?\(([^)]*)\)$/.exec(v.trim());
  if(!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return { c: p.slice(0, 3), a: p[3] ?? 1 };
}
function color(v){
  if(/^#/.test(v.trim())) return { c: hex(v.trim()), a: 1 };
  return rgba(v);
}
const over = (top, a, base) => top.map((v, i) => v * a + base[i] * (1 - a));
const mix = (a, w, b) => a.map((v, i) => v * w + b[i] * (1 - w));   // color-mix(in srgb, a w, b)
function lum(c){
  const v = c.map(x => x / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function ratio(a, b){
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// ---- tokens ----
function block(text, selector){
  const i = text.indexOf(selector + '{') >= 0 ? text.indexOf(selector + '{') : text.indexOf(selector + ' {');
  assert.ok(i >= 0, 'missing ' + selector);
  const open = text.indexOf('{', i), close = text.indexOf('}', open);
  const out = {};
  for(const d of text.slice(open + 1, close).split(';')){
    const k = d.indexOf(':');
    if(k > 0) out[d.slice(0, k).trim()] = d.slice(k + 1).trim();
  }
  return out;
}
// what a shared control gets from 05-parts.css: every rule whose selector
// list has it, in order (block() finds a rule by its last selector only)
function shared(text, selector){
  const out = {};
  for(const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
    if(m[1].split(',').some(s => s.trim() === selector)) Object.assign(out, block('x{' + m[2] + '}', 'x'));
  }
  assert.ok(Object.keys(out).length, 'missing ' + selector);
  return out;
}
const base = css('00-base.css'), theme = css('22-theme.css');
const DARK = block(base, ':root');
const LIGHT = { ...DARK, ...block(theme, ':root[data-theme="light"]') };
const LIGHT_AUTO = block(theme, ':root:not([data-theme])');
const DARK_PINNED = block(theme, ':root[data-theme="dark"]');
const TX1 = ['--on-paper', '--night-paper', '--night-muted', '--night-cream', '--pill-fill', '--float-fill', '--phase-ink'];
const tok = (set, name) => hex(set[name]);

// ---- the sky's phase anchors and phase colours, read from player/clock.js ----
const clockSrc = readFileSync(path.join(ROOT, 'src', 'player', 'clock.js'), 'utf8').replace(/\/\/.*$/gm, '');
function literal(name){
  const i = clockSrc.indexOf('const ' + name + ' = {');
  assert.ok(i >= 0, 'missing ' + name);
  let depth = 0, j = clockSrc.indexOf('{', i);
  const start = j;
  for(; j < clockSrc.length; j++){
    if(clockSrc[j] === '{') depth++;
    else if(clockSrc[j] === '}' && --depth === 0) break;
  }
  return Function('return (' + clockSrc.slice(start, j + 1) + ')')();
}
const SKY = literal('SKY_ANCHORS');
const PHASE_COLOR = literal('PHASE_COLOR');
const stops = th => Object.values(SKY[th]).flat();

test('TX1: the light, light-auto and dark-pinned blocks carry the same new tokens', () => {
  for(const name of TX1){
    assert.ok(DARK[name], 'dark ' + name);
    assert.equal(LIGHT_AUTO[name], block(theme, ':root[data-theme="light"]')[name], 'light auto ' + name);
    assert.equal(DARK_PINNED[name], DARK[name], 'dark pinned ' + name);
  }
});

test('TX1: the player after dark reads at 4.5:1 or better in both themes, at dusk and night', () => {
  for(const [th, set] of [['dark', DARK], ['light', LIGHT]]){
    for(const bg of [...SKY[th].dusk, ...SKY[th].night]){
      for(const name of ['--night-paper', '--night-muted']){
        const r = ratio(tok(set, name), bg);
        assert.ok(r >= 4.5, `${th} ${name} on ${bg}: ${r.toFixed(2)}`);
      }
    }
  }
  const rule = css('03-sleeve-pull.css');
  assert.match(rule, /\.player-overlay\[data-phase="night"\]\{--cream:var\(--night-cream\);--muted:var\(--night-muted\);--paper:var\(--night-paper\)\}/);
});

test('TX1: words on an ink or cream fill (--on-paper) read in both themes, and no switched-on button keeps --on-accent', () => {
  for(const [th, set] of [['dark', DARK], ['light', LIGHT]]){
    for(const paper of [tok(set, '--paper'), tok(set, '--night-paper')]){
      const r = ratio(tok(set, '--on-paper'), paper);
      assert.ok(r >= 4.5, `${th} --on-paper on ${paper}: ${r.toFixed(2)}`);
    }
  }
  const bad = [];
  for(const [file, text] of allCss){
    for(const m of text.matchAll(/([^{}]*)\{([^{}]*)\}/g)){
      if(/background(-color)?:\s*var\(--paper\)/.test(m[2]) && /(^|[;\s])color:\s*var\(--on-accent\)/.test(m[2])) bad.push(file + ' ' + m[1].trim());
    }
  }
  assert.deepEqual(bad, []);
});

test('TX1: time-of-day tinted text (--phase-ink) clears 4.5:1 at every phase, in both themes', () => {
  const ink = tok(LIGHT, '--paper');
  assert.match(LIGHT['--phase-ink'], /color-mix\(in srgb,var\(--phase-color,var\(--paper\)\) 30%,var\(--paper\)\)/);
  // each phase's colour shows only over the sky that phase blends between
  // (clock.js's blendAnchors()); light has no dusk anchor of its own
  // beyond the table's, so a missing name is skipped.
  const SKY_OF = { night: ['dusk', 'night'], dawn: ['night', 'morning'], morning: ['morning', 'midday'],
    midday: ['midday'], afternoon: ['midday', 'golden'], golden: ['golden'], twilight: ['golden', 'dusk'] };
  for(const [phase, c] of Object.entries(PHASE_COLOR)){
    for(const th of ['light', 'dark']){
      for(const bg of SKY_OF[phase].flatMap(a => SKY[th][a] || [])){
        const fg = th === 'light' ? mix(hex(c), 0.3, ink) : hex(c);
        const r = ratio(fg, bg);
        assert.ok(r >= 4.5, `${th} ${phase} on ${bg}: ${r.toFixed(2)}`);
      }
    }
  }
  assert.match(css('03-sleeve-pull.css'), /\.resting-kicker\{color:var\(--phase-ink\)\}/);
});

test('TX1: the line being sung fades with the theme\'s own ink, never a fixed cream', () => {
  const lyr = css('33-lyrics.css');
  const cur = /\.lyrics-line\.is-current\{([^}]*)\}/.exec(lyr)[1];
  assert.doesNotMatch(cur, /rgba\(/);
  assert.match(cur, /color-mix\(in srgb,var\(--paper\) 55%,transparent\)/);
  for(const [th, set] of [['dark', DARK], ['light', LIGHT]]){
    for(const bg of stops(th)){
      const r = ratio(over(tok(set, '--paper'), 0.55, bg), bg);
      assert.ok(r >= 3, `${th} unsung words on ${bg}: ${r.toFixed(2)}`);   // large text, a step lighter on purpose
    }
  }
});

test('TX1: the mini player\'s sun glyph clears 3:1 in light at every phase', () => {
  const sheet = css('26-sundown-sheet.css');
  const ink = tok(LIGHT, '--paper');
  const phases = [...sheet.matchAll(/\.mini-sun-btn\[data-phase="(\w+)"\]\{\s*--phase-color:(#[0-9A-Fa-f]{6})/g)];
  assert.ok(phases.length >= 7);
  assert.match(sheet, /:root\[data-theme="light"\] \.mini-sun-btn svg\{ stroke:color-mix\(in srgb,var\(--phase-color\) 50%,var\(--paper\)\) \}/);
  for(const [, phase, c] of phases){
    for(const bg of [hex(LIGHT['--chrome-solid']), ...stops('light')]){
      const r = ratio(mix(hex(c), 0.5, ink), bg);
      assert.ok(r >= 3, `${phase} on ${bg}: ${r.toFixed(2)}`);
    }
  }
});

// ---- room skies ----
function roomSkies(){
  const out = [];
  for(const file of ['18-storefront.css', '34-weather.css']){
    for(const m of css(file).matchAll(/([^{}]*)\{([^{}]*)\}/g)){
      const sky = /--room-sky:([^;]*)/.exec(m[2]);
      if(!sky) continue;
      const lg = /linear-gradient\(175deg,([^)]*)\)\s*$/.exec(sky[1].trim());
      if(!lg) continue;
      const st = [...lg[1].matchAll(/(#[0-9A-Fa-f]{6})\s+(\d+)%/g)].map(x => [hex(x[1]), +x[2] / 100]);
      out.push({ sel: m[1].trim(), stops: st, day: /data-wx-day="1"/.test(m[1]), weather: /data-finish="weather"/.test(m[1]), standIn: /data-finish="weather"/.test(m[1]) && !/data-weather/.test(m[1]) });
    }
  }
  return out;
}
const at = (st, y) => {
  for(let i = 0; i < st.length - 1; i++){
    const [a, pa] = st[i], [b, pb] = st[i + 1];
    if(y <= pb) return a.map((v, k) => v + (b[k] - v) * Math.max(0, (y - pa) / (pb - pa)));
  }
  return st.at(-1)[0];
};
const YS = Array.from({ length: 21 }, (_, i) => i / 20);
const PAGE = [16, 26, 32];
const CREAM = hex(DARK['--paper']);

test('TX1: side A\'s words clear 4.5:1 over every room colour in dark, all day', () => {
  const store = css('18-storefront.css');
  const shade = /--room-shade:linear-gradient\(rgba\(16,26,32,([\d.]+)\) 0%,rgba\(16,26,32,([\d.]+)\) 50%,rgba\(16,26,32,([\d.]+)\) 100%\)/.exec(store);
  assert.ok(shade, '--room-shade');
  const [s0, s50, s100] = shade.slice(1).map(Number);
  const shadeAt = y => y <= 0.5 ? s0 + (s50 - s0) * y / 0.5 : s50 + (s100 - s50) * (y - 0.5) / 0.5;
  assert.match(css('34-weather.css'), /\.profile-sides\[data-finish="weather"\]\[data-wx-day="1"\]\{--room-deepen:\.45\}/);
  const skies = roomSkies();
  assert.ok(skies.length >= 40, 'rooms found: ' + skies.length);
  const fails = [];
  for(const r of skies){
    for(const y of YS){
      let c = over(PAGE, shadeAt(y), at(r.stops, y));
      if(r.day) c = over(PAGE, 0.45, c);
      const q = ratio(CREAM, c);
      if(q < 4.5) fails.push(`${r.sel} y=${y}: ${q.toFixed(2)}`);
    }
  }
  assert.deepEqual(fails, []);
});

test('TX1: the library\'s words clear 4.5:1 over every room colour, in both themes', () => {
  const fall = y => y <= 0.4 ? 0.55 * y / 0.4 : 0.55 + 0.45 * (y - 0.4) / 0.6;
  assert.match(css('35-library-room.css'), /\.lib-room\[data-finish="weather"\]:not\(\[data-weather\]\)\{--lib-deepen:\.45\}/);
  const ink = tok(LIGHT, '--paper');
  const fails = [];
  for(const r of roomSkies()){
    for(const y of YS){
      let c = over(PAGE, fall(y), at(r.stops, y));
      if(r.day || r.standIn) c = over(PAGE, 0.45, c);
      const q = ratio(CREAM, c);
      if(q < 4.5) fails.push(`dark ${r.sel} y=${y}: ${q.toFixed(2)}`);
      for(const page of stops('light')){
        const l = ratio(ink, over(at(r.stops, y), 0.35, page));
        if(l < 4.5) fails.push(`light ${r.sel} y=${y}: ${l.toFixed(2)}`);
      }
    }
  }
  assert.deepEqual(fails, []);
});

test('TX1: the empty shelf cube\'s label clears 4.5:1', () => {
  const store = css('18-storefront.css');
  const label = color(/\.cube-empty-label\{[^}]*color:(rgba\([^)]*\))/.exec(store)[1]);
  const cube = hex(/\.cube\{background:(#[0-9A-Fa-f]{6})/.exec(store)[1]);
  assert.ok(ratio(over(label.c, label.a, cube), cube) >= 4.5);
});

// The empty note is cream paper in both themes, so its buttons can't take
// the page's own text colour: in dark theme that is cream on cream.
test('the empty note\'s words, buttons and rings are readable on its paper, in both themes', () => {
  const parts = css('05-parts.css');
  const fails = [];
  for(const [name, set] of [['dark', DARK], ['light', LIGHT]]){
    const on = { ...set, ...block(parts, '.p-empty-note') };
    const get = v => { const m = /^var\((--[\w-]+)\)$/.exec(v); return m ? get(on[m[1]]) : color(v); };
    const card = get(on.background).c;
    const btn = shared(parts, '.cta');
    const primary = shared(parts, '.p-btn--primary');
    const ring = get(on['--ring']);
    const checks = [
      ['words', get(on.color).c, card, 4.5],
      ['link', get(block(parts, '.p-empty-note-link').color).c, card, 4.5],
      ['plain button', get(btn.color).c, card, 4.5],
      ['primary button', get(primary.color).c, get(primary.background).c, 4.5],
      ['primary fill', get(primary.background).c, card, 3],
      ['button edge and focus ring', over(ring.c, ring.a, card), card, 3],
    ];
    for(const [what, a, b, min] of checks){
      const q = ratio(a, b);
      if(q < min) fails.push(`${name} ${what}: ${q.toFixed(2)}`);
    }
  }
  assert.deepEqual(fails, []);
});

// Small parts that sit on a surface that is dark in both themes (or, for
// the queue's dot, on the page itself), so can't take a colour that
// changes with the theme the other way.
test('the speed switch, the Inside switch, Done, Select and Remove, the queue dot and a single\'s play row are readable in both themes', () => {
  const stage = css('02-stage-platter.css'), gf = css('11-gatefold.css'), parts = css('05-parts.css');
  const sheet = css('16-edit-sheet.css'), single = css('28-picture-sleeve.css');
  const fails = [];
  for(const [name, set] of [['dark', DARK], ['light', LIGHT]]){
    const get = (v, on = set) => { const m = /^var\((--[\w-]+)\)$/.exec(v); return m ? get(on[m[1]], on) : color(v); };
    const flat = (v, base, on) => { const c = get(v, on); return over(c.c, c.a, base); };
    const plinth = get('var(--plinth)').c;
    const lit = block(stage, '.speed-toggle span.active');
    const litFill = flat(lit.background, plinth);
    const panel = { ...set, ...block(gf, '.gf-right, .gf-face, .gf-flat-tracks') };
    const done = shared(parts, '.p-btn--primary');
    // PL1: the top bar's three pieces are a solid piece of the record's tint
    const bar = { ...set, ...block(gf, '.gf-back, .gf-panel-toggle, .gf-more-btn') };
    const tint = /^color-mix\(in srgb,var\(--gf-tint-to,(#\w+)\) (\d+)%,(#\w+)\)$/.exec(bar['--pill-fill']);
    const barFill = mix(hex(tint[1]), tint[2] / 100, hex(tint[3]));
    const on = shared(parts, '.gf-panel-toggle button[aria-pressed="true"]');
    const box = block(single, '.picture-sleeve-box'), inBox = { ...set, ...box };
    const row = flat(block(single, '.picture-sleeve-play').background, get(box.background).c, inBox);
    const dot = /li\.queue-current::after\{[^}]*background:([^;]+);/.exec(sheet)[1];
    const checks = [
      ['speed, off', flat(block(stage, '.speed-toggle span').color, plinth), plinth, 4.5],
      ['speed, on', flat(lit.color, litFill), litFill, 4.5],
      // GS3: the top bar's Tracks | Inside switch
      ['Inside, off', get(shared(parts, '.gf-panel-toggle button').color, bar).c, barFill, 4.5],
      ['Inside, on', get(on.color, bar).c, get(on.background, bar).c, 4.5],
      // GS1: Select's outline and Remove's red, on the dark panel
      ['Select ring', over(get('var(--ring)', panel).c, get('var(--ring)', panel).a, color('#1C1226').c), color('#1C1226').c, 3],
      ['Remove', get('var(--danger)', panel).c, color('#1C1226').c, 4.5],
      ['Done', get(done.color, panel).c, get(done.background, panel).c, 4.5],
      ['single', get('var(--paper)', inBox).c, row, 4.5],
      ['queue dot', get(dot).c, get('var(--sky1)').c, 3],
    ];
    for(const [what, a, b, min] of checks){
      const q = ratio(a, b);
      if(q < min) fails.push(`${name} ${what}: ${q.toFixed(2)}`);
    }
  }
  assert.deepEqual(fails, []);
});

test('the empty crate card: dark button on its cream, and not pushed down by the crate\'s sizing', () => {
  const css = readFileSync(new URL('../../src/styles/10-crate.css', import.meta.url), 'utf8');
  assert.match(css, /\.crate-empty-card\{--paper:#26202C;/);
  const view = readFileSync(new URL('../../src/crate/view.js', import.meta.url), 'utf8');
  const fit = view.slice(view.indexOf('export function applyCrateMiniInset('));
  assert.ok(fit.indexOf("querySelector('.crate-empty')) return;") < fit.indexOf('stage.style.height'));
  assert.ok(fit.indexOf("querySelector('.crate-empty')) return;") > 0);
});
