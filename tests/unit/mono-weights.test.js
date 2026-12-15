// HD6 (docs/42_SHARP.md): IBM Plex Mono ships 400 and 500 only, so a mono
// rule asking for more makes iOS fake the bold (smeared strokes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../../src/styles/', import.meta.url);
const sheets = readdirSync(dir).filter(f => f.endsWith('.css'));

function heaviestShippedMonoWeight(){
  const fonts = readFileSync(new URL('fonts.css', dir), 'utf8');
  const weights = [...fonts.matchAll(/@font-face\s*\{([^}]*)\}/g)]
    .map(m => m[1])
    .filter(b => /font-family:\s*'IBM Plex Mono'/.test(b))
    .map(b => Number((b.match(/font-weight:\s*(\d+)/) || [])[1]));
  return Math.max(...weights);
}

test('Plex Mono ships up to 500', () => {
  assert.equal(heaviestShippedMonoWeight(), 500);
});

test('no rule that sets the mono family asks for a weight the font doesn\'t ship', () => {
  const max = heaviestShippedMonoWeight();
  const faux = [];
  for(const f of sheets){
    if(f === 'fonts.css') continue;
    const css = readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for(const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
      const body = m[2];
      const fam = body.match(/font-family:\s*([^;]+)/);
      const w = body.match(/font-weight:\s*(\d+)/);
      if(fam && w && /--data|Plex Mono/.test(fam[1]) && Number(w[1]) > max){
        faux.push(`${f}: ${m[1].trim().split('\n').pop()} ${w[1]}`);
      }
    }
  }
  assert.deepEqual(faux, []);
});
