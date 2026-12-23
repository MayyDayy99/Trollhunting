// The map fights back: spore pods, log traps, tar pits, the stream and the runestones of a co-op room. Places and numbers are the
// shared ones (src/shared/level.js, TRAPS in config.js); the rules are those of src/game/17-level-tactics.js, which shows them.
// Every change of state goes out as an effect (`pod`, `log`, `tar`, `rune`, `water`, `trapn`), the whole state once in `welcome`.
import { TRAPS, MAP, HITZONE, FRENZY, waveHp, logKnot, inWater } from '../src/shared/config.js';
import { fx, clamp, hurt, heal, gain, fighting, nearest, applyStatus, freeze, addZone, takeShot, EYE } from './combat.js';
import { HEAVY } from './trolls.js';

const { pod: POD, log: LOG, tar: TAR, water: WATER, rune: RUNE } = TRAPS;
const AIM = 1;                       // m of tolerance around a target that an arrow says it has hit
const LOG_ST = ['armed', 'swing', 'raise', 'cool'], TAR_ST = ['wet', 'burn', 'dry'];
const feet = p => p.pos.y - EYE, dist = (p, x, z) => Math.hypot(p.pos.x - x, p.pos.z - z), cm = v => Math.round(v * 100) / 100;

export class Traps {
  constructor(room) {
    this.room = room;
    this.pods = MAP.pods.map(({ x, z }) => ({ x, z }));
    this.logs = MAP.logs.map((q, i) => ({ x: q.x, z: q.z, ux: q.ux, uz: q.uz, knot: logKnot(q, i), hit: new Set(), pl: new Set() }));
    this.tars = MAP.tars.map(({ x, z, r }) => ({ x, z, r }));
    // the same places as the trolls see them; `live`: dangerous at the moment (src/shared/brain.js)
    this.seen = [...this.pods.map(o => ({ k: 'pod', x: o.x, z: o.z, r: 3.4, o })), ...this.logs.map(o => ({ k: 'log', x: o.x, z: o.z, r: 2.7, o })), ...this.tars.map(o => ({ k: 'tar', x: o.x, z: o.z, r: o.r + 0.4, o }))];
    this.reset();
  }
  reset() {
    for (const o of this.pods) Object.assign(o, { grow: 1, wait: 0, fuse: 0, el: 'base', by: null });
    for (const o of this.logs) { Object.assign(o, { st: 'armed', th: LOG.up, om: 0, t: 0, by: null }); o.hit.clear(); o.pl.clear(); }
    for (const o of this.tars) Object.assign(o, { st: 'wet', t: 0, tick: 0, by: null });
    this.rune = { act: -1, last: -1, wait: RUNE.first, hold: new Map() };
    this.kills = { n: 0, t: 0 };
  }
  /** At the start of a wave the traps are ready again soon. */
  wave() {
    for (const o of this.pods) if (o.grow < 1) o.wait = Math.min(o.wait, 1.5);
    for (const o of this.logs) if (o.st === 'cool') o.t = Math.min(o.t, 1.5);
  }
  get unit() { return waveHp(Math.max(1, this.room.wave)); }
  who(id) { return this.room.players.get(id) || null; }

  /* ---- an arrow has hit a target (`trap`: { s, k: 'pod' | 'log', i }) or the end of its flight (`land`: { s, x, y, z }) ---- */
  shot(p, msg) {
    const pod = msg.k === 'pod', o = (pod ? this.pods : msg.k === 'log' ? this.logs : [])[msg.i];
    if (!o) return 'malformed';
    if (pod ? o.grow < 0.5 : o.st !== 'armed') return 'spent';
    const s = pod ? takeShot(this.room, p, msg, o.x, POD.y, o.z, POD.hitR + AIM) : takeShot(this.room, p, msg, o.knot.x, o.knot.y, o.knot.z, LOG.knotR + AIM);
    if (!s) return 'shot';
    if (pod) this.burst(msg.i, s.el, p.id); else this.release(msg.i, p.id);
    return null;
  }

  /* ---- damage by a trap; `killer`: what the other trolls learn from ---- */
  hurt(m, dmg, el, killer, by) {
    if (m.hp <= 0) return false;
    m.hp -= dmg * (m.frozenSolid > 0 ? 1.5 : 1); if (by) m.lastBy = by;
    if (el && el !== 'base') { if (m.hp > 0) applyStatus(m, el, null, el === 'ice' ? 2 : 1, this.who(by)); else m.lastEl = el; }
    if (m.hp > 0) return false;
    m.killer = killer; this.kills.n++; this.kills.t = TRAPS.bonusT; return true;
  }
  shove(m, ux, uz, v, t) {
    const k = HEAVY(m) ? 0.4 : 1; if (k < 1) t = 0.4;
    m.push = { vx: ux * v * k, vz: uz * v * k, t: 0, dur: t }; m.rooted = Math.max(m.rooted, t);
  }

