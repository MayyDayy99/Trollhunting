const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { root, trollgen, game, between: cut } = require('./source.cjs');
const between = (start, end) => cut(start, end, 'animation');

class Transform {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { Object.assign(this, { x, y, z }); return this; }
  setScalar(v) { return this.set(v, v, v); }
  copy(v) { return this.set(v.x, v.y, v.z); }
  clone() { return new Transform(this.x, this.y, this.z); }
}
class Joint {
  position = new Transform();
  rotation = new Transform();
  scale = new Transform(1, 1, 1);
  userData = {};
}
const ctx = vm.createContext({
  THREE: { Object3D: Joint },
  lerp: (a, b, t) => a + (b - a) * t,
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
});
// Execute the shipped clips and game adapter, not a second implementation.
vm.runInContext(between('const easeOutCubic = t =>', '/* ---------------------------------------------------------- kombinatorika'),
  ctx);
vm.runInContext('this.TrollGen = { anim };', ctx);
vm.runInContext(between('function motionRig(m)', 'const ATK = {\n  gruntSmash'), ctx);
vm.runInContext(between('function fxSteps(owner', 'const trailPoint='), ctx);

function monster(caste = 'grunt', weapon = 'club') {
  const pair = () => ({ L: new Joint(), R: new Joint() });
  const gen = {
    g: new Joint(), pelvis: new Joint(), torso: new Joint(), head: new Joint(), jaw: new Joint(),
    legs: pair(), knees: pair(), ankles: pair(), arms: pair(), elbows: pair(), fists: pair(),
    genome: { caste, weapon, atk: 'overhead', lean: 0.1, asym: 0.1, torsoW: 1, wraith: caste === 'wisp' },
  };
  gen.pelvis.position.y = 0.95;
  gen.torso.position.y = 1.3;
  return Object.assign({}, gen, {
    gen, typeId: caste, type: {}, seed: 42, hp: 100, maxHp: 100, speed: 2, scale: 1,
    walkPhase: 0, atkPhase: 0, atkT: 0, atkDur: 1,
  });
}
function walk(fps, speed = 2) {
  const m = monster();
  ctx.motionRig(m);
  for (let i = 0; i < fps * 2; i++) {
    m.g.position.z += speed / fps;
    ctx.animateMonster(m, 1 / fps);
  }
  return m;
}

// Independent forward kinematics (three.js XYZ Euler order): positions relative to the shoulder, in the ground frame.
const rotate = (r, v) => {
  let [x, y, z] = v, c = Math.cos(r.z), s = Math.sin(r.z);
  [x, y] = [x * c - y * s, x * s + y * c];
  c = Math.cos(r.y); s = Math.sin(r.y); [x, z] = [x * c + z * s, -x * s + z * c];
  c = Math.cos(r.x); s = Math.sin(r.x); [y, z] = [y * c - z * s, y * s + z * c];
  return [x, y, z];
};
const add = (a, b) => a.map((v, i) => v + b[i]);
const PHI = 1.15;                                   // haft tilt inside the fist (GRIP_PHI)
function inGround(m, side, fist) {                  // a point given in the fist frame -> ground frame
  const splay = { x: 0, y: 0, z: (side === 'R' ? 1 : -1) * (m.genome.caste === 'brute' ? 0.34 : 0.18 + 0.1 * (m.genome.torsoW - 0.8)) };
  let p = add(rotate(m.fists[side].rotation, fist), [0, -0.44, 0]);
  p = add(rotate(m.elbows[side].rotation, p), [0, -0.46, 0]);
  p = rotate(splay, rotate(m.arms[side].rotation, p));
  return rotate(m.pelvis.rotation, rotate(m.torso.rotation, p));
}
const hand = (m, side) => { const [x, y, z] = inGround(m, side, [0, 0, 0]); return { x, y, z }; };
function haft(m, side) {                            // direction of the weapon head, seen from the ground
  const a = inGround(m, side, [0, 0, 0]), b = inGround(m, side, [0, Math.cos(PHI), Math.sin(PHI)]);
  return { x: b[0] - a[0], y: b[1] - a[1], z: b[2] - a[2] };
}

test('gait follows travelled distance at 30, 60 and 120 fps, including reverse and slow movement', () => {
  for (const fps of [30, 60, 120]) {
    const m = walk(fps);
    assert.ok(Math.abs(m._motion.phase - 12.4) < 1e-8);
    assert.ok(Math.abs(m.g.position.z - 4) < 1e-8, 'clip must not overwrite world position');
    assert.ok(Math.abs(m.knees.L.rotation.x - walk(60).knees.L.rotation.x) < 0.08);
    assert.ok(Math.abs(walk(fps, 0.5)._motion.phase - 3.1) < 1e-8);
    assert.ok(Math.abs(walk(fps, -2)._motion.phase + 12.4) < 1e-8);
  }
});

