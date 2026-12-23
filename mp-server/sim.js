// One room's run: waves, trolls, archers and their wolves. The server decides everything that counts; the clients send what they
// do (onMessage) and show what they are told. No I/O in here: messages for the players pile up in room.out, effects in room.fx,
// and the caller passes the time in, so tests/coop-sim.test.mjs can play whole waves without waiting.
//
//   combat.js  shots, damage, elements, the STORM, healing orbs      trolls.js  types, spawning, shards
//   traps.js   pods, logs, tar, water, runestones                    pets.js    the wolves
//   nav.js     walls: walking around them, seeing past them          src/shared/brain.js  what a troll wants to do
import { Brain, MODES, planWave, nearestWater, laneStep, PROTO, WITHER } from '../src/shared/config.js';
import { readMap, walk, settle, sees, free, shift } from './nav.js';
import { EYE, UNKNOWN, clamp, num, element, vec, standing, lost, fighting, feetOf, fx, say, revive, hurt, drain, under, stepPlayer, arrowFired, arrowHit, meleeHit, takeShot, storm, splash, stepStatus, stepZones, reap } from './combat.js';
import { spawnTroll, remember } from './trolls.js';
import { Traps } from './traps.js';
import { petOptions, bringPet, placePet, petCommand, stepPets, hurtPet, petView } from './pets.js';

const LIVE = 14;                     // so many trolls at the same time
const INTERMISSION = 3;              // s of calm between two waves
const HIGH = 2.4;                    // m: feet above this are out of reach from the ground (decks, bridges)
const FIELD = 62;                    // m: nobody is further from the altar than this
const KEEP = 20;                     // s: the place of an archer whose connection was lost is kept this long
const SPEED = 11, RESERVE = 45;      // m/s an archer can keep up (sprint, dash, zip line), and metres that may arrive at once after a hiccup
const TOP_SPEED = 14;                // m/s of a dashing scout

// A bite is announced: the troll stops, winds up (`wind`), strikes, and is still for `rest`. Whoever has stepped back by then is not hit.
const SWING = {
  grunt: { wind: 0.45, rest: 0.40, cd: 1.5, dmg: 12 }, brute: { wind: 0.50, rest: 0.60, cd: 2.0, dmg: 16, kb: 3.2 },
  scout: { wind: 0.30, rest: 0.20, cd: 0.6, dmg: 8 }, shard: { wind: 0.30, rest: 0.15, cd: 1.0, dmg: 8 }, wisp: { wind: 0.40, rest: 0.20, cd: 1.0, dmg: 8 },
};
// Shots land where the target stood when the wind-up began: `wind` seconds in the hand, then they fly. back/come: closer or further than this it moves; from-to: here it shoots.
const CAST = {
  shaman: { fx: 'cast', y: 2.0, up: 0.3, back: 5, backV: 1, come: 14, comeV: 1, from: 5.5, to: 15.5, wind: 0.7, r: 2.6, dmg: 8, wave: 0.4, cd: 3.2, col: 0x6fe0ff },
  wisp: { fx: 'wbolt', y: 1.2, up: 0.4, back: 6, backV: 0.7, come: 13, comeV: 1, from: 2.2, to: 14, wind: 0.45, r: 2.4, dmg: 8, wave: 0.4, cd: 2.4, col: 0x9becff },
  spitter: { fx: 'sbomb', y: 1.5, up: 0.2, back: 8, backV: 0.9, come: 13, comeV: 0.8, from: 7, to: 16, wind: 0.45, r: 1.4, dmg: 10, wave: 0.5, cd: 2.6, col: 0x9acb3a },
};
const flight = d => clamp(d / 26, 0.3, 0.6);   // seconds in the air
const BEAM = { near: 5, drop: 5.5, dps: 6, hz: 4 }, MEND = { cd: 4, r: 7, hp: 18 };
// Whoever camps on a deck gets rocks thrown at them. who: share of the damage by type.
const ROCK = { after: 3.5, near: 6.5, far: 13, pose: 1.5, wind: 1.02, speed: 12.5, r: 1.3, dmg: 6, wave: 0.35, who: { grunt: 1, brute: 1.35, scout: 0.7 } };
const PUFF = { t: 2.6, r: 1.35, dmg: 1.4, wave: 0.06, max: 14 };   // the poison a sneaking troll leaves behind
const cm = v => Math.round(v * 100) / 100;

