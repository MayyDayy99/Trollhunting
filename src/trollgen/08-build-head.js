/* ------------------------------------------------------------------ FEJ ----
   Koponya + arc egy szoborból, az állkapocs külön (nyitható) szoborból. A szem a mélyített
   üregben, a szemöldök-párkány alatt ül: ettől van tekintete. */
/* KIAD: buildHead, buildWraithHead */
function* buildHead(head, jaw, X) {
  const G = X.G, R = X.R, f = G.face, K = X.K, paint = X.paint, one = G.eyeCount === 1;
  const er = one ? f.er * 1.75 : f.er, ex = one ? 0 : f.ex, ey = f.ey + (one ? .03 : 0), ez = one ? .235 : G.toad ? .12 : .215, pr = [], nl = G.noseLen, top = .37 * f.ch;
  pr.push(vE(0, .07 * f.ch, -.07, .31 * f.cw, .30 * f.ch, .33, .10), vE(0, -.05, .10, .245 * f.fw, .19, .235, .12));
  for (const s of [-1, 1]) pr.push(vE(s * .195 * f.fw, -.075, .15, .088, .078, .10, .08), vE(s * .215 * f.fw, -.13, .0, .085, .13, .13, .09));
  pr.push(vE(0, -.165, .245 * f.ml, .175 * f.mw, .085, .15, .07));                                   // felső ajak / pofa
  if (G.toad) for (const s of [-1, 1]) pr.push(vE(s * ex, ey - .02, ez - .04, er * 1.35, er * 1.25, er * 1.35, .08));
  const eyesP = one ? [0] : [-1, 1];
  for (const s of eyesP) pr.push(vSub(vE(s * ex, ey, ez + er * .75, er * 1.28, er * 1.05, er * 1.05, .045)));
  /* szemöldök: a belső vége alacsony, a külső magas -> haragos ív */
  const by = ey + er * .92, bz = ez + er * .55;
  if (G.toad) for (const s of [-1, 1]) pr.push(vC([s * (ex - er * 1.15), ey + er * .55 - f.bt * .5, ez + er * .45], [s * ex, ey + er * 1.02, ez + er * .35], f.br * .7, f.br * .85, .035), vC([s * ex, ey + er * 1.02, ez + er * .35], [s * (ex + er * 1.25), ey + er * .45, ez], f.br * .85, f.br * .6, .035));   // béka-szemdudor: szemenként külön ív
  else if (one) pr.push(vC([-.17, by + .03, bz - .06], [0, by - .015, bz + .02], f.br * .8, f.br, .05), vC([0, by - .015, bz + .02], [.17, by + .03, bz - .06], f.br, f.br * .8, .05));
  else for (const s of [-1, 1]) pr.push(vC([s * .035, by - f.bt * .55, bz + .025], [s * (ex + er * .55), by + f.bt * .2, bz], f.br, f.br * .92, .045), vC([s * (ex + er * .55), by + f.bt * .2, bz], [s * (ex + er * 1.7), by + f.bt * .75, bz - .10], f.br * .92, f.br * .55, .045));
  /* orr */
  const nz = .27, N = G.nose; let tip = [0, -.06, nz + .13];
  if (N === 'bulb') { tip = [0, -.075, nz + .13 * nl]; pr.push(vC([0, .03, nz - .01], tip, .045, .082, .05), vE(tip[0], tip[1], tip[2], .098, .085, .085, .04)); for (const s of [-1, 1]) pr.push(vE(s * .088, tip[1] - .015, tip[2] - .035, .052, .046, .055, .03)); }
  else if (N === 'hook') { tip = [0, -.15 * nl, nz + .15]; pr.push(vC([0, .05, nz - .01], [0, -.015, nz + .12 * nl], .042, .058, .05), vC([0, -.015, nz + .12 * nl], tip, .058, .040, .04)); for (const s of [-1, 1]) pr.push(vE(s * .062, -.085, nz + .07, .042, .040, .05, .035)); }
  else if (N === 'long') { tip = [0, -.03, nz + .30 * nl]; pr.push(vC([0, .02, nz - .02], [0, -.015, nz + .16 * nl], .046, .040, .05), vC([0, -.015, nz + .16 * nl], tip, .040, .026, .03)); for (const s of [-1, 1]) pr.push(vE(s * .052, -.075, nz + .05, .036, .034, .045, .03)); }
  else if (N === 'flat') { tip = [0, -.075, nz + .085]; pr.push(vC([0, .02, nz - .02], tip, .055, .072, .05), vE(0, -.085, nz + .07, .13, .058, .06, .045)); for (const s of [-1, 1]) pr.push(vSub(vE(s * .058, -.105, nz + .125, .026, .022, .035, .02))); }
  else if (N === 'snout') { tip = [0, -.07, nz + .17 * nl]; pr.push(vC([0, .02, nz - .02], tip, .06, .085, .06), vE(0, -.07, tip[2] + .03, .095, .078, .035, .025)); for (const s of [-1, 1]) pr.push(vSub(vE(s * .036, -.068, tip[2] + .072, .020, .028, .035, .015))); }
  else { tip = null; for (const s of [-1, 1]) pr.push(vSub(vE(s * .045, -.05, nz + .06, .018, .032, .05, .02))); }
  pr.push(vSub(vE(0, -.30, .16, .15 * f.mw, .12, .20, .04)));                                          // szájpadlás
  const S = sculpt(pr, .043, X.sb + 1), pt = G.pattern === 'mask', dp = X.mouth = LIN(0x5a1f26);
  head.add(new T3.Mesh(sculptGeo(S, (q, x, y, z, nx, ny, nz) => {
    let ed = 9; for (const s of eyesP) ed = Math.min(ed, Math.hypot(x - s * ex, y - ey, (z - ez) * .7)); const ao = S.ao(q, .06);
    if (ny < -.5 && y < -.17 && z < .30 && Math.abs(x) < .15 * f.mw) return mul3(dp, .35 + .5 * ao);
    const nd = tip ? ss(.15, .05, Math.hypot(x - tip[0], y - tip[1], z - tip[2])) : 0, ch = ss(.10, .03, Math.hypot(Math.abs(x) - .20 * f.fw, y + .07, z - .21)) * .35;
    return paint(x + 11, y, z, nx, ny, nz, ao, ss(-.09, -.17, y) * ss(.05, .5, nz) * .75, Math.max(nd * .8, ch), Math.max(pt ? ss(er * 2.6, er * 1.6, ed) : 0, ss(er * 1.7, er * 1.05, ed) * .8)); }), X.skin));

  /* szemhéj: bőr-héj a szemgolyó tetején, befelé lejtve */
  K.at(head, X.skin); const lids = [];
  for (const s of eyesP) { lids.push({ x: s * ex, y: ey, z: ez, r: er, yaw: s * .16, pitch: .04 }); const tl = one ? 0 : s * (.24 + f.bt * 2.4), r = er * 1.10;
    K.sheet(8, 4, (u, v) => { const a = (u - .5) * 2.9, b = 1.55 - v * (G.toad ? .95 : 1.02), cx = Math.sin(a) * Math.cos(b), cy = Math.sin(b), cz = Math.cos(a) * Math.cos(b), co = Math.cos(tl), si = Math.sin(tl); return [s * ex + (cx * co - cy * si) * r, ey + (cx * si + cy * co) * r, ez + cz * r]; }, (u, v) => { const c = paint(u + 5, v, 1, 0, .4, .5, .9, 0, .12, .25 + .35 * v); return c; }, .012); }

  yield;
  /* ------- állkapocs ------- */
  jaw.position.set(0, -.19, .01);
  const w = .185 * f.jw, d = .30 * f.jl, h = f.jh, jp = [];
  jp.push(vE(0, -.105 * h, d * .55, w * 1.02, .078 * h, d * .60, .07), vE(0, -.12 * h, d * .90, w * .62, .075 * h, .085, .07));
  for (const s of [-1, 1]) jp.push(vC([s * .205 * f.fw, -.0, -.01], [s * w * .86, -.085 * h, d * .42], .068, .066 * h, .07), vC([s * w * .92, -.045, d * .35], [s * w * .62, -.035, d * .92], .036, .040, .035), vC([s * w * .62, -.035, d * .92], [0, -.035, d * 1.08], .040, .042, .03));
  jp.push(vSub(vE(0, -.005, d * .52, w * .74, .070, d * .48, .035)));
  const Q = sculpt(jp, .043, X.sb + 1);
  jaw.add(new T3.Mesh(sculptGeo(Q, (q, x, y, z, nx, ny, nz) => { const ao = Q.ao(q, .06), inn = Math.hypot(x / (w * .80), (z - d * .52) / (d * .55)); if (ny > .1 && inn < 1 && y < -.005) return mul3(mix3(dp, LIN(0xc4606a), ss(.75, .2, inn) * .8), .45 + .55 * ao);
    return paint(x + 11, y - .2, z, nx, ny, nz, ao, ss(.0, .5, nz) * .55, ss(.045, .0, Math.abs(y + .035)) * ss(.2, .8, ny) * .35, 0); }), X.skin));
  /* fogak az ajak ívén */
  const lip = (a) => { const s = Math.abs(a), t = Math.sign(a); return s > .5 ? [t * w * (.62 + (s - .5) * .6), -.02, d * (.92 - (s - .5) * 1.14)] : [t * w * 1.24 * s, -.018, d * (1.08 - s * .32)]; };
  K.at(jaw, X.prop); const tk = G.tusk, L = G.tuskLen, tooth = (p, ln, r, lean, side) => K.horn([p, [p[0] + side * lean * .3, p[1] + ln * .55, p[2] + .012], [p[0] + side * lean, p[1] + ln, p[2]]], r, 6, X.bone0, X.bone1, { n: 4 });
  const tn = G.toad ? 9 : 5; for (let i = 0; i < tn; i++) { const a = -.62 + 1.24 * i / (tn - 1); if (tk !== 'none' && tk !== 'fangs' && Math.abs(Math.abs(a) - .62) < .1) continue; const p = lip(a); tooth(p, .05 + .022 * ((i * 5 + G.pal) % 3), .021, 0, 0); }
  const big = (a, pts, r, n) => { const p = lip(a); for (const s of [-1, 1]) { if (n && s === n) continue; K.horn(pts.map(q => [s * (Math.abs(p[0]) + q[0]), p[1] + q[1], p[2] + q[2]]), r, 8, X.bone0, X.bone1, { n: 9, ring: .05 }); } };
  if (tk === 'up') big(.62, [[0, -.02, -.01], [.035, .08 * L, .03], [.03, .17 * L, .02], [.0, .24 * L, -.01]], .042);
  else if (tk === 'sabre') big(.62, [[0, -.03, -.01], [.06, .08 * L, .06], [.09, .20 * L, .07], [.06, .33 * L, .02]], .058);
  else if (tk === 'boar') big(.66, [[0, -.02, 0], [.11, .02 * L, .06], [.17 * L, .12 * L, .06], [.13 * L, .24 * L, .0]], .052);
  else if (tk === 'double') { big(.70, [[0, -.02, -.01], [.05, .09 * L, .03], [.045, .20 * L, .01]], .044); big(.40, [[0, -.02, 0], [.01, .07 * L, .03], [.0, .13 * L, .02]], .032); }
  K.at(head, X.prop); const uz = .245 * f.ml + .115; for (let i = 0; i < (G.toad ? 8 : 4); i++) { const n = G.toad ? 7 : 3, a = -1 + 2 * i / n, p = [a * .135 * f.mw, -.215, uz - Math.abs(a) * .075]; const ln = tk === 'fangs' && Math.abs(a) > .9 ? .12 : .05; K.horn([p, [p[0], p[1] - ln * .6, p[2] + .012], [p[0], p[1] - ln, p[2]]], ln > .1 ? .028 : .02, 6, X.bone0, X.bone1, { n: 4 }); }

  yield;
  /* ------- fül: ívelt, belül rózsás lepel ------- */
  const E = G.ear, eL = G.earLen, torn = G.wounds.indexOf('tornEar') >= 0;
  for (const s of [-1, 1]) {
    const el = E === 'bat' ? .62 : E === 'droop' ? -.22 : E === 'fin' ? .25 : E === 'stub' ? .35 : .30, cu = E === 'droop' ? -.55 : E === 'bat' ? .30 : .12, wd = eL * (E === 'fin' ? .46 : E === 'stub' ? .42 : .27) + .035, b = [s * .285 * (f.cw * .5 + f.fw * .5), .01, -.03], cut = torn && s > 0 ? .62 : 1;
    K.at(head, X.skin).sheet(6, 8, (u, v) => { const t = v * cut, uu = (u * 2 - 1) * -s, A = el + cu * t, wv = wd * Math.pow(Math.sin(Math.PI * Math.min(1, t * .80 + .20)), .85) * (torn && s > 0 && v > .85 ? .7 + .3 * Math.sin(u * 14) : 1) * (E === 'fin' ? 1 + .16 * Math.cos(u * 18.8) * t : 1);
      return [b[0] + s * Math.cos(A) * eL * t - s * Math.sin(A) * uu * wv, b[1] + Math.sin(A) * eL * t + Math.cos(A) * uu * wv, b[2] - eL * .32 * t + (Math.abs(uu) * .55 - .35) * wv]; },
      (u, v, fr) => { const m = Math.abs(u * 2 - 1), c = paint(s * (v * eL + .3) + 4, u * .3, v, 0, .2, fr > 0 ? .4 : -.5, .92, 0, fr > 0 ? ss(.95, .2, m) * .75 : 0, ss(.6, 1, v) * .5); return E === 'fin' ? mul3(c, .75 + .3 * Math.cos(u * 18.8)) : c; }, .045);
    if (G.gear.indexOf('earring') >= 0 && s > 0 && E !== 'stub') { const q = .45 * cut, A = el + cu * q, o = [b[0] + Math.cos(A) * eL * q + Math.sin(A) * wd * .85, b[1] + Math.sin(A) * eL * q - Math.cos(A) * wd * .9, b[2] - eL * .15]; const ps = []; for (let i = 0; i < 12; i++) ps.push([o[0] + Math.cos(i / 12 * 6.283) * .045, o[1] - .03 + Math.sin(i / 12 * 6.283) * .045, o[2]]); K.at(head, X.metal).tube(ps, .011, 5, X.gold, { closed: true, up: [0, 0, 1] }); }
  }
  if (G.gear.indexOf('noseRing') >= 0 && tip && N !== 'long') { const ps = []; for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; ps.push([Math.cos(a) * .055, tip[1] - .075 + Math.sin(a) * .055, tip[2] - .02]); } K.at(head, X.metal).tube(ps, .013, 6, X.gold, { closed: true, up: [0, 0, 1] }); }

  addHorns(head, X, f.cw, top); addHair(head, jaw, X, top, d, w);
  /* szemölcs-csoport + rücskök: karakter, de csak néhány, a homlok és az arc szélén */
  if (!G.rocky && G.caste !== 'shaman') { K.at(head, X.skin); for (let i = 0, n = R.int(1, 3); i < n; i++) { const a = R.range(-1, 1), p = [a * .17, .20 * f.ch + R.range(0, .05), .20 - a * a * .06], c = paint(1, 1, 1, 0, .6, .4, 1, 0, .55, 0); K.ball(p[0], p[1], p[2], .026, .022, .024, c, 7); } }
  if (G.rocky) { K.at(head, X.prop); const c0 = mix3(X.rock0, LIN(G.skinDeep), .5), c1 = mix3(X.rock1, LIN(G.skin), .5); const gc = LIN(G.glow), k0 = mul3(gc, .35), k1 = [1 + gc[0] * .7, 1 + gc[1] * .7, 1 + gc[2] * .7]; if (G.horn === 'none') for (let i = 0; i < 7; i++) { const a = -1.15 + i * .383; K.gem([Math.sin(a) * .19 * f.cw, top * .74, -.06 - Math.cos(a) * .05], [Math.sin(a) * .8, 1, -.15], (.20 + .16 * Math.cos(a)) * (i % 2 ? .78 : 1), .058, k0, k1, 6); }
    for (let i = 0; i < 4; i++) { const a = -1.1 + i * .73; K.rock(Math.sin(a) * .24 * f.cw, top * .82 - Math.abs(a) * .05, -.04 + Math.cos(a) * .10, .11, .055, .10, (x, y) => mix3(c0, c1, ss(-.4, .8, y)), i * 3.1 + G.pal, 1); } }
  return lids;
}

