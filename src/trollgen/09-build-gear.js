/* ------------------------------------------------------------- RUHA --------
   Minden a test valódi felületére fekszik (X.surf), ezért öv, szíj, bunda nem lebeg és nem metsz bele. */
/* KIAD: addWear, addGear, addCrest, addGrowths, addWeapon, addWounds, makeStubArrow, addElementLayer, addTier, buildCloak */
function ringPts(X, y, n, off, tilt) { const p = []; for (let i = 0; i < n; i++) { const a = i / n * 6.28319, q = X.surf(y + (tilt || 0) * Math.cos(a), a, .95), r = Math.hypot(q[0], q[2]) || 1; p.push([q[0] * (1 + off / r), q[1], q[2] * (1 + off / r)]); } return p; }
function addWear(rig, X) {
  const G = X.G, K = X.K, R = X.R, y0 = 1.075, lea = X.lea, d = X.dye, n = 28, base = ringPts(X, y0, n, .0, .03);
  const at = (u, off) => { const f = ((u % 1) + 1) % 1 * n, i = f | 0, t = f - i, a = base[i], b = base[(i + 1) % n], x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, r = Math.hypot(x, z) || 1; return [x * (1 + off / r), a[1] + (b[1] - a[1]) * t, z * (1 + off / r)]; };
  if (G.wear === 'none') return;
  K.at(rig.pelvis, X.prop);
  const sd = R.range(0, 50), brute = G.caste === 'brute';
  if (G.wear === 'kilt') {   // rongyos szoknya: két réteg, az alsó sötétebb
    for (const L of [[.40, .035, .55, 9], [.27, .055, 1, 7]]) K.sheet(56, 5, (u, v) => { const p = at(u, L[1] + v * .10), fr = Math.abs(((u * L[3] * 2 + sd) % 2) - 1), tear = .55 + .45 * ss(.0, .35, fr) + .12 * (n3(u * 40, sd, 2) - .5), w = .018 * Math.sin(u * 75 + sd) * v, r = Math.hypot(p[0], p[2]) || 1; return [p[0] * (1 + w / r), p[1] - v * L[0] * tear * (brute ? .95 : 1), p[2] * (1 + w / r)]; },
      (u, v, s) => { const f = .5 + .5 * Math.sin(u * 75 + sd), c = mul3(L[2] < 1 ? lea : d, (.55 + .5 * f) * (s > 0 ? 1 : .4) * (.65 + .4 * v)); return v > .75 ? mix3(c, mul3(lea, .5), .55) : c; }, .022);
  } else {   // elöl-hátul lógó kötény + csípőre tekert szőrme
    for (const s of [0, .5]) K.sheet(8, 7, (u, v) => { const p = at(s + (u - .5) * .20 * (1 - v * .25), .035), m = Math.sin(u * 9 + sd) * .012 * v, sg = s ? -1 : 1, jag = v > .9 ? .05 * Math.sin(u * 21 + sd) : 0; return [p[0] * (1 - v * .12), p[1] - v * (.46 - .12 * s) - jag, p[2] + sg * (v * .055 + m)]; },
      (u, v, sg) => { const e = Math.abs(u * 2 - 1), c = mul3(d, (sg > 0 ? 1 : .45) * (.75 + .3 * Math.sin(u * 9 + sd) * v)); return e > .74 || v > .88 ? mul3(X.gold, .75) : c; }, .02);
    for (let i = 0; i < 26; i++) { const p = at(i / 26, .02), r = Math.hypot(p[0], p[2]); K.tuft(p[0], p[1] - .01, p[2], p[0] / r * .55, -.75, p[2] / r * .55, .15 + .04 * (i % 3), .055, mul3(X.hair0, 1), X.hair1, .2); }
  }
  const belt = base.map(p => { const r = Math.hypot(p[0], p[2]); return [p[0] * (1 + .03 / r), p[1] + .01, p[2] * (1 + .03 / r)]; });
  K.tube(belt, brute ? .075 : .058, 8, (t, a) => mul3(lea, .75 + .45 * Math.abs(Math.cos(a))), { closed: true, up: [0, 1, 0], flat: .42 });
  const f = at(0, .068), bk = brute ? 1.5 : 1;   // csat
  K.at(rig.pelvis, X.metal); const ps = []; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, q = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); ps.push([f[0] + Math.cos(a) / q * .062 * bk, f[1] + .01 + Math.sin(a) / q * .062 * bk, f[2] + .01]); } K.tube(ps, .016 * bk, 6, X.gold, { closed: true, up: [0, 0, 1] });
  for (let i = 0; i < 9; i++) { const p = at(.12 + i * .095, .058); K.ball(p[0], p[1] + .01, p[2], .018, .018, .018, X.iron1, 6); }
  if (G.gear.indexOf('trophy') < 0) { const p = at(.17, .075); K.at(rig.pelvis, X.prop).ball(p[0], p[1] - .10, p[2], .075, .085, .055, (a, b) => mul3(lea, .7 + .5 * Math.max(0, b)), 9).tube([[p[0] - .055, p[1] - .045, p[2] + .045], [p[0], p[1] - .06, p[2] + .06], [p[0] + .055, p[1] - .045, p[2] + .035]], .016, 5, mul3(lea, .5)); }
}
function skull(K, x, y, z, ry, s, c0, c1) {   // kis koponya-trófea
  K.xf(x, y, z, .15, ry, 0, s); K.ball(0, .02, 0, .10, .095, .11, (a, b, c) => mix3(c0, c1, .5 + .5 * b), 10).ball(0, -.075, .055, .058, .045, .055, (a, b) => mix3(c0, c1, .3 + .4 * b), 8);
  const dk = [.01, .008, .008]; for (const q of [-1, 1]) { K.ball(q * .042, .01, .088, .030, .032, .022, dk, 7); K.horn([[q * .075, .07, 0], [q * .13, .10, .01], [q * .15, .17, .01]], .02, 5, c0, c1, { n: 4 }); } K.ball(0, -.035, .10, .012, .018, .012, dk, 5); K.xf();
}
function strapPts(X, y0, y1, a0, off, n) { const p = []; for (let i = 0; i < n; i++) { const a = i / n * 6.28319, y = (y0 + y1) / 2 + (y1 - y0) / 2 * Math.sin(a - a0), q = X.surf(y, a, .50 * X.G.shoulderW), r = Math.hypot(q[0], q[2]) || 1; p.push([q[0] * (1 + off / r), y, q[2] * (1 + off / r)]); } return p; }

