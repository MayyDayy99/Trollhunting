// How the server-side trolls of a co-op room get around the map.
//
// The map is built by the game client, and every client of a room builds the same one (worldSeed in
// src/game/00-core.js). Whoever presses START sends the shapes that are solid for trolls (coopMap in
// src/game/29-coop.js). Without them (an older client) `map` is null and the trolls walk in a straight
// line, as they always did. The steering mirrors the single-player one in src/game/26-troll-ai.js
// (detour, unstick) and src/game/12-camera-collision.js (pushMob).
// No I/O and no shared state in here: tests/coop-nav.test.mjs drives the functions directly.

const MAX_SHAPES = 800;
const EDGE       = 55;                               // no troll backs out of the arena further than this
const LOOK_EVERY = 0.2;                              // seconds between two looks / heading decisions
const REACH      = 8;                                // obstacles within this distance are considered until the next decision
const DODGE      = [0.45, 0.8, 1.15, 1.5, 1.9, 2.4]; // detour angles in radians, smallest first
const SPAN       = { lo: 0, hi: 1 };                 // result of crosses(): where the segment enters and leaves

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const bodyR = m => 0.55 * (m.scale || 1);

/**
 * [x, z, r, top] = cylinder and [minX, maxX, minZ, maxZ, top] = box: both stand on the ground.
 * [minX, maxX, minZ, maxZ, top, bottom] = a deck or bridge overhead: trolls walk under it, but cannot see through it.
 * Anything else is dropped; null if no wall is left.
 */
export function readMap(list) {
  if (!Array.isArray(list)) return null;
  const walls = [], decks = [];
  for (const q of list.slice(0, MAX_SHAPES)) {
    if (!Array.isArray(q) || !q.every(v => Number.isFinite(v) && Math.abs(v) < 200)) continue;
    if (q.length === 4 && q[2] > 0) walls.push({ x: q[0], z: q[1], r: Math.min(q[2], 12), top: q[3], bot: 0 });
    else if ((q.length === 5 || q.length === 6) && q[0] < q[1] && q[2] < q[3]) (q.length === 5 ? walls : decks).push({ minX: q[0], maxX: q[1], minZ: q[2], maxZ: q[3], top: q[4], bot: q[5] || 0 });
  }
  return walls.length ? { walls, decks } : null;
}

// Does the segment (x,z) + t*(dx,dz), t in 0..1, cross a solid grown by `pad`? The part inside goes to SPAN.
function crosses(s, x, z, dx, dz, pad) {
  let lo = 0, hi = 1;
  if (s.r) {
    const R = s.r + pad, ox = x - s.x, oz = z - s.z, a = dx * dx + dz * dz, c = ox * ox + oz * oz - R * R;
    if (R <= 0) return false;
    if (a > 1e-9) {
      const b = ox * dx + oz * dz, D = b * b - a * c;
      if (D <= 0) return false;
      lo = Math.max(0, (-b - Math.sqrt(D)) / a); hi = Math.min(1, (-b + Math.sqrt(D)) / a);
    } else if (c >= 0) return false;
  } else {
    for (let k = 0; k < 2; k++) {
      const p = k ? z : x, d = k ? dz : dx, min = (k ? s.minZ : s.minX) - pad, max = (k ? s.maxZ : s.maxX) + pad;
      if (Math.abs(d) < 1e-9) { if (p <= min || p >= max) return false; continue; }
      lo = Math.max(lo, Math.min((min - p) / d, (max - p) / d)); hi = Math.min(hi, Math.max((min - p) / d, (max - p) / d));
    }
  }
  SPAN.lo = lo; SPAN.hi = hi;
  return hi > lo;
}

// Can a body of radius r walk L metres towards (ux,uz)? Only what lies ahead counts, so touching a wall is not "blocked".
function blocked(near, x, z, ux, uz, L, r) {
  for (const s of near) {
    if (s.r) {
      const ahead = (s.x - x) * ux + (s.z - z) * uz;
      if (ahead <= 0) continue;
      const u = Math.min(ahead, L);
      if (Math.hypot(s.x - x - ux * u, s.z - z - uz * u) < s.r + r - 0.04) return true;
    } else if (crosses(s, x, z, ux * L, uz * L, r - 0.04) && SPAN.hi > 0.02) return true;
  }
  return false;
}

function pushOut(near, p, r) {
  let moved = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const s of near) {
      if (s.r) {
        const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), R = s.r + r;
        if (d >= R) continue;
        if (d < 1e-4) p.x = s.x + R; else { p.x = s.x + dx * R / d; p.z = s.z + dz * R / d; }
      } else {
        const l = p.x - (s.minX - r), h = s.maxX + r - p.x, b = p.z - (s.minZ - r), f = s.maxZ + r - p.z, min = Math.min(l, h, b, f);
        if (min <= 0) continue;
        if (min === l) p.x -= l; else if (min === h) p.x += h; else if (min === b) p.z -= b; else p.z += f;
      }
      moved = true;
    }
  }
  return moved;
}

const near = (map, p) => map.walls.filter(s => s.r ? Math.hypot(s.x - p.x, s.z - p.z) < s.r + REACH
  : Math.hypot(clamp(p.x, s.minX, s.maxX) - p.x, clamp(p.z, s.minZ, s.maxZ) - p.z) < REACH);

const nav = m => m.nav || (m.nav = { near: [], turn: 0, ux: 0, uz: 0, x: 0, z: 0, dodge: 0, side: Math.random() < 0.5 ? -1 : 1,
  look: 0, sees: true, x0: m.pos.x, z0: m.pos.z, t: 0, want: 0, stuck: 0, xl: m.pos.x, zl: m.pos.z, path: 0, pass: 0, ext: 0 });

