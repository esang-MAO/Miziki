// PS10 (docs/50_PROFILE_SIDES.md): where things are in the sky, for the
// Night sky room. Pure maths, no DOM and no state, so the tests can hold it
// against known positions.
//
// The Sun, Moon and planets follow Paul Schlyter's "How to compute
// planetary positions" (good to a few arcminutes this century, far finer
// than a phone background needs). Everything is put in the J2000 frame the
// star catalogue (sky-data.js) uses, so the planets sit in the right place
// among the stars; the whole sky can be off by a fraction of a degree,
// which nobody can see.

const RAD = Math.PI / 180;
const sin = d => Math.sin(d * RAD);
const cos = d => Math.cos(d * RAD);
const atan2 = (y, x) => Math.atan2(y, x) / RAD;
const norm = d => ((d % 360) + 360) % 360;

// days since 2000 Jan 0.0 UT, Schlyter's day number
export function dayNumber(date){
  return date.getTime() / 86400000 + 2440587.5 - 2451543.5;
}

// Local sidereal time in degrees.
export function siderealDeg(date, lon){
  const jd = date.getTime() / 86400000 + 2440587.5;
  return norm(280.46061837 + 360.98564736629 * (jd - 2451545.0) + lon);
}

// Right ascension/declination (degrees) to altitude/azimuth (degrees,
// azimuth from north through east).
export function altAz(ra, dec, lat, lst){
  const h = lst - ra;
  const sinAlt = sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(h);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) / RAD;
  const az = atan2(-cos(dec) * sin(h), sin(dec) * cos(lat) - cos(dec) * cos(h) * sin(lat));
  return {alt, az: norm(az)};
}

function kepler(M, e){
  let E = M + e / RAD * sin(M) * (1 + e * cos(M));
  for(let i = 0; i < 6; i++) E = E - (E - e / RAD * sin(E) - M) / (1 - e * cos(E));
  return E;
}

// ecliptic longitude/latitude of date -> J2000 right ascension/declination
function eclToEq(lon, lat, r, d){
  lon = lon - 3.82394e-5 * d; // precession back to J2000
  const ecl = 23.4393; // J2000 obliquity
  const x = r * cos(lon) * cos(lat), y = r * sin(lon) * cos(lat), z = r * sin(lat);
  const ye = y * cos(ecl) - z * sin(ecl), ze = y * sin(ecl) + z * cos(ecl);
  return {ra: norm(atan2(ye, x)), dec: atan2(ze, Math.hypot(x, ye)), dist: r};
}

function sunEcl(d){
  const w = 282.9404 + 4.70935e-5 * d, e = 0.016709 - 1.151e-9 * d;
  const M = norm(356.0470 + 0.9856002585 * d);
  const E = kepler(M, e);
  const xv = cos(E) - e, yv = Math.sqrt(1 - e * e) * sin(E);
  return {lon: norm(atan2(yv, xv) + w), r: Math.hypot(xv, yv), M, L: norm(M + w)};
}

export function sunRaDec(date){
  const d = dayNumber(date), s = sunEcl(d);
  return eclToEq(s.lon, 0, s.r, d);
}

// Orbital elements: N, i, w, a, e, M as [base, rate per day].
const ELEMENTS = {
  Mercury: [[48.3313, 3.24587e-5], [7.0047, 5.00e-8], [29.1241, 1.01444e-5], [0.387098, 0], [0.205635, 5.59e-10], [168.6562, 4.0923344368]],
  Venus: [[76.6799, 2.46590e-5], [3.3946, 2.75e-8], [54.8910, 1.38374e-5], [0.723330, 0], [0.006773, -1.302e-9], [48.0052, 1.6021302244]],
  Mars: [[49.5574, 2.11081e-5], [1.8497, -1.78e-8], [286.5016, 2.92961e-5], [1.523688, 0], [0.093405, 2.516e-9], [18.6021, 0.5240207766]],
  Jupiter: [[100.4542, 2.76854e-5], [1.3030, -1.557e-7], [273.8777, 1.64505e-5], [5.20256, 0], [0.048498, 4.469e-9], [19.8950, 0.0830853001]],
  Saturn: [[113.6634, 2.38980e-5], [2.4886, -1.081e-7], [339.3939, 2.97661e-5], [9.55475, 0], [0.055546, -9.499e-9], [316.9670, 0.0334442282]],
};
export const PLANETS = Object.keys(ELEMENTS);

