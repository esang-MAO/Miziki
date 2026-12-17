/* ================= share image =================
   Composed off-screen, not a screenshot of the tab — this has to work as a
   standalone object for people who don't have the app. Pure function,
   independent of the view layer (see PROFILE spec §6, §8): takes options,
   returns a canvas, touches nothing else. Front is a record sleeve: the #1
   album's art as the jacket, wordmark fallback when there is none. Stats
   read like a back-cover track listing. */
/* ---- style x format system (Part 2 §2). Styles (Night/Cover/Paper)
   resolve to a small "kit" — a background painter plus ink/sub/accent
   colours and chip styling — and formats resolve to pixel dimensions and a
   safe-zone band, kept in one table each rather than per-card magic
   numbers. Composers below take it from there. ---- */

// SH3 (docs/18_SHARE.md): the two constant colour tables fillShareDisc()
// needs below — METAL_COLORS (metal-tier gradients) and getVariantDef
// (the id-to-pattern-def lookup, already falling back to 'jet' for an
// unrecognized/missing id). Neither module touches the DOM at its own
// top level (just `S`/`$` imports that don't execute on load), so this
// doesn't cost styles.js the "safe to import directly in Node, no
// mocking" property tests/unit/share.test.js's own SHARE_FORMATS/
// resolveShareStyle tests rely on — only the two card composers that
// actually resolve a track's look (now-playing-card.js, via
// record-art/looks.js's own resolveLook()) still need the rest of
// tiers.js/metals.js's own machinery.
import { getVariantDef } from '../record-art/tiers.js';
import { paintedCanvas, paints } from '../record-art/pressing-paint.js';
import { METAL_COLORS } from '../record-art/metals.js';
import { wordmarkMarkup } from '../ui/wordmark.js';
// UN6 (docs/36_UNIFORMITY.md): moved to src/ui/art-color.js, unchanged,
// so the gatefold's own cover-tint math (artTint()/spineColor()) can sit
// beside the one function that already turns cover art into a colour,
// instead of each screen growing its own copy.
// loadImageEl() moved to art-color.js alongside shareDominantColor() (so
// the gatefold's own tint lookup, UN6, can use it without this whole
// module — which pulls in ui/wordmark.js's Vite-only `?raw` SVG import,
// unsafe for node:test to statically resolve); re-exported here since
// several share/*.js card composers still import it from this file.
import { shareDominantColor, loadImageEl, artAnchor, artTint, contrastRatio } from '../ui/art-color.js';
import { deltaE, toLab, fromLab } from '../ui/palette-ref.js';
export { loadImageEl };

export const SHARE_BG = ['#1D2F38', '#101A20', '#07080C'];

// WS4: the share sheet only ever offers Story and Square (#shareFormatSeg,
// miziki.html) -- portrait never had its own picker chip, so it's dropped
// here too. A previously-saved 'portrait' default is mapped to 'square'
// by parsePrefs (src/storage/prefs.js).
export const SHARE_FORMATS = {
  story:    {w:1080, h:1920, safeTop:250, safeBottom:1670},
  square:   {w:1080, h:1080, safeTop:70,  safeBottom:1010}
};

export function shareFitText(ctx, text, maxWidth){
  if(ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while(s.length > 1 && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
  return s + '…';
}

// measures and shrinks text to fit maxWidth across at most maxLines,
// wrapping on spaces, stepping the font size down before ever truncating
export function shareFitLines(ctx, text, maxWidth, maxLines, baseSize, weight, family){
  const wrap = size => {
    ctx.font = weight + ' ' + size + 'px ' + family;
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = []; let line = '';
    for(const word of words){
      const test = line ? line + ' ' + word : word;
      if(line && ctx.measureText(test).width > maxWidth){ lines.push(line); line = word; }
      else line = test;
    }
    if(line) lines.push(line);
    return lines;
  };
  for(let size = baseSize; size >= Math.round(baseSize*0.55); size -= 2){
    const lines = wrap(size);
    if(lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= maxWidth)) return { lines, fontSize: size };
  }
  const size = Math.round(baseSize*0.55);
  const lines = wrap(size).slice(0, maxLines);
  if(lines.length) lines[lines.length-1] = shareFitText(ctx, lines[lines.length-1], maxWidth);
  for(let i = 0; i < lines.length; i++) lines[i] = shareFitText(ctx, lines[i], maxWidth);
  return { lines, fontSize: size };
}

export function shareSwatchGradient(ctx, cx, cy, r, colors){
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, colors[0]); g.addColorStop(0.6, colors[1]); g.addColorStop(1, colors[2]);
  return g;
}

