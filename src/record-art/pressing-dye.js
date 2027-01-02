/* Poured and tie dye pressings (DP1, docs/84_DYED_AND_POURED.md), as drawn on
   the page Ken picked them from. Both are opaque and painted per pixel, and
   like every painted pressing a record's own seed decides its pattern.

   A pour is a puck of one colour (def.base) with one or two others
   (def.inks) lying in it, squeezed out by the press: soft where a colour
   was pushed toward the label, torn where it ran out to the rim. A tie dye
   is a cloth folded one way (def.fold), dyed in def.inks in order and
   opened out. */
import { mulberry32, makeNoise, fbm, parseColor, ramp, paintPixels } from './paint-kit.js';
import { mix, saturate } from '../util/oklab.js';

const TAU = Math.PI * 2;
const mod = (a, n) => ((a % n) + n) % n;
const clamp01 = v => Math.max(0, Math.min(1, v));

/* Noise is most of the work here, a dozen layers to a pixel, and most of
   them change slowly. So a slow layer is worked out on a coarse grid once
   and read between its points, which looks the same and takes about a
   quarter of the time. */

// fn(x, y) over the disc, `step` apart in disc radii (coarser on a small
// painting, which can't show more). `reach` is how far past the disc it can be read.
function field(size, step, fn, reach = 1.02){
  const gap = Math.max(step, 3.2 / size), N = Math.ceil(2 * reach / gap) + 2, G = new Float32Array(N * N);
  for(let j = 0; j < N; j++) for(let i = 0; i < N; i++) G[j * N + i] = fn(i * gap - reach, j * gap - reach);
  const last = N - 1.001;
  return (x, y) => {
    const u = Math.max(0, Math.min(last, (x + reach) / gap)), v = Math.max(0, Math.min(last, (y + reach) / gap));
    const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * N + i;
    const top = G[o] + (G[o + 1] - G[o]) * a, low = G[o + N] + (G[o + N + 1] - G[o + N]) * a;
    return top + (low - top) * b;
  };
}
// fn(cos, sin, rad) round the disc, in `most` steps (no more than a small
// painting has pixels round its rim), and `rings` steps out
function polar(size, most, rings, fn){
  const turns = Math.min(most, Math.ceil(size * 3.2));
  const W = turns + 1, G = new Float32Array(W * (rings + 2));
  for(let j = 0; j <= rings + 1; j++) for(let i = 0; i <= turns; i++){
    const a = (i % turns) / turns * TAU;
    G[j * W + i] = fn(Math.cos(a), Math.sin(a), j / rings);
  }
  return (ang, rad) => {
    const u = mod(ang / TAU, 1) * turns, v = Math.min(rings, rad * rings);
    const i = Math.min(turns - 1, u | 0), j = v | 0, a = u - i, b = v - j, o = j * W + i;
    const near = G[o] + (G[o + 1] - G[o]) * a, far = G[o + W] + (G[o + W + 1] - G[o + W]) * a;
    return near + (far - near) * b;
  };
}

/* ---- pours ---- */

/* Where the colour was poured. Each layout is a different way a puck can
   squeeze out; the record picks one, its turn and its own wobble. Ken, Jan 2:
   none may be in the same pattern as the reference photo, which is one long
   bend round the label with an island across from it.
   Gives each ink's blobs [x, y, radius], how soft their inner edge is, and how
   closely blobs run together; or, for a coastline, { cover, scale }. */