  /* ---- SPORE PODS ---- */
  burst(i, el, by) {
    const o = this.pods[i], { room } = this; if (!o || o.grow < 0.5) return false;
    const { x, z } = o, D = this.unit * POD.dmg * (el === 'fire' ? POD.fire : 1);
    Object.assign(o, { grow: 0, wait: POD.wait, fuse: 0 }); fx(room, { k: 'pod', i, el });
    for (const m of nearest(room, x, z, null, POD.r, 14)) {
      const dx = m.pos.x - x, dz = m.pos.z - z, d = Math.hypot(dx, dz) || 1, k = 1 - POD.fall * Math.min(1, d / POD.r);
      if (this.hurt(m, D * k, el === 'base' ? 'poison' : el, 'pod', by)) continue;
      if (el === 'ice') freeze(m, 2, this.who(by)); else this.shove(m, dx / d, dz / d, POD.shove * k, POD.shoveT);
    }
    if (el === 'fire') { addZone(room, 'fire', x, z, 6, { dps: 4 + room.wave * 0.6, by }); this.igniteNear(x, z, POD.r * 0.8, by); }
    else if (el === 'ice') addZone(room, 'frost', x, z, 7);
    else if (el === 'lightning') for (const m of nearest(room, x, z, null, POD.boltR, POD.bolts)) { fx(room, { k: 'chain', from: { x, z }, to: { x: m.pos.x, z: m.pos.z }, el }); this.hurt(m, this.unit * POD.bolt, el, 'pod', by); }
    else { addZone(room, 'gas', x, z, 4.5, { by }); if (el === 'poison') addZone(room, 'gas', x + 0.8, z - 0.6, 7, { by }); }
    for (const p of room.players.values()) { const d = dist(p, x, z); if (d < POD.playerR && feet(p) < POD.high) hurt(room, p, POD.player * (1 - 0.5 * d / POD.playerR), { x, z }, POD.knock); }
    for (const w of this.pods) if (w !== o && w.grow > 0.5 && Math.hypot(w.x - x, w.z - z) < POD.r + POD.chain) Object.assign(w, { fuse: POD.fuse, el, by });   // one sets off the next
    return true;
  }
  stepPods(dt) {
    this.pods.forEach((o, i) => {
      if (o.fuse > 0 && (o.fuse -= dt) <= 0) this.burst(i, o.el, o.by);
      if (o.grow >= 1) return;
      if (o.wait > 0) o.wait -= dt; else if ((o.grow = Math.min(1, o.grow + dt / POD.grow)) >= 1) fx(this.room, { k: 'pod', i, up: 1 });
    });
  }

  /* ---- LOG TRAPS: a pendulum; the first swing goes from the altar towards the cave ---- */
  release(i, by) {
    const o = this.logs[i]; if (!o || o.st !== 'armed') return false;
    Object.assign(o, { st: 'swing', om: 0, t: 0, by }); o.hit.clear(); o.pl.clear(); fx(this.room, { k: 'log', i }); return true;
  }
  stepLogs(dt) {
    this.logs.forEach((o, i) => {
      if (o.st === 'armed') return;
      if (o.st === 'swing') {
        o.t += dt; const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
        for (let k = 0; k < n; k++) {
          const a = o.th, w = o.om; o.om += (-(LOG.g / LOG.len) * Math.sin(o.th) - LOG.damp * o.om) * h; o.th += o.om * h;
          if (w * o.om < 0) { o.hit.clear(); o.pl.clear(); }        // on the way back it may hit the same ones again
          this.sweep(o, a, o.th);
        }
        if (o.t > 6.5 || (o.t > 2.5 && Math.abs(o.om) < 0.7 && Math.abs(o.th) < 0.4)) { o.st = 'raise'; o.t = 0; }
      } else if (o.st === 'raise') { if ((o.t += dt) >= LOG.raise) { o.st = 'cool'; o.t = LOG.cool; o.th = LOG.up; } }
      else if ((o.t -= dt) <= 0) { Object.assign(o, { st: 'armed', th: LOG.up, om: 0, t: 0 }); fx(this.room, { k: 'log', i, up: 1 }); }
    });
  }
  sweep(o, a, b) {
    const v = Math.abs(o.om) * LOG.len; if (v < LOG.vMin) return;
    const { room } = this, s0 = LOG.len * Math.sin(a), s1 = LOG.len * Math.sin(b), y = LOG.y - LOG.len * Math.cos((a + b) / 2), dir = s1 >= s0 ? 1 : -1, lo = Math.min(s0, s1), hi = Math.max(s0, s1);
    const place = p => { const dx = p.x - o.x, dz = p.z - o.z; return [dx * o.ux + dz * o.uz, Math.abs(dz * o.ux - dx * o.uz)]; };   // along the path, and beside it
    for (const m of room.monsters) {
      if (m.hp <= 0 || o.hit.has(m)) continue;
      const [ln, lat] = place(m.pos), r = HITZONE.body.r * m.scale, [hy, hr] = HITZONE.head[m.type];
      if (lat > LOG.half + r * 0.6 || ln < lo - 0.5 - r * 0.7 || ln > hi + 0.5 + r * 0.7 || y - 0.55 > (hy + hr) * m.scale) continue;
      o.hit.add(m); if (!this.hurt(m, this.unit * LOG.dmg * clamp(v / 8.5, 0.7, 1.15), null, 'log', o.by)) this.shove(m, o.ux * dir, o.uz * dir, v * 1.5, 0.6);
    }
    for (const p of room.players.values()) {
      if (o.pl.has(p.id) || !fighting(p)) continue;
      const [ln, lat] = place(p.pos), f = feet(p);
      if (lat >= LOG.playerHalf || ln <= lo - 0.85 || ln >= hi + 0.85 || y - 0.5 >= f + 1.75 || y + 0.5 <= f) continue;
      o.pl.add(p.id); hurt(room, p, LOG.player + room.wave * LOG.playerWave, { x: o.x - o.ux * dir * 4, z: o.z - o.uz * dir * 4 }, LOG.knock);
    }
  }