// QC1/QC2 (docs/24_QUIET_COUNTS.md): a small pressing chip, the canvas
// counterpart of record-art/tiers.js's own CSS variantBackground() — used
// by the Pressings share card to draw the same found-chips grid the
// profile's own pressing-chart card shows. WS3 (docs/33_WALL_AND_
// LABELS.md): these were rounded squares (`radius`, now unused and kept
// only so this signature doesn't change) — now discs, same footprint,
// with faint groove rings and the small paper label (drawPaperLabelBase()
// below) so they read as tiny records. A zoetrope keeps its own look
// plain underneath, the same exemption the wall's own small discs and
// the full share disc below give it.
export function fillVariantSwatch(ctx, def, x, y, size, _radius){
  const cx = x + size/2, cy = y + size/2, r = size/2;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.closePath(); ctx.clip();
  const [a, b, c] = def.colors;
  // PX2/PX3 (docs/48_PRESSINGS_REDESIGN.md): a splatter or marble chip
  // is the same painting as the platter, seeded from the pressing's own
  // name like the profile's chips. Twice the chip's size for a crisp
  // share image; the shapes below stay only as the no-canvas fallback.
  const painted = paints(def) ? paintedCanvas(def, null, Math.ceil(size * 2)) : null;
  if(painted){
    ctx.drawImage(painted, x, y, size, size);
  } else if(def.pattern === 'split'){
    const [i1, i2] = def.inks || [a, c];
    ctx.fillStyle = i1; ctx.fillRect(x, y, size, size/2);
    ctx.fillStyle = i2; ctx.fillRect(x, y + size/2, size, size/2);
  } else if(def.pattern === 'swirl'){
    const [i1, i2] = def.inks || [a, b];
    const g = ctx.createConicGradient(0, cx, cy);
    [i1, i2, i1, i2, i1, i2, i1].forEach((col, i) => g.addColorStop(i/6, col));
    ctx.fillStyle = g; ctx.fillRect(x, y, size, size);
  } else if(def.pattern === 'splatter'){
    ctx.fillStyle = c; ctx.fillRect(x, y, size, size);
    [[30,25],[70,20],[50,50],[20,65],[80,60]].forEach(([px, py], i) => {
      ctx.beginPath(); ctx.arc(x + (px/100)*size, y + (py/100)*size, size*0.09, 0, Math.PI*2);
      ctx.fillStyle = i % 2 ? b : a; ctx.fill();
    });
  } else {
    ctx.fillStyle = shareSwatchGradient(ctx, cx, cy, r, def.colors);
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, r*0.62, 0, Math.PI*2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r*0.8, 0, Math.PI*2); ctx.stroke();
  if(def.pattern !== 'zoetrope') drawPaperLabelBase(ctx, cx, cy, r*0.42);
}


// whole-pixel positions, and a step-halving downscale for large source art
// so it never samples a single too-sharp blit — never upscales past source
export function drawCover(ctx, img, x, y, w, h){
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const scale = Math.min(1, Math.max(w / img.width, h / img.height));
  const sw = Math.min(img.width, w / scale), sh = Math.min(img.height, h / scale);
  const sx = (img.width - sw) / 2, sy = (img.height - sh) / 2;
  let src = img, srcW = img.width, srcH = img.height, cropX = sx, cropY = sy, cropW = sw, cropH = sh;
  while(cropW * scale < cropW / 2 && cropW > w * 2 && cropH > h * 2){
    const half = document.createElement('canvas');
    half.width = Math.max(1, Math.round(srcW/2)); half.height = Math.max(1, Math.round(srcH/2));
    half.getContext('2d').drawImage(src, 0, 0, half.width, half.height);
    const ratio = half.width / srcW;
    cropX *= ratio; cropY *= ratio; cropW *= ratio; cropH *= ratio;
    src = half; srcW = half.width; srcH = half.height;
  }
  ctx.drawImage(src, cropX, cropY, cropW, cropH, x, y, w, h);
}

