/* SR1 (docs/56_SHARE_ROOM.md): the Room style -- a share card painted in
   the user's room colour. The room's sky fills the top of the card, the
   record stands on a shelf ledge in the room's shape colour with its lit
   edge, and every word sits on the dark room below the ledge, so the text
   stays readable on the light skies too (Sea glass, a sunny Weather).

   Pure and Node-safe (no DOM at import): the caller hands in `room`,
   already resolved by share/sheet.js's gatherRoom():
     {id}                    a SHELF_FINISHES id (displayShelfFinish() applied)
     {id, sky}               Weather: the CSS gradient for the weather now
     {id, skyImageURL}       Night sky: the real sky as an SVG data URL
   Anything missing falls back to the finish's own stand-in sky. */
import { shelfFinishInfo } from '../profile/shelf-finish.js';

// the room below the ledge fades to this at the card's foot
export const ROOM_FLOOR = '#0E1418';
export const ROOM_INK = '#EFE9DF';
export const ROOM_SUB = '#B3AAA0';
// Ink's lit edge is near white (the same as the words), so the one
// coloured line keeps Miziki's amber there
export const ROOM_AMBER = '#E9A24A';

/* WX1's skies (src/styles/34-weather.css, the linear part of each
   --room-sky), keyed kind-day / kind-night. Duplicated here because a
   canvas can't read a CSS custom property off an element that isn't on
   the page; tests/unit/share-room.test.js holds the two in step. */
export const WEATHER_SKIES = {
  'clear-day': 'linear-gradient(175deg,#2F6DB3 0%,#6EA6DA 58%,#CFE3F1 100%)',
  'clear-night': 'linear-gradient(175deg,#0B1228 0%,#1A2848 60%,#2E3E5E 100%)',
  'cloudy-day': 'linear-gradient(175deg,#6F86A0 0%,#9FB2C4 60%,#D3DCE3 100%)',
  'cloudy-night': 'linear-gradient(175deg,#121826 0%,#222B3C 60%,#39445A 100%)',
  'rain-day': 'linear-gradient(175deg,#4A5466 0%,#6B7485 60%,#9AA2AE 100%)',
  'rain-night': 'linear-gradient(175deg,#1A1F2B 0%,#2B3140 60%,#4A5163 100%)',
  'storm-day': 'linear-gradient(175deg,#2A2638 0%,#3D3A4E 60%,#5E5A70 100%)',
  'storm-night': 'linear-gradient(175deg,#14121E 0%,#2A2638 60%,#3D3A4E 100%)',
  'snow-day': 'linear-gradient(175deg,#8E98A8 0%,#C3CAD4 60%,#E6E9EE 100%)',
  'snow-night': 'linear-gradient(175deg,#343A4A 0%,#565C6C 60%,#7A8090 100%)',
  'fog-day': 'linear-gradient(175deg,#7D8592 0%,#B4B8BE 55%,#D9D6CF 100%)',
  'fog-night': 'linear-gradient(175deg,#2A2D33 0%,#44474D 55%,#5E6066 100%)',
};

// -> the sky for one weather answer ({kind, isDay}), or null
export function weatherSky(w){
  if(!w || !w.kind) return null;
  return WEATHER_SKIES[w.kind + (w.isDay ? '-day' : '-night')] || null;
}

