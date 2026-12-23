/* ============================================================================
   6b) MAROK, FEGYVERTARTÁS, CSAPÁS
   A pózokat nem ízület-szögekben írjuk le, hanem ahogy az animátor gondolkodik: hol van a MAROK, merre áll a KÖNYÖK, merre mutat a FEGYVER.
   Ebből trollonként (a saját karhosszával, vállszélességével) egyszer számoljuk ki az ízületeket kétcsontos inverz kinematikával;
   futás közben már csak gömbi keverés van a kulcspózok közt. Kétkezes fegyvernél a bal kéz képkockánként a nyélre áll be.
   Mérték: [ki, fel, előre] a vállhoz képest, a teljes karhossz arányában; a "ki" mindkét oldalon a testtől elfelé mutat.
   (A korábbi szög-tábla előjele hibás volt: a becsapódás pillanatában a kar HÁTRAFELÉ lendült, a fegyver a troll mögött járt.)
   ========================================================================== */
/* KIAD: BOULDER_R, GRIP_PHI, GRIP_V, HAFT_R, twoHanded, weaponScale, GP */
const BOULDER_R = .56;   // a kő középpontja a tenyértől (egység: a fegyver-skála)
const GRIP_PHI = 1.15;   // a nyél dőlése az ököl-keretben: ~114° az alkarral, mint a kalapács-fogásnál
const GRIP_H = [0, Math.cos(GRIP_PHI), Math.sin(GRIP_PHI)], GRIP_V = [0, -Math.sin(GRIP_PHI), Math.cos(GRIP_PHI)];   // nyél-irány (a fegyver feje felé) · az ujjak felőli oldal
const HAFT_R = { club: .046, maul: .058, daggers: .031, spear: .031, axe: .043, staff: .039, flail: .045, trunk: .086, shield: .028 };
/* a bal kéz helye a nyélen a jobb marokhoz képest (0 = egykezes) */
const twoHanded = (G) => G.weapon === 'maul' || G.weapon === 'trunk' ? -.31 : G.weapon === 'axe' && G.caste === 'brute' ? -.27 : G.weapon === 'spear' ? .46 : 0;
const weaponScale = (G) => G.caste === 'brute' ? 1.15 : G.caste === 'scout' ? 1.05 : 1;

/* tartás: [marok, könyök-irány, fegyver-irány, (ujj-irány üres kézhez)] */
const CARRY = {
  ready:    { R: [[.10, -.68, .50], [.45, -.35, -.80], [-.08, .66, .75]] },
  low:      { R: [[.24, -.88, .14], [.25, -.1, -1], [.06, -.24, .97]] },
  shoulder: { R: [[.10, -.38, .46], [.60, -.75, -.15], [.10, .74, -.67]] },
  port:     { R: [[-.30, -.50, .62], [.80, -.50, -.2], [.60, .74, .30]], lam: 1 },
  upright:  { R: [[.26, -.50, .54], [.5, -.8, -.3], [.02, .985, .17]] },
  staff:    { R: [[.34, -.60, .56], [.5, -.7, -.4], [.02, .995, .10]] },
  blades:   { R: [[.20, -.74, .42], [.6, -.3, -.7], [-.25, .28, .93]], L: [[.20, -.74, .42], [.6, -.3, -.7], [-.25, .28, .93]] },
  shield:   { L: [[-.16, -.46, .66], [.75, -.62, -.2], [0, 1, .08]] },
  boulder:  { R: [[0, -.62, .50], [.9, -.30, -.3], null, [0, -.22, .97]] },   // két tenyér közt, a has előtt (a "ki" érték a kő szélességéből jön)
};
/* A felhúzás (wind) a TÖRZS keretében áll; a becsapódás (hit) és a kifutás (thru) a TALAJHOZ képest (fel = égnek, előre = a célpont felé),
   mert ott az számít, hová érkezik a fegyver — a törzs addigra elfordult és előrebukott, ezt a key() visszaszámolja. */