/* ------------------------------------------------------------- FELSZERELÉS -- */
function addGear(rig, X) {
  const G = X.G, K = X.K, R = X.R, th = .132 * G.armThick, lea = X.lea, b0 = X.bone0, b1 = X.bone1, i0 = X.iron0, i1 = X.iron1, aL = rig.aL;
  for (const item of G.gear) {
    if (item === 'pauldron' || item === 'spikePauldron') {
      const two = item === 'spikePauldron' && G.caste === 'brute';
      for (const s of two ? [-1, 1] : [R.chance(.5) ? 1 : -1]) { const o = rig.arms[s < 0 ? 'L' : 'R'], rr = th * 1.72, iron = item === 'spikePauldron';
        for (let k = 2; k >= 0; k--) { K.at(o, iron ? X.metal : X.prop).xf(s * .03, .035 - k * .085, .0, 0, 0, -s * (.42 + k * .16)); const r = rr * (1 + k * .02);
          K.sheet(14, 5, (u, v) => { const a = u * 6.283, q = (.16 + v * 1.12), e = 1 + (v > .99 ? .05 : 0); return [Math.cos(a) * Math.sin(q) * r * e, Math.cos(q) * r * .92, -Math.sin(a) * Math.sin(q) * r * e]; }, (u, v, f) => { const m = f > 0 ? 1 : .35; return iron ? mul3(mix3(i0, i1, .25 + .6 * (1 - v)), v > .85 ? m * 1.25 : m * .85) : mul3(mix3(X.wood0, X.wood1, .5 + .5 * Math.sin(u * 60 + v * 4)), v > .85 ? m * .5 : m * .9); }, .03); }
        K.at(o, X.prop); for (let i = 0; i < 3; i++) { const q = -.5 + i * .5, h = iron ? .20 : .13; K.horn([[s * .05, .03 + rr * .80, q * rr], [s * (.07 + h * .3), .03 + rr * .85 + h * .6, q * rr * 1.2], [s * (.07 + h * .45), .03 + rr * .8 + h * 1.15, q * rr * 1.3]], .042, 7, X.horn0, X.horn1, { n: 5 }); } K.xf(); }
      if (!two && G.gear.indexOf('bandolier') < 0) K.at(rig.torso, X.prop).tube(strapPts(X, 1.42, 1.96, R.chance(.5) ? 1.5 : -1.5, .012, 34), .042, 6, (t, a) => mul3(lea, .7 + .4 * Math.abs(Math.cos(a))), { closed: true, up: [0, 1, 0], flat: .4 });
    } else if (item === 'bracers') { const iron = G.leather === 1;
      for (const k of ['L', 'R']) { const r0 = th * 1.16, r1 = th * .92; K.at(rig.elbows[k], iron ? X.metal : X.prop).lathe([[r0 * .9, -.12 * aL], [r0 * 1.14, -.125 * aL], [r0 * 1.12, -.15 * aL], [r0 * 1.02, -.16 * aL], [r1 * 1.06, -.34 * aL], [r1 * 1.18, -.35 * aL], [r1 * 1.18, -.38 * aL], [r1 * .85, -.385 * aL]].map((p, i) => [p[0], p[1], iron ? mix3(i0, i1, i % 3 ? .3 : .9) : mul3(lea, i > 1 && i < 5 ? 1 : .55)]), 12, lea);
        if (iron || G.caste === 'brute') { K.at(rig.elbows[k], X.prop); const s = k === 'L' ? -1 : 1; for (let i = 0; i < 3; i++) K.horn([[s * r0 * .9, (-.17 - i * .075) * aL, 0], [s * (r0 + .05), (-.17 - i * .075) * aL + .01, 0], [s * (r0 + .11), (-.16 - i * .075) * aL + .02, 0]], .026, 6, b0, b1, { n: 3 }); }
        else { K.at(rig.elbows[k], X.prop); for (let i = 0; i < 3; i++) K.tube(ringLoc(0, (-.19 - i * .055) * aL, .0, r0 * (1.06 - i * .045), 12), .011, 5, X.rope, { closed: true, up: [0, 1, 0] }); } }
    } else if (item === 'necklace') { const n = 13; K.at(rig.torso, X.prop); const pts = []; for (let i = 0; i < n; i++) { const a = -1.25 + 2.5 * i / (n - 1), y = 1.93 - .20 * Math.cos(a) * (.7 + .3 * G.shoulderW), q = X.surf(y, a, .55 * G.shoulderW), r = Math.hypot(q[0], q[2]); pts.push([q[0] * (1 + .02 / r), y, q[2] * (1 + .02 / r)]); }
      K.tube(pts, .012, 5, mul3(lea, .5)); pts.forEach((p, i) => { if (i < 1 || i > n - 2) return; if (i % 2) K.horn([[p[0], p[1], p[2] + .01], [p[0], p[1] - .06, p[2] + .035], [p[0], p[1] - .115 - (i === (n >> 1) ? .05 : 0), p[2] + .025]], .026, 6, b0, b1, { n: 4 }); else K.ball(p[0], p[1] - .012, p[2] + .012, .026, .026, .026, G.runes ? glow3(G.glow, .5) : X.dye, 7); });
    } else if (item === 'armband') { const k = R.chance(.5) ? 'L' : 'R'; K.at(rig.arms[k], X.metal); for (const y of [-.25, -.305]) K.tube(ringLoc(0, y * aL, .02, th * 1.13, 14), .018, 6, X.gold, { closed: true, up: [0, 1, 0] });
    } else if (item === 'bandolier') { const p = strapPts(X, 1.12, 1.94, R.chance(.5) ? 1.5 : -1.5, .014, 36); K.at(rig.torso, X.prop).tube(p, .046, 6, (t, a) => mul3(lea, .7 + .45 * Math.abs(Math.cos(a))), { closed: true, up: [0, 1, 0], flat: .4 });
      p.forEach((q, i) => { if (q[2] < .08 || i % 2) return; const r = Math.hypot(q[0], q[2]); K.horn([[q[0] * (1 + .02 / r), q[1] + .045, q[2] * (1 + .03 / r)], [q[0] * (1 + .035 / r), q[1] - .01, q[2] * (1 + .045 / r)], [q[0] * (1 + .02 / r), q[1] - .10, q[2] * (1 + .03 / r)]], .024, 6, i % 4 ? i1 : X.dye, i % 4 ? i0 : mul3(X.dye, 1.6), { n: 4 }); });
    } else if (item === 'chain') { const p = strapPts(X, 1.20, 1.95, R.chance(.5) ? 1.4 : -1.4, .03, 26); K.at(rig.torso, X.metal); p.forEach((q, i) => { const a = i / 26 * 6.283; K.xf(q[0], q[1], q[2], i % 2 ? 1.2 : .2, a, 0); K.tube(ringLoc(0, 0, 0, .046, 8, true), .015, 5, mix3(i0, i1, .6), { closed: true, up: [0, 0, 1] }); }); K.xf();
    } else if (item === 'mantle') { K.at(rig.torso, X.prop); const f0 = X.hair0, f1 = mix3(X.hair1, b1, .25); for (let j = 0; j < 3; j++) for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283 + j * .16, y = 1.86 + j * .075, q = X.surf(y, a, .50 * G.shoulderW), r = Math.hypot(q[0], q[2]) || 1; K.tuft(q[0], y, q[2], q[0] / r * .85, -.42, q[2] / r * .85, .21 + .05 * ((i * 7 + j) % 3), .066, f0, f1, .7); }
      for (let i = 0; i < 5; i++) { const a = -.7 + i * .35, q = X.surf(1.80, a, .6), c = i % 2 ? X.dye : b1; K.sheet(3, 4, (u, v) => [q[0] * 1.06 + (u - .5) * .055 * Math.sin(3.14 * (v * .8 + .15)), q[1] - v * .26, q[2] + .07 + v * .04], (u, v) => mul3(Math.abs(u - .5) < .1 ? b1 : c, v > .7 ? .35 : 1), .008); }
    } else if (item === 'scarf') { const p = []; for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283, q = X.surf(1.99 + .02 * Math.cos(a), a, .32 * G.shoulderW), r = Math.hypot(q[0], q[2]) || 1; p.push([q[0] * (1 + .03 / r), q[1] - .04 * Math.cos(a), q[2] * (1 + .03 / r)]); }
      K.at(rig.torso, X.prop).tube(p, t => .075 + .012 * Math.sin(t * 50), 8, (t, a) => mul3(X.dye, .7 + .35 * Math.cos(a) + .15 * Math.sin(t * 50)), { closed: true, up: [0, 1, 0], flat: .8 });
      const s = R.chance(.5) ? 1 : -1; for (const k of [0, 1]) K.sheet(4, 9, (u, v) => [s * (.10 + k * .05) + (u - .5) * (.13 - .03 * v), 1.97 - v * (.42 + k * .10), -.17 - .07 * Math.sin(v * 2.2) - v * .13 + .025 * Math.sin(v * 9 + k * 2 + u * 2)], (u, v) => mul3(v > .86 && v < .93 ? b1 : X.dye, .75 + .3 * Math.sin(v * 9 + k * 2)), .014);
    } else if (item === 'hood') { const f = G.face, c0 = mul3(X.dye, .35), c1 = X.dye; K.at(rig.head, X.prop).sheet(16, 8, (u, v) => { const a = (u - .5) * 4.6, r = (.30 + .07 * Math.sin(Math.min(1, v * 1.5) * 1.57)) * f.cw, z = .19 - v * .62, dr = ss(.55, 1, v) * .24, w = 1 + .05 * n3(u * 8, v * 4, G.pal); return [Math.sin(a) * r * w, .05 + Math.cos(a) * r * 1.13 * f.ch * w - dr * (.5 + .5 * Math.cos(a)), z]; }, (u, v, s) => s > 0 ? mul3(v < .08 ? mix3(c1, b1, .4) : c1, .7 + .35 * Math.sin(u * 18 + v * 5) * v + .1) : c0, .028);
    } else if (item === 'greaves') { for (const k of ['L', 'R']) { const r = .150 * G.legThick; K.at(rig.knees[k], X.prop); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, c = Math.cos(a), s = Math.sin(a); K.tuft(c * r * .82, -.16, s * r * .82, c * .45, -.85, s * .45, .17 + .03 * (i % 3), .055, X.hair0, X.hair1, .1); } K.tube(ringLoc(0, -.165, 0, r * .92, 12), .022, 6, mul3(lea, .8), { closed: true, up: [0, 1, 0] }); }
    } else if (item === 'trophy') { const s = R.chance(.5) ? 1 : -1, q = X.surf(1.06, s * .5, .9), r = Math.hypot(q[0], q[2]); K.at(rig.pelvis, X.prop); skull(K, q[0] * (1 + .10 / r), .96, q[2] * (1 + .10 / r), s * .5, G.caste === 'brute' ? 1.35 : 1.05, b0, b1); if (G.caste === 'brute') { const q2 = X.surf(1.06, 0, .9); skull(K, 0, .94, q2[2] + .13, 0, 1.6, b0, b1); }
    } else if (item === 'jars') { K.at(rig.pelvis, X.prop); for (const s of [-1, 1]) { const q = X.surf(1.05, s * 1.05, .9), r = Math.hypot(q[0], q[2]), x = q[0] * (1 + .09 / r), z = q[2] * (1 + .09 / r), c = glow3(G.toad ? 0x9dff3a : G.glow, .8); K.xf(x, .90, z); K.lathe([[0, -.075, c], [.055, -.065, c], [.062, .0, c], [.045, .045, c], [.034, .055, X.wood1], [.040, .09, X.wood1], [0, .095, X.wood1]], 9, c); K.xf(); }
    }
  }
}
function ringLoc(x, y, z, r, n, vert) { const p = []; for (let i = 0; i < n; i++) { const a = i / n * 6.28319; p.push(vert ? [x + Math.cos(a) * r, y + Math.sin(a) * r, z] : [x + Math.cos(a) * r, y, z + Math.sin(a) * r]); } return p; }