test('standing still stops the gait; teleport corrections are bounded without moving the world root', () => {
  const m = walk(60), phase = m._motion.phase;
  for (let i = 0; i < 180; i++) ctx.animateMonster(m, 1 / 60);
  assert.equal(m._motion.phase, phase);
  assert.ok(m._motion.weight < 1e-8);
  m.g.position.set(100, 4, -200);
  ctx.animateMonster(m, 1 / 60);
  assert.deepEqual([m.g.position.x, m.g.position.y, m.g.position.z], [100, 4, -200]);
  assert.ok(Math.abs(m._motion.phase - phase) < 0.5);
});

test('freeze preserves every articulated pose even when legacy AI writes an arm rotation', () => {
  const m = walk(60), pose = Array.from(m._motion.pose);
  m.frozenSolid = 1;
  m.arms.R.rotation.x = 2;
  ctx.animateMonster(m, 1 / 30);
  assert.deepEqual(Array.from(m._motion.pose), pose);
  m._motion.nodes.forEach((n, i) => {
    assert.deepEqual([n.rotation.x, n.rotation.y, n.rotation.z, n.position.x, n.position.y, n.position.z],
      pose.slice(i * 6, i * 6 + 6));
  });
});

test('all melee clips reach weapon impact on the existing damage fraction, not the demo timing', () => {
  for (const [caste, weapon, kind, hit, style] of [
    ['grunt', 'club', 'gruntSmash', 0.55, 'overhead'],
    ['brute', 'maul', 'bruteSlam', 0.5, 'slam'],
    ['scout', 'daggers', 'scoutClaw', 0.3, 'claw'],
    ['shard', 'spear', 'shardJab', 0.45, 'thrust'],
    ['wisp', 'none', 'wispBite', 0.45, 'bite'],
  ]) {
    const m = monster(caste, weapon), reference = monster(caste, weapon);
    m.g.position.set(3, 0, -8);
    m.g.rotation.y = 1.2;
    m.atkPhase = hit;
    m.atkKind = kind;
    if (caste === 'brute') { m.rooted = 0.5; m.atkHit = true; }
    ctx.animateMonster(m, 1 / 60);
    reference.genome.atk = style;
    ctx.TrollGen.anim.attack(reference, (caste === 'brute' ? 0.6 : 0.53) + 0.125);
    for (const side of ['L', 'R']) {
      assert.equal(m.fists[side].rotation.x, reference.fists[side].rotation.x, kind);
      assert.equal(m.elbows[side].rotation.x, reference.elbows[side].rotation.x, kind);
    }
    assert.deepEqual([m.g.position.x, m.g.position.z, m.g.rotation.y], [3, -8, 1.2]);
    assert.equal(m.hp, 100);
    assert.equal(m.atkT, 0);
  }
});

test('every armed swing starts raised and lands in front of the troll with the weapon pointing at the target', () => {
  const anim = ctx.TrollGen.anim;
  for (const [caste, weapon, kind] of [
    ['grunt', 'club', 'gruntSmash'], ['grunt', 'axe', 'gruntSmash'], ['grunt', 'flail', 'gruntSmash'], ['grunt', 'spear', 'gruntSmash'],
    ['brute', 'maul', 'bruteSlam'], ['brute', 'trunk', 'bruteSlam'], ['brute', 'axe', 'bruteSlam'],
    ['scout', 'daggers', 'scoutClaw'], ['scout', 'spear', 'scoutClaw'], ['scout', 'club', 'scoutClaw'], ['shard', 'club', 'shardJab'],
  ]) for (const base of weapon === 'spear' ? ['thrust'] : ['overhead', 'sweep', 'backhand']) {
    const name = `${caste}/${weapon}/${base}`, heavy = caste === 'brute', hit = (heavy ? 0.6 : 0.53) + 0.125;
    const m = monster(caste, weapon); m.genome.atk = base; m.genome.atk = anim.styleFor(m.genome, kind);
    anim.idle(m, 0); anim.attack(m, hit);
    const h = hand(m, 'R'), w = haft(m, 'R');
    assert.ok(h.z > 0.25, `${name}: the hand strikes forward (z ${h.z.toFixed(2)})`);
    assert.ok(w.z > 0.6, `${name}: the weapon points at the target (z ${w.z.toFixed(2)})`);
    anim.idle(m, 0); anim.attack(m, heavy ? 0.54 : 0.46);
    assert.ok(Math.max(h.z - hand(m, 'R').z, w.z - haft(m, 'R').z) > 0.45, `${name}: the wind-up is drawn back`);
  }
});

