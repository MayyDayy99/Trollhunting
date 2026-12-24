// Scripted browser playthrough + performance probe for Troll Hunting.
//
// Serves a directory over HTTP, opens mohas-roham.html#dev in a headless Chromium-family browser
// (installed Edge on Windows, Chrome elsewhere; override with E2E_CHANNEL), waits for the
// shader warm-up, starts a run and then drives the game frame by frame through the `#dev` hook
// (window.__MR + window.__mrHold): waves, every element, shop purchases, Elemental Awakening
// spells, freezes, kills, the Troll King's attacks, VIHAR, dash and melee.
//
// It records page errors, console errors and per-phase metrics:
//   - update() CPU time and renderFrame() time per frame,
//   - shader programs compiled AFTER the warm-up (each one is a visible hitch on a real GPU),
//   - geometry/texture counts (growth = allocations that never get reused).
//
// CLI:  node tests/e2e/run-scenario.mjs [--dir dist] [--json out.json] [--gpu] [--width 1280 --height 720]
//                                        [--seed 1] [--no-world-batch] [--profile spell,boss] [--scale 1] [--draw-every 1]
// A picture costs software WebGL a hundred times as much as a frame of the game. Unless told otherwise it therefore draws half as many
// pixels in each direction (--scale 0.5) and not every frame: always the ones with something new in them, otherwise every 4th
// (--draw-every 4, see pageStep). The game itself runs every frame. With --gpu everything is drawn, in full resolution.
// A/B of the static-world merge on ONE build: same --seed, with and without --no-world-batch (identical trolls/effects).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };

// `gate(file, response)`, if given, is asked first for every file: it may wait, or answer by itself (and return true)
export function serveDir(dir, gate) {
  const base = path.resolve(ROOT, dir);
  const server = http.createServer(async (req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'mohas-roham.html';
    const file = path.resolve(base, rel);
    if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    if (gate && await gate(path.basename(file), res)) return;
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, port: server.address().port })));
}

