// The brain of the trolls (src/shared/brain.js) without the game: a flat field, simple walking and strike times.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Brain } from '../src/shared/brain.js';
import { TROLL_BASE } from '../src/shared/config.js';

const rng = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const REACH = { grunt: 2.3, scout: 1.5, brute: 2.6, shard: 1.8, wisp: 2.2, shaman: 2, spitter: 2 };
const SWING = { grunt: [1.05, 1.1], scout: [0.38, 0.55], brute: [1.5, 2.2], shard: [0.3, 0.8] };
const crosses = (a, b, c) => { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((c[0] - a.x) * dx + (c[1] - a.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a.x + dx * t - c[0], a.z + dz * t - c[1]) < c[2]; };

/** list: ['type:element', ...]; brain: false = everybody walks straight at the target, as they used to */
function battle({ wave = 8, list, secs = 25, seed = 5, foe, covers = [], traps = [], zones = [], tick, brain = true, start = 18, spread = 1.2, dt = 1 / 30 }) {
  const rnd = rng(seed), B = new Brain(rnd); B.wave(wave);
  const F = Object.assign({ id: 'p', x: 0, z: 0, fx: 0, fz: -1, aim: null }, foe);
  const W = { foes: [F], left: 0, covers, traps, zones, sees: (m, f) => !covers.some(c => crosses(m, f, c)), free: (x, z, r) => Math.hypot(x, z) < 50 && !covers.some(c => Math.hypot(c[0] - x, c[1] - z) < c[2] + r * 0.9), water: () => null };
  const T = list.map((q, i) => { const [type, el] = q.split(':'), b = TROLL_BASE[type], a = -Math.PI / 2 + (i / (list.length - 1 || 1) - 0.5) * spread, sp = Math.min((1.9 + wave * 0.12) * b.speedMul, 9);
    const m = B.add({ id: 't' + i, type, el: el || null, scale: b.scaleMul, r: 0.8 * b.scaleMul, reach: REACH[type], speed: sp, x: Math.cos(a) * start, z: Math.sin(a) * start });
    return { m, type, sp, cd: 0, atk: 0, hits: 0, wait: 0, longest: 0, ready: 1 + rnd() * 2, from: [] }; });
  const S = { T, B, F, hits: [], most: 0, events: [], gaps: [] };
  for (let t = 0; t < secs; t += dt) {
    if (tick) tick(t, S);
    const live = T.filter(q => q.m.hp > 0); for (const q of live) q.m.ready = q.ready;
    if (brain) B.step(dt, W, live.map(q => q.m)); else for (const { m } of live) Object.assign(m, { turn: true, go: false, pace: 1, foe: F, sees: true, mode: 'rush' });
    for (const e of B.events) { S.events.push({ ...e, t }); if (e.k === 'blink') { e.m.x = e.tx; e.m.z = e.tz; } } B.events.length = 0;
    let busy = 0;
    for (const q of live) {
      const m = q.m, dx = F.x - m.x, dz = F.z - m.z, d = Math.hypot(dx, dz) || 1, caster = !SWING[q.type]; q.cd -= dt;
      q.wait = d < 12 && !q.atk ? q.wait + dt : 0; q.longest = Math.max(q.longest, q.wait);
      if (q.atk > 0) { busy++; q.atk -= dt; if (q.atk <= 0) { q.atk = 0; m.striking = false; const hit = d < m.reach + 0.5; if (hit) { q.hits++; S.hits.push(t); q.from.push(m.face); } q.cd = SWING[q.type][1]; B.struck(m, hit); } continue; }
      if (caster) { if (m.sees && d < 17) q.ready -= dt; else q.ready = Math.max(0.45, q.ready - dt); if (q.ready <= 0) { q.ready = 2.5; S.events.push({ k: 'shot', id: m.id, t }); } }
      if (m.on === false) continue;
      let gx = F.x, gz = F.z, go = !caster; if (m.go) { gx = m.gx; gz = m.gz; go = true; } else if (caster) { go = d > 14 || d < 7; if (d < 7) { gx = m.x - dx; gz = m.z - dz; } }
      if (!m.go && !caster && d < m.reach) { if (m.turn && q.cd <= 0) { q.atk = SWING[q.type][0]; m.striking = true; } continue; }
      if (!go || (m.pace === 0 && !m.v)) continue;
      const o = brain ? B.around(m, gx, gz) : { x: gx, z: gz }; let ux = o.x - m.x, uz = o.z - m.z; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l;
      if (m.zig) { const c = Math.cos(m.zig), s = Math.sin(m.zig), x = ux * c - uz * s; uz = ux * s + uz * c; ux = x; }
      const st = Math.min(l, (m.v || q.sp * m.pace) * dt); m.x += ux * st; m.z += uz * st;
      for (const c of covers) { const a = m.x - c[0], b = m.z - c[1], e = Math.hypot(a, b), R = c[2] + m.r * 0.8; if (e < R) { m.x = c[0] + a / e * R; m.z = c[1] + b / e * R; } }
    }
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) { const a = live[i].m, b = live[j].m, dx = b.x - a.x, dz = b.z - a.z, e = Math.hypot(dx, dz) || 1e-3, R = (a.r + b.r) * 0.82; if (e < R) { const k = (R - e) / 2 / e; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; } }
    S.most = Math.max(S.most, busy);
    if (t > 10) { const a = live.map(q => Math.atan2(q.m.z - F.z, q.m.x - F.x)).sort((x, y) => x - y); let g = 0; a.forEach((v, i) => { g = Math.max(g, i ? v - a[i - 1] : v + Math.PI * 2 - a[a.length - 1]); }); S.gaps.push(g * 180 / Math.PI); }
  }
  return S;
}
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i * 17 + 5));
const pack = n => Array(n).fill('grunt');

