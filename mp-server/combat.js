// What hits what in a co-op room, and how much it hurts. The clients say what they shot and what they saw it hit; whether that
// could have happened and what comes of it is decided here. No I/O: messages and effects are queued on the room, and time
// (room.now, in seconds) comes from the caller, so tests/coop-sim.test.mjs drives it without waiting.
//
// SHOTS. `arrow_fired` opens an entry in the archer's ledger: where the arrow started, how fast, how hard, which element. The
// server computes the damage from the charge; the bow cannot be drawn faster than BOW allows. A later claim (`hit`, `trap`,
// `land`) names the shot, and the flight path of that shot must have passed there. The path is compared with where the troll
// has been during the last seconds, never with the time of the claim: everybody sees the trolls with a delay, and a hiccup of
// the connection delivers messages in one bunch. An honest hit must not be refused, so there is some tolerance on everything.
// Not checked: walls between archer and troll.
import { STATUS, BOW, MELEE, WITHER, STORM, FRENZY, ULT, ORBS, HITZONE } from '../src/shared/config.js';
import { HISTORY, splitBrute } from './trolls.js';

export const EYE = 1.7;              // pos.y of a player is the height of the eyes
export const MAX_HP = 100;
export const UNKNOWN = 'unknown';  // what onMessage answers to a type it does not know
const RATE = 0.9;                    // an honest archer needs at least this share of the computed time
const SLACK = 0.5;                   // s: a message may come this much too early
const BACKLOG = 4;                   // s: so much shooting may arrive at once after a hiccup of the connection
const GRACE = 1;                     // s: client and server do not see the end of an effect in the same moment
const FROM = 3.5;                    // m: the arrow starts this close to where the archer was last seen
const WIDE = 0.55, LOW = 0.9, TALL = 1.2;   // m of tolerance around a troll: sideways, below, above
const HEAD = 0.7;                    // m of tolerance around its head
const SHOTS = 80;                    // arrows remembered per archer

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const num = (v, or = 0) => typeof v === 'number' && Number.isFinite(v) ? v : or;
export const element = v => typeof v === 'string' && Object.hasOwn(STATUS, v) ? v : null;
export const vec = o => o && [o.x, o.y, o.z].every(v => typeof v === 'number' && Number.isFinite(v)) ? { x: o.x, y: o.y, z: o.z } : null;
export const standing = p => p.playing && p.alive && p.hp > 0;          // still in the run
export const lost = p => p.lostT > 0;                                   // the connection was lost a moment ago, the place is kept (sim.js KEEP)
export const fighting = p => standing(p) && !lost(p);
export const feetOf = p => ({ x: p.pos.x, y: p.pos.y - EYE, z: p.pos.z });

/** An effect for the clients to show (sent with the next tick), and a message to everybody in the room (except one player). */
export const fx = (room, ev) => { room.fx.push(ev); };
export const say = (room, msg, except = null) => { room.out.push({ msg, except }); };

/** A fresh life: the start of a run, or a return to it. */
export function revive(room, p) {
  Object.assign(p, { playing: true, alive: true, hp: MAX_HP, witherT: 0, stormT: -GRACE, invT: 0, frenzyT: -GRACE, ult: 0, shots: new Map(), shotClock: -Infinity, swingClock: -Infinity, orbT: ORBS.at.map(() => 0), upT: 0, freeT: 3 });
}
export function gain(p, n) { if (p && fighting(p)) p.ult = Math.min(100, p.ult + n); }

/* ===================== the archers ===================== */

/** `from`: where it came from (the client points there); `kb`: metres of knock-back. */
export function hurt(room, p, dmg, from, kb) {
  if (!fighting(p) || p.invT > 0) return false;
  fx(room, { k: 'hurt', p: p.id, x: from.x, z: from.z, ...(kb && { kb }) });
  return drain(room, p, dmg);
}
export function drain(room, p, dmg) {
  if (!fighting(p) || p.invT > 0) return false;
  p.hp = clamp(p.hp - dmg, 0, MAX_HP);
  if (p.hp <= 0) { p.hp = 0; p.alive = false; say(room, { t: 'player_down', id: p.id }); }
  return true;
}
export const heal = (p, n) => { if (fighting(p)) p.hp = Math.min(MAX_HP, p.hp + n); };