// The smallest detour that is free. The chosen side is kept until the straight way opens up (a long wall is followed to
// its end instead of dithering); if that side is a dead end, the other one is tried. n.dodge: 0 = straight on.
function head(n, p, ux, uz, dist, r) {
  const L = clamp(dist - 0.9, 0.9, 3.4);
  if (!blocked(n.near, p.x, p.z, ux, uz, n.dodge ? clamp(dist - 0.9, 0.9, 6) : L, r)) { n.dodge = 0; return; }
  const free = (side, a) => {
    const c = Math.cos(a * side), s = Math.sin(a * side), x = ux * c - uz * s, z = ux * s + uz * c;
    if (blocked(n.near, p.x, p.z, x, z, Math.min(L, 2.2), r)) return false;
    n.x = x; n.z = z; n.dodge = side;
    return true;
  };
  if (n.dodge) { for (const side of [n.dodge, -n.dodge]) for (const a of DODGE) if (free(side, a)) return; }
  else for (const a of DODGE) if (free(n.side, a) || free(-n.side, a)) return;
  n.dodge = 0;
}

// Wedged between two obstacles: first the other side is tried, then the troll pushes straight through for a moment (a troll
// that never arrives would keep the wave from ending). The same for one that only paces up and down in a pocket too narrow
// for it, such as the ring of columns. True while it is pushing through.
function unstick(n, p, step, dt, r) {
  if (n.pass > 0) {
    n.pass -= dt;
    if (n.pass > 0) return true;
    if (n.ext++ < 40 && pushOut(n.near, { x: p.x, z: p.z }, r)) { n.pass = 0.1; return true; }   // still inside: go on until it is out
    n.ext = n.t = n.want = n.stuck = n.path = 0; n.x0 = n.xl = p.x; n.z0 = n.zl = p.z;
    return false;
  }
  n.path += step;
  if (n.path > 6) {
    if (Math.hypot(p.x - n.xl, p.z - n.zl) < 1.6) n.pass = 1.1;
    n.path = 0; n.xl = p.x; n.zl = p.z;
  }
  n.t += dt; n.want += step;
  if (n.t < 1.5) return false;
  if (Math.hypot(p.x - n.x0, p.z - n.z0) >= Math.min(0.5, n.want * 0.25)) n.stuck = 0;
  else if (++n.stuck >= 2) n.pass = 1.1;
  else { n.side = -n.side; n.dodge = 0; }
  n.t = n.want = 0; n.x0 = p.x; n.z0 = p.z;
  return false;
}

/** One step of troll `m` in the unit direction (ux,uz); `dist` is how far it wants to get that way. */
export function walk(map, m, ux, uz, step, dist, dt) {
  const p = m.pos;
  if (!map) { p.x += ux * step; p.z += uz * step; return; }
  const n = nav(m), r = bodyR(m);
  if ((n.turn -= dt) <= 0 || ux * n.ux + uz * n.uz < 0) {
    n.turn = LOOK_EVERY; n.ux = ux; n.uz = uz;
    n.near = near(map, p);
    head(n, p, ux, uz, dist, r);
  }
  if (n.pass > 0) n.dodge = 0;
  if (dist < 2.5) n.path = 0;                        // taking its place beside the player is not pacing up and down in a pocket
  p.x += (n.dodge ? n.x : ux) * step; p.z += (n.dodge ? n.z : uz) * step;
  if (!unstick(n, p, step, dt, r)) pushOut(n.near, p, r);
  const R = Math.hypot(p.x, p.z);
  if (R > EDGE) { p.x *= EDGE / R; p.z *= EDGE / R; }
}

/** Thrown or jumping: `m` ends up at (x, z), or beside the wall that stands there. */
export function shift(map, m, x, z) {
  const p = m.pos, n = nav(m); p.x = x; p.z = z;
  if (map) { n.near = near(map, p); n.turn = 0; n.pass = 0; pushOut(n.near, p, bodyR(m)); n.x0 = n.xl = p.x; n.z0 = n.zl = p.z; n.t = n.want = n.path = 0; }
  const R = Math.hypot(p.x, p.z); if (R > EDGE) { p.x *= EDGE / R; p.z *= EDGE / R; }
}

/** Is there room for a body of radius r at (x, z)? */
export function free(map, x, z, r) {
  if (x * x + z * z > 49 * 49) return false;
  if (!map) return true;
  const p = { x, z }; pushOut(map.walls, p, r * 0.85);
  return Math.hypot(p.x - x, p.z - z) < 0.06;
}

/** After the trolls pushed each other apart: nobody ends up inside a wall. */
export function settle(map, m) {
  if (map && m.nav && !(m.nav.pass > 0)) pushOut(m.nav.near, m.pos, bodyR(m));
}

/** Is there a clear line from the troll's head to the player's chest (`eye` = the player's eye position)? Low crates do not count as cover. */
export function sees(map, m, eye, dt) {
  if (!map) return true;
  const n = nav(m), p = m.pos, dx = eye.x - p.x, dz = eye.z - p.z, feet = eye.y - 1.7;
  if ((n.look -= dt) > 0) return n.sees;
  n.look = LOOK_EVERY;
  const y0 = 1.6 * Math.max(0.7, m.scale || 1), dy = eye.y - 0.3 - y0;
  const hides = s => crosses(s, p.x, p.z, dx, dz, -0.1) && s.top > y0 + Math.min(dy * SPAN.lo, dy * SPAN.hi) && s.bot < y0 + Math.max(dy * SPAN.lo, dy * SPAN.hi);
  const under = s => s.top < feet + 0.3 && crosses(s, eye.x, eye.z, 0.01, 0, 0.4);   // the rock or crate the player stands on hides nobody
  return n.sees = !map.walls.some(s => hides(s) && !under(s)) && !map.decks.some(hides);
}
