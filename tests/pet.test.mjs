// The wolf (src/shared/pet.js), on an empty field and among simple trolls: keeps to its owner, fights, obeys, can be stroked, never dies for good.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pet, PET, petLevel } from '../src/shared/pet.js';
import { Brain } from '../src/shared/brain.js';

const rng = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const owner = o => ({ x: 0, z: 0, fx: 0, fz: 1, feet: 0, alive: true, ...o });
const troll = o => ({ x: 0, z: 0, r: 0.6, hp: 1, scale: 1, role: 'line', small: false, runt: false, boss: false, elite: false, on: true, dead: false, foe: null, panicT: 0, ...o });
const world = (o, trolls = [], x = {}) => ({ owner: o, trolls, left: 0, free: () => true, move(p, ux, uz, s) { p.x += ux * s; p.z += uz * s; }, ...x });
function run(p, W, s, each) { const E = []; for (let t = 0; t < s; t += 1 / 60) { p.step(1 / 60, W); E.push(...p.events); p.events.length = 0; if (each && each(t, E) === false) break; } return E; }

test('it keeps beside its owner, in sight, and never blocks the middle of the view', () => {
  const o = owner(), W = world(o), p = new Pet('w', {}, rng(1)); p.place(-9, -7, 0);
  run(p, W, 6); assert.ok(far(p, o) < 3.6 && far(p, o) > 1.4, 'distance ' + far(p, o)); assert.ok(p.rest && p.v < 0.05);
  const ang = Math.abs(Math.atan2(p.x, p.z)); assert.ok(ang > 0.35 && ang < 1.3, 'beside the view: ' + ang);
  let worst = 0; run(p, W, 8, t => { o.x += 0; o.z += 8 / 60; if (t > 2.5) worst = Math.max(worst, far(p, o)); }); assert.ok(worst < 6.5, 'sprinting owner: ' + worst);
});

test('looking around does not send it running', () => {
  const o = owner(), W = world(o), p = new Pet('w', {}, rng(2)); p.place(2, 2, 0); run(p, W, 4);
  let way = 0, q = { x: p.x, z: p.z };
  run(p, W, 6, t => { const a = Math.sin(t * 5) * 0.7; o.fx = Math.sin(a); o.fz = Math.cos(a); way += far(p, q); q = { x: p.x, z: p.z }; });
  assert.ok(way < 1.5, 'walked ' + way);
});

test('it goes for trolls near its owner, bites them and springs back', () => {
  const o = owner(), m = troll({ x: 0, z: 8 }), W = world(o, [m]), p = new Pet('w', {}, rng(3)); p.place(2, 1, 0);
  const seen = new Set(), E = run(p, W, 8, () => { seen.add(p.mode); });
  const B = E.filter(e => e.k === 'bite'); assert.ok(B.length >= 4 && B.length <= 14, 'bites ' + B.length);
  assert.ok(B.every(e => e.m === m && e.dmg > 0)); assert.ok(seen.has('leap') && seen.has('hop') && seen.has('circle')); assert.ok(E.some(e => e.k === 'bark'));
});

test('far trolls are left alone unless it is sent at one', () => {
  const o = owner(), a = troll({ x: 0, z: 24 }), W = world(o, [a]), p = new Pet('w', {}, rng(4)); p.place(2, 1, 0);
  assert.equal(run(p, W, 4).filter(e => e.k === 'bite').length, 0);
  assert.ok(p.command(a)); const E = run(p, W, 6); assert.ok(E.filter(e => e.k === 'bite' && e.m === a).length >= 2);
  a.dead = true; run(p, W, 5); assert.ok(p.mode === 'follow' && far(p, o) < 5, p.mode + ' ' + far(p, o));
});

test('the order beats its own choice, calling back beats everything', () => {
  const o = owner(), near = troll({ x: 1, z: 5 }), sham = troll({ x: 6, z: 16, role: 'caster' }), W = world(o, [near, sham]), p = new Pet('w', {}, rng(5)); p.place(2, 1, 0);
  run(p, W, 1); p.command(sham); const E = run(p, W, 5).filter(e => e.k === 'bite'); assert.ok(E.length && E.filter(e => e.m === sham).length >= E.length - 1);
  p.command(null); run(p, W, 2.4); assert.equal(p.foe, null); assert.ok(far(p, o) < 5, 'after calling back ' + far(p, o));
});

test('small ones are dragged down, big ones are not', () => {
  const o = owner(), s = troll({ x: 0, z: 6, small: true }), W = world(o, [s]), p = new Pet('w', { xp: PET.xp[3] }, rng(6)); p.place(1, 1, 0);
  const E = run(p, W, 5, () => { if (p.mode === 'hold') assert.equal(s.heldBy, p); }); assert.ok(E.some(e => e.k === 'hold') && E.filter(e => e.k === 'maul').length >= 2);
  s.dead = true; run(p, W, 1); assert.equal(s.heldBy, null);
  const b = troll({ x: 0, z: 6, role: 'heavy', scale: 1.6, r: 1 }), W2 = world(o, [b]), q = new Pet('w', { lv: 5 }, rng(7)); q.place(1, 1, 0);
  assert.ok(!run(q, W2, 5).some(e => e.k === 'hold'));
});

test('it howls when many small ones come, and not all the time', () => {
  const o = owner(), L = [0, 1, 2, 3, 4, 5].map(i => troll({ x: i - 3, z: 6, small: true })), W = world(o, L), p = new Pet('w', { lv: 5 }, rng(8)); p.place(0.5, 2, 0);
  const E = run(p, W, 18).filter(e => e.k === 'howl'); assert.equal(E.length, 1); assert.ok(E[0].list.length >= 3 && E[0].list.length <= PET.howl.max);
  const young = new Pet('w', {}, rng(8)); young.place(0.5, 2, 0); assert.ok(!run(young, W, 12).some(e => e.k === 'howl'));
});