// SH3 (docs/18_SHARE.md): moved here from now-playing-card.js so the
// Record card can reuse it too — fills the full disc circle with
// whatever look is resolved for a track, same precedence
// applyDiscVariant() uses on the real platter, so a share image never
// falls back to a generic disc. `info` is `{art, look, variant, metal}`,
// already resolved by the caller (now-playing-card.js reads a live
// track; record-card.js's own `data` already carries all four
// pre-resolved by the gatefold) — this function itself does no
// track/album lookups of its own, which is what keeps it safe to import
// WS2/WS3 (docs/33_WALL_AND_LABELS.md): the paper label's own base look --
// gradient, ring (a solid olive edge, a thin paper-coloured gap, then a
// faint second olive ring, the same three-step treatment 18-storefront.
// css's .paper-label-sm/02-stage-platter.css's .label.paper-label use as
// a layered box-shadow), and the spindle hole. Shared by every disc this
// file draws a centre label on -- the full share disc below and the
// Pressings card's own chip-grid discs (fillVariantSwatch above). Printed
// text (paperLabelTextLayout()'s own job) is drawn separately, only once
// the disc is large enough to read.
function drawPaperLabelBase(ctx, cx, cy, lr){
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, lr, 0, Math.PI*2); ctx.closePath(); ctx.clip();
  const paperGrad = ctx.createRadialGradient(cx - lr*0.24, cy - lr*0.36, 0, cx, cy, lr*1.3);
  paperGrad.addColorStop(0, '#F4EFE4'); paperGrad.addColorStop(1, '#DCD3BE');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(cx - lr, cy - lr, lr*2, lr*2);
  ctx.restore();
  ctx.lineWidth = Math.max(1, lr*0.05);
  ctx.beginPath(); ctx.arc(cx, cy, lr - ctx.lineWidth/2, 0, Math.PI*2); ctx.strokeStyle = '#3E3D22'; ctx.stroke();
  ctx.lineWidth = Math.max(1, lr*0.07);
  ctx.beginPath(); ctx.arc(cx, cy, Math.max(0, lr - lr*0.12), 0, Math.PI*2); ctx.strokeStyle = 'rgba(244,239,228,.9)'; ctx.stroke();
  ctx.lineWidth = Math.max(1, lr*0.05);
  ctx.beginPath(); ctx.arc(cx, cy, Math.max(0, lr - lr*0.2), 0, Math.PI*2); ctx.strokeStyle = 'rgba(62,61,34,.5)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, lr*0.08), 0, Math.PI*2);
  ctx.fillStyle = '#14110F'; ctx.fill();
}

// WS3: the label's own printed text layout -- MIZIKI · speed above the
// title, the album title above the hole, the artist below it, the side
// near the bottom. Pure (only measures/fits with the given ctx, never
// draws or touches the DOM) so the "nothing crosses the hole" rule and
// the fit-at-size behaviour (lr 90/140/200) are unit-testable without a
// real canvas. `label`: {album, artist, speedText, sideText}, all
// optional. Returns null below the 90px floor the plan sets -- the label
// is too small to print on, so the caller falls back to two plain ink
// bars instead. Every y below is an offset from the label's own centre,
// not an absolute canvas position.
export function paperLabelTextLayout(ctx, lr, label){
  if(lr < 90 || !label) return null;
  const titleMax = lr * 1.6, subMax = lr * 1.4;
  const kickerSize = Math.max(8, Math.round(lr * 0.11));
  const titleSize = Math.round(lr * 0.26);
  const subSize = Math.round(lr * 0.16);
  const sideSize = Math.max(7, Math.round(lr * 0.1));

  ctx.font = '600 ' + kickerSize + 'px "IBM Plex Mono", monospace';
  const kicker = shareFitText(ctx, 'MIZIKI · ' + (label.speedText || '33⅓'), titleMax);

  ctx.font = '700 ' + titleSize + 'px Antonio, sans-serif';
  const title = shareFitText(ctx, label.album || '', titleMax);

  ctx.font = '500 ' + subSize + 'px Archivo, sans-serif';
  const artist = shareFitText(ctx, label.artist || '', subMax);

  ctx.font = '600 ' + sideSize + 'px "IBM Plex Mono", monospace';
  const side = shareFitText(ctx, 'SIDE ' + (label.sideText || 'A'), titleMax);

  // the title's baseline sits at -lr*0.22 (at or above the plan's own
  // -lr*0.18 ceiling) and the artist's top sits at lr*0.22 (at or below
  // the plan's own lr*0.12 floor) -- a fixed margin past each rule so
  // neither ever reaches into the hole band between those two lines.
  const titleY = -lr * 0.22;
  const kickerY = titleY - Math.round(titleSize * 0.85);
  const artistTopY = lr * 0.22;
  const artistY = artistTopY + Math.round(subSize * 0.8);
  const sideY = lr * 0.84;

  return { kicker, kickerY, kickerSize, title, titleY, titleSize, artist, artistY, artistTopY, subSize, side, sideY, sideSize };
}