// "linear-gradient(175deg,#3B3150 0%,#B4604E 58%,...)" -> [['#3B3150',0],['#B4604E',.58],...]
export function skyStops(sky){
  return [...String(sky || '').matchAll(/#([0-9A-Fa-f]{6})\s+(\d+(?:\.\d+)?)%/g)].map(m => ['#' + m[1].toUpperCase(), +m[2] / 100]);
}

// SV2 (docs/78_SEASON_VIDEOS.md): the room after dark, for a card whose
// colours have to read on it (the season's groove). The room's own top sky
// colour, taken down until it is no lighter than Sundown's, fading to the
// floor. Returns four hex stops, top to bottom.
const DARK_ROOM_LUMINANCE = 0.038;
const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const luminance = rgb => rgb.reduce((sum, v, i) => {
  const c = v / 255;
  return sum + (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i];
}, 0);
export function darkRoomStops(sky){
  const top = rgbOf((skyStops(sky)[0] || ['#3B3150'])[0]), floor = rgbOf(ROOM_FLOOR);
  const toward = k => top.map((v, i) => Math.round(v + (floor[i] - v) * k));
  let start = 0;
  while(start < 1 && luminance(toward(start)) > DARK_ROOM_LUMINANCE) start += 0.02;
  return [0, 0.38, 0.74, 1].map(k => '#' + toward(Math.min(1, start + (1 - start) * k)).map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase());
}

// VQ1 (docs/79_VIDEO_QUALITY.md): a dark gradient over a whole card has only
// some 45 steps of colour in it, and they show as bands. Each pixel is
// rounded up or down by chance instead, so the steps melt into each other.
// The chance is the same every time, so a card always comes out the same.
function paintSmooth(ctx, w, h, stops){
  if(!ctx.createImageData){ // no pixels to hand -- a plain gradient
    const g = ctx.createLinearGradient(0, 0, 0, h);
    stops.forEach(([c, p]) => g.addColorStop(p, c));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    return;
  }
  const img = ctx.createImageData(w, h), px = img.data, at = stops.map(([c, p]) => [rgbOf(c), p]);
  let seed = 1;
  for(let y = 0, i = 0; y < h; y++){
    const p = y / (h - 1), n = Math.max(1, at.findIndex(s => p <= s[1])), [a, from] = at[n - 1], [b, to] = at[n], k = (p - from) / (to - from);
    const [r, g, bl] = a.map((v, c) => v + (b[c] - v) * k);
    for(let x = 0; x < w; x++, i += 4){
      seed = Math.imul(seed, 48271) & 0x7FFFFFFF;
      const chance = seed / 0x7FFFFFFF;
      px[i] = r + chance; px[i + 1] = g + chance; px[i + 2] = bl + chance; px[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function edgeHex(edge){
  const m = String(edge).match(/rgba?\(([^)]+)\)/);
  if(!m) return ROOM_AMBER;
  return '#' + m[1].split(',').slice(0, 3).map(v => Math.round(parseFloat(v)).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// the room's one coloured line (spin line, scarce pressings, the
// wordmark's rings): its lit edge at full strength, amber for Ink
export function roomAccent(id){
  const f = shelfFinishInfo(id);
  return f.id === 'black' ? ROOM_AMBER : edgeHex(f.edge);
}

// paints `sky` (a CSS gradient string) top to bottom over 0..horizon,
// with CSS's 175deg lean
function paintSkyGradient(ctx, w, horizon, sky){
  const stops = skyStops(sky);
  const g = ctx.createLinearGradient(w * 0.46, 0, w * 0.54, horizon);
  stops.forEach(([c, p]) => g.addColorStop(p, c));
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, horizon);
}

// `loadImage(url)` -> Promise<image>, passed in so this file stays free
// of the DOM (styles.js hands in its own loadImageEl)
export async function roomShareKit(room, loadImage){
  const f = shelfFinishInfo(room && room.id);
  let skyImage = null;
  if(f.id === 'sky' && room && room.skyImageURL && loadImage){
    try{ skyImage = await loadImage(room.skyImageURL); }catch(_e){} // falls back to the stand-in sky below
  }
  const sky = (room && room.sky) || f.sky;
  return {
    name: 'room', room: f.id,
    ink: ROOM_INK, sub: ROOM_SUB, accent: roomAccent(f.id),
    chipBorder: 'rgba(239,233,223,.32)', chipBg: 'rgba(255,255,255,.05)',
    hairline: 'rgba(239,233,223,.14)',
    // SV2: the whole card after dark, with no shelf across it
    darkStops: darkRoomStops(sky),
    paintDark(ctx, w, h){ paintSmooth(ctx, w, h, darkRoomStops(sky).map((c, i) => [c, [0, 0.3, 0.62, 1][i]])); },
    // `horizon`: where the shelf ledge sits; the sky is above it, the
    // dark room below. Without one (a caller that only wants a ground),
    // the sky takes the top 45%.
    paintBg(ctx, w, h, horizon){
      const hz = Math.round(horizon || h * 0.45);
      if(skyImage){
        ctx.fillStyle = '#03050F'; ctx.fillRect(0, 0, w, hz);
        const s = Math.max(w / skyImage.width, hz / skyImage.height);
        const dw = skyImage.width * s, dh = skyImage.height * s;
        // kept to the bottom, so the sky's own horizon sits on the ledge
        ctx.drawImage(skyImage, (w - dw) / 2, hz - dh, dw, dh);
      } else {
        paintSkyGradient(ctx, w, hz, sky);
      }
      const g = ctx.createLinearGradient(0, hz, 0, h);
      g.addColorStop(0, f.shape2); g.addColorStop(1, ROOM_FLOOR);
      ctx.fillStyle = g; ctx.fillRect(0, hz, w, h - hz);
    },
    // a shelf across the card, in the room's shape colour with its lit top edge
    ledge(ctx, x, y, width, thick){
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = thick * 1.4; ctx.shadowOffsetY = thick * 0.5;
      ctx.fillStyle = f.shape; ctx.fillRect(x, y, width, thick);
      ctx.restore();
      ctx.fillStyle = f.edge; ctx.fillRect(x, y, width, Math.max(2, Math.round(thick * 0.12)));
    },
  };
}
