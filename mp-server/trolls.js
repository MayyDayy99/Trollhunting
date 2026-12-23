// The trolls of a co-op room: which type comes, how strong it is, and what is left of a dead one.
// Plain data without I/O; the rules of the fight are in combat.js, the movement in sim.js.
import { R_CAVE, CAVE_ANGS, EL_NULL_CHANCE, TROLL_BASE, HITZONE, waveHp, pickLane, enterLane } from '../src/shared/config.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// Speed limits (m/s) of late waves. Lower than in single player (src/game/18-troll-projectiles.js), because everybody sees
// the trolls with a small delay here.
const SPEED_CAP = { grunt: 4.5, scout: 9.0, brute: 2.2, shaman: 3.6, spitter: 2.8, wisp: 4.5, shard: 3.6 };
const ELEMENTS = ['fire', 'ice', 'poison', 'lightning'];
const LIVE_CAP = 20;                 // splitting brutes never bring more trolls than this onto the field
export const HISTORY = 64;           // positions remembered per troll, one per tick: the last 3.2 s
export const HEAVY = m => m.type === 'brute';

const CAVES = CAVE_ANGS.map(a => ({ x: Math.cos(a) * R_CAVE, z: Math.sin(a) * R_CAVE }));
let seq = 0;                         // ids are unique in the whole process

/** The type of the next troll. The table is the single-player one (pickTrollType in src/game/23-waves-shop-spells.js). */
export function rollType(room) {
  const w = room.wave, shaman = room.monsters.some(m => m.type === 'shaman');
  const table = [
    ['grunt', Math.max(2, 6 - w * 0.25)],
    ['scout', w >= 1 ? clamp(1.5 + w * 0.35, 0, 6) : 0],
    ['brute', w >= 2 ? clamp((w - 1) * 0.5, 0, 4) : 0],
    ['shaman', w >= 4 ? (shaman ? 0.15 : clamp((w - 3) * 0.3, 0, 1.6)) : 0],
    ['spitter', w >= 2 ? clamp((w - 1) * 0.45, 0, 4) : 0],
    ['wisp', w >= 2 ? clamp(1 + (w - 1) * 0.55, 0, 5) : 0],
  ];
  let r = room.rnd() * table.reduce((s, e) => s + e[1], 0);
  for (const e of table) if ((r -= e[1]) <= 0) return e[0];
  return 'grunt';
}

/** Puts a troll on the field and gives it a mind. `o`: hp, speed, scale and optionally el, noSplit, lane. */
export function addTroll(room, type, x, z, o) {
  const base = TROLL_BASE[type], rnd = room.rnd, m = {
    id: 'm' + (seq++).toString(36), seed: (rnd() * 0x100000000) >>> 0,   // the clients build the looks from the seed: everybody sees the same troll
    type, pos: { x, y: 0, z }, hp: o.hp, maxHp: o.hp, speed: o.speed, scale: o.scale, resist: base.resist || null, el: o.el || null, noSplit: !!o.noSplit,
    statusEl: null, statusT: 0, statusStacks: 1, slowMul: 1, terrMul: 1, burnAcc: 0, rooted: 0, wet: 0, charged: 0, frozenSolid: 0, chill: 0, lastReactT: -999, lastInnateReactT: -999,
    meleeCd: 0, swingT: 0, throwT: 0, dashT: 0, dashCd: rnd(), casting: 0, beaming: false, beamAcc: 0, castTimer: 1.5 + rnd() * 1.1, healTimer: 1.5 + rnd() * 1.5,
    side: rnd() < 0.5 ? -1 : 1, head: null, headT: 0, push: null, lastBy: null, lastEl: null, byHead: false, killer: null, bitten: null, now: 0, lane: -1, wp: -1, lo: 0,
    hx: new Float32Array(HISTORY), hz: new Float32Array(HISTORY), hn: 0,
  };
  // reach: a little less than what the weapon looks like, since the players see the troll with a delay
  const q = m.mind = room.brain.add({ id: m.id, type, el: m.el, scale: m.scale, r: HITZONE.body.r * m.scale, speed: m.speed, x, z, reach: type === 'brute' ? Math.max(2.2, 1.45 * m.scale) : type === 'scout' || type === 'shard' ? 1.9 : 2.2 });
  q.m = m; room.monsters.push(m);
  return m;
}

/** The next troll of the wave steps out of the cave its lane starts at. */
export function spawnTroll(room) {
  const n = room.wave, type = rollType(room), b = TROLL_BASE[type], rnd = room.rnd, lane = pickLane(room.plan, rnd), c = CAVES[lane], el = rnd() < EL_NULL_CHANCE ? null : ELEMENTS[(rnd() * 4) | 0];
  const m = addTroll(room, type, c.x * (1 - 2.4 / R_CAVE) + rnd() * 1.8 - 0.9, c.z * (1 - 2.4 / R_CAVE) + rnd() * 1.8 - 0.9,
    { hp: Math.max(1, Math.round(waveHp(n) * b.hpMul)), speed: Math.min((1.5 + n * 0.1) * b.speedMul, SPEED_CAP[type]), scale: (1 + n * 0.012) * b.scaleMul, el });
  enterLane(m, lane, type, rnd);
  return m;
}

/** A brute falls apart into two shards, from wave 11 on into four. */
export function splitBrute(room, m) {
  if (m.type !== 'brute' || m.noSplit) return 0;
  const n = clamp(LIVE_CAP - room.monsters.length, 0, room.wave > 10 ? 4 : 2), b = TROLL_BASE.shard;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + room.rnd() * 0.5 - 0.25;
    addTroll(room, 'shard', m.pos.x + Math.cos(a) * 0.9, m.pos.z + Math.sin(a) * 0.9,
      { hp: Math.max(8, Math.round(m.maxHp * 0.22)), speed: Math.min(m.speed / TROLL_BASE.brute.speedMul * b.speedMul, SPEED_CAP.shard), scale: m.scale * 0.6, noSplit: true });
  }
  return n;
}

/** Remembers where the trolls stand in this tick: a hit is checked against what the archer has seen (combat.js). */
export function remember(room) {
  const i = room.tick % HISTORY;
  for (const m of room.monsters) { m.now = i; m.hx[i] = m.pos.x; m.hz[i] = m.pos.z; if (m.hn < HISTORY) m.hn++; }
}
