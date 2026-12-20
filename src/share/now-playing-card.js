import { albumKey, trackIdentityKey, selectVariant, albumPressingTrack, pressingKey } from '../record-art/tiers.js';
import { albumMetalFor, trackMetalFor } from '../record-art/metals.js';
import { getVariantDef } from '../record-art/tiers.js';
import {
  SHARE_FORMATS, shareFitText, shareFitLines, loadImageEl, drawCover,
  roundRectPath, resolveShareStyle, drawDiagonalWordmark,
  fillShareDisc, fillVariantSwatch, drawSunIcon, drawShareFooter,
} from './styles.js';
import { spinPhaseWording } from '../sundown/spin-wording.js';
import { RPM_45 } from '../record-art/format.js';
import { albumSigns, albumKongo } from '../record-art/signs.js';

// SH3 (docs/18_SHARE.md): the track-specific lookups fillShareDisc() itself
// used to do are now this card's own job — the moved function (styles.js)
// takes an already-resolved {art, look, variant, metal} instead, so the
// Record card (whose own `data` already arrives pre-resolved by the
// gatefold) doesn't need to pull in trackIdentityKey/albumKey/
// selectVariant/albumMetalFor/trackMetalFor just to call it.
function discInfoFor(t, look){
  const albumId = albumKey(t);
  // PS2 (docs/59_PRESSINGS_250.md): an earned sign shows on the card as on
  // the platter, painted with the same album seed
  const signId = look === 'kongo' ? albumKongo(t) : albumSigns(t).find(id => getVariantDef(id).group === look);
  if(signId) return { art: t.art || null, look: 'variant', variant: signId, seed: albumId, metal: null,
    label: { album: t.tags ? t.tags.album : '', artist: t.tags ? t.tags.artist : '' } };
  return {
    art: t.art || null,
    look,
    // The album's own pressing, not whichever side is actually playing —
    // see albumPressingTrack()'s comment (record-art/tiers.js) — so the
    // shared card's disc always matches what the platter itself shows.
    variant: selectVariant(albumPressingTrack(albumId) || t).variant,
    // PX2 (docs/48_PRESSINGS_REDESIGN.md): the seed the platter's own
    // painted splatter uses, so the card shows the same one.
    seed: pressingKey(albumPressingTrack(albumId) || t),
    metal: trackMetalFor(trackIdentityKey(t)) || albumMetalFor(albumId),
    // WS3 (docs/33_WALL_AND_LABELS.md): printed only once the disc is
    // large enough to read (fillShareDisc()'s own 90px floor) -- today
    // that's the rare "full disc, standing alone" Story layout below.
    // Speed/side aren't resolved here (this card has no side-length data
    // to derive a real vinyl format from), so the label's own defaults
    // (33⅓, Side A) stand in rather than guessing.
    label: { album: t.tags ? t.tags.album : '', artist: t.tags ? t.tags.artist : '' },
  };
}

// FS8 (docs/25_FROM_SCRATCH.md point 2): "one line 'Spun at dusk · Vinyl ·
// FLAC 16/44.1'" — sentence case. SR1 splits it in two so the card can
// draw "Spun at dusk" in the accent and the rest in the softer colour.
// Each part is omitted outright when its data is missing.
export function spinSummaryParts(t, mode, phase, includePhase){
  const wording = includePhase !== false ? spinPhaseWording(phase) : null;
  const rest = [];
  if(mode) rest.push(mode === 'vinyl' ? 'Vinyl' : 'Pure');
  if(t && t.meta && t.meta.codec){
    const rateB = [t.meta.rate ? (t.meta.rate/1000).toFixed(1) : null, t.meta.bits].filter(Boolean).join('/');
    rest.push(rateB ? (t.meta.codec + ' ' + rateB) : t.meta.codec);
  }
  return { spun: wording ? 'Spun ' + wording : '', rest: rest.join(' · ') };
}