  /* ---- TAR ---- */
  inTar(o, x, z, pad = 0) { return Math.hypot(x - o.x, z - o.z) < o.r * 0.94 + pad; }
  ignite(i, by) { const o = this.tars[i]; if (o.st !== 'wet') return false; Object.assign(o, { st: 'burn', t: TAR.burn, tick: 0, by }); fx(this.room, { k: 'tar', i, s: 'burn' }); return true; }
  igniteNear(x, z, r, by) { this.tars.forEach((o, i) => { if (Math.hypot(x - o.x, z - o.z) < o.r + r) this.ignite(i, by); }); }
  stepTars(dt) {
    const { room } = this;
    this.tars.forEach((o, i) => {
      if (o.st === 'burn') {
        o.t -= dt;
        if ((o.tick -= dt) <= 0) {
          o.tick = TAR.tick;
          for (const m of room.monsters) if (m.hp > 0 && this.inTar(o, m.pos.x, m.pos.z, 0.3)) this.hurt(m, this.unit * TAR.dmg, 'fire', 'tar', o.by);
          for (const p of room.players.values()) if (feet(p) < 0.8 && this.inTar(o, p.pos.x, p.pos.z)) hurt(room, p, TAR.player, o);
        }
        if (o.t <= 0) { o.st = 'dry'; o.t = TAR.dry; fx(room, { k: 'tar', i, s: 'dry' }); }
      } else if (o.st === 'dry') { if ((o.t -= dt) <= 0) { o.st = 'wet'; o.tick = 0; fx(room, { k: 'tar', i, s: 'wet' }); } }
      else if ((o.tick -= dt) <= 0) {   // a fire beside it, or somebody burning who wades in, lights it
        o.tick = 0.25; const z = room.zones.find(q => q.kind === 'fire' && Math.hypot(q.x - o.x, q.z - o.z) < o.r + q.r * 0.7);
        const m = !z && room.monsters.find(q => q.hp > 0 && (q.statusEl === 'fire' || q.mind.rage) && this.inTar(o, q.pos.x, q.pos.z, -0.2));
        if (z || m) this.ignite(i, z ? z.by : m.lastBy);
      }
    });
  }

