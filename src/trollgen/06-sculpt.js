/* ============================================================================
   3/B) SZOBRÁSZ-MOTOR — egybefüggő, simán ívelt felületek
   A test nem egymásba tolt gömbökből áll: lágyan összeolvasztott térfogatok
   (ellipszoid, kúpos kapszula) mezőjéből húzunk EGY hálót (surface nets), a
   normál és a kontakt-árnyék magából a mezőből jön. A hálót ízületenként
   szeleteljük; a szeletek határán a csúcsok két csonthoz kötődnek, így hajlításnál
   sem nyílik rés (a játék batchTrollMeshes-e olvassa: geometry.userData.sk).
   Színek: a palettát sRGB-ben adjuk meg, a csúcs-szín lineáris. Az 1 fölötti
   csúcs-szín IZZIK (a troll-shader az 1 fölötti részt emissive-ként kezeli).
   ========================================================================== */
/* KIAD: LIN, mix3, mul3, glow3, ss, n3, vE, vC, vSub, sculpt, sculptGeo, rawGeo, skinSlices, curve, Kit
   ÍRHATÓ: SCULPT_CELL */
const _L1 = (v) => Math.pow(v / 255, 2.2);
const LIN = (hex) => [_L1(hex >> 16 & 255), _L1(hex >> 8 & 255), _L1(hex & 255)];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const glow3 = (hex, k) => { const c = LIN(hex); return [1 + c[0] * k, 1 + c[1] * k, 1 + c[2] * k]; };
const ss = smoothstep;

function _h3(x, y, z) { let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
function n3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(_h3(xi, yi, zi), _h3(xi + 1, yi, zi), u), l(_h3(xi, yi + 1, zi), _h3(xi + 1, yi + 1, zi), u), v),
    l(l(_h3(xi, yi, zi + 1), _h3(xi + 1, yi, zi + 1), u), l(_h3(xi, yi + 1, zi + 1), _h3(xi + 1, yi + 1, zi + 1), u), v), w);
}

/* --- térfogatok: E = ellipszoid, C = két végén eltérő sugarú kapszula --- */
const vE = (x, y, z, rx, ry, rz, k, b, rot) => { const p = { t: 0, x, y, z, rx, ry, rz, k: k || .08, b: b || 0 };
  if (rot) { const e = new T3.Matrix4().makeRotationFromEuler(new T3.Euler(rot[0] || 0, rot[1] || 0, rot[2] || 0)).elements; p.m = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]; } return p; };
const vC = (a, b, ra, rb, k, bone) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; return { t: 1, x: a[0], y: a[1], z: a[2], dx, dy, dz, il: 1 / (dx * dx + dy * dy + dz * dz || 1), ra, rb, k: k || .08, b: bone || 0 }; };
const vSub = (p) => { p.sub = true; return p; };

function _dist(p, x, y, z) {
  x -= p.x; y -= p.y; z -= p.z;
  if (p.t === 0) {
    if (p.m) { const m = p.m, a = m[0] * x + m[1] * y + m[2] * z, b = m[3] * x + m[4] * y + m[5] * z; z = m[6] * x + m[7] * y + m[8] * z; x = a; y = b; }
    const qx = x / p.rx, qy = y / p.ry, qz = z / p.rz, k0 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    if (k0 < 1e-5) return -Math.min(p.rx, p.ry, p.rz);
    const wx = qx / p.rx, wy = qy / p.ry, wz = qz / p.rz; return k0 * (k0 - 1) / Math.sqrt(wx * wx + wy * wy + wz * wz);
  }
  let t = (x * p.dx + y * p.dy + z * p.dz) * p.il; t = t < 0 ? 0 : t > 1 ? 1 : t;
  x -= p.dx * t; y -= p.dy * t; z -= p.dz * t; return Math.sqrt(x * x + y * y + z * z) - (p.ra + (p.rb - p.ra) * t);
}
function _bb(p) {
  if (p.t === 0) { let a = p.rx, b = p.ry, c = p.rz; if (p.m) { const m = p.m; a = Math.hypot(m[0] * p.rx, m[3] * p.ry, m[6] * p.rz); b = Math.hypot(m[1] * p.rx, m[4] * p.ry, m[7] * p.rz); c = Math.hypot(m[2] * p.rx, m[5] * p.ry, m[8] * p.rz); } return [p.x - a, p.y - b, p.z - c, p.x + a, p.y + b, p.z + c]; }
  const r = Math.max(p.ra, p.rb), X = p.x + p.dx, Y = p.y + p.dy, Z = p.z + p.dz;
  return [Math.min(p.x, X) - r, Math.min(p.y, Y) - r, Math.min(p.z, Z) - r, Math.max(p.x, X) + r, Math.max(p.y, Y) + r, Math.max(p.z, Z) + r];
}

