// The pet: a wolf that keeps beside its owner, fights with them, goes for the troll it is sent at and likes to be stroked.
// The browser game (src/game/26-wolf.js) and the co-op server (mp-server/) run the same code. No imports, no DOM, no 3D:
// the caller copies the world in, moves the wolf round obstacles and carries out what it does to the trolls.
//
// The world W given to `step`:
//   owner    { x, z, fx, fz (where they look, unit), feet (height above the ground), alive }
//   trolls   the minds of the brain (brain.js); used: x, z, r, hp, role, small, runt, boss, elite, on, dead, striking, foe
//   move(p, ux, uz, step, dist, dt)   moves p.x, p.z this far in this direction, round obstacles (dist: how far the goal is)
//   free(x, z, r)                     is there room for a body
// To read: x, z, y (height while it jumps), yaw (0 looks along +z), v (m/s), mode, t (seconds in this mode), foe, hp, max, lv, xp
// Events for the caller, collected in `events` (the caller empties the list):
//   bark {m} · leap {m} · bite {m, dmg, hard} · hold {m, dur} · maul {m, dmg} · howl {list} · hurt {d} · down · rise · warp {x, z}
//   love {heal, first} (it has been stroked; first: for the first time in this wave) · level {lv}

export const PET = {
  r: 0.42, hp: 130, hpUp: 15, dmg: 13, dmgUp: 1.8,        // health and bite at the first level, and what every further level adds
  xp: [0, 6, 16, 32, 55, 85, 125, 175, 235, 310],         // experience for level 1, 2, ...
  gain: { kill: 2, help: 1, wave: 2, love: 1 },
  coop: 5,                                                // in co-op every wolf fights at this level, whatever it looks like
  trot: 4.4, run: 9.8, heel: 3.4, side: 0.56,             // m/s; metres and angle from where its owner looks: in front on the left, in sight (the bow is on the right)
  see: 10.5, sent: 36, lost: 28,                          // goes for trolls this close to its owner; for the one it is sent at; comes back by magic
  leap: { min: 1.5, max: 4.7, wind: 0.17, t: 0.40, up: 0.72, cd: 2.1, mul: 1.5 },
  bite: { reach: 0.42, at: 0.12, t: 0.32 },
  hold: { lv: 2, t: 1.25, tick: 0.38, mul: 0.42 },        // drags small ones down
  howl: { lv: 3, cd: 24, r: 10, n: 3, max: 5, scare: 2.2, at: 0.42, t: 1.45 },   // small ones run
  strong: 5,                                              // from this level its bite carries the full element
  stun: 0.4,                                              // a lightning bite makes a troll falter; the full stun of an arrow with every bite would hold it for ever
  hurt: 0.55, calm: 4, heal: 6, shy: 0.25, brave: 0.55,   // share of a troll's blow it takes; seconds without a blow until it heals; per second
  down: 12, rise: 0.5, up: 0.7,                           // seconds it lies there; health it gets up with; seconds it takes to get up
  love: { r: 2.6, t: 2.5, heal: 70, owner: 10, quiet: 5.5 },
  foes: 3, pull: -3,                                      // no more than this many trolls turn on it, and it draws them less than people do
};

export const petLevel = xp => { let n = 1; while (n < PET.xp.length && xp >= PET.xp[n]) n++; return n; };

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const FIGHT = { chase: 1, leap: 1, bite: 1, hold: 1, hop: 1, circle: 1 };

export class Pet {
  /** id: how the trolls know it; o: { xp, lv (fixed level, for co-op) } */
  constructor(id, o = {}, rnd = Math.random) {
    this.id = id; this.rnd = rnd; this.events = []; this.fixed = o.lv || 0; this.xp = o.xp || 0; this.lv = this.fixed || petLevel(this.xp);
    this.place(0, 0, 0);
  }
  get max() { return PET.hp + PET.hpUp * (this.lv - 1); }
  get dmg() { return PET.dmg + PET.dmgUp * (this.lv - 1); }
  get fighting() { return !!FIGHT[this.mode]; }
  /** A target for the trolls right now? Nobody goes for it while it lies there or is being stroked. */
  get prey() { return this.mode !== 'down' && this.mode !== 'rise' && this.mode !== 'love' && this.mode !== 'come'; }