const SWINGS = {
  overhead: {
    wind: { R: [[.18, .58, -.02], [.60, .10, .80], [-.06, .02, -1], [0, .9, -.4]], L: [[.10, -.30, .72], [.6, -.7, -.2], [-.1, .5, .86], [0, .5, .86]] },
    hit:  { R: [[-.18, -.50, .80], [.55, .30, -.40], [-.06, -.22, .97], [0, -.6, .8]], L: [[.42, -.82, -.10], [.3, .1, -1], [0, -.5, .86], [0, -.95, -.1]] },
    thru: { R: [[-.24, -.80, .48], [.55, .20, -.60], [-.08, -.60, .79], [0, -.9, .4]], L: [[.46, -.74, -.32], [.3, .1, -1], [0, -.5, .86], [.1, -.9, -.4]] } },
  sweep: {
    wind: { R: [[.74, .04, -.26], [.1, -.9, .4], [.30, .62, -.72], [.6, .5, -.6]], L: [[-.10, -.34, .74], [.7, -.6, -.1], [-.3, .4, .86], [-.3, .4, .86]] },
    hit:  { R: [[.02, -.46, .84], [.55, .25, -.45], [-.12, -.05, .99], [-.3, -.1, .95]], L: [[.50, -.70, -.10], [.3, .1, -1], [.1, -.4, .9], [.2, -.95, 0]] },
    thru: { R: [[-.66, -.42, .54], [.50, .55, .30], [-.92, -.10, .38], [-.95, -.2, .1]], L: [[.55, -.60, -.35], [.3, .1, -1], [.1, -.4, .9], [.3, -.9, -.3]] } },
  backhand: {
    wind: { R: [[-.58, -.06, .52], [.55, -.45, .70], [-.72, .52, -.46], [-.7, .5, -.4]], L: [[.45, -.62, -.10], [.4, 0, -1], [.1, -.3, .95], [.2, -.9, 0]] },
    hit:  { R: [[-.08, -.44, .86], [.50, .30, .20], [.10, -.05, .99], [.2, -.1, .95]], L: [[.50, -.60, .30], [.4, -.1, -1], [.2, .1, .95], [.3, -.7, .6]] },
    thru: { R: [[.66, -.30, .60], [.40, -.75, -.30], [.86, .04, .50], [.9, 0, .4]], L: [[.55, -.50, .20], [.4, -.1, -1], [.2, .1, .95], [.5, -.6, .4]] } },
  thrust: {
    wind: { R: [[.26, -.46, -.26], [.35, .15, -1], [-.10, .04, 1], [0, .3, .95]], L: [[-.05, -.34, .70], [.7, -.65, -.1], [-.1, .4, .9], [0, .5, .86]], lo: .52 },
    hit:  { R: [[-.18, -.50, .80], [.50, .25, -.60], [-.03, -.03, 1], [0, -.05, 1]], L: [[.42, -.70, -.05], [.4, 0, -1], [0, 0, 1], [.1, -.9, .1]], lam: 0, lo: .30 } },   // kitöréskor a bal kéz elengedi a nyelet, a jobb teljesen kinyúlik
  slam: {
    wind: { R: [[-.30, .66, .12], [.80, .10, .60], [-.02, .24, -.97], [0, .8, -.6]], L: [[-.22, .70, .10], [.80, .10, .60], [0, .2, -.98], [0, .8, -.6]] },
    hit:  { R: [[-.42, -.58, .68], [.55, .50, -.45], [0, -.34, .94], [0, -.7, .7]], L: [[-.36, -.62, .66], [.55, .50, -.45], [0, -.34, .94], [0, -.7, .7]] },
    thru: { R: [[-.40, -.80, .44], [.55, .35, -.70], [0, -.62, .78], [0, -.95, .3]], L: [[-.36, -.82, .42], [.55, .35, -.70], [0, -.62, .78], [0, -.95, .3]] } },
  claw: {
    wind: { R: [[.44, .46, .08], [.75, -.30, -.55], [-.10, .70, .70], [-.15, .75, .65]], L: [[.10, -.46, .64], [.7, -.6, -.3], [-.2, .2, .96], [-.2, -.1, .97]] },
    hit:  { R: [[-.26, -.42, .82], [.80, .15, -.10], [-.30, -.28, .91], [-.35, -.55, .75]], L: [[.50, .30, .24], [.75, -.35, -.55], [-.10, .70, .70], [-.15, .75, .65]] },
    thru: { R: [[-.42, -.78, .36], [.80, .10, -.30], [-.40, -.60, .69], [-.35, -.9, .3]], L: [[-.20, -.40, .84], [.80, .10, -.10], [-.30, -.28, .91], [-.35, -.55, .75]] } },
  bite: {
    wind: { R: [[.55, -.42, -.40], [.4, -.1, -1], [.2, .2, .95], [.4, -.6, .5]], L: [[.55, -.42, -.40], [.4, -.1, -1], [.2, .2, .95], [.4, -.6, .5]] },
    hit:  { R: [[.20, -.40, .82], [.75, -.55, 0], [-.3, 0, .95], [-.3, -.25, .92]], L: [[.20, -.40, .82], [.75, -.55, 0], [-.3, 0, .95], [-.3, -.25, .92]] } },
};
/* egyéb pózok (varázslás, sugár, dobás, zihálás) — blendPose(rig, név, súly) */
const STANCES = {
  cast:  { R: [[.16, .26, .74], [.7, -.65, .1], [0, .93, .36], [0, .9, .4]], L: [[.20, .06, .80], [.7, -.65, .1], [0, .7, .7], [-.1, .62, .78]] },
  beam:  { R: [[.02, -.20, .84], [.7, -.7, 0], [-.05, .34, .94], [0, .1, 1]], L: [[.10, -.20, .84], [.7, -.7, 0], [0, .3, .95], [0, .25, .97]] },
  roar:  { R: [[.72, -.30, .12], [.2, -.2, -1], [.3, .6, .74], [.6, -.5, .5]], L: [[.72, -.30, .12], [.2, -.2, -1], [.3, .6, .74], [.6, -.5, .5]] },
  knees: { R: [[.02, -.86, .42], [.6, -.2, -.8], [-.1, -.2, .97], [0, -.8, .6]], L: [[.02, -.86, .42], [.6, -.2, -.8], [-.1, -.2, .97], [0, -.8, .6]] },
  dash:  { R: [[.44, -.56, -.52], [.5, .3, -.8], [.12, .10, -.98], [.2, -.5, -.8]], L: [[.44, -.56, -.52], [.5, .3, -.8], [.12, .10, -.98], [.2, -.5, -.8]] },
  scoop: { L: [[.06, -.90, .42], [.6, .1, -.9], null, [0, -1, .15]] },   // kőhajítás bal kézzel: felvesz a földről – hátralendít – elhajít
  cock:  { L: [[.40, .56, -.30], [.95, -.1, .3], null, [.1, .8, -.6]] },
  fling: { L: [[-.10, .10, .97], [.6, -.6, -.3], null, [0, -.35, .93]] },
  guard: { R: [[-.34, .40, .58], [.75, -.60, .10], [-.96, .22, .10], [-.35, .92, .05]], L: [[-.30, .44, .56], [.75, -.60, .10], [-.5, .8, .2], [-.35, .92, .05]] },   // karok a fej előtt keresztben (26-troll-ai.js: fejvédés)
  panic: { R: [[.40, .72, .10], [.9, -.1, -.3], [.15, .75, -.65], [.1, .95, .1]], L: [[.40, .72, .10], [.9, -.1, -.3], [.15, .75, -.65], [.1, .95, .1]] },   // égnek emelt karok, menekülés közben kalimpálnak
  taunt: { R: [[.34, .78, .12], [.9, -.2, .1], [.05, .92, .38], [.1, .9, .3]], L: [[.42, -.16, .66], [.5, -.8, 0], [0, .3, .95], [-.1, .35, .93]] },   // fegyverrázás, szabad kézzel a célpont felé int
  brace: { L: [[.02, -.30, .66], [.80, -.55, -.20], null, [0, .55, .83]] },   // bal kar a jégpajzs mögött
  spit:  { R: [[.50, -.62, -.36], [.3, 0, -1], [.2, -.2, .95], [.5, -.8, -.2]], L: [[.50, -.62, -.36], [.3, 0, -1], [.2, -.2, .95], [.5, -.8, -.2]] },
};

