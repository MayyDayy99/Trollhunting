// Pálya: az ösvények, a csapdák és a hullám-irányok szabályai a valódi forrásból (07-level-plan.js, 17-level-tactics.js), rajzolás nélkül.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { between } = require('./source.cjs');
const SHARED = require('../src/shared/config.js');

class Vec {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { Object.assign(this, { x, y, z }); return this; }
  copy(v) { return this.set(v.x, v.y, v.z); }
}
class Color { copy() { return this; } lerp() { return this; } setHex() { return this; } multiplyScalar() { return this; } }
class Mesh { constructor() { this.position = new Vec(); this.rotation = new Vec(); this.scale = { setScalar() {} }; } }
class DataTexture { constructor(data) { this.data = data; } }
// hang, látvány: minden hívás elnyelődik
const quiet = () => new Proxy({ PAL: {} }, { get: (t, k) => (k in t ? t[k] : () => {}) });
const FPS = [20, 60, 144];

function level(extra = {}) {
  const angs = [0.5, 1.4, 2.3, 3.2, 4.1, 5.0, 5.9];
  const ctx = vm.createContext({
    SHARED, Math, Uint8Array, performance: { now: () => 0 },
    THREE: { Vector3: Vec, Color, Mesh, DataTexture, RGBAFormat: 0, LinearFilter: 0, ClampToEdgeWrapping: 0 },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)), lerp: (a, b, t) => a + (b - a) * t, rand: (a, b) => a + (b - a) * Math.random(), pick: a => a[(Math.random() * a.length) | 0],
    GROUND_Y: 0, LOG_L: SHARED.TRAPS.log.len, LOG_Y: SHARED.TRAPS.log.y, LOG_UP: SHARED.TRAPS.log.up, CAVE_FRONT_R: 49.5, CAVE_FOOT: angs.map(ang => ({ ang })), SPLAT_U: { uSplat: {} },
    CAVES: angs.map(ang => ({ ang, x: Math.cos(ang) * 52.5, z: Math.sin(ang) * 52.5 })),
    I18N: { hu: {}, en: {} }, tr: k => ({ 'lvl.got': {}, 'lvl.hint': {} }[k] || k), RUNM: { scoreMul: 1 }, STATS: {}, KNOCK: { t: 0 }, FOV_BASE: 74, FRENZY_T: 9, envRock: {},
    CARN: { packQ: [], frenzy: 0, blood: 0 }, GHAND: { knocked: new Set() }, monsters: [], zones: [], flammables: [], keys: {}, mobileJump: false, padJump: false,
    wave: 5, running: true, coop: null, toSpawn: 0, intermission: 0, shake: 0, overT: 0, landDip: 0, fovTarget: 74, dashT: 0, moveInX: 0, moveInZ: 0,
    player: { pos: new Vec(0, 1.7, 0), feet: 0, vy: 0, onGround: true, alive: true, hp: 100 }, playerMotion: new Vec(),
    VFX: quiet(), EFX: quiet(), LIT: quiet(), FXD: quiet(), AUD: quiet(), RP: quiet(), SMK: quiet(), BLOOD: quiet(), WATER: quiet(), DUSTPOOF: quiet(), POISONCLOUD: quiet(), sparks: quiet(), scene: quiet(), TrollGen: { anim: quiet() },
    fxSteps: () => 0, hitStop() {}, buzz() {}, callout() {}, toast() {}, makeRockGeo: () => ({}), loadJSON: () => ({ pod: 1, log: 1, tar: 1, shrine: 1, bounce: 1, zip: 1, rock: 1, lanes: 1 }), saveJSON() {},
    gravWeight: m => m.w || 1, freezeFull(m) { m.frozenSolid = 3; }, igniteTree() {}, sightBlocked: () => false, flyShot: () => '', log: [], ...extra,
  });
  ctx.coopV2 = () => !!(ctx.coop && ctx.coop.proto >= 2); ctx.coopMyId = 'me';
  ctx.applyStatus = (m, el) => { m.statusEl = el; };
  ctx.killMonster = m => { m.alive = false; };
  ctx.nearestTrolls = (x, z, skip, r, max) => ctx.monsters.filter(m => m.alive && m !== skip && Math.hypot(m.g.position.x - x, m.g.position.z - z) < r).slice(0, max);
  ctx.spawnZone = (kind, x, z) => ctx.zones.push({ kind, x, z, r: 2.4 }); ctx.spawnGasCloud = (x, y, z) => ctx.spawnZone('gas', x, z);
  for (const f of ['addScore', 'setHp', 'gainUlt', 'startFrenzy', 'damagePlayerFrom', 'knockPlayer', 'igniteTree']) ctx[f] = (...a) => ctx.log.push([f, ...a]);
  vm.runInContext(between('const LEVEL=(function(){', '\n})();\n', 'level') + '\n})();\nglobalThis.LEVEL=LEVEL;', ctx);
  vm.runInContext(between('function waveBaseHp(', '\n', 'level'), ctx);
  vm.runInContext(`const im=()=>({}), mat=()=>({opacity:0,color:new THREE.Color(),emissive:new THREE.Color(),clone(){return mat();}}), L=LEVEL;
    globalThis.TPROPS={ setI(){}, halo(){}, haloAt:{pod:0,log:0,bounce:0,zip:0}, podIM:im(), knotIM:im(), bubIM:im(), bounceIM:im(), barIM:im(), seal:Object.assign(new THREE.Mesh(),{material:mat()}), beam:Object.assign(new THREE.Mesh(),{material:mat()}),
      pods:L.pods.map(q=>({x:q.x,z:q.z,ry:0,solid:{}})), tars:L.tars.map(q=>({x:q.x,z:q.z,r:q.r,mesh:{material:mat()}})),
      logs:L.logs.map(q=>({x:q.x,z:q.z,ux:q.ux,uz:q.uz,knot:{x:q.x+q.uz*2,y:1.6,z:q.z-q.ux*2},mesh:new THREE.Mesh(),rope:{visible:true},shot:{}})),
      shrines:L.shrines.map(q=>({x:q.x,z:q.z,y:q.y,k:q.k,col:0,sx:q.x,sz:q.z,mat:mat()})), bounces:L.bounces.map(q=>({x:q.x,z:q.z,v:q.v,ry:0})),
      zips:L.zips.map(q=>{ const dx=q.bx-q.ax, dz=q.bz-q.az, l=Math.hypot(dx,dz), y0=q.ay+2.30; return {ax:q.ax,az:q.az,ay:q.ay,dx,dz,L:l,ux:dx/l,uz:dz/l,ry:0,Y:t=>y0+(2.58-y0)*t-0.95*4*t*(1-t)}; }) };`, ctx);
  vm.runInContext(between('const TAC_T=[];', '\n})();\n', 'level') + '\n})();\nglobalThis.LTAC=LTAC; globalThis.TAC_T=TAC_T;', ctx);
  ctx.LTAC.reset(); ctx.troll = (x, z, o = {}) => { const m = { alive: true, dying: 0, hp: 64, maxHp: 64, typeId: 'grunt', scale: 1, speed: 2.4, bodyR: 0.8, bodyCY: 1.4, headCY: 2.1, headR: 0.5, g: { position: new Vec(x, 0, z), scale: { set() {} } }, ...o }; ctx.monsters.push(m); return m; };
  ctx.run = (sec, fps = 60, each) => { const n = Math.round(sec * fps); for (let i = 0; i < n; i++) { ctx.now = (ctx.now || 0) + 1 / fps; ctx.LTAC.update(1 / fps, ctx.now); if (each) each(i); } };
  return ctx;
}
const toLane = (P, x, z) => { let b = 1e9; for (let i = 0; i < P.length - 1; i++) { const dx = P[i + 1][0] - P[i][0], dz = P[i + 1][1] - P[i][1], t = Math.max(0, Math.min(1, ((x - P[i][0]) * dx + (z - P[i][1]) * dz) / (dx * dx + dz * dz || 1e-9))); b = Math.min(b, Math.hypot(P[i][0] + dx * t - x, P[i][1] + dz * t - z)); } return b; };
const nearest = (c, x, z) => Math.min(...c.LEVEL.lanePts.map(P => toLane(P, x, z)));