  /** A new game: beside the owner, fresh. */
  place(x, z, yaw) {
    Object.assign(this, { x, z, y: 0, yaw: yaw || 0, v: 0, vx: 0, vz: 0, mode: 'follow', t: 0, dur: 0, foe: null, order: null, orderT: 0, hp: this.max, side: 1, rest: false, restT: 0,
      hx: Math.sin(yaw || 0), hz: Math.cos(yaw || 0), ox: null, oz: null, ov: 0, thinkT: 0, leapCd: 0.6, howlCd: 6, recall: 0, safe: 9, shy: false, stuck: 0, tick: 0, hit: false, loved: false, lx: 0, lz: 0, sx: 0, sz: 0, held: null, lying: false });
    this.events.length = 0; this.bitten = new Map();
  }
  emit(k, o) { if (this.events.length < 60) this.events.push({ k, ...o }); }
  set(mode, dur = 0) { if (this.held && mode !== 'hold') { this.held.heldBy = null; this.held = null; } this.mode = mode; this.t = 0; this.dur = dur; this.hit = false; if (mode !== 'leap' && mode !== 'hop') this.y = 0; }

  earn(n) {
    this.xp += n; if (this.fixed) return;
    const lv = petLevel(this.xp); if (lv > this.lv) { const old = this.max; this.lv = lv; this.hp = Math.min(this.max, this.hp + this.max - old + 20); this.emit('level', { lv }); }
  }
  wave() { this.loved = false; }
  /** A troll has died; own: by the teeth of this wolf. */
  killed(m, own) { const b = this.bitten.get(m); this.bitten.delete(m); if (own) this.earn(PET.gain.kill); else if (b != null) this.earn(PET.gain.help); if (this.order === m) this.order = null; }

  /* ---- what its owner and the trolls do to it ---- */
  /** Sends it at a troll; without one it calls it back. */
  command(m) {
    if (this.mode === 'down' || this.mode === 'rise') return false;
    if (m) { this.order = m; this.orderT = 16; this.recall = 0; this.shy = false; if (this.mode === 'come' || this.mode === 'love' || !this.fighting) { this.foe = m; this.set('chase'); } else if (this.mode === 'chase' || this.mode === 'circle') { this.foe = m; this.set('chase'); } this.emit('bark', { m }); return true; }
    this.order = null; this.foe = null; this.recall = 3; this.rest = false; if (this.mode === 'chase' || this.mode === 'circle' || this.mode === 'hold') this.set('follow'); return true;
  }
  /** Can it be stroked now? It has to be close, and no troll near. */
  strokable(W) {
    const o = W.owner; if (!o.alive || this.mode === 'love' || this.mode === 'come' || this.mode === 'rise' || (o.feet || 0) > 1.2) return false;
    if (far(this, o) > PET.love.r + (this.mode === 'down' ? 0.4 : 2.2)) return false;
    return this.mode === 'down' || !W.trolls.some(m => !m.dead && far(m, o) < PET.love.quiet);
  }
  stroke(W) { if (!this.strokable(W)) return false; if (this.mode === 'down') { this.set('love', PET.love.t); this.lying = true; } else { this.foe = null; this.lying = false; this.set('come'); } return true; }
  hurt(d) {
    if (!this.prey) return; d *= PET.hurt; this.hp -= d; this.safe = 0; this.emit('hurt', { d });
    if (this.hp > 0) { if (this.hp < this.max * PET.shy) this.shy = true; return; }
    this.hp = 0; this.foe = this.order = null; this.shy = false; this.vx = this.vz = this.v = 0; this.set('down', PET.down); this.emit('down');
  }

