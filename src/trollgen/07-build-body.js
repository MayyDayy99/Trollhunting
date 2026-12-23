/* ============================================================================
   4) BUILD — a genomból THREE.Group
   Test, kéz, láb, fej és állkapocs: szobrászott hálók (06-sculpt.js); a kellékeket a
   Kit gyűjti ízületenként EGY hálóba. Trollonként 3 festett anyag (bőr, kellék, fém) +
   a szem, ezért a rajzolási hívások száma a változatosságtól függetlenül alacsony.
   ========================================================================== */
/* KIAD: DYES, LEATHERS, HAIRS, HORNS, build, buildSteps */
const BIND_ARM = .78;        // a kar kötési dőlése: szobrászás közben eltartja a törzstől
const SOLE = -.075;          // talp-magasság a bokához képest
const _partCache = {};       // kéz/láb szobrok: típusonként egyszer készülnek el, trollonként csak átszínezzük

const DYES = [0x9c342c, 0x2f6a8a, 0x70509a, 0x4a7a3e, 0xcc942e, 0x8a5430, 0x39424f];
const LEATHERS = [0x6e4a30, 0x4a3428, 0x8a6240];
const HAIRS = [0x2e2622, 0x8a3420, 0xdcd6c6, 0x46582c, 0xa8682c];
const HORNS = [[0x4a382c, 0xf0e2be], [0x23262f, 0xa8b2c4], [0x5c2c24, 0xf6cc92]];
const BONE = [0xb89c6c, 0xfaf0d4];

/* bőr-festő: hátul mély szín, elöl világos has, minta, moha, kontakt-árnyék */
function skinPainter(G, R) {
  const base = LIN(G.skin), pale = LIN(G.skinPale), deep = LIN(G.skinDeep), acc = LIN(G.accent), moss = LIN(hsl(R.range(82, 120), R.range(.42, .6), R.range(.36, .46)));
  const sx = R.range(0, 60), sz = R.range(0, 60), pt = G.pattern, pk = G.patK, mc = G.el && G.el !== 'poison' ? 0 : G.moss;
  return (x, y, z, nx, ny, nz, ao, belly, accent, dark) => {
    const v = n3(x * 2.4 + sx, y * 2.4, z * 2.4 + sz), w = n3(x * 6.5 + sx, y * 6.5 + 9, z * 6.5 + sz);
    let c = mix3(base, deep, .02 + .16 * v);
    c = mix3(c, deep, Math.min(.72, ss(-.05, -.9, nz) * .34 + ss(-.1, -.95, ny) * .22 + (dark || 0) * .62));
    const open = 1 - (belly || 0);
    if (pt === 'spots') c = mix3(c, deep, ss(.60, .68, w) * .75 * pk * open);
    else if (pt === 'stripes') c = mix3(c, deep, ss(.45, .8, Math.sin(y * 17 + n3(x * 3 + sx, y * 2, z * 3) * 7)) * .75 * pk * open * ss(.55, -.1, nz));
    else if (pt === 'freckles') c = mix3(c, acc, ss(.66, .74, n3(x * 13 + sx, y * 13, z * 13)) * .6 * pk * (.4 + .6 * open));
    if (belly) c = mix3(c, pale, belly * (.80 + .15 * v));
    if (accent) c = mix3(c, acc, accent);
    if (mc > .12) c = mix3(c, mul3(moss, .7 + .6 * w), ss(.25, .8, ny) * ss(.86 - mc * .5, 1.0 - mc * .5, n3(x * 3.1 + sz, y * 3.1, z * 3.1 + sx) + .12) * .92);
    const a = .46 + .54 * ao, l = 1.12 + .22 * ny;
    return [c[0] * a * l, c[1] * (a * .97 + .03 * a * a) * l, c[2] * a * l];
  };
}

