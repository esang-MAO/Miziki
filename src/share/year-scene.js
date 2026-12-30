/* SV3 (docs/78_SEASON_VIDEOS.md): the year as a two-disc record, a season
   to a side. The jacket slides in, the first record comes up out of it, one
   season's groove is cut under the needle while its records take their turn
   below, the record flips to the next season and goes back, and the second
   does the same. It closes on the jacket with its records leaning out, the
   most played song and album named and every cover under them.

   The moves are the app's own, on its own timings: the sleeve pull
   (03-sleeve-pull.css), the side flip, a record at 33 1/3. The cut end of
   the groove stays under the needle and the record turns beneath it.

   composeYearScene() does the slow part once and returns a clip like
   share/season-scene.js's. yearTiming() is pure and tested under Node. */
import { SHARE_FORMATS, shareFitText, drawShareFooter } from './styles.js';
import { smooth, clamp01, easeOut, canvasOf, coverCanvas, strokeGroove, windGroove, text, grooveProgress, steadyPace, drawTops, drawCoverRow } from './clip-parts.js';
import { roomShareKit } from './room-kit.js';
import { stretchLength } from '../profile/season-groove.js';
import { PHASE_COLOR } from '../profile/rhythm-card.js';

/* ---------------- time ---------------- */
const TURN_SECONDS = 1.8;          // one turn at 33 1/3
const FULL_TURNS = 5.4, LEAST_TURNS = 2;   // the year's fullest side, and its quietest
const LEAST_SIDE = 4;              // seconds: a quiet side turns slower rather than flash by
const LIFT = .35;                  // the needle's lift at the end of a side
const ARRIVE = 1, HOLD = 1.7, PULL = 2, FLIP = .9, BACK = 1.5, LEAN = 1.1, CLOSE = 4.2;

// how much of a side each season fills, against the year's fullest
export function sideTurns(seasons){
  const lengths = seasons.map(s => s.entries.reduce((sum, e) => sum + stretchLength(e), 0)), most = Math.max(...lengths);
  return lengths.map(l => Math.max(LEAST_TURNS, FULL_TURNS * l / most));
}

// The running order: [{what, side, at, lasts}], and how long it all is. An
// odd season out has a record to itself, with nothing on the back.
export function yearTiming(turns){
  const steps = [];
  let at = 0;
  const add = (what, lasts, side) => { steps.push({ what, side, at, lasts }); at += lasts; };
  add('arrive', ARRIVE); add('hold', HOLD);
  turns.forEach((n, side) => {
    if(side % 2 === 0) add('pull', PULL, side);
    add('play', Math.max(LEAST_SIDE, n * TURN_SECONDS) + LIFT, side);
    if(side % 2 === 0 && side + 1 < turns.length) add('flip', FLIP, side); else add('back', BACK, side);
  });
  add('lean', LEAN); add('close', CLOSE);
  // where each season's own song would come in: as its side turns up, and
  // the first from the start (SV4)
  const cuts = turns.map((_n, side) => side ? steps[steps.findIndex(s => s.what === 'play' && s.side === side - 1) + 1].at : 0);
  return { steps, cuts, seconds: Math.ceil(at) };
}

/* ---------------- drawing ---------------- */
// where everything sits. `size` scales the record and its jacket.
export const YEAR_LAYOUT = {
  story:  { headY: 330, headPx: 116, spanPx: 36, cx: 540, cy: 860, size: 1, coverY: 1392, coverPx: 150, namePx: 58, artistPx: 34, lineY: 1598,
            leanY: 860, topY: 1262, topLabelPx: 28, topPx: 58, topDy: 66, topArtistPx: 31, topArtistDy: 110, rowY: 1440, rowMax: 60, rows: 2 },
  square: { headY: 138, headPx: 76, spanPx: 27, cx: 540, cy: 486, size: .7, coverY: 824, coverPx: 108, namePx: 44, artistPx: 26, lineY: 960,
            leanY: 376, topY: 652, topLabelPx: 22, topPx: 44, topDy: 50, topArtistPx: 25, topArtistDy: 86, rowY: 782, rowMax: 56, rows: 2 },
};
export const DISC_R = 438, JACKET = 888, LEANING = .7;
const LABEL_R = 146, GROOVE_IN = 178, GROOVE_OUT = 413;
const LEFT = 96, RIGHT = 984;
const LINES = [-13.6, -6.8, 0, 6.8, 13.6], GAP = 2.6;
const NEEDLE = Math.PI * .22;      // lower right, where the tonearm sits
const TURNING = 2;                 // what turns is drawn this much finer, or it softens as it goes round
const SHADOW = 110;                // room around a drawn jacket or record for its shadow