  /* ---- every frame ---- */
  step(dt, W) {
    const o = W.owner; this.W = W; this.t += dt; this.safe += dt; this.leapCd -= dt; this.howlCd -= dt; this.recall -= dt; this.thinkT -= dt;
    if (this.orderT > 0 && (this.orderT -= dt) <= 0) this.order = null;
    if (this.order && (this.order.dead || this.order.hp <= 0)) this.order = null;
    for (const [m, t] of this.bitten) { if (t - dt <= 0) this.bitten.delete(m); else this.bitten.set(m, t - dt); }
    // how fast its owner walks, and where they look: smoothed, so that a turn of the head does not send it running round
    if (this.ox == null) { this.ox = o.x; this.oz = o.z; this.hx = o.fx; this.hz = o.fz; }
    this.ov += (Math.min(20, Math.hypot(o.x - this.ox, o.z - this.oz) / Math.max(dt, 1e-3)) - this.ov) * Math.min(1, dt * 6); this.ox = o.x; this.oz = o.z;
    { const k = 1 - Math.exp(-dt * 1.1); this.hx += (o.fx - this.hx) * k; this.hz += (o.fz - this.hz) * k; }

    if (this.mode === 'down') { const calm = !W.trolls.length && !(W.left > 0); if (this.t > this.dur || (calm && this.t > 2)) this.getUp(PET.rise); return; }
    if (this.mode === 'rise') { if (this.t > this.dur) this.set('follow'); return; }
    if (this.mode === 'come' || this.mode === 'love') return this.beloved(dt, W);
    if (this.safe > PET.calm && this.hp < this.max) this.hp = Math.min(this.max, this.hp + PET.heal * dt);
    if (this.shy && this.hp > this.max * PET.brave) this.shy = false;
    if (far(this, o) > (this.order ? PET.sent + 6 : PET.lost)) return this.warp(W);
    if (this.mode === 'howl') return this.howl(dt, W);

    if (this.thinkT <= 0 && this.mode !== 'leap' && this.mode !== 'bite' && this.mode !== 'hold' && this.mode !== 'hop') { this.thinkT = 0.22; this.think(W); if (this.mode === 'howl') return; }
    if (this.foe && (this.foe.dead || this.foe.hp <= 0) && this.mode !== 'leap') { this.foe = null; this.thinkT = 0; if (this.fighting && this.mode !== 'hop') this.set('follow'); }
    if (this.mode === 'follow') this.follow(dt, W); else this.fight(dt, W);
    if (this.mode !== 'leap' && this.mode !== 'hold') this.bump(W);
  }
  getUp(share) { this.hp = Math.max(this.hp, this.max * share); this.set('rise', PET.up); this.safe = 9; this.emit('rise'); }

  think(W) {
    if (this.recall > 0 || (this.shy && !this.order)) { this.foe = null; if (this.fighting) this.set('follow'); return; }
    if (this.lv >= PET.howl.lv && this.howlCd <= 0) {
      const L = W.trolls.filter(m => !m.dead && m.on && !m.boss && !m.elite && m.role !== 'caster' && m.role !== 'heavy' && !(m.panicT > 0) && far(m, this) < PET.howl.r).sort((a, b) => far(a, this) - far(b, this));
      if (L.length >= (this.hp < this.max * 0.4 ? 2 : PET.howl.n)) { this.howlCd = PET.howl.cd; this.set('howl', PET.howl.t); return; }
    }
    const m = this.pick(W); if (m === this.foe) { if (m && this.mode === 'follow') this.set('chase'); return; }
    this.foe = m; if (m) { if (this.mode === 'follow') this.emit('bark', { m }); this.set('chase'); } else if (this.fighting) this.set('follow');
  }
  /** Whom to go for: the one it was sent at, or whoever comes close to its owner. Likes casters and the small ones; big ones only if there is nobody else. */
  pick(W) {
    if (this.order) return this.order;
    const o = W.owner, R = PET.see + (this.foe ? 2.5 : 0); let best = null, bs = Infinity;
    for (const m of W.trolls) {
      if (m.dead || m.hp <= 0 || (m.heldBy && m.heldBy !== this)) continue;
      const od = far(m, o), pd = far(m, this), onMe = m.foe && m.foe.id === this.id;
      if (od > R && !(onMe && pd < 5 && od < PET.lost - 6)) continue;
      const c = od * 0.6 + pd * 0.7 + (m.boss ? 5 : m.role === 'heavy' ? 2.5 : 0) - (m.role === 'caster' ? 2 : 0) - (m.small ? 1 : 0) - (m === this.foe ? 2 : 0) + (m.shell ? 1.5 : 0);
      if (c < bs) { bs = c; best = m; }
    }
    return best;
  }