/** The player closest to a point that something landing there can reach (same height). */
export function under(room, at, r) {
  let best = null, bd = r;
  for (const p of room.players.values()) {
    const d = Math.hypot(p.pos.x - at.x, p.pos.z - at.z);
    if (d < bd && fighting(p) && Math.abs(p.pos.y - EYE - at.y) <= 2.2) { bd = d; best = p; }
  }
  return best;
}

export function stepPlayer(room, p, dt) {
  p.witherT = Math.max(0, p.witherT - dt); p.invT = Math.max(0, p.invT - dt); p.freeT = Math.max(0, p.freeT - dt);
  p.stormT = Math.max(-GRACE, p.stormT - dt); p.frenzyT = Math.max(-GRACE, p.frenzyT - dt);
  for (const [s, shot] of p.shots) if (room.now - shot.t > BOW.life + BACKLOG) p.shots.delete(s); else break;
  // the healing orbs: everybody has their own set, so nobody takes them away from the others
  ORBS.at.forEach(([x, z, y], i) => {
    if (p.orbT[i] > 0) { p.orbT[i] -= dt; return; }
    if (!fighting(p) || p.hp >= MAX_HP || Math.hypot(p.pos.x - x, p.pos.z - z) > ORBS.r + 0.3 || Math.abs(p.pos.y - EYE - y) > ORBS.high) return;
    heal(p, ORBS.heal); p.orbT[i] = ORBS.respawn; fx(room, { k: 'orb', p: p.id, i });
  });
}

/* ===================== shots and claims =====================
   Every handler returns null if all is well, else the reason why nothing came of it (for the tests and the log). */

/** The bow is let go: { s (number of the shot), from, dir (unit vector), charge 0-1, perfect, el } */
export function arrowFired(room, p, msg) {
  const from = vec(msg.from), dir = vec(msg.dir), l = dir ? Math.hypot(dir.x, dir.y, dir.z) : 0;
  if (!from || l < 0.5 || l > 2) return 'malformed';
  if (!fighting(p)) return 'down';
  const charge = clamp(num(msg.charge), 0, 1), perfect = !!msg.perfect && charge > 0.999, el = element(msg.el) || 'base';
  const storm = p.stormT > -GRACE, mad = p.frenzyT > -GRACE;
  const need = RATE * (BOW.cd * (storm ? STORM.reload : 1) * (mad ? FRENZY.reload : 1) + charge / (BOW.draw * (storm ? STORM.draw : 1) * (mad ? FRENZY.draw : 1)));
  const clock = Math.max(p.shotClock + need, room.now - BACKLOG);
  if (clock > room.now + SLACK) return 'rate';
  if (Math.hypot(from.x - p.pos.x, from.z - p.pos.z) > FROM || Math.abs(from.y - p.pos.y) > FROM) return 'from';
  p.shotClock = clock;
  const v = (BOW.v0 + BOW.v1 * charge) * (perfect ? BOW.perfect.v : 1) / l, s = Number.isSafeInteger(msg.s) && !p.shots.has(msg.s) ? msg.s : 'x' + (p.shotN = (p.shotN || 0) + 1);
  p.shots.set(s, { s, t: room.now, el, x: from.x, y: from.y, z: from.z, vx: dir.x * v, vy: dir.y * v, vz: dir.z * v, charge: charge * (storm ? STORM.charge : 1),
    dmg: (BOW.dmg0 + BOW.dmg1 * charge) * (p.witherT > 0 ? WITHER.dmg : 1) * (perfect ? BOW.perfect.dmg : 1), left: el === 'base' && mad ? 3 : 1, seen: new Set() });
  if (p.shots.size > SHOTS) p.shots.delete(p.shots.keys().next().value);
  if (perfect) gain(p, ULT.perfect);
  say(room, { t: 'arrow_fired', id: p.id, from, dir: { x: dir.x / l, y: dir.y / l, z: dir.z / l }, power: charge, charge, perfect, el }, p.id);
  return null;
}