const _scF = [], _scV = [];   // újrahasznált munkatömbök (nincs szemét trollonként)
let SCULPT_CELL = 1;   // háló-finomság: gyenge gépen a játék nagyobbra (durvábbra) állítja (TrollGen.setDetail)
function sculpt(prims, cell, slot) {
  cell *= SCULPT_CELL;
  slot = slot || 0;
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (const p of prims) { p.bb = _bb(p); if (p.sub) continue; const b = p.bb; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); z0 = Math.min(z0, b[2]); x1 = Math.max(x1, b[3]); y1 = Math.max(y1, b[4]); z1 = Math.max(z1, b[5]); }
  const pad = cell * 2.2 + .03; x0 -= pad; y0 -= pad; z0 -= pad;
  const nx = Math.ceil((x1 + pad - x0) / cell) + 1, ny = Math.ceil((y1 + pad - y0) / cell) + 1, nz = Math.ceil((z1 + pad - z0) / cell) + 1, nxy = nx * ny, nn = nxy * nz;
  let F = _scF[slot]; if (!F || F.length < nn) F = _scF[slot] = new Float32Array(Math.ceil(nn * 1.3)); F.fill(9, 0, nn);
  let vid = _scV[slot]; if (!vid || vid.length < nn) vid = _scV[slot] = new Int32Array(F.length);
  for (const p of prims) {
    const m = Math.max(p.k, cell * 2.7), b = p.bb, k = p.k, ik = .25 / k, sub = p.sub;
    const i0 = Math.max(0, Math.floor((b[0] - m - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((b[3] + m - x0) / cell));
    const j0 = Math.max(0, Math.floor((b[1] - m - y0) / cell)), j1 = Math.min(ny - 1, Math.ceil((b[4] + m - y0) / cell));
    const k0 = Math.max(0, Math.floor((b[2] - m - z0) / cell)), k1 = Math.min(nz - 1, Math.ceil((b[5] + m - z0) / cell));
    for (let c = k0; c <= k1; c++) for (let j = j0; j <= j1; j++) { let o = c * nxy + j * nx + i0; const Y = y0 + j * cell, Z = z0 + c * cell;
      for (let i = i0; i <= i1; i++, o++) { const d = _dist(p, x0 + i * cell, Y, Z), a = F[o];
        if (sub) { const e = -a, h = k - Math.abs(e - d); F[o] = -((e < d ? e : d) - (h > 0 ? h * h * ik : 0)); }
        else { const h = k - Math.abs(a - d); F[o] = (a < d ? a : d) - (h > 0 ? h * h * ik : 0); } } }
  }
  const smp = (x, y, z) => { let u = (x - x0) / cell, v = (y - y0) / cell, w = (z - z0) / cell;
    u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u; v = v < 0 ? 0 : v > ny - 1.001 ? ny - 1.001 : v; w = w < 0 ? 0 : w > nz - 1.001 ? nz - 1.001 : w;
    const i = u | 0, j = v | 0, c = w | 0; u -= i; v -= j; w -= c; const o = c * nxy + j * nx + i, q = o + nxy;
    const a = F[o] + (F[o + 1] - F[o]) * u, b = F[o + nx] + (F[o + nx + 1] - F[o + nx]) * u, d = F[q] + (F[q + 1] - F[q]) * u, e = F[q + nx] + (F[q + nx + 1] - F[q + nx]) * u;
    const s = a + (b - a) * v; return s + (d + (e - d) * v - s) * w; };
  const P = [], I = [], f = [0, 0, 0, 0, 0, 0, 0, 0], off = [0, 1, nx, nx + 1, nxy, nxy + 1, nxy + nx, nxy + nx + 1], far = cell * 3;
  let n = 0;
  for (let c = 0; c < nz - 1; c++) for (let j = 0; j < ny - 1; j++) { let o = c * nxy + j * nx;
    for (let i = 0; i < nx - 1; i++, o++) {
      const g0 = F[o]; if (g0 > far || g0 < -far) continue;
      let mask = 0; for (let q = 0; q < 8; q++) { const v = f[q] = F[o + off[q]]; if (v < 0) mask |= 1 << q; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, cn = 0;
      for (let a = 0; a < 8; a++) for (let ax = 1; ax < 8; ax <<= 1) { if (a & ax) continue; const b = a | ax, fa = f[a], fb = f[b]; if ((fa < 0) === (fb < 0)) continue; const t = fa / (fa - fb);
        sx += (a & 1) + (ax === 1 ? t : 0); sy += (a >> 1 & 1) + (ax === 2 ? t : 0); sz += (a >> 2 & 1) + (ax === 4 ? t : 0); cn++; }
      P.push(x0 + (i + sx / cn) * cell, y0 + (j + sy / cn) * cell, z0 + (c + sz / cn) * cell); vid[o] = n++;
      const in0 = g0 < 0, quad = (d, sb, sc) => { if ((F[o + d] < 0) === in0) return; const A = vid[o], B = vid[o - sb], C = vid[o - sb - sc], D = vid[o - sc]; if (in0) I.push(A, B, C, A, C, D); else I.push(A, C, B, A, D, C); };
      if (j > 0 && c > 0) quad(1, nx, nxy); if (c > 0 && i > 0) quad(nx, nxy, 1); if (i > 0 && j > 0) quad(nxy, 1, nx);
    } }
  const N = new Float32Array(n * 3), h = cell * .9;
  for (let q = 0; q < n; q++) { const d = q * 3; let x = P[d], y = P[d + 1], z = P[d + 2];
    for (let it = 0; it < 2; it++) {
      const gx = smp(x + h, y, z) - smp(x - h, y, z), gy = smp(x, y + h, z) - smp(x, y - h, z), gz = smp(x, y, z + h) - smp(x, y, z - h), l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      if (it === 0) { let s = smp(x, y, z) * 2 * h / l; s = s > h * .5 ? h * .5 : s < -h * .5 ? -h * .5 : s; x -= gx / l * s; y -= gy / l * s; z -= gz / l * s; P[d] = x; P[d + 1] = y; P[d + 2] = z; }
      N[d] = gx / l; N[d + 1] = gy / l; N[d + 2] = gz / l; } }
  /* kontakt-árnyék: mennyire szűk a tér a felület előtt */
  const ao = (q, r) => { const d = q * 3, x = P[d], y = P[d + 1], z = P[d + 2], a = N[d], b = N[d + 1], c = N[d + 2]; const s1 = smp(x + a * r, y + b * r, z + c * r) / r, s2 = smp(x + a * r * 2.2, y + b * r * 2.2, z + c * r * 2.2) / (r * 2.2); const v = .5 * Math.min(1, Math.max(0, s1)) + .5 * Math.min(1, Math.max(0, s2)); return v; };
  return { n, P, N, I, smp, ao, cell };
}
/* bázis-geometria egy szoborból; col(q, x,y,z, nx,ny,nz) -> [r,g,b] */
function sculptGeo(S, col) {
  const C = new Float32Array(S.n * 3); for (let q = 0; q < S.n; q++) { const d = q * 3, c = col(q, S.P[d], S.P[d + 1], S.P[d + 2], S.N[d], S.N[d + 1], S.N[d + 2]); C[d] = c[0]; C[d + 1] = c[1]; C[d + 2] = c[2]; }
  return rawGeo(S.P, S.N, C, S.I);
}
function rawGeo(P, N, C, I) {
  const g = new T3.BufferGeometry(), F = (a) => a instanceof Float32Array ? a : new Float32Array(a);
  g.setAttribute('position', new T3.BufferAttribute(F(P), 3)); g.setAttribute('normal', new T3.BufferAttribute(F(N), 3)); g.setAttribute('color', new T3.BufferAttribute(F(C), 3));
  g.setIndex(new T3.BufferAttribute(P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); g.userData._tsm = 1; return g;   // _tsm: kész, sima normál
}
/* ízületenkénti szeletek. joints[b] = {o:Group, x,y,z (kötési hely), rz (kötési dőlés), adj:[szomszédok]} */
function skinSlices(S, prims, joints, C, mat, blend) {
  const nb = joints.length, D = new Float32Array(nb), own = new Uint8Array(S.n), sec = new Uint8Array(S.n), wt = new Float32Array(S.n), pr = prims.filter(p => !p.sub);
  for (let q = 0; q < S.n; q++) {
    const x = S.P[q * 3], y = S.P[q * 3 + 1], z = S.P[q * 3 + 2]; D.fill(9);
    for (const p of pr) { const b = p.bb; if (x < b[0] - .3 || x > b[3] + .3 || y < b[1] - .3 || y > b[4] + .3 || z < b[2] - .3 || z > b[5] + .3) continue; const d = _dist(p, x, y, z); if (d < D[p.b]) D[p.b] = d; }
    let a = 0; for (let b = 1; b < nb; b++) if (D[b] < D[a]) a = b;
    let s = a, sd = 9; for (const b of joints[a].adj) if (D[b] < sd) { sd = D[b]; s = b; }
    own[q] = a; sec[q] = s; wt[q] = s === a ? 1 : .5 + .5 * ss(0, blend, sd - D[a]);
  }
  const out = joints.map(() => ({ P: [], N: [], C: [], I: [], B: [], W: [], map: new Map() })), meshes = joints.map(() => null);
  for (let t = 0; t < S.I.length; t += 3) { const a = own[S.I[t]], b = own[S.I[t + 1]], c = own[S.I[t + 2]], o = b === c ? b : a, G = out[o];
    for (let k = 0; k < 3; k++) { const q = S.I[t + k]; let v = G.map.get(q);
      if (v === undefined) { v = G.map.size; G.map.set(q, v); const J = joints[o], d = q * 3, co = Math.cos(-J.rz || 0), si = Math.sin(-J.rz || 0), x = S.P[d] - J.x, y = S.P[d + 1] - J.y;
        G.P.push(x * co - y * si, x * si + y * co, S.P[d + 2] - J.z); G.N.push(S.N[d] * co - S.N[d + 1] * si, S.N[d] * si + S.N[d + 1] * co, S.N[d + 2]); G.C.push(C[d], C[d + 1], C[d + 2]); G.B.push(own[q], sec[q]); G.W.push(wt[q]); }
      G.I.push(v); } }
  joints.forEach((J, b) => { const G = out[b]; if (!G.I.length) return; const geo = rawGeo(G.P, G.N, G.C, G.I); geo.userData.sk = { B: G.B, W: G.W, meshes }; const m = new T3.Mesh(geo, mat); J.o.add(m); meshes[b] = m; });
  return meshes;
}

/* --------------------------------------------------- KELLÉK-ÉPÍTŐ (Kit) ------
   Ízületenként és anyagonként EGY hálóba gyűjti a kellékek csúcsait (szarv, agyar,
   ruha, fegyver...), kész normállal és festett színnel. */
function curve(p, n) {   // Catmull-Rom a megadott pontokon át
  const c = new T3.CatmullRomCurve3(p.map(a => new T3.Vector3(a[0], a[1], a[2]))), o = []; for (let i = 0; i <= n; i++) { const v = c.getPoint(i / n); o.push([v.x, v.y, v.z]); } return o;
}
function Kit() {
  const bins = new Map(); let B = null, X = null;
  const v = (x, y, z, a, b, c, col) => { if (X) { const e = X, px = e[0] * x + e[4] * y + e[8] * z + e[12], py = e[1] * x + e[5] * y + e[9] * z + e[13], pz = e[2] * x + e[6] * y + e[10] * z + e[14], qx = e[0] * a + e[4] * b + e[8] * c, qy = e[1] * a + e[5] * b + e[9] * c, qz = e[2] * a + e[6] * b + e[10] * c, l = Math.hypot(qx, qy, qz) || 1; x = px; y = py; z = pz; a = qx / l; b = qy / l; c = qz / l; }
    if (a * a + b * b + c * c < 1e-6) b = 1;   // elfajult háromszög: ne legyen nulla normál (NaN a shaderben)
    B.P.push(x, y, z); B.N.push(a, b, c); B.C.push(col[0], col[1], col[2]); return B.P.length / 3 - 1; };
  const tri = (a, b, c) => { B.I.push(a, b, c); };
  const flat = (a, b, c, col) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]; let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    tri(v(a[0], a[1], a[2], x, y, z, col[0]), v(b[0], b[1], b[2], x, y, z, col[1]), v(c[0], c[1], c[2], x, y, z, col[2])); };
  const cf = (c) => typeof c === 'function' ? c : () => c;
  const K = {
    at(group, mat) { const k = group.uuid + mat.uuid; B = bins.get(k); if (!B) bins.set(k, B = { group, mat, P: [], N: [], C: [], I: [] }); return K; },
    xf(x, y, z, rx, ry, rz, s) { X = x === undefined ? null : new T3.Matrix4().compose(new T3.Vector3(x, y || 0, z || 0), new T3.Quaternion().setFromEuler(new T3.Euler(rx || 0, ry || 0, rz || 0)), new T3.Vector3(s || 1, s || 1, s || 1)).elements; return K; },
    /* cső egy pontsoron: rad(t)=sugár, o.flat = lapítás a második tengelyen, o.closed = hurok, o.up = induló irány */
    tube(pts, rad, seg, col, o) {
      o = o || {}; rad = typeof rad === 'function' ? rad : cf(rad); col = cf(col); const n = pts.length, cl = !!o.closed, rings = [], fl = o.flat || 1;
      let ux = o.up ? o.up[0] : .13, uy = o.up ? o.up[1] : .09, uz = o.up ? o.up[2] : 1;
      for (let i = 0; i < n; i++) { const a = pts[cl ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[cl ? (i + 1) % n : Math.min(n - 1, i + 1)], p = pts[i]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; let l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        if (cl && o.up) { ux = o.up[0]; uy = o.up[1]; uz = o.up[2]; }
        let d = ux * tx + uy * ty + uz * tz; ux -= tx * d; uy -= ty * d; uz -= tz * d; l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
        const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux, t = i / (cl ? n : n - 1), r = rad(t), ids = [];
        for (let q = 0; q < seg; q++) { const A = q / seg * 6.28319, c = Math.cos(A), s = Math.sin(A), nx = ux * c * fl + wx * s, ny = uy * c * fl + wy * s, nz = uz * c * fl + wz * s, m = Math.hypot(nx, ny, nz) || 1;
          ids.push(v(p[0] + (ux * c + wx * s * fl) * r, p[1] + (uy * c + wy * s * fl) * r, p[2] + (uz * c + wz * s * fl) * r, nx / m, ny / m, nz / m, col(t, A))); }
        rings.push(ids); }
      const m = cl ? n : n - 1; for (let i = 0; i < m; i++) { const a = rings[i], b = rings[(i + 1) % n]; for (let q = 0; q < seg; q++) { const e = (q + 1) % seg; tri(a[q], a[e], b[q]); tri(b[q], a[e], b[e]); } }
      if (!cl) for (const e of [0, n - 1]) { if (rad(e ? 1 : 0) < .004) continue; const p = pts[e], q = pts[e ? n - 2 : 1], l = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) || 1, c = [(p[0] - q[0]) / l, (p[1] - q[1]) / l, (p[2] - q[2]) / l], ox = X; X = null;
        const cc = col(e ? 1 : 0, 0), base = rings[e].map(id => { const d = id * 3; return [B.P[d], B.P[d + 1], B.P[d + 2]]; }), mid = base.reduce((s, a) => [s[0] + a[0] / seg, s[1] + a[1] / seg, s[2] + a[2] / seg], [0, 0, 0]);
        for (let k = 0; k < seg; k++) { const a = base[k], b = base[(k + 1) % seg]; if (e) flat(mid, a, b, [cc, cc, cc]); else flat(mid, b, a, [cc, cc, cc]); } X = ox; }
      return K; },
    /* szarv/agyar/karom: hajlított, hegyesedő cső; ring = gyűrűzés mértéke */
    horn(p, r, seg, c0, c1, o) { o = o || {}; const n = o.n || 10, rg = o.ring || 0, pts = curve(p, n), a = c0, b = c1; const cut = o.cut || 1; const u = cut < 1 ? pts.slice(0, Math.max(3, Math.round(n * cut) + 1)) : pts, m = u.length - 1;
      return K.tube(u, t => { const q = t * m / n; return r * Math.pow(Math.max(0, 1 - q), .75) * (1 + rg * Math.sin(q * 26)) + (cut < 1 ? 0 : .001); }, seg, t => { const q = t * m / n; return mul3(mix3(a, b, ss(.05, .9, q)), 1 - rg * 1.6 * (.5 + .5 * Math.sin(q * 26 + 2))); }, o); },
    ball(x, y, z, rx, ry, rz, col, seg) { col = cf(col); const S = seg || 10, H2 = Math.max(4, S * .6 | 0), row = [];
      for (let j = 0; j <= H2; j++) { const f = j / H2 * Math.PI, r = []; for (let i = 0; i < S; i++) { const a = i / S * 6.28319, nx = Math.sin(f) * Math.cos(a), ny = Math.cos(f), nz = Math.sin(f) * Math.sin(a), l = Math.hypot(nx / rx, ny / ry, nz / rz); r.push(v(x + nx * rx, y + ny * ry, z + nz * rz, nx / rx / l, ny / ry / l, nz / rz / l, col(nx, ny, nz))); } row.push(r); }
      for (let j = 0; j < H2; j++) for (let i = 0; i < S; i++) { const e = (i + 1) % S; if (j > 0) tri(row[j][i], row[j][e], row[j + 1][i]); if (j < H2 - 1) tri(row[j + 1][i], row[j][e], row[j + 1][e]); } return K; },
    /* kristály: hatszögű hasáb csiszolt heggyel, élesen árnyalva */
    gem(b, d, len, r, c0, c1, sides) { const n = sides || 5, D = new T3.Vector3(d[0], d[1], d[2]).normalize(), U = new T3.Vector3(.3, .1, 1).cross(D).normalize(), W = new T3.Vector3().crossVectors(D, U), pt = (a, h, q) => [b[0] + D.x * h + (U.x * Math.cos(a) + W.x * Math.sin(a)) * q, b[1] + D.y * h + (U.y * Math.cos(a) + W.y * Math.sin(a)) * q, b[2] + D.z * h + (U.z * Math.cos(a) + W.z * Math.sin(a)) * q];
      const tip = pt(1, len, r * .12), cm = mix3(c0, c1, .55); for (let i = 0; i < n; i++) { const a = i / n * 6.28319, e = (i + 1) / n * 6.28319, k = .82 + .3 * ((i * 7 % 5) / 5), A = pt(a, 0, r * .72), C = pt(e, 0, r * .72), E = pt(a, len * .66, r), F = pt(e, len * .66, r), x0 = mul3(c0, k), x1 = mul3(cm, k), x2 = mul3(c1, k);
        flat(A, C, E, [x0, x0, x1]); flat(C, F, E, [x0, x1, x1]); flat(E, F, tip, [x1, x1, x2]); } return K; },
    /* szikla-lap: zajjal tördelt ikoszaéder, lapos árnyalással */
    rock(x, y, z, rx, ry, rz, col, seed, det) { col = cf(col); const g = new T3.IcosahedronGeometry(1, det === undefined ? 1 : det), p = g.attributes.position, q = []; seed = seed || 0;
      for (let i = 0; i < p.count; i++) { let a = p.getX(i), b = p.getY(i), c = p.getZ(i); const f = .74 + .5 * n3(a * 1.7 + seed, b * 1.7, c * 1.7 + seed); q.push([x + a * f * rx, y + b * f * ry, z + c * f * rz, a, b, c]); }
      for (let i = 0; i < q.length; i += 3) flat(q[i], q[i + 1], q[i + 2], [col(q[i][3], q[i][4], q[i][5]), col(q[i + 1][3], q[i + 1][4], q[i + 1][5]), col(q[i + 2][3], q[i + 2][4], q[i + 2][5])]); g.dispose(); return K; },
    /* lepel: (u,v)->pont; mindkét oldala látszik, a szélén elvékonyodik */
    sheet(nu, nv, fn, col, th) { col = cf(col); th = th === undefined ? .02 : th; const pt = [], w = nu + 1;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pt.push(fn(i / nu, j / nv));
      const nr = (i, j) => { const a = pt[j * w + Math.max(0, i - 1)], b = pt[j * w + Math.min(nu, i + 1)], c = pt[Math.max(0, j - 1) * w + i], d = pt[Math.min(nv, j + 1) * w + i], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - c[0], wy = d[1] - c[1], wz = d[2] - c[2]; const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
      for (const s of [1, -1]) { const id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = pt[j * w + i], n = nr(i, j), e = (i === 0 || i === nu || j === 0 || j === nv) ? .1 : 1, h = th * .5 * s * e; id.push(v(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h, n[0] * s, n[1] * s, n[2] * s, col(i / nu, j / nv, s))); }
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = id[j * w + i], b = id[j * w + i + 1], c = id[(j + 1) * w + i], d = id[(j + 1) * w + i + 1]; if (s > 0) { tri(a, b, c); tri(b, d, c); } else { tri(a, c, b); tri(b, c, d); } } } return K; },
    /* forgástest az y tengely körül: pr = [[sugár, y, szín?]...] */
    lathe(pr, seg, col, jag) { for (let i = 0; i < pr.length - 1; i++) { const a = pr[i], b = pr[i + 1], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1, nr = dy / l, ny = -dr / l, ca = a[2] || col, cb = b[2] || col, r0 = [], r1 = [];
        for (let q = 0; q < seg; q++) { const A = q / seg * 6.28319, c = Math.cos(A), s = Math.sin(A), j = jag ? 1 + jag * (n3(q * 1.7, i * .3, 5) - .5) : 1; r0.push(v(c * a[0] * j, a[1], s * a[0] * j, c * nr, ny, s * nr, ca)); r1.push(v(c * b[0] * j, b[1], s * b[0] * j, c * nr, ny, s * nr, cb)); }
        for (let q = 0; q < seg; q++) { const e = (q + 1) % seg; tri(r0[q], r1[q], r0[e]); tri(r0[e], r1[q], r1[e]); } } return K; },
    /* szőr-/moha-tincs: lapított, hegyes fürt a bázisból az irányba, lefelé lógva */
    tuft(x, y, z, dx, dy, dz, len, r, c0, c1, droop) { const g = droop === undefined ? .5 : droop; return K.tube([[x, y, z], [x + dx * len * .4, y + dy * len * .4 - g * len * .06, z + dz * len * .4], [x + dx * len * .75, y + dy * len * .75 - g * len * .25, z + dz * len * .75], [x + dx * len, y + dy * len - g * len * .5, z + dz * len]], t => r * (t < .3 ? .75 + t * .8 : (1 - t) * 1.42) + .001, 4, t => mix3(c0, c1, t), { up: [dy * .3 + .1, -dx, dz + .2], flat: .55 }); },
    flush() { for (const b of bins.values()) { if (!b.I.length) continue; b.group.add(new T3.Mesh(rawGeo(b.P, b.N, b.C, b.I), b.mat)); } bins.clear(); B = null; X = null; },
  };
  return K;
}