function handSculpt(kind) {   // jobb kéz, a csukló az origóban; a bal tükrözve
  const k = 'hand-' + kind + SCULPT_CELL; if (_partCache[k]) return _partCache[k];
  const p = [], tips = [];
  {
    p.push(vC([0, .07, 0], [0, -.03, .01], .085, .088, .06), vE(.01, -.12, .02, .072, .115, .125, .06));
    for (let i = 0; i < 3; i++) { const z = .115 - i * .098, r = .05 - i * .003, sp = 1.25; p.push(vC([.01, -.19, z], [-.01, -.31, z * sp + .02], r, r * .92, .035), vC([-.01, -.31, z * sp + .02], [-.085, -.395, z * sp + .035], r * .92, r * .7, .025)); tips.push([[-.075, -.385, z * sp + .035], [-.62, -.75, .05]]); }
    p.push(vC([-.01, -.07, .10], [-.05, -.15, .19], .052, .046, .04), vC([-.05, -.15, .19], [-.115, -.225, .20], .046, .034, .025)); tips.push([[-.108, -.218, .20], [-.6, -.75, .05]]);
  }
  const S = sculpt(p, .040, 2), ao = new Float32Array(S.n); for (let q = 0; q < S.n; q++) ao[q] = S.ao(q, .05);
  return _partCache[k] = { P: Float32Array.from(S.P), N: S.N, I: S.I, n: S.n, ao, tips };
}
/* MAROK: a nyélre záródó ujjak. Keret: x = kézhát felé (kifelé), y = a nyél iránya a fegyver feje felé, z = az ujjak felőli oldal, origó = a nyél közepe.
   Minden ujj egy cső a csuklótól a bütykön át a nyél köré, ezért külön-külön kivehető; hr = a nyél sugara. Visszaadja a csukló–nyél távolságot. */