/** Where the arrow passes a point of the map: { off: metres sideways, y: height there, slope }, or null if it never gets there. */
function passes(shot, x, z) {
  const vh = Math.hypot(shot.vx, shot.vz), dx = x - shot.x, dz = z - shot.z;
  if (vh < 1.5) return { off: Math.hypot(dx, dz) * 0.5, y: null, slope: 0 };   // straight up or down: the height says nothing
  const along = (dx * shot.vx + dz * shot.vz) / vh, T = Math.max(0, along) / vh;
  if (T > BOW.life) return null;
  const vy = shot.vy - BOW.gravity * T;
  return { off: along < 0 ? Math.hypot(dx, dz) : Math.abs(dx * shot.vz - dz * shot.vx) / vh, y: shot.y + shot.vy * T - 0.5 * BOW.gravity * T * T, slope: Math.min(4, Math.abs(vy) / vh) };
}
/** How the shot can have struck the troll at one of the places where it has been lately: 2 = in the head, 1 = somewhere, 0 = not at all. */
function struck(shot, m) {
  const S = m.scale, [hy, hr] = HITZONE.head[m.type], top = (hy + hr) * S, wide = HITZONE.body.r * S + WIDE;
  let best = 0;
  const at = (x, z) => {
    const q = passes(shot, x, z); if (!q || q.off > wide) return;
    if (q.y == null) { best = 2; return; }
    const e = q.slope;                                             // on a steep path half a metre along the way is half a metre in height, too
    if (q.y < -LOW - e || q.y > top + TALL + e) return;
    best = Math.max(best, q.off < hr * S + WIDE && Math.abs(q.y - hy * S - 0.15) < hr * S + HEAD + e ? 2 : 1);
  };
  at(m.pos.x, m.pos.z);
  for (let i = 0, k = m.now ?? 0; i < m.hn && best < 2; i++) {
    const a = (k - i + HISTORY) % HISTORY, b = (a - 1 + HISTORY) % HISTORY;
    at(m.hx[a], m.hz[a]);
    if (i + 1 < m.hn && best < 2 && Math.hypot(m.hx[a] - m.hx[b], m.hz[a] - m.hz[b]) < 2) at((m.hx[a] + m.hx[b]) / 2, (m.hz[a] + m.hz[b]) / 2);   // a sprinting scout covers a metre per tick
  }
  return best;
}

// The shot a claim talks about. A page from before the protocol had numbers names none: then it is the newest one that fits.
function claimed(p, msg, fits) {
  if (msg.s != null) { const shot = p.shots.get(msg.s); return shot && shot.left > 0 ? shot : null; }
  let found = null; for (const shot of p.shots.values()) if (shot.left > 0 && fits(shot)) found = shot;
  return found;
}

/** An arrow has struck a troll: { s, monsterId, zone: 'h' | 'b' | 'l' } */
export function arrowHit(room, p, msg) {
  if (!fighting(p)) return 'down';
  const m = room.monsters.find(o => o.id === msg.monsterId && o.hp > 0), zone = msg.zone || (msg.headshot ? 'h' : 'b');
  const shot = claimed(p, msg, o => !m || (!o.seen.has(m.id) && struck(o, m)));
  if (!shot) return 'shot';
  if (!m) {   // somebody else was faster: the others still see the arrow strike
    shot.left--; say(room, { t: 'hit', id: p.id, monsterId: msg.monsterId, s: msg.s, headshot: zone === 'h', dmg: 0, killed: false, score: room.score }); return 'gone';
  }
  if (shot.seen.has(m.id)) return 'twice';
  const how = struck(shot, m);
  if (!how) return 'miss';
  shot.seen.add(m.id); shot.left--;
  const head = zone === 'h' && how === 2, vh = Math.hypot(shot.vx, shot.vz) || 1;
  const r = wound(room, p, m, { dmg: shot.dmg * (head ? BOW.zone.h : zone === 'l' ? BOW.zone.l : 1), el: shot.el, charge: shot.charge, head, from: { x: m.pos.x - shot.vx / vh * 5, z: m.pos.z - shot.vz / vh * 5 } });
  if (shot.el === 'lightning' && !r.absorbed) room.traps.conduct(m, shot.dmg, p.id);
  tell(room, p, m, r, { head, el: shot.el, s: msg.s });
  return null;
}