/* ===================== the room ===================== */

export function makeGame(rnd = Math.random) {
  const room = {
    rnd, players: new Map(), now: 0, tick: 0, phase: 'lobby', map: null, covers: [], out: [], fx: [],
    monsters: [], minds: [], zones: [], rocks: [], shots: [], puffs: [], rockCd: 0,
    wave: 0, score: 0, waveToSpawn: 0, spawnTimer: 0, waveTimer: 0, intermission: false, plan: null, next: null, lastMain: -1,
  };
  room.brain = new Brain(rnd); room.traps = new Traps(room);
  room.world = { foes: [], left: 0, covers: room.covers, traps: room.traps.dangers(), zones: [],
    sees: (q, f) => sees(room.map, q.m, f.pet ? { x: f.x, y: EYE, z: f.z } : f.p.pos, 1),
    free: (x, z, r) => free(room.map, x, z, r), water: (x, z, R) => nearestWater(x, z, R) };
  return room;
}

/** o: { id, name, pet, touch } plus whatever the caller wants to keep on the player (its socket). */
export function addPlayer(room, o) {
  const p = { pos: { x: 0, y: EYE, z: 0 }, yaw: 0, pitch: 0, draw: 0, el: 'base', vx: 0, vz: 0, reach: RESERVE, movedAt: room.now, lostT: 0, ...o };
  revive(room, p); p.playing = false;                               // plays from START (or `respawn`) on
  p.foe = { id: p.id, p, x: 0, z: 0, fx: 0, fz: -1, feet: 0, aim: null, easy: !!o.touch, vx: 0, vz: 0 };
  p.aim = { k: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: -1 };
  p.pet = p.wolf = p.wolfFoe = null; room.players.set(p.id, p); bringPet(room, p, petOptions(o.pet));
  return p;
}
export function removePlayer(room, p) { room.players.delete(p.id); }
/** Who is here right now: everybody except those whose connection was lost. */
export const present = room => [...room.players.values()].filter(p => !lost(p));
/** The connection broke in the middle of a run: the place, the health and the wolf are kept for KEEP seconds. Until then nobody sees or attacks this
    archer. Returns false if there is nothing to keep: in the lobby, or before the first START. */
export function playerLost(room, p) { if (room.phase !== 'playing' || !p.playing) return false; p.lostT = KEEP; return true; }
export function playerBack(room, p) { p.lostT = 0; p.freeT = Math.max(p.freeT, 1); p.movedAt = room.now; }   // freeT: they went on walking while nobody heard of it

function clear(room) {
  room.monsters = []; room.minds.length = 0; room.zones = []; room.rocks = []; room.shots = []; room.puffs = []; room.rockCd = 0;
  Object.assign(room, { wave: 0, waveToSpawn: 0, spawnTimer: 0, waveTimer: 0, intermission: false, plan: null, next: null, lastMain: -1 });
  room.brain.reset(); room.traps.reset();
}
export const rosterMsg = (room, code) => ({ t: 'room_state', room: code ?? room.code, phase: room.phase, max: room.max, wave: room.wave,
  players: present(room).map(p => ({ id: p.id, name: p.name, playing: !!p.playing, pet: p.pet })) });

/** START: anybody in the lobby may press it, everybody begins at the same moment. */
export function start(room, map) {
  if (room.phase === 'playing') return 'running';
  clear(room); room.phase = 'playing'; room.score = 0; room.map = readMap(map) || room.map; room.covers.length = 0;
  if (room.map) for (const s of room.map.walls) if (s.r >= 0.35 && s.r <= 3 && s.top > 1.9) room.covers.push([s.x, s.z, s.r, s.top]);
  for (const p of room.players.values()) { revive(room, p); p.reach = RESERVE; placePet(p); }
  startWave(room, 1);
  say(room, { t: 'room_start', room: room.code, wave: 1, ...hello(room) }); say(room, rosterMsg(room));
  return null;
}
/** Joins the running game: after death, or as a latecomer. In the lobby START does it. */
function respawn(room, p) {
  if (room.phase !== 'playing') return 'lobby';
  if (fighting(p)) return 'alive';
  revive(room, p); p.reach = RESERVE; placePet(p); say(room, rosterMsg(room)); return null;
}