test('every path runs from its cave mouth to the altar, and the traps stand where trolls pass', () => {
  const c = level(), L = c.LEVEL;
  assert.equal(L.lanes.length, 7);
  for (const P of L.lanePts) { assert.ok(Math.hypot(P[0][0], P[0][1]) > 48); const e = P[P.length - 1]; assert.ok(Math.hypot(e[0], e[1]) < 9); }
  for (const q of L.logs) assert.ok(nearest(c, q.x, q.z) < 0.7, 'a log trap swings along a path');
  for (const q of L.pods) { const d = nearest(c, q.x, q.z); assert.ok(d > 1.5 && d < 3.4, `a pod grows beside a path (${d})`); }
  for (const q of L.tars) assert.ok(nearest(c, q.x, q.z) < q.r, 'a tar pit reaches over a path');
  for (const q of L.shrines) assert.ok(!L.water(q.x, q.z));
  assert.equal(new Set(L.shrines.map(q => q.k)).size, 4);
});

test('a log trap mows down a whole column in one swing, the same at every frame rate', () => {
  for (const fps of FPS) {
    const c = level(), o = c.LTAC.logs[0], q = o.q; c.player.pos.set(q.x + 30, 1.7, q.z);
    const at = (a, side, e) => c.troll(q.x + q.ux * a + q.uz * side, q.z + q.uz * a - q.ux * side, e);
    const line = [at(-2.4, 0.5), at(-1, -0.6), at(0.4, 0.5), at(1.8, -0.5)], aside = at(0, 4), big = at(-0.4, 0, { typeId: 'brute', hp: 400, w: 2 });
    o.tg.hit({ el: 'base' }); assert.equal(o.st, 'swing'); assert.equal(o.tg.on, false);
    let far = 0; c.run(1.6, fps, () => { far = Math.min(far, o.th); });
    assert.deepEqual(line.map(m => m.alive), [false, false, false, false], `${fps} fps`);
    assert.ok(aside.alive && aside.hp === 64, 'beside the path nobody is hit');
    assert.ok(big.alive && big.hp < 320 && big.knock, 'a brute survives but staggers');
    assert.ok(Math.abs(far + 1.05) < 0.05, `swing angle ${far} at ${fps} fps`);
    c.run(30, 20); assert.equal(o.st, 'armed'); assert.equal(o.tg.on, true);
  }
});