const gripDist = (s, hr) => hr + .040 * s + .070 * s;
function gripHand(K, X, group, sd, s, hr, arm, gl) {
  const G = X.G, rf = .047 * s, rw = hr + rf * .86, L = gripDist(s, hr), P = (u, y, v) => [u * sd, y, v], hump = (t, c, w) => Math.exp(-Math.pow((t - c) / w, 2));
  const base = X.paint(7 * sd, -.1, .1, sd * .7, .25, .5, 1, 0, .16, gl * .9), kn = mix3(base, LIN(G.accent), .42), nail = LIN(G.skinDeep);
  K.at(group, X.skin).xf(GRIP_V[0] * L, GRIP_V[1] * L, GRIP_V[2] * L, GRIP_PHI, 0, 0);
  K.ball(0, 0, -L * .97, Math.max(.080 * s, arm * 1.02), Math.max(.078 * s, arm), .080 * s, mul3(base, .9), 9).ball(rw * .40 * sd, .006 * s, -rw * .74, .062 * s, .122 * s, .088 * s, mul3(base, .82), 9);
  for (let i = 0; i < 3; i++) {
    const y = (1 - i) * .090 * s, q = 1 - Math.abs(i - 1) * .04 - (i === 2 ? .08 : 0), r = rf * q;
    const pts = curve([P(.018 * s, y * .45, -L), P(rw * .84, y * .82, -rw * .74), P(rw * 1.07, y, rw * .24), P(rw * .56, y, rw * 1.0), P(-rw * .44, y, rw * .98), P(-rw * 1.0, y * .98, rw * .24), P(-rw * .80, y * .94, -rw * .46)], 11);
    K.tube(pts, t => r * (t < .36 ? 1.04 + .20 * hump(t, .36, .12) : 1.24 - .20 * ss(.36, .5, t) + .10 * hump(t, .62, .06) - .40 * ss(.72, 1, t)), 7,
      (t, A) => { const side = Math.pow(Math.abs(Math.cos(A)), 3), inn = Math.max(0, Math.sin(A) * sd), k = (1 - .50 * side) * (1 - .45 * inn) * (t > .9 ? .85 : 1); return mul3(mix3(base, kn, .8 * hump(t, .36, .10) + .3 * hump(t, .62, .06)), k); }, { up: [0, 1, 0] });
    K.at(group, X.prop); const e = P(-rw * .80, y * .94, -rw * .46); K.horn([e, [e[0] + .012 * s * sd, e[1], e[2] - .038 * s], [e[0] + .040 * s * sd, e[1], e[2] - .066 * s]], .026 * s, 5, X.horn0, X.horn1, { n: 4 }); K.at(group, X.skin);
  }
  /* hüvelykujj: a mutatóujj fölött, a nyélen végigfektetve zár */
  const th = curve([P(.012 * s, .070 * s, -L * .84), P(-.30 * rw, .118 * s, -rw * 1.12), P(-rw * 1.02, .158 * s, -rw * .40), P(-rw * .98, .196 * s, rw * .30)], 8);
  K.tube(th, t => .050 * s * (1.10 + .14 * hump(t, .5, .16) - .36 * ss(.62, 1, t)), 7, (t, A) => mul3(mix3(base, kn, .7 * hump(t, .5, .14)), 1 - .30 * Math.pow(Math.abs(Math.sin(A)), 3)), { up: [0, 1, 0] });
  K.at(group, X.prop); { const e = P(-rw * .98, .196 * s, rw * .30); K.horn([e, [e[0], e[1] + .040 * s, e[2] + .030 * s], [e[0] + .012 * s * sd, e[1] + .066 * s, e[2] + .066 * s]], .030 * s, 5, X.horn0, X.horn1, { n: 4 }); }
  K.xf(); return L;
}
function footSculpt(kind) {
  const k = 'foot-' + kind + SCULPT_CELL; if (_partCache[k]) return _partCache[k];
  const w = kind === 'toad' ? 1.35 : 1, p = [vC([0, .10, -.01], [0, .02, .0], .10, .115, .06), vE(0, -.005, -.035, .115 * w, .085, .12, .07), vE(0, .005, .10, .125 * w, .08, .17, .08)], tips = [];
  for (let i = -1; i <= 1; i++) { const x = i * .092 * w, z = .235 - Math.abs(i) * .03; p.push(vE(x, -.01, z, .056 * (w > 1 ? 1.1 : 1), .056, .085 * (w > 1 ? 1.3 : 1), .035)); tips.push([[x * 1.02, .005, z + .062 * (w > 1 ? 1.4 : 1)], [i * .12, -.25, 1]]); }
  const S = sculpt(p, .047, 2), ao = new Float32Array(S.n); for (let q = 0; q < S.n; q++) { ao[q] = S.ao(q, .06); if (S.P[q * 3 + 1] < SOLE) S.P[q * 3 + 1] = SOLE; }
  return _partCache[k] = { P: Float32Array.from(S.P), N: S.N, I: S.I, n: S.n, ao, tips };
}
/* gyorsítótáras rész példánya: tükrözés, méret egy fix pont körül, festés */
function partGeo(S, mir, s, piv, col) {
  const P = new Float32Array(S.n * 3), N = new Float32Array(S.n * 3), C = new Float32Array(S.n * 3);
  for (let q = 0; q < S.n; q++) { const d = q * 3, x = (S.P[d] - piv[0]) * s + piv[0], y = (S.P[d + 1] - piv[1]) * s + piv[1], z = (S.P[d + 2] - piv[2]) * s + piv[2], a = S.N[d], b = S.N[d + 1], e = S.N[d + 2], c = col(S.P[d], S.P[d + 1], S.P[d + 2], a, b, e, S.ao[q]);
    P[d] = x * mir; P[d + 1] = y; P[d + 2] = z; N[d] = a * mir; N[d + 1] = b; N[d + 2] = e; C[d] = c[0]; C[d + 1] = c[1]; C[d + 2] = c[2]; }
  let I = S.I; if (mir < 0) { I = new Array(S.I.length); for (let t = 0; t < I.length; t += 3) { I[t] = S.I[t]; I[t + 1] = S.I[t + 2]; I[t + 2] = S.I[t + 1]; } }
  return rawGeo(P, N, C, I);
}