/* ------------------------------------------------------------------ TARAJ -- */
function addCrest(rig, X) {
  const G = X.G, K = X.K, R = X.R, sw = G.shoulderW, back = (y, a) => X.surf(y, Math.PI + (a || 0), .7);
  if (G.crest === 'none') return;
  K.at(rig.torso, X.prop);
  if (G.crest === 'spines') { const n = 7; for (let i = 0; i < n; i++) { const t = i / (n - 1), q = back(1.22 + t * .80), h = .13 + .17 * Math.sin(t * 2.7 + .25); K.horn([[0, q[1], q[2] + .03], [0, q[1] + h * .35, q[2] - h * .7], [0, q[1] + h * .95, q[2] - h * .95]], .058, 7, X.horn0, X.horn1, { n: 6 }); } }
  else if (G.crest === 'fin') { const c0 = LIN(G.accent), c1 = LIN(G.skinDeep); K.at(rig.torso, X.skin).sheet(18, 4, (u, v) => { const q = back(1.16 + u * .90), h = (.10 + .24 * Math.sin(u * 3.0 + .1)) * (1 - .22 * Math.abs(Math.sin(u * 18.8))); return [.02 * Math.sin(u * 9) * v, q[1] + v * h * .55, q[2] + .03 - v * h]; }, (u, v) => mix3(mul3(c0, .7 + .5 * Math.abs(Math.cos(u * 18.8))), c1, 1 - v), .035); }
  else if (G.crest === 'plates') { const c0 = mix3(X.rock0, LIN(G.skinDeep), .45), c1 = mix3(X.rock1, LIN(G.skin), .3), col = (x, y) => y > .55 && G.moss > .3 ? X.moss1 : mix3(c0, c1, ss(-.5, .8, y)); for (let i = 0; i < 5; i++) { const q = back(1.32 + i * .17); K.rock(0, q[1] + .03, q[2] - .01, (.21 - Math.abs(i - 3) * .025) * sw * .8, .13, .12, col, i * 2.7 + G.pal, 1); } for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const q = back(1.50 + i * .19, s * .75); K.rock(q[0], q[1], q[2], .13 * sw * .8, .10, .09, col, i * 5.1 + s, 1); }
    for (const s of [-1, 1]) { K.at(rig.arms[s < 0 ? 'L' : 'R'], X.prop).rock(s * .06, .115 * G.armThick, -.02, .17 * G.armThick, .10 * G.armThick, .17 * G.armThick, col, s * 4 + 9, 1); } }
  else if (G.crest === 'crystals') { const gc = LIN(G.glow), c0 = mul3(gc, .22), c1 = [1 + gc[0] * .75, 1 + gc[1] * .75, 1 + gc[2] * .75]; for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1, y = 1.40 + (i / 8) * .58, q = back(y, s * R.range(.05, .95)), r = Math.hypot(q[0], q[2]) || 1; K.gem([q[0] * .9, y, q[2] * .9], [q[0] / r * .75 + R.range(-.2, .2), .75, q[2] / r * .8], R.range(.22, .46) * (i > 5 ? 1.15 : .9), R.range(.055, .085), c0, c1, 6); }
    for (const s of [-1, 1]) { K.at(rig.arms[s < 0 ? 'L' : 'R'], X.prop); for (let i = 0; i < 3; i++) K.gem([s * .05, .08, -.06 + i * .06], [s * (.5 + i * .1), .9, -.5 + i * .45], .30 + .14 * (i % 2), .072, c0, c1, 6); K.at(rig.elbows[s < 0 ? 'L' : 'R'], X.prop); for (let i = 0; i < 2; i++) K.gem([s * .05, -.12 - i * .13, -.05], [s * .5, .35, -.7], .17, .04, c0, c1, 5); } }
  else if (G.crest === 'shrooms') { for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, y = 1.62 + (i / 5) * .36, q = back(y, s * R.range(.2, 1.2)), r = Math.hypot(q[0], q[2]) || 1; shroom(K, q[0] * .97, y - .01, q[2] * .97, q[0] / r * .5, q[2] / r * .5, R.range(.7, 1.35), [LIN(0x8a2a24), LIN(0xe0604a)], LIN(0xf6ead0)); } }
}
function shroom(K, x, y, z, lx, lz, s, cap, stem, g) {
  K.xf(x, y, z, lz * .8, 0, -lx * .8, s); K.lathe([[.034, -.02], [.026, .07], [.030, .13]], 7, stem);
  K.lathe([[.030, .125, mul3(stem, .6)], [.105, .118, mul3(stem, .8)], [.118, .135, cap[1]], [.100, .180, g || cap[1]], [.055, .212, cap[0]], [0, .222, cap[0]]], 11, cap[1]);
  if (!g) for (let i = 0; i < 5; i++) { const a = i * 1.31, r = i ? .078 : .02; K.ball(Math.cos(a) * r, i ? .188 : .222, Math.sin(a) * r, .014, .009, .014, stem, 5); } K.xf();
}

