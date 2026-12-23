// Fizika: a játékos mozgása, a sepert ütközés és a testek érintkezése a valódi forrásból kivágva, képkockaszám-függetlenül.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { between } = require('./source.cjs');
const SHARED = require('../src/shared/config.js');

class Vec {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { Object.assign(this, { x, y, z }); return this; }
  copy(v) { return this.set(v.x, v.y, v.z); }
  sub(v) { return this.set(this.x - v.x, this.y - v.y, this.z - v.z); }
  add(v) { return this.set(this.x + v.x, this.y + v.y, this.z + v.z); }
  length() { return Math.hypot(this.x, this.y, this.z); }
  addScaledVector(v, s) { return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s); }
}
const FPS = [20, 30, 60, 144];

function world(solids = '') {
  const ctx = vm.createContext({
    Math, SHARED, THREE: { Vector3: Vec },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)), lerp: (a, b, t) => a + (b - a) * t,
    GROUND_Y: 0, BOUND_R: 54.5, PLAYER_R: 0.42, STEP: 0.55, GRAV: 9.2, JUMP_V: 5.2,
    SOLIDS: [], SHOTS: [], monsters: [], dashT: 0, dashX: 0, dashZ: 0,
    player: { pos: new Vec(0, 1.7, 0), yaw: 0, feet: 0, vy: 0, onGround: true, jumpReady: true, alive: true },
    gravWeight: m => m.w, coopIsRemote: m => !!m.remote,
  });
  for (const [a, b] of [['const OVERHEAD = 2.2;', 'function crateGeo('], ['const solidTop=', '/* ---- sepert ütközés vége ---- */'],
    ['const ARROW_TIP=', '/* ===================== '], ['const _orientLook=', 'const HIT_CHIPS='], ['function orientArrow(', '\n}\n'],
    ['const BODY_K=', '// ===== TÁMADÁS-PÓZOK:'], ['function walkBlocked(', '// ANTI-BESZORULÁS (második lépés)']]) {
    let src = between(a, b, 'physics'); if (b === '\n}\n') src += '\n}\n';
    vm.runInContext(src, ctx);
  }
  // a dobozos / hengeres testek ugyanazokkal a függvényekkel kerülnek a világba, mint a játékban
  vm.runInContext(between('function solidCyl(', 'const OVERHEAD = 2.2;', 'physics') + solids, ctx);
  return ctx;
}
const run = (c, code) => vm.runInContext(code, c);
const troll = (x, z, w = 1, extra = {}) => ({ alive: true, dying: 0, w, bodyR: 0.8, bodyCY: 1.45, headR: 0.5, headCY: 2.1, g: { position: new Vec(x, 0, z) }, ...extra });
const spacing = (a, b) => Math.hypot(a.g.position.x - b.g.position.x, a.g.position.z - b.g.position.z);

test('jump height is the same at every frame rate', () => {
  for (const fps of FPS) {
    const c = world(); let top = 0, landed = 0;
    for (let i = 0; i < fps * 2; i++) { const fell = run(c, `movePlayerY(${1 / fps}, ${i === 0})`); top = Math.max(top, c.player.feet); if (fell) landed = fell; }
    assert.ok(Math.abs(top - 1.47) < 0.012, `${fps} fps: ${top}`);
    assert.equal(c.player.feet, 0); assert.equal(c.player.onGround, true);
    assert.ok(landed < -4.7 && landed > -5.7, `landing speed ${landed}`);
  }
});