// a record lifted, turned edge-on and round: [x scale, y scale] at p
function flipScale(p){
  const mix = (a, b, k) => a + (b - a) * k;
  if(p < .4){ const s = mix(1, 1.08, smooth(p / .4)); return [s, s]; }
  if(p < .5) return [mix(1.08, .06, clamp01((p - .4) / .1) ** 2.4), 1.08];
  if(p < .8) return [mix(.06, 1.02, easeOut((p - .5) / .3)), mix(1.08, 1.02, (p - .5) / .3)];
  const s = mix(1.02, 1, (p - .8) / .2);
  return [s, s];
}

// Parts are drawn once, at the size they show: fine lines drawn large and
// scaled down shimmer. `half` is from the middle to the edge, in the
// record's own units; stamp() puts one back in those units.
function partCanvas(half, size, paint){
  const px = Math.ceil(half * 2 * size), c = canvasOf(px, px), ctx = c.getContext('2d');
  ctx.translate(px / 2, px / 2); ctx.scale(size, size);
  if(paint) paint(ctx);
  return { c, ctx, half: px / size / 2 };
}
const stamp = (ctx, part) => ctx.drawImage(part.c, -part.half, -part.half, part.half * 2, part.half * 2);
function shadowedPart(half, size, blur, dy, paint){
  return partCanvas(half + SHADOW, size, ctx => {
    // a canvas shadow ignores the scale, so it is given in pixels
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.58)'; ctx.shadowBlur = blur * size; ctx.shadowOffsetY = dy * size;
    paint(ctx, true); ctx.restore();
    paint(ctx, false);
  });
}