function startWave(room, n) {
  room.plan = room.next && room.next.n === n ? room.next : planWave(n, room.lastMain, room.rnd); room.next = null; room.lastMain = room.plan.main;
  Object.assign(room, { wave: n, waveToSpawn: 4 + n * 2, spawnTimer: 0, intermission: false, waveTimer: 0 });
  room.brain.wave(n); room.traps.wave();
  for (const p of room.players.values()) { p.orbT.fill(0); if (p.wolf) p.wolf.wave(); }
  say(room, { t: 'spawn_wave', wave: n, toSpawn: room.waveToSpawn, main: room.plan.main, lanes: room.plan.lanes });
}

/* ===================== what the players do ===================== */

/** Returns null, or the reason why nothing came of the message. */
export function onMessage(room, p, msg, now) {
  room.now = Math.max(room.now, now);
  switch (msg.t) {
    case 'player_state': return moved(room, p, msg);
    case 'arrow_fired': return arrowFired(room, p, msg);
    case 'hit': return msg.s == null && msg.mul <= 0.25 ? meleeHit(room, p, msg) : arrowHit(room, p, msg);
    case 'melee': return meleeHit(room, p, msg);
    case 'trap': return fighting(p) ? room.traps.shot(p, msg) : 'down';
    case 'land': case 'splash_at': return landed(room, p, msg);
    case 'ult': return storm(room, p, msg.el);
    case 'pet':
      if (msg.do !== 'set') return petCommand(room, p, msg);
      bringPet(room, p, petOptions(msg)); say(room, rosterMsg(room)); return null;
    case 'guard': { const m = room.monsters.find(o => o.id === msg.id); if (!m) return 'gone'; m.handsFull = true; return null; }   // the looks of a troll are made by the clients: they tell which one has no hand free for a rock
    case 'start': return start(room, msg.map);
    case 'respawn': return respawn(room, p);
    case 'heal': return 'server';                                   // a page from before protocol 2 asks for this; the orbs are counted here now
    default: return UNKNOWN;
  }
}

// Where a player is. They cannot be faster than an archer can be; after a hiccup of the connection a longer way may arrive at once.
function moved(room, p, msg) {
  const to = vec(msg.pos);
  if (to) {
    const now = room.now, l = Math.hypot(to.x, to.z); if (l > FIELD) { to.x *= FIELD / l; to.z *= FIELD / l; } to.y = clamp(to.y, 0, 60);
    const dx = to.x - p.pos.x, dz = to.z - p.pos.z, d = Math.hypot(dx, dz), t = now - p.movedAt;
    p.reach = Math.min(RESERVE, p.reach + SPEED * t); p.movedAt = now;
    if (p.freeT > 0 || d <= p.reach) { if (!(p.freeT > 0)) p.reach -= d; p.pos = to; }
    else { const k = p.reach / d; p.reach = 0; p.pos = { x: p.pos.x + dx * k, y: to.y, z: p.pos.z + dz * k }; }
    if (t > 0.01) { const k = Math.min(1, t * 6), v = Math.min(1, 9 / (d / t + 1e-6)); p.vx += (dx / t * v - p.vx) * k; p.vz += (dz / t * v - p.vz) * k; }
  }
  if (Number.isFinite(msg.yaw)) p.yaw = msg.yaw;
  if (Number.isFinite(msg.pitch)) p.pitch = clamp(msg.pitch, -1.6, 1.6);
  p.draw = clamp(num(msg.k), 0, 1); p.el = element(msg.el) || 'base';
  return null;
}
// An elemental arrow got stuck in the ground or in a tree: { s, x, y, z, g (1: in the ground) }
function landed(room, p, msg) {
  const { x, y, z } = msg; if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x, z) > 90) return 'malformed';
  const shot = takeShot(room, p, msg, x, Number.isFinite(y) ? y : null, z, 2);
  if (!shot) return 'shot';
  if (shot.el === 'base') return null;
  splash(room, p, x, z, shot.el, shot.dmg, false, null, 0.5); room.traps.landed(shot, x, z, !!msg.g, p.id); reap(room);
  return null;
}