// SR1: the sticker on the jacket, from S.recordFormat: '12″ · 33⅓', '7″ · 45'
export function formatStickerText(recordFormat){
  if(!recordFormat || !recordFormat.size) return null;
  const size = String(recordFormat.size).replace(/"/g, '\u2033');
  return size + ' · ' + (recordFormat.speed === RPM_45 ? '45' : '33\u2153');
}

// SR1: the pressing line under the album ("WOAD & MADDER PRESSING"), or
// null when the record has no pressing of its own to name -- plain black
// Jet is every record's starting pressing, not one it found.
export function pressingLineText(variantId){
  if(!variantId || variantId === 'jet') return null;
  const def = getVariantDef(variantId);
  return def && def.name && def !== getVariantDef('jet') ? def.name.toUpperCase() + ' PRESSING' : null;
}

// SR1 (docs/56_SHARE_ROOM.md): where the jacket and the record sit. The
// record stands on the shelf ledge in front of its jacket, over the
// jacket's right third; a rare pressing (its own art is the label)
// stands alone. Pure, so the layout is testable.
export function nowPlayingLayout(format, rare){
  const story = format === 'story';
  const w = 1080, left = 96, right = w - 96;
  const side = story ? 600 : 470;
  const jx = left, jy = story ? 240 : 80;
  const ledgeY = jy + side;
  let r, cx;
  if(rare){
    r = story ? 300 : 235; cx = w / 2;
  } else {
    r = Math.round(side * (story ? 0.4 : 0.42)); cx = jx + Math.round(side * 0.68) + r;
  }
  return { story, w, left, right, side, jx, jy, ledgeY, ledgeThick: story ? 30 : 24,
    cx, cy: ledgeY - r, r, textTop: ledgeY + (story ? 285 : 150), footerLineY: story ? 1598 : 960 };
}

function shadowed(ctx, blur, dy, alpha, draw){
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,' + alpha + ')'; ctx.shadowBlur = blur; ctx.shadowOffsetY = dy;
  draw(); ctx.restore();
}

// the record's drop shadow on the ledge and jacket -- its own call so the
// spinning video (share/spin-video.js) can draw it under a turning record
export function drawDiscShadow(ctx, cx, cy, r){
  shadowed(ctx, 46, 18, .6, () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.fillStyle = '#111'; ctx.fill(); });
}

// the "12″ · 33⅓" sticker on the jacket's top-right corner
function drawFormatSticker(ctx, x, y, text, story){
  ctx.save();
  ctx.translate(x, y); ctx.rotate(-0.03);
  const px = story ? 30 : 24;
  // the bundled mono has no "⅓"; the browser fills that one glyph in
  // from the next mono face it has
  ctx.font = '500 ' + px + 'px "IBM Plex Mono", ui-monospace, Menlo, monospace';
  const sw = ctx.measureText(text).width + 40, sh = story ? 54 : 44;
  shadowed(ctx, 10, 3, .35, () => { ctx.fillStyle = '#EFE6D2'; ctx.fillRect(-sw, 0, sw, sh); });
  ctx.fillStyle = '#2A2418'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(text, -sw + 20, sh/2 + 1);
  ctx.restore();
}

/* ---- Now Playing card (composePlayerShareImage). SR1 (docs/
   56_SHARE_ROOM.md) redrew it to FS8's frame 05 at full size, in the
   room colour: the jacket with the record standing in front of it on the
   room's shelf, then left-aligned title, artist, album · year, the
   pressing, the spin line, and the shared footer. `opts`: {style,
   format, data, withDisc, scene}. `data` is gathered by sheet.js's
   gatherNowPlayingData() -- the composer touches nothing but its
   arguments. `withDisc: false` leaves the record off (the spinning video
   draws it per frame) and `scene`, when given, gets {cx, cy, r, disc}. ---- */