test('two-handed weapons keep both hands on the haft through the whole swing', () => {
  const anim = ctx.TrollGen.anim;
  for (const [weapon, at] of [['maul', -0.31], ['trunk', -0.31]]) {
    const m = monster('brute', weapon); m.genome.atk = 'slam';
    const X = 0.47 + 0.12, k = 1.15, along = [0, Math.cos(PHI), Math.sin(PHI)], grip = [0, -Math.sin(PHI), Math.cos(PHI)].map(v => v * 0.13);
    for (let u = 0.45; u <= 0.85; u += 0.02) {
      anim.idle(m, 0); anim.attack(m, u);
      const R = inGround(m, 'R', add(grip, along.map(v => v * at * k))), L = inGround(m, 'L', grip);
      const shoulders = rotate(m.pelvis.rotation, rotate(m.torso.rotation, [2 * X, 0, 0]));
      const gap = Math.hypot(...R.map((v, i) => v + shoulders[i] - L[i]));
      assert.ok(gap < 0.14, `${weapon} at ${u.toFixed(2)}: the left hand is ${gap.toFixed(2)} m off the haft`);
    }
  }
});

test('every weapon survives every action: poses stay finite and the raised weapon flows into the strike', () => {
  const kinds = { grunt: 'gruntSmash', brute: 'bruteSlam', scout: 'scoutClaw', shard: 'shardJab', wisp: 'wispBite', shaman: null, spitter: null };
  const actions = {
    idle() {}, walk(m) { m.g.position.z += m.speed / 60; }, raise(m) { m._preRaise = Math.min(1, m._preRaise + 0.05); },
    dash(m) { m.dashTimer = 0.2; }, cast(m) { m.casting = 0.4; m.type = { castWind: 1 }; }, beam(m) { m.beaming = true; }, recoil(m) { m._castRecoil = 1; }, spit(m) { m.rangedTimer = 0.1; },
    slam(m, i) { m.bossState = { kind: 'slam', t: i / 20, wind: 1 }; }, rocks(m, i) { m.bossState = { kind: 'rocks', t: i / 15, wind: 1.25 }; }, roots(m, i) { m.bossState = { kind: 'roots', t: i / 20, wind: 1.25 }; },
    charge(m, i) { m.bossState = { kind: 'charge', t: i / 15, wind: 1.05 }; }, recover(m, i) { m.bossState = { kind: 'recover', t: i / 15, duration: 1.7 }; },
  };
  for (const caste of Object.keys(kinds)) for (const weapon of caste === 'wisp' ? ['none'] : ['none', 'club', 'axe', 'flail', 'spear', 'maul', 'trunk', 'boulder', 'daggers', 'shield', 'staff']) {
    for (const [name, act] of Object.entries(actions)) {
      const m = monster(caste, weapon); m._preRaise = 0;
      for (let i = 0; i < 30; i++) { act(m, i); ctx.animateMonster(m, 1 / 60); }
      for (const n of ctx.motionRig(m).nodes) assert.ok([n.rotation.x, n.rotation.y, n.rotation.z, n.position.x, n.position.y, n.position.z].every(Number.isFinite), `${caste}/${weapon}/${name}`);
    }
    if (!kinds[caste]) continue;
    // raised weapon -> strike: no visible snap on the first frames of the blow
    const m = monster(caste, weapon); m._preRaise = 1;
    for (let i = 0; i < 60; i++) ctx.animateMonster(m, 1 / 60);
    let before = hand(m, 'R'); m.atkKind = kinds[caste]; m.atkDur = { grunt: 1.05, brute: 1.5 }[caste] || 0.4;
    const start = { grunt: 0.4, brute: 0.4 }[caste] || 0.1;
    for (let i = 1; i <= 3; i++) {
      m.atkPhase = start + i / 60 / m.atkDur; m.atkT = m.atkPhase * m.atkDur; ctx.animateMonster(m, 1 / 60);
      const now = hand(m, 'R'), step = Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z);
      assert.ok(step < (i === 1 ? 0.3 : 0.95), `${caste}/${weapon}: the hand jumps ${step.toFixed(2)} m on frame ${i} of the blow`); before = now;
    }
  }
});