test('a swinging log hurts the player once per pass, and a log being hoisted hurts nobody', () => {
  const c = level(), o = c.LTAC.logs[1], q = o.q; c.player.pos.set(q.x, 1.7, q.z); c.LTAC.release(o); c.run(1);
  assert.equal(c.log.filter(e => e[0] === 'damagePlayerFrom').length, 1); assert.equal(c.log.filter(e => e[0] === 'knockPlayer').length, 1);
  c.player.pos.set(q.x + 30, 1.7, q.z); c.run(5.7); assert.equal(o.st, 'raise'); const m = c.troll(q.x, q.z); c.run(3.5); assert.equal(m.hp, 64); assert.equal(o.st, 'cool');
});

test('a spore pod hits harder up close, passes on the element of the arrow, and sets off its neighbours', () => {
  const c = level(), o = c.LTAC.pods[1], { x, z } = o.q; c.player.pos.set(x + 20, 1.7, z);
  const a = c.troll(x + 1, z, { hp: 500 }), b = c.troll(x + 3.8, z, { hp: 500 }), out = c.troll(x + 5.5, z, { hp: 500 });
  o.tg.hit({ el: 'base' }); assert.ok(a.hp < b.hp && b.hp < 500 && out.hp === 500); assert.equal(a.statusEl, 'poison'); assert.equal(c.zones[0].kind, 'gas');
  assert.equal(o.tg.on, false); const hp = a.hp; c.LTAC.burst(o, 'base'); assert.equal(a.hp, hp, 'an empty pod does nothing');
  for (const [el, kind] of [['fire', 'fire'], ['ice', 'frost'], ['poison', 'gas']]) { const d = level(), p = d.LTAC.pods[0], m = d.troll(p.q.x + 1, p.q.z, { hp: 900 }); d.player.pos.set(p.q.x, 1.7, p.q.z + 20); p.tg.hit({ el }); assert.ok(d.zones.some(q => q.kind === kind), el); if (el === 'ice') assert.ok(m.frozenSolid > 0); else assert.equal(m.statusEl, el); }
  // láncreakció: a szomszéd gomb kis késéssel követi
  const e = level(), [p, n] = e.LTAC.pods; n.q.x = p.q.x + 5; n.q.z = p.q.z; e.player.pos.set(p.q.x, 1.7, p.q.z + 25); e.LTAC.burst(p, 'fire'); assert.ok(n.fuse > 0); e.run(0.3); assert.equal(n.tg.on, false);
  c.run(32, 20); assert.equal(o.tg.on, true, 'it grows back');
});

