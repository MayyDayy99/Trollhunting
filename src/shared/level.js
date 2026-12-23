// The map as plain numbers: where the paths run from the seven caves to the altar, where the stream flows and where the
// traps and runestones stand. The browser game paints and plays it (src/game/07-level-plan.js and what builds on it), the
// co-op server simulates the same places (mp-server/). Pure data and arithmetic: no imports, no state.
// Units are metres, the altar is (0, 0), -z is north. How the traps behave: TRAPS in config.js.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// cave -> altar, in the order of CAVE_ANGS (config.js); the points avoid everything solid
const lanes = [
  [[43.5, 23.8], [35, 20.6], [26.8, 17.8], [17.4, 16.2], [10.2, 12.8], [4.8, 6.2]],
  [[8.5, 48.5], [6.6, 39], [5.2, 30], [4.2, 20], [2.4, 11.5], [0.9, 7]],
  [[-33, 36.8], [-28.8, 29.4], [-26.8, 21.4], [-19.6, 14.6], [-10.4, 13.8], [-3.4, 11.6], [-0.4, 7.2]],
  [[-49.4, -2.9], [-40, -2], [-31, -1.6], [-21.5, -2.4], [-13, -1], [-6.6, 0.2]],
  [[-28.4, -40.4], [-22.8, -32.5], [-18.2, -25.5], [-12, -18], [-8.2, -11.5], [-4.2, -5.7]],
  [[14, -47.2], [11.6, -38], [7.2, -30], [0.6, -22.6], [-0.6, -15.2], [0.2, -7]],
  [[46, -18.4], [40.5, -13.8], [34.5, -11.7], [26.5, -9.8], [19.6, -7], [12.5, -4.6], [6.8, -2.6]],
];
// the stream from the eastern waterfall around the north to the western pond: [x, z, half width]
const river = [
  [53.6, 4.4, 1.5], [49.5, 3.6, 1.7], [43, 2.9, 1.7], [36.5, 2.2, 1.7], [30.5, 1, 1.8], [25.2, -2, 2], [20.4, -6, 2.3], [15.2, -10.2, 2], [9.2, -13.3, 2],
  [2.8, -15, 2.3], [-3.8, -15, 2.2], [-9.6, -13.2, 2.4], [-14.4, -9.8, 2.1], [-18.2, -6, 3.4], [-21.6, -2.6, 4.6], [-24.9, 0.8, 3.6], [-27.6, 3.6, 0.5],
];

// Catmull-Rom subdivision of a polyline, for every component of its points
function smooth(P, sub) {
  const out = [], n = P.length, g = (i, k) => P[clamp(i, 0, n - 1)][k];
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < sub; s++) {
    const t = s / sub, t2 = t * t, t3 = t2 * t, q = [];
    for (let k = 0; k < P[0].length; k++) {
      const a = g(i - 1, k), b = g(i, k), c = g(i + 1, k), d = g(i + 2, k);
      q.push(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3));
    }
    out.push(q);
  }
  out.push(P[n - 1].slice());
  return out;
}

