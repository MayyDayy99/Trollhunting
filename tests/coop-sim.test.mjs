// The rules of the co-op server (mp-server/sim.js and the modules behind it) without sockets and without waiting: the clock is passed
// in, so whole waves run in a moment. What goes over the wire is tested in coop-server.test.cjs, the paths of the trolls in coop-nav.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../mp-server/sim.js';
import { addTroll } from '../mp-server/trolls.js';
import { EYE } from '../mp-server/combat.js';
import { BOW, MELEE, HITZONE, TRAPS, ORBS, STORM, FRENZY, PET, MAP, PROTO, waveHp, logKnot, inWater } from '../src/shared/config.js';

const DT = 0.05, near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} instead of ${b} (±${e})`);
const dice = seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

// A running game. `calm`: no troll comes by itself and the wave does not end, the test places them.
function game({ n = 1, map, seed = 1, wave = 1, calm = true, pets = [] } = {}) {
  const room = Object.assign(G.makeGame(dice(seed)), { code: 'TEST', max: 4 }), w = { room, now: 0, fx: [], out: [] };
  w.P = Array.from({ length: n }, (_, i) => G.addPlayer(room, { id: 'p' + i, name: 'P' + i, pet: pets[i] }));
  w.send = (msg, p = w.P[0]) => G.onMessage(room, p, msg, w.now);
  w.collect = () => { w.fx.push(...room.fx.splice(0)); w.out.push(...room.out.splice(0).map(o => o.msg)); };
  w.run = (t, each) => { for (let k = Math.round(t / DT); k > 0; k--) { w.now += DT; if (each && each() === false) break; G.step(room, DT, w.now); w.collect(); } return w; };
  w.of = (k, e) => w.fx.filter(f => f.k === k && (e === undefined || f.e === e));
  w.stand = (x, z, feet = 0, more, p = w.P[0]) => w.send({ t: 'player_state', pos: { x, y: feet + EYE, z }, yaw: 0, pitch: 0, ...more }, p);
  w.troll = (type, x, z, o) => addTroll(room, type, x, z, { hp: 1000, speed: 0, scale: 1, ...o });
  assert.equal(w.send({ t: 'start', map }), null);
  if (wave > 1) { room.wave = wave; room.brain.wave(wave); }
  if (calm) { room.waveToSpawn = 99; room.spawnTimer = Infinity; }
  for (const p of w.P) { p.freeT = 0; p.pos = { x: 0, y: EYE, z: 0 }; } w.collect(); w.fx.length = w.out.length = 0;
  let shots = 0;
  /** Lets an arrow go that will pass (x, y, z), with the bow fully drawn; returns its number. */
  w.shoot = (x, y, z, { el = 'base', perfect = false, charge = 1, p = w.P[0], wait = 2 } = {}) => {
    if (wait) w.run(wait);
    const v = (BOW.v0 + BOW.v1 * charge) * (perfect ? BOW.perfect.v : 1), dx = x - p.pos.x, dz = z - p.pos.z, h = Math.hypot(dx, dz); let T = h / v;
    for (let i = 0; i < 6; i++) T = Math.hypot(h, y - p.pos.y + 0.5 * BOW.gravity * T * T) / v;
    const s = ++shots, dir = { x: dx / T / v, y: (y - p.pos.y + 0.5 * BOW.gravity * T * T) / T / v, z: dz / T / v };
    assert.equal(w.send({ t: 'arrow_fired', s, from: p.pos, dir, charge, perfect, el }, p), null); return s;
  };
  /** ... at a troll that stands still, and tells about the hit. */
  w.hit = (m, { zone = 'b', p = w.P[0], ...o } = {}) => {
    const y = m.scale * (zone === 'h' ? HITZONE.head[m.type][0] : zone === 'l' ? HITZONE.leg.y : HITZONE.body.y), s = w.shoot(m.pos.x, y, m.pos.z, { p, ...o });
    return w.send({ t: 'hit', s, monsterId: m.id, zone }, p);
  };
  return w;
}

/* ===================== honest players ===================== */

// Somebody who plays far away from the server: sees everything late, runs, dashes, shoots at what is on the screen and reports what the
// arrows hit there. Messages arrive in order, with jitter, and now and then the connection hangs and delivers everything in one bunch.
class Remote {
  constructor(w, p, rnd, o) { Object.assign(this, { w, p, rnd, o, in: [], out: [], inAt: 0, outAt: 0, snaps: [], arrows: [], s: 0, a: rnd() * 6, r: 9, charge: 0, cd: 0, sent: 0, refused: [], hits: 0, stallT: 6 + rnd() * 6, alive: true, me: { x: 0, z: 0 } }); }
  lag() { return this.o.ping * (0.6 + this.rnd() * 0.8) + (this.stalled > this.w.now ? this.stalled - this.w.now : 0); }
  send(msg) { this.outAt = Math.max(this.outAt, this.w.now + this.lag()); this.out.push([this.outAt, structuredClone(msg)]); }
  receive(state) { this.inAt = Math.max(this.inAt, this.w.now + this.lag()); this.in.push([this.inAt, state]); }
  deliver() {
    const t = this.w.now;
    while (this.in.length && this.in[0][0] <= t) this.snaps.push({ t, state: this.in.shift()[1] });
    if (this.snaps.length > 60) this.snaps.splice(0, 20);
    while (this.out.length && this.out[0][0] <= t) { const msg = this.out.shift()[1], why = this.w.send(msg, this.p); if (why && why !== 'gone' && why !== 'down') this.refused.push(`${msg.t}: ${why}`); if (msg.t === 'hit' && !why) this.hits++; }
  }
  // the trolls as they are drawn: 110 ms behind the newest state that has arrived (src/game/29-coop.js)
  seen() {
    const t = this.w.now - 0.11, S = this.snaps; let i = S.length - 1; while (i > 0 && S[i].t > t) i--;
    const a = S[i], b = S[i + 1]; if (!a) return []; const k = b ? Math.min(1, Math.max(0, (t - a.t) / Math.max(1e-6, b.t - a.t))) : 0;
    return a.state.map(m => { const n = b && b.state.find(o => o.id === m.id); return n ? { ...m, x: m.x + (n.x - m.x) * k, z: m.z + (n.z - m.z) * k, vx: (n.x - m.x) / DT, vz: (n.z - m.z) / DT } : { ...m, vx: 0, vz: 0 }; });
  }
  frame(dt) {
    const { rnd, w } = this;
    if ((this.stallT -= dt) < 0) { this.stalled = w.now + this.o.stall * rnd(); this.stallT = 8 + rnd() * 8; }
    this.deliver();
    if (!w.room.players.has(this.p.id) || !this.p.alive) { if (!this.down) { this.down = true; this.send({ t: 'respawn' }); } this.arrows = []; return; } this.down = false;
    // round and round, sprinting, sometimes a dash (25 m/s for 0.18 s), up and down
    this.dash = this.dash > 0 ? this.dash - dt : rnd() < dt / 3 ? 0.18 : 0; this.a += (this.dash > 0 ? 25 : 8) / this.r * dt; const x = Math.cos(this.a) * this.r, z = Math.sin(this.a) * this.r, y = EYE + Math.max(0, Math.sin(w.now * 2.2)) * 1.1;
    this.me = { x, y, z };
    if ((this.sent -= dt) <= 0) { this.sent = 0.05; this.send({ t: 'player_state', pos: { x, y, z }, yaw: this.yaw || 0, pitch: 0, k: Math.min(1, this.charge), el: 'base' }); }
    const T = this.seen();
    this.cd -= dt; if (this.cd <= 0) this.charge += dt * BOW.draw;
    if (this.charge >= 1 && T.length) {
      const m = T[(rnd() * T.length) | 0], v = (BOW.v0 + BOW.v1) * BOW.perfect.v, head = rnd() < 0.4, Y = m.scale * (head ? HITZONE.head[m.type][0] : HITZONE.body.y); let t = 0, dx, dy, dz;
      for (let i = 0; i < 6; i++) { dx = m.x + m.vx * t - x; dz = m.z + m.vz * t - z; dy = Y - y + 0.5 * BOW.gravity * t * t; t = Math.hypot(dx, dy, dz) / v; }
      const l = Math.hypot(dx, dy, dz), dir = { x: dx / l, y: dy / l, z: dz / l }, from = { x: x + dir.x * 0.6, y: y - 0.05, z: z + dir.z * 0.6 };
      this.yaw = Math.atan2(-dx, -dz); this.send({ t: 'arrow_fired', s: ++this.s, from, dir, charge: 1, perfect: true, el: 'base' }); this.arrows.push({ s: this.s, ...from, vx: dir.x * v, vy: dir.y * v, vz: dir.z * v, t: 0 });
      this.charge = 0; this.cd = BOW.cd;
    }
    this.arrows = this.arrows.filter(a => {
      for (let k = 0; k < 4; k++) {   // the arrow against the round shapes of the trolls on the screen
        const h = dt / 4; a.x += a.vx * h; a.y += a.vy * h; a.z += a.vz * h; a.vy -= BOW.gravity * h;
        for (const m of T) {
          const [hy, hr] = HITZONE.head[m.type], S = m.scale, d = (Y, R) => Math.hypot(a.x - m.x, a.y - Y * S, a.z - m.z) < R * S + 0.12;
          const zone = d(hy, hr) ? 'h' : d(HITZONE.body.y, HITZONE.body.r) ? 'b' : d(HITZONE.leg.y, HITZONE.leg.r) ? 'l' : null;
          if (zone) { this.send({ t: 'hit', s: a.s, monsterId: m.id, zone }); return false; }
        }
      }
      return (a.t += dt) < BOW.life && a.y > 0;
    });
  }
}
test('an honest hit is never refused, however bad the connection is', () => {
  let shots = 0, hits = 0;
  for (const [ping, stall, seed] of [[0.02, 0, 1], [0.12, 0.6, 2], [0.3, 1.5, 3]]) {
    const w = game({ n: 3, calm: false, seed }), rnd = dice(seed + 50), R = w.P.map(p => new Remote(w, p, rnd, { ping, stall }));
    for (let f = 0; f < 60 * 100; f++) {
      w.now += 1 / 60; for (const r of R) r.frame(1 / 60);
      if (f % 3 === 0) { G.step(w.room, DT, w.now); w.collect(); const S = w.room.monsters.map(m => ({ id: m.id, type: m.type, scale: m.scale, x: m.pos.x, z: m.pos.z })); for (const r of R) r.receive(S); }
    }
    for (const r of R) { shots += r.s; hits += r.hits; assert.deepEqual(r.refused, [], `${ping * 1000} ms: refused`); }
    assert.ok(w.room.wave >= 4, `the three of them got to wave ${w.room.wave}`);
  }
  assert.ok(hits > 250 && hits / shots > 0.45, `${hits} hits with ${shots} shots`);
});

/* ===================== and the others ===================== */

test('the damage comes from the bow, not from the message; a head counts only where the arrow passed the head', () => {
  const w = game({ wave: 1 }), m = w.troll('grunt', 0, -12), full = BOW.dmg0 + BOW.dmg1, blow = o => { const hp = m.hp; assert.equal(w.hit(m, o), null); return hp - m.hp; };
  m.mind.shell = null; assert.equal(blow({}), full); near(blow({ zone: 'h' }), full * BOW.zone.h, 1e-6, 'head'); near(blow({ zone: 'l' }), full * BOW.zone.l, 1e-6, 'leg');
  near(blow({ perfect: true }), full * BOW.perfect.dmg, 1e-6, 'perfect shot'); near(blow({ charge: 0.2 }), BOW.dmg0 + BOW.dmg1 * 0.2, 1e-6, 'hardly drawn');
  const claim = (msg, ...at) => { const s = w.shoot(...at), hp = m.hp, why = w.send({ t: 'hit', s, monsterId: m.id, dmg: 1e9, mul: 1e9, ...msg }); return [why, Math.round((hp - m.hp) * 1000) / 1000]; };
  assert.deepEqual(claim({ zone: 'b' }, 0, 1.4, -12), [null, full], 'the damage in the message is ignored');
  assert.deepEqual(claim({ zone: 'h', headshot: true }, 0, 0.3, -12), [null, full], 'into the feet is no head shot');
  assert.deepEqual(claim({ zone: 'b' }, 6, 1.4, -12), ['miss', 0]); assert.deepEqual(claim({ zone: 'b' }, 0, 6.5, -12), ['miss', 0]); assert.deepEqual(claim({ zone: 'b' }, 0, 1.4, 12), ['miss', 0]);
  w.collect(); const told = w.out.filter(o => o.t === 'hit').at(-1); assert.deepEqual([told.id, told.monsterId, told.dmg, told.headshot, told.killed], ['p0', m.id, full, false, false]);
});

test('one arrow strikes once, and no faster than the bow can be drawn', () => {
  const w = game(), m = w.troll('grunt', 0, -12), far = w.troll('grunt', 14, 0), s = w.shoot(0, 1.4, -12), hit = (o = m, n = s) => w.send({ t: 'hit', s: n, monsterId: o.id, zone: 'b' });
  assert.equal(hit(), null); assert.equal(hit(), 'shot'); assert.equal(hit(far), 'shot'); assert.equal(hit(m, 777), 'shot', 'a shot nobody has seen');
  let ok = 0; const t0 = w.now; for (let i = 0; i < 20 * 20; i++) { w.now += DT; if (w.send({ t: 'arrow_fired', s: 1000 + i, from: w.P[0].pos, dir: { x: 0, y: 0, z: -1 }, charge: 1, el: 'base' }) === null) ok++; }
  const may = (w.now - t0) / (BOW.cd + 1 / BOW.draw); assert.ok(ok >= may && ok <= may / 0.9 + 4, `${ok} arrows in 20 s, an honest archer manages ${may.toFixed(1)}`);
  w.run(8); assert.equal(w.send({ t: 'arrow_fired', s: 5000, from: { x: 12, y: EYE, z: 0 }, dir: { x: 0, y: 0, z: -1 }, charge: 1 }), 'from', 'shot from somewhere else');
  for (const bad of [{ from: { x: 'a', y: 1, z: 1 } }, { dir: { x: 0, y: 0, z: 0 } }, { dir: { x: 90, y: 0, z: 0 } }, { from: null }, { dir: { x: NaN, y: 0, z: 1 } }])
    assert.equal(w.send({ t: 'arrow_fired', from: { x: 0, y: 1.7, z: 0 }, dir: { x: 0, y: 0, z: -1 }, charge: 1, ...bad }), 'malformed');
  assert.equal(w.shoot(0, 1.4, -12, { charge: 7 }) > 0 && w.room.players.get('p0').shots.size > 0, true);
  assert.equal(Math.max(...[...w.P[0].shots.values()].map(q => q.dmg)), BOW.dmg0 + BOW.dmg1, 'more than fully drawn does not exist');
});

test('the hand weapon reaches as far as an arm, and needs its time', () => {
  const w = game(), m = w.troll('grunt', 0, -2.6), far = w.troll('grunt', 0, -12), blow = o => w.send({ t: 'melee', monsterId: o.id, head: false, el: 'base' });
  assert.equal(blow(far), 'far'); assert.equal(blow(m), null); assert.equal(m.hp, 1000 - MELEE.dmg);
  let ok = 0; for (let i = 0; i < 200; i++) { w.now += DT; if (blow(m) === null) ok++; } assert.ok(ok >= 10 / MELEE.cd && ok <= 10 / MELEE.cd / 0.9 + 9, `${ok} blows in 10 s`);
});

test('health, healing and the STORM belong to the server', () => {
  const w = game(), p = w.P[0]; p.hp = 40;
  assert.equal(w.send({ t: 'heal', amount: 60 }), 'server'); assert.equal(w.send({ t: 'player_state', pos: p.pos, yaw: 0, pitch: 0, hp: 100 }), null); assert.equal(w.send({ t: 'respawn' }), 'alive'); assert.equal(p.hp, 40);
  // an orb heals who walks over it, once, and is there again later
  const [x, z, y] = ORBS.at[0]; p.pos = { x, y: y + EYE, z }; w.run(0.2); assert.equal(p.hp, 40 + ORBS.heal); assert.deepEqual(w.of('orb'), [{ k: 'orb', p: 'p0', i: 0 }]);
  p.hp = 30; w.run(ORBS.respawn - 1); assert.equal(p.hp, 30); w.run(1.5); assert.equal(p.hp, 30 + ORBS.heal);
  p.pos = { x: 0, y: EYE, z: 0 };
  const m = w.troll('grunt', 0, -20); assert.equal(w.send({ t: 'ult', el: 'fire' }), 'meter'); assert.equal(m.hp, 1000);
  p.ult = 100; p.hp = 50; assert.equal(w.send({ t: 'ult', el: 'fire' }), null); assert.ok(m.hp < 1000 && m.statusEl === 'fire'); assert.deepEqual([p.ult, p.hp], [0, 60]); assert.equal(w.send({ t: 'ult', el: 'fire' }), 'meter');
  near(G.stateMsg(w.room).players[0].st, STORM.t, 0.01, 'the storm shows in the state');
  // the same as alone: with an element the ground burns, without one it is a blow twice as hard that throws everybody back
  w.run(0.1); assert.ok(w.of('zone').some(e => e.kind === 'fire')); w.run(6); const g = w.troll('grunt', 0, -8), hp = g.hp, r0 = Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z); p.ult = 100; assert.equal(w.send({ t: 'ult', el: 'base' }), null);
  near(hp - g.hp, (STORM.dmg + STORM.wave * w.room.wave) * STORM.plain, 0.01, 'blow'); w.run(STORM.root + 0.1); near(Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z) - r0, STORM.shove, 0.8, 'thrown back'); g.hp = 0; w.run(0.1); p.hp = 60;
  // hits fill the meter again: a perfect head shot more than an ordinary one
  p.ult = 0; w.hit(m); assert.equal(p.ult, 0); w.hit(m, { zone: 'h', perfect: true }); assert.ok(p.ult >= 3, 'meter ' + p.ult);
});

test('nobody is faster than their legs, and a hiccup of the connection is no crime', () => {
  const w = game(), p = w.P[0], at = () => Math.hypot(p.pos.x, p.pos.z);
  w.run(5); w.stand(40, 0); near(at(), 40, 0.01, 'the way of a few seconds may come at once'); w.stand(-40, 0); assert.ok(p.pos.x > 30, 'but not twice');
  w.run(1); w.stand(-40, 0); const x = p.pos.x; w.run(1); w.stand(-40, 0); near(x - p.pos.x, 11, 0.6, 'metres per second');
  let k = 0; p.pos = { x: 0, y: EYE, z: 0 }; w.run(20, () => { k += 8 * DT; w.stand(Math.cos(k / 20) * 20 - 20, Math.sin(k / 20) * 20); });
  near(p.pos.x, Math.cos(k / 20) * 20 - 20, 0.01, 'a sprint'); near(p.pos.z, Math.sin(k / 20) * 20, 0.01, 'a sprint');
  w.run(5); w.stand(500, 0); assert.ok(at() <= 62); assert.equal(w.stand(NaN, 0), null); assert.ok(Number.isFinite(at()));
});

test('a page from before protocol 2 can play on', () => {
  // it numbers neither its shots nor its hits, tells its own damage, and calls the blow with the hand weapon a hit with mul .25
  const w = game(), m = w.troll('grunt', 0, -12), p = w.P[0], old = (x, z) => w.send({ t: 'arrow_fired', from: p.pos, dir: { x: x / Math.hypot(x, z), y: 0.02, z: z / Math.hypot(x, z) }, power: 1, charge: 1, el: 'base' });
  assert.equal(old(0, -12), null); assert.equal(w.send({ t: 'hit', monsterId: m.id, headshot: false, dmg: 999, el: 'base', charge: 1, mul: 1 }), null); assert.equal(m.hp, 1000 - BOW.dmg0 - BOW.dmg1);
  assert.equal(w.send({ t: 'hit', monsterId: m.id, dmg: 999, mul: 1 }), 'shot', 'every hit needs a shot'); w.run(2); old(12, 0); assert.equal(w.send({ t: 'hit', monsterId: m.id, dmg: 999, mul: 1 }), 'shot', 'in the right direction');
  m.pos.z = -2.5; assert.equal(w.send({ t: 'hit', monsterId: m.id, headshot: false, dmg: 24, el: 'base', charge: 0.25, mul: 0.25 }), null); assert.equal(m.hp, 1000 - BOW.dmg0 - BOW.dmg1 - MELEE.dmg);
  const [P0] = MAP.pods; p.pos = { x: P0.x + 1, y: EYE, z: P0.z + 10 }; w.run(2); old(-1, -10); assert.equal(w.send({ t: 'splash_at', x: P0.x, z: P0.z, el: 'fire', dmg: 500 }), null);
});

test('garbage does not break the game', () => {
  const w = game({ n: 2, calm: false, wave: 6 }), rnd = dice(9), pick = L => L[(rnd() * L.length) | 0];
  const junk = () => pick([undefined, null, NaN, Infinity, -1, 0, 1, 7, 1e99, '', 'fire', 'h', '__proto__', 'constructor', [], {}, true, { x: 1, y: 2, z: 3 }, { x: 'a' }, w.room.monsters[0]?.id, 'p1']);
  const keys = ['s', 'from', 'dir', 'charge', 'perfect', 'el', 'pos', 'yaw', 'pitch', 'k', 'monsterId', 'zone', 'i', 'x', 'y', 'z', 'g', 'do', 'id', 'on', 'coat', 'name', 'lv', 'mul', 'map', 'head', 'dmg'];
  w.run(40, () => { for (let n = 0; n < 12; n++) { const msg = { t: pick(['player_state', 'arrow_fired', 'hit', 'melee', 'trap', 'land', 'splash_at', 'ult', 'pet', 'guard', 'start', 'respawn', 'heal', 'toString', '']) }; for (const k of keys) if (rnd() < 0.5) msg[k] = junk(); w.send(msg, pick(w.P)); } });
  assert.doesNotMatch(JSON.stringify([G.stateMsg(w.room), G.welcomeMsg(w.room, w.P[0])]), /:null,"(y|z|yaw|hp|v)"|NaN|"(x|y|z|hp|yaw|pitch|k|a|v)":null/); for (const p of w.P) assert.ok(p.hp >= 0 && p.hp <= 100 && p.ult >= 0 && p.ult <= 100);
  assert.equal(Object.hasOwn(Object.prototype, 'statusEl'), false); assert.equal(w.send({ t: 'nonsense' }), 'unknown');
});

/* ===================== the trolls ===================== */

test('a bite is announced, lands at the announced moment, and can be stepped out of', () => {
  const w = game(), p = w.P[0], m = w.troll('grunt', 0, -1.6, { speed: 2 });
  w.run(1.5, () => !w.of('swing').length); const sw = w.of('swing')[0]; assert.deepEqual([sw.id, sw.at], [m.id, 'p0']); assert.equal(p.hp, 100, 'nobody is hurt before the strike lands');
  const t0 = w.now; w.run(1, () => !w.of('hurt').length); near(w.now - DT - t0, sw.dur, 0.11, 'seconds until it lands'); const h = w.of('hurt')[0]; assert.equal(h.p, 'p0'); assert.ok(Math.hypot(h.x - m.pos.x, h.z - m.pos.z) < 0.1); assert.ok(p.hp < 100);
  const hp = p.hp, n = w.of('swing').length; w.run(4, () => w.of('swing').length === n); assert.equal(w.of('swing').length, n + 1); p.pos = { x: 0, y: EYE, z: 9 }; w.run(0.8); assert.equal(p.hp, hp, 'stepped away in time');
});

test('no bite through a wall, none from under a deck; whoever camps up there gets rocks that can be dodged', () => {
  const wall = [[-60, 60, -5.15, -4.85, 3]], a = game({ map: wall }); a.troll('grunt', 0, -6, { speed: 2 }); a.run(6, () => { a.stand(0, -4.2); }); assert.equal(a.of('swing').length, 0, 'through the wall');
  a.troll('grunt', 1, -3.4, { speed: 2 }); a.run(3); assert.ok(a.of('swing').length > 0, 'on the same side');

  const b = game({ map: [[90, 90, 0.5, 3]] }), m = b.troll('grunt', 0, -9, { speed: 2 }); b.run(1); b.stand(0, 0, 4.1); b.run(20, () => !b.of('rock').length);
  assert.equal(b.of('swing').length, 0, 'from under the deck'); const r = b.of('rock')[0]; assert.deepEqual(r.to, { x: 0, y: 4.1, z: 0 }, 'aimed at the feet');
  b.run(r.dur + 0.1); assert.equal(b.of('hurt').length, 1, 'it hits the one who stays'); const n = b.of('rock').length; b.run(12, () => b.of('rock').length === n); b.stand(2.5, 0, 4.1); b.run(b.of('rock').at(-1).dur + 0.3);
  assert.equal(b.of('hurt').length, 1, 'it flies past the one who moved');
  // the thrower dies while it winds up: the rock falls down with it
  const k = b.of('rock').length; b.run(12, () => b.of('rock').length === k); m.hp = 0; b.run(3); assert.equal(b.of('hurt').length, 1);

  const c = game({ map: [[90, 90, 0.5, 3]] }), g = c.troll('grunt', 0, -9, { speed: 2 }); assert.equal(c.send({ t: 'guard', id: g.id }), null); c.run(1); c.stand(0, 0, 4.1); c.run(20); assert.deepEqual([c.of('rock').length, c.of('swing').length, c.P[0].hp], [0, 0, 100], 'one with full hands waits below');
});

test('casters announce where their shot will land, and only hit who is still there', () => {
  for (const [type, kind, x] of [['shaman', 'cast', 10], ['wisp', 'wbolt', 10], ['spitter', 'sbomb', 11]]) {
    const w = game(); w.troll(type, x, 0, { speed: 1 }); w.run(8, () => !w.of('warn').length); const warn = w.of('warn')[0]; assert.ok(warn, type + ' does not shoot'); near(Math.hypot(warn.x, warn.y, warn.z), 0, 0.01, 'aimed at the feet');
    w.run(warn.dur + 0.1); assert.deepEqual([w.of(kind).length, w.of('hurt').length], [1, 1], type); assert.equal(w.P[0].witherT > 0, type === 'shaman');
    const n = w.of('warn').length; w.run(8, () => w.of('warn').length === n); w.P[0].pos = { x: 0, y: EYE, z: 6 }; const hp = w.P[0].hp; w.run(1.3); assert.equal(w.P[0].hp, hp, type + ' hits somebody who has walked away');
  }
});

test('a shot is wound up, leaves the hand, flies and lands at the announced moment; only one still in the hand can be broken', () => {
  for (const [type, kind, x] of [['shaman', 'cast', 10], ['wisp', 'wbolt', 9], ['spitter', 'sbomb', 14]]) {
    const until = (w, k) => { let n = -1; w.run(8, () => { n++; return !w.of(k).length; }); return n * DT; }, start = () => { const w = game(), m = w.troll(type, x, 0, { speed: 1 }); until(w, 'warn'); return { w, m, warn: w.of('warn')[0] }; };
    const { w, warn } = start(), wind = warn.dur - warn.fly; assert.ok(wind >= 0.44 && warn.fly >= 0.3, `${type}: ${wind} s in the hand, ${warn.fly} s in the air`);
    const out = until(w, 'shot'), shot = w.of('shot')[0]; near(out, wind, 0.051, type + ' lets go'); assert.equal(shot.f, kind);
    const air = until(w, kind); near(air, shot.dur, 0.051, type + ' in the air'); near(out + air, warn.dur, 0.051, type + ' lands'); assert.deepEqual(w.of(kind)[0].to, shot.to); assert.equal(w.of('hurt').length, 1);

    const a = start(); a.w.run(wind * 0.6); a.m.rooted = 0.2; a.w.run(0.15); assert.deepEqual([a.w.of('shot').length, a.w.of('hurt').length], [0, 0], type + ': a stun breaks it');
    const b = start(); b.w.run(wind * 0.6); b.m.hp = 0; b.w.run(3); assert.deepEqual([b.w.of('shot').length, b.w.of('hurt').length], [0, 0], type + ': it falls with the troll');
    const c = start(); until(c.w, 'shot'); c.m.hp = 0; c.w.run(3); assert.deepEqual([c.w.of(kind).length, c.w.of('hurt').length], [1, 1], type + ': in the air it goes on alone');
  }
});

test('the trolls use their heads in co-op, too', () => {
  // a crowd against one archer: they surround, and those who have learned it take turns
  const w = game({ wave: 6, seed: 4 }), modes = new Set(); let most = 0; for (let i = 0; i < 9; i++) w.troll('grunt', Math.cos(i * 0.12) * 16, Math.sin(i * 0.12) * 16, { speed: 3 });
  w.run(25, () => { w.P[0].hp = 100; for (const m of w.room.monsters) modes.add(m.mind.mode); most = Math.max(most, w.room.monsters.filter(m => m.swingT > 0 && m.mind.smart).length); });
  assert.ok(modes.has('ring') && modes.has('strike'), 'modes: ' + [...modes]); assert.ok(most >= 1 && most <= w.room.brain.turns + 1, most + ' at once'); const A = w.room.monsters.map(m => Math.atan2(m.pos.z, m.pos.x)).sort((a, b) => a - b), gap = Math.max(...A.map((a, i) => (i ? a - A[i - 1] : a + Math.PI * 2 - A.at(-1)))); assert.ok(gap < 3.4, 'they stand all around: the widest gap is ' + gap.toFixed(1));
  const v = G.stateMsg(w.room).monsters[0]; assert.deepEqual([v.f, v.y], ['p0', undefined]);
  // a lightning troll that is aimed at jumps aside, and everybody is told where to
  const b = game({ wave: 9, seed: 2 }); for (let i = 0; i < 5; i++) b.troll('grunt', i - 2, -16 - i, { speed: 2, el: 'lightning' });
  b.run(30, () => { const m = b.room.monsters.reduce((q, o) => o.pos.z > q.pos.z ? o : q); b.stand(0, 0, 0, { yaw: Math.atan2(-m.pos.x, -m.pos.z), k: 1 }); b.P[0].hp = 100; return !b.of('wit', 'blink').length; });
  const e = b.of('wit', 'blink')[0], q = e && b.room.monsters.find(o => o.id === e.id); assert.ok(e, 'nobody jumped'); assert.ok(Math.hypot(q.pos.x - e.x, q.pos.z - e.z) < 0.6);
  // ... an ice troll brings a shield of ice that has to be broken
  const c = game({ wave: 9 }), ice = Array.from({ length: 12 }, (_, i) => c.troll('grunt', i * 2 - 11, -14, { el: 'ice' })).find(o => o.mind.shell); assert.ok(ice, 'no shield'); c.stand(ice.pos.x, 0); const hp = ice.hp; c.run(0.5); c.hit(ice, { wait: 0 }); const d = hp - ice.hp; assert.ok(d > 0 && d < 48 * 0.5, 'the shield lets ' + d + ' through');
});

test('elements: burning, freezing, reactions, and a troll of the same element is healed', () => {
  const w = game({ wave: 1 }), m = w.troll('grunt', 0, -12), el = e => { m.lastReactT = -9; return w.hit(m, { el: e }); };
  el('fire'); assert.equal(m.statusEl, 'fire'); const hp = m.hp; w.run(1); assert.ok(m.hp < hp - 4, 'it burns'); el('ice'); assert.ok(w.of('reaction').concat(w.room.fx).some(f => f.kind === 'steam'), 'fire and ice make steam');
  const f = w.troll('grunt', 5, -12, { el: 'fire', hp: 1000 }); f.hp = 500; w.hit(f, { el: 'fire' }); assert.ok(f.hp > 500); assert.equal(w.room.out.at(-1).msg.absorbed, true);
  const z = w.troll('grunt', -5, -12); w.hit(z, { el: 'ice' }); assert.ok(z.frozenSolid > 0, 'a full draw freezes'); const v = G.stateMsg(w.room).monsters.find(o => o.id === z.id); assert.deepEqual([v.st.e, v.st.f], ['ice', 1]);
});

/* ===================== the map ===================== */

test('spore pods: an arrow bursts them, they chain, the element decides, and they grow again', () => {
  const [P0] = MAP.pods, at = (w, i, o) => { const q = MAP.pods[i], l = Math.hypot(q.x, q.z); w.P[0].pos = { x: q.x - q.x / l * 11, y: EYE, z: q.z - q.z / l * 11 }; return w.send({ t: 'trap', s: w.shoot(q.x, TRAPS.pod.y, q.z, o), k: 'pod', i }); };
  const w = game({ wave: 5 }), m = w.troll('grunt', P0.x + 1, P0.z, { hp: 1000 }); assert.equal(at(w, 0), null); near(1000 - m.hp, waveHp(5) * TRAPS.pod.dmg, waveHp(5) * 0.2, 'damage'); assert.ok(m.push, 'it is thrown');
  assert.deepEqual(w.room.traps.snapshot().pods[0][0], 0); assert.equal(at(w, 0), 'spent'); w.run(0.3); assert.deepEqual(w.of('pod')[0], { k: 'pod', i: 0, el: 'base' });
  assert.equal(w.send({ t: 'trap', s: 999, k: 'pod', i: 1 }), 'shot'); assert.equal(w.send({ t: 'trap', s: 1, k: 'pod', i: 99 }), 'malformed'); assert.equal(w.send({ t: 'trap', s: 1, k: 'constructor', i: 0 }), 'malformed');
  const pair = MAP.pods.flatMap((a, i) => MAP.pods.map((b, k) => [i, k, Math.hypot(a.x - b.x, a.z - b.z)])).filter(([i, k, d]) => i !== k && d < TRAPS.pod.r + TRAPS.pod.chain)[0];
  if (pair) { const c = game(); at(c, pair[0]); c.run(0.4); assert.ok(c.of('pod').some(f => f.i === pair[1]), 'one sets off the next'); }
  const i = game(), f = i.troll('grunt', P0.x + 1, P0.z); at(i, 0, { el: 'ice' }); assert.ok(f.frozenSolid > 0 && !f.push, 'an ice arrow freezes them'); i.run(TRAPS.pod.wait + TRAPS.pod.grow + 1); assert.ok(i.of('pod').some(e => e.up && e.i === 0), 'grown again');
  // too close: it hurts the archer as well
  const c = game(); c.P[0].pos = { x: P0.x + 1.5, y: EYE, z: P0.z }; assert.equal(c.send({ t: 'trap', s: c.shoot(P0.x, TRAPS.pod.y, P0.z), k: 'pod', i: 0 }), null); assert.ok(c.P[0].hp < 100 && c.P[0].hp > 80);
});

test('log traps: the knot lets the log swing through the path; whoever is in its way flies', () => {
  const w = game({ wave: 8 }), q = MAP.logs[0], knot = logKnot(q, 0), on = w.troll('grunt', q.x, q.z, { hp: 5000 }), off = w.troll('grunt', q.x - q.uz * 5, q.z + q.ux * 5, { hp: 5000 });
  w.P[0].pos = { x: q.x - q.ux * 14, y: EYE, z: q.z - q.uz * 14 }; assert.equal(w.send({ t: 'trap', s: w.shoot(knot.x, knot.y, knot.z), k: 'log', i: 0 }), null); w.run(1.5);
  assert.ok(5000 - on.hp > waveHp(8) * TRAPS.log.dmg * 0.6, 'it hits'); assert.equal(off.hp, 5000, 'beside the path nothing happens'); assert.ok(Math.hypot(on.pos.x - q.x, on.pos.z - q.z) > 1.5, 'it is thrown');
  assert.equal(w.send({ t: 'trap', s: w.shoot(knot.x, knot.y, knot.z), k: 'log', i: 0 }), 'spent'); w.run(60, () => !w.of('log').some(e => e.up)); assert.ok(w.of('log').some(e => e.up), 'ready again');
});

test('tar slows, fire lights it, and it burns whoever is in it', () => {
  const w = game({ wave: 5 }), q = MAP.tars[0], m = w.troll('grunt', q.x, q.z, { hp: 5000 }), l = Math.hypot(q.x, q.z), p = w.P[0]; p.pos = { x: q.x - q.x / l * 12, y: EYE, z: q.z - q.z / l * 12 }; w.run(0.2); assert.equal(m.terrMul, TRAPS.tar.slow);
  const s = w.shoot(q.x, 0, q.z, { el: 'fire' }); assert.equal(w.send({ t: 'land', s, x: q.x, y: 0, z: q.z, g: 1 }), null); w.run(3); assert.deepEqual(w.of('tar')[0], { k: 'tar', i: 0, s: 'burn' }); assert.ok(m.hp < 5000 - waveHp(5) * TRAPS.tar.dmg * 2);
  p.pos = { x: q.x, y: EYE, z: q.z }; p.hp = 100; w.run(1); assert.ok(p.hp < 100, 'the archer burns, too'); p.pos = { x: 0, y: EYE, z: 0 }; w.run(TRAPS.tar.burn + 1); assert.equal(w.room.traps.snapshot().tars[0][0], 2);
});

test('lightning runs through the water', () => {
  const spots = []; for (let x = -45; x < 45; x += 0.5) for (let z = -45; z < 45; z += 0.5) if (inWater(x, z) && inWater(x + 2, z)) spots.push([x, z]);
  const [x, z] = spots[(spots.length / 2) | 0], w = game({ wave: 3 }), a = w.troll('grunt', x, z), b = w.troll('grunt', x + 2, z), l = Math.hypot(x, z); w.P[0].pos = { x: x - x / l * 9, y: EYE, z: z - z / l * 9 };
  w.run(0.2); assert.ok(a.terrMul < 1 && a.wet > 0); w.hit(a, { el: 'lightning' }); w.run(0.1); assert.ok(w.of('water').some(f => f.el === 'lightning' && f.to.length >= 1)); assert.ok(b.hp < 1000 - BOW.dmg0);
});

test('runestones: who stands in the light first gets what it gives', () => {
  for (const [i, q] of MAP.shrines.entries()) {
    const w = game({ n: 2, seed: 3 + i }), p = w.P[0], R = w.room.traps.rune; p.hp = 20; R.act = i; w.run(TRAPS.rune.hold + 0.2, () => { p.pos = { x: q.x, y: q.y + EYE, z: q.z }; });
    assert.deepEqual(w.of('rune')[0], { k: 'rune', i, p: 'p0' }); assert.equal(w.P[1].ult, 0);
    ({ n: () => assert.ok(p.stormT > 0), e: () => assert.ok(p.hp > 20), s: () => assert.ok(p.frenzyT > FRENZY.t - 1), w: () => assert.ok(p.ult >= TRAPS.rune.ult) })[q.k]();
    w.run(TRAPS.rune.wait[1] + 1); assert.ok(R.act >= 0 && R.act !== i, 'the next one is another');
  }
});

/* ===================== the wolves ===================== */

test('every archer has a wolf that follows, bites, takes orders, and is there for the others to see', () => {
  const w = game({ n: 2, wave: 4, pets: [{ on: true, coat: 'snow', name: '<b>Rex</b> ', lv: 99 }, { on: false }] }), [p, q] = w.P; assert.equal(q.wolf, null); assert.deepEqual(p.pet, { coat: 'snow', name: 'bRexb', lv: PET.xp.length });
  w.run(12, () => { const a = w.now * 0.4; w.stand(Math.cos(a) * 10, Math.sin(a) * 10); }); let d = Math.hypot(p.wolf.x - p.pos.x, p.wolf.z - p.pos.z); assert.ok(d < 6, 'the wolf is ' + d + ' m away'); assert.equal(G.stateMsg(w.room).pets.length, 1);
  const x = p.pos.x, z = p.pos.z, m = w.troll('grunt', x + 9, z, { hp: 400, speed: 1 }); w.run(15, () => m.hp === 400); assert.ok(m.hp < 400, 'no bite'); assert.ok(w.of('pet', 'bite').some(e => e.p === 'p0' && e.m === m.id));
  m.hp = 0; w.run(0.2); const far = w.troll('grunt', x + 22, z + 4, { hp: 1e4 }); assert.equal(w.send({ t: 'pet', do: 'send', id: far.id }), null); w.run(8, () => far.hp === 1e4); assert.ok(far.hp < 1e4, 'it goes where it is sent');
  assert.equal(w.send({ t: 'pet', do: 'call' }), null); assert.equal(w.send({ t: 'pet', do: 'send', id: 'nobody' }), 'gone'); assert.equal(w.send({ t: 'pet', do: 'send', id: far.id }, q), 'none'); assert.equal(w.send({ t: 'pet' }), 'malformed');
  far.hp = 0; w.run(18); p.hp = 50; assert.equal(w.send({ t: 'pet', do: 'love' }), null); w.run(4); assert.ok(p.hp > 50 && w.of('pet', 'love').length, 'petting it does good');
  assert.equal(w.send({ t: 'pet', do: 'set', on: false }), null); assert.equal(p.wolf, null); w.run(0.2); assert.equal(G.stateMsg(w.room).pets.length, 0);
});

test('the lightning bite of a wolf makes a caster falter, it does not silence it for ever', () => {
  const w = game({ wave: 4, pets: [{ on: true }] }), p = w.P[0], m = w.troll('wisp', 9, 0, { hp: 1e6, speed: 1.5 }); let n = 0, held = 0, longest = 0;
  w.run(40, () => { w.stand(0, 0, 0, { el: 'lightning' }); p.hp = 100; if (Math.hypot(m.pos.x, m.pos.z) < 5) { m.pos.x = 9; m.pos.z = 0; } n++; if (m.rooted > 0) held++; longest = Math.max(longest, m.rooted); });
  const bites = w.of('pet', 'bite').length; assert.ok(bites >= 8, bites + ' bites'); assert.ok(longest <= PET.stun + 1e-9, 'stunned for ' + longest + ' s'); assert.ok(held / n < 0.45, 'stunned ' + (held / n * 100 | 0) + '% of the time');
  assert.ok(w.of('wbolt').length >= 3, w.of('wbolt').length + ' shots in 40 s');
});
test('trolls go for a wolf, too, and it gets up again', () => {
  const w = game({ wave: 6, pets: [{ on: true }] }), p = w.P[0], W = p.wolf; for (let i = 0; i < 6; i++) w.troll('brute', W.x + 3 + i * 0.4, W.z + i, { hp: 1e5, speed: 2, scale: 1.7 });
  w.run(90, () => { p.hp = 100; return !w.of('pet', 'down').length; }); assert.ok(w.of('pet', 'hurt').length > 0, 'nobody touches it'); assert.ok(w.of('pet', 'down').length, 'it never goes down'); w.room.monsters.length = 0; w.run(PET.down + 3); assert.ok(w.of('pet', 'rise').length); assert.ok(W.hp > 0);
});

/* ===================== the run ===================== */

test('waves: announced ahead, the last troll ends them, and when everybody is down the room waits in the lobby', () => {
  const w = game({ n: 2, calm: false }), { room } = w; assert.equal(room.waveToSpawn, 6); let seen = 0;
  w.run(120, () => { seen = Math.max(seen, room.monsters.length); if (!room.waveToSpawn) for (const m of room.monsters) m.hp = 0; for (const p of w.P) p.hp = 100; return room.wave < 3; });
  const plan = w.out.filter(m => m.t === 'plan'), waves = w.out.filter(m => m.t === 'spawn_wave'); assert.deepEqual(waves.map(m => m.wave), [2, 3]); assert.deepEqual(waves.map(m => [m.main, m.lanes]), plan.slice(0, 2).map(m => [m.main, m.lanes]), 'they come from where the lanterns were lit'); assert.ok(seen <= 14);
  assert.equal(w.send({ t: 'start' }), 'running', 'START in a running game changes nothing');
  w.P[0].hp = 0.1; const [a, b] = w.P; w.troll('grunt', a.pos.x + 1, a.pos.z, { speed: 1 }); w.run(5, () => a.alive); assert.equal(a.alive, false); assert.ok(w.out.some(m => m.t === 'player_down' && m.id === 'p0')); assert.equal(room.phase, 'playing');
  assert.equal(w.send({ t: 'respawn' }), null); assert.deepEqual([a.hp, a.alive], [100, true]);
  for (const p of [a, b]) { p.hp = 0; p.alive = false; } w.run(0.1); assert.deepEqual([room.phase, room.wave, room.monsters.length], ['lobby', 0, 0]); assert.equal(w.send({ t: 'respawn' }), 'lobby'); w.run(5); assert.equal(room.monsters.length, 0, 'nobody comes into the lobby');
  assert.equal(w.send({ t: 'start' }, b), null); assert.deepEqual([room.phase, room.wave, a.alive, a.playing, room.score], ['playing', 1, true, true, 0]); w.collect(); assert.ok(w.out.filter(m => m.t === 'room_start').at(-1).traps);
});

test('a lost connection: the place, the health and the wolf are kept for a while, and nobody attacks an archer who is not there', () => {
  const w = game({ n: 2, pets: [{ on: true }, null] }), { room } = w, [a, b] = w.P; w.stand(20, 0, 0, null, b); b.pos = { x: 20, y: EYE, z: 0 }; a.hp = 42; a.ult = 55; const m = w.troll('grunt', 1.2, 0, { speed: 1 });
  assert.equal(G.playerLost(room, a), true); w.run(6, () => { b.hp = 100; });
  assert.deepEqual([a.hp, a.ult, room.players.size], [42, 55, 2], 'nothing happens to them'); assert.ok(m.pos.x > 3, 'the troll goes for the one who is there');
  let s = G.stateMsg(room); assert.deepEqual([s.players.map(p => p.id), s.pets.length, G.rosterMsg(room).players.length, G.present(room).length], [['p1'], 0, 1, 1], 'the others do not see them');
  G.playerBack(room, a); s = G.stateMsg(room); assert.deepEqual([s.players.length, s.pets.length], [2, 1]); assert.equal(w.send({ t: 'player_state', pos: { x: 9, y: EYE, z: 9 }, yaw: 0, pitch: 0 }, a), null); assert.deepEqual([a.pos.x, a.pos.z], [9, 9], 'they went on walking meanwhile');
  assert.equal(w.send({ t: 'respawn' }, a), 'alive'); w.troll('grunt', 10, 9, { speed: 1 }); w.run(5, () => a.hp === 42); assert.ok(a.hp < 42, 'and they are in the fight again');
  // longer than that, the place is free
  assert.equal(G.playerLost(room, a), true); w.run(19, () => { b.hp = 100; }); assert.equal(room.players.size, 2); w.run(2, () => { b.hp = 100; }); assert.deepEqual([...room.players.keys()], ['p1']); assert.equal(room.phase, 'playing');
});

test('the last one standing loses the connection: the world waits, and the run ends only when they do not come back', () => {
  const w = game({ n: 2 }), { room } = w, [a, b] = w.P, m = w.troll('scout', 12, 0, { speed: 3 }); b.hp = 0; b.alive = false; w.run(0.5); const at = { ...m.pos };
  G.playerLost(room, a); w.run(10); assert.deepEqual([room.phase, room.wave, a.hp, m.pos.x, m.pos.z], ['playing', 1, 100, at.x, at.z]);
  G.playerBack(room, a); w.run(0.5); assert.notDeepEqual([m.pos.x, m.pos.z], [at.x, at.z], 'it goes on');
  G.playerLost(room, a); w.run(21); assert.deepEqual([room.phase, [...room.players.keys()], b.playing], ['lobby', ['p1'], false]);
  assert.equal(G.playerLost(room, b), false, 'in the lobby there is nothing to keep');
});

test('somebody who joins later is told everything', () => {
  const w = game({ wave: 3 }); w.room.traps.burst(2, 'base', null); w.run(1); const m = w.troll('scout', 5, 5), p = G.addPlayer(w.room, { id: 'late', name: 'Late', pet: { on: true } }), W = JSON.parse(JSON.stringify(G.welcomeMsg(w.room, p)));
  assert.deepEqual([W.proto, W.id, W.phase, W.wave, W.monsters.length, W.traps.pods[2][0], W.traps.pods.length], [PROTO, 'late', 'playing', 3, 1, 0, MAP.pods.length]); assert.equal(W.monsters[0].seed, m.seed); assert.ok(W.plan.lanes.length);
  assert.equal(p.playing, false); w.run(1); assert.equal(p.playing, false); assert.equal(w.send({ t: 'respawn' }, p), null); assert.equal(p.playing, true); G.removePlayer(w.room, p); w.run(0.5); assert.equal(G.stateMsg(w.room).players.length, 1);
});