test('tar holds trolls back, burns from fire, then dries out for a while', () => {
  const c = level(), o = c.LTAC.tars[0], { x, z } = o.q; c.player.pos.set(x, 1.7, z); const m = c.troll(x + 0.6, z, { hp: 5000 }), out = c.troll(x + 9, z);
  c.run(0.1); assert.equal(m.terrMul, 0.45); assert.equal(out.terrMul, 1); assert.equal(c.LTAC.slow, 0.55);
  c.LTAC.splash('ice', x, z, 2); assert.equal(o.st, 'wet'); c.LTAC.splash('fire', x, z, 3); assert.equal(o.st, 'burn');
  c.run(7.8); assert.equal(o.st, 'burn'); assert.ok(m.hp < 5000 - 64 * 1.8); assert.ok(c.log.some(e => e[0] === 'damagePlayerFrom'));
  c.run(0.6); assert.equal(o.st, 'dry'); assert.equal(c.LTAC.ignite(o), false); assert.equal(m.terrMul, 1); m.statusEl = null; c.run(11.2, 20); assert.equal(o.st, 'wet');
  m.statusEl = 'fire'; c.run(0.5); assert.equal(o.st, 'burn', 'a burning troll lights it');
});

test('lightning in the stream reaches everyone in the water and nobody on the bank', () => {
  const c = level(), L = c.LEVEL, [wx, wz] = L.river[11]; assert.ok(L.water(wx, wz)); let bx = wx, bz = wz; while (L.water(bx, bz)) bz -= 0.5; bz -= 1.5;
  const a = c.troll(wx, wz, { hp: 500 }), b = c.troll(wx - 1.6, wz + 0.4, { hp: 500 }), dry = c.troll(bx, bz, { hp: 500 }); c.player.pos.set(wx + 9, 1.7, wz + 9);
  c.run(0.05); assert.ok(a.wet > 0 && a.terrMul < 1 && !(dry.wet > 0));
  c.LTAC.groundHit({ el: 'lightning', dmg: 50 }, wx + 0.4, wz); assert.ok(a.hp < 500 && b.hp < 500); assert.equal(dry.hp, 500);
  const hp = [a.hp, b.hp]; c.LTAC.conduct(a, 50); assert.equal(a.hp, hp[0], 'the struck troll is not hit twice'); assert.ok(b.hp < hp[1]);
  c.LTAC.conduct(dry, 50); assert.equal(dry.hp, 500); c.LTAC.groundHit({ el: 'ice', dmg: 50 }, wx, wz); assert.ok(c.zones.some(q => q.kind === 'frost'));
});

test('a wave comes from the caves that were announced, and the main path keeps changing', () => {
  const c = level(), count = { 1: 2, 2: 2, 3: 3, 5: 3, 6: 4, 9: 4, 10: 5, 30: 5 }; let last = -1;
  for (const n of [1, 2, 3, 5, 6, 9, 10, 30]) {
    const P = c.LTAC.plan(n), told = [...P.lanes]; assert.equal(told.length, count[n]); assert.equal(new Set(told).size, told.length); assert.notEqual(P.main, last); last = P.main;
    assert.equal(c.LTAC.plan(n), P, 'the announcement does not change'); for (let i = 0; i < 7; i++) assert.equal(c.LTAC.hot(i) > 0, told.includes(i));
    const angs = c.LTAC.begin(n, 60); assert.equal(angs.length, 60); for (const a of angs) assert.ok(told.includes(c.CAVES.findIndex(q => q.ang === a)));
    assert.ok(told.includes(c.CAVES.indexOf(c.LTAC.packCave())));
  }
});