/* ===================== the tick ===================== */

export function step(room, dt, now) {
  room.now = Math.max(room.now, now); room.tick++;
  if (room.phase !== 'playing') return;
  for (const p of room.players.values()) if (lost(p) && (p.lostT -= dt) <= 0) removePlayer(room, p);
  const P = [...room.players.values()];
  if (!P.some(standing)) {   // everybody is down or gone: back to the lobby, START begins a new run
    room.phase = 'lobby'; clear(room); for (const p of P) if (lost(p)) removePlayer(room, p); else p.playing = false;
    say(room, rosterMsg(room)); return;
  }
  if (!P.some(fighting)) return;   // the last one standing has lost the connection: the world waits for them
  for (const p of P) { stepPlayer(room, p, dt); p.upT = room.map && fighting(p) && p.pos.y - EYE > HIGH ? p.upT + dt : 0; }
  stepWave(room, dt);
  for (const m of room.monsters) { stepStatus(m, dt); if (m.push) fly(room, m, dt); }
  reap(room);
  stepShots(room, dt); room.traps.terrain(); stepPets(room, dt); think(room, P, dt);
  for (const m of room.monsters) if (m.hp > 0) act(room, m, dt);
  separate(room.monsters); for (const m of room.monsters) if (!(m.frozenSolid > 0)) settle(room.map, m);
  stepRocks(room, dt); stepPuffs(room, P, dt); room.traps.step(dt); stepZones(room, dt);
  reap(room); remember(room);
}

function stepWave(room, dt) {
  if (room.waveToSpawn > 0) {
    if (room.monsters.length < LIVE && (room.spawnTimer -= dt) <= 0) { spawnTroll(room); room.waveToSpawn--; room.spawnTimer = Math.max(0.25, 1 - room.wave * 0.03); }
    return;
  }
  if (!room.next) { room.next = planWave(room.wave + 1, room.lastMain, room.rnd); say(room, { t: 'plan', ...room.next }); }   // the lanterns show where the next wave comes from
  if (room.monsters.length) return;
  if (!room.intermission) { room.intermission = true; room.waveTimer = INTERMISSION; room.score += 50 + room.wave * 10; fx(room, { k: 'cleared', n: room.wave }); }
  else if ((room.waveTimer -= dt) <= 0) startWave(room, room.wave + 1);
}

// Everybody decides what they want (src/shared/brain.js); what comes of it at once goes to the clients.
function think(room, P, dt) {
  const W = room.world, F = W.foes; F.length = room.minds.length = 0;
  for (const p of P) if (fighting(p)) {
    const f = p.foe, c = Math.cos(p.pitch); f.x = p.pos.x; f.z = p.pos.z; f.fx = -Math.sin(p.yaw); f.fz = -Math.cos(p.yaw); f.feet = p.pos.y - EYE; f.vx = p.vx; f.vz = p.vz;
    if (p.draw > 0) f.aim = Object.assign(p.aim, { k: p.draw, x: p.pos.x, y: p.pos.y, z: p.pos.z, dx: f.fx * c, dy: Math.sin(p.pitch), dz: f.fz * c }); else f.aim = null;
    F.push(f); if (p.wolf && p.wolf.prey) F.push(p.wolfFoe);
  }
  for (const m of room.monsters) {
    if (m.hp <= 0) continue; const q = m.mind; q.x = m.pos.x; q.z = m.pos.z; q.hp = m.hp / m.maxHp;
    q.on = !(m.rooted > 0 || m.frozenSolid > 0 || m.push); q.striking = m.swingT > 0 || m.throwT > 0 || m.casting > 0 || m.beaming;
    q.ready = m.castTimer; q.burning = m.statusEl === 'fire'; q.wet = m.wet > 0 || m.statusEl === 'ice'; room.minds.push(q);
  }
  W.left = room.waveToSpawn; room.traps.dangers(); W.zones = room.traps.zones();
  const B = room.brain; B.step(dt, W, room.minds);
  for (const e of B.events) {
    const m = e.m && e.m.m, ev = { k: 'wit', e: e.k, id: m ? m.id : null };
    if (e.k === 'blink') { if (!m || m.hp <= 0) continue; shift(room.map, m, e.tx, e.tz); ev.x = cm(m.pos.x); ev.z = cm(m.pos.z); }
    else if (e.k === 'gas') { if (room.puffs.length >= PUFF.max) room.puffs.shift(); room.puffs.push({ x: e.x, z: e.z, t: 0 }); ev.x = cm(e.x); ev.z = cm(e.z); }
    else if (e.k === 'learn') ev.trap = e.trap; else if (e.k === 'dodge') ev.s = e.s; else if (e.shell) ev.shell = 1;
    fx(room, ev);
  }
  B.events.length = 0;
}