// at this module's own top level (see the file-header comment above).
// `half` is true for the normal composition, where only the left
// semicircle ends up visible once the art square is drawn on top:
// asymmetric patterns need to orient themselves so both their colors
// land in that visible half instead of reading as one flat color (see
// LIBRARY spec §2, disc rendering). `info.label` ({album, artist,
// speedText, sideText}, all optional): when present and the label is
// large enough to read, the real printed text draws (paperLabelText
// Layout() above); otherwise two plain ink bars stand in for it. Rare
// pressings always draw their own art inside the label instead (no
// text), same as before WS3.
// PX2: `info.seed` (optional) is the album's pressingKey(), so a splatter
// on the card is the same one the platter shows.
export async function fillShareDisc(ctx, info, cx, cy, r, half){
  const { art, look, variant, metal, label, seed } = info;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.closePath(); ctx.clip();
  ctx.fillStyle = '#1C1A1F'; ctx.fillRect(cx - r, cy - r, r*2, r*2);
  if(look === 'rare'){
    try{
      const img = await loadImageEl(art);
      drawCover(ctx, img, cx - r, cy - r, r*2, r*2);
      const dark = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      dark.addColorStop(0, 'rgba(0,0,0,.12)'); dark.addColorStop(0.88, 'rgba(0,0,0,.55)'); dark.addColorStop(1, 'rgba(0,0,0,.78)');
      ctx.fillStyle = dark; ctx.fillRect(cx - r, cy - r, r*2, r*2);
    }catch(_e){} // broken/missing cover art -- expected, leaves the plain background
  } else if(look === 'metal'){
    const base = ((METAL_COLORS[metal] || METAL_COLORS.bronze)).mid;
    const colors = [hexMix(base, '#ffffff', 0.45), base, hexMix(base, '#000000', 0.5)];
    ctx.fillStyle = shareSwatchGradient(ctx, cx, cy, r, colors);
    ctx.fillRect(cx - r, cy - r, r*2, r*2);
  } else {
    const def = getVariantDef(variant);
    const [a, b, c] = def.colors;
    let painted = null;
    // plan 49 decision 10: a split, tri-split or pinwheel in the half disc
    // is painted with its seams across, so every colour shows on the left
    const across = !!half && (def.pattern === 'split' || def.pattern === 'tri-split' || def.pattern === 'pinwheel');
    if(paints(def) && (painted = paintedCanvas(def, seed, Math.ceil(r * 4), { across }))){
      // PX2/PX3 and plan 49: the painted pressing
      ctx.drawImage(painted, cx - r, cy - r, r*2, r*2);
    } else if(def.pattern === 'split' && half){
      // a left/right split would read as one flat color once the right
      // half is occluded by the art panel — a top/bottom split instead
      // guarantees both colors land within the visible left arc
      ctx.fillStyle = a; ctx.fillRect(cx - r, cy - r, r*2, r);
      ctx.fillStyle = c; ctx.fillRect(cx - r, cy, r*2, r);
    } else if(def.pattern === 'split'){
      ctx.fillStyle = a; ctx.fillRect(cx, cy - r, r, r*2);
      ctx.fillStyle = c; ctx.fillRect(cx - r, cy - r, r, r*2);
    } else if(def.pattern === 'swirl'){
      // no canvas to paint on: today's colour wheel
      const g = ctx.createConicGradient(0, cx, cy);
      [a, b, c, a, b, c, a].forEach((col, i) => g.addColorStop(i/6, col));
      ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r*2, r*2);
    } else if(def.pattern === 'splatter'){
      // random enough that either half works, so no orientation care needed
      ctx.fillStyle = c; ctx.fillRect(cx - r, cy - r, r*2, r*2);
      const spots = [[30,25],[70,20],[50,50],[20,65],[80,60],[40,80],[65,40],[15,40]];
      spots.forEach(([px, py], i) => {
        const sx = cx - r + (px/100)*r*2, sy = cy - r + (py/100)*r*2;
        ctx.beginPath(); ctx.arc(sx, sy, r*0.06, 0, Math.PI*2);
        ctx.fillStyle = i % 2 ? b : a; ctx.fill();
      });
    } else {
      ctx.fillStyle = shareSwatchGradient(ctx, cx, cy, r, def.colors);
      ctx.fillRect(cx - r, cy - r, r*2, r*2);
    }
  }
  // groove rings so it still reads as a record, not a flat swatch
  ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1;
  for(let rr = r*0.4; rr < r*0.97; rr += r*0.085){
    ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI*2); ctx.stroke();
  }
  ctx.restore();
  // label -- WS3: the real paper centre label (drawPaperLabelBase() above)
  // instead of a flat swatch. Rare pressings keep their own art label,
  // untouched from before WS3.
  const lr = r * 0.32;
  if(look === 'rare'){
    ctx.beginPath(); ctx.arc(cx, cy, lr, 0, Math.PI*2);
    ctx.fillStyle = '#3A2007'; ctx.fill();
    try{
      const limg = await loadImageEl(art);
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, lr, 0, Math.PI*2); ctx.clip();
      drawCover(ctx, limg, cx - lr, cy - lr, lr*2, lr*2);
      ctx.restore();
    }catch(_e){} // broken/missing cover art -- expected, leaves the plain label
    return;
  }
  drawPaperLabelBase(ctx, cx, cy, lr);
  const textLayout = paperLabelTextLayout(ctx, lr, label);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  if(textLayout){
    ctx.fillStyle = '#26202C';
    ctx.font = '600 ' + textLayout.kickerSize + 'px "IBM Plex Mono", monospace';
    if('letterSpacing' in ctx) ctx.letterSpacing = '.08em';
    ctx.fillText(textLayout.kicker, cx, cy + textLayout.kickerY);
    if('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.font = '700 ' + textLayout.titleSize + 'px Antonio, sans-serif';
    ctx.fillText(textLayout.title, cx, cy + textLayout.titleY);
    ctx.font = '500 ' + textLayout.subSize + 'px Archivo, sans-serif';
    ctx.fillText(textLayout.artist, cx, cy + textLayout.artistY);
    ctx.font = '600 ' + textLayout.sideSize + 'px "IBM Plex Mono", monospace';
    if('letterSpacing' in ctx) ctx.letterSpacing = '.06em';
    ctx.fillText(textLayout.side, cx, cy + textLayout.sideY);
    if('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  } else {
    // below the printable floor: two plain ink bars, same shape as the
    // wall's own .paper-label-sm at small sizes (18-storefront.css).
    ctx.fillStyle = '#26202C';
    ctx.fillRect(cx - lr*0.28, cy - lr*0.34, lr*0.56, lr*0.09);
    ctx.fillStyle = 'rgba(38,32,44,.55)';
    ctx.fillRect(cx - lr*0.2, cy + lr*0.2, lr*0.4, lr*0.07);
  }
}

export function roundRectPath(ctx, x, y, w, h, r){
  if(ctx.roundRect){ ctx.beginPath(); ctx.roundRect(x, y, w, h, r); return; }
  ctx.beginPath();
  ctx.moveTo(x+r, y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath();
}

// TY4 (docs/22_TYPE.md): the one drawn mark, not live Antonio text with "zi"
// manually recoloured — ink becomes the letters, accent the rings, same as
// --paper/--accent-text do everywhere else the mark appears. A canvas has
// no access to the live page's custom properties, so the two colours are
// baked into the SVG string (wordmarkMarkup) before it's rasterized.
// data/wordmark.svg's own viewBox: a 4759.6x2128.2 box whose baseline sits
// 2098.2 units from its top — both read off the file so a redraw of the
// mark can't silently drift out of step with this scale/baseline math.
const WORDMARK_VB_W = 4759.6, WORDMARK_VB_H = 2128.2, WORDMARK_VB_BASELINE = 2098.2;
const WORDMARK_CAP_HEIGHT = 1760;   // the "M"'s own cap height, in the same units

const wordmarkImgCache = new Map();
function loadShareWordmarkImg(ink, accent){
  const key = ink + '|' + accent;
  let p = wordmarkImgCache.get(key);
  if(!p){
    const svg = wordmarkMarkup(ink, accent);
    p = loadImageEl('data:image/svg+xml,' + encodeURIComponent(svg));
    wordmarkImgCache.set(key, p);
  }
  return p;
}

// the masthead wordmark — now async (an Image load), so every composer that
// calls it must await it same as it already awaits loadImageEl() for art
export async function drawShareWordmark(ctx, centerX, baselineY, fontPx, ink, accent){
  const img = await loadShareWordmarkImg(ink, accent);
  const scale = (fontPx * 1.05) / WORDMARK_CAP_HEIGHT;
  const w = WORDMARK_VB_W * scale, h = WORDMARK_VB_H * scale;
  const x = centerX - w/2, y = baselineY - (WORDMARK_VB_BASELINE/WORDMARK_VB_H) * h;
  ctx.drawImage(img, x, y, w, h);
}

// measured width of the wordmark at a given size — callers use this to
// center/right-align drawShareWordmark() before drawing it
export function wordmarkWidth(ctx, fontPx){
  const scale = (fontPx * 1.05) / WORDMARK_CAP_HEIGHT;
  return WORDMARK_VB_W * scale;
}

// a tiny, cached static-noise tile for Paper's grain — generated once,
// tiled via a canvas pattern rather than redrawn per pixel
let shareGrainCanvasCache = null;
export function shareGrainTile(){
  if(shareGrainCanvasCache) return shareGrainCanvasCache;
  const size = 96;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const cx = c.getContext('2d');
  const img = cx.createImageData(size, size);
  for(let i = 0; i < img.data.length; i += 4){
    const v = 180 + Math.floor(Math.random()*50);
    img.data[i] = v; img.data[i+1] = v; img.data[i+2] = v;
    img.data[i+3] = Math.random() < 0.5 ? 12 : 5;
  }
  cx.putImageData(img, 0, 0);
  shareGrainCanvasCache = c;
  return c;
}

export function hslStr(h, s, l){ return 'hsl(' + h.toFixed(0) + ',' + Math.round(s*100) + '%,' + Math.round(l*100) + '%)'; }

// the inverse of rgbToHsl() below -- needed only to hand shareTriad() its
// documented {r,g,b} shape when the only colour on hand is shareDominant
// Color()'s own {h,s,l} (0-1 ranges, h in degrees).
function hslToRgb(h, s, l){
  const c = (1 - Math.abs(2*l - 1)) * s;
  const x = c * (1 - Math.abs(((h/60) % 2) - 1));
  const m = l - c/2;
  let r=0, g=0, b=0;
  if(h < 60){ r=c; g=x; b=0; }
  else if(h < 120){ r=x; g=c; b=0; }
  else if(h < 180){ r=0; g=c; b=x; }
  else if(h < 240){ r=0; g=x; b=c; }
  else if(h < 300){ r=x; g=0; b=c; }
  else { r=c; g=0; b=x; }
  return { r: Math.round((r+m)*255), g: Math.round((g+m)*255), b: Math.round((b+m)*255) };
}

// "r,g,b" for an rgba() string -- shareTriad()'s kit builds translucent
// sub/chip colours from its own flat ground/type hexes the same way the
// gradient-based cover kit below already builds them from literal values.
function hexToRgbCss(hex){
  const n = parseInt(hex.replace('#', ''), 16);
  return ((n>>16)&255) + ',' + ((n>>8)&255) + ',' + (n&255);
}

function rgbToHsl(r, g, b){
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b), l = (max+min)/2, d = max-min;
  let h = 0, s = 0;
  if(d !== 0){
    s = l > 0.5 ? d/(2-max-min) : d/(max+min);
    if(max === r) h = ((g-b)/d) % 6;
    else if(max === g) h = (b-r)/d + 2;
    else h = (r-g)/d + 4;
    h = Math.round(h*60); if(h < 0) h += 360;
  }
  return { h, s, l };
}

// CO6 (docs/37_COLOUR.md, recommendation 7): a ground/type/accent triad
// for a share card's cover-derived background, built on CO4's
// artAnchor()/artTint() -- the anchor's own hand-picked pale partner
// (art-color.js's ANCHOR_CANDIDATES) stands in for "the most-partnered
// pale" the plan calls for: that would have come from the same removed
// Wada combination-frequency data the ground anchor itself used to,
// before recommendation 10 asked Ken and he chose a hand-picked table
// instead (CO4). No anchor qualifying falls through to artTint()'s own
// same-hue `from`, and no pale falls through to --paper.
const SHARE_TRIAD_ACCENT = '#E9A24A'; // --amber
const SHARE_TRIAD_TYPE_FALLBACK = '#EFE9DF'; // --paper
const SHARE_TRIAD_CLASH_DELTA_E = 10;
const SHARE_TRIAD_ACCENT_L_MIN = 45, SHARE_TRIAD_ACCENT_L_MAX = 70;
// Wada 3's own three-colour ΔL median (docs/37_COLOUR.md) -- a triad that
// spreads less is flagged for review, never rejected outright.
const SHARE_TRIAD_SPREAD_FLOOR = 43;
export const SHARE_TRIAD_TYPE_CONTRAST_FLOOR = 7; // TY1's --on-dark floor

export function shareTriad(rgb){
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const anchor = artAnchor(hsl);
  const ground = anchor ? anchor.hex : artTint(hsl).from;
  const type = anchor && anchor.pale ? anchor.pale.hex : SHARE_TRIAD_TYPE_FALLBACK;
  let accent = SHARE_TRIAD_ACCENT;
  if(deltaE(accent, ground) < SHARE_TRIAD_CLASH_DELTA_E || deltaE(accent, type) < SHARE_TRIAD_CLASH_DELTA_E){
    // no second real partner in the hand-picked table to reach for --
    // the "next partner" the plan describes is approximated as a step
    // between ground and type, pulled into the L 45-70 band it asks for.
    const g = toLab(ground), t = toLab(type);
    const midL = Math.max(SHARE_TRIAD_ACCENT_L_MIN, Math.min(SHARE_TRIAD_ACCENT_L_MAX, (g.L + t.L) / 2));
    accent = fromLab({ L: midL, a: (g.a + t.a) / 2, b: (g.b + t.b) / 2 });
  }
  const spread = Math.abs(toLab(ground).L - toLab(type).L);
  if(spread < SHARE_TRIAD_SPREAD_FLOOR && import.meta.env && import.meta.env.DEV){
    console.warn('[shareTriad] triad spreads only ' + spread.toFixed(1) + 'ΔL (book\'s three-colour median is 43):', { ground, type, accent });
  }
  return { ground, type, accent };
}

// resolves a style name (+ optional art URL for Cover) into the kit every
// card draws with: a background painter and a consistent ink/sub/accent/
// chip palette, so cards never hand-roll per-style colours inline
export async function resolveShareStyle(style, artURL){
  if(style === 'cover' && artURL){
    try{
      const img = await loadImageEl(artURL);
      const dom = shareDominantColor(img);
      if(dom){
        // CO6 (recommendation 7): the anchor/pale/amber triad, tried first
        // -- a flat ground rather than the old gradient, in the same kit
        // shape every other style already returns. Falls back to today's
        // gradient-based cover kit (below) when the triad's type fails
        // TY1's 7:1 floor against its own ground, per the plan's own
        // "fall back to today's card colours" rule.
        const rgbForTriad = hslToRgb(dom.h, dom.s, dom.l);
        const triad = shareTriad(rgbForTriad);
        if(contrastRatio(triad.type, triad.ground) >= SHARE_TRIAD_TYPE_CONTRAST_FLOOR){
          return {
            name:'cover', ink: triad.type, sub: 'rgba(' + hexToRgbCss(triad.type) + ',.66)', accent: triad.accent,
            chipBorder: 'rgba(' + hexToRgbCss(triad.type) + ',.4)', chipBg: 'rgba(' + hexToRgbCss(triad.ground) + ',.25)',
            paintBg(ctx, w, h){ ctx.fillStyle = triad.ground; ctx.fillRect(0, 0, w, h); }
          };
        }
        // the top stop tracks the art's own lightness (darkened art stays
        // dark, bright art stays bright) so ink contrast has something real
        // to react to; the bottom stop always darkens toward the footer
        const topL = Math.min(0.74, Math.max(0.2, dom.l));
        const botL = Math.max(0.05, topL - 0.3);
        const bgTop = hslStr(dom.h, Math.min(0.6, dom.s + 0.05), topL);
        const bgBot = hslStr(dom.h, Math.min(0.5, dom.s), botL);
        const accent = hslStr(dom.h, Math.min(0.8, dom.s+0.2), Math.min(0.74, topL+0.18));
        // contrast is read against the top stop, since it's lighter/closer
        // to the WCAG-binding case than the always-dark bottom (spec §2)
        const useDark = topL > 0.52;
        return {
          name:'cover', ink: useDark ? '#171310' : '#EFE9DF',
          sub: useDark ? 'rgba(23,19,16,.66)' : 'rgba(239,233,223,.66)', accent,
          chipBorder: useDark ? 'rgba(23,19,16,.4)' : 'rgba(239,233,223,.4)',
          chipBg: useDark ? 'rgba(0,0,0,.1)' : 'rgba(255,255,255,.08)',
          paintBg(ctx, w, h){
            const g = ctx.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, bgTop); g.addColorStop(1, bgBot);
            ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
          }
        };
      }
    }catch(_e){ /* falls through to Night below */ }
  }
  if(style === 'paper'){
    return {
      name:'paper', ink:'#1C1816', sub:'rgba(28,24,22,.62)', accent:'#9A4B17',
      chipBorder:'rgba(28,24,22,.35)', chipBg:'rgba(28,24,22,.07)',
      paintBg(ctx, w, h){
        ctx.fillStyle = '#EDE6D6'; ctx.fillRect(0, 0, w, h);
        const pat = ctx.createPattern(shareGrainTile(), 'repeat');
        ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = pat; ctx.fillRect(0, 0, w, h); ctx.restore();
      }
    };
  }
  return {
    name:'night', ink:'#EFE9DF', sub:'#ABA298', accent:'#E9A24A',
    chipBorder:'rgba(239,233,223,.32)', chipBg:'rgba(255,255,255,.05)',
    paintBg(ctx, w, h){
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, SHARE_BG[0]); g.addColorStop(0.55, SHARE_BG[1]); g.addColorStop(1, SHARE_BG[2]);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
  };
}