const GP = (() => {
  const I = [0, 0, 0, 1], cl = (v, a, b) => v < a ? a : v > b ? b : v;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qc = (q) => [-q[0], -q[1], -q[2], q[3]];
  const qv = (q, v) => { const x = q[0], y = q[1], z = q[2], w = q[3], a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a]; };
  const qx = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)], qy = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)], qz = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
  const qab = (a, b) => { const d = dot(a, b); if (d < -.9995) return [1, 0, 0, 0]; const c = crs(a, b), l = Math.hypot(c[0], c[1], c[2], 1 + d); return [c[0] / l, c[1] / l, c[2] / l, (1 + d) / l]; };   // legrövidebb ív a -> b
  const slerp = (a, b, t) => { if (t <= 0) return a; if (t >= 1) return b; let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1; if (d < 0) { d = -d; s = -1; }
    let p = 1 - t, q = t; if (d < .9995) { const th = Math.acos(d), si = Math.sin(th); p = Math.sin(p * th) / si; q = Math.sin(q * th) / si; } q *= s;
    const r = [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q, a[3] * p + b[3] * q], l = Math.hypot(r[0], r[1], r[2], r[3]) || 1; return [r[0] / l, r[1] / l, r[2] / l, r[3] / l]; };
  const basis = (X, Y, Z) => { const t = X[0] + Y[1] + Z[2]; let s; if (t > 0) { s = .5 / Math.sqrt(t + 1); return [(Y[2] - Z[1]) * s, (Z[0] - X[2]) * s, (X[1] - Y[0]) * s, .25 / s]; }
    if (X[0] > Y[1] && X[0] > Z[2]) { s = 2 * Math.sqrt(1 + X[0] - Y[1] - Z[2]); return [.25 * s, (Y[0] + X[1]) / s, (Z[0] + X[2]) / s, (Y[2] - Z[1]) / s]; }
    if (Y[1] > Z[2]) { s = 2 * Math.sqrt(1 + Y[1] - X[0] - Z[2]); return [(Y[0] + X[1]) / s, .25 * s, (Z[1] + Y[2]) / s, (Z[0] - X[2]) / s]; }
    s = 2 * Math.sqrt(1 + Z[2] - X[0] - Y[1]); return [(Z[0] + X[2]) / s, (Z[1] + Y[2]) / s, .25 * s, (X[1] - Y[0]) / s]; };
  /* kvaternió <-> Euler (XYZ, mint a three.js) */
  const put = (r, q) => { const x = q[0], y = q[1], z = q[2], w = q[3], m13 = cl(2 * (x * z + y * w), -1, 1); let a, c; if (Math.abs(m13) < .99999) { a = Math.atan2(-2 * (y * z - x * w), 1 - 2 * (x * x + y * y)); c = Math.atan2(-2 * (x * y - z * w), 1 - 2 * (y * y + z * z)); } else { a = Math.atan2(2 * (y * z + x * w), 1 - 2 * (x * x + z * z)); c = 0; } r.set(a, Math.asin(m13), c); };
  const get = (r) => qm(qm(qx(r.x), qy(r.y)), qz(r.z));

  const dims = (m) => { if (m._armD) return m._armD; const G = m.genome, aL = G.armLen || 1, g = m.armRig || {};
    return m._armD = { x: .47 * (G.shoulderW || 1) + .12, s: G.caste === 'brute' ? .34 : G.toad ? .30 : .18 + .10 * ((G.torsoW || 1) - .8), a: .46 * aL, b: .44 * aL, R: g.R || .13, L: g.L || .13, k: weaponScale(G) }; };
  /* csukló: az ax tengelyt a w irányba fordítja (F = az alkar állása). Nyelet fogó kéznél az alkar elfordul (befelé/kifelé forgatás),
     a csukló csak annyit hajlik, amennyit egy csukló tud; üres kéznél a legrövidebb ív */
  function wristTo(F, w, ax) { const v = qv(qc(F), w);
    if (ax === GRIP_H) return qm(qy(Math.atan2(v[0], v[2])), qx(Math.PI - cl(Math.acos(cl(-v[1], -1, 1)), .60, 2.55) - GRIP_PHI));
    if (ax === ROCK) return qm(qc(F), basis([1, 0, 0], nrm([0, -w[1], -w[2]]), nrm([0, w[2], -w[1]])));   // követ tartó tenyér: a két tenyér egymással szemben
    const q = qab(ax, v), an = 2 * Math.acos(cl(Math.abs(q[3]), 0, 1)); return an > 1.25 ? slerp(I, q, 1.25 / an) : q; }
  const ROCK = [0, -1, 0];
  const heading = (p) => qv(qm(qm(p.a, qx(p.e)), p.w), GRIP_H);   // merre mutat a fegyver egy pózban
  /* egy kar beállítása: T = a marok helye, P = könyök-irány, ax = az ököl-keret tengelye, amit w irányba kell fordítani, L = csukló–nyél távolság */
  function solve(D, sd, T, P, ax, L, w) {   // T, P, w a törzs keretében, a vállhoz képest
    const h = qz(-sd * D.s), t0 = qv(h, T), p = nrm(qv(h, P)), wh = w && nrm(qv(h, w)), R = D.a + D.b; let o = [0, 0, 0], r = null;
    for (let it = 0; it < 3; it++) {
      const t = [t0[0] - o[0], t0[1] - o[1], t0[2] - o[2]], u = nrm(t), d = cl(Math.hypot(t[0], t[1], t[2]), .34 * R, .992 * R);
      const c = cl((D.a * D.a + d * d - D.b * D.b) / (2 * D.a * d), -1, 1), s = Math.sqrt(1 - c * c), k = dot(p, u), pp = nrm([p[0] - u[0] * k, p[1] - u[1] * k, p[2] - u[2] * k]);
      const up = [u[0] * c + pp[0] * s, u[1] * c + pp[1] * s, u[2] * c + pp[2] * s], fw = nrm([u[0] * d - up[0] * D.a, u[1] * d - up[1] * D.a, u[2] * d - up[2] * D.a]);
      const fu = cl(dot(fw, up), -1, 1), Y = [-up[0], -up[1], -up[2]]; let Z = [fw[0] - up[0] * fu, fw[1] - up[1] * fu, fw[2] - up[2] * fu]; Z = Math.hypot(Z[0], Z[1], Z[2]) < 1e-3 ? [-pp[0], -pp[1], -pp[2]] : nrm(Z);
      const a = basis(crs(Y, Z), Y, Z), e = -Math.acos(fu), F = qm(a, qx(e)); let q = I;
      if (wh) q = wristTo(F, wh, ax);
      r = { a, e, w: q }; if (L) o = qv(qm(F, q), [0, GRIP_V[1] * L, GRIP_V[2] * L]);
    }
    return r;
  }
  const grips = (G, sd) => sd > 0 ? !(G.weapon === 'none' || G.weapon === 'shield' || G.weapon === 'boulder' || !G.weapon) : G.weapon === 'daggers' || G.weapon === 'shield' || !!twoHanded(G);
  function arm(m, sd, S) { const D = dims(m), R = D.a + D.b, G = m.genome, g = grips(G, sd), v = (q) => [q[0] * sd, q[1], q[2]], T = S[0], w = g ? S[2] : S[3];
    if (G.weapon === 'boulder') return solve(D, sd, [(BOULDER_R * D.k - D.x) * sd, T[1] * R, T[2] * R], v(S[1]), ROCK, 0, w);
    return solve(D, sd, [T[0] * R * sd, T[1] * R, T[2] * R], v(S[1]), g ? GRIP_H : [0, -1, 0], g ? (sd > 0 ? D.R : D.L) : 0, w && v(w)); }
  const restArm = (sd) => ({ a: qm(qx(.34), qz(-sd * .09)), e: -.42, w: I });
  /* kulcspóz kiszámítása és eltárolása: {R, L, lam: a bal kéz a nyélen van-e, lo: hol fogja} */
  /* talaj-keretben megadott póz átszámítása a törzsébe: a csapás végére a medence és a gerinc a stílus szerint elfordult (ATK, 12-anim.js) */
  const W_LEN = { club: 1.02, maul: 1.16, trunk: 1.32, axe: .95, spear: 1.5, staff: 1.2, flail: .5 };
  function grounded(m, style, S) { const A = ATK[style], G = m.genome, D = dims(m), pY = A.pY[1], pZ = A.pZ[1], R = D.a + D.b, len = (W_LEN[G.weapon] || 0) * D.k;
    const Q = qm(qm(qy(pY), qz(pZ)), qm(qm(qx((G.lean || 0) + A.sX[1]), qy(A.sY[1] - pY)), qz(A.sZ[1] - pZ))), c = qc(Q);
    const one = (p, sd) => { if (!p) return p; const f = (q) => { if (!q) return q; const v = qv(c, [q[0] * sd, q[1], q[2]]); return [v[0] * sd, v[1], v[2]]; }; let w = p[2];
      if (w && len) { const y = 1.22 + qv(Q, [D.x * sd, .58, 0])[1] + p[0][1] * R, lim = (.07 - y) / len; if (w[1] < lim) { const h = Math.sqrt(Math.max(.05, 1 - lim * lim) / (w[0] * w[0] + w[2] * w[2])); w = [w[0] * h, lim, w[2] * h]; } }   // a fegyver feje a földön megáll, nem megy alá
      return [f(p[0]), f(p[1]), f(w), f(p[3])]; };
    return { R: one(S.R, 1), L: one(S.L, -1), lam: S.lam, lo: S.lo }; }
  function key(m, id, S, two) { const C = m._keys || (m._keys = {}); if (C[id]) return C[id]; const lo = twoHanded(m.genome), lam = two && lo ? 1 : 0; if (m.genome.weapon === 'boulder') S = { R: S.R, L: S.R };   // a követ tükörképben mozgó két kar viszi
    return C[id] = { R: S.R ? arm(m, 1, S.R) : restArm(1), L: S.L ? arm(m, -1, S.L) : restArm(-1), lam: S.lam != null ? S.lam : lam, lo: S.lo != null && lo > 0 ? S.lo : lo }; }
  function carryKind(G) { const v = G.weaponWear === undefined ? .8 : G.weaponWear;
    switch (G.weapon) {
      case 'club': case 'axe': return G.caste === 'brute' ? (v < .6 ? 'shoulder' : 'port') : v < .34 ? 'shoulder' : v < .52 ? 'low' : 'ready';
      case 'flail': return 'ready'; case 'maul': case 'trunk': return v < .6 ? 'shoulder' : 'port'; case 'spear': return 'upright';
      case 'staff': return 'staff'; case 'daggers': return 'blades'; case 'shield': return 'shield'; case 'boulder': return 'boulder'; } return null; }
  const carry = (m) => { const k = carryKind(m.genome); return k ? key(m, 'carry', CARRY[k]) : key(m, 'carry', { }); };
  function swing(m, style, ph) { if (ph === 'carry') return carry(m); const S = SWINGS[style] || SWINGS.overhead; if (ph === 'thru' && !S.thru) { const C = m._keys || (m._keys = {}), id = style + 'thru'; if (C[id]) return C[id];
      const a = swing(m, style, 'hit'), b = swing(m, style, 'wind'), f = (x, y) => ({ a: slerp(x.a, y.a, .11), e: x.e + (y.e - x.e) * .16, w: slerp(x.w, y.w, .10) }); return C[id] = { R: f(a.R, b.R), L: f(a.L, b.L), lam: a.lam, lo: a.lo }; }   // nincs külön kifutás: a fegyver kicsit visszapattan
    const C = m._keys; return C && C[style + ph] || key(m, style + ph, ph === 'wind' ? S[ph] : grounded(m, SWINGS[style] ? style : 'overhead', S[ph]), 1); }

  /* KÉTKEZES FOGÁS: a bal kéz a nyélre (vagy a kő túloldalára) — a jobb kar előre-kinematikájából. Ha a bal kar nem éri el, az egész fegyvert
     annyival húzzuk a bal váll felé, amennyi hiányzik (széles vállú nagytroll, lendület közepe). Visszaad: [jobb kar, bal kar] */
  function both(m, R, lo) { const D = dims(m), S = (D.a + D.b) * .93, k = lo * D.k;
    for (let it = 0; ; it++) {
      const A = qm(qz(D.s), R.a), F = qm(A, qx(R.e)), Q = qm(F, R.w), e = qv(A, [0, -D.a, 0]), f = qv(F, [0, -D.b, .01]), h = qv(Q, GRIP_H), g = qv(Q, [0, GRIP_V[1] * D.R, GRIP_V[2] * D.R]);
      const G = [e[0] + f[0] + g[0], e[1] + f[1] + g[1], e[2] + f[2] + g[2]], t = [G[0] + h[0] * k + 2 * D.x, G[1] + h[1] * k, G[2] + h[2] * k];   // a jobb marok · a bal marok helye a saját vállától
      if (it || Math.hypot(t[0], t[1], t[2]) <= S) return [R, solve(D, -1, t, [-.8, -.55, -.1], GRIP_H, D.L, h)];
      /* nem éri el: előbb középre visszük a fegyvert, és csak ha így sem elég, akkor közelebb a testhez */
      const yz = Math.hypot(t[1], t[2]) || 1, x = Math.max(Math.min(t[0], D.x * .86), Math.sqrt(Math.max(0, S * S - yz * yz))), q = Math.min(1, Math.sqrt(Math.max(.04, S * S - x * x)) / yz);
      R = solve(D, 1, [G[0] + x - t[0], G[1] + t[1] * (q - 1), G[2] + t[2] * (q - 1)], e, GRIP_H, D.R, h);
    } }
  const mixArm = (a, b, k) => k <= 0 ? a : k >= 1 ? b : { a: slerp(a.a, b.a, k), e: a.e + (b.e - a.e) * k, w: slerp(a.w, b.w, k) };
  function write(m, sd, p) { const k = sd < 0 ? 'L' : 'R'; put(m.arms[k].rotation, p.a); m.elbows[k].rotation.set(p.e, 0, 0); if (m.fists) put(m.fists[k].rotation, p.w); }
  const read = (m, sd) => { const k = sd < 0 ? 'L' : 'R'; return { a: get(m.arms[k].rotation), e: m.elbows[k].rotation.x, w: m.fists ? get(m.fists[k].rotation) : I }; };

  return {
    swing, grips,
    /* csapás: A, E, W = [honnan, hová, k] a váll, a könyök és a csukló saját (egyre későbbi) fázisában */
    strike(m, style, A, E, W) {
      const one = (s) => { const g = (ph) => swing(m, style, ph)[s]; return { a: slerp(g(A[0]).a, g(A[1]).a, A[2]), e: g(E[0]).e + (g(E[1]).e - g(E[0]).e) * E[2], w: slerp(g(W[0]).w, g(W[1]).w, W[2]) }; };
      let R = one('R'); const a = swing(m, style, A[0]), b = swing(m, style, A[1]), lam = a.lam + (b.lam - a.lam) * A[2]; if (style === 'thrust' && grips(m.genome, 1)) {   // döfés: a hegy végig a célra mutat, nem ír le ívet
        const x = heading(swing(m, style, W[0]).R), y = heading(swing(m, style, W[1]).R), k = W[2]; R.w = wristTo(qm(R.a, qx(R.e)), nrm([x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k]), GRIP_H); }
      let L = m.genome.weapon === 'shield' ? carry(m).L : one('L');   // a pajzs csapás közben is a mellkas előtt marad
      if (lam > .01) { const p = both(m, R, a.lo + (b.lo - a.lo) * A[2]); R = mixArm(R, p[0], lam); L = mixArm(L, p[1], lam); }
      write(m, 1, R); write(m, -1, L);
    },
    /* járás / állás: a hordott fegyver alig leng, a szabad kar igen */
    hold(m, sw, free) { const C = carry(m), G = m.genome, R = G.weapon && G.weapon !== 'none' && G.weapon !== 'shield', r = R ? { a: qm(qx(sw * .16), C.R.a), e: C.R.e - Math.max(0, -sw) * .05, w: qm(C.R.w, qx(-sw * .05)) } : null;
      if (C.lam) { const p = both(m, r, C.lo); write(m, 1, p[0]); write(m, -1, p[1]); return; }
      if (r) write(m, 1, r); else if (free) free('R');
      if (G.weapon === 'boulder') write(m, -1, { a: qm(qx(sw * .16), C.L.a), e: r.e, w: qm(C.L.w, qx(-sw * .05)) }); else if (G.weapon === 'shield' || G.weapon === 'daggers') write(m, -1, { a: qm(qx(-sw * .14), C.L.a), e: C.L.e, w: C.L.w }); else if (free) free('L'); },
    /* a jelenlegi pózból átkeverés egy másikba */
    blend(m, P, k, side) { if (k <= 0) return; let R = read(m, 1), L = P.L; if (side !== 'L') R = mixArm(R, P.R, k); if (P.lam && side !== 'R') { const p = both(m, R, P.lo); R = mixArm(R, p[0], k); L = p[1]; } if (side !== 'L') write(m, 1, R); if (side !== 'R') write(m, -1, mixArm(read(m, -1), L, k)); },
    stance: (m, name) => key(m, 'st-' + name, STANCES[name]),
    /* ízület-forgás keverése egy korábbi (Euler) értékből: gömbi, ezért nagy karmozdulatnál sem pördül át a kar */
    mixRot(r, x, y, z, t) { if (t < 1) put(r, slerp(qm(qm(qx(x), qy(y)), qz(z)), get(r), t)); },
  };
})();