// What draws when there is no graphics card: SwiftShader, which every Chrome brings along, or with E2E_ANGLE=vulkan Mesa's software driver
// (the Ubuntu package mesa-vulkan-drivers): the same pictures in about half the time.
export const SOFTWARE_GL = [`--use-angle=${process.env.E2E_ANGLE || 'swiftshader'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const PHASES = [
  // [name, frames, setup run in the page before the frames]
  ['wave1', 240, M => {}],
  ['arrows-per-element', 0, M => {}],          // handled specially below (draw + release per element)
  ['status-and-zones', 180, M => {
    const els = ['fire', 'ice', 'poison', 'lightning'];
    M.monsters.forEach((m, i) => { if (m.alive !== false) { M.applyStatus(m, els[i % 4], 1, 3); M.elementalImpact(m.g.position, els[i % 4], true); } });
    for (const k of ['gas', 'fire', 'frost', 'steam', 'puddle']) M.spawnZone(k, M.player.pos.x + 4, M.player.pos.z - 6, {});
  }],
  ['freeze-and-kill', 180, M => {
    const live = M.monsters.filter(m => m.hp > 0);
    if (live[0]) M.freezeFull(live[0]);
    if (live[1]) M.freezeEncase(live[1]);
    live.slice(2).forEach(m => M.killMonster(m, true));
  }],
  ['shop', 0, M => {}],                        // handled specially (open, buy, go on)
  ['spells', 0, M => {}],                      // handled specially (cast each element when ready)
  ['vihar-dash-melee', 240, M => { M.gainUlt(100); M.fireVihar(); M.tryDash(); M.meleeSwing(); }],
  ['boss-wave', 0, M => {}],                   // handled specially (spawn boss + each attack)
  ['cleanup-kill-all', 180, M => { M.monsters.filter(m => m.hp > 0).forEach(m => M.killMonster(m, false)); }],
];

// Runs inside the page: step the game manually and collect timings. A frame is drawn at once when something is in view that was in no picture
// before: a material (or a changed one), a shape, another set of lights. That is where a late shader or a broken object shows, even if it is
// there for a single frame. Between those, every `renderEvery`th frame is drawn. The fight is the same as with every frame drawn.
export function pageStep({ n, phase, renderEvery }) {
  const M = window.__MR, E = window.__E2E, ri = M.renderer.info, seen = E.seen || (E.seen = new Set());
  const out = { phase, frames: 0, upd: [], ren: [], compiles: [] };
  const cam = M.camera, view = new M.THREE.Frustum(), clip = new M.THREE.Matrix4(), first = key => seen.size < seen.add(key).size;
  const inView = o => !o.frustumCulled || (o.isSprite ? view.intersectsSprite(o) : view.intersectsObject(o));
  const news = () => {
    let found = false, lights = '';
    M.scene.updateMatrixWorld();   // as in a drawn frame: the game itself reads places of hands, weapons and trolls from there
    view.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    M.scene.traverseVisible(o => {
      if (o.isLight) lights += o.type + (o.castShadow ? '+' : ' ');
      else if (o.material) for (const m of [o.material].flat()) {
        const key = `${m.id}.${m.version} ${o.geometry.id} ${o.isInstancedMesh ? 1 + !!o.instanceColor : 0}`;
        if (!seen.has(key) && m.visible && inView(o)) found = first(key);
      }
    });
    return first(lights) || found;
  };
  for (let i = 0; i < n; i++) {
    E.t += 1 / 60;
    M.player.hp = Math.max(M.player.hp, M.player.maxHp * 0.6); M.player.alive = true;   // keep the run going
    const a = performance.now(); M.update(1 / 60, E.t); const b = performance.now();
    out.upd.push(b - a);
    if (!out.worst || b - a > out.worst.ms) out.worst = { frame: i, ms: +(b - a).toFixed(1) };
    if (renderEvery === 1 || news() || i % renderEvery === 0) {
      const p0 = ri.programs.length, c = performance.now(); M.renderFrame(); const d = performance.now();
      out.ren.push(d - c);
      if (ri.programs.length > p0) out.compiles.push({ frame: i, ms: +(d - c).toFixed(1),
        programs: ri.programs.slice(p0).map(p => p.name + ' ' + String(p.cacheKey).slice(0, 160)) });
    }
    out.frames++;
  }
  const s = arr => arr.length ? { max: +Math.max(...arr).toFixed(2), avg: +(arr.reduce((x, y) => x + y, 0) / arr.length).toFixed(2),
    p95: +[...arr].sort((x, y) => x - y)[Math.floor(arr.length * 0.95)].toFixed(2) } : null;
  return { phase, frames: out.frames, drawn: out.ren.length, worstUpdate: out.worst || null, update: s(out.upd), render: s(out.ren), compiles: out.compiles,
    programs: ri.programs.length, geometries: ri.memory.geometries, textures: ri.memory.textures,
    monsters: M.monsters.length, wave: M.wave, running: M.running, loopErr: window.__loopErr || null };
}

// Runs inside the page: every ranged attack has to leave the staff, hand or mouth the player sees, after a visible wind-up.
// Only the game logic is stepped (nothing is drawn), so this costs about as much as a few rendered frames.
function pageRanged() {
  const M = window.__MR, E = window.__E2E, P = M.player, a = new M.THREE.Vector3(), out = [];
  if (!M.running) M.closeShop(false);
  const shots = { cast: M.abolts, bolt: M.wbolts, spit: M.ebombs }, at = o => { o.updateWorldMatrix(true, false); return o.getWorldPosition(a); };
  for (const [attack, type, dist, from, limit] of [['cast', 'shaman', 13, 'staff crystal', 0.05], ['beam', 'shaman', 4.2, 'staff crystal', 0.05],
    ['bolt', 'wisp', 9, 'right hand', 0.2], ['spit', 'spitter', 10, 'mouth', 0.45], ['rock', 'grunt', 9, 'left hand', 0.15]]) {
    for (const m of M.monsters) { M.scene.remove(m.g); M.disposeMonster(m); }
    M.monsters.length = 0; M.toSpawn = 0; M.CARN.packQ.length = 0;
    const keep = () => { P.pos.x = 2; P.pos.z = 8; P.hp = P.maxHp; P.alive = true; };
    keep();
    let m = null;
    for (let seed = 1; !m; seed++) { const q = M.makeMonster(type, 1, 1e5, 2.2, null, seed); if (attack !== 'rock' || M.LTAC.emptyHanded(q)) m = q; else M.disposeMonster(q); }
    m.g.position.set(2, 0, 8 - dist); M.monsters.push(m);
    const joint = () => attack === 'rock' ? m.fists.L : type === 'shaman' ? m.staffCrystal : type === 'wisp' ? m.fists.R : m.jaw;
    let gap = null, wind = 0, rock = null;
    for (let i = 0; i < 1500 && gap == null; i++) {                         // the wolf is there, too, and may keep the troll busy for a while
      if (attack === 'rock' && i === 30) { M.LTAC.coopRock(m, { x: 2, y: 0, z: 8 }, 1.6); rock = m._rock; }
      const flying = new Set((shots[attack] || []).filter(b => b.active));
      keep(); E.t += 1 / 60; M.update(1 / 60, E.t);
      if (attack === 'beam') {                                            // a beam has no wind-up: walking up to the shaman is the player's choice
        if (m.beaming && M.beamTube.visible) { const t = M.beamTube.position; gap = at(joint()).distanceTo({ x: 2 * t.x - P.pos.x, y: 2 * t.y - P.pos.y + 0.3, z: 2 * t.z - P.pos.z }); wind = 60; }
      } else if (attack === 'rock') {
        if (rock && m._rock === rock && rock.g.visible) { wind++; gap = null; m._gap = Math.max(m._gap || 0, at(joint()).distanceTo(rock.g.position)); } else if (wind) gap = m._gap;
      } else {
        const b = shots[attack].find(s => s.active && !flying.has(s));
        if (b) gap = at(joint()).distanceTo(b.g.position);
        else if (attack === 'cast' ? m.casting > 0 || m._shot : shots[attack].some(s => s.hold && s.g.visible)) wind++; else wind = 0;
      }
    }
    out.push({ attack, from, limit, gap: gap == null ? null : +gap.toFixed(3), windup: +(wind / 60).toFixed(2) });
  }
  return out;
}

// Runs inside the page: draw the arena from the ground and from the decks, level and looking down, all the way round. Which rocks, plants and
// props are in view (and so the draw order) differs in every picture; one bad combination stops the whole frame. `mixed` counts the known cause:
// materials shared by instanced meshes with and without instance colours (three r128 throws if the coloured one is drawn first).
function pageLookAround() {
  const M = window.__MR, c = M.camera, keep = [c.position.clone(), c.quaternion.clone()], out = { views: 0, failed: [] }, uses = new Map();
  M.scene.traverse((o) => { if (o.isInstancedMesh) for (const m of [].concat(o.material)) uses.set(m, (uses.get(m) || 0) | (o.instanceColor ? 1 : 2)); });
  out.materials = uses.size; out.mixed = [...uses.values()].filter((v) => v === 3).length;
  const spots = [[18.8, 9, 4.1], [8, 18, 4.1], [37, -17.5, 4], [0, 0, 0.3], [-16, 6, 0], [14, -14, 0], [-20, -20, 4], [28, 26, 4]];
  for (const [x, z, floor] of spots) for (const [i, pitch] of [-1.14, -0.7, 0, -1.14, -0.7, 0].entries()) {
    c.position.set(x, floor + 1.7, z); c.rotation.set(pitch, -2.08 + i * Math.PI / 3, 0, 'YXZ'); c.updateMatrixWorld();
    out.views++;
    try { M.renderFrame(); } catch (e) { if (out.failed.length < 5) out.failed.push({ x, z, floor, pitch, i, error: String(e.message).slice(0, 160) }); }
  }
  c.position.copy(keep[0]); c.quaternion.copy(keep[1]); c.updateMatrixWorld();
  return out;
}

// Collapse a CDP CPU profile into the most expensive functions (self time and inclusive time).
function summariseProfile(profile) {
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const hits = new Map(); profile.samples.forEach((id, i) => hits.set(id, (hits.get(id) || 0) + (profile.timeDeltas[i] || 0)));
  const key = n => `${n.callFrame.functionName || '(anon)'}@${n.callFrame.lineNumber + 1}`;
  const self = new Map(), total = new Map();
  for (const [id, us] of hits) {
    const n = byId.get(id); self.set(key(n), (self.get(key(n)) || 0) + us);
    const seen = new Set();
    for (let cur = id; cur != null; cur = parent.get(cur)) { const k = key(byId.get(cur)); if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) || 0) + us); } }
  }
  const top = m => [...m].filter(([k]) => !/^\((program|idle|root|garbage collector)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 25)
    .map(([k, us]) => { const [fn, line] = k.split('@'); return { fn, line: +line, ms: +(us / 1000).toFixed(1) }; });
  const gc = [...self].filter(([k]) => k.startsWith('(garbage collector)')).reduce((s, [, us]) => s + us, 0);
  return { self: top(self), total: top(total), gcMs: +(gc / 1000).toFixed(1) };
}

export async function runScenario({ dir = 'dist', gpu = false, width = 640, height = 360, scale = gpu ? 1 : 0.5, renderEvery = gpu ? 1 : 4, profile = [], seed = null, noWorldBatch = false, log = () => {} } = {}) {
  const { server, port } = await serveDir(dir);
  const channel = process.env.E2E_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome');
  const args = gpu ? ['--ignore-gpu-blocklist', '--enable-gpu'] : SOFTWARE_GL;
  const browser = await chromium.launch({ channel, headless: true, args: [...args, '--autoplay-policy=no-user-gesture-required'] });
  const errors = [], failed = [];
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    page.on('pageerror', e => errors.push('pageerror: ' + (e.stack || e.message)));
    // net-client.js (co-op) only exists when mp-server serves the game; favicon.ico does not exist at all
    page.on('response', r => { if (r.status() >= 400 && !/\/(favicon\.ico|net-client\.js)$/.test(new URL(r.url()).pathname)) failed.push(`http ${r.status()} ${r.url()}`); });
    page.on('console', msg => {
      if (/GL_INVALID|WebGL: (INVALID|CONTEXT)/.test(msg.text())) { errors.push('webgl: ' + msg.text()); return; }   // the browser reports a refused draw only as a warning
      if (msg.type() !== 'error') return;
      if (/^Failed to load resource/.test(msg.text())) return;   // real failures are collected from responses above
      errors.push('console: ' + msg.text());
    });
    // --seed: repeatable run (same trolls, same effects) — seeded Math.random, and the frame loop is held from the start
    // so no wall-clock-dependent menu frames consume random numbers. --no-world-batch: draw the world unmerged (A/B).
    await page.addInitScript(({ seed, noWorldBatch }) => {
      if (noWorldBatch) window.__noWorldBatch = true;
      if (seed == null) return;
      window.__mrHold = true; let t = seed >>> 0;
      Math.random = () => { t = (t + 0x6D2B79F5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
    }, { seed, noWorldBatch });
    const t0 = Date.now();
    await page.goto(`http://127.0.0.1:${port}/mohas-roham.html#dev`);
    await page.waitForFunction(() => window.__MR && document.getElementById('loading').classList.contains('hide'), null, { timeout: 180000 });
    const warmupMs = Date.now() - t0;
    const afterWarmup = await page.evaluate(() => { const i = window.__MR.renderer.info; return { programs: i.programs.length, geometries: i.memory.geometries, textures: i.memory.textures, bloomOn: window.__MR.bloomOn }; });
    const gpuRenderer = await page.evaluate(() => { const gl = window.__MR.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); });
    log(`warm-up ${warmupMs} ms, ${afterWarmup.programs} programs, drawn by ${gpuRenderer}`);

    await page.click('#startBtn');
    await page.evaluate(() => { window.__mrHold = true; window.__E2E = { t: 100 }; });
    const phases = [];
    // optional CPU profile of chosen phases (prefix match), summarised as self / total time per function
    const cdp = profile.length ? await page.context().newCDPSession(page) : null;
    if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); }
    const step = async (n, name) => {
      const prof = cdp && profile.some(p => name.startsWith(p));
      if (prof) await cdp.send('Profiler.start');
      const r = await page.evaluate(pageStep, { n, phase: name, renderEvery });
      if (prof) r.cpu = summariseProfile((await cdp.send('Profiler.stop')).profile);
      phases.push(r);
      log(`${name}: ${JSON.stringify({ drawn: `${r.drawn}/${r.frames}`, upd: r.update, worst: r.worstUpdate, ren: r.render, programs: r.programs, compiles: r.compiles })}`);
      if (r.cpu) log('  cpu self: ' + r.cpu.self.slice(0, 12).map(f => `${f.fn}@${f.line} ${f.ms}ms`).join(', ') + '\n  cpu total: ' + r.cpu.total.slice(0, 14).map(f => `${f.fn}@${f.line} ${f.ms}ms`).join(', '));
      return r;
    };

    for (const [name, frames, setup] of PHASES) {
      if (name === 'arrows-per-element') {
        for (const el of ['fire', 'ice', 'poison', 'lightning']) {
          await page.evaluate(e => { window.__MR.setElement(e); window.__MR.startDraw(); }, el);
          await step(70, `draw-${el}`);
          await page.evaluate(() => window.__MR.releaseDraw());
          await step(50, `release-${el}`);
        }
        continue;
      }
      if (name === 'shop') {
        await page.evaluate(() => { const M = window.__MR; M.startWave(15); M.addScore(30000); M.openShop(); });
        // the Forge lets go of the mouse, and the browser reports that a moment later: closed before that, the game would take it for Esc and pause
        await page.waitForFunction(() => !document.pointerLockElement);
        await step(10, 'shop-open');
        await page.evaluate(() => { const M = window.__MR; for (const b of ['bone', 'moss', 'rune']) M.buyBow(b); for (let i = 0; i < 3; i++) M.buyUpgrade('awakening'); M.closeShop(false); });
        await step(30, 'shop-closed');
        continue;
      }
      if (name === 'spells') {
        for (const el of ['fire', 'ice', 'poison', 'lightning']) {
          const cast = await page.evaluate(e => { const M = window.__MR; M.setElement(e); return M.castElementSpell(M.RUNM.drawCap); }, el);
          await step(170, `spell-${el}${cast ? '' : '(not-ready)'}`);
        }
        continue;
      }
      if (name === 'boss-wave') {
        // clearing the field can end the wave and open the Forge (which pauses the run) -> close it, then start wave 10
        await page.evaluate(() => { const M = window.__MR; M.monsters.forEach(m => M.killMonster(m, false)); });
        await step(30, 'wave-clear');
        // a full field (split shards) can hold back spawning, so the Troll King is spawned directly
        await page.evaluate(() => { const M = window.__MR; if (!M.running) M.closeShop(false); M.startWave(10); M.spawnMonster(); });
        await step(240, 'boss-spawn');
        for (const kind of ['slam', 'charge', 'rocks', 'roots']) {
          const ok = await page.evaluate(k => { const M = window.__MR, b = M.monsters.find(m => m.boss && m.hp > 0); if (!b) return false; M.beginBossAttack(b, k); return true; }, kind);
          await step(150, `boss-${kind}${ok ? '' : '(no-boss)'}`);
        }
        continue;
      }
      await page.evaluate(`(${setup.toString()})(window.__MR)`);
      await step(frames, name);
    }
    const end = phases[phases.length - 1];
    const looks = await page.evaluate(pageLookAround);
    log(`look around: ${JSON.stringify(looks)}`);
    const ranged = await page.evaluate(pageRanged);
    log(`ranged attacks: ${JSON.stringify(ranged)}`);
    return { dir, channel, gpu, viewport: { width, height }, scale, warmupMs, afterWarmup, phases, looks, ranged,
      runtimePrograms: end.programs - afterWarmup.programs, errors: [...errors, ...failed], gpuRenderer };
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const res = await runScenario({ dir: arg('--dir') || 'dist', gpu: process.argv.includes('--gpu'),
    width: +(arg('--width') || 640), height: +(arg('--height') || 360), scale: arg('--scale') ? +arg('--scale') : undefined, renderEvery: arg('--draw-every') ? +arg('--draw-every') : undefined,
    profile: (arg('--profile') || '').split(',').filter(Boolean), seed: arg('--seed') != null ? +arg('--seed') : null,
    noWorldBatch: process.argv.includes('--no-world-batch'), log: s => console.log(s) });
  const json = arg('--json');
  if (json) fs.writeFileSync(json, JSON.stringify(res, null, 2));
  console.log(`runtime shader programs after warm-up: ${res.runtimePrograms}; errors: ${res.errors.length}`);
  for (const e of res.errors) console.log('  ' + e.slice(0, 300));
}