/** A blow with the hand weapon: { monsterId, head, el } */
export function meleeHit(room, p, msg) {
  if (!fighting(p)) return 'down';
  const clock = Math.max(p.swingClock + MELEE.cd * RATE, room.now - BACKLOG);
  if (clock > room.now + SLACK) return 'rate';
  const m = room.monsters.find(o => o.id === msg.monsterId && o.hp > 0); if (!m) return 'gone';
  const R = MELEE.range + HITZONE.body.r * m.scale + 1.2;
  let d = Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z);
  for (let i = 0; i < Math.min(m.hn, 24); i++) { const a = ((m.now ?? 0) - i + HISTORY) % HISTORY; d = Math.min(d, Math.hypot(m.hx[a] - p.pos.x, m.hz[a] - p.pos.z)); }
  if (d > R || p.pos.y - EYE > 2.4 * m.scale + 0.6) return 'far';
  p.swingClock = clock;
  const el = element(msg.el) || 'base', head = !!(msg.head || msg.headshot);
  const r = wound(room, p, m, { dmg: MELEE.dmg, el, charge: MELEE.el, head, mul: MELEE.el, melee: true, from: p.pos });
  tell(room, p, m, r, { head, el, melee: true });
  return null;
}

// Everybody hears about a blow at once; the state of the troll follows with the next tick.
function tell(room, p, m, r, o) {
  const killed = m.hp <= 0; if (killed) { m.byHead = o.head; m.lastEl = m.statusEl || o.el; reap(room); }
  say(room, { t: 'hit', id: p.id, monsterId: m.id, s: o.s, headshot: o.head, dmg: Math.round(r.dmg * 10) / 10, killed, score: room.score, el: o.el, reaction: r.reaction, reactPos: { x: m.pos.x, z: m.pos.z }, absorbed: r.absorbed, blocked: r.blocked, melee: o.melee });
}

/** Did this shot pass a fixed thing at height y? (the targets of the traps: r = their size; and the end of the flight) Takes the shot. */
export function takeShot(room, p, msg, x, y, z, r) {
  if (!fighting(p)) return null;
  const near = o => { const q = passes(o, x, z); return !!q && q.off < r && (q.y == null || y == null || Math.abs(q.y - y) < r + q.slope); };
  const shot = claimed(p, msg, near);
  if (!shot || !near(shot)) return null;
  shot.left = 0; return shot;
}

/** The STORM: only with a full meter, which is counted here. */
export function storm(room, p, el) {
  if (!fighting(p)) return 'down';
  if (p.ult < 100) return 'meter';
  p.ult = 0; p.stormT = STORM.t; p.invT = STORM.inv; heal(p, MAX_HP * STORM.heal);
  el = element(el); let zones = 0;
  for (const m of room.monsters.slice()) {
    if (m.hp <= 0) continue;
    const { x, z } = m.pos, dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz) || 1; let dmg = STORM.dmg + room.wave * STORM.wave; m.lastBy = p.id;
    if (!el) { dmg *= STORM.plain; const v = 2 * STORM.shove / STORM.root / Math.max(0.7, m.scale); m.push = { vx: dx / d * v, vz: dz / d * v, t: 0, dur: STORM.root }; m.rooted = Math.max(m.rooted, STORM.root); }   // slows down evenly: v * t / 2 metres
    else applyStatus(m, el, null, 3, p);
    if (el === 'lightning') { dmg *= STORM.bolt; m.rooted = Math.max(m.rooted, STORM.stun); }
    else if ((el === 'fire' || el === 'poison') && zones++ < STORM.zones) addZone(room, el === 'fire' ? 'fire' : 'gas', x, z, el === 'fire' ? 5 : 4.5, { by: p.id });
    m.hp -= dmg;
  }
  fx(room, { k: 'reaction', kind: 'nova', x: p.pos.x, z: p.pos.z, el: el || 'base', p: p.id });
  reap(room);
  return null;
}

/* ===================== what a blow does to a troll ===================== */

