/* ================= lyrics: LRC text (docs/43_LYRICS.md, LY1) =================
   Pure functions of a string -- no DOM, no S, no storage. Every source of
   lyrics (an embedded tag, a .lrc file, an LRCLIB answer) ends up as the
   same shape:

     {timed: boolean, lines: [{t, text}]}

   `t` is seconds from the start of the track for timed lyrics, and null
   for untimed ones. Timed lines are sorted by `t`; a stamped line with no
   words is kept (text '') because it marks where the line before it ends.

   LRC in brief:
     [00:12.34]words            one stamp (hundredths; .x, .xx, .xxx all fine)
     [00:12][00:40.5]chorus     the same words at two times
     [ar:Artist] [ti:Title]     header tags, skipped
     [offset:+250]              milliseconds; positive shows every line that
                                much sooner, the usual reading of the tag
     <00:12.50>word             enhanced (word-level) stamps, dropped --
                                Miziki times whole lines only */

const STAMP = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
const HEADER = /^\[([a-z#]+):[^\]]*\]\s*$/i;
const OFFSET = /^\[offset:\s*([+-]?\d+)\s*\]\s*$/i;
const WORD_STAMP = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

function stampSec(m){
  const frac = m[3] ? parseFloat('0.' + m[3]) : 0;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + frac;
}

function wordsOf(s){ return s.replace(WORD_STAMP, '').replace(/\s+/g, ' ').trim(); }

// Untimed text keeps its verse breaks: blank lines at either end go, and a
// run of blank lines inside becomes one.
function untimedLines(rows){
  const out = [];
  for(const row of rows){
    const text = wordsOf(row);
    if(!text && (!out.length || out[out.length - 1].text === '')) continue;
    out.push({t: null, text});
  }
  while(out.length && out[out.length - 1].text === '') out.pop();
  return out;
}

export function parseLrc(input){
  const rows = String(input == null ? '' : input).split(/\r\n|\r|\n/);
  const timed = [], plain = [];
  let offsetSec = 0;
  for(const raw of rows){
    const row = raw.trim();
    const off = row.match(OFFSET);
    if(off){ offsetSec = parseInt(off[1], 10) / 1000; continue; }
    let rest = row, m;
    const stamps = [];
    while((m = rest.match(STAMP))){ stamps.push(stampSec(m)); rest = rest.slice(m[0].length); }
    if(stamps.length){
      const text = wordsOf(rest);
      for(const t of stamps) timed.push({t, text});
      continue;
    }
    if(HEADER.test(row)) continue;
    plain.push(row);
  }
  if(timed.length){
    // a stable sort, so lines sharing one stamp keep the order they were written in
    const lines = timed
      .map((l, i) => ({t: Math.max(0, l.t - offsetSec), text: l.text, i}))
      .sort((a, b) => a.t - b.t || a.i - b.i)
      .map(({t, text}) => ({t, text}));
    return {timed: true, lines};
  }
  return {timed: false, lines: untimedLines(plain)};
}

// Whether a parsed result has any words at all -- a file of bare stamps or
// blank lines counts as no lyrics.
export function hasWords(parsed){
  return !!(parsed && parsed.lines && parsed.lines.some(l => l.text));
}

// The index of the line playing at `sec`: the last line whose time has
// come, or -1 before the first line (and always -1 for untimed lyrics).
export function lineAt(lines, sec){
  if(!lines || !lines.length || lines[0].t == null || !(sec >= lines[0].t)) return -1;
  let lo = 0, hi = lines.length - 1;
  while(lo < hi){
    const mid = (lo + hi + 1) >> 1;
    if(lines[mid].t <= sec) lo = mid; else hi = mid - 1;
  }
  return lo;
}