// `data` is profile/season-share.js's yearShareData(), plus {room,
// includePhase}. -> {width, height, seconds, stillAt, draw(ctx, ms)}
export async function composeYearScene({ format, data }){
  const shape = format === 'square' ? 'square' : 'story', L = YEAR_LAYOUT[shape], { w, h } = SHARE_FORMATS[shape];
  try{ await document.fonts.ready; }catch(_e){} // Font Loading API unavailable/rejects -- expected, not logged
  const kit = await roomShareKit(data.room, null);
  const colorOf = e => data.includePhase === false ? kit.ink : (PHASE_COLOR[e.phase] || PHASE_COLOR.midday);

  const still = canvasOf(w, h), sctx = still.getContext('2d');
  kit.paintDark(sctx, w, h);
  await drawShareFooter(sctx, kit, { left: LEFT, right: RIGHT, lineY: L.lineY, format: shape, ownerName: data.ownerName });

  const covers = new Map();
  for(const r of data.records) covers.set(r.albumId, await coverCanvas(r, L.coverPx));

  /* the record: black vinyl with its shadow, the light across it, and a
     paper label for each side */
  const disc = (ctx, r, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); };
  const vinyl = shadowedPart(DISC_R, L.size, 60, 26, (ctx, shadow) => {
    disc(ctx, DISC_R - (shadow ? 3 : 0), '#141216');
    if(shadow) return;
    disc(ctx, DISC_R * .965, '#1C1A1F');
    ctx.strokeStyle = 'rgba(255,255,255,.075)'; ctx.lineWidth = 1.3;
    for(let r = GROOVE_IN - 14; r < DISC_R * .955; r += 7){ ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
  });
  const light = partCanvas(DISC_R, L.size, lctx => {
    if(!lctx.createConicGradient) return;
    const g = lctx.createConicGradient(-Math.PI / 4, 0, 0);
    [[0, 0], [.06, .1], [.12, 0], [.5, 0], [.56, .07], [.62, 0], [1, 0]].forEach(([p, a]) => g.addColorStop(p, 'rgba(255,255,255,' + a + ')'));
    lctx.fillStyle = g;
    lctx.beginPath(); lctx.arc(0, 0, DISC_R - 2, 0, Math.PI * 2); lctx.arc(0, 0, LABEL_R, 0, Math.PI * 2, true); lctx.fill('evenodd');
  });

  /* each season's side: its groove, wound outward from the label in the
     record's own frame, so it is cut clockwise as the record turns */
  const turns = sideTurns(data.seasons), time = yearTiming(turns);
  const pitch = (GROOVE_OUT - GROOVE_IN) / FULL_TURNS;
  const sides = data.seasons.map((season, n) => {
    const outer = GROOVE_IN + pitch * turns[n], length = Math.PI * (outer * outer - GROOVE_IN * GROOVE_IN) / pitch;
    const wanted = season.entries.reduce((sum, e) => sum + stretchLength(e), 0);
    let s = 0;
    const layout = season.entries.map(e => { const start = s; s += stretchLength(e) / wanted * length; return { start, end: s }; });
    const radiusAt = d => Math.sqrt(GROOVE_IN * GROOVE_IN + pitch * d / Math.PI);
    const angleAt = d => 2 * Math.PI * (radiusAt(d) - GROOVE_IN) / pitch - Math.PI / 2;
    const point = (d, off) => { const r = radiusAt(d) + off, a = angleAt(d); return [r * Math.cos(a), -r * Math.sin(a)]; };
    const firsts = season.records.map(r => layout[season.entries.findIndex(e => e.albumId === r.albumId)].end);
    const groove = partCanvas(DISC_R, L.size * TURNING), gctx = groove.ctx;
    gctx.lineCap = 'round'; gctx.lineJoin = 'round';
    const wound = windGroove(layout, gctx, (c, i, from, to) => {
      const g = layout[i], gap = Math.min(GAP, (g.end - g.start) * .2);
      strokeGroove(c, point, from + gap, Math.min(to, g.end - gap), LINES, 2.6, colorOf(season.entries[i]), 9);
    }, () => gctx.clearRect(-DISC_R, -DISC_R, DISC_R * 2, DISC_R * 2));
    const label = partCanvas(LABEL_R, L.size * TURNING), ctx = label.ctx;
    disc(ctx, LABEL_R, '#EFE6D2');
    ctx.strokeStyle = '#3E3D22'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, LABEL_R - 9, 0, Math.PI * 2); ctx.stroke();
    text(ctx, 'MIZIKI', 0, -96, '600 20px Archivo, sans-serif', '#5A4A3A', 'center');
    text(ctx, season.title, 0, -28, '700 58px Antonio, sans-serif', '#2A1B38', 'center');
    text(ctx, 'Side ' + 'ABCD'[n], 0, 60, '600 28px Archivo, sans-serif', '#2A1B38', 'center');
    text(ctx, data.title, 0, 96, '400 23px Archivo, sans-serif', '#5A4A3A', 'center');
    disc(ctx, 9, '#07080C');
    // the turn that brings `to` under the needle, and what sets the label upright at the start
    const turnAt = to => angleAt(to) + NEEDLE;
    return { season, n, layout, length, firsts, point, radiusAt, wound, groove, label, turnAt, pace: steadyPace(firsts, length) };
  });

  function record(ctx, side, upto, { x = L.cx, y = L.cy, sx = 1, sy = 1, dim = 1, lit = null, glow = 0 } = {}){
    side.wound.upTo(upto);
    ctx.save();
    ctx.translate(x, y); ctx.scale(sx * L.size, sy * L.size);
    stamp(ctx, vinyl);
    const turn = side.turnAt(upto);
    ctx.save(); ctx.rotate(turn);
    ctx.globalAlpha = dim; stamp(ctx, side.groove);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    side.wound.drawCurrent(ctx, upto);
    if(glow > 0){
      ctx.globalAlpha = glow;
      side.layout.forEach((g, i) => {
        if(side.season.entries[i].albumId === lit && g.start < upto)
          strokeGroove(ctx, side.point, g.start + 14, Math.min(upto, g.end - 14), [0], 28, colorOf(side.season.entries[i]), 9);
      });
    }
    ctx.globalAlpha = 1;
    ctx.rotate(-side.turnAt(0)); stamp(ctx, side.label);
    ctx.restore();
    stamp(ctx, light);
    ctx.restore();
  }

  /* the jacket: the whole year as one groove running off its corner */
  const paintJacket = (ctx, shadow) => {
    const J = JACKET, stops = kit.darkStops;
    if(shadow){ ctx.fillStyle = '#111'; ctx.fillRect(-J / 2, -J / 2, J, J); return; }
    ctx.beginPath(); ctx.rect(-J / 2, -J / 2, J, J); ctx.clip();
    ctx.translate(-J / 2, -J / 2);
    const g = ctx.createLinearGradient(0, 0, J * .4, J);
    g.addColorStop(0, stops[1]); g.addColorStop(1, stops[3]); ctx.fillStyle = g; ctx.fillRect(0, 0, J, J);
    const r0 = 60, p = 27, reach = 640, length = Math.PI * (reach * reach - r0 * r0) / p, wanted = data.entries.reduce((sum, e) => sum + stretchLength(e), 0);
    const at = (d, off) => { const r = Math.sqrt(r0 * r0 + p * d / Math.PI), a = 2 * Math.PI * (r - r0) / p - Math.PI / 2; return [J * .74 + (r + off) * Math.cos(a), J * .3 + (r + off) * Math.sin(a)]; };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    let s = 0;
    data.entries.forEach(e => { const end = s + stretchLength(e) / wanted * length; strokeGroove(ctx, at, s + 1.6, end - 1.6, [-7, 0, 7], 2.6, colorOf(e), 9); s = end; });
    const f = ctx.createLinearGradient(0, J * .5, 0, J), fade = a => 'rgba(' + [1, 3, 5].map(i => parseInt(stops[3].slice(i, i + 2), 16)).join(',') + ',' + a + ')';
    f.addColorStop(0, fade(0)); f.addColorStop(.55, fade(.9)); f.addColorStop(1, fade(.97)); ctx.fillStyle = f; ctx.fillRect(0, J * .5, J, J * .5);
    text(ctx, data.title, 56, J - 104, '700 206px Antonio, sans-serif', kit.ink);
    const count = ['', 'One season', 'Two seasons', 'Three seasons', 'Four seasons'][data.seasons.length];
    text(ctx, count + (data.discs === 1 ? ' on one record' : ' on two records'), 62, J - 48, '500 34px Archivo, sans-serif', kit.sub);
    ctx.strokeStyle = 'rgba(239,233,223,.16)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, J - 2, J - 2);
  };
  const jacketFull = shadowedPart(JACKET / 2, L.size, 70, 28, paintJacket), jacketSmall = shadowedPart(JACKET / 2, L.size * LEANING, 70, 28, paintJacket);
  function jacket(ctx, x, y, size = 1){
    ctx.save(); ctx.translate(x, y); ctx.scale(size * L.size, size * L.size);
    // on its way to its closing size, the small drawing comes in over the large
    const small = clamp01((1 - size) / (1 - LEANING));
    if(small < 1) stamp(ctx, jacketFull);
    if(small > 0){ ctx.globalAlpha = small; stamp(ctx, jacketSmall); }
    ctx.restore();
  }

  function heading(ctx, side, alpha){
    if(alpha <= 0) return;
    ctx.globalAlpha = alpha;
    text(ctx, side.season.title, LEFT, L.headY, '700 ' + L.headPx + 'px Antonio, sans-serif', kit.ink);
    text(ctx, 'Side ' + 'ABCD'[side.n] + ' · ' + side.season.span, RIGHT, L.headY - L.headPx * .05, '400 ' + L.spanPx + 'px Archivo, sans-serif', kit.sub, 'right');
    ctx.globalAlpha = 1;
  }
  function nowUp(ctx, r, alpha){
    if(alpha <= 0) return;
    const x = LEFT + L.coverPx + 34;
    ctx.globalAlpha = alpha;
    ctx.drawImage(covers.get(r.albumId), LEFT, L.coverY, L.coverPx, L.coverPx);
    ctx.font = '700 ' + L.namePx + 'px Antonio, sans-serif';
    text(ctx, shareFitText(ctx, r.name, RIGHT - x), x, L.coverY + L.coverPx * .47, ctx.font, kit.ink);
    ctx.font = '400 ' + L.artistPx + 'px Archivo, sans-serif';
    text(ctx, shareFitText(ctx, r.artist, RIGHT - x), x, L.coverY + L.coverPx * .83, ctx.font, kit.sub);
    ctx.globalAlpha = 1;
  }

  const below = h + (JACKET / 2 + SHADOW) * L.size;   // a jacket that has left at the foot
  const moves = {
    arrive(ctx, p){ jacket(ctx, L.cx + (1 - easeOut(p)) * w, L.cy); },
    hold(ctx){ jacket(ctx, L.cx, L.cy); },
    // the app's pull: the record comes up as the jacket drops away
    pull(ctx, p, _t, side){
      const up = p < .75 ? smooth(p / .75) : 1, size = p < .75 ? .9 + .135 * up : 1.035 - .035 * easeOut((p - .75) / .25);
      ctx.globalAlpha = 1;
      record(ctx, side, 0, { x: L.cx + DISC_R * L.size * .12 * (1 - up), sx: size, sy: size });
      jacket(ctx, L.cx, L.cy + p ** 2.4 * (below - L.cy));
    },
    play(ctx, p, t, side, lasts){
      const k = side.pace(t / (lasts - LIFT)), upto = grooveProgress(side.firsts, side.length, k), { records } = side.season;
      const at = Math.min(records.length - 1, Math.floor(k * records.length)), into = k * records.length - at;
      const turn = at ? smooth(into / .22) : 1, down = smooth(t / .35), left = smooth((lasts - t) / LIFT), shown = Math.min(down, left);
      heading(ctx, side, down);
      record(ctx, side, upto, { dim: 1 - .4 * shown, lit: records[at].albumId, glow: left });
      if(shown > 0){
        const r = side.radiusAt(upto) * L.size;
        ctx.save(); ctx.globalAlpha = shown; ctx.fillStyle = '#FFFDF5'; ctx.shadowColor = '#FFFDF5'; ctx.shadowBlur = 26;
        ctx.beginPath(); ctx.arc(L.cx + r * Math.cos(NEEDLE), L.cy + r * Math.sin(NEEDLE), 11 * L.size, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      if(turn < .5) nowUp(ctx, records[at - 1], shown * (1 - turn * 2)); else nowUp(ctx, records[at], shown * (turn * 2 - 1));
    },
    flip(ctx, p, _t, side){
      const next = sides[side.n + 1], [sx, sy] = flipScale(p), over = p >= .47;
      heading(ctx, side, 1 - smooth(p / .35));
      record(ctx, over ? next : side, over ? 0 : side.length, { sx, sy });
    },
    back(ctx, p, _t, side){
      const up = easeOut(p / .55);
      heading(ctx, side, 1 - smooth(p / .3));
      if(p < .6) record(ctx, side, side.length);
      jacket(ctx, L.cx, L.cy + (1 - up) * (below - L.cy));
    },
    // the records lean out of the jacket, the last one furthest
    lean(ctx, p, t){
      const k = smooth(p), size = 1 - (1 - LEANING) * k, x = L.cx + (LEFT + JACKET * LEANING * L.size / 2 - L.cx) * k, y = L.cy + (L.leanY - L.cy) * k;
      const out = sides.filter(s => s.n % 2 === 1 || s.n === sides.length - 1).reverse();
      out.forEach((side, i) => record(ctx, side, side.length, { x: x + (out.length === 1 ? 250 : [290, 148][i]) * L.size * k, y, sx: size * .96, sy: size * .96 }));
      jacket(ctx, x, y, size);
      drawTops(ctx, kit, L, data, t - .8);
      drawCoverRow(ctx, [...covers.values()], L.rowY, L.rowMax, L.rows, t - 1.6);
    },
    close(ctx, _p, t){ moves.lean(ctx, 1, t + LEAN); },
  };

  function draw(ctx, ms){
    const t = ms / 1000, step = time.steps.findLast(s => t >= s.at) || time.steps[0];
    ctx.globalAlpha = 1;
    ctx.drawImage(still, 0, 0);
    moves[step.what](ctx, clamp01((t - step.at) / step.lasts), t - step.at, sides[step.side], step.lasts);
  }
  return { width: w, height: h, seconds: time.seconds, stillAt: time.seconds * 1000, cuts: time.cuts, bitsPerSecond: 12000000, draw };
}
