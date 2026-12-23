// How the trolls think: who goes for whom, when it is somebody's turn to strike, who hides, dodges, circles round or runs away.
// The browser game (src/game/26-troll-wits.js) and the co-op server (mp-server/) use the same brain, so a troll fights the
// same way in both. No imports, no DOM, no 3D: the caller copies the positions in and carries out what the brain decided.
//
// The caller keeps one *mind* per troll (`add`) and writes into it before every step:
//   x, z       position                        hp      health, 0..1
//   on         can it act (not frozen, stunned, thrown through the air)
//   striking   in the middle of a strike       ready   seconds until its next shot (casters)
//   burning    somebody else's fire is on it   wet     wet or standing in water
// and reads out:
//   go, gx, gz walk to this point; go = false: walk up to the target (or keep the usual distance) as always
//   pace       times its own speed             v       or this fast in m/s, if not 0
//   turn       may it strike now               mode    what it is doing (see MODES)
//   foe        whom it is after                sees    is there a clear line to that one
//   zig        zigzag: turn the way by this angle      guard   0..1, arms raised in front of the head
//   shell      ice shield { hp, max } or null  rage    below half health and on fire with anger
// Events for effects and sound collect in `events`; the caller empties the list.
//
// The world W given to `step`:
//   foes: [{ id, x, z, fx, fz (where it looks, unit), aim: null or { k (0..1 how far the bow is drawn), x, y, z, dx, dy, dz }, easy, pet, pull }]
//         easy: its owner aims by touch; pet: a companion (pet.js); pull: metres by which it looks closer than it is
//   left: trolls that have not come out yet    covers: [[x, z, r, top], ...] tall things to hide behind
//   traps: [{ k: 'pod'|'log'|'tar', x, z, r, live }]    zones: [{ k: 'fire'|'gas'|'frost', x, z, r }]
//   sees(m, foe), free(x, z, r) (is there room for a body), water(x, z, R) (nearest water: { x, z } or null)

export const MODES = ['idle', 'lane', 'rush', 'ring', 'strike', 'sneak', 'back', 'dodge', 'blink', 'cover', 'peek', 'range', 'escort', 'panic', 'heal', 'roar'];

// What the element of a troll makes of its character
export const TEMPER = {
  none:      { pace: 1.00, waits: true,  dodge: 1.0, nerve: 0.55, ring: 4.3 },   // the pack: surrounds you, takes turns, ducks
  fire:      { pace: 1.10, waits: false, dodge: 0.0, nerve: 0.00, ring: 0.0 },   // the berserker: straight at you, afraid of nothing; below half health it rages
  ice:       { pace: 0.92, waits: true,  dodge: 0.0, nerve: 0.00, ring: 5.2 },   // the shield bearer: in front of the others behind a wall of ice
  poison:    { pace: 1.00, waits: true,  dodge: 0.7, nerve: 0.40, ring: 6.6 },   // the sneak: round to your back, one stab, and off again in a cloud
  lightning: { pace: 1.05, waits: true,  dodge: 1.6, nerve: 0.30, ring: 4.8 },   // the restless one: zigzags, and is gone when you aim at it
};
export const temper = el => TEMPER[el] || TEMPER.none;

