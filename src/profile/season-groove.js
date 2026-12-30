/* ================= the season as one groove (docs/77_SEASON_GROOVE.md) =================
   The Listening screen's picture of a season: every record or side played
   through is a stretch of one groove, oldest nearest the middle, latest at
   the edge, coloured by the time of day it finished. Slide sideways along
   it, or tap a stretch, and that record's cover shows in the middle.

   Reads S.playedThrough's own entries (history/sessions.js), handed in by
   profile/screens.js already cut to the season on screen. Saves nothing and
   counts nothing. The top half is pure (tests/unit/season-groove.test.js);
   seasonGroove() at the bottom builds the DOM. */
import { S } from '../state.js';
import { el } from '../util/dom.js';
import { clamp } from '../util/math.js';
import { buildHouseSleeve, houseSleeveKind } from '../ui/house-sleeve.js';

// All in the drawing's own units; it's VIEW wide and scales with the screen.
export const VIEW = 358;
const MID = VIEW / 2;
const R_IN = 62, R_OUT = 172;      // where the groove starts, and the furthest it goes
const PITCH = 13;                  // from one turn to the next
const WHOLE = 104, SIDE = 56;      // how long a whole record and one side are
const GAP = 1.1;                   // left clear at each end of a stretch
const TAIL = 40;                   // the unplayed groove running on after the latest
const LINES = [-3.4, 0, 3.4];      // three fine lines to a stretch
const TAP_SLOP = 7;                // px sideways before a touch is a slide

// The log keeps an entry per side, and the last side of a record played
// from the start also says `whole`. Those are one play of one record, so
// they're one stretch: a whole entry takes in the sides that led up to it.
// A side that comes round again first belonged to an earlier, unfinished
// play and keeps its own stretch. Oldest first.
export function grooveEntries(entries){
  const out = [], open = new Map();
  (entries || []).slice().sort((a, b) => a.at - b.at).forEach(entry => {
    let run = open.get(entry.albumId) || [];
    if(run.some(e => e.side === entry.side)) run = [];
    if(entry.whole){
      run.forEach(e => out.splice(out.indexOf(e), 1));
      open.delete(entry.albumId);
    } else open.set(entry.albumId, run.concat(entry));
    out.push(entry);
  });
  return out;
}

// Distance along the groove to its radius there, and back. The pitch never
// changes, so a season's groove grows from the middle as it's played.
const radiusAt = s => Math.sqrt(R_IN * R_IN + PITCH * s / Math.PI);
const distanceAt = r => Math.PI * (r * r - R_IN * R_IN) / PITCH;
const angleAt = r => 2 * Math.PI * (r - R_IN) / PITCH - Math.PI / 2;   // starts straight up, runs clockwise

export function pointAt(s, off = 0){
  const r = radiusAt(s), a = angleAt(r);
  return [MID + (r + off) * Math.cos(a), MID + (r + off) * Math.sin(a)];
}

// how long one entry's stretch is, before any shortening
export const stretchLength = e => e.whole ? WHOLE : SIDE;

// Where each entry starts and ends along the groove. A season too full for
// the space has every stretch shortened by the same share.
export function grooveLayout(entries){
  const lengths = entries.map(stretchLength);
  const wanted = lengths.reduce((a, b) => a + b, 0);
  const scale = wanted ? Math.min(1, (distanceAt(R_OUT) - TAIL) / wanted) : 1;
  let s = 0;
  return lengths.map(len => { const start = s; s += len * scale; return { start, end: s }; });
}

// The stretch under a finger: the nearest turn first, then the place along
// it. Past the latest is the latest; -1 only when nothing has been played.
export function stretchAt(layout, x, y){
  const dx = x - MID, dy = y - MID;
  let turn = (Math.atan2(dy, dx) + Math.PI / 2) / (2 * Math.PI);
  turn -= Math.floor(turn);
  const n = Math.max(0, Math.round((Math.hypot(dx, dy) - R_IN) / PITCH - turn));
  const s = distanceAt(R_IN + PITCH * (n + turn));
  const i = layout.findIndex(g => s <= g.end);
  return i < 0 ? layout.length - 1 : i;
}

export function linePath(from, to, off = 0){
  const steps = Math.max(2, Math.ceil((to - from) / 3));
  let d = '';
  for(let i = 0; i <= steps; i++){
    const [x, y] = pointAt(from + (to - from) * i / steps, off);
    d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
  }
  return d;
}

function stretchPath({ start, end }, lines){
  const gap = Math.min(GAP, (end - start) * .2);
  return lines.map(off => linePath(start + gap, end - gap, off)).join('');
}

/* ---------------- the drawing ---------------- */

const SVGNS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs){
  const node = document.createElementNS(SVGNS, tag);
  for(const k in attrs) node.setAttribute(k, attrs[k]);
  return node;
}

