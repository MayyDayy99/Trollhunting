// Where trolls and wolves meet walls: pushes a round body out of solid shapes. Used by the game and by the co-op server.
// Shapes: cylinder { x, z, r } and box { minX, maxX, minZ, maxZ }.
// Pushing out of one shape after the other never ends in a gap that is too narrow for the body: the second wall pushes it
// back into the first, and it hangs there half inside, or it is handed on and comes out metres away. In both cases the
// nearest place is looked for instead where it only touches the walls.

const LEAN = 0.04;            // a body may press this far into a wall (nobody sees it; `blocked` in the steering allows the same)
const FAR = 0.3;              // a walking body is never this deep in one wall
const NEAR = [], SPOTS = [];

/** How far a circle of radius r at (x, z) reaches into the shape; 0 or less: not at all. */
export function reach(s, x, z, r) {
  return s.r ? s.r + r - Math.hypot(x - s.x, z - s.z)
    : Math.min(x - s.minX + r, s.maxX + r - x, z - s.minZ + r, s.maxZ + r - z);
}

/** Moves p = { x, z } out of every shape of the list; true if it had to move. */
export function pushOut(list, p, r) {
  const x0 = p.x, z0 = p.z;
  let hit = true;
  for (let pass = 0; hit && pass < 3; pass++) {
    hit = false;
    for (const s of list) {
      if (s.r) {
        const dx = p.x - s.x, dz = p.z - s.z, R = s.r + r, q = dx * dx + dz * dz;
        if (q >= R * R) continue;
        const d = Math.sqrt(q);
        if (d < 1e-4) p.x = s.x + R; else { p.x = s.x + dx * R / d; p.z = s.z + dz * R / d; }
      } else {
        const l = p.x - s.minX + r, h = s.maxX + r - p.x, b = p.z - s.minZ + r, f = s.maxZ + r - p.z, m = Math.min(l, h, b, f);
        if (m <= 0) continue;
        if (m === l) p.x -= l; else if (m === h) p.x += h; else if (m === b) p.z -= b; else p.z += f;
      }
      hit = true;
    }
    if (!hit && !pass) return false;
  }
  const d = hit && list.some(s => reach(s, p.x, p.z, r) > LEAN + 0.005) ? Infinity : Math.hypot(p.x - x0, p.z - z0);
  if (d > FAR && !corner(list, p, x0, z0, r - LEAN, d - 0.1, 1)) corner(list, p, x0, z0, r - LEAN, d - 0.1, 3.2);
  return true;
}

// Puts p on the nearest free place to (x0, z0), if there is one closer than `best`: on the edge of one shape, or where the edges
// of two of them cross. Only the shapes within `near` metres are considered; false if that was not enough.
function corner(list, p, x0, z0, r, best, near) {
  NEAR.length = SPOTS.length = 0;
  for (const s of list) if (reach(s, x0, z0, r) > -near) NEAR.push(s);
  for (let i = 0; i < NEAR.length; i++) {
    const s = NEAR[i];
    if (s.r) { const d = Math.hypot(x0 - s.x, z0 - s.z) || 1, k = (s.r + r) / d; SPOTS.push(s.x + (x0 - s.x) * k, s.z + (z0 - s.z) * k); }
    else SPOTS.push(s.minX - r, z0, s.maxX + r, z0, x0, s.minZ - r, x0, s.maxZ + r);
    for (let j = 0; j < i; j++) cross(s, NEAR[j], r);
  }
  let x1 = 0, z1 = 0, ok = false;
  for (let i = 0; i < SPOTS.length; i += 2) {
    const x = SPOTS[i], z = SPOTS[i + 1], d = Math.hypot(x - x0, z - z0);
    if (d >= best || NEAR.some(s => reach(s, x, z, r) > 1e-3)) continue;
    best = d; x1 = x; z1 = z; ok = true;
  }
  if (!ok) return best < Infinity;                      // nothing nearer than where the pushing ended
  if (best > near) return false;
  p.x = x1; p.z = z1;
  return true;
}

function cross(a, b, r) {
  if (a.r && b.r) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), A = a.r + r, B = b.r + r;
    if (d < 1e-6 || d >= A + B || d <= Math.abs(A - B)) return;
    const k = (A * A - B * B + d * d) / (2 * d), h = Math.sqrt(Math.max(0, A * A - k * k)), x = a.x + dx * k / d, z = a.z + dz * k / d;
    SPOTS.push(x - dz * h / d, z + dx * h / d, x + dz * h / d, z - dx * h / d);
  } else if (a.r || b.r) {
    const c = a.r ? a : b, q = a.r ? b : a, R = c.r + r;
    for (const x of [q.minX - r, q.maxX + r]) { const h = R * R - (x - c.x) ** 2; if (h > 0) SPOTS.push(x, c.z - Math.sqrt(h), x, c.z + Math.sqrt(h)); }
    for (const z of [q.minZ - r, q.maxZ + r]) { const h = R * R - (z - c.z) ** 2; if (h > 0) SPOTS.push(c.x - Math.sqrt(h), z, c.x + Math.sqrt(h), z); }
  } else {
    for (const x of [a.minX - r, a.maxX + r]) for (const z of [b.minZ - r, b.maxZ + r]) SPOTS.push(x, z);
    for (const x of [b.minX - r, b.maxX + r]) for (const z of [a.minZ - r, a.maxZ + r]) SPOTS.push(x, z);
  }
}