function orbit([N, i, w, a, e, M], d){
  const at = ([b, r]) => b + r * d;
  const n = at(N), inc = at(i), ww = at(w), aa = at(a), ee = at(e), mm = norm(at(M));
  const E = kepler(mm, ee);
  const xv = aa * (cos(E) - ee), yv = aa * Math.sqrt(1 - ee * ee) * sin(E);
  const v = atan2(yv, xv), r = Math.hypot(xv, yv);
  const xh = r * (cos(n) * cos(v + ww) - sin(n) * sin(v + ww) * cos(inc));
  const yh = r * (sin(n) * cos(v + ww) + cos(n) * sin(v + ww) * cos(inc));
  const zh = r * sin(v + ww) * sin(inc);
  return {lon: norm(atan2(yh, xh)), lat: atan2(zh, Math.hypot(xh, yh)), r, M: mm};
}

export function planetRaDec(name, date){
  const d = dayNumber(date);
  const p = orbit(ELEMENTS[name], d);
  if(name === 'Jupiter' || name === 'Saturn'){
    const Mj = norm(19.8950 + 0.0830853001 * d), Ms = norm(316.9670 + 0.0334442282 * d);
    if(name === 'Jupiter'){
      p.lon += -0.332 * sin(2 * Mj - 5 * Ms - 67.6) - 0.056 * sin(2 * Mj - 2 * Ms + 21) + 0.042 * sin(3 * Mj - 5 * Ms + 21)
        - 0.036 * sin(Mj - 2 * Ms) + 0.022 * cos(Mj - Ms) + 0.023 * sin(2 * Mj - 3 * Ms + 52) - 0.016 * sin(Mj - 5 * Ms - 69);
    } else {
      p.lon += 0.812 * sin(2 * Mj - 5 * Ms - 67.6) - 0.229 * cos(2 * Mj - 4 * Ms - 2) + 0.119 * sin(Mj - 2 * Ms - 3)
        + 0.046 * sin(2 * Mj - 6 * Ms - 69) + 0.014 * sin(Mj - 3 * Ms + 32);
      p.lat += -0.020 * cos(2 * Mj - 4 * Ms - 2) + 0.018 * sin(2 * Mj - 6 * Ms - 49);
    }
  }
  // heliocentric -> geocentric: add the Sun's geocentric position
  const s = sunEcl(d);
  const xh = p.r * cos(p.lon) * cos(p.lat), yh = p.r * sin(p.lon) * cos(p.lat), zh = p.r * sin(p.lat);
  const xg = xh + s.r * cos(s.lon), yg = yh + s.r * sin(s.lon);
  return eclToEq(atan2(yg, xg), atan2(zh, Math.hypot(xg, yg)), Math.hypot(xg, yg, zh), d);
}

// The Moon: J2000 ra/dec (geocentric), distance in Earth radii, and the
// lit fraction of its disc (0 new .. 1 full).
export function moonRaDec(date){
  const d = dayNumber(date);
  const p = orbit([[125.1228, -0.0529538083], [5.1454, 0], [318.0634, 0.1643573223], [60.2666, 0], [0.054900, 0], [115.3654, 13.0649929509]], d);
  const s = sunEcl(d);
  const Mm = p.M, Ms = s.M;
  const Nm = norm(125.1228 - 0.0529538083 * d);
  const Lm = norm(Nm + 318.0634 + 0.1643573223 * d + Mm);
  const D = Lm - s.L, F = Lm - Nm;
  const lon = p.lon - 1.274 * sin(Mm - 2 * D) + 0.658 * sin(2 * D) - 0.186 * sin(Ms) - 0.059 * sin(2 * Mm - 2 * D)
    - 0.057 * sin(Mm - 2 * D + Ms) + 0.053 * sin(Mm + 2 * D) + 0.046 * sin(2 * D - Ms) + 0.041 * sin(Mm - Ms)
    - 0.035 * sin(D) - 0.031 * sin(Mm + Ms) - 0.015 * sin(2 * F - 2 * D) + 0.011 * sin(Mm - 4 * D);
  const lat = p.lat - 0.173 * sin(F - 2 * D) - 0.055 * sin(Mm - F - 2 * D) - 0.046 * sin(Mm + F - 2 * D)
    + 0.033 * sin(F + 2 * D) + 0.017 * sin(2 * Mm + F);
  const r = p.r - 0.58 * cos(Mm - 2 * D) - 0.46 * cos(2 * D);
  const elong = Math.acos(Math.max(-1, Math.min(1, cos(lat) * cos(lon - s.lon)))) / RAD;
  return Object.assign(eclToEq(lon, lat, r, d), {lit: (1 - cos(elong)) / 2});
}

// The Moon as seen from the ground: about a degree lower than from the
// Earth's centre when it's near the horizon (parallax).
export function moonAltAz(date, lat, lon){
  const m = moonRaDec(date);
  const h = altAz(m.ra, m.dec, lat, siderealDeg(date, lon));
  const par = Math.asin(1 / m.dist) / RAD;
  return {alt: h.alt - par * cos(h.alt), az: h.az, lit: m.lit, ra: m.ra, dec: m.dec};
}