test('walking down stairs keeps the player on the ground, walking off an edge does not', () => {
  for (const fps of FPS) {
    const c = world('for(let i=0;i<8;i++) solidBox(i+0.5,0,0.5,2,{top:3.6-i*0.45,climb:true}); solidBox(-10,0,2,2,{top:4,climb:true});');
    c.player.pos.x = 0.2; c.player.feet = 3.6;
    for (let i = 0; i < fps * 2; i++) { run(c, `slidePlayer(${4.6 / fps},0); movePlayerY(${1 / fps},false)`); assert.equal(c.player.onGround, true, `${fps} fps, x=${c.player.pos.x}`); }
    assert.ok(c.player.feet < 0.1);
    c.player.pos.x = -9; c.player.pos.z = 0; c.player.feet = 4; let air = 0;
    for (let i = 0; i < fps * 2; i++) { run(c, `slidePlayer(${4.6 / fps},0); movePlayerY(${1 / fps},false)`); if (!c.player.onGround) air++; }
    assert.ok(air > fps * 0.5); assert.equal(c.player.feet, 0);
  }
});

test('the head stops at a plank overhead instead of passing through it', () => {
  for (const fps of FPS) {
    const c = world('solidBox(0,0,3,3,{top:2.7,bottom:2.4,abot:2.4,climb:true});'); let top = 0;
    for (let i = 0; i < fps * 2; i++) { run(c, `movePlayerY(${1 / fps}, ${i === 0})`); top = Math.max(top, c.player.feet); }
    assert.ok(top + 1.82 <= 2.4 + 1e-6, `${fps} fps: ${top}`); assert.equal(c.player.feet, 0);
  }
});

test('a fast slide cannot skip over a thin post and stays inside the arena', () => {
  const c = world('solidCyl(3,0,0.12,{});');
  run(c, 'slidePlayer(8,0)');
  assert.ok(Math.hypot(c.player.pos.x - 3, c.player.pos.z) >= 0.12 + 0.42 - 1e-6);
  assert.ok(c.player.pos.x < 3);
  run(c, 'player.pos.set(50,1.7,0); slidePlayer(20,0)');
  assert.ok(Math.hypot(c.player.pos.x, c.player.pos.z) <= 54.5 + 1e-9);
});

test('arrows hit thin trunks, planks and walls at every frame rate, and fly through real gaps', () => {
  for (const fps of FPS) {
    const c = world(`solidCyl(0,-10,0.55,{mob:true,ar:[0.36,0.55,1.1],atop:4.4}); solidBox(10,-10,2,2,{top:4.1,bottom:3.6,abot:3.6,climb:true});
      shotStrip(20,-10,Math.SQRT1_2,Math.SQRT1_2,0.4,1,2,2.14); solidBox(30,-10,1,1,{top:3,noArrow:true});`);
    const hits = (x, y, dy = 0) => {
      const p = { x, y, z: 0 }, v = { x: 0, y: dy, z: -52 };
      for (let i = 0; i < fps; i++) {
        const q = { x: p.x + v.x / fps, y: p.y + v.y / fps, z: p.z + v.z / fps };
        const t = run(c, `sweepSolids(${p.x},${p.y},${p.z},${q.x},${q.y},${q.z},0)`);
        if (t < 1) return p.z + (q.z - p.z) * t;
        Object.assign(p, q);
      }
      return null;
    };
    assert.ok(Math.abs(hits(0, 1.4) + 9.7) < 0.15, 'trunk');
    assert.equal(hits(0.45, 3), null, 'beside the tapering trunk');
    assert.equal(hits(0, 5), null, 'above the trunk');
    assert.ok(Math.abs(hits(10, 3.9) + 8) < 1e-6, 'deck edge');
    assert.equal(hits(10, 2), null, 'under the deck');
    assert.ok(hits(20, 2.05) !== null, 'diagonal plank');
    assert.equal(hits(21.3, 2.05), null, 'beside the diagonal plank');
    assert.equal(hits(30, 1.5), null, 'walk-only wall');
  }
});