const ROLE = { grunt: 'line', scout: 'quick', shard: 'quick', brute: 'heavy', shaman: 'caster', spitter: 'caster', wisp: 'caster' };
const BAND = { shaman: [6, 17], spitter: [7, 16], wisp: [6, 16] };   // metres from the target in which a caster plays hide and seek
const NEAR = 13;             // closer than this they stop following the path and spread out
const PACK = 9;              // allies within this distance belong together
const SHELL = 0.45;          // ice shield: share of the troll's health
const PET_FOES = 3;          // no more than this many go for the same pet
const FEW = 3;               // the last ones of a wave do not hide or wait any more

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const far2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Brain {
  constructor(rnd = Math.random) { this.rnd = rnd; this.events = []; this.reset(); }

  reset() {
    this.t = 0; this.n = 1; this.events.length = 0;
    this.known = { pod: false, log: false, tar: false };
    this.deaths = []; this.roarAt = 6; this.dodgeAt = 0;
  }
  /** A new wave: what the last one had learnt about the traps died with it. */
  wave(n) { this.n = n; this.known.pod = this.known.log = this.known.tar = false; this.roarAt = this.t + 5; }

  /** Share of the trolls that use their head. The rest runs straight at you, as trolls do. */
  get iq() { return clamp(0.14 + 0.07 * this.n, 0, 0.78); }
  /** So many may strike at one target at the same time (berserkers, runts and leaders do not ask). */
  get turns() { return clamp(2 + Math.floor(this.n / 3), 3, 7); }

  add(o) {
    const r = this.rnd, el = o.el || null, role = ROLE[o.type] || 'line', small = !!o.runt || role === 'quick' || (role === 'line' && (o.scale || 1) < 0.8);
    const m = { id: o.id, type: o.type, el, role, small, runt: !!o.runt, boss: !!o.boss, elite: !!o.elite, scale: o.scale || 1, r: o.r || 0.6 * (o.scale || 1), reach: o.reach || 2.2, speed: o.speed || 2,
      x: o.x || 0, z: o.z || 0, hp: 1, on: true, striking: false, ready: 0, burning: false, wet: false,
      go: false, gx: 0, gz: 0, pace: 1, v: 0, turn: true, mode: 'idle', foe: null, sees: true, zig: 0, guard: 0, shell: null, rage: false,
      wit: r(), nerve: r(), side: r() < 0.5 ? -1 : 1, ring: r() * 0.9, born: this.t, next: this.t + r() * 0.2, d: 99, face: 1,
      act: '', actT: 0, aimT: 0, react: 0.3 + r() * 0.25, dodgeCd: 1 + r() * 2, turnT: 0, restT: 0, waitT: 0, closeT: 0, boldT: 0, panicT: 0, sneakT: 0, backT: 0, puffT: 0, hideT: 0, zigT: 0, guardCd: 2, escT: 0, foeT: 0,
      fled: false, burnt: false, cover: null, coverT: 0, slot: null };
    m.smart = m.boss || m.elite || (!m.runt && m.wit < this.iq);
    m.turn = !this.waits(m);
    if (el === 'ice' && role !== 'caster' && !m.boss && !m.runt && this.n >= 2 && (m.elite || this.n >= 6 || r() < 0.65)) m.shell = { hp: SHELL, max: SHELL };
    return m;
  }
  waits(m) { return m.smart && !m.boss && !m.elite && !m.runt && m.role !== 'caster' && temper(m.el).waits; }
  emit(k, m, o) { if (this.events.length < 200) this.events.push({ k, id: m ? m.id : null, m, x: m ? m.x : 0, z: m ? m.z : 0, ...o }); }

  step(dt, W, minds) {
    this.t += dt;
    const all = minds.length + (W.left || 0);
    this.few = all <= FEW; this.minds = minds; this.W = W;
    while (this.deaths.length && this.t - this.deaths[0].t > 1.3) this.deaths.shift();
    for (const m of minds) {
      this.tick(m, dt);
      if (!m.on) { if (m.act) this.endAct(m); m.aimT = 0; m.guard = 0; m.zig = 0; continue; }
      if (m.foe) this.aimed(m, dt);
      if (m.act) this.runAct(m, dt);
      else if (this.t >= m.next) { m.next = this.t + 0.17 + this.rnd() * 0.07; this.think(m); }
    }
    this.slots(dt); this.deal(dt); this.lead();
  }

  tick(m, dt) {
    m.dodgeCd -= dt; m.guardCd -= dt; m.zigT -= dt; m.foeT -= dt; m.coverT -= dt;
    if (m.boldT > 0) m.boldT -= dt;
    if (m.panicT > 0) m.panicT -= dt;
    if (m.restT > 0) m.restT -= dt;
    if (m.backT > 0) m.backT -= dt;
    if (m.mode === 'ring' && m.on) m.waitT += dt;
    if (m.turn && m.turnT > 0 && !m.striking) { m.turnT -= dt; if (m.turnT <= 0) this.rest(m, 0.4); }
    if (m.guard > 0 && m.guardT > 0) { m.guardT -= dt; if (m.guardT <= 0) m.guard = 0; }
    // anger: the fire of a berserker breaks out below half health; ice and water put it out
    if (m.el === 'fire' && !m.boss && !m.rage && m.hp < 0.5 && m.hp > 0 && !m.wet && m.on) { m.rage = true; this.emit('rage', m); }
    else if (m.rage && m.wet) { m.rage = false; this.emit('douse', m); }
    if (m.burning && !m.burnt && m.on && m.el !== 'fire' && !m.boss && !m.elite && m.role !== 'heavy' && m.role !== 'caster') { m.burnt = true; if (m.small || m.nerve < 0.5) this.scare(m, 1.5 + this.rnd() * 0.6, 'burn'); }
  }

  set(m, mode, o) {
    m.mode = mode; m.go = !!(o && o.go); m.v = (o && o.v) || 0;
    if (m.go) { m.gx = o.x; m.gz = o.z; m.zig = 0; }
    m.pace = (o && o.pace != null ? o.pace : 1) * temper(m.el).pace * (m.rage ? 1.32 : 1) * (m.boldT > 0 ? 1.2 : 1);
  }

  /* ---- whom to go for: the nearest one, but not all for the same; nobody changes its mind every second ---- */
  pick(m) {
    const F = this.W.foes; let best = null, bc = Infinity;
    if (F.length <= 1 && !(F[0] && F[0].pet)) return F[0] || null;
    if (m.foe && m.foeT > 0) { const keep = F.find(f => f.id === m.foe.id); if (keep) return keep; }
    for (const f of F) {
      if (f.pet && (m.boss || m.role === 'caster')) continue;                       // leaders and casters do not bother with a pet
      let n = 0; if (m.smart || f.pet) for (const o of this.minds) if (o !== m && o.foe && o.foe.id === f.id) n++;
      if (f.pet && n >= PET_FOES) continue;
      let c = far2(m, f) + n * 0.9 + (f.pull ? -f.pull : 0);
      if (m.el === 'poison') { const d = far2(m, f) || 1, q = (f.fx * (m.x - f.x) + f.fz * (m.z - f.z)) / d; c += q * 3; }   // the sneak likes those who look the other way
      if (c < bc) { bc = c; best = f; }
    }
    m.foeT = 2.5 + this.rnd() * 1.5;
    return best;
  }

  /** A pet (f: its entry in the world's `foes`) has bitten this troll: it turns on the pet, unless enough of them do already. */
  bitten(m, f) {
    if (m.boss || m.role === 'caster' || m.striking || m.panicT > 0 || m.act) return;
    let n = 0; for (const o of this.minds || []) if (o !== m && o.foe && o.foe.id === f.id) n++;
    if (n < PET_FOES && this.rnd() < (m.elite ? 0.35 : 0.7)) { m.foe = f; m.foeT = 2.4 + this.rnd() * 1.4; m.next = 0; m.slot = null; }
  }

  think(m) {
    const f = m.foe = this.pick(m), W = this.W;
    if (!f) { m.turn = false; this.set(m, 'idle'); return; }
    const d = m.d = far2(m, f), T = temper(m.el);
    m.sees = W.sees ? !!W.sees(m, f) : true;
    m.face = d > 1e-3 ? (f.fx * (m.x - f.x) + f.fz * (m.z - f.z)) / d : 1;   // 1: right in front of the target's eyes, -1: behind its back
    // zigzag: every half second to the other side
    if (m.el === 'lightning' && m.role !== 'caster' && !m.wet && d > 3.6 && d < 30) { if (m.zigT <= 0) { m.zigT = 0.42 + this.rnd() * 0.34; m.side = -m.side; } m.zig = m.side * (d > 7 ? 0.62 : 0.42); } else m.zig = 0;

    if (m.panicT > 0) return this.flee(m, f);
    if (m.boss) { m.turn = true; return this.set(m, d > NEAR ? 'lane' : 'rush'); }
    if (m.role === 'caster') return this.caster(m, f, d);
    if (this.wounded(m, f)) return;
    if (d > NEAR && !(m.role === 'quick' && m.el === 'poison' && d < NEAR + 4)) {
      if (m.striking) return;
      m.turn = !this.waits(m); m.sneakT = 0;
      return this.escort(m, f, d) || this.set(m, 'lane');
    }
    // nobody lets itself be hit without hitting back: whoever has the target within reach may strike
    m.closeT = d < m.reach + 0.45 ? m.closeT + 0.2 : 0;
    if (!this.waits(m) || this.few || m.boldT > 0) { m.turn = true; m.slot = null; return this.set(m, 'rush', { pace: this.few ? 1.12 : 1 }); }
    if (m.backT > 0) return this.back(m, f, d);
    if (m.el === 'poison') return this.sneak(m, f, d);
    if (m.closeT > 0.3 && !m.turn) { m.turn = true; m.turnT = 2.2; }
    if (m.turn) return this.set(m, 'strike', { pace: 1.08 });
    this.ringWalk(m, f, d);
  }

  /* ---- surrounding: everybody gets a place on a circle around the target; the order in which they arrive is kept, so nobody crosses over ---- */
  slots(dt) {
    this.slotT = (this.slotT || 0) - dt; if (this.slotT > 0) return; this.slotT = 0.45;
    for (const f of this.W.foes) {
      const R = [], I = [];
      for (const m of this.minds) {
        if (!m.foe || m.foe.id !== f.id || !this.waits(m) || m.el === 'poison' || m.d > NEAR || m.panicT > 0) continue;
        m.ang = Math.atan2(m.z - f.z, m.x - f.x); (m.el === 'ice' ? I : R).push(m);
      }
      this.fan(R, clamp(6.283 / (R.length || 1), 0.55, 1.9), null);
      this.fan(I, 0.52, Math.atan2(f.fz, f.fx));   // the shields stand side by side in front of the target
    }
  }
  fan(L, gap, mid) {
    const n = L.length; if (!n) return;
    let sx = 0, sz = 0; for (const m of L) { sx += Math.cos(m.ang); sz += Math.sin(m.ang); }
    const c = mid == null ? (Math.hypot(sx, sz) > 0.05 ? Math.atan2(sz, sx) : L[0].ang) : mid;
    L.sort((a, b) => wrap(a.ang - c) - wrap(b.ang - c));
    for (let i = 0; i < n; i++) L[i].slot = c + (i - (n - 1) / 2) * gap;
  }
  ringWalk(m, f, d) {
    const W = this.W, R = temper(m.el).ring + m.r * 0.9 + m.ring + (m.role === 'heavy' ? 0.5 : 0), now = Math.atan2(m.z - f.z, m.x - f.x);
    let a = m.slot == null ? now : m.slot; a += 0.22 * Math.sin(this.t * 0.8 + m.wit * 9);   // they never stand quite still
    // a feint now and then: a quick step forward, then back into the circle
    if (m.feint > 0) m.feint -= 0.2; else if (this.rnd() < 0.045 && d < R + 1.2) { m.feint = 0.45; if (this.rnd() < 0.6) this.emit('taunt', m); }
    const rr = m.feint > 0 ? Math.max(m.reach + 0.5, R - 1.5) : R, da = wrap(a - now);
    let q = Math.abs(da) > 0.85 && d < R + 3 ? now + Math.sign(da) * 0.85 : a;                 // round the target, not through it
    let x = f.x + Math.cos(q) * rr, z = f.z + Math.sin(q) * rr;
    for (let k = 1; k < 5 && W.free && !W.free(x, z, m.r); k++) { q += (k % 2 ? 1 : -1) * k * 0.35; x = f.x + Math.cos(q) * rr; z = f.z + Math.sin(q) * rr; }
    const off = Math.hypot(x - m.x, z - m.z);
    if (off < 0.55 && !(m.feint > 0)) return this.set(m, 'ring', { go: true, x: m.x, z: m.z, pace: 0 });
    this.set(m, 'ring', { go: true, x, z, pace: m.feint > 0 ? 1.5 : off > 2.2 ? 1.05 : 0.7 });
  }

  /* ---- turns: a few strike, the others wait for theirs; whoever stands behind the target's back goes first ---- */
  deal(dt) {
    for (const f of this.W.foes) {
      f.dealT = (f.dealT || 0) - dt; if (f.dealT > 0) continue;
      let busy = 0, best = null, bs = -Infinity;
      for (const m of this.minds) {
        if (!m.foe || m.foe.id !== f.id || !this.waits(m)) continue;
        if (m.turn) { busy++; continue; }
        if (m.mode !== 'ring' || !m.on || m.restT > 0 || m.d > NEAR) continue;
        const s = m.waitT + (m.face < -0.15 ? 1.1 : 0) - Math.max(0, m.d - 5) * 0.35 + (m.role === 'heavy' ? 0.4 : 0);
        if (s > bs) { bs = s; best = m; }
      }
      if (!best || busy >= this.turns + (best.face < -0.4 ? 1 : 0)) { f.dealT = 0.1; continue; }
      best.turn = true; best.turnT = 3.4 + (best.role === 'heavy' ? 1.4 : 0); best.waitT = 0; best.slot = null; best.next = 0;
      f.dealT = 0.16 + this.rnd() * 0.3;
    }
  }
  rest(m, s) { if (!this.waits(m)) return; m.turn = false; m.turnT = 0; m.restT = s; m.waitT = 0; m.closeT = 0; m.next = 0; }

  /** The caller says: its strike is over (hit or miss). */
  struck(m, hit) {
    if (!this.waits(m)) return;
    if (m.el === 'poison') { m.turn = false; m.backT = 1.7 + this.rnd() * 0.8; m.puffT = 0; m.sneakT = 0; m.next = 0; if (hit) this.emit('taunt', m); return; }
    if (m.role === 'quick') { m.turn = false; m.backT = 0.7 + this.rnd() * 0.5; m.next = 0; return; }   // in, a slash, and out again
    this.rest(m, 0.5 + this.rnd() * 0.9);
  }
  back(m, f, d) {
    const R = m.el === 'poison' ? 6.4 : 4.8, a = Math.atan2(m.z - f.z, m.x - f.x) + m.side * 0.5;
    if (d > R - 0.3) { m.backT = 0; return this.set(m, 'back', { go: true, x: m.x, z: m.z, pace: 0 }); }
    this.set(m, 'back', { go: true, x: f.x + Math.cos(a) * R, z: f.z + Math.sin(a) * R, pace: 1.25 });
    if (m.el === 'poison' && this.t > m.puffT) { m.puffT = this.t + 0.42; this.emit('gas', m); }
  }

  /* ---- poison: round to the target's back at a safe distance, then in ---- */
  sneak(m, f, d) {
    m.sneakT += 0.2;
    if (m.turn || m.face < -0.45 || m.sneakT > 6.5 || m.closeT > 0.3) {
      if (!m.turn && m.restT > 0) return this.set(m, 'ring', { go: true, x: m.x, z: m.z, pace: 0 });
      if (!m.turn) { m.turn = true; m.turnT = 3; if (m.face < -0.2) this.emit('stab', m); }
      return this.set(m, 'strike', { pace: 1.3 });
    }
    const a = Math.atan2(m.z - f.z, m.x - f.x), back = Math.atan2(-f.fz, -f.fx), da = wrap(back - a), R = clamp(d, 6.2, 8.2);
    if (Math.abs(da) > 0.4) m.side = Math.sign(da);
    const q = a + clamp(da, -0.8, 0.8);
    this.set(m, 'sneak', { go: true, x: f.x + Math.cos(q) * R, z: f.z + Math.sin(q) * R, pace: 1.18 });
  }

  /* ---- behind the big one: small trolls use a brute as a moving wall and jump out when it is close ---- */
  escort(m, f, d) {
    if (this.n < 3 || !m.smart || m.role === 'heavy' || m.el === 'fire' || m.el === 'lightning' || this.few || m.boldT > 0) return false;
    let big = null, bd = PACK;
    for (const o of this.minds) if (o.role === 'heavy' && o !== m && o.foe && o.foe.id === f.id && o.on && o.d > 8 && o.d < d + 4) { const q = far2(o, m); if (q < bd) { bd = q; big = o; } }
    if (!big) { if (m.mode === 'escort') m.boldT = 1.6; return false; }
    let n = 0; for (const o of this.minds) if (o !== m && o.mode === 'escort' && o.big === big) n++;
    if ((m.big !== big && n >= 3) || (m.escT += 0.2) > 11) return false;
    m.big = big; m.zig = 0;
    const ux = (big.x - f.x) / big.d, uz = (big.z - f.z) / big.d, L = big.r + m.r + 0.55, s = ((m.wit * 997) | 0) % 3 - 1, lat = s * (m.r * 1.7);
    const x = big.x + ux * L - uz * lat, z = big.z + uz * L + ux * lat, off = Math.hypot(x - m.x, z - m.z);
    this.set(m, 'escort', { go: true, x, z, pace: off > 1.5 ? 1 : clamp(off * 0.6, 0, 1) });
    return true;
  }

  /* ---- casters: hide behind something while they get ready, step out to shoot ---- */
  caster(m, f, d) {
    const W = this.W, B = BAND[m.type] || BAND.spitter;
    m.turn = true;
    if (!m.smart || this.few || m.boldT > 0 || d < B[0] || d > B[1] || !W.covers || this.n < 2) { m.cover = null; return this.set(m, d > NEAR + 5 ? 'lane' : 'range'); }
    if (!m.cover || m.coverT <= 0) { m.cover = this.findCover(m, f); m.coverT = 3.5 + this.rnd(); m.hideT = 0; }
    const c = m.cover; if (!c) return this.set(m, 'range');
    const ux = (c[0] - f.x), uz = (c[1] - f.z), l = Math.hypot(ux, uz) || 1, X = ux / l, Z = uz / l, L = c[2] + m.r + 0.3;
    if (m.ready > 0.75 && m.hideT < 2.6 && !m.busy) {
      m.hideT += 0.2;
      const x = c[0] + X * L, z = c[1] + Z * L, off = Math.hypot(x - m.x, z - m.z);
      return this.set(m, 'cover', { go: true, x, z, pace: off < 0.35 ? 0 : 1.25 });
    }
    if (m.sees) { m.hideT = 0; return this.set(m, 'peek', { go: true, x: m.x, z: m.z, pace: 0 }); }
    const s = m.side * (L + 0.25);   // out to the side until it sees the target
    let x = c[0] + X * L * 0.5 - Z * s, z = c[1] + Z * L * 0.5 + X * s;
    if (W.free && !W.free(x, z, m.r)) { m.side = -m.side; x = c[0] + X * L * 0.5 + Z * s; z = c[1] + Z * L * 0.5 - X * s; }
    if ((m.hideT += 0.2) > 6) { m.cover = null; m.coverT = 4; return this.set(m, 'range'); }
    this.set(m, 'peek', { go: true, x, z, pace: 1.2 });
  }
  findCover(m, f) {
    const B = BAND[m.type] || BAND.spitter, W = this.W; let best = null, bs = 9;
    for (const c of W.covers) {
      const dx = c[0] - f.x, dz = c[1] - f.z, l = Math.hypot(dx, dz); if (l < B[0] - 1 || l > B[1] || c[3] < 1.9 * m.scale || c[2] > 3) continue;
      const L = c[2] + m.r + 0.3, x = c[0] + dx / l * L, z = c[1] + dz / l * L, q = Math.hypot(x - m.x, z - m.z);
      if (q + Math.abs(l - 11) * 0.25 >= bs || (W.free && !W.free(x, z, m.r * 0.9))) continue;
      if (this.minds.some(o => o !== m && o.cover === c)) continue;
      bs = q + Math.abs(l - 11) * 0.25; best = c;
    }
    return best;
  }

  /* ---- hurt: once in its life it runs to a shaman to be patched up ---- */
  wounded(m, f) {
    if (m.mode === 'heal') { if (m.hp > 0.6 || (m.healT -= 0.2) <= 0 || !m.doc || m.doc.hp <= 0 || m.doc.dead) { m.doc = null; m.mode = 'rush'; return false; } }
    else {
      if (m.fled || !m.smart || this.n < 4 || m.hp > 0.32 || m.hp <= 0 || temper(m.el).nerve === 0 || m.striking || m.runt || this.few) return false;
      let doc = null, bd = 17; for (const o of this.minds) if (o.type === 'shaman' && o.on) { const q = far2(o, m); if (q < bd) { bd = q; doc = o; } }
      if (!doc) return false;
      m.fled = true; m.doc = doc; m.healT = 5; m.turn = false; this.emit('limp', m);
    }
    const o = m.doc, ux = (o.x - f.x), uz = (o.z - f.z), l = Math.hypot(ux, uz) || 1, x = o.x + ux / l * 1.6 + m.side * uz / l, z = o.z + uz / l * 1.6 - m.side * ux / l, off = Math.hypot(x - m.x, z - m.z);
    this.set(m, 'heal', { go: true, x, z, pace: off < 0.5 ? 0 : 1.15 });
    return true;
  }

  /* ---- fear ---- */
  scare(m, s, why) {
    if (m.boss || m.elite || !m.on || m.panicT > 0 || m.striking) return;
    m.panicT = s; m.turn = false; m.why = why; m.next = 0; if (m.act) this.endAct(m); this.emit('panic', m, { why, dur: s });
  }
  flee(m, f) {
    const w = m.why === 'burn' && this.W.water ? this.W.water(m.x, m.z, 14) : null, v = Math.max(3.4, m.speed * 1.25);
    m.turn = false; m.zig = 0;
    if (w) return this.set(m, 'panic', { go: true, x: w.x, z: w.z, v: v + 0.6 });
    const a = Math.atan2(m.z - f.z, m.x - f.x) + (this.rnd() - 0.5) * 2.2, R = Math.hypot(m.x, m.z);
    let x = m.x + Math.cos(a) * 4, z = m.z + Math.sin(a) * 4;
    if (R > 40) { x = m.x - m.x / R * 3 - m.z / R * m.side * 3; z = m.z - m.z / R * 3 + m.x / R * m.side * 3; }
    this.set(m, 'panic', { go: true, x, z, v });
  }

  /** The caller says: this troll has died. trap: which trap did it ('pod' | 'log' | 'tar'), if any. */
  died(m, trap) {
    if (m.dead) return; m.dead = true;
    this.deaths.push({ t: this.t, x: m.x, z: m.z });
    const lead = (m.boss || m.elite || m.role === 'heavy' || m.type === 'shaman') && this.t - m.born > 4;
    let k = 0; for (const q of this.deaths) if (Math.hypot(q.x - m.x, q.z - m.z) < 7) k++;
    if (trap && !this.known[trap] && this.n >= 2) { this.known[trap] = true; this.emit('learn', m, { trap }); }
    if (!lead && k < 3) return;
    let n = 0;
    for (const o of this.minds || []) {
      if (o === m || o.dead || !o.on || o.boss || o.elite || o.role === 'caster' || far2(o, m) > (lead ? PACK : 7.5)) continue;
      const T = temper(o.el); if (o.nerve >= T.nerve * (o.small ? 1.35 : 0.8)) continue;
      if (n++ < 6) this.scare(o, 1.3 + this.rnd() * 0.8, lead ? 'leader' : 'slaughter');
    }
  }

  /* ---- leaders: a roar, and everybody around charges at once. Whoever kills or stuns the leader while it roars stops that. ---- */
  lead() {
    if (this.n < 3 || this.t < this.roarAt) return;
    this.roarAt = this.t + 1.2;
    for (const m of this.minds) {
      if (!(m.elite || m.role === 'heavy') || m.boss || !m.on || m.act || m.striking || !m.foe || m.d > 17 || m.d < 4.5 || !m.sees) continue;
      let k = 0; for (const o of this.minds) if (o !== m && o.on && o.role !== 'caster' && far2(o, m) < PACK) k++;
      if (k < 3 || this.rnd() > 0.55) continue;
      m.act = 'roar'; m.actT = 0.95; this.set(m, 'roar', { go: true, x: m.x, z: m.z, pace: 0 }); this.emit('roar', m, { dur: 0.95 });
      this.roarAt = this.t + 11 + this.rnd() * 6; return;
    }
  }

  /* ---- being aimed at ---- */
  aimed(m, dt) {
    const f = m.foe, a = f.aim; let on = false;
    if (a && a.k > 0.3) {
      const x = m.x - a.x, z = m.z - a.z, l = Math.hypot(a.dx, a.dz) || 1, ux = a.dx / l, uz = a.dz / l, along = x * ux + z * uz;
      if (along > 5.5 && along < 42) { const lat = x * uz - z * ux; on = Math.abs(lat) < m.r + 0.35 + along * 0.012; if (on) m.lat = lat; }
    }
    m.aimT = on ? m.aimT + dt : Math.max(0, m.aimT - dt * 2);
    if (!on || m.act || m.striking || m.panicT > 0 || m.aimT < m.react) return;
    const T = temper(m.el);
    if (m.role === 'heavy' && !m.boss && m.smart && m.guardCd <= 0 && this.n >= 2) {   // the big one cannot jump aside: it covers its face
      m.guard = 1; m.guardT = 1.3 + this.rnd() * 0.5; m.guardCd = 5 + this.rnd() * 3; this.emit('guard', m); return;
    }
    if (m.dodgeCd > 0 || this.t < this.dodgeAt || !T.dodge || !m.smart || m.role === 'heavy' || m.boss || this.n < 2 || this.few) return;
    m.dodgeCd = (3.6 + this.rnd() * 2.2) / T.dodge;
    if (this.rnd() > (f.easy ? 0.35 : 0.72)) return;                             // it does not notice every time
    this.dodgeAt = this.t + clamp(1.5 - this.n * 0.05, 0.6, 1.5) * (f.easy ? 1.8 : 1);
    const l = Math.hypot(a.dx, a.dz) || 1, px = a.dz / l, pz = -a.dx / l;        // to the side on which it stands anyway
    let s = m.lat >= 0 ? 1 : -1; const bolt = m.el === 'lightning' && !m.wet, L = bolt ? 2.6 : 1.55, W = this.W;
    if (W.free && !W.free(m.x + px * s * L, m.z + pz * s * L, m.r)) { s = -s; if (!W.free(m.x + px * s * L, m.z + pz * s * L, m.r)) return; }
    const x = m.x + px * s * L, z = m.z + pz * s * L;
    if (bolt) { m.act = 'blink'; m.actT = 0.2; m.bx = x; m.bz = z; this.set(m, 'blink', { go: true, x: m.x, z: m.z, pace: 0 }); this.emit('crackle', m, { dur: 0.2 }); }
    else { m.act = 'dodge'; m.actT = 0.34; this.set(m, 'dodge', { go: true, x, z, v: 4.6 }); this.emit('dodge', m, { s, dur: 0.34 }); }
    m.aimT = 0;
  }
  runAct(m, dt) {
    m.actT -= dt; if (m.actT > 0) return;
    const a = m.act; this.endAct(m);
    if (a === 'blink') this.emit('blink', m, { tx: m.bx, tz: m.bz });            // the caller moves it there
    else if (a === 'roar') for (const o of this.minds) if (o !== m && o.on && !o.boss && o.role !== 'caster' && far2(o, m) < PACK) { o.boldT = 3 + this.rnd() * 0.8; o.next = 0; }
  }
  endAct(m) { if (m.act === 'roar' && !m.on) this.roarAt = this.t + 6; m.act = ''; m.actT = 0; m.v = 0; m.next = 0; m.go = false; }

  /**
   * An arrow or a blow is about to land: how much of the damage gets through (0..1).
   * hit: { head, el, melee, dmg (share of the troll's full health), x, z (where it comes from) }
   */
  block(m, hit) {
    const f = m.foe, ax = (f ? f.x : 0) - m.x, az = (f ? f.z : 0) - m.z, bx = hit.x - m.x, bz = hit.z - m.z;
    if ((ax * bx + az * bz) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1) < 0.3) return 1;   // from behind there is no shield
    if (m.shell && !hit.head) {
      m.shell.hp -= hit.dmg * (hit.melee ? 2 : hit.el === 'fire' ? 2.6 : hit.el === 'ice' ? 0.25 : 1);
      if (m.shell.hp > 0) { this.emit('clang', m, { shell: true }); return 0.3; }
      m.shell = null; this.emit('shatter', m); this.rest(m, 0.8); return 0.65;
    }
    if (m.guard > 0.5 && hit.head) { this.emit('clang', m); return 0.5; }
    return 1;
  }

  /** On the way to (tx,tz): does a trap it knows or a burning patch lie in between? Then the point beside it. The result is reused. */
  around(m, tx, tz) {
    const out = this.out || (this.out = { x: 0, z: 0, hit: false }), W = this.W;
    out.x = tx; out.z = tz; out.hit = false;
    if (!W || !m.smart || m.boss || m.el === 'fire' || m.boldT > 0 || m.panicT > 0 || m.v) return out;
    const dx = tx - m.x, dz = tz - m.z, L = Math.hypot(dx, dz); if (L < 0.5) return out;
    const ux = dx / L, uz = dz / L, look = Math.min(L, 6.5); let near = look;
    const test = h => {
      const ox = h.x - m.x, oz = h.z - m.z, R = h.r + m.r * 0.5 + 0.25, along = ox * ux + oz * uz, lat = ox * uz - oz * ux, q = Math.hypot(ox, oz);
      if (q < R * 0.9) { if (q > 0.3 && near > 0) { near = 0; out.x = m.x - ox / q * 3; out.z = m.z - oz / q * 3; out.hit = true; } return; }   // already in it: out the shortest way
      if (along <= 0 || Math.abs(lat) >= R || Math.max(0, along - R) >= near) return;
      near = Math.max(0, along - R);
      const s = lat > 0 ? -1 : 1; out.x = h.x + uz * s * (R + 0.35); out.z = h.z - ux * s * (R + 0.35); out.hit = true;
    };
    for (const h of W.traps || []) if (h.live && this.known[h.k]) test(h);
    if (this.n >= 3) for (const h of W.zones || []) if (!(h.k === 'gas' && m.el === 'poison') && !(h.k === 'frost' && m.el === 'ice') && m.wit < this.iq * 0.75) test(h);
    return out;
  }
}