export const POUR_LAYOUTS = ['pools', 'flood', 'river', 'lobes', 'facing', 'tide', 'shoals'];
export function pourPlan(layout, inkCount, r){
  const turn = r() * TAU, dir = r() < 0.5 ? -1 : 1, two = inkCount > 1;
  const blobs = Array.from({ length: inkCount }, () => []), j = k => (r() - 0.5) * k;
  const at = (ink, a, q, s) => blobs[ink % inkCount].push([Math.cos(turn + dir * a) * q, Math.sin(turn + dir * a) * q, s]);
  // a bowed line of blobs between two points, each [angle, distance]
  const line = (ink, [a1, q1], [a2, q2], s, count) => {
    const ax = Math.cos(a1) * q1, ay = Math.sin(a1) * q1, dx = Math.cos(a2) * q2 - ax, dy = Math.sin(a2) * q2 - ay;
    const long = Math.hypot(dx, dy) || 1, bow = j(0.5);
    for(let i = 0; i < count; i++){
      const t = i / (count - 1), w = bow * Math.sin(Math.PI * t);
      const x = ax + dx * t - dy / long * w, y = ay + dy * t + dx / long * w;
      at(ink, Math.atan2(y, x), Math.hypot(x, y), s * (1 + j(0.5)));
    }
  };
  const plan = { turn, blobs, soft: 1, join: 16, coast: null };
  const lay = {
    // pools of every size, scattered so no two are level
    pools(){
      plan.soft = 0.7;
      const count = 5 + Math.floor(r() * 3);
      for(let i = 0; i < count; i++){
        const a = i * 2.39996 + j(0.6), q = 0.5 + 0.42 * ((i * 0.618 + 0.2) % 1), s = [0.37, 0.19, 0.3, 0.16, 0.31, 0.2, 0.15][i] + j(0.06);
        at(i, a, q, s);
        if(s > 0.24) at(i, a + j(0.35), q + (r() < 0.5 ? -0.24 : 0.2), s * 0.8);
      }
    },
    // one side flooded in from the rim
    flood(){
      at(0, 0, 1, 0.78 + j(0.14)); at(0, 0.9 * dir + j(0.3), 0.95, 0.42 + j(0.16));
      at(1, 2.7 + j(0.8), 0.95, 0.25 + r() * 0.1);
      if(two) at(1, 3.3 + j(0.4), 0.8, 0.3);
    },
    // a river from rim to rim, off the middle
    river(){
      plan.soft = 0.25; plan.join = 8;
      const o = j(0.6);
      line(0, [o - 0.55, 1.1], [o + 2.3, 1.1], 0.25, 7);
      if(two) line(1, [o + 3.3, 1.1], [o + 5, 1.1], 0.17, 5);
      else at(0, 4.1 + j(0.6), 0.8, 0.16);
    },
    // lobes running out from the label, one big and one small
    lobes(){
      plan.soft = 0.25; plan.join = 8;
      const count = two ? 4 : 3;
      for(let i = 0; i < count; i++){
        const a = i * TAU / count + j(0.7), s = [1, 0.6, 0.8, 0.7][i] + j(0.15);
        at(i, a, 0.38, 0.2 * s); at(i, a + j(0.3), 0.64, 0.3 * s); at(i, a + j(0.5), 0.92, 0.33 * s);
      }
    },
    // two pools facing, unequal
    facing(){
      plan.soft = 0.8;
      at(0, 0, 0.62, 0.42 + j(0.08)); at(0, 0.5 * dir, 0.9, 0.3);
      at(1, 2.9 + j(0.5), 0.76, 0.33 + j(0.06)); at(1, 2.4, 0.95, 0.2);
    },
    // coastlines: bays and islands of any shape, more or less of each
    tide(){ plan.soft = 0.75; plan.coast = { cover: two ? 0.3 : 0.48 + j(0.14), scale: 1.9 }; },
    shoals(){ plan.soft = 0.6; plan.coast = { cover: two ? 0.2 : 0.34 + j(0.1), scale: 2.9 }; },
  };
  lay[layout]();
  return plan;
}