test('the arrow stops at whatever comes first: troll in front of a tree, tree in front of a troll, or the ground', () => {
  for (const fps of FPS) {
    const c = world('solidCyl(0,-10,0.55,{mob:true,atop:4.4});');
    const shoot = (z, y = 1.45) => { c.monsters.length = 0; c.monsters.push(troll(0, z));
      c.a = { prev: new Vec(0, y, 0), g: { position: new Vec(0, y, 0) }, vel: new Vec(0, 0, -52), hitSet: new Set() };
      for (let i = 0; i < fps; i++) { c.a.prev.copy(c.a.g.position); c.a.g.position.addScaledVector(c.a.vel, 1 / fps); const h = run(c, 'arrowSweep(a)'); if (h.kind) return { kind: h.kind, head: h.head, mul: h.mul, z: c.a.prev.z - 52 / fps * h.t }; }
      return { kind: '' }; };
    const front = shoot(-8.6); assert.equal(front.kind, 'troll'); assert.equal(front.head, false); assert.ok(Math.abs(front.z + 7.8) < 1e-6);
    assert.equal(shoot(-12).kind, 'solid');
    const head = shoot(-5, 2.3); assert.equal(head.kind, 'troll'); assert.equal(head.head, true); assert.equal(head.mul, 2);
    const leg = shoot(-5, 0.3); assert.equal(leg.mul, 0.6);
    c.a = { prev: new Vec(5, 0.5, 0), g: { position: new Vec(5, -0.5, -1) }, vel: new Vec(0, -10, -10), hitSet: new Set() };
    assert.equal(run(c, 'arrowSweep(a)').kind, 'ground');
    // ugyanazt a trollt egy repülésben csak egyszer találja el
    c.monsters.length = 0; const m = troll(0, -5); c.monsters.push(m); c.a = { prev: new Vec(0, 1.4, 0), g: { position: new Vec(0, 1.4, -9) }, vel: new Vec(0, 0, -52), hitSet: new Set([m]) };
    assert.equal(run(c, 'arrowSweep(a)').kind, '');
  }
});

test('the arrow flies tip first and stays planted with its tip in the surface', () => {
  const c = world();
  // Object3D.lookAt: a +Z tengely néz a célra; a nyíl hegye a -Z felén van
  c.a = { g: { position: new Vec(1, 2, 3), lookAt(v) { this.target = new Vec(v.x, v.y, v.z); } }, vel: new Vec(0, 3, -4) };
  run(c, 'orientArrow(a)');
  const plusZ = new Vec().copy(c.a.g.target).sub(c.a.g.position);
  assert.ok(plusZ.x * c.a.vel.x + plusZ.y * c.a.vel.y + plusZ.z * c.a.vel.z < 0, 'the feathers (+Z) must point backwards');
  run(c, 'plantArrow(a, 0.14)');
  assert.ok(Math.abs(c.a.g.position.z - (3 + 0.8 * 0.4)) < 1e-9); assert.equal(c.a.stuck, true);
});

test('enemy shots land in the same place at every frame rate, and cover stops them', () => {
  const land = (fps, solids) => { const c = world(solids); c.player.pos.set(0, 1.7, -12);
    c.b = { g: { position: new Vec(0, 1.5, 0) }, vel: new Vec(0, 4.4, -12), life: 0 }; let kind = '';
    for (let i = 0; i < fps * 3 && !kind; i++) kind = run(c, `flyShot(b,${1 / fps},GRAV,0.7,0.4,1.6)`);
    return { kind, z: c.b.g.position.z }; };
  const ref = land(240, ''); assert.equal(ref.kind, 'player');
  for (const fps of FPS) {
    const free = land(fps, ''); assert.equal(free.kind, 'player'); assert.ok(Math.abs(free.z - ref.z) < 0.45, `${fps} fps: ${free.z} / ${ref.z}`);
    const cover = land(fps, 'solidCyl(0,-9,0.5,{mob:true,atop:4});'); assert.equal(cover.kind, 'solid'); assert.ok(Math.abs(cover.z + 8.42) < 0.05);
    // tüzérségi ív: a talajba csapódás helye sem függ a képkockaszámtól
    const c = world(); c.player.alive = false; c.b = { g: { position: new Vec(0, 2, 0) }, vel: new Vec(6, 7, 0), life: 0 }; let k = '';
    for (let i = 0; i < fps * 4 && !k; i++) k = run(c, `flyShot(b,${1 / fps},GRAV,0.7,0.4,1.6)`);
    const T = (7 + Math.sqrt(49 + 2 * 9.2 * 1.9)) / 9.2; assert.equal(k, 'ground'); assert.ok(Math.abs(c.b.g.position.x - 6 * T) < 0.12, `${fps} fps: ${c.b.g.position.x} / ${6 * T}`);
  }
});