/* ------------------------------------------------------------- NÖVEDÉKEK -- */
function addGrowths(rig, X) {
  const G = X.G, K = X.K, R = X.R, sw = G.shoulderW;
  for (const kind of G.growths) {
    K.at(rig.torso, X.prop);
    if (kind === 'glowShroom') { const g = 0x5fdcff; for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1, y = R.range(1.75, 1.98), q = X.surf(y, s * R.range(1.7, 2.7), .5 * sw), r = Math.hypot(q[0], q[2]) || 1; shroom(K, q[0] * .97, y, q[2] * .97, q[0] / r * .5, q[2] / r * .5, R.range(.8, 1.5), [glow3(g, .30), glow3(g, .10)], LIN(0x9fc8d0), glow3(g, .18)); } }
    else if (kind === 'pustule') { const c0 = LIN(G.skinDeep), c1 = glow3(G.el ? G.glow : 0xd8f03a, .75); for (let i = 0; i < 13; i++) { const a = Math.PI + R.range(-1.5, 1.5), y = R.range(1.25, 1.98), q = X.surf(y, a, .62 * sw), rr = R.range(.03, .085), r = Math.hypot(q[0], q[2]) || 1, nx = q[0] / r, nz = q[2] / r; K.at(rig.torso, X.skin).ball(q[0], y, q[2], rr, rr, rr, (x, yy, z) => { const h = x * nx + z * nz + yy * .3; return mix3(c0, c1, ss(.45, .95, h)); }, 9); } }
    else if (kind === 'crystal' && G.crest !== 'crystals') { const gc = LIN(G.glow), c0 = mul3(gc, .2), c1 = [1 + gc[0] * .5, 1 + gc[1] * .5, 1 + gc[2] * .5]; for (let i = 0; i < 5; i++) { const s = i % 2 ? 1 : -1, q = X.surf(1.80 + i * .03, Math.PI + s * R.range(.3, .8), .6); K.gem([q[0] * .92, q[1], q[2] * .92], [q[0], .8, q[2]], R.range(.18, .32), .055, c0, c1, 6); } }
    else if (kind === 'vine') { const s = R.chance(.5) ? 1 : -1, c = LIN(0x4a6a2a), l = LIN(0x8cc44a), p = []; for (let i = 0; i <= 16; i++) { const t = i / 16, a = s * (2.5 - t * 4.2), y = 1.95 - t * .75, q = X.surf(y, a, .48 * sw), r = Math.hypot(q[0], q[2]) || 1; p.push([q[0] * (1 + .012 / r), y, q[2] * (1 + .012 / r)]); } K.tube(p, .017, 5, c); p.forEach((q, i) => { if (i % 2) return; const r = Math.hypot(q[0], q[2]) || 1, d = i % 4 ? 1 : -1; K.sheet(2, 3, (u, v) => [q[0] * (1 + .03 / r) + (u - .5) * .07 * Math.sin(3.1 * Math.min(1, v + .1)), q[1] + d * v * .085, q[2] * (1 + .03 / r) + q[2] / r * v * .03], (u, v) => mul3(l, .55 + .5 * v), .006); }); }
    else if (kind === 'shelf') { const c = [LIN(0x7a4a28), LIN(0xe0a860), LIN(0xf6e4c0)], s = R.chance(.5) ? 1 : -1; for (let i = 0; i < 4; i++) { const a = s * (1.8 + .12 * i), y = 1.55 + i * .11, q = X.surf(y, a, .5 * sw), w = .12 - .015 * i, r = Math.hypot(q[0], q[2]) || 1, nx = q[0] / r, nz = q[2] / r; K.sheet(8, 3, (u, v) => { const b = (u - .5) * 3.0, e = w * v; return [q[0] * .97 + nx * Math.cos(b) * e - nz * Math.sin(b) * e, y + .02 * v * v, q[2] * .97 + nz * Math.cos(b) * e + nx * Math.sin(b) * e]; }, (u, v) => v > .9 ? c[2] : mix3(c[0], c[1], v), .035); } }
  }
  if (G.moss > .55 && !G.wraith) { K.at(rig.torso, X.prop); for (let i = 0; i < 14; i++) { const s = i % 2 ? 1 : -1, y = R.range(1.93, 2.06), q = X.surf(y, Math.PI + s * R.range(.2, 1.7), .5 * sw), r = Math.hypot(q[0], q[2]) || 1; K.tuft(q[0] * .98, y, q[2] * .98, q[0] / r * .7, .25, q[2] / r * .7, R.range(.09, .16), .05, X.moss0, X.moss1, 1.6); } }
}

