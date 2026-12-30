/* What the season's and the year's videos share (docs/78_SEASON_VIDEOS.md):
   easing, the needle's pace, covers, the groove's stroke and the closing
   lines. share/season-scene.js and share/year-scene.js are the two callers.
   Pure at import. */
import { shareFitText, loadImageEl, drawCover, drawDiagonalWordmark } from './styles.js';

const LEFT = 96, RIGHT = 984;      // the cards' margins

export const clamp01 = x => Math.max(0, Math.min(1, x));
export const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
export const easeOut = x => 1 - (1 - clamp01(x)) ** 3;

// How far along the groove the needle is when `k` (0..1) of the playing time
// is gone. Steady, except that it hurries when a record's turn is coming up
// and the groove hasn't reached it: a record never shows before its first
// stretch does. `firsts`: where each record's first stretch ends.
export function grooveProgress(firsts, length, k){
  k = clamp01(k);
  const n = firsts.length, x = k * n, i = Math.min(n - 1, Math.floor(x));
  const from = i ? firsts[i] : 0, to = i + 1 < n ? firsts[i + 1] : length;
  return Math.min(length, Math.max(k * length, from + (to - from) * (x - i)));
}

// The share of the playing time to be at, for each share of the clock gone.
// Even, unless the needle would have to rush (many plays of one record, then
// a run of new ones): that part gets longer and the rest a little shorter,
// so it never goes past three times its steady speed.
const PACE_STEPS = 600, RUSH = 2;
export function steadyPace(firsts, length){
  const clock = [0];
  for(let i = 1; i <= PACE_STEPS; i++){
    const moved = grooveProgress(firsts, length, i / PACE_STEPS) - grooveProgress(firsts, length, (i - 1) / PACE_STEPS);
    clock.push(clock[i - 1] + Math.max(1, moved / length * PACE_STEPS / RUSH));
  }
  const total = clock[PACE_STEPS];
  return share => {
    const at = clamp01(share) * total;
    let lo = 0, hi = PACE_STEPS;
    while(hi - lo > 1){ const mid = (lo + hi) >> 1; if(clock[mid] <= at) lo = mid; else hi = mid; }
    return clamp01((lo + (at - clock[lo]) / (clock[hi] - clock[lo])) / PACE_STEPS);
  };
}

export function canvasOf(w, h){
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// a cover as a square canvas, or the wordmark jacket when there isn't one
export async function coverCanvas(record, px){
  const c = canvasOf(px, px), ctx = c.getContext('2d');
  if('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
  if(record.art){
    try{ drawCover(ctx, await loadImageEl(record.art), 0, 0, px, px); return c; }
    catch(_e){} // broken art -- the wordmark jacket below stands in
  }
  await drawDiagonalWordmark(ctx, 0, 0, px);
  return c;
}

// strokes the groove from one distance to another, once for each of
// `offsets`. `point(s, off)` -> [x, y] is the caller's own spiral.
export function strokeGroove(ctx, point, from, to, offsets, width, color, step = 3){
  if(to <= from) return;
  ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.beginPath();
  for(const off of offsets){
    const steps = Math.max(2, Math.ceil((to - from) / step));
    for(let i = 0; i <= steps; i++){
      const [x, y] = point(from + (to - from) * i / steps, off);
      if(i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
  }
  ctx.stroke();
}

// VQ1 (docs/79_VIDEO_QUALITY.md): a groove as it is cut. Stretches that are
// done are drawn once, whole, by `paint(ctx, i, from, to)` into `kept`. The
// one under the needle is drawn afresh each frame, so where one frame ended
// and the next began never shows. A step back in time starts it again.
export function windGroove(layout, kept, paint, clear){
  let done = 0;
  return {
    upTo(to){
      if(done && layout[done - 1].end > to){ clear(); done = 0; }
      for(; done < layout.length && layout[done].end <= to; done++) paint(kept, done, layout[done].start, layout[done].end);
    },
    drawCurrent(ctx, to){ if(done < layout.length && layout[done].start < to) paint(ctx, done, layout[done].start, to); },
  };
}

export function text(ctx, str, x, y, font, color, align){
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

// the most played song and album, side by side, `t` seconds in. L: {topY,
// topLabelPx, topPx, topDy, topArtistPx, topArtistDy}. One that isn't known
// is left out and the other moves to the left.
export function drawTops(ctx, kit, L, data, t){
  const tops = [data.topSong && ['Most played song', data.topSong], data.topAlbum && ['Most played album', data.topAlbum]].filter(Boolean);
  tops.forEach(([what, r], i) => {
    const p = smooth((t - i * .2) / .5);
    if(p <= 0) return;
    const x = LEFT + i * 460, room = tops.length > 1 ? 428 : RIGHT - LEFT, y = L.topY + 14 * (1 - p);
    ctx.globalAlpha = p;
    text(ctx, what, x, y, '500 ' + L.topLabelPx + 'px Archivo, sans-serif', kit.accent);
    ctx.font = '700 ' + L.topPx + 'px Antonio, sans-serif';
    text(ctx, shareFitText(ctx, r.name, room), x, y + L.topDy, ctx.font, kit.ink);
    ctx.font = '400 ' + L.topArtistPx + 'px Archivo, sans-serif';
    text(ctx, shareFitText(ctx, r.artist, room), x, y + L.topArtistDy, ctx.font, kit.sub);
  });
  ctx.globalAlpha = 1;
}

// every cover in `rows` rows from the left margin, `t` seconds in
export function drawCoverRow(ctx, covers, y, max, rows, t){
  if(t <= 0) return;
  const n = covers.length, per = Math.ceil(n / rows), step = Math.min(max + 10, (RIGHT - LEFT + 10) / per), side = step * max / (max + 10);
  covers.forEach((c, i) => {
    const p = easeOut((t - i * Math.min(.045, .9 / n)) / .5);
    if(p <= 0) return;
    ctx.globalAlpha = p;
    ctx.drawImage(c, LEFT + (i % per) * step, y + Math.floor(i / per) * step + 16 * (1 - p), side, side);
  });
  ctx.globalAlpha = 1;
}