// a point beside a path: seg = section, t = 0..1 along it, off = metres to the side (+: left, seen from the cave)
function beside(li, seg, t, off) {
  const a = lanes[li][seg], b = lanes[li][seg + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  return { x: a[0] + dx * t + dz / l * off, z: a[1] + dz * t - dx / l * off, ux: dx / l, uz: dz / l };
}

const lanePts = lanes.map(l => smooth(l, 4));
const riverPts = smooth(river, 5);
for (const p of riverPts) p[2] = Math.max(0.35, p[2]);

export const MAP = {
  lanes, lanePts, river, riverPts, smooth, beside,
  pods: [beside(0, 1, 0.42, 2.7), beside(1, 0, 0.92, 2.7), beside(1, 2, 0.8, 2.8), beside(2, 2, 0.4, 2.7), beside(3, 1, 0.4, 2.7), beside(4, 2, 0.5, -2.8), beside(5, 1, 0.9, -2.8), beside(6, 3, 0.55, 2.7)],
  tars: [{ x: 28.2, z: 18.3, r: 3.2 }, { x: -27.6, z: 25, r: 3.2 }],
  logs: [beside(1, 2, 0.03, 0), beside(4, 1, 0.5, 0), beside(6, 2, 0.5, 0)],   // ux,uz: along the path, towards the altar
  shrines: [{ x: -4, z: -31.6, y: 0.6, k: 'n' }, { x: 37.6, z: 11.2, y: 0, k: 'e' }, { x: -3.4, z: 37.4, y: 0, k: 's' }, { x: -38.4, z: 8.8, y: 0, k: 'w' }],
};

// How far (x,z) is from the edge of the water: negative in the stream, Infinity far away.
// The ground map of the game shows the same border (tests/level.test.cjs compares the two).
const SHORE = 0.13, NEAR = 8;
export function shoreDist(x, z) {
  let best = Infinity;
  for (let i = 0; i < riverPts.length - 1; i++) {
    const a = riverPts[i], b = riverPts[i + 1];
    if (x < Math.min(a[0], b[0]) - NEAR || x > Math.max(a[0], b[0]) + NEAR || z < Math.min(a[1], b[1]) - NEAR || z > Math.max(a[1], b[1]) + NEAR) continue;
    const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1);
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) - (a[2] + (b[2] - a[2]) * t) - SHORE);
  }
  return best;
}
export const inWater = (x, z) => shoreDist(x, z) < 0;

/** The middle of the stream nearest to (x,z), or null if none is within R metres. */
export function nearestWater(x, z, R) {
  let best = null, bd = R;
  for (const p of riverPts) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; best = p; } }
  return best && { x: best[0], z: best[1], d: bd };
}

/** Which caves wave n comes from: 2-5 of them, the first one is the main direction (never the same twice in a row). */
export function planWave(n, lastMain, rnd = Math.random) {
  const K = n <= 2 ? 2 : (n <= 5 ? 3 : (n <= 9 ? 4 : 5)), L = lanes.map((_, i) => i);
  for (let i = L.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0, q = L[i]; L[i] = L[j]; L[j] = q; }
  if (L[0] === lastMain) L.push(L.shift());
  return { n, main: L[0], lanes: L.slice(0, K) };
}
export const pickLane = (plan, rnd = Math.random) => rnd() < 0.45 ? plan.main : plan.lanes[(rnd() * plan.lanes.length) | 0];

/** A troll leaves its cave: `lane` is the path it follows, `wp` the next point of it (-1: walks freely), `lo` its place across the path. */
export function enterLane(m, lane, type, rnd = Math.random) {
  m.lane = lane;
  m.wp = (type === 'scout' || type === 'wisp') && rnd() < 0.25 ? -1 : 1;   // a quarter of the quick ones come off the path
  m.lo = (rnd() - 0.5) * 2.2;
}
const _wp = { x: 0, z: 0 };
/**
 * The next point of its path for a troll at (x,z) that is `d` metres from its target (tx,tz); null once it has left the path:
 * at the end of it, or when the path no longer brings it closer.
 */
export function laneStep(m, x, z, d, tx, tz) {
  if (!(m.wp > 0) || m.lane == null || m.lane < 0) return null;
  const L = lanePts[m.lane];
  if (!L) { m.wp = -1; return null; }
  while (m.wp < L.length && Math.hypot(L[m.wp][0] - x, L[m.wp][1] - z) < 2.4) m.wp++;
  if (m.wp >= L.length - 1) { m.wp = -1; return null; }
  const q = L[m.wp], b = L[m.wp + 1], dx = b[0] - q[0], dz = b[1] - q[1], l = Math.hypot(dx, dz) || 1;
  if (Math.hypot(tx - q[0], tz - q[1]) > d + 2.5) { m.wp = -1; return null; }
  _wp.x = q[0] - dz / l * m.lo; _wp.z = q[1] + dx / l * m.lo;
  return _wp;
}
