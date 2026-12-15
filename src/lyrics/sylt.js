/* ================= lyrics: ID3 SYLT frames (docs/43_LYRICS.md, LY1) =================
   SYLT is ID3's own synchronised-lyrics frame. Its body:

     encoding(1) language(3) timestampFormat(1) contentType(1)
     descriptor, null-terminated in `encoding`
     then repeated: text, null-terminated in `encoding` + a 4-byte time

   Only timestampFormat 2 (milliseconds) is read; format 1 counts MPEG
   frames, which would need the file's own frame rate, and is rare enough
   in practice to leave out. Taggers either write one entry per line or one
   per syllable with a leading newline marking each new line; both come out
   as whole lines here, in the same {timed, lines:[{t, text}]} shape
   lrc.js returns. */
import { decodeText } from '../library/tags/bytes.js';
import { id3FindNull, id3NullWidth } from '../library/tags/id3.js';

function entriesOf(body, enc, from){
  const out = [], w = id3NullWidth(enc);
  let p = from;
  while(p < body.length){
    const nul = id3FindNull(body, enc, p);
    if(nul < 0 || nul + w + 4 > body.length) break;
    const text = decodeText(body.slice(p, nul), enc).replace(/\0/g, '');
    const q = nul + w;
    const ms = ((body[q] << 24) | (body[q+1] << 16) | (body[q+2] << 8) | body[q+3]) >>> 0;
    out.push({t: ms / 1000, text});
    p = q + 4;
  }
  return out;
}

function joinSyllables(entries){
  const lines = [];
  for(const e of entries){
    const starts = /^[\r\n]/.test(e.text);
    const text = e.text.replace(/[\r\n]+/g, ' ');
    if(starts || !lines.length) lines.push({t: e.t, text});
    else lines[lines.length - 1].text += text;
  }
  return lines;
}

// `body` is the frame's payload (after its 10-byte frame header). Returns
// null for anything not in milliseconds or with no entries.
export function parseSylt(body){
  if(!body || body.length < 6) return null;
  const enc = body[0], format = body[4];
  if(format !== 2) return null;
  const descEnd = id3FindNull(body, enc, 6);
  if(descEnd < 0) return null;
  const entries = entriesOf(body, enc, descEnd + id3NullWidth(enc));
  if(!entries.length) return null;
  // one entry per line unless a later entry opens with a newline
  const perSyllable = entries.slice(1).some(e => /^[\r\n]/.test(e.text));
  const raw = perSyllable ? joinSyllables(entries) : entries.map(e => ({t: e.t, text: e.text}));
  const lines = raw
    .map((l, i) => ({t: l.t, text: l.text.replace(/\s+/g, ' ').trim(), i}))
    .sort((a, b) => a.t - b.t || a.i - b.i)
    .map(({t, text}) => ({t, text}));
  return {timed: true, lines};
}