// How far a spot is from an ink's shore (below zero inside it), and which way
// the shore faces there: above zero outward, below toward the label.
function blobShore(blobs, join, size){
  // the pull of every blob at a spot: how strong, and which way
  const pull = pick => field(size, 1 / 30, (x, y) => {
    let sum = 0, way = 0;
    for(const [bx, by, s] of blobs){
      const vx = x - bx, vy = y - by, l = Math.hypot(vx, vy), k = Math.exp(-(l - s) * join);
      sum += k; way += k * (pick === 'x' ? vx : vy) / (l + 0.02);
    }
    return pick ? way / sum : -Math.log(sum) / join;
  }, 1.3);
  const shore = pull(''), wayX = pull('x'), wayY = pull('y');
  return (x, y, cx, cy) => [shore(x, y), wayX(x, y) * cx + wayY(x, y) * cy];
}
function coastShore(n, ink, size, { cover, scale }, turn){
  const ca = Math.cos(turn), sa = Math.sin(turn);
  const height = field(size, 1 / 48, (x, y) => {
    const u = x * ca - y * sa, v = x * sa + y * ca;
    return (0.5 - fbm(n, u * scale + ink * 31 + 12, v * scale * 1.25 + ink * 17 + 12, 0.7 + ink * 3, 2)) * 1.9;
  }, 1.3);
  // the waterline that leaves `cover` of the record under this ink
  const spots = Array.from({ length: 500 }, (_, i) => {
    const a = i * 2.39996, q = Math.sqrt(0.11 + 0.89 * (i + 0.5) / 500);
    return height(Math.cos(a) * q, Math.sin(a) * q);
  }).sort((a, b) => a - b);
  const level = spots[Math.floor(spots.length * cover)];
  return (x, y, cx, cy) => {
    const d = height(x, y);
    return [d - level, Math.max(-1, Math.min(1, (d - height(x - cx * 0.07, y - cy * 0.07)) / 0.07 * 0.8))];
  };
}

// One ink's own noise: the crease where it folded, what ran out along the
// rim, and where the base's colour tore back into it there.
function pourInk(n, n2, ink, S){
  return {
    strength: polar(S, 300, 8, (c, s) => ramp(-0.1, 0.1, fbm(n2, c * 5 + 70, s * 5 + 70, 0.3, 2) - 0.5)),
    ran: polar(S, 360, 12, (c, s, rad) => rad < 0.7 ? 0 : ramp(0.47, 0.6, fbm(n, c * 2.6 + 80 + ink * 9, s * 2.6 + 80, 0.9, 2))),
    torn: polar(S, 360, 12, (c, s) => ramp(0.5, 0.62, fbm(n2, c * 3 + 30 + ink * 7, s * 3 + 30, 0.5, 2))),
  };
}

const LUT_STEPS = 64;
// body to ink in OKLab, a little richer halfway, where two vinyls mix
const inkSteps = (base, ink) => Array.from({ length: LUT_STEPS + 1 }, (_, i) => {
  const t = i / LUT_STEPS;
  return parseColor(saturate(mix(base, ink, t), 1 + 0.28 * Math.sin(Math.PI * t)));
});

