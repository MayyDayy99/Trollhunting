// Gameplay numbers that the browser game AND the co-op server (mp-server/server.js) must agree on.
// Pure data: the game reads it as `SHARED` (see vite.config.js), the server imports it.
// Change a value here and both sides change together.
// level.js: the map (paths, stream, traps); brain.js: how the trolls think; pet.js: the wolf; push.js: bodies against walls.
// All are part of `SHARED` as well.
export * from './level.js';
export * from './push.js';
export * from './brain.js';
export * from './pet.js';

// Version of the co-op messages. Raise it when an old game and a new server (or the other way round) no longer understand each
// other: both sides tell theirs when joining, and the game says so on the screen instead of playing with half-working rules.
export const PROTO = 2;

// Troll caves: angle around the clearing (radians) and distance from the centre.
export const R_CAVE = 52.5;
export const CAVE_ANGS = [0.5, 1.4, 2.3, 3.2, 4.1, 5.0, 5.9];

// Share of trolls that spawn without an element (the rest get a random element).
export const EL_NULL_CHANCE = 0.20;

// Status effects per element (the client adds its own tint colours on top).
export const STATUS = {
  fire:      { dur: 4.0, dps: 7, slow: 1.0,  stun: 0,   maxStacks: 3, dpsRamp: 3,       leaves: '' },
  ice:       { dur: 3.0, dps: 0, slow: 0.45, stun: 0,   maxStacks: 3, slowRamp: -0.10,  leaves: 'wet' },
  poison:    { dur: 6.0, dps: 4, slow: 0.85, stun: 0,   maxStacks: 3, dpsRamp: 2,       leaves: '' },
  lightning: { dur: 1.2, dps: 0, slow: 1.0,  stun: 1.2, maxStacks: 1,                   leaves: 'charged' },
};

// Per troll type: size / health / speed multipliers, elemental damage taken, innate element.
// (`speedCap` is NOT shared yet: the client was retuned ~25% faster and the server kept the old caps.)
export const TROLL_BASE = {
  wisp:    { el: 'ice',       scaleMul: 0.95, hpMul: 0.8,  speedMul: 1.2,  resist: { fire: 1.0, ice: 0.35, poison: 0.8, lightning: 1.0 } },
  grunt:   { el: null,        scaleMul: 1.00, hpMul: 1.0,  speedMul: 1.0,  resist: { fire: 1.4, ice: 1.0,  poison: 1.0, lightning: 1.0 } },
  scout:   { el: 'fire',      scaleMul: 0.62, hpMul: 0.45, speedMul: 2.1,  resist: { fire: 1.2, ice: 1.3,  poison: 0.5, lightning: 1.2 } },
  brute:   { el: 'lightning', scaleMul: 1.70, hpMul: 3.4,  speedMul: 0.55, resist: { fire: 0.5, ice: 0.6,  poison: 0.9, lightning: 1.4 } },
  shaman:  { el: null,        scaleMul: 1.05, hpMul: 1.3,  speedMul: 0.8,  resist: { fire: 1.0, ice: 1.0,  poison: 1.3, lightning: 1.5 } },
  spitter: { el: 'poison',    scaleMul: 1.05, hpMul: 0.9,  speedMul: 0.7,  resist: { fire: 1.4, ice: 1.0,  poison: 0.4, lightning: 1.0 } },
  shard:   { el: null,        scaleMul: 0.62, hpMul: 0.9,  speedMul: 1.15, resist: { fire: 0.6, ice: 0.7,  poison: 0.9, lightning: 1.3 } },
};

// The same entries as TROLL_TYPES expects them: `el` only where a type has one.
export function trollBase(type) {
  const { el, ...rest } = TROLL_BASE[type];
  return el ? { el, ...rest } : rest;
}

// The bow without any upgrade (co-op always uses it). `charge` runs from 0 to 1 while drawing.
export const BOW = {
  cd: 0.85,             // s between a shot and the next draw
  draw: 1.5,            // charge per second
  minCharge: 0.18,      // below this the shot is called off
  window: 0.26,         // s after the full draw in which letting go is a perfect shot
  v0: 22, v1: 30,       // m/s: v0 + v1 * charge
  dmg0: 18, dmg1: 30,   // damage: dmg0 + dmg1 * charge
  gravity: 9.2, life: 6,
  perfect: { dmg: 1.3, v: 1.12 },
  zone: { h: 2, b: 1, l: 0.6 },   // head, body, legs
};
export const MELEE = { cd: 0.55, range: 3.4, arc: 0.55, dmg: 24, el: 0.25 };   // el: share of the elemental effect
export const WITHER = { dmg: 0.65, reload: 1.35, dur: 1.2 };                    // the shaman's curse on a player
export const STORM = { t: 7, inv: 1.6, reload: 0.45, draw: 1.9, charge: 1.5,      // the archer after letting the STORM loose
  dmg: 14, wave: 3, heal: 0.1, plain: 2.2, shove: 5, root: 0.8, bolt: 1.6, stun: 1.5, zones: 5 };   // what it does to every troll: harder with every wave; `plain`: without an element twice the blow and `shove` metres back, `bolt`/`stun`: lightning, `zones`: burning ground or gas under this many