export async function composePlayerShareImage(opts){
  const style = opts.style || 'room', format = opts.format === 'square' ? 'square' : 'story';
  const dim = SHARE_FORMATS[format];
  const w = dim.w, h = dim.h;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  if('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
  try{ await document.fonts.ready; }catch(_e){} // Font Loading API unavailable/rejects -- expected, not logged
  const data = opts.data;
  if(!data || !data.track) return canvas;
  const t = data.track;
  const look = data.look;
  const rare = look === 'rare';
  const L = nowPlayingLayout(format, rare);
  const disc = discInfoFor(t, look);

  const kit = await resolveShareStyle(style, t.art || null, data.room || null);
  kit.paintBg(ctx, w, h, L.ledgeY);
  if(kit.ledge) kit.ledge(ctx, 0, L.ledgeY, w, L.ledgeThick);

  if(!rare){
    shadowed(ctx, 60, 22, .6, () => { roundRectPath(ctx, L.jx, L.jy, L.side, L.side, 6); ctx.fillStyle = '#000'; ctx.fill(); });
    let drewArt = false;
    if(t.art){
      try{
        const img = await loadImageEl(t.art);
        ctx.save(); roundRectPath(ctx, L.jx, L.jy, L.side, L.side, 6); ctx.clip();
        drawCover(ctx, img, L.jx, L.jy, L.side, L.side);
        ctx.restore();
        drewArt = true;
      }catch(_e){} // broken art -- the wordmark jacket below stands in
    }
    if(!drewArt) await drawDiagonalWordmark(ctx, L.jx, L.jy, L.side);
    if(data.formatText) drawFormatSticker(ctx, L.jx + L.side - 26, L.jy + 26, data.formatText, L.story);
  }

  if(opts.scene) Object.assign(opts.scene, { cx: L.cx, cy: L.cy, r: L.r, disc });
  if(opts.withDisc !== false){
    drawDiscShadow(ctx, L.cx, L.cy, L.r);
    await fillShareDisc(ctx, disc, L.cx, L.cy, L.r, false);
  }

  // the words, left-aligned on the dark room
  const left = L.left, maxW = L.right - L.left;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  let y = L.textTop;
  const title = t.tags ? t.tags.title : (t.name || '');
  const fit = shareFitLines(ctx, title, maxW, L.story ? 2 : 1, L.story ? 112 : 84, '700', 'Antonio, sans-serif');
  ctx.font = '700 ' + fit.fontSize + 'px Antonio, sans-serif'; ctx.fillStyle = kit.ink;
  fit.lines.forEach((line, k) => { if(k) y += Math.round(fit.fontSize * 1.02); ctx.fillText(line, left, y); });

  y += L.story ? 62 : 50;
  ctx.font = '500 ' + (L.story ? 40 : 32) + 'px Archivo, sans-serif'; ctx.fillStyle = kit.ink;
  ctx.fillText(shareFitText(ctx, t.tags ? (t.tags.artist || '') : '', maxW), left, y);

  const albumYear = [t.tags ? t.tags.album : '', data.year || null].filter(Boolean).join(' · ');
  if(albumYear){
    y += L.story ? 60 : 46;
    ctx.font = '400 ' + (L.story ? 32 : 26) + 'px Archivo, sans-serif'; ctx.fillStyle = kit.sub;
    ctx.fillText(shareFitText(ctx, albumYear, maxW), left, y);
  }

  const pressing = pressingLineText(disc.variant);
  if(pressing){
    y += L.story ? 72 : 52;
    const def = getVariantDef(disc.variant);
    const chip = L.story ? 40 : 32, px = L.story ? 28 : 23;
    fillVariantSwatch(ctx, def, left, y - chip + Math.round(chip * 0.18), chip, 6);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = '600 ' + px + 'px "IBM Plex Mono", monospace';
    ctx.fillStyle = def.band === 'scarce' ? kit.accent : kit.ink;
    if('letterSpacing' in ctx) ctx.letterSpacing = '.06em';
    ctx.fillText(shareFitText(ctx, pressing, maxW - chip - 18), left + chip + 18, y);
    if('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  const { spun, rest } = spinSummaryParts(t, data.mode, data.phase, data.includePhase);
  if(spun || rest){
    y += pressing ? (L.story ? 96 : 56) : (L.story ? 130 : 70);
    const px = L.story ? 32 : 26;
    let x = left;
    ctx.font = '500 ' + px + 'px Archivo, sans-serif';
    if(spun){
      const iconR = L.story ? 18 : 14;
      drawSunIcon(ctx, left + iconR, y - iconR * 0.7, iconR, kit.accent);
      x = left + iconR * 2 + 26;
      ctx.textAlign = 'left';
      ctx.fillStyle = kit.accent; ctx.fillText(spun, x, y); x += ctx.measureText(spun).width;
    }
    if(rest){
      const text = spun ? '  ·  ' + rest : rest;
      ctx.fillStyle = kit.sub; ctx.fillText(shareFitText(ctx, text, L.right - x), x, y);
    }
  }

  await drawShareFooter(ctx, kit, { left: L.left, right: L.right, lineY: L.footerLineY, format, ownerName: data.ownerName || null });
  return canvas;
}

// SR2: the parts the spinning video draws each frame -- the card without
// its record, the record alone (a 2r+4 square canvas), and where it sits.
export async function composeSpinScene(opts){
  const scene = {};
  const bg = await composePlayerShareImage(Object.assign({}, opts, { withDisc: false, scene }));
  if(!scene.disc) return null;
  const size = scene.r * 2 + 4;
  const disc = document.createElement('canvas');
  disc.width = size; disc.height = size;
  const dctx = disc.getContext('2d');
  dctx.imageSmoothingEnabled = true;
  await fillShareDisc(dctx, scene.disc, size / 2, size / 2, scene.r, false);
  return { bg, disc, cx: scene.cx, cy: scene.cy, r: scene.r, drawShadow: drawDiscShadow };
}