/* ---------------------------------------------------------------- FEGYVER -- */
function addWeapon(rig, X) {
  const G = X.G, kind = G.weapon; if (kind === 'none') return null;
  const K = X.K, R = X.R, W = new T3.Group(), wh = G.hand > 1.3 ? 1.12 : 1, w0 = X.wood0, w1 = X.wood1, i0 = X.iron0, i1 = X.iron1, b0 = X.bone0, b1 = X.bone1, big = weaponScale(G);
  /* a nyél pontosan az ujjak tengelyében fut: a fegyver és a marok közös kerete (GRIP_*, 12-grip-poses.js) */
  const mount = (o, L) => { o.position.set(0, GRIP_V[1] * L, GRIP_V[2] * L); o.rotation.set(GRIP_PHI, 0, 0); o.scale.setScalar(big); };
  mount(W, rig.armRig.R);
  const haft = (y0, y1, r0, r1, bend) => K.at(W, X.prop).tube(curve([[0, y0, 0], [bend || 0, y0 + (y1 - y0) * .35, 0], [-(bend || 0) * .6, y0 + (y1 - y0) * .7, 0], [0, y1, 0]], 12), t => (r0 + (r1 - r0) * t) * (1 + .05 * Math.sin(t * 30)), 8, (t, a) => mix3(w0, w1, .45 + .35 * Math.sin(a * 3 + t * 9) + .2 * Math.sin(t * 40)));
  const lash = (y, r, n, c) => { K.at(W, X.prop); for (let i = 0; i < (n || 3); i++) K.tube(ringLoc(0, y + i * .026, 0, r, 10), .015, 5, mul3(c || X.rope, .85 + .15 * (i % 2)), { closed: true, up: [0, 1, 0] }); };
  if (kind === 'club') {
    haft(-.30, .55, .042, .055, .012);
    K.tube(curve([[0, .38, 0], [.02, .62, 0], [0, .86, .01], [0, 1.00, 0]], 10), t => .058 + .125 * Math.pow(Math.sin(Math.min(1, t * .86 + .08) * 2.75), 1.2), 10, (t, a) => mix3(w0, w1, .5 + .4 * Math.sin(a * 4 + t * 7) - .2 * t)); lash(.36, .068, 4); lash(-.27, .052, 2, X.dye);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, y = .62 + (i % 3) * .12, r = .155; K.horn([[Math.cos(a) * r * .8, y, Math.sin(a) * r * .8], [Math.cos(a) * (r + .06), y + .015, Math.sin(a) * (r + .06)], [Math.cos(a) * (r + .13), y + .05, Math.sin(a) * (r + .13)]], .032, 6, b0, b1, { n: 3 }); }
    K.at(W, X.metal).lathe([[.150, .70, i0], [.182, .705, i1], [.182, .745, i1], [.150, .75, i0]], 12, i1);
  } else if (kind === 'maul') {
    haft(-.42, 1.05, .056, .062, .01); lash(.62, .085, 6); lash(-.30, .070, 3, X.dye);
    K.rock(0, .98, 0, .24, .27, .38, (x, y, z) => mix3(mix3(X.rock0, X.rock1, ss(-.7, .9, y + Math.abs(z) * .3)), X.moss0, G.moss > .3 ? ss(.35, .9, y) * .7 : 0), G.pal * 3 + 2, 2);
    K.at(W, X.metal); for (const z of [-.15, .15]) { const p = []; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; p.push([Math.cos(a) * .245, .98 + Math.sin(a) * .265, z]); } K.tube(p, .032, 6, mix3(i0, i1, .4), { closed: true, up: [0, 0, 1], flat: .5 }); }
    K.at(W, X.prop); for (const z of [-1, 1]) for (let i = 0; i < 3; i++) { const a = i * 2.09 + .5; K.horn([[Math.cos(a) * .10, .98 + Math.sin(a) * .11, z * .30], [Math.cos(a) * .13, .98 + Math.sin(a) * .14, z * .40], [Math.cos(a) * .14, .98 + Math.sin(a) * .16, z * .49]], .042, 6, b0, b1, { n: 3 }); }
  } else if (kind === 'daggers') {
    [[rig.fists.L, -1], [rig.fists.R, 1]].forEach(([f, s]) => { const d = new T3.Group(); mount(d, rig.armRig[s < 0 ? 'L' : 'R']); f.add(d);
      K.at(d, X.prop).tube([[0, -.13, 0], [0, .11, 0]], .030, 7, (t) => mul3(X.lea, .7 + .4 * Math.sin(t * 40))).ball(0, -.15, 0, .038, .034, .038, b1, 7);
      K.at(d, X.metal).ball(0, .125, 0, .078, .024, .036, X.gold, 8); blade(K, 0, .14, 0, .52, .058, .018, i0, i1, .10 * s); });
    return W;
  } else if (kind === 'spear') {
    haft(-.62, 1.10, .030, .028, .008); lash(.98, .038, 4); lash(-.10, .036, 5, X.dye);
    K.at(W, X.metal); blade(K, 0, 1.06, 0, .46, .092, .026, i0, i1, 0); K.at(W, X.prop); for (const s of [-1, 1]) K.horn([[s * .02, 1.07, 0], [s * .10, 1.10, 0], [s * .13, 1.20, 0]], .022, 5, b0, b1, { n: 4 });
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + .4; K.sheet(2, 4, (u, v) => [Math.cos(a) * (.035 + v * .05) + (u - .5) * .045 * Math.sin(3 * (v * .85 + .12)) * -Math.sin(a), .97 - v * .22, Math.sin(a) * (.035 + v * .05) + (u - .5) * .045 * Math.sin(3 * (v * .85 + .12)) * Math.cos(a)], (u, v) => v > .7 ? X.bone1 : X.dye, .005); }
  } else if (kind === 'axe') {
    haft(-.32, .92, .040, .048, .014); lash(.58, .062, 3); lash(-.26, .052, 3, X.dye);
    K.at(W, X.metal); const ax = (s, k) => K.sheet(10, 6, (u, v) => { const a = (u - .5) * 2.1, r = .05 + v * .30 * k, h = .11 + .20 * v * v * k; return [0, .76 + Math.sin(a) * h * 1.15, s * (.02 + r * (.62 + .38 * Math.cos(a)))]; }, (u, v) => v > .82 ? mul3(i1, 1) : mul3(mix3(i0, i1, .25 + .25 * n3(u * 7, v * 5, G.pal)), .85), .055 - .02 * k);
    ax(1, 1); if (G.caste === 'brute' || G.pal % 2) ax(-1, .95); else K.at(W, X.prop).horn([[0, .76, -.03], [0, .79, -.15], [0, .75, -.27]], .05, 7, b0, b1, { n: 5 });
    K.at(W, X.metal).lathe([[.05, .66, i0], [.072, .665, i1], [.072, .855, i1], [.05, .86, i0]], 10, i1).ball(0, .95, 0, .045, .05, .045, X.gold, 8);
  } else if (kind === 'staff') {
    const gc = LIN(G.glow), c0 = mul3(gc, .3), c1 = [1 + gc[0] * 1.5, 1 + gc[1] * 1.5, 1 + gc[2] * 1.5];
    haft(-1.0, .92, .036, .042, .03); lash(.30, .05, 4, X.dye); lash(-.22, .05, 3);
    for (let i = 0; i < 4; i++) { const a = i * 1.571 + .4, c = Math.cos(a), s = Math.sin(a); K.at(W, X.prop).horn([[c * .02, .84, s * .02], [c * .15, .98, s * .15], [c * .17, 1.17, s * .17], [c * .05, 1.34, s * .05]], .036, 6, w0, mul3(w1, 1.2), { n: 8 }); }
    const cr = new T3.Group(); cr.position.set(0, 1.12, 0); W.add(cr); W.userData.crystal = cr; K.at(cr, X.prop).gem([0, -.13, 0], [0, 1, 0], .30, .085, c1, c1, 6).gem([0, .04, 0], [0, -1, 0], .24, .08, c1, c1, 6); enableBloom(cr);
    const sp = new T3.Sprite(new T3.SpriteMaterial({ map: GLOW, color: G.glow, transparent: true, opacity: .55, depthWrite: false, blending: T3.AdditiveBlending })); sp.scale.setScalar(.75); cr.add(sp); enableBloom(sp);
    K.at(W, X.prop); for (const s of [-1, 1]) { K.tube([[s * .03, .80, .02], [s * .09, .70, .04], [s * .10, .56, .05]], .008, 4, X.rope).ball(s * .10, .54, .05, .025, .025, .025, X.dye, 6).sheet(2, 4, (u, v) => [s * .10 + (u - .5) * .055 * Math.sin(3 * (v * .85 + .12)), .52 - v * .20, .05 + v * .02], (u, v) => v > .65 ? mul3(X.dye, .4) : X.bone1, .005); } skull(K, 0, .74, .075, 0, .72, b0, b1);
  } else if (kind === 'flail') {
    haft(-.30, .42, .042, .048, .006); lash(-.24, .054, 3, X.dye); K.at(W, X.metal).lathe([[.04, .36, i0], [.062, .365, i1], [.062, .44, i1], [0, .45, i0]], 9, i1);
    const ch = new T3.Group(); ch.position.set(0, .45, 0); W.add(ch); W.userData.chain = ch; const cy = -.45; K.at(ch, X.metal);
    for (let i = 0; i < 6; i++) { K.xf(0, .47 + cy + i * .055, 0, 0, i % 2 ? 1.57 : 0, 0); K.tube(ringLoc(0, 0, 0, .034, 8, true), .012, 5, mix3(i0, i1, .7), { closed: true, up: [0, 0, 1] }); } K.xf();
    K.ball(0, .95 + cy, 0, .15, .15, .15, (x, y) => mix3(i0, i1, .3 + .3 * y), 12);  for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [.7, .7, 0], [-.7, .7, 0], [0, .7, .7], [0, .7, -.7], [.7, -.5, .5], [-.7, -.5, -.5]]) K.horn([[d[0] * .13, .95 + cy + d[1] * .13, d[2] * .13], [d[0] * .19, .95 + cy + d[1] * .19, d[2] * .19], [d[0] * .27, .95 + cy + d[1] * .27, d[2] * .27]], .034, 6, i0, mul3(i1, 1.1), { n: 3 });
  } else if (kind === 'trunk') {
    const c2 = LIN(0xe0b878); K.at(W, X.prop).tube(curve([[0, -.42, 0], [.02, .1, 0], [-.02, .65, .02], [0, 1.30, 0]], 12), t => .062 + .15 * Math.pow(t, 1.3) + .012 * Math.sin(t * 23), 11, (t, a) => t > .995 ? c2 : mix3(mul3(w0, .7), w1, .35 + .45 * Math.sin(a * 6 + t * 5)));
    K.lathe([[.215, 1.295, w0], [.17, 1.305, c2], [.10, 1.307, mul3(c2, .75)], [.05, 1.308, c2], [0, 1.309, mul3(c2, .7)]], 11, c2); for (let i = 0; i < 4; i++) { const a = i * 1.9, y = .55 + i * .19, r = .13 + i * .02; K.tube([[Math.cos(a) * r * .6, y, Math.sin(a) * r * .6], [Math.cos(a) * (r + .07), y + .06, Math.sin(a) * (r + .07)], [Math.cos(a) * (r + .13), y + .14, Math.sin(a) * (r + .13)]], t => .045 - .012 * t, 7, t => t > .98 ? c2 : w0); }
    for (let i = 0; i < 12; i++) { const a = i * 2.4, y = .6 + (i / 12) * .62; K.tuft(Math.cos(a) * .15, y, Math.sin(a) * .15, Math.cos(a) * .8, .3, Math.sin(a) * .8, .11, .05, X.moss0, X.moss1, 1.4); } K.at(W, X.metal); for (const y of [.42, .98]) K.lathe([[.10 + y * .10, y, i0], [.125 + y * .105, y + .005, i1], [.128 + y * .105, y + .06, i1], [.10 + y * .10, y + .065, i0]], 12, i1);
  } else if (kind === 'boulder') {
    W.rotation.set(0, 0, 0); W.position.set(-BOULDER_R * big, -.27 * big, 0); K.at(W, X.prop).rock(0, 0, 0, .47, .43, .46, (x, y) => y > .5 ? X.moss1 : mix3(X.rock0, X.rock1, ss(-.7, .8, y)), G.pal * 2 + 1, 2);
  } else if (kind === 'shield') {
    const sh = new T3.Group(), hold = new T3.Group(); mount(hold, rig.armRig.L); rig.fists.L.add(hold); sh.position.z = .13 * G.hand; sh.scale.setScalar(1.22); hold.add(sh);
    K.at(hold, X.prop).tube([[0, -.30, .06 * G.hand], [0, -.18, .01], [0, 0, 0], [0, .18, .01], [0, .30, .06 * G.hand]], .026, 6, w1); K.at(sh, X.prop).xf(0, 0, 0, Math.PI / 2, 0, 0);
    K.lathe([[0, -.02, w0], [.34, -.02, w0], [.36, .0, w1], [.35, .03, w1], [.18, .065, w1], [0, .08, w1]], 18, w1); K.xf(); K.at(sh, X.metal).tube(ringLoc(0, 0, .01, .36, 22, true), .024, 6, i1, { closed: true, up: [0, 0, 1] }).ball(0, 0, .08, .085, .085, .06, (x, y) => mix3(i0, i1, .5 + .5 * y), 10);
    for (let i = 0; i < 8; i++) { const a = i * .785; K.ball(Math.cos(a) * .27, Math.sin(a) * .27, .055, .018, .018, .016, X.gold, 6); } for (const s of [0, 1]) K.at(sh, X.prop).sheet(8, 1, (u, v) => [(u - .5) * .56, (s ? 1 : -1) * (.10 + v * .06), .082 - Math.pow((u - .5) * 2, 2) * .035], X.dye, .006);
    return W;
  }
  rig.fists.R.add(W);
  return W;
}
/* penge: gerincelt, ívelt él */
function blade(K, x, y, z, len, w, th, c0, c1, curveX) {
  for (const s of [1, -1]) K.sheet(4, 9, (u, v) => { const uu = (u * 2 - 1) * s, ww = w * (v < .12 ? .55 + v * 3.75 : Math.max(.05, Math.pow(Math.max(0, 1 - (v - .12) / .88), .62))); return [x + curveX * v * v + uu * ww, y + v * len, z + s * th * (1 - Math.abs(uu)) * (1 - v * .7)]; }, (u, v) => { const e = Math.abs(u * 2 - 1); return e > .6 ? c1 : mix3(c0, c1, .25 + .35 * v); }, .004);
}