/* ---------------------------------------------------------------- SZARVAK -- */
function addHorns(head, X, cw, top) {
  const G = X.G, K = X.K.at(head, X.prop), L = G.hornLen, a = X.horn0, b = G.el === 'fire' ? [1.9, 1.35, .8] : X.horn1, br = G.wounds.indexOf('brokenHorn') >= 0, W = .20 * cw, y = top * .72;
  const both = (pts, r, o) => { for (const s of [-1, 1]) K.horn(pts.map(p => [s * p[0], p[1], p[2]]), r, 9, a, b, Object.assign({ n: 12, ring: .07, cut: br && s > 0 ? .45 : 1 }, o)); };
  switch (G.horn) {
    case 'spike': both([[W * .8, y, .04], [W * 1.05, y + .16 * L, .05], [W * 1.1, y + .34 * L, .0]], .062); break;
    case 'bull': both([[W, y - .03, .0], [W + .20 * L, y + .03, .03], [W + .33 * L, y + .16 * L, .06], [W + .32 * L, y + .36 * L, .04]], .082, { n: 14 }); break;
    case 'ram': both([[W * .85, y + .02, -.02], [W + .13, y + .10 * L, -.16], [W + .22, y - .08, -.24 * L], [W + .27, y - .26 * L, -.08], [W + .30, y - .24 * L, .12], [W + .34, y - .10, .18]], .092, { n: 20, ring: .10 }); break;
    case 'antler': both([[W * .7, y, -.02], [W + .10, y + .22 * L, -.10], [W + .20, y + .42 * L, -.06], [W + .22, y + .66 * L, .0]], .050, { ring: .03 });
      both([[W + .085, y + .18 * L, -.09], [W + .08, y + .30 * L, .03], [W + .06, y + .42 * L, .08]], .030, { n: 6, ring: 0, cut: 1 }); both([[W + .17, y + .36 * L, -.07], [W + .32, y + .44 * L, -.04], [W + .40, y + .58 * L, -.02]], .030, { n: 6, ring: 0, cut: 1 }); break;
    case 'crown': for (let i = 0; i < 7; i++) { const q = -1.35 + i * .45, h = (.18 + .13 * Math.cos(q * 1.1)) * L, u = Math.sin(q), c = Math.cos(q); K.horn([[u * .25 * cw, y - .02, c * .16 - .05], [u * .30 * cw, y + h * .5, c * .20 - .06], [u * .32 * cw, y + h, c * .18 - .09]], .042, 7, a, b, { n: 7, ring: .04 }); } break;
    case 'single': K.horn([[0, y - .02, .13], [0, y + .14 * L, .24], [0, y + .34 * L, .24], [0, y + .46 * L, .18]], .078, 9, a, b, { n: 12, ring: .08 }); break;
    case 'backswept': both([[W * .8, y, .0], [W, y + .16 * L, -.10], [W * 1.15, y + .22 * L, -.30 * L], [W * 1.1, y + .16 * L, -.50 * L]], .064, { n: 14 }); break;
    case 'stub': both([[W * .85, y, .04], [W * 1.05, y + .07 * L, .06], [W * 1.12, y + .14 * L, .05]], .066, { n: 6, ring: .04 }); break;
  }
}

