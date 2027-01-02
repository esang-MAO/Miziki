/* ================= the record company on the center label (docs/81_FIVE_BOOKS.md, FB3) =================
   A record whose files name its company carries that name around the cover
   on its center label, with the catalogue number and side under it, the
   way a real label does. The cover shrinks inside the ring; the ring takes
   the cover's own colour, dark enough for cream words. A record with no
   company named, or with no cover, keeps the label it had. Names come from
   the files, so they go in by textContent only. */
import { shareDominantColor, ownHueTint } from '../ui/art-color.js';
import { S } from '../state.js';

const SVGNS = 'http://www.w3.org/2000/svg';
// what taggers write when there's no company to name
const NO_COMPANY = /^(?:\[?no label\]?|none|n\/?a|unknown(?: label)?|not on label(?: .*)?|self[- ]?released|independent|-+)$/i;

// The one company to print: the first of several, without the rights
// notice some files put in front of it ("(P) 2015 Top Dawg/Aftermath").
export function companyName(raw){
  let s = String(raw || '').split(/[;\n]|\s\/\s|\s\|\s/)[0].trim();
  const notice = /^(?:(?:℗|©|\((?:p|c)\)|(?:19|20)\d\d)[\s,]*)+/i;
  s = s.replace(notice, '').replace(/\s+/g, ' ').trim();
  return !s || NO_COMPANY.test(s) ? '' : s;
}

// The company and catalogue number for one record: the song's own, else
// the first its record's other songs carry.
export function companyOfRecord(idx, i = null){
  const order = (i === null ? [] : [i]).concat(idx || []);
  for(const n of order){
    const d = S.tracks[n] && S.tracks[n].details;
    const company = d ? companyName(d.label) : '';
    if(company) return { company, catalog: companyName(d.catalog) };
  }
  return { company: '', catalog: '' };
}

// One line around the label: how big the letters are (in the ring's own
// 200-wide drawing) so the words keep to `room` of it, and a cut for a name
// that is too long even at the smallest.
const LETTER = 0.74;   // an average capital's width and its tracking, in ems
export function fitLine(text, room, biggest = 13.5, smallest = 9.5){
  const words = String(text || '').toUpperCase();
  const size = Math.min(biggest, room / (Math.max(1, words.length) * LETTER));
  if(size >= smallest) return { text: words, size: Math.round(size * 10) / 10 };
  const keep = Math.max(1, Math.floor(room / (smallest * LETTER)) - 1);
  return { text: words.slice(0, keep).trimEnd() + '…', size: smallest };
}

const node = (tag, attrs) => {
  const n = document.createElementNS(SVGNS, tag);
  Object.keys(attrs).forEach(k => n.setAttribute(k, attrs[k]));
  return n;
};
let serial = 0;
// Two arcs, both read the right way up: the name over the top, clockwise
// inside the rim, and the number along the bottom, the other way.
const TOP_ROOM = 228, FOOT_ROOM = 170;
function buildRing(company, foot){
  const svg = node('svg', { class: 'label-ring', viewBox: '0 0 200 200', 'aria-hidden': 'true' });
  const line = (d, text, room, biggest) => {
    const id = 'labelRing' + (++serial), fit = fitLine(text, room, biggest);
    svg.appendChild(node('path', { id, d, fill: 'none' }));
    const t = node('text', { 'font-size': fit.size, 'text-anchor': 'middle' });
    const along = node('textPath', { href: '#' + id, startOffset: '50%' });
    along.textContent = fit.text;
    t.appendChild(along);
    svg.appendChild(t);
  };
  line('M 24 100 A 76 76 0 0 1 176 100', company, TOP_ROOM, 13.5);
  if(foot) line('M 14 100 A 86 86 0 0 0 186 100', foot, FOOT_ROOM, 12);
  return svg;
}

// Puts the ring on a .label, or takes it off when there's no company or no
// cover. `img` is the label's cover, already given its src; the colour
// follows when it has loaded, so nothing here holds up a song starting.
// With no `side` given (a retag), the one it was last painted with stays. A
// test pressing's white label never wears one.
export function paintCompanyRing(label, img, { company = '', catalog = '', side } = {}){
  if(!label) return;
  if(side === undefined) side = label.dataset.ringSide || '';
  label.dataset.ringSide = side;
  const old = label.querySelector('.label-ring');
  if(old) old.remove();
  const on = !!company && !!img && !!img.getAttribute('src') && !label.classList.contains('test-label');
  label.classList.toggle('has-company', on);
  if(!on) return;
  label.appendChild(buildRing(company, [catalog, side ? 'SIDE ' + side : ''].filter(Boolean).join(' · ')));
  const src = img.getAttribute('src');
  const tint = () => {
    if(img.getAttribute('src') !== src) return;
    label.style.setProperty('--company-bg', ownHueTint(shareDominantColor(img)).from);
  };
  // decode() waits for the src just set; `complete` can still be answering
  // for the cover before it
  if(img.decode) img.decode().then(tint, () => {});
  else img.addEventListener('load', tint, { once: true });
}