test('a pack surrounds its target instead of coming from one side', () => {
  const old = mean(many(4, seed => mean(battle({ list: pack(9), wave: 10, seed, brain: false }).gaps)));
  const now = mean(many(4, seed => mean(battle({ list: pack(9), wave: 10, seed }).gaps)));
  assert.ok(now < 100, `largest open side ${now.toFixed(0)} degrees`);
  assert.ok(old > now + 40, `before ${old.toFixed(0)}, now ${now.toFixed(0)}`);
});

test('they take turns, everybody gets one, and the fight does not calm down', () => {
  for (const seed of [5, 22, 39]) {
    const S = battle({ list: pack(10), wave: 12, seed, secs: 30 }), dull = S.T.filter(q => !q.m.smart).length;
    assert.ok(S.most <= S.B.turns + 1 + dull, `${S.most} strike at once, ${S.B.turns} turns, ${dull} dull ones`);
    assert.ok(S.T.every(q => q.hits >= 2), 'each lands blows: ' + S.T.map(q => q.hits));
    assert.ok(Math.max(...S.T.map(q => q.longest)) < 9, 'nobody stands around for long');
    let gap = 0; S.hits.forEach((t, i) => { if (i) gap = Math.max(gap, t - S.hits[i - 1]); }); assert.ok(gap < 2.5, `longest pause ${gap.toFixed(1)} s`);
  }
});

test('the last three of a wave stop playing games and charge', () => {
  const S = battle({ list: ['grunt', 'grunt:ice', 'grunt:poison'], wave: 12, secs: 12, tick: (t, s) => { s.F.aim = { k: 1, x: 0, y: 1.7, z: 0, dx: s.T[0].m.x, dy: 0, dz: s.T[0].m.z }; } });
  assert.ok(S.T.every(q => q.m.mode === 'rush' && q.m.turn)); assert.equal(S.events.filter(e => e.k === 'dodge').length, 0);
});

test('fire: never waits, rages below half health, and water puts it out', () => {
  const S = battle({ list: ['grunt:fire', 'grunt:fire', ...pack(6)], wave: 9, secs: 14, tick: (t, s) => { if (t > 5) s.T[0].m.hp = 0.4; if (t > 9) s.T[0].m.wet = true;
    if (t > 6 && t < 9) assert.ok(s.T[0].m.rage && s.T[0].m.pace > 1.3); for (const q of s.T.slice(0, 2)) assert.notEqual(q.m.mode, 'ring'); } });
  assert.equal(S.T[0].m.rage, false); assert.deepEqual(S.events.filter(e => e.id === 't0').map(e => e.k), ['rage', 'douse']);
  assert.ok(S.T[1].hits >= mean(S.T.slice(2).map(q => q.hits)), 'the berserker strikes more often than the pack');
});

test('ice: the shield stops the front, not the head, not the back; fire and blows break it sooner', () => {
  const shots = (el, melee) => { const B = new Brain(() => 0.3); B.wave(8); const m = B.add({ id: 'i', type: 'grunt', el: 'ice', x: 0, z: 0 }); m.foe = { id: 'p', x: 0, z: 10 }; assert.ok(m.shell); assert.equal(B.block(m, { head: true, dmg: 0.2, el, x: 0, z: 10 }), 1); assert.equal(B.block(m, { dmg: 0.2, el, x: 0, z: -10 }), 1); let n = 0; while (m.shell && n < 50) { n++; assert.ok(B.block(m, { dmg: 0.12, el, melee, x: 0, z: 10 }) < 0.7); } assert.equal(B.events.at(-1).k, 'shatter'); return n; };
  const base = shots('base'), fire = shots('fire'), blow = shots('base', true);
  assert.ok(base >= 3 && base <= 5, `plain arrows: ${base}`); assert.ok(fire <= 2 && blow <= 2, `fire ${fire}, blows ${blow}`);
});