export const FRENZY = { t: 9, reload: 0.5, draw: 1.5 };                         // bloodlust
// Charge of the STORM meter (0-100)
export const ULT = { perfect: 1.5, head: 2, kill: 2, killEl: 6, freeze: 4, react: 12, reactInnate: 6, boss: 40 };
export const ORBS = { heal: 30, r: 1.6, respawn: 20, high: 2.2, at: [[6, 2, 0], [-6, -3, 0], [2, -9, 0], [18, 9, 4.1]] };   // [x, z, height of the ground under it]

// Hit spheres of a troll of scale 1, above its feet: the body is the same for every type, the head is the middle of what the
// troll generator makes of the type (tests/troll-shape.test.cjs measures it). The game uses the sizes of the actual troll,
// the server these, with some tolerance.
export const HITZONE = {
  body: { y: 1.45, r: 0.80 }, leg: { y: 0.61, r: 0.58 },
  head: { grunt: [2.35, 0.53], scout: [2.38, 0.63], brute: [2.16, 0.42], shaman: [2.54, 0.55], spitter: [2.24, 0.55], wisp: [2.47, 0.54], shard: [2.32, 0.58] },
};

// Average health of a troll of wave n; the damage of the traps is counted in this unit.
export const waveHp = n => 24 + n * 8 + Math.max(0, n - 5) * 3 + 6 * Math.max(0, n - 20) + 0.35 * Math.pow(Math.max(0, n - 25), 2);

// Traps, terrain and runestones (their places: level.js). `dmg` is in units of waveHp, `player*` are plain health points.
export const TRAPS = {
  bonus: 50, bonusT: 1.2,        // points per troll when traps kill two or more within bonusT seconds
  // a spore pod bursts when something hits it; the element of the arrow decides what else happens
  pod: { r: 4.2, y: 0.82, hitR: 0.6, dmg: 0.95, fire: 1.35, fall: 0.5, shove: 11, shoveT: 0.5, bolts: 6, boltR: 9, bolt: 0.30, chain: 2.5, fuse: 0.14, wait: 26, grow: 4.5, playerR: 3.5, player: 14, knock: 1.7, high: 2.2 },
  // a log on two ropes, tied up to a stake: hitting the knot lets it swing along the path
  log: { len: 3.3, y: 4.62, up: 1.22, g: 23, damp: 0.24, half: 1.72, vMin: 4, dmg: 1.55, raise: 3, cool: 16, knotR: 0.52, player: 12, playerWave: 0.4, playerHalf: 2.05, knock: 3.4 },
  // a tar pit slows down; fire lights it
  tar: { slow: 0.45, playerSlow: 0.55, burn: 8, tick: 0.5, dmg: 0.13, dry: 11, player: 4 },
  water: { slow: 0.74, playerSlow: 0.86, wet: 2.4, boltR: 8.5, bolt: 1.4, conduct: 0.7, root: 0.5, frost: 9, frostR: 2.6 },
  rune: { first: 10, wait: [24, 34], far: 17, r: 1.75, hold: 0.18, high: 1.2, storm: 8, heal: 45, ult: 40, score: 100 },
};
/** Where the knot of log trap i hangs (shoot it to let the log go), relative to the ground: { x, y, z }. */
export function logKnot(q, i) {
  const L = TRAPS.log, ry = Math.atan2(q.ux, q.uz), side = i % 2 ? -1 : 1, lz = L.len * Math.sin(L.up), ly = L.y - L.len * Math.cos(L.up), k = 0.36;
  const x = side * (0.75 + 1.20 * k), y = ly - 0.38 + (0.55 - ly + 0.38) * k, z = lz + 0.05 + 1.45 * k, c = Math.cos(ry), s = Math.sin(ry);
  return { x: q.x + x * c + z * s, y, z: q.z - x * s + z * c };
}