function act(room, m, dt) {
  const q = m.mind, f = q.foe;
  if (!f || m.frozenSolid > 0 || m.rooted > 0 || m.push) { m.swingT = m.throwT = m.casting = 0; m.beaming = false; return; }   // a blow that has begun is lost, too
  const dx = f.x - m.pos.x, dz = f.z - m.pos.z, d = Math.hypot(dx, dz) || 1e-4, a = { f, dx, dz, d, seen: q.sees, high: !f.pet && f.p.upT > 0 };
  if (m.swingT > 0) return swing(room, m, a, dt);
  if (CAST[m.type] && !(m.type === 'wisp' && d <= q.reach && a.seen && !a.high)) return cast(room, m, a, dt);
  if (!f.pet && !(q.panicT > 0) && siege(room, m, a, dt)) return;
  if (q.go) { m.meleeCd -= dt * 0.5; if (q.pace > 0 || q.v) go(room, m, a, 1, dt); return; }   // it has a place to be: beside the target, behind a tree, out of there
  if (d > q.reach || (!a.seen && !a.high && d > 1.1)) {
    let k = 1; if (m.type === 'scout') {   // comes in bursts, and faster in later waves
      m.dashCd -= dt; if (m.dashT > 0) m.dashT -= dt; else if (d > 2.2 && d < 12 && m.dashCd <= 0) { m.dashT = 0.4; m.dashCd = 1.2 + room.rnd() * 0.8; }
      k = (1 + Math.min(0.8, room.wave * 0.04)) * (m.dashT > 0 ? 2.2 : 1);
    }
    return go(room, m, a, k, dt);
  }
  if (m.meleeCd > 0 || a.high || !q.turn) return;
  const w = SWING[m.type] || SWING.grunt; m.meleeCd = w.cd; m.swingT = w.wind + w.rest; m.swingFoe = f; m.landed = false;
  fx(room, { k: 'swing', id: m.id, dur: w.wind, at: f.id });
}
function swing(room, m, a, dt) {
  const w = SWING[m.type] || SWING.grunt, before = m.swingT, f = m.swingFoe; m.swingT -= dt;
  if (before > w.rest && m.swingT <= w.rest && Math.hypot(f.x - m.pos.x, f.z - m.pos.z) <= m.mind.reach + 0.5) {
    if (f.pet) { m.landed = f.wolf.prey; hurtPet(f, w.dmg); } else m.landed = !(f.p.upT > 0) && hurt(room, f.p, w.dmg, m.pos, w.kb);
  }
  if (m.swingT <= 0) { m.swingT = 0; room.brain.struck(m.mind, m.landed); }
}