export function paintPour(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), n = makeNoise(seed), n2 = makeNoise(seed + 17);
  const layout = POUR_LAYOUTS[Math.floor(mulberry32(seed + 29)() * POUR_LAYOUTS.length)];
  const plan = pourPlan(layout, def.inks.length, mulberry32(seed));
  const base = parseColor(def.base);
  const inks = def.inks.map((ink, g) => ({ ...pourInk(n, n2, g, S), color: parseColor(ink), steps: inkSteps(def.base, ink),
    shore: plan.coast ? coastShore(n, g, S, plan.coast, plan.turn) : blobShore(plan.blobs[g], plan.join, S) }));
  const bendX = field(S, 1 / 48, (x, y) => fbm(n, x * 2.3 + 5, y * 2.3 + 5, 0.4, 3) - 0.5);
  const bendY = field(S, 1 / 48, (x, y) => fbm(n, x * 2.3 + 25, y * 2.3 + 25, 2.4, 3) - 0.5);
  const grain = field(S, 1 / 110, (x, y) => {
    const u = x * 0.8 + y * 0.6, v = y * 0.8 - x * 0.6;
    return fbm(n2, u * 7 + 40, v * 7 + 40, 1.2 + u * 1.7, 3) - 0.5;
  });
  const along = field(S, 1 / 72, (x, y) => fbm(n2, x * 5 + 11, y * 5 + 11, 3, 3) - 0.5);
  const streaks = polar(S, 640, 24, (c, s, rad) => fbm(n, c * 11 + 9, s * 11 + 9, rad * 1.7, 2) - 0.5);
  const hairs = polar(S, 1500, 24, (c, s, rad) => fbm(n2, c * 34 + 19, s * 34 + 19, rad * 1.9, 2) - 0.5);
  const fold = polar(S, 360, 12, (c, s, rad) => fbm(n2, c * 6 + 3, s * 6 + 3, rad * 0.9, 2) - 0.5);
  const lip = polar(S, 480, 4, (c, s) => 0.9 + 0.1 * (fbm(n, c * 9 + 90, s * 9 + 90, 0.1, 2) - 0.5));
  paintPixels(ctx, S, def.rim || def.colors[2], (x, y, rad, ang) => {
    const cx = x / (rad || 1), cy = y / (rad || 1), out = Math.max(0, (rad - 0.33) / 0.67);
    const fine = grain(x, y), run = along(x, y), edge = lip(ang, rad), streak = streaks(ang, rad);
    const wx = x + bendX(x, y) * 0.4 + fine * 0.03, wy = y + bendY(x, y) * 0.4 + fine * 0.03;
    let col = base, first = true;
    for(const ink of inks){
      const [shore, facing] = ink.shore(wx, wy, cx, cy);
      const d = shore + streak * 0.07 * out + hairs(ang, rad) * 0.02 * out + fine * 0.07;
      // squeezed toward the label it thins out softly; outward it ends in a torn edge
      const soft = 0.03 + 0.34 * plan.soft * ramp(0.35, -0.8, facing) + 0.05 * ink.strength(ang, rad);
      let t = ramp(0, 1, -d / soft);
      if(t > 0) t -= 0.15 * ramp(0.03, 0, Math.abs(fold(ang, rad))) * ramp(0.9, 0.2, t) * ramp(0.7, 0.35, rad);
      if(rad > 0.75){
        const from = edge - 0.01 + run * 0.16;
        t = Math.max(t, (0.62 + run * 0.7) * ink.ran(ang, rad) * ramp(from, from + 0.04, rad));
        const tear = 0.8 + fine * 0.35 + streak * 0.12;
        t *= 1 - 0.9 * ink.torn(ang, rad) * ramp(tear, tear + 0.06, rad);
      }
      t = clamp01(t);
      if(t === 0) continue;
      // over the base it mixes as vinyl does; over another ink it just covers
      col = first ? ink.steps[Math.round(t * LUT_STEPS)] : col.map((v, i) => v + (ink.color[i] - v) * t);
      first = false;
    }
    return col;
  });
}

/* ---- tie dyes ---- */

/* How each fold lays the cloth on the dyes. Each gives, for a spot on the
   opened cloth, [u, p, pale]: u says how far along the dyes it lay (the whole
   number picks the dye), p which pleat it was in, and pale how tightly a
   knot held it clear of the dye. `round` is how many pleats go once round
   the disc, where they do. */