export const nearest = (room, x, z, except, R, max) => room.monsters.filter(m => m !== except && m.hp > 0 && Math.hypot(m.pos.x - x, m.pos.z - z) - 0.7 < R)
  .sort((a, b) => Math.hypot(a.pos.x - x, a.pos.z - z) - Math.hypot(b.pos.x - x, b.pos.z - z)).slice(0, max);

/** One blow of a player (`from`: the side it comes from): shield or raised arms, weakness, brittle ice, then the element. */
export function wound(room, p, m, { dmg, el, charge, head, mul = 1, melee = false, from }) {
  const full = dmg * (m.frozenSolid > 0 ? 1.5 : 1) * ((m.resist && m.resist[el]) || 1);
  if (el !== 'base' && m.el === el) {   // its own element does it good
    m.hp = Math.min(m.maxHp, m.hp + full * 0.2); fx(room, { k: 'reaction', kind: 'absorb', el, x: m.pos.x, z: m.pos.z });
    return { dmg: 0, absorbed: true, blocked: false, reaction: null };
  }
  const k = m.mind && !(m.frozenSolid > 0) ? room.brain.block(m.mind, { head, el, melee, dmg: full / m.maxHp, x: from.x, z: from.z }) : 1;
  m.hp -= full * k; m.lastBy = p.id; if (head) gain(p, ULT.head);
  return { dmg: full * k, absorbed: false, blocked: k < 0.4, reaction: el !== 'base' && k >= 0.4 ? strikeElement(room, p, m, el, dmg * mul, charge, head) : null };
}

/** The elemental part of a blow. Returns the name of the reaction with what is already on the troll, if there was one. */
export function strikeElement(room, p, m, el, dmg, charge, head, maxStun) {
  let id = room.now - m.lastReactT < 0.45 ? null : reactionOf(el, m, m.el);
  if (id) {
    const innate = !reactionOf(el, m, null);                       // only because of what the troll is made of: less often
    if (innate && room.now - m.lastInnateReactT < 2.5) id = null; else { if (innate) m.lastInnateReactT = room.now; gain(p, innate ? ULT.reactInnate : ULT.react); }
  }
  if (id) { m.lastReactT = room.now; if (!react(room, p, id, m, dmg, charge)) applyStatus(m, el, charge, null, p, maxStun); return id; }
  splash(room, p, m.pos.x, m.pos.z, el, dmg, head, m, 1);
  if (el === 'lightning') chain(room, p, m, dmg);
  else if (el === 'poison') addZone(room, 'gas', m.pos.x, m.pos.z, 4.5, { by: p && p.id });
  applyStatus(m, el, charge, null, p, maxStun);
  return null;
}

/** stacks: null = by the charge of the shot; p: who gets the credit. */
export function applyStatus(m, el, charge, stacks, p, maxStun = Infinity) {
  const s = STATUS[el]; if (!s) return;
  const add = stacks != null ? stacks : charge != null && charge >= 0.66 ? 2 : 1, dur = s.dur * Math.min((m.resist && m.resist[el]) || 1, 1.6), max = s.maxStacks || 1;
  if (p) m.lastBy = p.id;
  if (m.statusEl === el) { m.statusStacks = Math.min(max, m.statusStacks + add); m.statusT = Math.max(m.statusT, dur); }
  else Object.assign(m, { statusEl: el, statusT: dur, burnAcc: 0, statusStacks: Math.min(max, add) });
  if (el === 'ice') { m.slowMul = iceSlow(m); if (m.statusStacks >= 3 || (charge != null && charge >= 0.85)) freeze(m, 2, p); }
  else if (s.slow < 1) m.slowMul = Math.min(m.slowMul, s.slow);
  if (s.stun > 0) m.rooted = Math.max(m.rooted, Math.min(s.stun, maxStun));
  if (el === 'lightning') m.charged = Math.max(m.charged, 2);
}
const iceSlow = m => Math.max(0.25, STATUS.ice.slow + (STATUS.ice.slowRamp || 0) * (m.statusStacks - 1));
export function freeze(m, t, p) { if (!(m.frozenSolid > 0)) gain(p, ULT.freeze); m.frozenSolid = Math.max(m.frozenSolid, t); }