/* ------------------------------------------------------------- SÉRÜLÉSEK -- */
function addWounds(rig, X) {
  const G = X.G, K = X.K, R = X.R, sc = mix3(LIN(G.accent), LIN(0xf0c8b0), .5);
  for (const w of G.wounds) {
    if (w === 'scars') { const s = R.chance(.5) ? 1 : -1; K.at(rig.torso, X.skin); for (let i = 0; i < 3; i++) { const p = []; for (let k = 0; k <= 8; k++) { const t = k / 8; p.push(X.surf(1.88 - t * .34 - i * .035, s * (.10 + i * .20 + t * .22), .6)); } K.tube(p, t => .017 * Math.sin(3.14 * Math.min(1, t + .05)) + .002, 5, sc); } }
    else if (w === 'missingEye') { const s = R.chance(.5) ? -1 : 1, f = G.face, lz = G.toad ? .12 : .215, dk = mul3(X.lea, .35); K.at(rig.head, X.prop).ball(s * f.ex, f.ey + .01, lz + f.er * .55, f.er * 1.32, f.er * 1.3, f.er * .85, (a, b) => mul3(dk, 1 + .5 * b), 10); const p = []; for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283; p.push([Math.sin(a) * .325 * f.cw, .08 * f.ch + s * Math.sin(a) * -.06 + .02 - .02 * Math.cos(a), -.07 + Math.cos(a) * (Math.cos(a) > 0 ? .37 + (G.toad ? -.02 : .02) : .35)]); } K.tube(p, .017, 5, dk, { closed: true, up: [0, 1, 0], flat: .5 }); }
    else if (w === 'oldArrows') { for (let i = 0; i < 2; i++) { const a = Math.PI + R.range(-1.3, 1.3), y = R.range(1.45, 1.9), q = X.surf(y, a, .6), d = new T3.Vector3(Math.sin(a), R.range(.1, .5), Math.cos(a)).normalize(), e = (t) => [q[0] + d.x * t, y + d.y * t, q[2] + d.z * t]; K.at(rig.torso, X.prop).tube([e(-.03), e(.34)], .012, 5, X.wood1); for (let k = 0; k < 3; k++) { const b = k * 2.09; K.sheet(1, 2, (u, v) => { const p = e(.22 + v * .12); return [p[0] + Math.cos(b) * u * .045, p[1] + Math.sin(b) * u * .045, p[2] + Math.sin(b + 1) * u * .03]; }, X.dye, .004); } } }
  }
}