test('every ranged shot is announced: a full wind-up at every frame rate, and only while the troll sees its target', () => {
  const wind = vm.runInContext('SHOT_WIND', ctx), prep = vm.runInContext('shotPrep', ctx);
  assert.ok(wind >= 0.4, 'the player needs time to react');
  for (const fps of [20, 60, 144]) {
    const m = { rangedTimer: 1 }, dt = 1 / fps;
    for (let i = 0; i < fps * 3; i++) {                                   // the target is behind cover
      assert.equal(ctx.shotClock(m, dt, false, 2.6), false, 'no shot through cover');
      assert.equal(prep(m), 0, 'no wind-up without a target');
    }
    let t = 0, last = 0;
    while (!ctx.shotClock(m, dt, true, 2.6)) { t += dt; assert.ok(prep(m) >= last); last = prep(m); }
    assert.ok(Math.abs(t + dt - wind) < dt + 1e-9, `${fps} fps: the wind-up takes ${(t + dt).toFixed(2)} s`);
    assert.equal(m.rangedTimer, 2.6); assert.equal(m._castRecoil, 1);
    m.rangedTimer = wind * 0.3; const before = prep(m);                   // the target dives behind cover half way through
    ctx.shotClock(m, dt, false, 2.6);
    assert.ok(prep(m) < before && prep(m) > before - 0.35, 'the arm is lowered, it does not snap back');
  }
});

test('a stun breaks the shot, the spell and the ray: afterwards the whole wind-up can be seen again', () => {
  const wind = vm.runInContext('SHOT_WIND', ctx), prep = vm.runInContext('shotPrep', ctx), dt = 1 / 60;
  for (const left of [0.01, 0.2, wind - 0.01]) {
    const m = { rangedTimer: left, casting: 0.3, beaming: true }; ctx.breakShot(m);
    assert.equal(prep(m), 0); assert.equal(m.casting, 0); assert.equal(m.beaming, false);
    let t = 0; while (!ctx.shotClock(m, dt, true, 2.6)) t += dt;
    assert.ok(t + dt >= wind - 1e-6, `only ${t.toFixed(2)} s of wind-up after the stun`);
  }
  const pause = { rangedTimer: 1.5, casting: 0 }; ctx.breakShot(pause);
  assert.equal(pause.rangedTimer, 1.5, 'the pause between two shots does not change');
});

test('the wisp raises its palm and the spitter leans back with an opening mouth before they shoot', () => {
  const at = (caste, timer, recoil) => {
    const m = monster(caste, 'none'); m.rangedTimer = timer;
    for (let i = 0; i < 30; i++) { m.rangedTimer = timer; m._castRecoil = recoil; ctx.animateMonster(m, 1 / 60); }
    return m;
  };
  const rest = at('wisp', 2, 0), up = at('wisp', 0.03, 0), shot = at('wisp', 2, 0.75);
  assert.ok(hand(up, 'R').y > hand(rest, 'R').y + 0.5, 'the palm goes up');
  assert.ok(Math.abs(hand(up, 'L').y - hand(rest, 'L').y) < 0.25, 'only the casting hand');
  assert.ok(hand(shot, 'R').z > hand(rest, 'R').z + 0.2, 'and strikes towards the target');
  const calm = at('spitter', 2, 0), back = at('spitter', 0.03, 0), spit = at('spitter', 2, 0.75);
  assert.ok(back.torso.rotation.x < calm.torso.rotation.x - 0.25 && back.jaw.rotation.x > calm.jaw.rotation.x + 0.2, 'leans back, mouth open');
  assert.ok(spit.torso.rotation.x > calm.torso.rotation.x + 0.3, 'and throws itself forward');
  // the release swings through in a few frames instead of jumping from one pose to the other
  for (const [caste, side] of [['wisp', 'R'], ['shaman', 'R']]) {
    const m = monster(caste, caste === 'shaman' ? 'staff' : 'none'); m.type = { castWind: 1 };
    for (let i = 0; i < 40; i++) { if (caste === 'shaman') m.casting = 0.01; else m.rangedTimer = 0.01; ctx.animateMonster(m, 1 / 60); }
    m.casting = 0; m.rangedTimer = 2; let before = hand(m, side), total = 0;
    for (let i = 0; i < 6; i++) {
      m._castRecoil = Math.max(0, 1 - i / 15); ctx.animateMonster(m, 1 / 60);
      const now = hand(m, side), d = Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z);
      assert.ok(d < 0.42, `${caste}: the hand jumps ${d.toFixed(2)} m in one frame`); total += d; before = now;
    }
    assert.ok(total > 0.35, `${caste}: there is a strike to see (${total.toFixed(2)} m)`);
  }
});