const DYE_FOLDS = {
  spiral: (o, count) => {
    const round = o.pleats || 44;
    return { round, at: (x, y, rad, ang) => {
      const wound = ang + (o.twist || 5.2) * Math.pow(rad + 0.02, 0.62);
      return [wound / TAU * count * (o.arms || 1), wound / TAU * round + rad * 3, 0];
    } };
  },
  rings: o => {
    const round = o.pleats || 48;
    return { round, at: (x, y, rad, ang) => [rad * (o.rings || 5.2) + 0.4, ang / TAU * round, 0] };
  },
  rays: (o, count) => {
    const round = o.pleats || 60;
    return { round, at: (x, y, rad, ang) => [ang / TAU * (o.rays || count * 2) + rad * 0.25, ang / TAU * round, 0] };
  },
  star: o => {
    const wedge = TAU / (o.points || 6);
    return { round: 0, at: (x, y, rad, ang) => {
      const a = mod(ang, wedge), f = Math.min(a, wedge - a) / (wedge / 2);
      return [rad * (o.rings || 4) + (1 - f) * (o.petal || 1.5) * Math.sin(Math.PI * Math.min(1, rad * 1.05)) + 0.3, f * 8 + 40 + rad * 2, 0];
    } };
  },
  rows: (o, count, turn) => {
    const ca = Math.cos(turn), sa = Math.sin(turn);
    return { round: 0, at: (x, y) => [(x * ca + y * sa + 1) * (o.bands || 3.1), (y * ca - x * sa) * 21, 0] };
  },
  knots: (o, count, turn, r) => {
    const knots = Array.from({ length: o.knots || 7 }, (_, i) => {
      const a = turn + i * 2.39996 + (r() - 0.5) * 0.4, q = i === 0 ? 0.2 : 0.38 + 0.5 * ((i * 0.618) % 1);
      return [Math.cos(a) * q, Math.sin(a) * q, 0.24 + r() * 0.14];
    });
    return { round: 0, flat: true, at: (x, y) => {
      let near = 9, kx = 0, ky = 0;
      for(const [a, b, s] of knots){ const d = Math.hypot(x - a, y - b) / s; if(d < near){ near = d; kx = x - a; ky = y - b; } }
      const pale = ramp(0.2, 0.05, Math.abs(mod(near * 1.5, 1) - 0.5)) * 0.9 * ramp(2.4, 1, near);
      return [near * 1.5, Math.atan2(ky, kx) / TAU * 26, pale];
    } };
  },
  // scrunched up in the hand: no pleats, only creases running anywhere
  scrunch: (o, count, turn, r, n, n2, S) => {
    const u = field(S, 1 / 72, (x, y) => {
      const w1 = fbm(n, x * 1.5 + 40, y * 1.5 + 40, 2, 3) - 0.5, w2 = fbm(n, x * 1.5 + 60, y * 1.5 + 60, 3, 3) - 0.5;
      return fbm(n2, (x + w1 * 1.3) * 1.5 + 9, (y + w2 * 1.3) * 1.5 + 9, 0.6, 3) * count * 2.4;
    });
    return { round: 0, flat: true, at: (x, y) => [u(x, y), 0, 0] };
  },
};
export const DYE_FOLD_NAMES = Object.keys(DYE_FOLDS);

// The cloth's own unevenness, the same for every fold
function clothFields(n, n2, S){
  const slow = (fn) => field(S, 1 / 48, fn), quick = (fn) => field(S, 1 / 90, fn);
  return {
    bendX: slow((x, y) => fbm(n, x * 1.8 + 4, y * 1.8 + 4, 0.3, 3) - 0.5),
    bendY: slow((x, y) => fbm(n, x * 1.8 + 24, y * 1.8 + 24, 1.3, 3) - 0.5),
    slip: slow((x, y) => fbm(n2, x * 3.1 + 150, y * 3.1 + 150, 2.2, 2) - 0.5),
    soft: slow((x, y) => fbm(n, x * 4 + 90, y * 4 + 90, 0.5, 2) - 0.5),
    patch: slow((x, y) => fbm(n2, x * 2.2 + 130, y * 2.2 + 130, 1.7, 2)),
    worn: quick((x, y) => fbm(n2, x * 6 + 240, y * 6 + 240, 0.4, 2)),
    fine: quick((x, y) => fbm(n2, x * 11 + 70, y * 11 + 70, 0.8, 2) - 0.5),
  };
}
// a scrunched cloth's dye creeps anywhere, and its ridges lie between creases
function scrunchFields(n, n2, S){
  const one = field(S, 1 / 72, (x, y) => fbm(n, x * 2.6 + 200, y * 2.6 + 200, 0.9, 3) - 0.5);
  const two = field(S, 1 / 72, (x, y) => fbm(n2, x * 3.4 + 220, y * 3.4 + 220, 1.9, 3) - 0.5);
  return { creep: field(S, 1 / 110, (x, y) => fbm(n2, x * 7 + 170, y * 7 + 170, 1.4, 3)),
    ridge: (x, y) => 1 - Math.min(1, Math.min(Math.abs(one(x, y)), Math.abs(two(x, y)) * 1.2) / 0.075) };
}