// FS8 (docs/25_FROM_SCRATCH.md): "the sky of the phase it was spun in" --
// a muted, desaturated per-phase tint for the Now Playing card's Night
// background (Cover/Paper stay exactly what resolveShareStyle already
// gives them; this is a separate entry point, only ever called for
// style === 'night'). The seven hues are profile/rhythm-card.js's own
// PHASE_COLOR table, duplicated rather than imported -- same call
// player/clock.js's own comment already makes for this exact table: a
// few color strings aren't worth pulling rhythm-card.js's whole
// DOM-touching import chain into this file, which has to stay safe to
// import directly under Node (see the file-header comment above).
const PHASE_SKY = {
  night: '#8E7CC3', dawn: '#E7A7B8', morning: '#9FD8E8', midday: '#EFE9DF',
  afternoon: '#D9C7A0', golden: '#F2B35C', twilight: '#B86A4A',
};
export function nightSkyKit(phase){
  const base = PHASE_SKY[phase] || PHASE_SKY.midday;
  const top = hexMix(base, '#07080C', 0.58);
  return {
    name:'night', ink:'#EFE9DF', sub:'#ABA298', accent:'#E9A24A',
    chipBorder:'rgba(239,233,223,.32)', chipBg:'rgba(255,255,255,.05)',
    paintBg(ctx, w, h){
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, top); g.addColorStop(0.5, SHARE_BG[1]); g.addColorStop(1, SHARE_BG[2]);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
  };
}