  /* ---- walking ---- */
  go(dt, gx, gz, vmax, stop = 0) {
    const dx = gx - this.x, dz = gz - this.z, d = Math.hypot(dx, dz), v = d <= stop ? 0 : Math.min(vmax, Math.sqrt(26 * (d - stop)) + 0.25), l = d || 1;
    let ax = dx / l * v - this.vx, az = dz / l * v - this.vz; const al = Math.hypot(ax, az), lim = (v < 0.01 ? 34 : 28) * dt;
    if (al > lim) { ax *= lim / al; az *= lim / al; }
    this.vx += ax; this.vz += az;
    const sp = Math.hypot(this.vx, this.vz), x0 = this.x, z0 = this.z;
    if (sp > 0.03) this.W.move(this, this.vx / sp, this.vz / sp, sp * dt, d, dt);
    const mx = this.x - x0, mz = this.z - z0, ml = Math.hypot(mx, mz);
    this.v += (ml / Math.max(dt, 1e-3) - this.v) * Math.min(1, dt * 14);
    if (ml > dt * 0.4) this.face(Math.atan2(mx, mz), dt, 9);
    // caught somewhere: after a while it finds another way out (it reappears beside its owner)
    if (v > 2 && this.v < 0.5) { if ((this.stuck += dt) > 2.2) { this.stuck = 0; if (far(this, this.W.owner) > 5) this.warp(this.W); else this.foe = null; } } else this.stuck = Math.max(0, this.stuck - dt * 2);
    return d;
  }
  halt(dt) { const k = Math.exp(-dt * 12); this.vx *= k; this.vz *= k; this.v *= k; }
  face(a, dt, k) { this.yaw = wrap(this.yaw + wrap(a - this.yaw) * (1 - Math.exp(-dt * k))); }
  look(q, dt, k) { this.face(Math.atan2(q.x - this.x, q.z - this.z), dt, k); }
  bump(W) {   // not through the trolls, and out from under its owner's feet
    for (const m of W.trolls) { if (m.dead) continue; const dx = this.x - m.x, dz = this.z - m.z, d = Math.hypot(dx, dz), R = m.r * 0.75 + 0.32; if (d < R && d > 1e-3) { this.x += dx / d * (R - d) * 0.5; this.z += dz / d * (R - d) * 0.5; } }
    const o = W.owner; if (o.alive && (o.feet || 0) < 1.2) { const dx = this.x - o.x, dz = this.z - o.z, d = Math.hypot(dx, dz); if (d < 0.95) { const q = (0.95 - d) * 0.35, l = d || 1, ux = d > 0.05 ? dx / l : -o.fz, uz = d > 0.05 ? dz / l : o.fx; if (W.free(this.x + ux * q, this.z + uz * q, PET.r)) { this.x += ux * q; this.z += uz * q; } this.rest = false; } }
  }
  /** Appears again beside its owner: when it has lost them, or got stuck. */
  warp(W) {
    const o = W.owner, a = Math.atan2(-o.fz, -o.fx); let x = o.x, z = o.z;
    for (let i = 0; i < 12; i++) { const q = a + (i % 2 ? -1 : 1) * i * 0.27, R = i < 8 ? 2.6 : 1.5; x = o.x + Math.cos(q) * R; z = o.z + Math.sin(q) * R; if (W.free(x, z, PET.r)) break; }
    this.x = x; this.z = z; this.vx = this.vz = this.v = 0; this.stuck = 0; this.rest = false; this.foe = this.order = null; this.yaw = Math.atan2(o.fx, o.fz); this.set('follow'); this.emit('warp', { x, z });
  }