/* -------------------------------------------------------------------- HAJ -- */
function addHair(head, jaw, X, top, jd, jw) {
  const G = X.G, R = X.R, K = X.K, a = X.hair0, b = X.hair1, cw = G.face.cw;
  if (G.hair === 'mohawk') { K.at(head, X.prop); for (let i = 0; i < 11; i++) { const t = i / 10, q = -.55 + t * 2.3, y = Math.cos(q) * top * .93 + .02, z = Math.sin(-q) * .36 - .05, h = .15 + .11 * Math.sin(t * 3.0); for (const s of [-.5, .5]) K.tuft(s * .035, y, z, s * .22, Math.cos(q) * .9 + .15, Math.sin(-q) * .8 - .25, h, .052, a, b, .1); } }
  else if (G.hair === 'mane') { K.at(head, X.prop); for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) { const q = (-1 + 2 * i / 8) * 1.75, y = top * (.86 - j * .42), r = .25 * cw + j * .035; K.tuft(Math.sin(q) * r, y - Math.abs(q) * .03, -.12 - Math.cos(q) * (.18 + j * .02), Math.sin(q) * .5, -.25 + (j ? 0 : .5), -.75, .24 + .05 * ((i * 3 + j) % 3), .062, a, b, .9); } }
  else if (G.hair === 'topknot') { K.at(head, X.prop); K.lathe([[.0, top * .9 - .02], [.052, top * .9, X.lea], [.046, top + .10, mul3(X.lea, 1.5)], [.0, top + .11]], 8, X.lea); for (let i = 0; i < 9; i++) { const q = i / 9 * 6.283; K.tuft(Math.cos(q) * .025, top + .08, Math.sin(q) * .025 - .02, Math.cos(q) * .55, .75, Math.sin(q) * .55 - .45, .32 + .06 * (i % 3), .042, a, b, 1.3); } }
  else if (G.hair === 'beard') { K.at(jaw, X.prop); for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) { const q = -1 + 2 * i / 6; K.tuft(q * jw * .85, -.10 - j * .015, jd * (1.0 - q * q * .45) - j * .05, q * .22, -.95, .20 - j * .10, (.30 - Math.abs(q) * .13) * (G.caste === 'shaman' ? 1.45 : 1), .055, a, b, .2); } }
  else if (G.hair === 'braids') { for (const s of [-1, 1]) { K.at(jaw, X.prop).tube(curve([[s * jw * .45, -.10, jd * .95], [s * jw * .55, -.26, jd * 1.02], [s * jw * .5, -.44, jd * .95], [s * jw * .52, -.60, jd * .92]], 14), t => (.036 + .010 * Math.sin(t * 34)) * (1 - t * .35), 7, t => mix3(a, b, .5 + .5 * Math.sin(t * 34))); K.at(jaw, X.metal).ball(s * jw * .52, -.60, jd * .92, .040, .034, .040, X.gold, 8); K.at(jaw, X.prop).tuft(s * jw * .52, -.62, jd * .92, 0, -1, 0, .11, .034, a, b, 0); } }
}

