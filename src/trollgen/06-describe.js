/* ============================================================================
   3) DESCRIBE — a GENOM kisorsolása (determinisztikus, szerializálható)
   ========================================================================== */
/* KIAD: describe */
function describe(seed, opts) {
  opts = opts || {};
  const R = RNG(seed);
  const casteId = opts.caste || R.weighted([['grunt', 10], ['scout', 6], ['spitter', 4], ['brute', 3], ['shard', 3], ['shaman', 2], ['wisp', 2]]);
  const C = CASTES[casteId] || CASTES.grunt;
  const tier = opts.tier || R.weighted([['normal', 88], ['elite', 10], ['boss', 2]]);
  const TI = TIERS[tier];
  const el = (opts.el !== undefined) ? opts.el : R.weighted([[null, 6], ['fire', 1], ['ice', 1], ['poison', 1], ['lightning', 1]]);

  const rr = (r) => R.range(r[0], r[1]);
  /* --- bőr: válogatott paletta + finom árnyalat-tolás; elemnél az elem színe felé húzva --- */
  const pal = R.int(0, SKINS[casteId].length - 1), P0 = SKINS[casteId][pal], dh = R.range(-9, 9), dl = R.range(-.025, .035), E = el && EL_SKIN[el];
  const tone = (hex, eh, k) => { const c = new T3.Color(hex), h = {}; if (E) c.lerp(new T3.Color(eh), k); c.getHSL(h); return hsl(h.h * 360 + dh, h.s, Math.min(.9, Math.max(.08, h.l + dl))); };
  const face = {}; Object.keys(C.face).forEach(k => { face[k] = rr(C.face[k]); });

  const g = {
    seed, caste: casteId, casteName: C.name, tier, el,
    name: R.pick(NAME_ADJ) + ' ' + R.pick(NAME_NOUN) + (tier === 'boss' ? ', ' + R.pick(BOSS_TITLE) : ''),

    /* --- arányok --- */
    scale: rr(C.scale) * TI.sizeMul,
    torsoW: rr(C.torsoW), shoulderW: rr(C.shoulderW), neckLen: rr(C.neckLen), lean: rr(C.lean), headScale: rr(C.headScale),
    legThick: rr(C.legThick), armThick: rr(C.armThick), armLen: rr(C.armLen), belly: rr(C.belly), hand: rr(C.hand),
    asym: R.range(-.06, .06), hunch: R.range(0, .12),

    /* --- bőr --- */
    pal, skin: tone(P0[0], E && E[0], .55), skinPale: tone(P0[1], E && E[1], .5), skinDeep: tone(P0[2], E && E[2], .55), accent: tone(P0[3], E && E[3], .35),
    glow: E ? E[3] : P0[4], eyeColor: E ? EL[el].glow : P0[4],
    pattern: R.weighted(C.pattern), patK: R.range(.5, 1),
    eyeCount: (casteId === 'grunt' || casteId === 'brute') && R.chance(.07) ? 1 : 2,
    pupil: R.weighted([['slit', 5], ['round', 5]]),

    /* --- fej --- */
    face, nose: R.weighted(C.nose), noseLen: R.range(.85, 1.25),
    ear: R.weighted(C.ear), earLen: rr(C.earLen),
    horn: R.weighted(C.horn), hornLen: R.range(.85, 1.3), hornTone: R.int(0, 2),
    tusk: R.weighted(C.tusk), tuskLen: R.range(.85, 1.3),
    hair: R.weighted(C.hair), hairTone: R.int(0, 4),
    crest: R.weighted(C.crest),

    /* --- növedékek / moha --- */
    moss: rr(C.moss), growths: R.chance(C.growthP) ? [R.pick(C.growth)] : [],

    /* --- felszerelés / fegyver --- */
    wear: R.weighted(C.wear), gear: R.some(C.gear, R.int(C.gearN[0], C.gearN[1]) + TI.extra), dye: R.int(0, 6), leather: R.int(0, 2),
    weapon: R.weighted(C.weapon), weaponWear: R.range(0, 1),

    wounds: R.chance(C.woundP) ? R.some(PARTS.wound, 1) : [],
    age: R.range(0, 1),
  };

  /* kaszt-kényszerek + összeillés: ami egymást takarná vagy zavaros lenne, az nem kerülhet egy trollra */
  if (C.rocky)  g.rocky = true;
  if (C.toad)   g.toad = true;
  if (C.mystic) g.mystic = true;
  if (C.runes)  g.runes = true;
  if (C.wraith) { g.wraith = true; g.wounds = []; }
  const G2 = g.gear, drop = (x) => { const i = G2.indexOf(x); if (i >= 0) G2.splice(i, 1); }, has = (x) => G2.indexOf(x) >= 0;
  if (has('hood')) { g.horn = 'none'; g.hair = 'none'; drop('scarf'); }
  if (has('pauldron')) drop('spikePauldron');
  if (has('mantle')) { drop('pauldron'); drop('spikePauldron'); drop('bandolier'); }
  if (has('bandolier')) drop('chain');
  if (g.hair === 'beard' || g.hair === 'braids') drop('scarf');
  if (g.hair === 'mohawk' || g.hair === 'topknot') { if (g.horn === 'crown' || g.horn === 'single') g.horn = 'none'; }
  if (g.eyeCount === 1) { g.wounds = g.wounds.filter(w => w !== 'missingEye'); if (g.horn === 'single') g.horn = 'bull'; }
  if (g.wounds[0] === 'hookArm' && (g.weapon === 'daggers' || g.weapon === 'shield' || g.weapon === 'boulder' || twoHanded(g))) g.wounds = [];   // a bal kéz kell a fegyverhez
  if (g.wounds[0] === 'brokenHorn' && (g.horn === 'none' || g.horn === 'crown' || g.horn === 'single')) g.wounds = ['scars'];
  g.atk = R.weighted(ATK_POOL(g));   // T\u00c1MAD\u00c1S-ST\u00cdLUS: a fegyverb\u0151l \u00e9s a kasztb\u00f3l, seed-stabilan
  return g;
}

