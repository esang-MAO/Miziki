/* SV2 (docs/78_SEASON_VIDEOS.md): the season as a short video. The groove
   from the Listening screen (profile/season-groove.js, the same drawing)
   winds out from the middle while every record of the season takes its turn
   there, once, and each stretch it played lights up. It closes on the whole
   groove with the most played song and album named and every cover in a row.
   No numbers, and never the rhythm verdict.

   composeSeasonScene() does the slow part once (covers, title, footer) and
   returns a clip share/spin-video.js can preview and record: draw(ctx, ms)
   is one moment of it. The pure top half is tested under Node. */
import { SHARE_FORMATS, shareFitText, drawShareFooter } from './styles.js';
import { smooth, canvasOf, coverCanvas, strokeGroove, text, grooveProgress, steadyPace, drawTops, drawCoverRow } from './clip-parts.js';
import { roomShareKit } from './room-kit.js';
import { VIEW, grooveLayout, pointAt } from '../profile/season-groove.js';
import { PHASE_COLOR } from '../profile/rhythm-card.js';

/* ---------------- time ---------------- */
const LEAD = 1.1;                  // seconds before the groove starts
const CLOSE = 3.8;                 // the closing frame, from the last record on
const EACH = 0.65;                 // a record's turn in the middle
const MIN_PLAY = 5, MAX_PLAY = 25; // so one record isn't rushed, nor sixty endless

export function seasonTiming(recordCount){
  const play = Math.max(MIN_PLAY, Math.min(MAX_PLAY, recordCount * EACH));
  return { start: LEAD, stop: LEAD + play, seconds: Math.round(LEAD + play + CLOSE) };
}

/* ---------------- drawing ---------------- */
// where everything sits, at the full export size
export const SEASON_LAYOUT = {
  story:  { titleY: 372, titlePx: 150, spanPx: 36, cx: 540, cy: 900, reach: 432, nameY: 1462, namePx: 66, artistPx: 36, artistDy: 58,
            topY: 1402, topLabelPx: 28, topPx: 58, topDy: 66, topArtistPx: 31, topArtistDy: 110, rowY: 1534, rowMax: 48, lineY: 1598 },
  square: { titleY: 156, titlePx: 100, spanPx: 28, cx: 540, cy: 492, reach: 300, nameY: 872, namePx: 50, artistPx: 28, artistDy: 44,
            topY: 846, topLabelPx: 22, topPx: 42, topDy: 48, topArtistPx: 24, topArtistDy: 82, rowY: null, rowMax: 0, lineY: 960 },
};
const LEFT = 96, RIGHT = 984;
const MID = VIEW / 2, LINES = [-3.4, 0, 3.4], LABEL_R = 46, GAP = 1.1;   // the Listening screen's own, in its units
const MAX_ZOOM = 3.4;
const point = (s, off) => { const [x, y] = pointAt(s, off); return [x - MID, y - MID]; };