test('trolls follow their path towards the altar and leave it once it no longer leads to the player', () => {
  const c = level(), walk = (li, px, pz) => { c.player.pos.set(px, 1.7, pz); const P = c.LEVEL.lanePts[li], m = c.troll(P[0][0], P[0][1]); c.LTAC.enter(m, c.CAVES[li]); let off = 0, len = 0, on = 0; const p = m.g.position;
    for (let i = 0; i < 4000; i++) { const dx = px - p.x, dz = pz - p.z, d = Math.hypot(dx, dz); if (d < 2) return { ok: true, off, len, on }; const w = d > 13 ? c.LTAC.wayPoint(m, d) : null, tx = w ? w.x - p.x : dx, tz = w ? w.z - p.z : dz, l = Math.hypot(tx, tz) || 1; p.x += tx / l * 0.1; p.z += tz / l * 0.1; len += 0.1; if (w) { on++; off = Math.max(off, toLane(P, p.x, p.z)); } }
    return { ok: false }; };
  for (let li = 0; li < 7; li++) { const r = walk(li, 0, 0); assert.ok(r.ok && r.on > 150 && r.off < 1.6, JSON.stringify(r)); assert.ok(r.len < 75); }
  for (const [px, pz] of [[37, 11], [-4, -31], [-38, 9], [-11, 37]]) for (let li = 0; li < 7; li++) { const r = walk(li, px, pz); assert.ok(r.ok && r.len < 175, `${li} → ${px},${pz}: ${JSON.stringify(r)}`); }
  const fast = Array.from({ length: 400 }, () => { const m = c.troll(0, 0, { typeId: 'scout' }); c.LTAC.enter(m, c.CAVES[0]); return m.wp < 0; }).filter(Boolean).length; assert.ok(fast > 60 && fast < 140, `flankers: ${fast}`);
});

test('one runestone is awake at a time, it pays once, and the next one is another stone', () => {
  { const d = level(); d.LTAC.wake(); const q = d.LTAC.shr.act; d.player.pos.set(0, 1.7, 0); d.run(1); assert.equal(d.LTAC.shr.act, q, 'the first update keeps an awake stone'); }
  const c = level(), reward = { n: () => c.overT >= 8, e: () => c.log.some(e => e[0] === 'setHp' && e[1] === 145), s: () => c.log.some(e => e[0] === 'startFrenzy'), w: () => c.log.some(e => e[0] === 'gainUlt') }; let last = null; const seen = new Set();
  c.run(9.5, 20); assert.equal(c.LTAC.shr.act, null);
  for (let i = 0; i < 24; i++) {
    c.player.pos.set(0, 1.7, 0); c.run(36, 10); const q = c.LTAC.shr.act; assert.ok(q && q !== last); last = q; seen.add(q.k); c.log.length = 0; c.overT = 0;
    c.player.feet = q.y; c.player.pos.set(q.x + 0.5, q.y + 1.7, q.z); c.run(0.5); assert.ok(reward[q.k](), q.k); assert.equal(c.LTAC.shr.act, null); assert.equal(c.log.filter(e => e[0] === 'addScore').length, 1); c.player.feet = 0;
  }
  assert.equal(seen.size, 4); assert.equal(c.STATS.runes, 24);
});

test('the zip line takes the archer down smoothly, and jumping lets go', () => {
  for (const fps of FPS) for (const jump of [false, true]) {
    const c = level(), q = c.LTAC.zips[0].q, p = c.player; p.pos.set(q.ax - q.ux * 0.8 + q.uz * 0.5, 9.4, q.az - q.uz * 0.8 - q.ux * 0.5); p.feet = q.ay; c.moveInX = q.ux; c.moveInZ = q.uz; let step = 0, t = 0, drop = 0;
    for (let i = 0; i < fps * 6; i++) { const x = p.pos.x, z = p.pos.z, y = p.feet; c.keys[' '] = jump && t > 0.8; c.LTAC.afterMove(1 / fps); if (!c.LTAC.riding()) break; t += 1 / fps; step = Math.max(step, Math.hypot(p.pos.x - x, p.pos.z - z)); drop = Math.max(drop, Math.abs(p.feet - y)); }
    assert.ok(step < 14.5 / fps + 0.07, `${fps} fps: ${step} m in one frame`); assert.ok(drop < 0.55, `${fps} fps: ${drop} m drop`);
    if (jump) { assert.ok(t < 1 && p.vy > 0 && p.feet > 3); } else { assert.ok(t > 1.4 && t < 2.6, `ride ${t}`); assert.ok(Math.hypot(p.pos.x - q.ax - q.dx, p.pos.z - q.az - q.dz) < 0.6 && p.feet < 0.3); }
  }
});