  /* ---- beside its owner ---- */
  follow(dt, W) {
    const o = W.owner, l = Math.hypot(this.hx, this.hz) || 1, fx = this.hx / l, fz = this.hz / l, px = this.x - o.x, pz = this.z - o.z, d = Math.hypot(px, pz);
    const moving = this.ov > 0.8, a = -PET.side, R = PET.heel + Math.min(1.6, this.ov * 0.16), c = Math.cos(a), s = Math.sin(a);
    let gx = o.x + (fx * c - fz * s) * R, gz = o.z + (fz * c + fx * s) * R;
    if (W.free && !W.free(gx, gz, PET.r)) { gx = o.x + (fx * c + fz * s) * R; gz = o.z + (fz * c - fx * s) * R; if (!W.free(gx, gz, PET.r)) { gx = o.x - fx * 1.8; gz = o.z - fz * 1.8; } }
    const off = Math.hypot(gx - this.x, gz - this.z);
    if (this.rest) { if (d > PET.heel + 2.4 || (moving && off > 1.8) || off > 4.4 || this.recall > 2.6) this.rest = false; else { this.restT += dt; this.halt(dt); return; } }
    this.restT = 0;
    // not straight through its owner: round them on the side where it stands
    if (d < 2.4 && off > 2) { const dx = gx - this.x, dz = gz - this.z, along = -(px * dx + pz * dz) / (off * off); if (along > 0 && along < 1) { const nx = this.x + dx * along - o.x, nz = this.z + dz * along - o.z, n = Math.hypot(nx, nz); if (n < 1.2) { const ux = n > 0.05 ? nx / n : -fz * this.side, uz = n > 0.05 ? nz / n : fx * this.side; gx = o.x + ux * 1.9; gz = o.z + uz * 1.9; } } }
    const v = off > 7 || this.recall > 0 ? PET.run : off > 3.2 ? Math.max(PET.trot, this.ov * 1.2 + 1) : Math.max(1.7, this.ov * 1.08);
    if (this.go(dt, gx, gz, Math.min(PET.run, v), 0.15) < 0.45 && !moving) { this.rest = true; this.restT = 0; }
  }

  /* ---- fighting: runs up, jumps at it, drags small ones down, springs back, circles round, and again ---- */
  fight(dt, W) {
    const m = this.foe; if (!m && this.mode !== 'hop') return this.set('follow');
    const dx = m ? m.x - this.x : 0, dz = m ? m.z - this.z : 0, d = Math.hypot(dx, dz) || 1e-3, gap = m ? d - m.r - 0.38 : 9, L = PET.leap;
    switch (this.mode) {
      case 'chase': {
        const straight = Math.abs(wrap(Math.atan2(dx, dz) - this.yaw)) < 0.55;
        if (gap < PET.bite.reach) { this.set('bite', PET.bite.t); return; }
        if (this.leapCd <= 0 && straight && gap > L.min && gap < L.max && W.free(m.x - dx / d * (m.r + 0.55), m.z - dz / d * (m.r + 0.55), 0.3) && W.free(this.x + dx * 0.5, this.z + dz * 0.5, 0.3)) { this.leapCd = L.cd + this.rnd() * 0.8; this.set('leap', L.wind + L.t); this.emit('leap', { m }); return; }
        this.go(dt, m.x, m.z, PET.run); return;
      }
      case 'leap': {
        if (this.t < L.wind) { this.halt(dt); this.look(m, dt, 20); this.sx = this.x; this.sz = this.z; const k = m.r + 0.5; this.lx = m.x - dx / d * k; this.lz = m.z - dz / d * k; return; }
        const u = Math.min(1, (this.t - L.wind) / L.t); if (!m.dead && u < 0.6) { const k = m.r + 0.5; this.lx += (m.x - dx / d * k - this.lx) * Math.min(1, dt * 7); this.lz += (m.z - dz / d * k - this.lz) * Math.min(1, dt * 7); }
        const x0 = this.x, z0 = this.z; this.x = this.sx + (this.lx - this.sx) * u; this.z = this.sz + (this.lz - this.sz) * u; this.y = L.up * 4 * u * (1 - u);
        this.v = Math.hypot(this.x - x0, this.z - z0) / Math.max(dt, 1e-3); if (d > 0.5) this.look(m, dt, 12);
        if (u < 1) return;
        this.vx = this.vz = 0; this.y = 0;
        if (!m.dead && m.hp > 0 && gap < 0.9) { this.sink(m, L.mul, true); if (this.grab(m)) return; }
        this.away(m); return;
      }
      case 'bite': {
        this.halt(dt); this.look(m, dt, 14);
        if (!this.hit && this.t >= PET.bite.at) { this.hit = true; if (!m.dead && gap < PET.bite.reach + 0.6) { this.sink(m, 1, false); if (this.rnd() < 0.5 && this.grab(m)) return; } }
        if (this.t >= this.dur) { const q = m.foe && m.foe.id === this.id; if (q || this.rnd() < 0.55) this.away(m); else this.set('chase'); }
        return;
      }
      case 'hold': {
        this.halt(dt); this.look(m, dt, 10); { const k = m.r + 0.42, q = Math.min(1, dt * 10); this.x += (m.x - dx / d * k - this.x) * q; this.z += (m.z - dz / d * k - this.z) * q; }
        if (m.dead || m.hp <= 0 || this.t >= this.dur) { this.away(m); return; }
        if ((this.tick -= dt) <= 0) { this.tick = PET.hold.tick; this.bitten.set(m, 5); this.emit('maul', { m, dmg: this.dmg * PET.hold.mul }); }
        return;
      }
      case 'hop': {
        const u = Math.min(1, this.t / this.dur), x0 = this.x, z0 = this.z; this.y = 0.30 * 4 * u * (1 - u);
        W.move(this, this.sx, this.sz, 7.2 * (1 - 0.5 * u) * dt, 3, dt); this.v = Math.hypot(this.x - x0, this.z - z0) / Math.max(dt, 1e-3); if (m) this.look(m, dt, 10);
        if (u >= 1) { this.vx = this.sx * 2; this.vz = this.sz * 2; if (m && !m.dead) this.set('circle', 0.25 + this.rnd() * 0.65); else this.set('follow'); this.thinkT = 0; }
        return;
      }
      case 'circle': {
        if (this.t >= this.dur) return this.set('chase');
        const a = Math.atan2(-dz, -dx) + this.side * 0.75, R = m.r + 2.5; this.go(dt, m.x + Math.cos(a) * R, m.z + Math.sin(a) * R, PET.trot + 1); return;
      }
    }
  }
  sink(m, mul, hard) { this.bitten.set(m, 5); this.emit('bite', { m, dmg: this.dmg * mul, hard }); }
  /** Small ones it drags to the ground and does not let go for a while. */
  grab(m) {
    if (this.lv < PET.hold.lv || m.dead || m.hp <= 0 || m.boss || m.elite || m.role === 'heavy' || m.role === 'caster' || !(m.small || m.scale < 0.95) || m.heldBy || m.shell) return false;
    this.set('hold', PET.hold.t); this.tick = PET.hold.tick; this.held = m; m.heldBy = this; this.emit('hold', { m, dur: PET.hold.t }); return true;
  }
  away(m) {
    const dx = this.x - m.x, dz = this.z - m.z, l = Math.hypot(dx, dz) || 1; if (this.rnd() < 0.5) this.side = -this.side;
    const a = Math.atan2(dz / l, dx / l) + this.side * 0.6; this.set('hop', 0.30); this.sx = Math.cos(a); this.sz = Math.sin(a);
  }
  howl(dt, W) {
    this.halt(dt);
    if (!this.hit && this.t >= PET.howl.at) { this.hit = true; const L = W.trolls.filter(m => !m.dead && m.on && !m.boss && !m.elite && m.role !== 'caster' && m.role !== 'heavy' && far(m, this) < PET.howl.r).sort((a, b) => far(a, this) - far(b, this)); this.emit('howl', { list: L.slice(0, PET.howl.max) }); }
    if (this.t >= this.dur) this.set('follow');
  }

