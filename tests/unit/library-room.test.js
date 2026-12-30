// LR1-LR3 (docs/54_LIBRARY_ROOM.md): your room colour's sky behind the
// library, the Library tools switch that turns it off, and the white or
// black secondary text that goes with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { libraryRoomFinish } from '../../src/library/room-colour.js';
import { S } from '../../src/state.js';

const css = name => readFileSync(new URL('../../src/styles/' + name, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const html = readFileSync(new URL('../../miziki.html', import.meta.url), 'utf8');

test('LR1: the library shows the room your profile is drawn in, and nothing with the switch off', () => {
  assert.equal(libraryRoomFinish(true, 'teak', { teak: { foundAt: 1 } }), 'teak');
  // a room not found yet reads as Sundown, the same as on the profile
  assert.equal(libraryRoomFinish(true, 'weather', {}), 'walnut');
  assert.equal(libraryRoomFinish(undefined, 'walnut', {}), 'walnut');
  assert.equal(libraryRoomFinish(false, 'teak', { teak: { foundAt: 1 } }), null);
});

test('LR3: the switch is on by default and sits in Library tools', () => {
  assert.equal(S.libraryRoomColour, true);
  assert.match(html, /<button id="libRoomToggle" class="switch" role="switch" aria-checked="true"/);
  assert.match(html, /<span class="k">Room colour<em>/);
  assert.match(html, /<link rel="stylesheet" href="\/src\/styles\/35-library-room.css">/);
});

test('LR1: the layer is the room sky with the profile\'s fall in dark, a .35 wash in light, and deeper by day in the Weather room', () => {
  const c = css('35-library-room.css');
  assert.match(c, /\.lib-room\{position:fixed;inset:0;z-index:-1;pointer-events:none;/);
  assert.match(c, /linear-gradient\(175deg,rgba\(16,26,32,0\) 0%,rgba\(16,26,32,\.55\) 40%,#101A20 100%\),\s*var\(--room-sky\)\}/);
  assert.match(c, /\.lib-room\[data-finish="weather"\]\[data-wx-day="1"\]\{--lib-deepen:\.45\}/);
  assert.match(c, /:root\[data-theme="light"\] \.lib-room\{background:var\(--room-sky\);opacity:\.35\}/);
  assert.match(c, /@media \(prefers-color-scheme: light\)\{:root:not\(\[data-theme\]\) \.lib-room\{background:var\(--room-sky\);opacity:\.35\}\}/);
  assert.match(c, /\.lib-room\[hidden\]\{display:none\}/);
  assert.match(c, /\.lib-room > \.wx\{display:none\}/);
  const wx = css('34-weather.css');
  for(const kind of ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog']){
    for(const d of ['0', '1']) assert.match(wx, new RegExp(`\\.lib-room\\[data-finish="weather"\\]\\[data-weather="${kind}"\\]\\[data-wx-day="${d}"\\],`), kind + d);
  }
});

test('LR4: body is its own stacking group, so its flat colour cannot cover the sky and the room colour behind the page', () => {
  const base = css('00-base.css');
  // html paints its own background (FT8), so body's is painted on body's
  // box, over any z-index:-1 layer that isn't inside body's own group.
  assert.match(base, /\bhtml\{[^}]*background:/);
  assert.match(base, /\.sky-bg\{\s*position:fixed; inset:0; z-index:-1;/);
  assert.match(css('35-library-room.css'), /\.lib-room\{position:fixed;inset:0;z-index:-1;/);
  assert.match(base, /(^|\n)body\{isolation:isolate\}/);
});

test('LR2: secondary text is --paper\'s colour in both themes, and placeholders fade', () => {
  const base = css('00-base.css'), theme = css('22-theme.css');
  assert.match(base, /--muted:#EFE9DF;/);
  assert.match(base, /--muted-2:#EFE9DF;/);
  assert.doesNotMatch(theme, /--muted(-2)?:#(655C53|555F65|ABA298|9D948B)/);
  assert.equal((theme.match(/--muted:#26202C;/g) || []).length, 2);
  assert.equal((theme.match(/--muted-2:#26202C;/g) || []).length, 2);
  assert.match(css('01-header.css'), /\.hdr-search-field input::placeholder\{color:var\(--muted\);opacity:\.65\}/);
  assert.match(css('11-gatefold.css'), /\.gf-note-input::placeholder\{opacity:\.65\}/);
});

// A small stand-in DOM: just what room-colour.js touches.
function fakeDom(){
  const kids = [];
  const mk = () => ({ attrs: {}, hidden: false, className: '', isConnected: false,
    setAttribute(k, v){ this.attrs[k] = String(v); }, getAttribute(k){ return this.attrs[k]; },
    remove(){ const i = kids.indexOf(this); if(i >= 0) kids.splice(i, 1); this.isConnected = false; } });
  const sky = mk(); sky.className = 'sky-bg'; sky.isConnected = true; kids.push(sky);
  const body = { firstChild: sky,
    insertBefore(n, ref){ const i = ref ? kids.indexOf(ref) : kids.length; kids.splice(i < 0 ? kids.length : i, 0, n); n.isConnected = true; } };
  sky.parentNode = body; sky.nextSibling = null;
  return { kids, document: { body, createElement: mk, querySelector: q => q === '.sky-bg' ? sky : null } };
}

test('LR1/LR3: one layer after .sky-bg, shown only on the library, gone with the switch off', async () => {
  const dom = fakeDom();
  globalThis.document = dom.document;
  try {
    const { applyLibraryRoom, setLibraryRoomOnScreen } = await import('../../src/library/room-colour.js');
    Object.assign(S, { libraryRoomColour: true, shelfFinish: 'teak', roomsFound: { teak: { foundAt: 1 } } });
    applyLibraryRoom();
    let layers = dom.kids.filter(k => k.className === 'lib-room');
    assert.equal(layers.length, 1);
    assert.equal(dom.kids.indexOf(layers[0]), 1, 'straight after .sky-bg');
    assert.equal(layers[0].attrs['data-finish'], 'teak');
    assert.equal(layers[0].attrs['aria-hidden'], 'true');
    setLibraryRoomOnScreen(false);
    assert.equal(layers[0].hidden, true);
    setLibraryRoomOnScreen(true);
    assert.equal(layers[0].hidden, false);
    applyLibraryRoom(); // nothing changed: the same layer stays
    assert.equal(dom.kids.filter(k => k.className === 'lib-room')[0], layers[0]);
    S.libraryRoomColour = false;
    applyLibraryRoom();
    assert.equal(dom.kids.filter(k => k.className === 'lib-room').length, 0);
    S.libraryRoomColour = true;
    S.shelfFinish = 'walnut';
    applyLibraryRoom();
    layers = dom.kids.filter(k => k.className === 'lib-room');
    assert.equal(layers.length, 1);
    assert.equal(layers[0].attrs['data-finish'], 'walnut');
  } finally {
    delete globalThis.document;
    Object.assign(S, { libraryRoomColour: true, shelfFinish: 'walnut', roomsFound: {} });
  }
});