test('camping up high draws rocks, and with a co-op server that does not know the traps they stay silent', () => {
  const hand = { x: 10, y: 1, z: 0 }, m0 = { gen: {}, genome: { weapon: 'club' }, seed: 1, atkPhase: 0, fists: { L: { getWorldPosition: v => v.set(hand.x, hand.y, hand.z) } } };
  const c = level(), m = c.troll(10, 0, m0); m._sg = true; Object.assign(c.player, { feet: 4.1, onGround: true });
  c.run(3); assert.equal(c.LTAC.siege(m, 1 / 60, 10), false); c.run(1);
  let threw = false, held = 0;
  c.run(6, 60, i => {                                                 // the order of the main loop: AI, then the pose moves the hand, then the rock is placed into it
    c.LTAC.siege(m, 1 / 60, 10); const rock = m._rock; hand.y = 1 + Math.sin(i); c.LTAC.carry(m);
    if (rock) { held++; assert.ok(Math.abs(rock.g.position.y - (hand.y - 0.10 * m.scale)) < 1e-9 && rock.g.position.x === hand.x, 'the rock is in the hand, and it leaves from there'); }
    threw = threw || c.LTAC.rocks.some(b => b.on);
  });
  assert.ok(threw && held > 30);
  c.player.feet = 0; c.run(4); assert.ok(c.LTAC.deckT < 1e-6); m._thr = 0; assert.equal(c.LTAC.siege(m, 1 / 60, 10), false);
  c.coop = true; c.run(0.1); assert.ok(c.TAC_T.every(q => !q.on)); c.LTAC.burst(c.LTAC.pods[0], 'fire'); c.LTAC.release(c.LTAC.logs[0]); assert.equal(c.LTAC.ignite(c.LTAC.tars[0]), false); assert.equal(c.zones.length, 0); assert.equal(c.LTAC.logs[0].st, 'armed'); assert.equal(c.LTAC.slow, 1);
  c.run(40, 10); assert.equal(c.LTAC.shr.act, null); for (let i = 0; i < 7; i++) assert.equal(c.LTAC.hot(i), 0);
});