/* ---- where to: the brain names a place, or only whom; the way there is found here (tacticalHeading in src/game/26-troll-ai.js) ---- */
function heading(room, m, a, dt) {
  const q = m.mind, p = m.pos, h = m.head || (m.head = { x: a.dx / a.d, z: a.dz / a.d, mode: '' }), B = room.brain;
  if (q.go) { const w = B.around(q, q.gx, q.gz), x = w.x - p.x, z = w.z - p.z, l = Math.hypot(x, z); if (l > 0.02) { h.x = x / l; h.z = z / l; } h.mode = ''; return h; }
  if ((m.headT -= dt) > 0 && h.mode === q.mode) return h;
  h.mode = q.mode; m.headT = 0.25;
  const { f, dx, dz, d } = a, caster = !!CAST[m.type]; let vx = dx, vz = dz;
  if (caster && !a.seen) { vx = dx / d * 0.35 - dz / d * m.side; vz = dz / d * 0.35 + dx / d * m.side; }   // out of the cover of whatever is between them
  else if (!caster && d > 4) {
    if (!f.pet) { const lead = m.type === 'brute' ? 0.55 : 0.3; vx += f.vx * lead; vz += f.vz * lead; }
    if (m.type === 'scout' || m.type === 'grunt') { const k = Math.min(3.2, (d - 4) * 0.4) * m.side; vx -= dz / d * k; vz += dx / d * k; }
  }
  if (d > (caster ? 18 : 13)) { const w = laneStep(m, p.x, p.z, d, f.x, f.z); if (w) { vx = w.x - p.x; vz = w.z - p.z; } }   // from afar it follows its path
  const w = B.around(q, p.x + vx, p.z + vz); vx = w.x - p.x; vz = w.z - p.z;
  if (q.zig && !w.hit) { const c = Math.cos(q.zig), s = Math.sin(q.zig), x = vx * c - vz * s; vz = vx * s + vz * c; vx = x; }
  const l = Math.hypot(vx, vz) || 1; h.x = vx / l; h.z = vz / l; return h;
}
function go(room, m, a, k, dt) {
  const q = m.mind, want = q.go ? Math.hypot(q.gx - m.pos.x, q.gz - m.pos.z) : a.d, step = Math.min(want, (q.go && q.v ? q.v : Math.min(TOP_SPEED, m.speed * k * q.pace)) * m.slowMul * m.terrMul * dt);
  if (step < 1e-4) return;
  const h = q.go || a.d > 3 || CAST[m.type] ? heading(room, m, a, dt) : { x: a.dx / a.d, z: a.dz / a.d };
  walk(room.map, m, h.x, h.z, step, want, dt);
}
const pace = m => m.speed * m.mind.pace * m.slowMul * m.terrMul;
const away = (room, m, a, k, dt) => walk(room.map, m, -a.dx / a.d, -a.dz / a.d, pace(m) * k * dt, 6, dt);