/** Around the point of impact; lightning jumps instead of splashing. */
export function splash(room, p, x, z, el, dmg, head, except, k) {
  const R = (el === 'fire' ? 3.6 : el === 'ice' ? 3 : el === 'poison' ? 2.6 : 0) * k;
  room.traps.splash(el, x, z, R || 1.8, p && p.id);
  if (R <= 0) return;
  const share = (el === 'fire' ? 0.3 : el === 'ice' ? 0.22 : 0.2) * (head ? 1.5 : 1);
  for (const m of nearest(room, x, z, except, R, 4)) { m.hp -= dmg * share; applyStatus(m, el, null, 1, p); }
  fx(room, { k: 'reaction', kind: 'splash', el, x, z, r: R });
}

function reactionOf(el, m, innate) {
  const has = k => m.statusEl === k || innate === k, iced = has('ice') || m.frozenSolid > 0, charged = m.charged > 0 || innate === 'lightning';
  if (el === 'lightning') return iced ? 'overload' : has('poison') || charged ? 'galvanic' : null;
  if (el === 'ice') return has('fire') ? 'steam' : charged ? 'overload' : has('poison') ? 'frostrot' : null;
  if (el === 'fire') return iced ? 'steam' : has('poison') ? 'ignite' : null;
  if (el === 'poison') return has('fire') ? 'ignite' : charged ? 'galvanic' : null;
  return null;
}

const flat = m => ({ x: m.pos.x, z: m.pos.z });
function chain(room, p, m, dmg) {
  const { x, z } = m.pos, wet = room.monsters.some(o => o.hp > 0 && o.wet > 0 && Math.hypot(o.pos.x - x, o.pos.z - z) < 10);
  let prev = m;
  for (const o of nearest(room, x, z, m, wet ? 10 : 7, 5).sort((a, b) => (b.wet > 0) - (a.wet > 0)).slice(0, wet ? 4 : 2)) {
    o.hp -= dmg * (o.wet > 0 ? 0.9 : 0.5); applyStatus(o, 'lightning', null, null, p); fx(room, { k: 'chain', from: flat(prev), to: flat(o), el: 'lightning' }); prev = o;
  }
}

// Two elements meet. Returns true if nothing is left of the new one (its status is not applied then).
function react(room, p, id, m, dmg, charge) {
  const { x, z } = m.pos, credit = o => { if (p) o.lastBy = p.id; };
  let skip = false;
  if (id === 'overload') {
    m.hp -= dmg * 1.2; m.frozenSolid = 0; m.rooted = Math.max(m.rooted, 1.6);
    for (const o of nearest(room, x, z, m, 9, 4)) { o.hp -= dmg * 0.6; o.rooted = Math.max(o.rooted, 1.6); o.frozenSolid = 0; credit(o); fx(room, { k: 'chain', from: { x, z }, to: flat(o), el: 'lightning' }); }
  } else if (id === 'steam') {
    m.hp -= dmg * 0.9; Object.assign(m, { statusEl: null, statusStacks: 1, frozenSolid: 0, wet: Math.max(m.wet, 2.5) }); skip = true;
    for (const o of nearest(room, x, z, m, 3.5, 3)) o.rooted = Math.max(o.rooted, 0.3);
    addZone(room, 'steam', x, z, 1.5); addZone(room, 'puddle', x, z, 6);
  } else if (id === 'ignite') {
    m.hp -= dmg + 12 + 3 * m.statusStacks;
    for (const o of nearest(room, x, z, m, 5.85 * (0.75 + 0.5 * (charge == null ? 0.5 : charge)), 6)) { o.hp -= dmg * 0.5; applyStatus(o, 'fire', null, 1, p); }
    addZone(room, 'fire', x, z, 5, { by: p && p.id });
  } else if (id === 'galvanic') {
    m.hp -= dmg * 0.5; let prev = m;
    for (const o of nearest(room, x, z, m, 8, 3)) { o.hp -= dmg * 0.4; o.rooted = Math.max(o.rooted, 0.6); applyStatus(o, 'poison', null, 1, p); fx(room, { k: 'chain', from: flat(prev), to: flat(o), el: 'poison' }); prev = o; }
  } else if (id === 'frostrot') { freeze(m, 1.2, p); m.slowMul = Math.min(m.slowMul, 0.35); skip = true; }
  fx(room, { k: 'reaction', kind: id, x, z });
  return skip;
}