test('in co-op a hit on a trap is only reported, and the answer of the server is shown without hurting anybody', () => {
  const c = level(), L = c.LTAC, told = []; c.coop = { proto: 2, sendTrap: q => told.push(q) }; c.toSpawn = 3;
  const pod = L.pods[3], log = L.logs[1], tar = L.tars[0], m = [c.troll(pod.q.x + 1, pod.q.z), c.troll(log.q.x, log.q.z), c.troll(tar.q.x, tar.q.z)];
  pod.tg.hit({ cs: 5, el: 'fire' }); log.tg.hit({ cs: 6, el: 'base' }); assert.deepEqual(JSON.parse(JSON.stringify(told)), [{ s: 5, k: 'pod', i: 3 }, { s: 6, k: 'log', i: 1 }]); assert.deepEqual([pod.grow, log.st], [1, 'armed'], 'nothing happens before the server says so');
  L.fx({ k: 'pod', i: 3, el: 'fire' }); L.fx({ k: 'log', i: 1 }); L.fx({ k: 'tar', i: 0, s: 'burn' }); assert.deepEqual([pod.grow, pod.tg.on, log.st, tar.st], [0, false, 'swing', 'burn']);
  c.run(1.2); assert.ok(Math.abs(log.th) < SHARED.TRAPS.log.up, 'it swings'); c.run(60, 20); assert.deepEqual(m.map(t => [t.alive, t.hp]), [[true, 64], [true, 64], [true, 64]]); assert.equal(c.zones.length, 0); assert.equal(c.log.filter(e => e[0] === 'damagePlayerFrom').length, 0);
  assert.ok(pod.grow > 0.9 && pod.grow < 1 && !pod.tg.on, 'it swells again, but only the server says when it is ripe'); L.fx({ k: 'pod', i: 3, up: 1 }); assert.deepEqual([pod.grow, pod.tg.on], [1, true]);
  L.fx({ k: 'log', i: 1, up: 1 }); assert.equal(log.st, 'armed'); L.fx({ k: 'tar', i: 0, s: 'wet' }); assert.equal(tar.st, 'wet');
  // a runestone: whoever stands in it gets it, the others only see it go out
  c.log.length = 0; L.fx({ k: 'rune', i: 2, up: 1 }); assert.equal(L.shr.act, L.shr.act && c.TPROPS.shrines[2]); L.fx({ k: 'rune', i: 2, p: 'other' }); assert.equal(L.shr.act, null); assert.equal(c.STATS.runes, undefined); L.fx({ k: 'rune', i: 0, up: 1 }); L.fx({ k: 'rune', i: 0, p: 'me' }); assert.equal(c.STATS.runes, 1); assert.equal(c.log.length, 0, 'what it gives comes with the state');
  // somebody who joins later sees the traps as they are, and a new game of ours does not disturb them
  const S = { pods: L.pods.map((_, i) => [i === 1 ? 0.4 : 1, 0]), logs: [[2, 0.5, 0, 1.5], [0, 0, 0, 0], [3, 1, 0, 4]], tars: [[2, 9], [0, 0]], rune: 3 }; L.sync(S); L.reset();
  assert.deepEqual([L.pods[1].grow, L.pods[1].tg.on, L.logs[0].st, L.logs[1].st, L.logs[2].st, L.tars[0].st, L.shr.act === c.TPROPS.shrines[3]], [0.4, false, 'raise', 'armed', 'cool', 'dry', true]);
  L.setPlan({ n: 4, main: 2, lanes: [2, 5] }, { n: 5, main: 1, lanes: [1] }); assert.equal(L.cur.main, 2); assert.equal(L.next.main, 1); const A = L.angles(40), angs = [c.CAVES[2].ang, c.CAVES[5].ang]; assert.equal(A.length, 40); assert.ok(A.every(a => angs.includes(a)));
  L.setPlan(undefined, null); assert.equal(L.cur.main, 2); assert.equal(L.next, null);
});

test('the painted stream of the game and the formula the server uses are the same water', () => {
  const { LEVEL } = level(); let wet = 0, off = 0, worst = 0;
  for (let x = -60; x <= 60; x += 0.25) for (let z = -60; z <= 60; z += 0.25) {
    const cx = Math.floor(x * 4) / 4 + 0.125, cz = Math.floor(z * 4) / 4 + 0.125, a = LEVEL.water(cx, cz), b = SHARED.inWater(cx, cz);   // the middle of a texel
    if (a) wet++; if (a !== b) { off++; worst = Math.max(worst, Math.abs(SHARED.shoreDist(cx, cz))); }
  }
  assert.ok(wet > 3000, `${wet} wet points`); assert.ok(off < 15 && worst < 0.02, `${off} points differ, up to ${worst.toFixed(3)} m from the shore`);
  const q = SHARED.nearestWater(-10, -2, 14); assert.ok(q && SHARED.inWater(q.x, q.z)); assert.equal(SHARED.nearestWater(0, 45, 8), null);
});

test('the server knows where the knots of the log traps hang', () => {
  SHARED.MAP.logs.forEach((q, i) => {   // the rope runs from the raised log to the stake beside the path
    const L = SHARED.TRAPS.log, ry = Math.atan2(q.ux, q.uz), side = i % 2 ? -1 : 1, lz = L.len * Math.sin(L.up), ly = L.y - L.len * Math.cos(L.up);
    const A = [side * 0.75, ly - 0.38, lz + 0.05], B = [side * 1.95, 0.55, lz + 1.5], K = A.map((v, k) => v + (B[k] - v) * 0.36), c = Math.cos(ry), s = Math.sin(ry), n = SHARED.logKnot(q, i);
    for (const [a, b] of [[n.x, q.x + K[0] * c + K[2] * s], [n.y, K[1]], [n.z, q.z - K[0] * s + K[2] * c]]) assert.ok(Math.abs(a - b) < 1e-9);
  });
});