function makeStubArrow(el) {
  const A = ARROW_EL[el] || ARROW_EL.base;
  const a = new T3.Group();
  const shaft = mesh(new T3.CylinderGeometry(.012, .014, .46, 6), M.arrowWood, 0, .23, 0); a.add(shaft);
  a.add(mesh(new T3.TorusGeometry(.017, .005, 4, 9), std({ color: A.band, roughness: .6 }), 0, .30, 0)).rotation.x = Math.PI / 2;
  const fm = std({ color: A.feather, roughness: .85, side: T3.DoubleSide });
  [0, 1, 2].forEach(i => { const f = mesh(new T3.PlaneGeometry(.115, .05), fm, 0, .41, 0); f.rotation.y = i * (Math.PI * 2 / 3); f.rotation.x = .1; a.add(f); });
  a.add(mesh(new T3.CylinderGeometry(.013, .010, .02, 6), M.tusk, 0, .455, 0));
  a.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return a;
}

/* ------------------------------------------------------- ELEM — MÉLY RÉTEG --
   A bőr repedései, dere, foltjai a shaderben élnek (bodySkin.userData.elK); itt a sziluett-elemek. */
function addElementLayer(rig, X, P) {
  const G = X.G, K = X.K, R = X.R, g = rig.g, gc = LIN(G.glow), c0 = mul3(gc, .35), c1 = [1 + gc[0] * .8, 1 + gc[1] * .8, 1 + gc[2] * .8], sw = G.shoulderW;
  K.at(rig.torso, X.prop);
  if (G.el === 'ice') { for (let i = 0; i < 12; i++) { const s = i % 2 ? 1 : -1, y = R.range(1.55, 1.98), q = X.surf(y, Math.PI + s * R.range(.1, 1.7), .5 * sw), r = Math.hypot(q[0], q[2]) || 1; K.gem([q[0] * .93, y, q[2] * .93], [q[0] / r, .7, q[2] / r], R.range(.14, .36), R.range(.035, .065), mix3(c0, X.bone1, .5), mix3(c1, [1.1, 1.15, 1.2], .5), 6); }
    K.at(rig.jaw, X.prop); if (!G.wraith) for (let i = 0; i < 5; i++) K.horn([[-.10 + i * .05, -.17, .22], [-.10 + i * .05, -.24, .225], [-.10 + i * .05, -.30 - .04 * (i % 2), .22]], .022, 5, mix3(c0, X.bone1, .6), [1.05, 1.1, 1.2], { n: 3 }); }
  else if (G.el === 'fire') { for (let i = 0; i < 10; i++) { const s = i % 2 ? 1 : -1, y = R.range(1.6, 1.98), q = X.surf(y, Math.PI + s * R.range(.1, 1.5), .5 * sw), rr = R.range(.05, .10); K.rock(q[0], y, q[2], rr * 1.3, rr, rr * 1.2, (x, yy) => mix3([.02, .012, .012], c1, ss(.1, -.7, yy)), i * 3.3, 1); }
    for (let i = 0; i < 3; i++) { const sp = new T3.Sprite(new T3.SpriteMaterial({ map: GLOW, color: P.glow, transparent: true, opacity: .35, depthWrite: false, blending: T3.AdditiveBlending })); sp.scale.setScalar(.6); sp.position.set((i - 1) * .4 * sw, 1.95, -.15); rig.torso.add(sp); enableBloom(sp); } }
  else if (G.el === 'poison') { const d = LIN(G.skinDeep); for (let i = 0; i < 12; i++) { const y = R.range(1.25, 1.98), q = X.surf(y, Math.PI + R.range(-1.8, 1.8), .55 * sw), rr = R.range(.03, .09), r = Math.hypot(q[0], q[2]) || 1, nx = q[0] / r, nz = q[2] / r; K.ball(q[0], y, q[2], rr, rr, rr, (x, yy, z) => mix3(d, c1, ss(.4, .95, x * nx + z * nz + yy * .3)), 9); } }
  else if (G.el === 'lightning') { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const q = X.surf(1.86, Math.PI + s * (.35 + i * .4), .5 * sw); K.gem([q[0] * .92, 1.86, q[2] * .92], [q[0], .9, q[2]], .38 - i * .07, .045, c0, c1, 5); }
    const orb = new T3.Group(); orb.position.y = 1.80; rig.torso.add(orb); K.at(orb, X.prop); for (let i = 0; i < 3; i++) { const a = i * 2.094, r = .62 * sw + .15; K.gem([Math.cos(a) * r, -.12 + i * .1, Math.sin(a) * r], [0, 1, 0], .16, .045, c1, c1, 5).gem([Math.cos(a) * r, -.10 + i * .1, Math.sin(a) * r], [0, -1, 0], .14, .042, c1, c1, 5); } g.userData.orbit = orb; }
  const aura = new T3.Sprite(new T3.SpriteMaterial({ map: GLOW, color: P.light, transparent: true, opacity: .22, depthWrite: false, blending: T3.AdditiveBlending }));   // --el-<e>-light
  aura.scale.setScalar(2.6); aura.position.y = 1.5; g.add(aura); g.userData.elAura = aura;
}

