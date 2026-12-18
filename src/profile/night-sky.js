// PS10 (docs/50_PROFILE_SIDES.md): the Night sky room. The sky behind the
// profile is the real one over you: the stars, constellations, Moon and
// planets where they are for your location and the time it is, worked out
// on the phone (sky-math.js) from a small catalogue (sky-data.js). Nothing
// is sent anywhere.
//
// skySvg() is the pure half: a place, a time and a size in, an SVG string
// out. startNightSky() is the DOM half: it paints that SVG into the
// holder's --room-sky (18-storefront.css draws --room-sky behind side A and
// fading under side B), and repaints every few minutes so the sky turns
// while the profile is open.
//
// The view looks the way the Moon and planets travel: south from the
// northern hemisphere, north from the southern, turned halfway toward the
// Moon when it's up near that side, with the horizon near the bottom of
// the screen. In daylight the brightest stars still show, faintly, on a
// blue sky with the Sun where it is.
import { S } from '../state.js';
import { siderealDeg, altAz, sunRaDec, planetRaDec, moonAltAz, PLANETS } from './sky-math.js';
import { STARS, LINES, NAMES, CONSTELLATIONS } from './sky-data.js';

const RAD = Math.PI / 180;
export const SKY_REPAINT_MS = 5 * 60 * 1000;
const STAR_COLOURS = ['#BFD4FF', '#E4ECFF', '#FFF6E6', '#FFE2B8', '#FFC98E'];
const PLANET_COLOURS = {Mercury: '#E8DCC8', Venus: '#FFF8E0', Mars: '#FF9A6A', Jupiter: '#FFF0D0', Saturn: '#F3D9A0'};
const FONT = 'system-ui,-apple-system,sans-serif';
const SERIF = 'Georgia,serif';

// Where to draw from when the user hasn't shared a location: a rough spot
// from the device's own time zone (longitude from the UTC offset, a
// mid-latitude north, or south for the southern zones). Close enough that
// the same constellations are up.
const SOUTHERN = /^(Australia|Antarctica)\/|^Pacific\/(Auckland|Chatham|Fiji|Tongatapu|Noumea)$|^America\/(Argentina|Santiago|Sao_Paulo|Montevideo|Asuncion|La_Paz|Lima)|^Africa\/(Johannesburg|Maputo|Harare|Lusaka|Windhoek|Gaborone|Maseru|Mbabane|Kinshasa|Luanda|Lubumbashi|Dar_es_Salaam|Nairobi)$|^Indian\/(Mauritius|Reunion|Antananarivo)$/;
export function skyLocation(date = new Date(), sun = S.sun, zone){
  if(sun && Number.isFinite(sun.lat) && Number.isFinite(sun.lon)) return {lat: sun.lat, lon: sun.lon, guessed: false};
  let tz = zone;
  if(tz === undefined){ try{ tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; }catch(_e){ tz = ''; } } // no Intl: fall back to the north
  return {lat: SOUTHERN.test(tz) ? -30 : 40, lon: Math.max(-180, Math.min(180, -date.getTimezoneOffset() / 4)), guessed: true};
}

function view(azCentre, altCentre, width, height){
  const vec = (alt, az) => [Math.cos(alt * RAD) * Math.sin(az * RAD), Math.cos(alt * RAD) * Math.cos(az * RAD), Math.sin(alt * RAD)];
  const f = vec(altCentre, azCentre), r = [Math.cos(azCentre * RAD), -Math.sin(azCentre * RAD), 0];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // about 90 degrees across, horizon straight ahead at 94% of the height
  const k = width * 0.615, horizonY = height * 0.936;
  const cy = horizonY - 2 * k * Math.tan(altCentre * RAD / 2);
  return {
    horizonY, vec, dot,
    project(alt, az){
      const v = vec(alt, az), c = dot(v, f);
      if(c < -0.2) return null;
      const s = 2 * k / (1 + c);
      return [width / 2 + s * dot(v, r), cy - s * dot(v, u)];
    },
    inside: p => !!p && p[0] > -40 && p[0] < width + 40 && p[1] > -40 && p[1] < height + 40,
  };
}

const n1 = v => Math.round(v * 10) / 10;
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