test('trolls push each other apart by weight, without teleporting', () => {
  for (const fps of FPS) {
    const c = world(), light = troll(0, 0, 0), heavy = troll(0.3, 0, 2); c.monsters.push(light, heavy);
    let px = 0, step = 0; for (let i = 0; i < fps; i++) { run(c, `separateMonsters(${1 / fps})`); step = Math.max(step, Math.abs(light.g.position.x - px)); px = light.g.position.x; }
    assert.ok(spacing(light, heavy) >= 1.6 * 0.82 - 0.01); assert.ok(step <= 9 / fps + 1e-9);
    assert.ok(Math.abs(light.g.position.x) > 3 * Math.abs(heavy.g.position.x - 0.3), 'the light one gives way');
  }
  const c = world(), a = troll(1, 1), b = troll(1, 1); c.monsters.push(a, b); for (let i = 0; i < 60; i++) run(c, 'separateMonsters(1/60)');
  assert.ok(spacing(a, b) > 1.2, 'exactly overlapping trolls separate too');
});

test('trolls shoved aside do not end up inside a wall', () => {
  const c = world('solidCyl(1.2,0,0.6,{mob:true});'), a = troll(-0.6, 0), b = troll(-0.2, 0); c.monsters.push(a, b);
  for (let i = 0; i < 120; i++) run(c, 'separateMonsters(1/60)');
  assert.ok(Math.hypot(b.g.position.x - 1.2, b.g.position.z) >= 0.6 + 0.72 - 1e-6); assert.ok(spacing(a, b) >= 1.25);
});

test('the player cannot walk through a troll, shoves small ones, and is blocked by big ones', () => {
  for (const fps of FPS) for (const w of [0, 1, 2]) {
    const c = world(), m = troll(0, -4, w); c.monsters.push(m);
    let min = 9; for (let i = 0; i < fps * 2; i++) { run(c, `slidePlayer(0,${-4.6 / fps}); bumpTrolls(${1 / fps})`); min = Math.min(min, Math.hypot(c.player.pos.x - m.g.position.x, c.player.pos.z - m.g.position.z)); }
    assert.ok(min >= 0.42 + 0.8 * 0.75 - 0.25, `${fps} fps, weight ${w}: ${min}`);
    const moved = -4 - m.g.position.z; if (w === 0) assert.ok(moved > 3, `small troll shoved ${moved}`); if (w === 2) assert.ok(moved < 2.2, `big troll shoved ${moved}`);
  }
  // fölé ugorva nem lök oldalra; befagyott troll nem mozdul
  const c = world(), m = troll(0, 0, 0, { frozenSolid: 2 }); c.monsters.push(m); c.player.pos.z = 0.5; c.player.feet = 2.5; run(c, 'bumpTrolls(1/60)'); assert.equal(c.player.pos.z, 0.5);
  c.player.feet = 0; for (let i = 0; i < 60; i++) run(c, 'bumpTrolls(1/60)'); assert.ok(Math.abs(m.g.position.z) < 0.03); assert.ok(c.player.pos.z > 0.95);
});