/* ------------------------------------------------------- ELIT / RITKA-BOSS -- */
function addTier(rig, X) {
  const G = X.G; if (G.tier === 'normal') return null;
  const K = X.K, boss = G.tier === 'boss', c = glow3(boss ? 0xffc85a : 0x7fe2ff, .9), y = .30 * G.face.ch, n = boss ? 9 : 5;
  K.at(rig.head, X.metal).tube(ringLoc(0, y, -.06, .27 * G.face.cw, 20), .028, 6, X.gold, { closed: true, up: [0, 1, 0], flat: .6 });
  for (let i = 0; i < n; i++) { const a = -1.7 + 3.4 * i / (n - 1), x = Math.sin(a) * .27 * G.face.cw, z = -.06 + Math.cos(a) * .27 * G.face.cw; K.horn([[x, y, z], [x * 1.12, y + .08, z * 1.05], [x * 1.18, y + .17 + .07 * Math.cos(a), z * 1.05]], .034, 6, X.gold, mul3(X.gold, 1.6), { n: 4 }).ball(x * 1.05, y, z + .02 * Math.cos(a), .02, .02, .02, c, 6); }
  const aura = new T3.Sprite(new T3.SpriteMaterial({ map: GLOW, color: boss ? 0xffd27a : 0x9fd8ff, transparent: true, opacity: boss ? .28 : .18, depthWrite: false, blending: T3.AdditiveBlending })); aura.scale.setScalar(boss ? 3.6 : 2.8); aura.position.y = 1.55; rig.g.add(aura);
  return { aura };
}

/* ------------------------------------------------------------ LIDÉRC-LEPEL --
   Vállról omló, alul foszlányokra szakadó, a szegélyén izzó köpeny. */
function buildCloak(rig, X) {
  const G = X.G, K = X.K, sw = G.shoulderW, d = LIN(G.skinDeep), m = LIN(G.skin), gc = LIN(G.glow), sd = G.pal * 9 + 3;
  const layer = (L, y0, r0, r1, n, seed, k) => K.at(rig.pelvis, X.prop).sheet(44, 11, (u, v) => { const a = u * 6.28319, rag = .62 + .38 * Math.abs(Math.sin(u * n * 3.1416 + seed)) + .18 * (n3(u * 22, seed, 1) - .5), y = y0 - v * L * rag, r = r0 + (r1 - r0) * Math.sin(v * 1.9) * (1 - v * .25) + .028 * Math.sin(a * n + seed + v * 2.5) * v; return [Math.sin(a) * r * (1.18 - .1 * v), y, Math.cos(a) * r * .86]; },
    (u, v, s) => { const f = .72 + .28 * Math.sin(u * 6.283 * n + seed + v * 2.5), e = ss(.72, 1, v) * k, c = mul3(mix3(d, m, .25 + .55 * v), f * (s > 0 ? 1 : .5)); return e > .02 ? [c[0] + gc[0] * e * 1.7, c[1] + gc[1] * e * 1.7, c[2] + gc[2] * e * 1.7].map((q, i) => e > .4 ? 1 + gc[i] * (e - .4) * 1.6 : Math.min(1, q)) : c; }, .02);
  layer(1.80, 1.98, .25 * sw, .50 * sw, 7, sd, .9); layer(1.40, 1.92, .22 * sw, .40 * sw, 5, sd + 2, 1);
  /* rongyos vállgallér két rétegben */
  for (const [r1, L, y0, k] of [[.66, .46, 2.06, .8], [.52, .30, 2.10, 1.15]]) K.at(rig.torso, X.prop).sheet(40, 6, (u, v) => { const a = u * 6.28319, rag = .70 + .30 * Math.abs(Math.sin(u * 28 + sd)), r = .17 + (r1 * sw - .17) * Math.sin(v * 1.45), w = Math.abs(Math.sin(a)); return [Math.sin(a) * r * 1.12, y0 - Math.pow(v, 1.7) * L * rag - .02 * w, Math.cos(a) * r * (.70 - .05 * w) - .02]; }, (u, v, s) => mul3(mix3(d, m, .35 + .5 * v), k * (s > 0 ? .75 + .3 * Math.sin(u * 56) : .4)), .024);
  /* ujj: a karokról lelógó foszlányok */
  for (const k of ['L', 'R']) { K.at(rig.elbows[k], X.prop).sheet(16, 5, (u, v) => { const a = u * 6.28319, r = .085 + .10 * v, rag = .8 + .2 * Math.sin(u * 40); return [Math.sin(a) * r, .06 - v * .34 * rag, Math.cos(a) * r - v * .05]; }, (u, v, s) => { const e = ss(.7, 1, v); const c = mul3(mix3(d, m, .4 + .4 * v), s > 0 ? 1 : .4); return e > .5 ? [1 + gc[0] * .5 * e, 1 + gc[1] * .5 * e, 1 + gc[2] * .5 * e] : c; }, .016); }
  const core = new T3.Sprite(new T3.SpriteMaterial({ map: GLOW, color: G.glow, transparent: true, opacity: .32, depthWrite: false, blending: T3.AdditiveBlending })); core.scale.setScalar(1.5); core.position.set(0, .75, 0); rig.g.add(core); enableBloom(core);
}