test('beaten down it lies for a while, gets up again, and nobody goes for it meanwhile', () => {
  const o = owner(), m = troll({ x: 30, z: 30 }), W = world(o, [m]), p = new Pet('w', {}, rng(9)); p.place(1, 1, 0);
  assert.ok(p.prey); p.hurt(9999); assert.equal(p.mode, 'down'); assert.ok(!p.prey && p.hp === 0); p.hurt(50); assert.equal(p.hp, 0); assert.equal(p.command(m), false);
  const E = run(p, W, PET.down - 1); assert.ok(!E.some(e => e.k === 'rise')); assert.ok(run(p, W, 3).some(e => e.k === 'rise')); assert.ok(p.hp >= p.max * PET.rise - 1 && p.prey);
});

test('stroking: it comes, sits, heals; its owner gains health once a wave; not in the middle of a fight', () => {
  const o = owner(), W = world(o), p = new Pet('w', {}, rng(10)); p.place(2.4, 2, 0); p.hp = 40;
  assert.ok(p.stroke(W)); let E = run(p, W, 5); const l = E.filter(e => e.k === 'love'); assert.equal(l.length, 1); assert.ok(l[0].first && l[0].heal === PET.love.owner && p.hp > 100);
  run(p, W, 1); assert.ok(p.stroke(W)); E = run(p, W, 5); assert.equal(E.find(e => e.k === 'love').heal, 0); p.wave(); assert.ok(p.stroke(W)); assert.ok(run(p, W, 5).find(e => e.k === 'love').first);
  W.trolls.push(troll({ x: 0, z: 4 })); assert.equal(p.stroke(W), false);
});

test('stroking helps it up when it is down', () => {
  const o = owner(), W = world(o, [troll({ x: 20, z: 20 })]), p = new Pet('w', {}, rng(11)); p.place(1, 1, 0); p.hurt(9999); run(p, W, 1);
  assert.ok(p.stroke(W)); const E = run(p, W, 4); assert.ok(E.some(e => e.k === 'love') && E.some(e => e.k === 'rise') && p.hp > p.max * 0.5 && p.mode === 'follow');
});

test('hurt badly it withdraws until it feels better, unless it is sent', () => {
  const o = owner(), m = troll({ x: 0, z: 9 }), W = world(o, [m]), p = new Pet('w', {}, rng(12)); p.place(0, 2, 0); run(p, W, 1); p.hurt((p.hp - p.max * 0.2) / PET.hurt);
  const E = run(p, W, 3); assert.ok(E.filter(e => e.k === 'bite').length <= 1 && p.mode === 'follow'); p.command(m); assert.ok(run(p, W, 3).some(e => e.k === 'bite'));
});

test('it never stays lost or stuck', () => {
  const o = owner({ x: 40 }), W = world(o), p = new Pet('w', {}, rng(13)); p.place(0, 0, 0); assert.ok(run(p, W, 0.1).some(e => e.k === 'warp')); assert.ok(far(p, o) < 4);
  const wall = world(owner({ x: 12 }), [], { move() {} }), q = new Pet('w', {}, rng(14)); q.place(0, 0, 0); assert.ok(run(q, wall, 4).some(e => e.k === 'warp'));
});

test('it learns from what it does; in co-op the level is fixed', () => {
  assert.deepEqual(PET.xp.map(petLevel), PET.xp.map((_, i) => i + 1));
  const p = new Pet('w', {}, rng(15)), m = troll({ x: 0, z: 3 }), W = world(owner(), [m]), d = p.dmg, h = p.max; p.place(0, 1, 0);
  run(p, W, 2); p.killed(m, true); p.killed(troll(), false); assert.equal(p.xp, PET.gain.kill); p.earn(20); assert.equal(p.lv, 3); assert.ok(p.dmg > d && p.max > h && p.events.some(e => e.k === 'level' && e.lv === 3));
  const c = new Pet('w', { lv: PET.coop }, rng(16)); c.earn(500); assert.equal(c.lv, PET.coop);
});

test('trolls: a few turn on the wolf, never the casters or the leaders', () => {
  const B = new Brain(rng(17)); B.wave(8); const L = []; for (let i = 0; i < 12; i++) L.push(B.add({ id: 'g' + i, type: i < 9 ? 'grunt' : i < 11 ? 'shaman' : 'brute', boss: i === 11, x: Math.cos(i) * 8, z: Math.sin(i) * 8 }));
  const me = { id: 'me', x: 0, z: 0, fx: 0, fz: 1, aim: null }, pet = { id: 'pet', pet: true, x: 1.5, z: 1, fx: 0, fz: 1, aim: null, pull: PET.pull }, W = { foes: [me, pet], left: 5 };
  for (let t = 0; t < 20; t += 1 / 30) { B.step(1 / 30, W, L); const on = L.filter(m => m.foe && m.foe.id === 'pet'); assert.ok(on.length <= PET.foes, on.length + ' on the pet'); assert.ok(on.every(m => m.role !== 'caster' && !m.boss)); }
  for (const m of L) { m.striking = false; B.bitten(m, pet); } const on = L.filter(m => m.foe.id === 'pet').length; assert.ok(on >= 1 && on <= PET.foes);
  W.foes = [pet]; for (let t = 0; t < 5; t += 1 / 30) B.step(1 / 30, W, L); assert.ok(L.slice(9).every(m => !m.foe));
});