test('a troll that presses into a gap narrower than itself stops at its mouth, wherever it comes from', () => {
  const gaps = {
    'two columns': 'solidCyl(-1.15,0,0.5,{mob:true}); solidCyl(1.15,0,0.5,{mob:true});', 'big and small': 'solidCyl(-2,0,1.6,{mob:true}); solidCyl(0.9,0.2,0.4,{mob:true});',
    'two boxes': 'solidBox(-2,0,1.5,1.2,{mob:true}); solidBox(1.6,0.3,1.4,1.6,{mob:true});', 'deck beside a step': 'solidBox(0,1.8,1.9,1.8,{mob:true}); solidBox(0,-0.7,1.8,0.5,{mob:true});',
    'column in front of a box': 'solidBox(0,2,2,1,{mob:true}); solidCyl(0.2,0.1,0.5,{mob:true});', 'three posts': 'solidCyl(-1,0,0.4,{mob:true}); solidCyl(1,0,0.4,{mob:true}); solidCyl(0,1.3,0.4,{mob:true});',
  };
  for (const [name, code] of Object.entries(gaps)) for (const r of [0.41, 0.72, 0.99, 1.22]) {
    const c = world(code), solids = run(c, 'SOLIDS');
    for (let k = 0; k < 24; k++) {
      const a = k * Math.PI / 12 + 0.07, ux = Math.cos(a) * 0.08, uz = Math.sin(a) * 0.08; let p = { x: -ux * 75, z: -uz * 75 };
      for (let i = 0; i < 115; i++) {
        const q = run(c, `pushMob(${p.x + ux},${p.z + uz},${r})`), step = Math.hypot(q.x - p.x, q.z - p.z); p = { x: q.x, z: q.z };
        const deep = Math.max(...solids.map(s => SHARED.reach(s, p.x, p.z, r)));
        assert.ok(deep < 0.046, `${name}, r ${r}, direction ${k}: ${deep.toFixed(2)} m inside a wall`); assert.ok(step < 0.25, `${name}, r ${r}, direction ${k}: jumped ${step.toFixed(2)} m`);
      }
    }
  }
});

test('a troll that is let go inside a wall comes out on the nearest side', () => {
  const c = world('solidBox(0,0,3,1,{mob:true}); solidCyl(4,0,1.4,{mob:true});');
  for (const [x, z, X, Z] of [[0.5, 0.6, 0.5, 1.72], [-2.7, 0.1, -3.72, 0.1], [4, 0.9, 4, 2.12]]) {
    const q = run(c, `pushMob(${x},${z},0.72)`); assert.ok(Math.hypot(q.x - X, q.z - Z) < 0.06, `${x},${z} -> ${q.x.toFixed(2)},${q.z.toFixed(2)}`);
  }
  const free = run(c, 'pushMob(-9,3,0.72)'); assert.equal(free.x, -9); assert.equal(free.z, 3);
});

test('trolls walk around long obstacles instead of pushing against them', () => {
  const walls = { 'fallen trunk': 'for(let i=-4;i<=4;i++) solidCyl(i*1.1,0,1.3,{mob:true});', 'crate wall': 'solidBox(0,0,4,0.6,{top:1.8,mob:true});', 'two trees': 'solidCyl(-1,0,0.6,{mob:true}); solidCyl(1,0,0.6,{mob:true});' };
  for (const [name, code] of Object.entries(walls)) for (const side of [1, -1]) {
    const c = world(code); c.p = new Vec(0.3, 0, -5); c.a = { side, x: 0, z: 1, dodge: 0 }; let t = 0, timer = 0, dist = 9, path = 0;
    for (; t < 14 && dist > 1; t += 1 / 30) {
      const dx = 0 - c.p.x, dz = 5 - c.p.z; dist = Math.hypot(dx, dz);
      if ((timer -= 1 / 30) <= 0) { timer = 0.3; c.a.x = dx / dist; c.a.z = dz / dist; run(c, `detour(a,p,${dist},0.72)`); }
      const x = c.p.x, z = c.p.z, q = run(c, `pushMob(${x + c.a.x * 2.4 / 30},${z + c.a.z * 2.4 / 30},0.72)`); path += Math.hypot(q.x - x, q.z - z); c.p.set(q.x, 0, q.z);
    }
    assert.ok(dist <= 1, `${name}, side ${side}: stopped ${dist.toFixed(1)} m away`); assert.ok(path < 22, `${name}: ${path.toFixed(1)} m walked`);
  }
});