/* --------------------------------------------------------- LIDÉRC-FEJ -----
   Csontmaszk mély csuklyában; az üregekben parázsló szemek. */
function buildWraithHead(head, jaw, X) {
  const G = X.G, K = X.K, f = G.face, S = sculpt([vE(0, .06, .02, .205, .215, .20, .1), vE(0, -.10, .09, .135, .13, .13, .09), vE(-.11, -.03, .12, .06, .045, .06, .05), vE(.11, -.03, .12, .06, .045, .06, .05),
    vC([-.03, .085, .205], [-.16, .125, .13], .030, .024, .03), vC([.03, .085, .205], [.16, .125, .13], .030, .024, .03),
    vSub(vE(-f.ex * .85, .035, .20, .062, .052, .10, .03, 0, [0, 0, .25])), vSub(vE(f.ex * .85, .035, .20, .062, .052, .10, .03, 0, [0, 0, -.25])), vSub(vE(0, -.055, .23, .020, .034, .05, .02))], .038, X.sb + 1), b0 = X.bone0, b1 = X.bone1, dk = LIN(0x0a1020), gc = LIN(G.glow);
  head.add(new T3.Mesh(sculptGeo(S, (q, x, y, z, nx, ny, nz) => { const ao = S.ao(q, .06), e = Math.min(Math.hypot(x - f.ex * .85, y - .035), Math.hypot(x + f.ex * .85, y - .035)); let c = mix3(b0, b1, .35 + .65 * ao); c = mix3(c, dk, ss(.075, .045, e) * .96); if (Math.abs(x) < .012 && y > .08) c = mix3(c, dk, .5); const m = ss(.028, .0, Math.abs(Math.abs(x) - .085 - (y < 0 ? .02 : 0)) + Math.max(0, y + .02) * .6) * (y < .0 ? 1 : 0); return m > .3 ? [c[0] + gc[0] * m, c[1] + gc[1] * m, c[2] + gc[2] * m] : c; }), X.skin));
  jaw.position.set(0, -.15, .02); K.at(jaw, X.prop).tube(curve([[-.12, .0, .03], [-.10, -.075, .12], [0, -.10, .19], [.10, -.075, .12], [.12, 0, .03]], 14), t => .030 + .014 * Math.sin(t * 3.14), 7, b1);
  for (let i = -2; i <= 2; i++) K.horn([[i * .036, -.07, .185 - Math.abs(i) * .02], [i * .036, -.03, .19 - Math.abs(i) * .02], [i * .036, -.005, .185 - Math.abs(i) * .02]], .015, 5, b0, b1, { n: 3 });
  K.at(head, X.prop); for (let i = -2; i <= 2; i++) K.horn([[i * .038, -.19, .195 - Math.abs(i) * .018], [i * .038, -.215, .20 - Math.abs(i) * .018], [i * .038, -.245, .195 - Math.abs(i) * .018]], .015, 5, b0, b1, { n: 3 });
  /* csuklya: a homlok fölé hajló, hátul leomló lepel */
  const c0 = LIN(G.skinDeep), c1 = LIN(G.skin);
  K.at(head, X.prop).sheet(18, 9, (u, v) => { const a = (u - .5) * 4.9, ca = Math.cos(a), up = Math.max(0, ca), r = .225 + .085 * Math.sin(Math.min(1, v * 1.3) * 1.57) - .10 * ss(.6, 1, v), w = 1 + .05 * n3(u * 9 + G.pal, v * 4, 1), dr = ss(.55, 1, v) * .26; return [Math.sin(a) * r * w * (1.0 - .16 * up), .04 + ca * r * 1.12 * w + up * up * up * (.10 - .06 * v) - dr * (.6 + .4 * ca), .30 - v * .62 + up * up * .07 * (1 - v) - (1 - up) * .10 * (1 - v)]; }, (u, v, s) => s < 0 ? mul3(c0, .22) : v < .07 ? mix3(c1, X.bone1, .35) : mix3(mul3(c1, 1.15), c0, ss(.1, 1, v) * .6), .03);
  addHorns(head, X, .95, .36);
  return [-1, 1].map(s => ({ x: s * f.ex * .85, y: .035, z: .125, r: f.er * .92, yaw: s * .1, pitch: 0 }));
}
