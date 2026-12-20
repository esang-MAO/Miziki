import { getVariantDef, SOLID_IDS, EFFECT_IDS, RARE_IDS, ZOETROPE_IDS, SIGN_IDS, KONGO_IDS } from '../record-art/tiers.js';
import {
  SHARE_FORMATS, shareFitText, roundRectPath,
  resolveShareStyle, drawDiagonalWordmark, loadImageEl, drawCover, fillShareDisc, fillVariantSwatch, drawShareFooter,
} from './styles.js';

/* ---- Pressings card (composePressingsShareImage) — a grid of unlocked
   pressings, shared from Profile › Records › Pressings. QC2 (docs/
   24_QUIET_COUNTS.md): a "PRESSINGS" kicker, the owned-only chip grid
   grouped by family (same grouping and order as the profile's own chart,
   profile/storefront.js's renderPressingCard — no "N of 110", no family
   counts), a 3-column grid of the most recently discovered pressings
   (newest first), a "+ N more" line when the collection outgrows the
   grid, and a footer. `opts`: {style, format, data}. `data` is gathered
   by the Records screen: {records (S.collection values, already sorted
   newest-first — see sortPressingsNewestFirst below), ownedIds (the
   merged set of every owned variant id, across all four families),
   ownerName, room} — docs/18_SHARE.md, SH4 items 1 and 2. SR1 (docs/
   56_SHARE_ROOM.md) redrew it at full size in the room colour: a large
   title on the sky, the family chips beside their names, and the records
   three to a shelf, like the shelf in the room. ---- */

const GRID_COLS = 3;
// SR1: three shelves on a story, two on a square
const GRID_ROWS = { story: 3, square: 2 };

// SH4 item 7: the pure decision logic — a plain sort, two row-count
// mappings and a format function, each testable without touching a
// canvas (the actual ownership arithmetic — which variant ids a device
// has earned — is history/achievements.js's job, unchanged by this card
// and not re-tested here; this card only ever formats what it's given).

// S.collection has no ordering of its own (a plain object keyed by album
// id) — newest-discovered-first is this card's own presentation choice,
// so the sort lives here rather than in the Records screen that gathers it.
export function sortPressingsNewestFirst(records){
  return [...(records || [])].sort((a, b) => (b.discoveredAt || 0) - (a.discoveredAt || 0));
}

// `maxRows`, when given, further caps the format's own row count — WS4:
// the footer can leave room for fewer rows than the format allows, so the
// card passes how many rows actually fit above it.
export function tileCountFor(format, maxRows = Infinity){
  const rows = Math.max(0, Math.min(GRID_ROWS[format] || GRID_ROWS.square, maxRows));
  return GRID_COLS * rows;
}

// null (not an empty string) when everything already fits — the line is
// omitted outright, per the doc's own "only when there are more."
export function moreCountText(records, format, maxRows = Infinity){
  const extra = Math.max(0, (records ? records.length : 0) - tileCountFor(format, maxRows));
  return extra > 0 ? ('+ ' + extra + ' MORE · NEWEST FIRST') : null;
}

// QC1/QC2: the same family grouping/order profile/storefront.js's
// renderPressingCard() draws (SOLID_IDS/EFFECT_IDS/RARE_IDS/ZOETROPE_IDS's
// own order, record-art/tiers.js) — duplicated here rather than shared,
// since one draws DOM chips and the other canvas ones.
const PRESSING_FAMILIES = [
  {label:'COLORS', ids:SOLID_IDS}, {label:'EFFECTS', ids:EFFECT_IDS},
  {label:'RARE', ids:RARE_IDS}, {label:'ZOETROPES', ids:ZOETROPE_IDS},
  {label:'SIGNS', ids:SIGN_IDS},   // PS2 (docs/59_PRESSINGS_250.md)
  {label:'KONGO', ids:KONGO_IDS},  // PS3
];

// the families that have at least one owned pressing, each with only its
// owned ids, in the chart's own order -- never a missing chip
export function ownedFamilies(ownedIds){
  const owned = ownedIds || new Set();
  return PRESSING_FAMILIES.map(f => ({label: f.label, ids: f.ids.filter(id => owned.has(id))})).filter(f => f.ids.length);
}

// SR1: every size on the card, at the full 1080-wide export
export const PRESSINGS_SIZES = {
  story:  {title: 112, titleY: 330, chip: 36, chipGap: 12, famFont: 22, famRow: 50, famLabelW: 190,
    art: 190, cover: 152, discR: 91, name: 26, album: 24, rowGap: 30, ledge: 16, footerLineY: 1598, moreFont: 24},
  square: {title: 80, titleY: 140, chip: 28, chipGap: 9, famFont: 17, famRow: 38, famLabelW: 150,
    art: 168, cover: 134, discR: 80, name: 22, album: 20, rowGap: 24, ledge: 14, footerLineY: 960, moreFont: 18},
};

// where the shelves start (just under the chips) and how many fit above
// the footer, for a card showing `familyCount` rows of chips. Pure.
export function pressingsShelves(format, familyCount){
  const fmt = format === 'square' ? 'square' : 'story';
  const S = PRESSINGS_SIZES[fmt];
  const chipsTop = S.titleY + (fmt === 'story' ? 44 : 30);
  const gridTop = chipsTop + familyCount * S.famRow + (fmt === 'story' ? 40 : 28);
  const rowH = S.art + S.ledge + 22 + S.name + 12 + S.album + S.rowGap;
  const rowsFit = Math.max(1, Math.floor((S.footerLineY - 40 - gridTop + S.rowGap) / rowH));
  return { chipsTop, gridTop, rowH, rowsFit: Math.min(rowsFit, GRID_ROWS[fmt]) };
}

