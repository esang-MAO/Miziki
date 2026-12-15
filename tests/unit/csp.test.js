import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// LY4 (docs/43_LYRICS.md) and CLAUDE.md "Security": every external host
// the page may talk to is named in the CSP <meta>. This pins the lists, so
// a new host can't arrive without this test (and the privacy note) changing.
const html = readFileSync(new URL('../../miziki.html', import.meta.url), 'utf8');
const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)[1];
const directive = (name) => {
  const part = csp.split(';').map(s => s.trim()).find(s => s.startsWith(name + ' '));
  return part ? part.split(/\s+/).slice(1) : null;
};
const SUPABASE = 'https://yeyeprzdlbyacisfftjp.supabase.co';

test('LY4: connect-src is the app, blob:, the Supabase project and LRCLIB, nothing else', () => {
  assert.deepEqual(directive('connect-src'), ["'self'", 'blob:', SUPABASE, 'https://lrclib.net']);
});

test('LY4: LRCLIB is only in connect-src', () => {
  const others = csp.split(';').map(s => s.trim()).filter(s => !s.startsWith('connect-src '));
  assert.equal(others.some(s => s.includes('lrclib')), false);
  assert.deepEqual(directive('img-src'), ["'self'", 'blob:', 'data:', SUPABASE]);
});