// The sky for one place and moment, as an SVG string sized width x height.
// Returns {svg, facing, sunAlt, moon, planets} so the tests can check what
// was drawn and where.
export function skySvg({lat, lon, date = new Date(), width = 390, height = 844}){
  const lst = siderealDeg(date, lon);
  const sun = sunRaDec(date);
  const sunH = altAz(sun.ra, sun.dec, lat, lst);
  const moon = moonAltAz(date, lat, lon);
  const day = sunH.alt > -6, dusk = !day && sunH.alt > -12;

  // which way to look
  const base = lat >= 0 ? 180 : 0;
  let delta = ((moon.az - base + 540) % 360) - 180;
  const facing = (moon.alt > 3 && Math.abs(delta) < 100) ? (base + delta / 2 + 360) % 360 : base;
  const V = view(facing, 42, width, height);
  const out = [];
  const stops = day ? ['#173563', '#3C6AA3', '#9DBBD8'] : dusk ? ['#060A1E', '#1A2350', '#4A4670'] : ['#03050F', '#0A1330', '#22304E'];
  const hy = (V.horizonY / height).toFixed(3);
  out.push(`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${stops[0]}"/><stop offset=".55" stop-color="${stops[1]}"/><stop offset="${hy}" stop-color="${stops[2]}"/><stop offset="1" stop-color="${stops[2]}"/></linearGradient>`
    + '<radialGradient id="glow"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
    + '<radialGradient id="halo"><stop offset="0" stop-color="#F4EEDC" stop-opacity=".35"/><stop offset="1" stop-color="#F4EEDC" stop-opacity="0"/></radialGradient>'
    + '<radialGradient id="sunglow"><stop offset="0" stop-color="#FFE9B0" stop-opacity=".8"/><stop offset="1" stop-color="#FFE9B0" stop-opacity="0"/></radialGradient></defs>'
    + `<rect width="${width}" height="${height}" fill="url(#g)"/>`);

  const at = (ra10, dec10) => altAz(ra10 / 10, dec10 / 10, lat, lst);

  // constellation lines
  let path = '';
  for(const run of LINES){
    let prev = null;
    for(let i = 0; i < run.length; i += 2){
      const h = at(run[i], run[i + 1]);
      const p = h.alt > -2 ? V.project(h.alt, h.az) : null;
      if(p && prev && (V.inside(p) || V.inside(prev))) path += `M${n1(prev[0])} ${n1(prev[1])}L${n1(p[0])} ${n1(p[1])}`;
      prev = p;
    }
  }
  if(path) out.push(`<path d="${path}" stroke="#9FB6E8" stroke-opacity="${day ? .16 : .28}" stroke-width=".8" fill="none"/>`);

  // stars: fainter near the horizon; only the brightest in daylight
  const limit = day ? 32 : dusk ? 40 : 99;
  for(let i = 0; i < STARS.length; i += 4){
    const m10 = STARS[i + 2];
    if(m10 > limit) continue;
    const h = at(STARS[i], STARS[i + 1]);
    if(h.alt < 0) continue;
    const p = V.project(h.alt, h.az);
    if(!V.inside(p)) continue;
    const m = m10 / 10, low = Math.max(0, (4 - h.alt) / 4) * 0.9;
    let op = Math.max(.3, Math.min(1, 1.2 - m * .13 - low));
    if(day) op *= .55;
    const rr = Math.max(.6, 2.7 - m * .42);
    if(m < 1.6) out.push(`<circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="${n1(rr * 4.5)}" fill="url(#glow)" opacity=".5"/>`);
    out.push(`<circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="${n1(rr)}" fill="${STAR_COLOURS[STARS[i + 3]]}" opacity="${op.toFixed(2)}"/>`);
  }

  // names: the best-known constellations, quietly, and the brightest stars
  for(const [ra, dec, name] of CONSTELLATIONS){
    const h = at(ra, dec);
    if(h.alt < 8) continue;
    const p = V.project(h.alt, h.az);
    if(!p || p[0] < 24 || p[0] > width - 24 || p[1] < 30 || p[1] > V.horizonY - 20) continue;
    out.push(`<text x="${Math.round(p[0])}" y="${Math.round(p[1])}" fill="#9FB6E8" fill-opacity=".45" font-size="9" letter-spacing="1.6" text-anchor="middle" font-family="${FONT}">${esc(name.toUpperCase())}</text>`);
  }
  for(const [ra, dec, name] of NAMES){
    const h = at(ra, dec);
    if(h.alt < 2) continue;
    const p = V.project(h.alt, h.az);
    if(!V.inside(p)) continue;
    out.push(`<text x="${Math.round(p[0] + 6)}" y="${Math.round(p[1] - 5)}" fill="#E8EEFF" fill-opacity=".55" font-size="9" font-family="${FONT}">${esc(name)}</text>`);
  }

  // planets
  const planets = [];
  for(const name of PLANETS){
    const q = planetRaDec(name, date);
    const h = altAz(q.ra, q.dec, lat, lst);
    const p = h.alt > 0 ? V.project(h.alt, h.az) : null;
    const shown = V.inside(p);
    planets.push({name, alt: h.alt, az: h.az, shown});
    if(!shown) continue;
    const c = PLANET_COLOURS[name];
    out.push(`<circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="10" fill="url(#glow)" opacity=".55"/><circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="2.6" fill="${c}"/>`
      + `<text x="${Math.round(p[0] + 7)}" y="${Math.round(p[1] + 12)}" fill="${c}" fill-opacity=".8" font-size="10" font-style="italic" font-family="${SERIF}">${name}</text>`);
  }

  // the Sun, by day
  if(day && sunH.alt > 0){
    const p = V.project(sunH.alt, sunH.az);
    if(V.inside(p)) out.push(`<circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="70" fill="url(#sunglow)"/><circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="11" fill="#FFF4D6"/>`
      + `<text x="${Math.round(p[0] + 16)}" y="${Math.round(p[1] + 4)}" fill="#FFF4D6" font-size="10" font-style="italic" font-family="${SERIF}">Sun</text>`);
  }

  // the Moon, lit on the side facing the Sun
  const mp = moon.alt > 0 ? V.project(moon.alt, moon.az) : null;
  const moonShown = V.inside(mp);
  if(moonShown){
    const R = 13, [x, y] = mp;
    const sv = V.vec(sunH.alt, sunH.az), mv = V.vec(moon.alt, moon.az), sd = V.dot(sv, mv);
    const step = [0, 1, 2].map(i => mv[i] + 0.03 * (sv[i] - sd * mv[i]));
    const len = Math.hypot(...step);
    const q = V.project(Math.asin(step[2] / len) / RAD, (Math.atan2(step[0], step[1]) / RAD + 360) % 360) || [x + 1, y];
    const angle = Math.atan2(q[1] - y, q[0] - x) / RAD;
    const ex = R * Math.abs(1 - 2 * moon.lit);
    out.push(`<circle cx="${n1(x)}" cy="${n1(y)}" r="${R * 4}" fill="url(#halo)"/>`
      + `<g transform="translate(${n1(x)} ${n1(y)}) rotate(${n1(angle)})"><circle r="${R}" fill="#1A2236"/>`
      + `<path d="M0 ${-R}A${R} ${R} 0 0 1 0 ${R}A${n1(ex)} ${R} 0 0 ${moon.lit > .5 ? 1 : 0} 0 ${-R}Z" fill="#F4EEDC"/></g>`
      + `<text x="${Math.round(x + R + 6)}" y="${Math.round(y + 4)}" fill="#F4EEDC" fill-opacity=".8" font-size="10" font-style="italic" font-family="${SERIF}">Moon</text>`);
  }

  // a dark tree line along the real horizon, and the compass points on it
  const ridge = [];
  for(let a = -90, i = 0; a <= 90; a++, i++){
    const p = V.project(0, facing + a);
    if(p) ridge.push(`${n1(p[0])} ${n1(p[1] - (4 + 6 * Math.abs(Math.sin(i * .9)) + 5 * Math.abs(Math.sin(i * .31))))}`);
  }
  out.push(`<path d="M${ridge.join('L')}L${width + 50} ${height}L-50 ${height}Z" fill="${day ? '#1A2430' : '#05070C'}"/>`);
  for(const [a, label] of [[0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']]){
    const off = ((a - facing + 540) % 360) - 180;
    if(Math.abs(off) > 90) continue;
    const p = V.project(0, a);
    if(!p || p[0] < 12 || p[0] > width - 12) continue;
    out.push(`<text x="${Math.round(p[0])}" y="${Math.round(p[1] + 16)}" fill="#9FB6E8" fill-opacity=".5" font-size="10" text-anchor="middle" font-family="${FONT}">${label}</text>`);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${out.join('')}</svg>`;
  return {svg, facing, sunAlt: sunH.alt, moon: Object.assign({shown: moonShown}, moon), planets};
}

// The value for --room-sky: the SVG as a background image, kept to the
// bottom of the screen so the horizon sits under the shelf.
export function skyBackground(svg){
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") center bottom/cover no-repeat,#03050F`;
}

export function paintNightSky(node, {width, height} = {}){
  if(!node || !node.style) return;
  const w = Math.round(width || (typeof window !== 'undefined' && window.innerWidth) || 390);
  const h = Math.round(height || (typeof window !== 'undefined' && window.innerHeight) || 844);
  const {lat, lon} = skyLocation();
  node.style.setProperty('--room-sky', skyBackground(skySvg({lat, lon, date: new Date(), width: w, height: h}).svg));
}

// Paints the holder now and every SKY_REPAINT_MS while it's still on the
// page; a re-render builds a new holder and starts its own, and the old
// one's timer stops itself once its holder is gone.
export function startNightSky(holder){
  paintNightSky(holder);
  if(typeof setInterval === 'undefined') return;
  const timer = setInterval(() => {
    if(!holder.isConnected){ clearInterval(timer); return; }
    paintNightSky(holder);
  }, SKY_REPAINT_MS);
}