// FS8: the small sunset glyph next to the Now Playing card's "Spun at
// dusk" line -- a horizon, a half-sun sitting on it, three short rays.
// Drawn rather than an image asset, same reasoning as every other canvas
// glyph in this file (drawShareWordmark aside, which needs the real mark).
export function drawSunIcon(ctx, cx, cy, r, color){
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.5, r*0.12);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - r*1.4, cy - r*1.4, r*2.8, r*1.4); ctx.clip();
  ctx.beginPath(); ctx.arc(cx, cy, r*0.72, 0, Math.PI*2); ctx.fill();
  ctx.restore();
  [-0.55, 0, 0.55].forEach(t => {
    const x = cx + t*r*1.6;
    ctx.beginPath(); ctx.moveTo(x, cy - r*0.95); ctx.lineTo(x, cy - r*1.4); ctx.stroke();
  });
  ctx.restore();
}

// FS8 (docs/25_FROM_SCRATCH.md point 1): the one footer every share card
// now draws -- the ring wordmark bottom-left, "from the crate of NAME"
// bottom-right, both on the same baseline. `baselineY` is the wordmark's
// own baseline (same convention drawShareWordmark already takes).
// `ownerName` null/empty draws "from the crate" with no name.
export async function drawShareFooter(ctx, kit, w, pad, baselineY, ownerName){
  const wmFontPx = 26;
  const wmW = wordmarkWidth(ctx, wmFontPx);
  await drawShareWordmark(ctx, pad + wmW/2, baselineY, wmFontPx, kit.ink, kit.accent);

  const crateFontPx = 14;
  const prefix = ownerName ? 'from the crate of ' : 'from the crate';
  ctx.font = '400 ' + crateFontPx + 'px Archivo, sans-serif';
  const prefixW = ctx.measureText(prefix).width;
  const nameW = ownerName ? (() => { ctx.font = '600 ' + crateFontPx + 'px Archivo, sans-serif'; return ctx.measureText(ownerName).width; })() : 0;
  const rightEdge = w - pad;
  const startX = rightEdge - prefixW - nameW;
  const baseY = baselineY - Math.round((wmFontPx - crateFontPx) * 0.1);
  ctx.textAlign = 'left';
  ctx.font = '400 ' + crateFontPx + 'px Archivo, sans-serif'; ctx.fillStyle = kit.sub;
  ctx.fillText(prefix, startX, baseY);
  if(ownerName){
    ctx.font = '600 ' + crateFontPx + 'px Archivo, sans-serif'; ctx.fillStyle = kit.ink;
    ctx.fillText(ownerName, startX + prefixW, baseY);
  }
}