const displayOf = entry => S.albumDisplay[entry.albumId] || { name: entry.albumId, artist: '', art: null };

// The record's own label in the middle: its cover, or its house sleeve, with the hole.
function labelFor(entry){
  const disp = displayOf(entry);
  const label = el('div', 'season-groove-label');
  if(disp.art){ const im = el('img'); im.src = disp.art; im.alt = ''; label.appendChild(im); }
  else label.appendChild(buildHouseSleeve(houseSleeveKind(disp.artist, disp.name), { plain: true, size: 'small' }));
  label.appendChild(el('span', 'label-hole'));
  return label;
}

// entries: grooveEntries()' own list, at least one. opts: colors (phase ->
// colour), caption(entry) (the played-through line) and opens(node, entry)
// (makes a node open that record), both the Listening screen's own.
export function seasonGroove(entries, { colors, caption, opens }){
  const layout = grooveLayout(entries);
  const host = el('div', 'season-groove');
  const disc = el('div', 'season-groove-disc');
  const ring = el('div', 'season-groove-ring');
  ring.setAttribute('role', 'slider');
  ring.setAttribute('tabindex', '0');
  ring.setAttribute('aria-label', 'Played through, oldest to latest');
  ring.setAttribute('aria-valuemin', '1');
  ring.setAttribute('aria-valuemax', String(entries.length));

  const svg = svgEl('svg', { viewBox: `0 0 ${VIEW} ${VIEW}`, 'aria-hidden': 'true' });
  const lines = svgEl('g', { class: 'season-groove-lines' });
  layout.forEach((g, i) => lines.appendChild(svgEl('path', { d: stretchPath(g, LINES), stroke: colors[entries[i].phase] || colors.midday })));
  const end = layout[layout.length - 1].end;
  [.5, .3, .14].forEach((opacity, i) => lines.appendChild(svgEl('path', {
    class: 'season-groove-tail', opacity,
    d: LINES.map(off => linePath(end + GAP + i * TAIL / 3, end + GAP + (i + 1) * TAIL / 3, off)).join(''),
  })));
  const picked = svgEl('path', { class: 'season-groove-picked' });
  svg.appendChild(lines); svg.appendChild(picked);
  ring.appendChild(svg);
  disc.appendChild(ring);
  host.appendChild(disc);
  const now = el('div', 'season-groove-now');
  host.appendChild(now);

  let at = -1, label = null;
  function pick(i){
    const next = clamp(i, 0, entries.length - 1);
    if(next === at) return;
    at = next;
    const entry = entries[at], disp = displayOf(entry), color = colors[entry.phase] || colors.midday;
    picked.setAttribute('d', stretchPath(layout[at], [0]));
    picked.setAttribute('stroke', color);
    if(label) label.remove();
    label = opens(labelFor(entry), entry);
    disc.appendChild(label);
    now.textContent = '';
    now.appendChild(el('b', null, disp.name));
    if(disp.artist) now.appendChild(el('span', null, disp.artist));
    const line = el('span', 'season-groove-when');
    const dot = el('i'); dot.style.background = color;
    line.appendChild(dot); line.appendChild(el('span', null, caption(entry)));
    now.appendChild(line);
    ring.setAttribute('aria-valuenow', String(at + 1));
    ring.setAttribute('aria-valuetext', [disp.name, disp.artist, caption(entry)].filter(Boolean).join(', '));
  }

  // touch-action: pan-y (17-profile.css) leaves up and down to the page, so
  // a scroll that starts on the groove arrives here as a pointercancel.
  let touch = null;
  const pickUnder = e => {
    const box = ring.getBoundingClientRect(), k = VIEW / (box.width || VIEW);
    pick(stretchAt(layout, (e.clientX - box.left) * k, (e.clientY - box.top) * k));
  };
  const done = () => { touch = null; host.classList.remove('sliding'); };
  ring.addEventListener('pointerdown', e => {
    if(e.button) return;
    touch = { id: e.pointerId, x: e.clientX, sliding: false };
    try{ ring.setPointerCapture(e.pointerId); }catch(_e){ /* the pointer is already up */ }
  });
  ring.addEventListener('pointermove', e => {
    if(!touch || e.pointerId !== touch.id) return;
    if(!touch.sliding && Math.abs(e.clientX - touch.x) <= TAP_SLOP) return;
    if(!touch.sliding){ touch.sliding = true; host.classList.add('sliding'); }
    pickUnder(e);
  });
  ring.addEventListener('pointerup', e => { if(touch && e.pointerId === touch.id){ pickUnder(e); done(); } });
  ring.addEventListener('pointercancel', done);
  ring.addEventListener('keydown', e => {
    const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: entries.length - 1 }[e.key];
    if(to === undefined) return;
    e.preventDefault();
    pick(to);
  });

  pick(entries.length - 1);
  return host;
}