function shadowed(ctx, blur, dy, alpha, draw){
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,' + alpha + ')'; ctx.shadowBlur = blur; ctx.shadowOffsetY = dy;
  draw(); ctx.restore();
}

// one shelf tile: the cover leaning at the back, the pressing standing in
// front of it on the ledge at `base`, and its name and album under the ledge
async function drawTile(ctx, kit, S, rec, x, base, maxTextW){
  const coverTop = base - S.cover;
  shadowed(ctx, 22, 8, .5, () => { roundRectPath(ctx, x, coverTop, S.cover, S.cover, 5); ctx.fillStyle = '#000'; ctx.fill(); });
  let drewArt = false;
  if(rec.art){
    try{
      const img = await loadImageEl(rec.art);
      ctx.save(); roundRectPath(ctx, x, coverTop, S.cover, S.cover, 5); ctx.clip();
      drawCover(ctx, img, x, coverTop, S.cover, S.cover);
      ctx.restore();
      drewArt = true;
    }catch(_e){} // broken art -- the wordmark jacket stands in
  }
  if(!drewArt) await drawDiagonalWordmark(ctx, x, coverTop, S.cover);

  const dcx = x + S.cover * 0.62 + S.discR, dcy = base - S.discR;
  shadowed(ctx, 26, 10, .55, () => { ctx.beginPath(); ctx.arc(dcx, dcy, S.discR, 0, Math.PI*2); ctx.fillStyle = '#111'; ctx.fill(); });
  await fillShareDisc(ctx, {art: rec.art || null, look: 'variant', variant: rec.variant, metal: null}, dcx, dcy, S.discR, false);

  const def = getVariantDef(rec.variant);
  const scarce = !!(def && def.band === 'scarce');
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  let ny = base + S.ledge + 22 + Math.round(S.name * 0.8);
  ctx.font = '600 ' + S.name + 'px "IBM Plex Mono", monospace';
  ctx.fillStyle = scarce ? kit.accent : kit.ink;
  ctx.fillText(shareFitText(ctx, (def ? def.name : 'Pressing').toUpperCase(), maxTextW), x, ny);
  ny += 12 + S.album;
  ctx.font = '400 ' + S.album + 'px Archivo, sans-serif'; ctx.fillStyle = kit.sub;
  ctx.fillText(shareFitText(ctx, rec.name || '', maxTextW), x, ny);
}

export async function composePressingsShareImage(opts){
  const { style = 'room', data } = opts || {};
  const format = opts && opts.format === 'square' ? 'square' : 'story';
  const dim = SHARE_FORMATS[format];
  const w = dim.w, h = dim.h;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  if('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
  try{ await document.fonts.ready; }catch(_e){} // Font Loading API unavailable/rejects -- expected, not logged

  const S = PRESSINGS_SIZES[format];
  const left = 96, right = w - 96;
  const fams = ownedFamilies(data && data.ownedIds);
  const { chipsTop, gridTop, rowH, rowsFit } = pressingsShelves(format, fams.length);

  const kit = await resolveShareStyle(style, null, data && data.room || null);
  kit.paintBg(ctx, w, h, gridTop + S.art);
  if(!data) return canvas;

  // the title, on the sky
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = '700 ' + S.title + 'px Antonio, sans-serif'; ctx.fillStyle = kit.ink;
  shadowed(ctx, 24, 4, .35, () => ctx.fillText('PRESSINGS', left, S.titleY));

  // QC2: one row of found chips per family, the family's name at its left
  let y = chipsTop;
  fams.forEach(f => {
    ctx.textAlign = 'left';
    ctx.font = '500 ' + S.famFont + 'px "IBM Plex Mono", monospace'; ctx.fillStyle = kit.ink;
    if('letterSpacing' in ctx) ctx.letterSpacing = '.08em';
    ctx.globalAlpha = .82; ctx.fillText(f.label, left, y + S.chip/2 + S.famFont*0.36); ctx.globalAlpha = 1;
    if('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    let x = left + S.famLabelW;
    for(const id of f.ids){
      if(x + S.chip > right) break;
      shadowed(ctx, 8, 3, .35, () => fillVariantSwatch(ctx, getVariantDef(id), x, y, S.chip, 8));
      x += S.chip + S.chipGap;
    }
    y += S.famRow;
  });

  // the records, three to a shelf, as many shelves as fit above the footer
  const records = data.records || [];
  const tileW = Math.floor((right - left) / GRID_COLS);
  const shown = Math.min(records.length, tileCountFor(format, rowsFit));
  for(let row = 0; row * GRID_COLS < shown; row++){
    const base = gridTop + row * rowH + S.art;
    if(kit.ledge) kit.ledge(ctx, 0, base, w, S.ledge);
    for(let c = 0; c < GRID_COLS && row * GRID_COLS + c < shown; c++){
      await drawTile(ctx, kit, S, records[row * GRID_COLS + c], left + c * tileW, base, tileW - 24);
    }
  }

  // "+ N MORE · NEWEST FIRST" beside the title, so the shelves keep their room
  const more = moreCountText(records, format, rowsFit);
  if(more){
    ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.font = '500 ' + S.moreFont + 'px Archivo, sans-serif'; ctx.fillStyle = kit.ink; ctx.globalAlpha = .8;
    if('letterSpacing' in ctx) ctx.letterSpacing = '.06em';
    ctx.fillText(more, right, S.titleY);
    if('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.globalAlpha = 1; ctx.textAlign = 'left';
  }

  await drawShareFooter(ctx, kit, { left, right, lineY: S.footerLineY, format, ownerName: data.ownerName || null });
  return canvas;
}