// `data` is profile/season-share.js's seasonShareData(), plus {room,
// includePhase}. -> {width, height, seconds, stillAt, draw(ctx, ms)}
export async function composeSeasonScene({ format, data }){
  const shape = format === 'square' ? 'square' : 'story', L = SEASON_LAYOUT[shape], { w, h } = SHARE_FORMATS[shape];
  try{ await document.fonts.ready; }catch(_e){} // Font Loading API unavailable/rejects -- expected, not logged
  const { entries, records } = data;
  const kit = await roomShareKit(data.room, null);
  const colorOf = e => data.includePhase === false ? kit.ink : (PHASE_COLOR[e.phase] || PHASE_COLOR.midday);

  const layout = grooveLayout(entries), length = layout[layout.length - 1].end;
  const [ex, ey] = pointAt(length);
  const zoom = Math.min(MAX_ZOOM, L.reach / (Math.hypot(ex - MID, ey - MID) + 6));
  const labelR = LABEL_R * zoom;
  const firsts = records.map(r => layout[entries.findIndex(e => e.albumId === r.albumId)].end);
  const time = seasonTiming(records.length), pace = steadyPace(firsts, length);

  // the room, the season's name and the footer never move: drawn once
  const still = canvasOf(w, h), sctx = still.getContext('2d');
  kit.paintDark(sctx, w, h);
  text(sctx, data.title, LEFT, L.titleY, '700 ' + L.titlePx + 'px Antonio, sans-serif', kit.ink);
  text(sctx, data.span, RIGHT, L.titleY - L.titlePx * .04, '400 ' + L.spanPx + 'px Archivo, sans-serif', kit.sub, 'right');
  await drawShareFooter(sctx, kit, { left: LEFT, right: RIGHT, lineY: L.lineY, format: shape, ownerName: data.ownerName });

  const covers = [];
  for(const r of records) covers.push(await coverCanvas(r, Math.ceil(labelR * 2)));
  const topAt = data.topAlbum ? records.findIndex(r => r.albumId === data.topAlbum.albumId) : -1;
  const topCover = !data.topAlbum ? null : topAt >= 0 ? covers[topAt] : await coverCanvas(data.topAlbum, Math.ceil(labelR * 2));

  // the groove so far, added to as the needle moves rather than drawn over
  // from the start each frame; a step back in time starts it again
  const groove = canvasOf(w, h), gctx = groove.getContext('2d');
  gctx.translate(L.cx, L.cy); gctx.scale(zoom, zoom); gctx.lineCap = 'round'; gctx.lineJoin = 'round';
  let cut = 0;
  function cutTo(to){
    if(to < cut){ gctx.clearRect(-w, -h, w * 2, h * 2); cut = 0; }
    layout.forEach((g, i) => {
      const gap = Math.min(GAP, (g.end - g.start) * .2);
      strokeGroove(gctx, point, Math.max(cut - .5, g.start + gap), Math.min(to, g.end - gap), LINES, 1.5, colorOf(entries[i]));
    });
    cut = to;
  }

  function label(ctx, cover, alpha){
    if(!cover || alpha <= 0) return;
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(L.cx, L.cy, labelR, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(cover, L.cx - labelR, L.cy - labelR, labelR * 2, labelR * 2);
    ctx.restore();
  }
  function names(ctx, r, alpha){
    if(alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.font = '700 ' + L.namePx + 'px Antonio, sans-serif';
    text(ctx, shareFitText(ctx, r.name, RIGHT - LEFT), L.cx, L.nameY, ctx.font, kit.ink, 'center');
    ctx.font = '400 ' + L.artistPx + 'px Archivo, sans-serif';
    text(ctx, shareFitText(ctx, r.artist, RIGHT - LEFT), L.cx, L.nameY + L.artistDy, ctx.font, kit.sub, 'center');
    ctx.globalAlpha = 1;
  }
  function draw(ctx, ms){
    const t = ms / 1000, k = pace((t - time.start) / (time.stop - time.start));
    const upto = t > time.start ? grooveProgress(firsts, length, k) : 0;
    const closing = smooth((t - time.stop) / .7);
    const at = Math.min(records.length - 1, Math.floor(k * records.length)), into = k * records.length - at;
    const turn = at ? smooth(into / .22) : 1, arrive = smooth((t - .3) / .6);
    ctx.globalAlpha = 1;
    ctx.drawImage(still, 0, 0);

    cutTo(upto);
    ctx.globalAlpha = .62 + .38 * closing;
    ctx.drawImage(groove, 0, 0);
    ctx.save();
    ctx.translate(L.cx, L.cy); ctx.scale(zoom, zoom); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalAlpha = 1 - closing;
    if(closing < 1) layout.forEach((g, i) => {
      if(entries[i].albumId !== records[at].albumId || g.start >= upto) return;
      strokeGroove(ctx, point, g.start + 4.5, Math.min(upto, g.end - 4.5), [0], 9.5, colorOf(entries[i]));
    });
    if(upto > 0 && closing < 1){
      const [x, y] = point(upto, 0);
      ctx.fillStyle = '#FFFDF5'; ctx.shadowColor = '#FFFDF5'; ctx.shadowBlur = 26;
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    if(at) label(ctx, covers[at - 1], arrive);
    label(ctx, covers[at], arrive * turn);
    label(ctx, topCover, smooth((t - time.stop - .4) / .5));
    ctx.globalAlpha = arrive; ctx.fillStyle = '#07080C';
    ctx.beginPath(); ctx.arc(L.cx, L.cy, 3.6 * zoom, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;

    // one name goes before the next comes, so two never overlap
    const shown = arrive * (1 - smooth((t - time.stop) / .35));
    if(turn < .5) names(ctx, records[at - 1], shown * (1 - turn * 2));
    else names(ctx, records[at], shown * (turn * 2 - 1));
    drawTops(ctx, kit, L, data, t - time.stop - .4);
    if(L.rowY !== null) drawCoverRow(ctx, covers, L.rowY, L.rowMax, 1, t - time.stop - 1.1);
  }
  return { width: w, height: h, seconds: time.seconds, stillAt: time.seconds * 1000, draw };
}