// Small color-math/fallback-jacket helpers used by both card composers
// (composeShareImage and composePlayerShareImage) — kept here with the
// rest of the shared style primitives rather than duplicated, or homed
// arbitrarily in just one of the two card modules. Each sat physically
// between the two composer functions in the pre-step-6d main.js, with no
// sub-header of its own, since neither composer "owned" them outright.
export function hexMix(hex, target, amt){
  const c = parseInt(hex.slice(1), 16), t = parseInt(target.slice(1), 16);
  const mix = (shift) => Math.round(((c>>shift & 255) * (1-amt)) + ((t>>shift & 255) * amt));
  return 'rgb(' + mix(16) + ',' + mix(8) + ',' + mix(0) + ')';
}

// FS4 (docs/25_FROM_SCRATCH.md): was hand-drawn spaced "M I Z I K I" text —
// one mark function draws every wordmark now, same as drawShareWordmark
// above. A faint monochrome ghost of the real mark, tilted -12deg like
// every other empty-sleeve/empty-art placeholder (CLAUDE.md's wordmark.js
// comment).
const diagonalWordmarkImg = (() => {
  let p = null;
  return () => {
    if(!p){
      const svg = wordmarkMarkup('rgba(239,233,223,.5)', 'rgba(239,233,223,.5)');
      p = loadImageEl('data:image/svg+xml,' + encodeURIComponent(svg));
    }
    return p;
  };
})();

// Black square with the mark tilted diagonally across it — the fallback
// jacket when a track has no art at all (see LIBRARY spec §2)
export async function drawDiagonalWordmark(ctx, x, y, side){
  ctx.save();
  ctx.fillStyle = '#0B0C0F'; ctx.fillRect(x, y, side, side);
  ctx.beginPath(); ctx.rect(x, y, side, side); ctx.clip();
  const img = await diagonalWordmarkImg();
  const w = side * 0.74, h = w * (WORDMARK_VB_H / WORDMARK_VB_W);
  ctx.translate(x + side/2, y + side/2);
  ctx.rotate(-12 * Math.PI/180);
  ctx.drawImage(img, -w/2, -h/2, w, h);
  ctx.restore();
}