const DYE_STEPS = 32;
export function paintDye(ctx, def, size, seed){
  const S = Math.max(1, Math.round(size)), r = mulberry32(seed), n = makeNoise(seed), n2 = makeNoise(seed + 5);
  const dyes = def.inks, count = dyes.length, white = def.white ?? 0.5, jag = def.jag ?? 0.55;
  const cloth = parseColor(def.cloth || '#F4EFE4'), deep = dyes.map(d => parseColor(mix(d, '#1B1020', 0.28)));
  const steps = dyes.map((d, i) => Array.from({ length: DYE_STEPS + 1 }, (_, k) => parseColor(mix(d, dyes[(i + 1) % count], k / DYE_STEPS))));
  const turn = r() * TAU, dir = r() < 0.5 ? -1 : 1, scrunch = def.fold === 'scrunch';
  // a spiral can be wound about a point off the middle
  const ox = def.off ? Math.cos(turn) * def.off : 0, oy = def.off ? Math.sin(turn) * def.off : 0;
  const fold = DYE_FOLDS[def.fold](def, count, turn, r, n, n2, S);
  const f = clothFields(n, n2, S), cr = scrunch ? scrunchFields(n, n2, S) : null;
  // how much dye each pleat took, the same number all along it
  const took = i => { const h = Math.sin((fold.round ? mod(i, fold.round) : i) * 127.1 + seed % 997) * 43758.5453; return h - Math.floor(h); };
  paintPixels(ctx, S, def.rim || def.colors[2], (x, y) => {
    const fine = f.fine(x, y), patch = f.patch(x, y), worn = f.worn(x, y), soft = f.soft(x, y), bend = f.bendX(x, y);
    // cloth never lies quite flat
    const fx = x + bend * 0.16 - ox, fy = y + f.bendY(x, y) * 0.16 - oy;
    const lay = fold.flat ? fold.at(x, y) : fold.at(fx, fy, Math.hypot(fx, fy), Math.atan2(fy, fx) * dir + turn);
    const p = lay[1] + bend * 5 + f.slip(x, y) * 1.6, pleat = Math.floor(p), across = p - pleat;
    const h1 = took(pleat), h2 = took(pleat + 1);
    // dye creeps along a pleat, never across it, so the line between two
    // dyes is as jagged as the pleats are many
    const creep = scrunch ? cr.creep(x, y) : h1 + (h2 - h1) * ramp(0.25, 0.75, across);
    const u = lay[0] + (creep - 0.5) * jag + soft * 0.5 + fine * 0.35;
    const i = mod(Math.floor(u), count), part = u - Math.floor(u);
    const dye = steps[i][Math.round(ramp(0.62, 1, part) * DYE_STEPS)];
    // more dye in the valley of a pleat, less on its ridge
    const ridge = scrunch ? cr.ridge(x, y) : Math.abs(across - 0.5) * 2;
    const sunk = 0.385 * ramp(0.75, 0, ridge) * ramp(0.35, 0.7, patch + fine * 0.4);
    // bare cloth where the fold held tight, where two dyes stopped short of
    // each other, and where it wore thin
    const hold = h1 + (h2 - h1) * ramp(0.4, 0.6, across);
    let bare = scrunch ? ramp(0.55, 1, ridge + fine * 0.6) * ramp(0.4, 0.6, worn + (patch - 0.5) * 0.5) * white * 1.5
      : ramp(0.9 - hold * 0.45, 1, ridge + fine * 0.2) * ramp(0.36, 0.62, 1 - patch + (worn - 0.5) * 0.9 + (hold - 0.5) * 0.5) * white * 1.5;
    bare = Math.max(bare, lay[2] * (0.6 + fine), ramp(0.16, 0.02, Math.abs(part - 0.98)) * ramp(0.5, 0.62, patch + soft * 0.5) * white * 0.9);
    bare += ramp(0.02, 0.42, (worn - 0.5) * 0.7 + fine * 0.5 + (0.5 - patch) * 0.6) * 0.5 * white;
    bare = Math.max(0, Math.min(0.94, bare));
    const c = [0, 0, 0, 1];
    for(let k = 0; k < 3; k++){ const v = dye[k] + (deep[i][k] - dye[k]) * sunk; c[k] = v + (cloth[k] - v) * bare; }
    return c;
  });
}