  /* ---- being stroked: comes to its owner's hand and sits down; lying hurt it is helped up ---- */
  beloved(dt, W) {
    const o = W.owner, d = far(this, o), L = PET.love;
    if (!o.alive || (!this.lying && W.trolls.some(m => !m.dead && far(m, o) < L.quiet - 1.5)) || d > L.r + 3) { this.lying ? this.set('down', PET.down) : this.set('follow'); return; }
    if (this.mode === 'come') {
      const gx = o.x + o.fx * 1.02, gz = o.z + o.fz * 1.02, q = this.go(dt, W.free(gx, gz, 0.3) ? gx : this.x, W.free(gx, gz, 0.3) ? gz : this.z, PET.trot, 0.08);
      if (q < 0.35 || this.t > 2.2) { this.set('love', L.t); this.vx = this.vz = 0; }
      return;
    }
    this.halt(dt); if (!this.lying) this.look(o, dt, 9);
    if (this.t < this.dur) return;
    const first = !this.loved; this.loved = true; this.hp = Math.min(this.max, this.hp + L.heal); if (first) this.earn(PET.gain.love);
    this.emit('love', { heal: first ? L.owner : 0, first }); if (this.lying) { this.lying = false; this.getUp(0.6); } else { this.set('follow'); this.rest = true; this.restT = 0; }
  }
}