/* ---- casters ---- */
function cast(room, m, a, dt) {
  const C = CAST[m.type], q = m.mind, { f, d, seen } = a, rnd = room.rnd; m.castTimer -= dt;
  if (m.casting > 0) {
    if ((m.casting -= dt) <= 0) {
      const late = m.casting; m.casting = 0; m.castTimer = C.cd * (0.85 + rnd() * 0.3) + m.aims[0].fly;
      for (const { at, fly } of m.aims) {   // from here on it flies by itself, whatever happens to the troll
        const from = { x: m.pos.x, y: C.y, z: m.pos.z }, to = { x: at.x, y: cm(at.y + C.up), z: at.z };
        room.shots.push({ C, at, t: fly + late, dmg: C.dmg + room.wave * C.wave, wither: m.type === 'shaman', hit: { k: C.fx, id: m.id, from, to, r: C.r } }); fx(room, { k: 'shot', f: C.fx, id: m.id, to, dur: cm(fly + late) });
      }
    }
  } else if (q.go) { if (q.pace > 0 || q.v) go(room, m, a, 1, dt); }
  else if (d < C.back) away(room, m, a, C.backV, dt);
  else if (d > C.come || !seen) {   // under the deck of somebody it cannot see it steps back until it can
    if (seen || !a.high || d > 15) m.back = false; else if (d < 9) m.back = true;
    if (m.back) away(room, m, a, 1, dt); else go(room, m, a, C.comeV, dt);
  } else if (m.type === 'spitter' && m.castTimer > 0) walk(room.map, m, -a.dz / d * m.side, a.dx / d * m.side, pace(m) * 0.32 * dt, 3, dt);   // sidles while it has nothing to spit
  if (m.type === 'shaman') shaman(room, m, a, dt);
  if (m.casting > 0 || m.castTimer > 0 || m.beaming || !seen || d < C.from || d > C.to || q.panicT > 0 || f.pet) return;
  m.casting = C.wind; m.aims = []; const n = m.type === 'spitter' && room.wave > 10 ? 2 : 1;
  for (let k = 0; k < n; k++) {   // the second bomb goes beside the target
    const s = k ? (rnd() < 0.5 ? 1 : -1) * (0.1 + rnd() * 0.12) : 0, c = Math.cos(s), v = Math.sin(s), at = { x: cm(m.pos.x + a.dx * c - a.dz * v), y: cm(feetOf(f.p).y), z: cm(m.pos.z + a.dx * v + a.dz * c) };
    const fly = flight(d); m.aims.push({ at, fly }); fx(room, { k: 'warn', id: m.id, ...at, dur: cm(C.wind + fly), fly: cm(fly), col: C.col });
  }
}
function stepShots(room, dt) {
  room.shots = room.shots.filter(s => {
    if ((s.t -= dt) > 0) return true;
    const p = under(room, s.at, s.C.r); if (p && hurt(room, p, s.dmg, s.hit.from) && s.wither) p.witherT = Math.max(p.witherT, WITHER.dur);
    fx(room, s.hit); return false;
  });
}
function shaman(room, m, a, dt) {
  const { f, d } = a;   // from close up a ray that weakens
  if (a.seen && d < (m.beaming ? BEAM.drop : BEAM.near)) {
    m.beaming = true; m.casting = 0; m.beamAcc += dt; let fired = false;
    while (m.beamAcc >= 1 / BEAM.hz) { m.beamAcc -= 1 / BEAM.hz; fired = drain(room, f.p, BEAM.dps / BEAM.hz) || fired; }
    if (fired) { f.p.witherT = Math.max(f.p.witherT, WITHER.dur); fx(room, { k: 'beam', id: m.id, target: f.p.id, from: { x: m.pos.x, z: m.pos.z }, to: { x: f.x, y: f.p.pos.y - 0.3, z: f.z } }); }
  } else m.beaming = false;
  if ((m.healTimer -= dt) > 0 || m.statusEl === 'poison') return;   // poison silences the song
  m.healTimer = MEND.cd; const L = room.monsters.filter(o => o !== m && o.hp > 0 && o.hp < o.maxHp && Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z) < MEND.r);
  for (const o of L) o.hp = Math.min(o.maxHp, o.hp + MEND.hp);
  if (L.length) fx(room, { k: 'mend', id: m.id, to: L.map(o => o.id) });
}

/* ---- rocks: a melee troll keeps 6.5-13 m away from somebody camping on a deck, and throws. True while it is busy with this ---- */
function siege(room, m, a, dt) {
  const k = ROCK.who[m.type], { f, d, dx, dz } = a, ux = dx / d, uz = dz / d;
  if (m.throwT > 0) { m.throwT -= dt; return true; }
  if (!k || !(f.p.upT > ROCK.after) || d > ROCK.far || m.handsFull) return false;   // about every third one waits at the foot of the deck instead
  m.rockCd = (m.rockCd ?? room.rnd() * 1.8) - dt;
  if (d < ROCK.near) { away(room, m, a, 1, dt); return true; }
  if (!a.seen) {   // steps sideways around the target, drifting to 12 m, until there is a clear line
    const r = d > 12 ? 0.4 : -0.25, l = Math.hypot(1, r); walk(room.map, m, (ux * r - uz * m.side) / l, (uz * r + ux * m.side) / l, pace(m) * 0.8 * dt, 6, dt);
  } else if (m.rockCd <= 0 && room.rockCd <= 0) {
    const fly = clamp(d / ROCK.speed, 0.5, 1.35), at = feetOf(f.p); room.rocks.push({ by: m, at, t: ROCK.wind + fly, fly, dmg: (ROCK.dmg + room.wave * ROCK.wave) * k });
    m.throwT = ROCK.pose; m.rockCd = 3.2 + room.rnd() * 1.8; room.rockCd = Math.max(0.8, 1.6 - room.wave * 0.04);
    fx(room, { k: 'rock', id: m.id, to: at, dur: ROCK.wind + fly });
  }
  return true;
}
function stepRocks(room, dt) {
  room.rockCd -= dt;
  room.rocks = room.rocks.filter(r => {
    r.t -= dt; if (r.t > r.fly) return r.by.hp > 0 && !(r.by.frozenSolid > 0);   // still in the hand: it falls down with its thrower
    if (r.t > 0) return true;
    const p = under(room, r.at, ROCK.r); if (p) hurt(room, p, r.dmg, r.by.pos); return false;
  });
}
// Standing in several clouds does not hurt any faster.
function stepPuffs(room, P, dt) {
  for (const c of room.puffs) c.t += dt; room.puffs = room.puffs.filter(c => c.t < PUFF.t);
  for (const p of P) {
    p.puffT = (p.puffT || 0) - dt; if (p.puffT > 0 || p.pos.y - EYE > 1.3) continue;
    const c = room.puffs.find(o => Math.hypot(o.x - p.pos.x, o.z - p.pos.z) < PUFF.r); if (c && hurt(room, p, PUFF.dmg + room.wave * PUFF.wave, c)) p.puffT = 0.5;
  }
}