test('healing does not trigger a hit reaction, and hit recoil decays instead of accumulating', () => {
  const m = walk(60);
  m.hp -= 20;
  ctx.animateMonster(m, 1 / 60);
  assert.ok(m._motion.hit > 0);
  for (let i = 0; i < 120; i++) ctx.animateMonster(m, 1 / 60);
  assert.ok(m._motion.hit < 1e-8);
  m.hp = 100;
  ctx.animateMonster(m, 1 / 60);
  assert.ok(m._motion.hit < 1e-8);
});

test('death blends from the last living pose and relaxes articulated joints', () => {
  const m = walk(60), nodes = m._motion.nodes;
  m._deathPose = nodes.map(n => n.rotation.clone());
  m._deathPelvis = m.pelvis.position.clone();
  m._deathElbows = { L: m.elbows.L.rotation.x, R: m.elbows.R.rotation.x };
  m._deathKnees = { L: m.knees.L.rotation.x, R: m.knees.R.rotation.x };
  m._deathWrists = { L: m.fists.L.rotation.x, R: m.fists.R.rotation.x };
  m.deathStyle = 'crumple';
  nodes.forEach(n => n.rotation.set(1, 1, 1));
  ctx.animateDeathJoints(m, 0);
  nodes.forEach((n, i) => assert.deepEqual(n.rotation, m._deathPose[i]));
  ctx.animateDeathJoints(m, 0.6);
  assert.equal(m.knees.L.rotation.x, 1.9);
  assert.equal(m.elbows.L.rotation.x, -1.1);
  assert.equal(m.pelvis.position.y, 0.95);
});

test('FX emission count is frame-rate independent and catch-up is bounded', () => {
  for (const rate of [30, 60]) {
    for (const fps of [20, 30, 60, 120, 144]) {
      const owner = {};
      let total = 0;
      for (let i = 0; i < fps * 3; i++) total += ctx.fxSteps(owner, 'acc', 1 / fps, rate);
      assert.equal(total, rate * 3, `${rate} particles/sec at ${fps} fps`);
    }
  }
  const owner = {};
  assert.equal(ctx.fxSteps(owner, 'acc', 10, 60), 6);
  assert.equal(ctx.fxSteps(owner, 'acc', 0, 60), 0);
});

test('boss states drive full slam follow-through, charge coil, and deep exhausted crouch', () => {
  const m = monster('brute', 'maul');
  m.boss = true;
  ctx.motionRig(m);
  // Windup raises both hands above the shoulders
  m.bossState = { kind: 'slam', t: 0.85, wind: 1.0 };
  for (let i = 0; i < 15; i++) ctx.animateMonster(m, 1 / 60);
  for (const side of ['L', 'R']) assert.ok(hand(m, side).y > 0.3, 'slam windup raises the weapon overhead');
  // The strike lands low and IN FRONT of the troll, not behind its back
  m.bossState = { kind: 'slam', t: 1.08, wind: 1.0 };
  for (let i = 0; i < 15; i++) ctx.animateMonster(m, 1 / 60);
  for (const side of ['L', 'R']) {
    const h = hand(m, side);
    assert.ok(h.y < -0.3 && h.z > (side === 'R' ? 0.3 : 0.1), `slam completes a downward smash in front (${side} ${h.y.toFixed(2)} / ${h.z.toFixed(2)})`);
  }
  // Exhausted recovery drops pelvis into a clear staggered crouch
  m.bossState = { kind: 'recover', t: 0.5, duration: 1.7 };
  for (let i = 0; i < 20; i++) ctx.animateMonster(m, 1 / 60);
  assert.ok(m.pelvis.position.y < 0.82 && m.knees.L.rotation.x > 0.5, 'exhausted boss visibly crouches');
});

test('the concatenated troll generator and game each compile as one module body', () => {
  // Mirrors the build: each folder becomes one module, so it must be valid as a single scope.
  // (Wrapped in a function so vm can parse it as a script; modules are always strict.)
  new vm.Script('(function(){"use strict";const global=this;\n' + trollgen + '\n})');
  new vm.Script('(function(){"use strict";\n' + game + '\n})');
  const served = path.join(root, 'mp-server', 'public', 'mohas-roham.html');
  assert.ok(!fs.existsSync(served) || !/src\/main\.js/.test(fs.readFileSync(served, 'utf8')),
    'mp-server/public/mohas-roham.html must be a built file (npm run build), never the source entry');
});