/* ===================== the ground ===================== */
const ZONE = { gas: [2.2, 3, 'poison'], fire: [2.5, 5, 'fire'], frost: [2.4, 0], puddle: [2.5, 0], steam: [3.5, 0] };   // radius, damage per second, element
export function addZone(room, kind, x, z, life, o) {
  const [r, dps, el] = ZONE[kind], c = { kind, x, z, r, dps, el, life, tick: 0.5, by: null, ...o };
  if (room.zones.length >= 14) room.zones.shift();
  room.zones.push(c); fx(room, { k: 'zone', kind, x, z, max: life });
  return c;
}
export function stepZones(room, dt) {
  for (const c of room.zones) {
    c.life -= dt; if ((c.tick -= dt) > 0) continue; c.tick = 0.5;
    for (const m of room.monsters) {
      if (m.hp <= 0 || Math.hypot(m.pos.x - c.x, m.pos.z - c.z) - 0.7 >= c.r) continue;
      if (c.dps) { m.hp -= c.dps * 0.5; if (c.by) m.lastBy = c.by; applyStatus(m, c.el, null, 1); }
      else if (c.kind === 'frost') { m.chill = Math.max(m.chill, 0.7); m.wet = Math.max(m.wet, 1); }
      else if (c.kind === 'puddle') m.wet = Math.max(m.wet, 2);
      else m.rooted = Math.max(m.rooted, 0.3);
    }
  }
  room.zones = room.zones.filter(c => c.life > 0);
}

/** Burning, freezing, soaking: what is on a troll, tick by tick. */
export function stepStatus(m, dt) {
  for (const k of ['wet', 'charged', 'frozenSolid', 'chill', 'rooted', 'meleeCd']) if (m[k] > 0) m[k] -= dt;
  if (!m.statusEl) { m.slowMul = m.chill > 0 ? 0.55 : 1; return; }
  const el = m.statusEl, s = STATUS[el], dps = (s.dps + (s.dpsRamp || 0) * (m.statusStacks - 1)) * ((m.resist && m.resist[el]) || 1) * (el === 'poison' && m.frozenSolid > 0 ? 1.3 : 1);
  m.statusT -= dt;
  if (dps > 0 && (m.burnAcc += dps * dt) >= 1) { const d = Math.floor(m.burnAcc); m.burnAcc -= d; m.hp -= d; }
  if (el === 'ice') m.slowMul = iceSlow(m); else if (s.slow < 1) m.slowMul = s.slow;
  if (m.statusT <= 0) { if (el === 'ice') m.wet = Math.max(m.wet, 2.5); Object.assign(m, { statusEl: null, statusStacks: 1, frozenSolid: 0, slowMul: m.chill > 0 ? 0.55 : 1 }); }
}

/** Takes the dead off the field: points, credit, shards, and the others see it. */
export function reap(room) {
  const dead = room.monsters.filter(m => m.hp <= 0); if (!dead.length) return;
  room.monsters = room.monsters.filter(m => m.hp > 0);
  for (const m of dead) {
    const by = room.players.get(m.lastBy), el = m.lastEl || m.statusEl || null;
    room.score += m.byHead ? 150 : 100; gain(by, el && el !== 'base' ? ULT.killEl : ULT.kill);
    fx(room, { k: 'kill', id: m.id, el: el === 'base' ? null : el, x: m.pos.x, z: m.pos.z, by: m.lastBy, ...(m.killer && { trap: m.killer }), ...(m.bitten && { bite: m.bitten }) });
    room.brain.died(m.mind, m.killer);
    if (splitBrute(room, m)) fx(room, { k: 'split', x: m.pos.x, z: m.pos.z });
    for (const p of room.players.values()) if (p.wolf) p.wolf.killed(m.mind, m.bitten === p.id);
  }
}