  /* ---- WATER ---- */
  /** Lightning strikes a troll that stands in the water: it goes on to the others. */
  conduct(m, dmg, by) { if (inWater(m.pos.x, m.pos.z)) this.water('lightning', m.pos.x, m.pos.z, dmg * WATER.conduct, m, by); }
  water(el, x, z, dmg, skip, by) {
    const { room } = this, wet = (R, max) => nearest(room, x, z, skip, R, max).filter(m => inWater(m.pos.x, m.pos.z)), to = [];
    if (el === 'lightning') for (const m of wet(WATER.boltR, 12)) { to.push([cm(m.pos.x), cm(m.pos.z)]); m.rooted = Math.max(m.rooted, WATER.root); this.hurt(m, dmg * WATER.bolt, el, null, by); }
    else if (el === 'ice') { addZone(room, 'frost', x, z, WATER.frost); for (const m of wet(WATER.frostR, 6)) applyStatus(m, 'ice', null, 2, this.who(by)); }
    else if (el === 'fire') addZone(room, 'steam', x, z, 1.6);
    else return;
    fx(room, { k: 'water', el, x, z, ...(to.length && { to }) });
  }
  /** An elemental arrow has ended its flight here (floor: on the ground, not in a tree). */
  landed(shot, x, z, floor, by) { if (floor && shot.el !== 'base' && inWater(x, z)) this.water(shot.el, x, z, shot.dmg, null, by); }
  /** What an elemental impact with radius r does to the things around it. */
  splash(el, x, z, r, by) {
    for (const o of this.pods) if (o.grow > 0.5 && !(o.fuse > 0) && Math.hypot(o.x - x, o.z - z) < Math.min(2.4, r * 0.7) + 0.4) Object.assign(o, { fuse: 0.06, el, by });
    if (el === 'fire') this.igniteNear(x, z, 0.3, by);
  }

  /* ---- RUNESTONES: one at a time; whoever stands in its light first gets what it gives ---- */
  stepRune(dt) {
    const { room, rune: R } = this, P = [...room.players.values()].filter(fighting);
    if (R.act < 0) {
      if ((R.wait -= dt) > 0) return;
      const all = MAP.shrines.map((_, i) => i).filter(i => i !== R.last), far = all.filter(i => P.every(p => dist(p, MAP.shrines[i].x, MAP.shrines[i].z) > RUNE.far)), L = far.length ? far : all;
      R.act = L[(room.rnd() * L.length) | 0]; R.hold.clear(); fx(room, { k: 'rune', i: R.act, up: 1 }); return;
    }
    const q = MAP.shrines[R.act];
    for (const p of P) {
      if (feet(p) >= q.y + RUNE.high || dist(p, q.x, q.z) >= RUNE.r + 0.2) { R.hold.delete(p.id); continue; }
      const t = (R.hold.get(p.id) || 0) + dt; R.hold.set(p.id, t); if (t <= RUNE.hold) continue;
      if (q.k === 'n') p.stormT = Math.max(p.stormT, RUNE.storm); else if (q.k === 'e') heal(p, RUNE.heal); else if (q.k === 's') p.frenzyT = FRENZY.t; else gain(p, RUNE.ult);
      room.score += RUNE.score; fx(room, { k: 'rune', i: R.act, p: p.id });
      R.last = R.act; R.act = -1; R.wait = RUNE.wait[0] + room.rnd() * (RUNE.wait[1] - RUNE.wait[0]); return;
    }
  }

  /** What the ground does to the trolls standing on it. */
  terrain() {
    for (const m of this.room.monsters) {
      m.terrMul = 1; if (m.type === 'wisp') continue;               // it floats
      const { x, z } = m.pos; if (inWater(x, z)) { m.wet = Math.max(m.wet, WATER.wet); m.terrMul = WATER.slow; }
      for (const o of this.tars) if (o.st !== 'dry' && this.inTar(o, x, z)) m.terrMul = TAR.slow;
    }
  }
  step(dt) {
    this.stepPods(dt); this.stepLogs(dt); this.stepTars(dt); this.stepRune(dt);
    if (this.kills.n && (this.kills.t -= dt) <= 0) {
      if (this.kills.n > 1) { const n = this.kills.n, pts = n * TRAPS.bonus; this.room.score += pts; fx(this.room, { k: 'trapn', n, p: pts }); }
      this.kills.n = 0;
    }
  }

  /** For the brain: dangerous places, and what burns, smokes or freezes. */
  dangers() { for (const h of this.seen) h.live = h.k === 'pod' ? h.o.grow >= 1 : h.k === 'log' ? h.o.st === 'armed' || h.o.st === 'swing' : h.o.st !== 'dry'; return this.seen; }
  zones() { const L = this.room.zones.filter(c => c.kind === 'fire' || c.kind === 'gas' || c.kind === 'frost').map(c => ({ k: c.kind, x: c.x, z: c.z, r: c.r })); for (const o of this.tars) if (o.st === 'burn') L.push({ k: 'fire', x: o.x, z: o.z, r: o.r }); return L; }

  /** The whole state in short, for somebody who joins: see the header of server.js. */
  snapshot() {
    return { pods: this.pods.map(o => [cm(o.grow), cm(Math.max(0, o.wait))]), logs: this.logs.map(o => [LOG_ST.indexOf(o.st), cm(o.th), cm(o.om), cm(o.t)]), tars: this.tars.map(o => [TAR_ST.indexOf(o.st), cm(o.t)]), rune: this.rune.act };
  }
}