test('poison: comes from behind, stabs once and backs off in a cloud', () => {
  const S = battle({ list: ['grunt:poison', 'scout:poison', ...pack(5)], wave: 14, secs: 30, seed: 3 });
  const P = S.T.slice(0, 2).filter(q => q.m.smart); assert.ok(P.length);
  for (const q of P) { assert.ok(q.from[0] < -0.2, `the first stab lands in the back (${q.from[0]})`); assert.ok(S.events.some(e => e.k === 'gas' && e.id === q.m.id)); }
  const turned = battle({ list: ['grunt:poison', 'scout:poison', ...pack(5)], wave: 14, secs: 9, seed: 3, tick: (t, s) => { const m = s.T[0].m, l = Math.hypot(m.x, m.z) || 1; s.F.fx = m.x / l; s.F.fz = m.z / l; } });
  assert.equal(turned.T[0].hits, 0, 'whoever looks at it keeps it away for a while');
});

const aimAt = (s, q, k = 1) => { const m = q.m, l = Math.hypot(m.x, m.z) || 1; s.F.aim = { k, x: 0, y: 1.7, z: 0, dx: m.x / l, dy: 0, dz: m.z / l }; };
test('being aimed at: they jump aside now and then, never all the time; a half drawn bow does not impress them', () => {
  let n = 0, late = 0; for (const seed of [1, 2, 3, 4, 5, 6]) { const S = battle({ list: pack(8), wave: 9, secs: 20, seed, tick: (t, s) => aimAt(s, s.T[(t / 2.5 | 0) % 8]) }); n += S.events.filter(e => e.k === 'dodge').length; late += battle({ list: pack(8), wave: 9, secs: 20, seed, tick: (t, s) => aimAt(s, s.T[(t / 2.5 | 0) % 8], 0.2) }).events.filter(e => e.k === 'dodge').length; }
  assert.ok(n >= 3 && n <= 6 * 5, `${n} jumps in 6 x 20 s`); assert.equal(late, 0);
});

test('lightning blinks out of the aim, but not when it is wet', () => {
  const run = wet => { let n = 0; for (const seed of [1, 2, 3, 4, 5, 6]) { const S = battle({ list: [...Array(4).fill('grunt:lightning'), ...pack(4)], wave: 14, secs: 14, seed, tick: (t, s) => { for (const q of s.T) q.m.wet = wet; aimAt(s, s.T[(t / 2 | 0) % 4]); } }); for (const e of S.events) if (e.k === 'blink') { n++; assert.ok(Math.hypot(e.tx - e.x, e.tz - e.z) < 3); } } return n; };
  assert.ok(run(false) >= 4); assert.equal(run(true), 0);
});

test('brutes cover their head when you aim at them for too long', () => {
  const S = battle({ list: ['brute', 'brute', ...pack(4)], wave: 14, secs: 12, start: 24, tick: (t, s) => aimAt(s, s.T[0]) }), g = S.events.filter(e => e.k === 'guard');
  if (S.T[0].m.smart) { assert.ok(g.length >= 1); const m = S.T[0].m; m.guard = 1; m.shell = null; assert.equal(S.B.block(m, { head: true, dmg: 0.1, x: 0, z: 0 }), 0.5); assert.equal(S.B.block(m, { head: false, dmg: 0.1, x: 0, z: 0 }), 1); }
});

test('casters shoot from behind cover: hidden while they get ready, out for the shot', () => {
  const covers = [[-3, -11, 0.8, 4], [3, -11.5, 0.9, 4], [8, -9, 0.8, 4]], S = battle({ list: ['spitter', 'wisp', ...pack(5)], wave: 16, secs: 25, covers, seed: 9, tick: (t, s) => { for (const q of s.T.slice(0, 2)) { q.m.wit = 0; q.m.smart = true; s.seen = (s.seen || 0) + (q.m.mode === 'cover' ? 1 : 0); } } });
  assert.ok(S.seen > 60, 'they do hide'); assert.ok(S.events.filter(e => e.k === 'shot').length >= 8, 'and still shoot');
});