/* szem: sötét szemfehér, izzó írisz, pupilla — egy megosztott textúra pupilla-fajtánként */
const _eyeTex = {};
function eyeTexture(pupil) {
  if (_eyeTex[pupil]) return _eyeTex[pupil];
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  let g = x.createRadialGradient(64, 64, 10, 64, 64, 64); g.addColorStop(0, '#fff'); g.addColorStop(.40, '#f4f4f4'); g.addColorStop(.60, '#8c8c8c'); g.addColorStop(.66, '#3a3a3a'); g.addColorStop(.74, '#565656'); g.addColorStop(1, '#262626'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  x.translate(64, 64); x.globalAlpha = .28; x.strokeStyle = '#000'; for (let i = 0; i < 34; i++) { x.rotate(6.283 / 34); x.lineWidth = 1 + (i * 7 % 3); x.beginPath(); x.moveTo(15, 0); x.lineTo(33 + (i * 5 % 7), 0); x.stroke(); }
  if (pupil === 'ember') { x.globalAlpha = 1; g = x.createRadialGradient(0, 0, 2, 0, 0, 60); g.addColorStop(0, '#fff'); g.addColorStop(.5, '#eee'); g.addColorStop(1, '#333'); x.fillStyle = g; x.fillRect(-64, -64, 128, 128); const t = new T3.CanvasTexture(c); return _eyeTex[pupil] = t; }
  x.globalAlpha = 1; x.fillStyle = '#050505'; x.beginPath(); if (pupil === 'slit') x.ellipse(0, 0, 5.5, 29, 0, 0, 6.3); else x.arc(0, 0, 13.5, 0, 6.3); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(-13, -16, 5.5, 0, 6.3); x.fill();
  const t = new T3.CanvasTexture(c); return _eyeTex[pupil] = t;
}
function eyeGeo(list) {   // list: [{x,y,z,r,yaw,pitch}] — minden szem egy hálóban
  const P = [], N = [], U = [], I = [], A = 14, J = 6, T = 1.75;
  for (const e of list) { const o = P.length / 3, cy = Math.cos(e.yaw), sy = Math.sin(e.yaw), cp = Math.cos(e.pitch), sp = Math.sin(e.pitch);
    for (let j = 0; j <= J; j++) for (let i = 0; i < A; i++) { const t = j / J * T, a = i / A * 6.28319, x = Math.sin(t) * Math.cos(a); let y = Math.sin(t) * Math.sin(a), z = Math.cos(t); const y1 = y * cp - z * sp, z1 = y * sp + z * cp, x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
      P.push(e.x + x2 * e.r, e.y + y1 * e.r, e.z + z2 * e.r); N.push(x2, y1, z2); U.push(.5 + Math.cos(a) * j / J * .5, .5 + Math.sin(a) * j / J * .5); }
    for (let j = 0; j < J; j++) for (let i = 0; i < A; i++) { const a = o + j * A + i, b = o + j * A + (i + 1) % A; I.push(a, a + A, b, b, a + A, b + A); } }
  const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(U, 2)); g.setIndex(I); g.userData._tsm = 1; return g;
}

/* az építés lépésekre bontva: a játék a következő trollt képkockánként egy-egy lépéssel előre felépíti (nincs akadás idézéskor),
   a build() ugyanezt egyben futtatja. A két út külön szobrász-munkaterületet kap (sb), így nem zavarják egymást. */
