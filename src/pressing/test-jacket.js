/* ================= TP3 (docs/44_TEST_PRESSINGS.md): the white jacket
   The playlist page wears the record a playlist plays as: the white
   test-pressing jacket (ui/house-sleeve.js's 'test' kind) where the cover
   mosaic used to be. Tapping it turns it over to the back, the playlist's
   name and each side's songs handwritten with their times -- the same
   split the player plays (pressingSides(), the one TP2's recordSides()
   uses) -- and "12″ · 33⅓ · 52 min". Tapping again turns it back.

   The turn button sits over the jacket rather than wrapping it, so the
   back's tracklist stays real text a screen reader reads (a button's own
   contents are read as its name, not as a list). The back is out of the
   page (display:none) while the front shows, and the front's face is
   decorative, since the page's own title already names the playlist. */
import { S } from '../state.js';
import { el } from '../util/dom.js';
import { fmt } from '../util/text.js';
import { REDUCED } from '../util/motion.js';
import { buildHouseSleeve } from '../ui/house-sleeve.js';
import { pressingSides } from './test-pressing.js';

const TURN_HALF_MS = 140;

export function sidesWord(n){ return n === 1 ? 'one side' : n + ' sides'; }

export function minutesText(sec){ return Math.max(1, Math.round((sec || 0) / 60)) + ' min'; }

// The sides the playlist would press to in its page order: Sides off, or
// nothing to split, is one side holding every song (decision 8).
export function jacketSides(present){
  return pressingSides(present, S.albumSides) || [{ label: 'SIDE A', idx: present.slice() }];
}

function lengthOf(idx){ return idx.reduce((sum, i) => sum + ((S.tracks[i] && S.tracks[i].duration) || 0), 0); }

// "14 songs · 52 min · plays as one record, 2 sides"
export function jacketCaption(present, sides){
  const n = present.length;
  return n + (n === 1 ? ' song · ' : ' songs · ') + minutesText(lengthOf(present))
    + ' · plays as one record, ' + sidesWord(sides.length);
}

// Everything the back writes, as plain data: each side's letter and its
// songs numbered A1, A2, B1 ... with their artists and times.
export function jacketBackData(name, present, sides){
  return {
    name: String(name || ''),
    sides: sides.map((side, k) => {
      const letter = String.fromCharCode(65 + k);
      return {
        heading: 'Side ' + letter,
        rows: side.idx.map((i, pos) => {
          const t = S.tracks[i] || {};
          const tags = t.tags || {};
          return { num: letter + (pos + 1), title: tags.title || t.name || '', artist: tags.artist || '', time: fmt(t.duration || 0) };
        }),
      };
    }),
    footer: '12″ · 33⅓ · ' + minutesText(lengthOf(present)),
  };
}

function backRowEl(row){
  const li = el('li', 'tp-back-row');
  li.appendChild(el('span', 'tp-back-num', row.num));
  const song = el('span', 'tp-back-song', row.title);
  if(row.artist) song.appendChild(el('span', 'tp-back-artist', ' – ' + row.artist));
  li.appendChild(song);
  li.appendChild(el('span', 'tp-back-time', row.time));
  return li;
}

function buildBack(data){
  const back = el('div', 'tp-jacket-back');
  const stamp = el('span', 'tp-back-stamp', 'TEST PRESSING');
  stamp.setAttribute('aria-hidden', 'true');
  back.appendChild(stamp);
  back.appendChild(el('p', 'tp-back-name', data.name));
  data.sides.forEach(side => {
    back.appendChild(el('p', 'tp-back-side', side.heading));
    const ol = el('ol', 'tp-back-list');
    side.rows.forEach(row => ol.appendChild(backRowEl(row)));
    back.appendChild(ol);
  });
  back.appendChild(el('p', 'tp-back-foot', data.footer));
  return back;
}

function turnLabel(back){
  return back
    ? 'Test pressing jacket, back, with the tracklist. Turn it back to the front'
    : 'Test pressing jacket, front. Turn it over to see the tracklist';
}

function showFace(root, back){
  root.classList.toggle('is-back', back);
  const btn = root.querySelector('.tp-jacket-turn');
  if(btn){ btn.setAttribute('aria-label', turnLabel(back)); btn.setAttribute('aria-pressed', back ? 'true' : 'false'); }
}

// Turns the jacket to its other face. With motion, it turns edge-on, swaps
// faces there (the back is taller than the square front, and the change
// hides in the edge-on moment), and turns flat again; Reduce Motion, or
// `animate` false, just swaps.
export function turnJacket(root, animate){
  const toBack = !root.classList.contains('is-back');
  if(!animate){ showFace(root, toBack); return; }
  if(root.classList.contains('is-turning')) return;
  root.classList.add('is-turning', 'tp-turn-out');
  setTimeout(() => {
    showFace(root, toBack);
    root.classList.remove('tp-turn-out');
    root.classList.add('tp-turn-in');
    setTimeout(() => root.classList.remove('is-turning', 'tp-turn-in'), TURN_HALF_MS);
  }, TURN_HALF_MS);
}

// The jacket for the playlist page. `present` is the playlist's songs in
// page order (library/view.js's own present list).
export function buildTestJacket(pl, present){
  const sides = jacketSides(present);
  const root = el('div', 'tp-jacket');
  const turn = el('button', 'tp-jacket-turn');
  turn.type = 'button';
  root.appendChild(turn);
  const front = el('div', 'tp-jacket-front');
  front.setAttribute('aria-hidden', 'true');
  front.appendChild(buildHouseSleeve('test', { title: pl.name, sub: sidesWord(sides.length) + ' · 33⅓' }));
  root.appendChild(front);
  root.appendChild(buildBack(jacketBackData(pl.name, present, sides)));
  showFace(root, false);
  turn.addEventListener('click', () => turnJacket(root, !REDUCED));
  return root;
}