test('small ones walk behind a brute until it is close', () => {
  let n = 0; battle({ list: ['brute', ...pack(5)], wave: 14, secs: 9, start: 30, spread: 0.2, tick: (t, s) => { for (const q of s.T) if (q.m.mode === 'escort') { n++; assert.ok(q.m.big.role === 'heavy'); } } });
  assert.ok(n > 30);
});

// (boldT up to 1.6 s belongs to those who have just lost the big one they walked behind)
test('a leader calls everybody to charge, and dying in the middle of the roar stops it', () => {
  const list = ['brute', ...pack(8)], calls = kill => { let bold = 0, roars = 0; for (const seed of [2, 4, 6, 8]) { const S = battle({ list, wave: 9, secs: 24, seed, tick: (t, s) => { if (kill && s.T[0].m.act === 'roar') { s.T[0].m.on = false; } bold = Math.max(bold, s.T.filter(q => q.m.boldT > 2).length); } }); roars += S.events.filter(e => e.k === 'roar').length; } return { bold, roars }; };
  const a = calls(false), b = calls(true); assert.ok(a.roars >= 1 && a.bold >= 3, JSON.stringify(a)); assert.equal(b.bold, 0);
});

test('fear: the death of a leader or a massacre makes the small ones run, not the berserkers', () => {
  let n = 0; for (const seed of [1, 2, 3, 4]) { const S = battle({ list: ['brute', ...pack(6), 'grunt:fire', 'grunt:fire'], wave: 9, secs: 14, seed, tick: (t, s) => { if (t > 9 && !s.done) { s.done = true; for (const q of s.T) { q.m.x = q.m.x * 0.3; q.m.z = q.m.z * 0.3; } s.T[0].m.hp = 0; s.B.died(s.T[0].m); } } }); for (const e of S.events) if (e.k === 'panic') { n++; assert.ok(!e.m.el, 'fire knows no fear'); assert.equal(e.why, 'leader'); } }
  assert.ok(n >= 4, `${n} ran`);
});

test('traps: once one of them died in it, the smart ones walk round it until the next wave', () => {
  const B = new Brain(rng(4)); B.wave(6); const traps = [{ k: 'pod', x: 0, z: 0, r: 3.4, live: true }], m = B.add({ id: 'a', type: 'grunt', x: 0, z: -8 }), f = B.add({ id: 'b', type: 'grunt', el: 'fire', x: 0, z: -8 }); m.smart = f.smart = true; m.wit = 1;
  B.step(0.1, { foes: [], left: 9, traps, zones: [] }, [m, f]);
  assert.equal(B.around(m, 0, 8).hit, false, 'nobody knows yet'); const dead = B.add({ id: 'c', type: 'grunt', x: 0, z: 1 }); B.died(dead, 'pod'); assert.equal(B.events.at(-1).k, 'learn');
  const o = B.around(m, 0, 8); assert.ok(o.hit && Math.hypot(o.x, o.z) > 3.4); assert.equal(B.around(f, 0, 8).hit, false, 'berserkers do not care');
  traps[0].live = false; assert.equal(B.around(m, 0, 8).hit, false, 'a spent trap is no danger'); traps[0].live = true; B.wave(7); assert.equal(B.around(m, 0, 8).hit, false, 'the next wave knows nothing');
});

test('two players: the trolls share out their targets and do not change their mind every second', () => {
  const B = new Brain(rng(3)); B.wave(12); const foes = [{ id: 'a', x: -6, z: 0, fx: 1, fz: 0 }, { id: 'b', x: 6, z: 0, fx: -1, fz: 0 }], L = Array.from({ length: 12 }, (_, i) => B.add({ id: 'm' + i, type: 'grunt', x: -2 + i * 0.3, z: 20 }));
  const W = { foes, left: 5, free: () => true, sees: () => true }; let changes = 0; const last = new Map();
  for (let t = 0; t < 10; t += 0.05) { B.step(0.05, W, L); for (const m of L) { if (last.get(m) && last.get(m) !== m.foe.id) changes++; if (m.foe) last.set(m, m.foe.id); } }
  const n = L.filter(m => m.foe.id === 'a').length; assert.ok(n >= 3 && n <= 9, `${n} of 12 on the left one`); assert.ok(changes < 12 * 4);
});

test('the first waves stay simple: most trolls just run at you', () => {
  let smart = 0; for (const seed of many(20, s => s)) { const B = new Brain(rng(seed)); B.wave(1); for (let i = 0; i < 10; i++) smart += B.add({ id: 'x' + i, type: 'grunt' }).smart ? 1 : 0; }
  assert.ok(smart / 200 < 0.35, `${smart / 2} % are smart in the first wave`);
});
