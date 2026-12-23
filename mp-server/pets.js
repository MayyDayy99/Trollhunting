// The wolves of a co-op room: every archer may bring one. How a wolf thinks is in src/shared/pet.js (the game runs the same one);
// here its bites land. In co-op all wolves fight on the same level, whatever their owner has reached in single player.
import { PET, Pet } from '../src/shared/config.js';
import { fx, clamp, element, fighting, heal, applyStatus, strikeElement, EYE } from './combat.js';
import { walk, free } from './nav.js';

const COATS = ['moss', 'night', 'snow', 'ember'];
const cm = v => Math.round(v * 100) / 100;

/** What a client tells about its wolf when it joins, or when the player changes it: { on, coat, name, lv }. */
export function petOptions(o) {
  if (!o || typeof o !== 'object' || o.on === false) return null;
  return { coat: COATS.includes(o.coat) ? o.coat : 'moss', name: typeof o.name === 'string' ? o.name.replace(/[^\p{L}\p{N} '-]/gu, '').trim().slice(0, 14) : '', lv: clamp(o.lv | 0, 1, PET.xp.length) };
}

/** Gives a player their wolf, or takes it away (o: petOptions). */
export function bringPet(room, p, o) {
  p.pet = o; if (!o) { p.wolf = p.wolfFoe = null; return; }
  if (!p.wolf) {
    const w = p.wolf = new Pet('w' + p.id, { lv: PET.coop }, room.rnd), body = { pos: { x: 0, y: 0, z: 0 }, scale: PET.r / 0.55 };
    p.wolfFoe = { id: w.id, pet: true, wolf: w, x: 0, z: 0, y: 0.7, fx: 0, fz: 1, feet: 0, aim: null, pull: PET.pull };
    p.wolfWorld = {
      owner: { x: 0, z: 0, fx: 0, fz: -1, feet: 0, alive: true }, trolls: room.minds, left: 0,
      free: (x, z, r) => free(room.map, x, z, r),
      move(q, ux, uz, step, dist, dt) { const b = body.pos; b.x = q.x; b.z = q.z; walk(room.map, body, ux, uz, step, dist, dt); q.x = b.x; q.z = b.z; },
    };
    placePet(p);
  }
}
/** Beside its owner, fresh: at the start of a run. */
export function placePet(p) { if (p.wolf) { p.wolf.place(p.pos.x + Math.cos(p.yaw) * 1.6, p.pos.z - Math.sin(p.yaw) * 1.6, p.yaw + Math.PI); lookOf(p); } }

function lookOf(p) {
  const o = p.wolfWorld.owner; o.x = p.pos.x; o.z = p.pos.z; o.fx = -Math.sin(p.yaw); o.fz = -Math.cos(p.yaw); o.feet = p.pos.y - EYE; o.alive = fighting(p);
}

/** { do: 'send' (id: the troll) | 'call' | 'love' | 'help' } Returns null, or why it did not listen. */
export function petCommand(room, p, msg) {
  const w = p.wolf; if (!w) return 'none';
  if (!fighting(p)) return 'down';
  lookOf(p);
  if (msg.do === 'love' || msg.do === 'help') return w.stroke(p.wolfWorld) ? null : 'busy';
  if (msg.do === 'call') return w.command(null) ? null : 'busy';
  if (msg.do !== 'send') return 'malformed';
  const m = room.monsters.find(o => o.id === msg.id && o.hp > 0);
  return !m ? 'gone' : w.command(m.mind) ? null : 'busy';
}

/** One tick of all wolves. Before the trolls think: they see where the wolves are now. */
export function stepPets(room, dt) {
  for (const p of room.players.values()) {
    const w = p.wolf; if (!w || !p.playing) continue;
    lookOf(p); p.wolfWorld.trolls = room.minds; p.wolfWorld.left = room.waveToSpawn;
    if (fighting(p) || w.mode === 'down') w.step(dt, p.wolfWorld);
    for (const e of w.events) act(room, p, e);
    w.events.length = 0;
    const f = p.wolfFoe; f.x = w.x; f.z = w.z; f.fx = Math.sin(w.yaw); f.fz = Math.cos(w.yaw);
  }
}

// What a wolf does becomes damage here; everything also goes to the clients, who show it.
function act(room, p, e) {
  const q = e.m, m = q && q.m, ev = { k: 'pet', p: p.id, e: e.k, ...(m && { m: m.id }) };
  switch (e.k) {
    case 'bite': case 'maul': if (m && m.hp > 0) sink(room, p, m, e.dmg, e.k === 'maul'); break;
    case 'hold': if (m) m.rooted = Math.max(m.rooted, e.dur); ev.t = e.dur; break;
    case 'howl': for (const o of e.list) room.brain.scare(o, PET.howl.scare, 'howl'); break;
    case 'love': heal(p, e.heal); ev.first = !!e.first; break;
    case 'warp': ev.x = cm(e.x); ev.z = cm(e.z); break;
    case 'hurt': ev.d = Math.round(e.d); break;
  }
  if (e.k === 'bite') ev.hard = !!e.hard;
  fx(room, ev);
}
function sink(room, p, m, dmg, maul) {
  const el = element(p.el) || 'base'; let d = dmg * (1 + room.wave * 0.06);
  d *= m.mind && !(m.frozenSolid > 0) ? room.brain.block(m.mind, { melee: true, dmg: d / m.maxHp, el, x: p.wolf.x, z: p.wolf.z }) : 1;
  m.hp -= d * (m.frozenSolid > 0 ? 1.5 : 1); m.lastBy = p.id;
  if (m.hp <= 0) { m.bitten = p.id; m.lastEl = m.statusEl || el; return; }
  if (el !== 'base' && m.el !== el) { if (p.wolf.lv >= PET.strong && !maul) strikeElement(room, p, m, el, d * 0.6, 0.35, false, PET.stun); else applyStatus(m, el, null, null, p, PET.stun); }
  if (m.hp > 0 && !maul) room.brain.bitten(m.mind, p.wolfFoe);
}

/** A troll strikes the wolf. */
export const hurtPet = (f, dmg) => f.wolf.hurt(dmg);

/** What the clients see of a wolf: which player's, where, what it is doing and since when. */
export function petView(p) {
  const w = p.wolf, v = { p: p.id, x: cm(w.x), y: cm(w.y), z: cm(w.z), a: cm(w.yaw), v: cm(w.v), m: w.mode, t: cm(w.t), hp: Math.round(w.hp), max: w.max };
  if (w.dur) v.d = cm(w.dur); if (w.rest) v.r = cm(w.restT); if (w.lying) v.l = 1; if (w.shy) v.s = 1;
  if (w.foe && w.foe.m) v.f = w.foe.m.id;
  return v;
}