function fly(room, m, dt) { const k = m.push, v = Math.max(0, 1 - k.t / k.dur); shift(room.map, m, m.pos.x + k.vx * v * dt, m.pos.z + k.vz * v * dt); if ((k.t += dt) >= k.dur) m.push = null; }

// Nobody stands inside another one; the frozen do not give way.
function separate(L) {
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j], dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, R = 0.6 * (a.scale + b.scale), q = dx * dx + dz * dz; if (q >= R * R || q < 1e-6) continue;
    const d = Math.sqrt(q), A = a.frozenSolid > 0 ? 0 : 1, C = b.frozenSolid > 0 ? 0 : 1, k = (R - d) / d / (A + C || 1);
    a.pos.x -= dx * k * A; a.pos.z -= dz * k * A; b.pos.x += dx * k * C; b.pos.z += dz * k * C;
  }
}

/* ===================== what the players are told ===================== */

const playerView = p => ({ id: p.id, name: p.name, pos: { x: cm(p.pos.x), y: cm(p.pos.y), z: cm(p.pos.z) }, yaw: cm(p.yaw), pitch: cm(p.pitch), hp: Math.round(p.hp * 10) / 10, alive: p.alive, witherT: cm(p.witherT),
  k: cm(p.draw), el: p.el, u: Math.floor(p.ult), ...(p.stormT > 0 && { st: cm(p.stormT) }), ...(p.frenzyT > 0 && { fr: cm(p.frenzyT) }) });

// f: whom it is after · m: what it is up to (index in MODES) · g: covers its head · i: what is left of its ice shield · r: raging · p: fleeing in panic
function trollView(m) {
  const q = m.mind, v = { id: m.id, type: m.type, seed: m.seed, pos: { x: cm(m.pos.x), y: 0, z: cm(m.pos.z) }, hp: Math.round(m.hp * 10) / 10, maxHp: m.maxHp, speed: cm(m.speed), scale: Math.round(m.scale * 1000) / 1000, el: m.el,
    st: m.statusEl ? { e: m.statusEl, s: m.statusStacks, f: m.frozenSolid > 0 ? 1 : 0, w: m.wet > 0 ? 1 : 0 } : null, m: Math.max(0, MODES.indexOf(q.mode)) };
  if (q.foe) v.f = q.foe.id; if (q.guard > 0.5) v.g = 1; if (q.shell) v.i = cm(q.shell.hp / q.shell.max); if (q.rage) v.r = 1; if (q.panicT > 0) v.p = 1; if (m.push) v.k = 1;
  return v;
}

/** The regular frame of a tick. */
export const stateMsg = room => ({ t: 'state', tick: room.tick, wave: room.wave, score: room.score, left: room.waveToSpawn, players: present(room).map(playerView), monsters: room.monsters.map(trollView),
  pets: present(room).filter(p => p.wolf && p.playing).map(petView) });

const hello = room => ({ traps: room.traps.snapshot(), plan: room.plan && { n: room.plan.n, main: room.plan.main, lanes: room.plan.lanes }, next: room.next });
/** Everything somebody needs who has just joined. */
export const welcomeMsg = (room, p) => ({ t: 'welcome', proto: PROTO, id: p.id, you: playerView(p), players: present(room).map(playerView), monsters: room.monsters.map(trollView), wave: room.wave, score: room.score, phase: room.phase, authority: 'server', ...hello(room) });