function build(G) { const it = buildSteps(G, 0); let r; do r = it.next(); while (!r.done); return r.value; }
function* buildSteps(G, sb) {
  const R = RNG(hashStr(String(G.seed)) ^ 0x9e3779b9);
  const g = new T3.Group();
  const P = EL[G.el] || null;

  /* ---- per-troll anyagok (disposeMonster ezeket dobja el) ---- */
  const perMat = [], own = (m) => { perMat.push(m); return m; };
  const painted = (o) => own(new T3.MeshStandardMaterial(Object.assign({ color: 0xffffff, vertexColors: true, roughness: .85, metalness: 0 }, o)));
  const bodySkin = painted({ side: T3.DoubleSide, roughness: G.toad ? .42 : .68 });
  if (P) { bodySkin.emissive = new T3.Color(P.core); bodySkin.emissiveIntensity = .05; bodySkin.userData.elK = { fire: 1, ice: 2, poison: 3, lightning: 4 }[G.el]; }
  else if (G.runes && !G.wraith) bodySkin.userData.elK = 5;
  else if (G.rocky) bodySkin.userData.elK = 6;
  bodySkin.userData.elC = LIN(G.glow);
  const prop = painted({ roughness: .8 }), metal = painted({ roughness: .36, metalness: .38 });
  const eyeT = eyeTexture(G.wraith ? 'ember' : G.pupil);
  const eyeM = own(new T3.MeshStandardMaterial({ color: new T3.Color().fromArray(LIN(G.eyeColor)).multiplyScalar(.5), map: eyeT, emissive: new T3.Color().fromArray(LIN(G.eyeColor)), emissiveMap: eyeT, emissiveIntensity: 1.35, roughness: .25 }));

  const paint = skinPainter(G, R), K = Kit();
  const horn = HORNS[G.hornTone], lea = LIN(LEATHERS[G.leather]), dye = LIN(DYES[G.dye]), bone0 = LIN(BONE[0]), bone1 = LIN(BONE[1]);
  const X = { sb, G, R, K, own, skin: bodySkin, prop, metal, paint, lea, dye, bone0, bone1, horn0: LIN(horn[0]), horn1: LIN(horn[1]), hair0: mul3(LIN(HAIRS[G.hairTone]), .45), hair1: LIN(HAIRS[G.hairTone]), glow: G.glow,
    moss0: LIN(0x2c4a22), moss1: LIN(0x8cb84a), wood0: LIN(0x4a3222), wood1: LIN(0x9a7048), rock0: LIN(0x4a5468), rock1: LIN(0xa2aebc), iron0: LIN(0x4e5664), iron1: LIN(0xb4bece), gold: LIN(0xe0ac48), rope: LIN(0xb8965c) };

  /* ------------------------------------------------------------- ÍZÜLETEK --
     A `*J` pivot a forgásközéppontban ül, a hozzá tartozó offset-csoport visszatolja az origót:
     így a törzs Y-értékei VILÁG-magasságok, a forgás mégis az anatómiai ízületnél történik.
     A karok és a fej a törzsben lógnak (együtt mozognak), a lábak a gyökér alatt. */
  const tw = G.torsoW, sw = G.shoulderW, aL = G.armLen, hx = .235 * tw + .035, shX = .47 * sw + .12, shY = 1.88, hz = G.caste === 'brute' ? .20 : G.toad ? .16 : .11;
  const pelvisJ = new T3.Group(); pelvisJ.position.y = .95; g.add(pelvisJ);
  const pelvisIn = new T3.Group(); pelvisIn.position.y = -.95; pelvisJ.add(pelvisIn);
  const spineJ = new T3.Group(); spineJ.position.y = 1.30; pelvisIn.add(spineJ);
  const torso = new T3.Group(); torso.position.y = -1.30; spineJ.add(torso);
  const legs = {}, knees = {}, ankles = {}, arms = {}, elbows = {}, fists = {}, splay = G.caste === 'brute' ? .34 : G.toad ? .30 : .18 + .10 * (tw - .8);
  const J = [{ o: pelvisIn, x: 0, y: 0, z: 0, adj: [1] }, { o: torso, x: 0, y: 0, z: 0, adj: [0, 6, 7] }, null, null, null, null, null, null, null, null];
  if (!G.wraith) J[0].adj = [1, 2, 3];
  const prims = [];
  [-1, 1].forEach((sd, i) => {
    const k = sd < 0 ? 'L' : 'R', asA = 1 + sd * G.asym * .8, asL = 1 + sd * G.asym * .5;
    /* láb: csípő -> térd -> boka */
    const hip = new T3.Group(); hip.position.set(sd * hx, .95, 0); g.add(hip); legs[k] = hip;
    const knee = new T3.Group(); knee.position.set(sd * .035, -.46, .015); hip.add(knee); knees[k] = knee;
    const ank = new T3.Group(); ank.position.set(0, -.44, -.01); knee.add(ank); ankles[k] = ank;
    /* kar: a tartó-csoport adja a nyugalmi terpesztést, az animáció a benne ülő pivotot forgatja */
    const hold = new T3.Group(); hold.position.set(sd * shX, shY, -.01); hold.rotation.z = sd * splay; torso.add(hold);
    const arm = new T3.Group(); hold.add(arm); arms[k] = arm;
    const elb = new T3.Group(); elb.position.set(0, -.46 * aL, 0); arm.add(elb); elbows[k] = elb;
    const fist = new T3.Group(); fist.position.set(0, -.44 * aL, .01); elb.add(fist); fists[k] = fist;
    const si = Math.sin(BIND_ARM) * sd, co = Math.cos(BIND_ARM), at = (t, z, u) => [sd * shX + si * t + sd * co * (u || 0), shY - co * t + Math.abs(si) * (u || 0), -.01 + (z || 0)];
    const ar = .132 * G.armThick * asA, e = .46 * aL, w = .90 * aL, q = at(e);
    J[6 + i] = { o: arm, x: sd * shX, y: shY, z: -.01, rz: sd * BIND_ARM, adj: [1, 8 + i] };
    J[8 + i] = { o: elb, x: q[0], y: q[1], z: q[2], rz: sd * BIND_ARM, adj: [6 + i] };
    const D = at(.05, 0, .035 * G.armThick);
    prims.push(vE(D[0], D[1], D[2], ar * 1.38, ar * 1.32, ar * 1.38, .12, 6 + i), vC(at(.05), at(e), ar * 1.12, ar * .86, .10, 6 + i), vC(at(e * .38, ar * .34), at(e * .72, ar * .30), ar * .80, ar * .66, .07, 6 + i),
      vC(at(e), at(w), ar * .92, ar * .70, .06, 8 + i), vC(at(e + .07 * aL, ar * .10, ar * .12), at(e + .20 * aL, .02), ar * 1.10, ar * .86, .08, 8 + i));
    if (G.wraith) return;
    const lr = .150 * G.legThick * asL, X0 = sd * hx, X1 = X0 + sd * .035;
    J[2 + i] = { o: hip, x: X0, y: .95, z: 0, adj: [0, 4 + i] };
    J[4 + i] = { o: knee, x: X1, y: .49, z: .015, adj: [2 + i] };
    prims.push(vC([X0 + sd * .01, .93, -.01], [X1, .49, .015], lr * 1.34, lr * .92, .07, 2 + i), vE(X0 + sd * .02, .76, .05, lr * .95, .17, lr * .95, .08, 2 + i),
      vC([X1, .49, .015], [X1, .07, .005], lr * .86, lr * .66, .06, 4 + i), vE(X1 + sd * .01, .345, -.045, lr * .82, .13, lr * .82, .07, 4 + i), vE(X1, .495, .055, lr * .66, .075, lr * .56, .05, 4 + i));
  });
  /* törzs: medence, has, mellkas, mellizom, csuklya-izom, púp, nyak */
  const bl = G.belly, wr = G.wraith;
  if (wr) prims.push(vE(0, 1.30, 0, .17, .34, .13, .12, 1), vE(0, 1.74, -.02, .28 * sw, .26, .19, .14, 1), vC([0, 1.90, -.04], [0, 2.42 + G.neckLen, .10], .13, .10, .10, 1));
  else prims.push(vE(0, 1.01, -.01, .325 * tw, .21, .27, .10, 0), vE(0, 1.27, .03 + .05 * bl, .335 * tw * (.75 + .25 * bl), .30, .225 + .09 * bl, .14, 1), vE(0, 1.70, -.02, .40 * sw, .30, .29 + .02 * bl, .16, 1),
    vE(0, 1.96 + G.hunch * .5, -.13, .38 * sw, .17 + G.hunch, .22, .14, 1), vE(0, 1.55, -.17, .30 * sw, .36, .17, .12, 1),
    vC([0, 1.92, -.04], [0, 2.42 + G.neckLen, .02 + hz * .7], .185 * (.7 + .3 * sw), .165 * (.75 + .25 * sw), .10, 1));
  [-1, 1].forEach(s => { if (wr) { prims.push(vC([s * .10, 2.00, -.05], [s * (shX - .05), 1.95, -.04], .09, .085, .10, 1)); return; } prims.push(vE(s * .185 * sw, 1.765, .17, .185 * sw, .125, .125, .07, 1, [.12, 0, s * -.12]), vC([s * .12, 2.06, -.06], [s * (shX - .06), 1.99, -.05], .12, .12 * (.6 + .4 * G.armThick), .12, 1));
    prims.push(vE(s * .15 * tw, 1.0, -.15, .17 * tw, .15, .14, .07, 0)); });
  if (G.toad) prims.push(vE(0, 2.03, .20, .24, .17, .17, .12, 1));   // torok-zacskó
  const jj = wr ? [J[0], J[1], null, null, null, null, J[6], J[7], J[8], J[9]] : J;
  const S = sculpt(prims, G.caste === 'brute' ? .076 : .066, sb), C = new Float32Array(S.n * 3), gl = G.pattern === 'gloves' ? 1 : .20;
  for (let q = 0; q < S.n; q++) {
    const d = q * 3, x = S.P[d], y = S.P[d + 1], z = S.P[d + 2], nx = S.N[d], ny = S.N[d + 1], nz = S.N[d + 2], ax = Math.abs(x);
    const inT = ss(shX * 1.02, shX * .78, ax), bel = wr ? 0 : inT * ss(.05, .6, nz) * ss(.40 * tw + .06, .16 * tw, ax) * ss(.92, 1.08, y) * ss(1.92, 1.70, y);
    const armT = (ax - shX) / (Math.sin(BIND_ARM) * .9 * aL), lim = Math.max(ss(.42, .95, armT) * (1 - inT), y < .8 ? ss(.62, .16, y) : 0);
    const kn = y < .7 ? ss(.13, .03, Math.hypot(y - .50, (z - .12) * .8)) * .5 : 0, el = armT > .2 ? ss(.12, .03, Math.abs(armT - .51)) * ss(0, -.6, nz) * .5 : 0;
    const c = paint(x, y, z, nx, ny, nz, S.ao(q, .10), bel, Math.max(kn, el, G.toad ? inT * ss(1.88, 2.0, y) * ss(.2, .7, nz) * .55 : 0), lim * gl);
    C[d] = c[0]; C[d + 1] = c[1]; C[d + 2] = c[2];
  }
  yield;
  const real = [], idx = []; jj.forEach((a, i) => { if (a) { idx[i] = real.length; real.push(a); } });
  for (const a of real) a.adj = a.adj.map(b => idx[b]).filter(b => b !== undefined); for (const p of prims) p.b = idx[p.b];
  skinSlices(S, prims, real, C, bodySkin, .15);
  /* a törzs felülete egy magasságon/irányban: öv, szíj, tüske, kristály erre fekszik rá (ang 0 = elöl) */
  X.surf = (y, ang, lim, zc) => { const s = Math.sin(ang), c = Math.cos(ang); zc = zc || 0; let r = .04; const m = lim || 1.1; while (r < m && S.smp(s * r, y, zc + c * r) < 0) r += .03; r -= .03; for (let k = 0; k < 4; k++) { const h = .03 / Math.pow(2, k + 1); if (S.smp(s * (r + h), y, zc + c * (r + h)) < 0) r += h; } return [s * r, y, zc + c * r]; };

  yield;
  /* kéz + láb */
  const hs = G.hand * (.75 + .25 * G.armThick), hook = G.wounds.indexOf('hookArm') >= 0;
  const armRig = { R: .13, L: .13 }, haftR = (HAFT_R[G.weapon] || .04) * weaponScale(G);
  [-1, 1].forEach(sd => { const k = sd < 0 ? 'L' : 'R', grip = GP.grips(G, sd);
    if (hook && sd < 0) { K.at(fists[k], prop).lathe([[0, .05], [.13, .05, mul3(lea, .6)], [.14, -.10, lea], [.10, -.16, mul3(lea, .5)], [0, -.17]], 10, lea); K.at(fists[k], metal).horn([[0, -.14, 0], [0, -.30, 0], [0, -.42, .08], [0, -.38, .20], [0, -.27, .20]], .042, 7, X.iron0, X.iron1, { n: 12 }); }
    else if (grip) armRig[k] = gripHand(K, X, fists[k], sd, hs, sd < 0 && G.weapon === 'trunk' ? haftR * .78 : haftR, .092 * G.armThick * (1 + sd * G.asym * .8), gl);
    else { const H = handSculpt('open'), s = hs * 1.04, pv = [0, 0, 0];
      fists[k].add(new T3.Mesh(partGeo(H, sd, s, pv, (x, y, z, nx, ny, nz, ao) => paint(x + 7, y, z, nx, ny, nz, ao, 0, ss(-.16, -.36, y) * .5, gl * .9)), bodySkin));
      K.at(fists[k], prop); const cs = .032 * s; for (const [a, b] of H.tips) K.horn([[(a[0]) * s * sd, a[1] * s, a[2] * s], [(a[0] + b[0] * .06) * s * sd, (a[1] + b[1] * .07) * s, a[2] * s], [(a[0] + b[0] * .10) * s * sd, (a[1] + b[1] * .15) * s, (a[2] + .01) * s]], cs, 6, X.horn0, X.horn1, { n: 4 }); }
    if (wr) return;
    const F = footSculpt(G.toad ? 'toad' : 'std'), fs = 1.02 + .32 * (G.legThick - .8);
    ankles[k].add(new T3.Mesh(partGeo(F, sd, fs, [0, SOLE, 0], (x, y, z, nx, ny, nz, ao) => paint(x + 3, y, z, nx, ny, nz, ao, 0, ss(.18, .30, z) * .4, gl * .9)), bodySkin));
    K.at(ankles[k], prop); for (const [a, b] of F.tips) { const p = [a[0] * fs * sd, (a[1] - SOLE) * fs + SOLE, a[2] * fs]; K.horn([p, [p[0] + b[0] * .05 * sd, p[1] - .004, p[2] + .05], [p[0] + b[0] * .08 * sd, p[1] - .035, p[2] + .09]], .034, 6, X.horn0, X.horn1, { n: 4 }); }
  });
  if (wr) { legs.L.visible = legs.R.visible = false; }

  yield;
  /* ------------------------------------------------------------------ FEJ -- */
  const head = new T3.Group(); head.position.set(0, 2.50 + G.neckLen, .05 + hz); head.scale.setScalar(G.headScale); torso.add(head);
  const jaw = new T3.Group(); head.add(jaw);
  const eyeList = wr ? buildWraithHead(head, jaw, X) : yield* buildHead(head, jaw, X);
  const eye = new T3.Mesh(eyeGeo(eyeList), eyeM); head.add(eye); enableBloom(eye);

  yield;
  /* ------------------------------------------------- KELLÉKEK, FEGYVER ---- */
  const rig = { armRig, g, torso, pelvis: pelvisIn, head, jaw, arms, elbows, fists, legs, knees, ankles, tw, sw, shX, shY, aL, hx };
  if (wr) buildCloak(rig, X); else { addCrest(rig, X); addWear(rig, X); }
  addGear(rig, X); addGrowths(rig, X); addWounds(rig, X);
  yield;
  const weapon = addWeapon(rig, X);
  if (P) addElementLayer(rig, X, P);
  const tierFx = addTier(rig, X);
  K.flush();
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  /* póz: 'bind' = a szobrászás póza (az összevonás ebben köti a csúcsokat a csontokhoz), 'rest' = nyugalmi */
  const pose = (k) => { const b = k === 'bind'; spineJ.rotation.set(b ? 0 : G.lean, 0, 0); [-1, 1].forEach(sd => { const n = sd < 0 ? 'L' : 'R'; arms[n].rotation.set(b ? 0 : .34, 0, b ? sd * (BIND_ARM - splay) : 0); elbows[n].rotation.set(b ? 0 : -.42, 0, 0); }); };
  pose('rest');
  g.scale.setScalar(G.scale); const sc = G.scale;

  return {
    g, legs, knees, ankles, arms, elbows, fists, head, jaw, eyes: [eye], weapon, tierFx, pose, armRig, chain: weapon && weapon.userData.chain || null,
    torso: spineJ, pelvis: pelvisJ, torsoIn: torso,
    bodySkin, eyeMat: eyeM, _mats: perMat,
    genome: G, scale: sc,
    bodyR: .80 * sc, bodyCY: 1.45 * sc, headCY: (2.50 + G.neckLen) * sc, headR: .46 * G.headScale * sc,
    stuckArrows: [],
    /* rugó-állapotok a másodlagos mozgáshoz (anim.secondary hajtja) */
    _spr: { hy: { x: 0, v: 0 }, hx: { x: 0, v: 0 }, jaw: { x: 0, v: 0 }, wz: { x: 0, v: 0 }, gut: { x: 0, v: 0 } },
  };
}
