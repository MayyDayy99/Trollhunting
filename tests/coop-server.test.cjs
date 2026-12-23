// The real co-op server (mp-server/server.js) in a child process, with real WebSocket clients:
// rooms, synchronised start, relayed shots, confirmed hits, and the limits that protect it from a flooding client.
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { game, between } = require('./source.cjs');

const SERVER = path.join(__dirname, '..', 'mp-server', 'server.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

async function startServer(t, env = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
  t.after(() => new Promise(r => { child.once('exit', r); child.kill('SIGKILL'); }));
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) break;
    try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) return { port, log: () => out }; } catch { /* not listening yet */ }
    await sleep(50);
  }
  throw new Error('the co-op server did not start:\n' + out);
}

// One player: every message is kept; wait() resolves with the first (past or future) message that fits.
function connect(port, join) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), got = [], waiting = [];
  const c = { ws, got, closed: false, send: m => ws.send(JSON.stringify(m)), of: type => got.filter(m => m.t === type),
    wait: (what, fits, ms = 8000) => new Promise((resolve, reject) => {
      const hit = got.find(fits); if (hit) return resolve(hit);
      const timer = setTimeout(() => reject(new Error(`no ${what} within ${ms} ms`)), ms);
      waiting.push({ fits, done: m => { clearTimeout(timer); resolve(m); } }); }) };
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); got.push(m); for (let i = waiting.length - 1; i >= 0; i--) if (waiting[i].fits(m)) waiting.splice(i, 1)[0].done(m); });
  ws.addEventListener('close', () => { c.closed = true; });
  if (join) ws.addEventListener('open', () => c.send({ t: 'join', ...join }));
  return c;
}
const until = async (what, ok, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (ok()) return; throw new Error(`${what} did not happen within ${ms} ms`); };

test('two players: shared room, synchronised start, relayed shots, confirmed kills', async t => {
  const { port } = await startServer(t);
  const a = connect(port, { room: '<b>k-7"', name: 'Hawk' }), wa = await a.wait('welcome', m => m.t === 'welcome');
  assert.equal(wa.room, 'BK7', 'the room code keeps letters and digits only');
  const b = connect(port, { room: 'bk7', name: 'Lynx' }), wb = await b.wait('welcome', m => m.t === 'welcome');
  assert.equal(wb.room, 'BK7'); assert.deepEqual(wb.players.map(p => p.name), ['Hawk', 'Lynx']);
  assert.equal((await a.wait('peer_joined', m => m.t === 'peer_joined')).player.name, 'Lynx');

  b.send({ t: 'start' });
  for (const c of [a, b]) { await c.wait('room_start', m => m.t === 'room_start'); assert.equal((await c.wait('spawn_wave', m => m.t === 'spawn_wave')).wave, 1); }

  a.send({ t: 'player_state', pos: { x: 1, y: 1.7, z: 2 }, yaw: 0.5, pitch: 0.3, hp: 9999 });
  const seen = await b.wait('player_state', m => m.t === 'player_state' && m.id === wa.id);
  assert.deepEqual([seen.pos.x, seen.pos.z, seen.pitch, seen.hp], [1, 2, 0.3, 100], 'position and aim are relayed, health stays the server\'s');

  a.send({ t: 'arrow_fired', from: { x: 'oops', y: 1, z: 1 }, dir: { x: 0, y: 0, z: -1 }, power: 1 });
  a.send({ t: 'arrow_fired', from: { x: 1, y: 1.6, z: 2 }, dir: { x: 0, y: 0, z: -1 }, power: 7, el: 'fire' });
  const shot = await b.wait('arrow_fired', m => m.t === 'arrow_fired');
  assert.deepEqual([shot.id, shot.from.x, shot.power, shot.el], [wa.id, 1, 1, 'fire'], 'a malformed shot is dropped, the power is clamped');

  const troll = (await a.wait('a troll', m => m.t === 'state' && m.monsters.length > 0)).monsters[0];
  await b.wait('the same troll', m => m.t === 'state' && m.monsters.some(x => x.id === troll.id));
  a.send({ t: 'hit', monsterId: troll.id, headshot: true, dmg: 1e9 });
  for (const c of [a, b]) {
    const hit = await c.wait('hit', m => m.t === 'hit' && m.monsterId === troll.id);
    assert.deepEqual([hit.id, hit.dmg, hit.killed, hit.score], [wa.id, 999, true, 150]);
  }
  assert.equal(a.of('arrow_fired').length, 0, 'nobody gets their own shot back');

  a.ws.close();
  assert.equal((await b.wait('peer_left', m => m.t === 'peer_left')).id, wa.id);
  b.ws.close();
});

test('a flooding client is limited and then closed; the others keep playing', async t => {
  const { port, log } = await startServer(t);
  const flooder = connect(port, { room: 'FLOOD', name: 'Flood' }), wf = await flooder.wait('welcome', m => m.t === 'welcome');
  const friend = connect(port, { room: 'FLOOD', name: 'Friend' }); await friend.wait('welcome', m => m.t === 'welcome');

  // the backlog of a few seconds of network stall arrives at once: nothing of it may be lost
  for (let i = 0; i < 300; i++) friend.send({ t: 'chat', text: 'ok' + i });
  await flooder.wait('the last message of the backlog', m => m.t === 'chat' && m.text === 'ok299');
  assert.equal(flooder.of('chat').length, 300);

  const t0 = Date.now(); for (let i = 0; i < 6000; i++) flooder.send({ t: 'chat', text: 'spam' });
  await until('closing the flooder', () => flooder.closed);
  assert.equal((await friend.wait('peer_left', m => m.t === 'peer_left')).id, wf.id);
  const spam = friend.of('chat').filter(m => m.text === 'spam').length, most = 400 + Math.ceil((Date.now() - t0) / 1000 * 80) + 1;
  assert.ok(spam > 0 && spam <= most, `the friend got ${spam} of 6000 spam messages (at most ${most} may pass)`);
  await until('the line in the server log', () => /flood: closing Flood/.test(log()), 3000);   // it comes through a pipe, later than the socket closes

  const before = friend.of('state').length; await until('the game going on', () => friend.of('state').length >= before + 5, 3000);
  assert.equal(friend.closed, false);
  friend.ws.close();
});

// Joins alone, starts with this map and waits for the first troll; the others are shot as soon as they come out, so that nobody else bites or throws.
// at(): where the troll is now; go(): the player stands there.
async function duel(port, room, map) {
  const c = connect(port, { room, name: room }), { id } = await c.wait('welcome', m => m.t === 'welcome');
  c.send({ t: 'start', ...(map && { map }) });
  const troll = (await c.wait('a troll', m => m.t === 'state' && m.monsters.length > 0)).monsters[0], last = () => c.of('state').at(-1);
  const seen = new Set([troll.id]), alone = () => { for (const m of last().monsters) if (!seen.has(m.id)) { seen.add(m.id); c.send({ t: 'hit', monsterId: m.id, dmg: 999 }); } };
  alone(); c.ws.addEventListener('message', alone);
  return Object.assign(c, { id, troll, at: () => last().monsters.find(m => m.id === troll.id).pos, hp: () => last().players.find(p => p.id === id).hp,
    fx: k => c.of('monster_fx').flatMap(m => m.fx).filter(e => e.k === k), go: (x, z, feet = 0) => c.send({ t: 'player_state', pos: { x, y: feet + 1.7, z }, yaw: 0, pitch: 0 }) });
}

test('a bite is announced, lands at the announced moment, and can be stepped out of (also with a client that sends no map)', async t => {
  const { port } = await startServer(t), c = await duel(port, 'BITE');
  let p = c.at(); c.go(p.x + 1.2, p.z);
  const swing = await c.wait('a swing', m => m.t === 'monster_fx' && m.fx.some(e => e.k === 'swing')), { dur } = swing.fx.find(e => e.k === 'swing');
  assert.equal(c.hp(), 100, 'nobody is hurt before the strike lands');
  const hit = await c.wait('the hit', m => m.t === 'monster_fx' && m.fx.some(e => e.k === 'hurt')), hurt = hit.fx.find(e => e.k === 'hurt');
  const took = c.got.slice(c.got.indexOf(swing), c.got.indexOf(hit)).filter(m => m.t === 'state').length / 20;   // the server's own clock: one `state` per tick, 20 a second
  assert.ok(Math.abs(took - dur) < 0.11, `announced for ${dur} s, landed after ${took} s`);
  assert.equal(hurt.p, c.id); assert.ok(Math.hypot(hurt.x - p.x, hurt.z - p.z) < 2, 'the hit comes from the troll');
  await until('losing health', () => c.hp() < 100, 1000);

  const swings = c.fx('swing').length; await until('the next swing', () => c.fx('swing').length > swings);
  p = c.at(); c.go(p.x + 9, p.z); const hp = c.hp(), hits = c.fx('hurt').length; await sleep(800);
  assert.deepEqual([c.hp(), c.fx('hurt').length], [hp, hits], 'stepped away in time: not hit');
  c.ws.close();
});

test('with a map: no bite through a wall, none from under a deck; whoever camps up there gets rocks that can be dodged', async t => {
  // thin walls right across the arena, 12 m apart (none runs through a cave mouth, where the trolls come out), and one floor over everything (it only blocks the view from below)
  const Z = i => i * 12 - 44.68, walls = Array.from({ length: 9 }, (_, i) => [-60, 60, Z(i) - 0.15, Z(i) + 0.15, 3]);
  const { port } = await startServer(t), [a, b, g] = await Promise.all([duel(port, 'WALL', walls), duel(port, 'DECK', [[90, 90, 0.5, 3]]), duel(port, 'GUARD', [[90, 90, 0.5, 3]])]);
  // in the third room every troll has its hands full (the client tells, it knows what they look like), and the player camps from the start
  const full = new Set(); g.ws.addEventListener('message', () => { for (const m of g.of('state').at(-1).monsters) if (!full.has(m.id)) { full.add(m.id); g.send({ t: 'guard', id: m.id }); } });
  const q = g.at(), campT0 = Date.now(); g.go(q.x - q.x / Math.hypot(q.x, q.z) * 9, q.z - q.z / Math.hypot(q.x, q.z) * 9, 4.1);

  // the player always stands right opposite the troll, behind the nearest wall: close enough to bite, but it must not
  const w = Z(Math.round((a.at().z + 44.68) / 12)), side = a.at().z < w ? 1 : -1; let close = 0;
  for (const end = Date.now() + 8000; close < 40 && Date.now() < end; await sleep(40)) {
    const p = a.at(); a.go(p.x, w + side * 0.6); if (Math.sign(p.z - w) !== -side) break;
    if (Math.abs(p.z - w) + 0.6 < 2.1) close++;
    assert.equal(a.fx('swing').length, 0, 'the troll bites through the wall');
  }
  assert.equal(close, 40, 'the troll did come close enough to bite');
  { const p = a.at(); a.go(p.x + 1.2, p.z); } await until('a bite on the same side', () => a.fx('swing').length > 0, 3000);

  // high above the troll: no bite; after a few seconds up there a rock comes, and it only hits who stays
  const p = b.at(), up = () => b.go(p.x, p.z, 4.1); for (let i = 0; i < 30; i++) { up(); await sleep(50); }
  assert.equal(b.fx('swing').length, 0, 'the troll bites from under the deck');
  const u = Math.hypot(p.x, p.z), stay = [p.x - p.x / u * 9, p.z - p.z / u * 9, 4.1]; b.go(...stay);
  const rock = (await b.wait('a rock', m => m.t === 'monster_fx' && m.fx.some(e => e.k === 'rock'), 14000)).fx.find(e => e.k === 'rock');
  assert.ok(Math.hypot(rock.to.x - stay[0], rock.to.z - stay[1]) < 0.01 && Math.abs(rock.to.y - 4.1) < 1e-6, 'aimed at the feet of the player');
  await until('the rock hitting the one who stays', () => b.fx('hurt').length === 1, rock.dur * 1000 + 600); const hp = b.hp();
  await until('the next rock', () => b.fx('rock').length > 1, 12000); b.go(stay[0] + 2.5, stay[1], 4.1); await sleep(b.fx('rock').at(-1).dur * 1000 + 300);
  assert.equal(b.fx('hurt').length, 1, 'the rock flew past the one who moved'); assert.ok(b.hp() >= hp - 0.01);

  await sleep(Math.max(0, 9000 - (Date.now() - campT0)));
  assert.deepEqual([g.fx('rock').length, g.fx('swing').length, g.hp()], [0, 0, 100], 'trolls with full hands wait below: no rocks');
  for (const c of [a, b, g]) c.ws.close();
});

test('the server takes no more sockets than MAX_CLIENTS', async t => {
  const { port } = await startServer(t, { MAX_CLIENTS: '2' });
  const one = connect(port, { name: 'One' }), two = connect(port, { name: 'Two' });
  await one.wait('welcome', m => m.t === 'welcome'); await two.wait('welcome', m => m.t === 'welcome');
  const three = connect(port, { name: 'Three' });
  await until('refusing the third socket', () => three.closed); assert.equal(three.got.length, 0);
  one.ws.close(); await until('a free place', () => one.closed); await sleep(50);
  const four = connect(port, { name: 'Four' }); await four.wait('welcome', m => m.t === 'welcome');
  two.ws.close(); four.ws.close();
});

test('the game filters the room code of an invite link like the server does, and never prints it as HTML', () => {
  const read = new Function('_coopParams', between('const _coopRoom', '\n', 'co-op room code') + '\nreturn _coopRoom;'), room = q => read(new URLSearchParams(q));
  assert.equal(room('room=%3Cimg%20src=x%20onerror=alert(1)%3E'), 'IMGSRCXO');
  assert.equal(room('room=ab-12'), 'AB12'); assert.equal(room('room=%22%3E%3C'), null); assert.equal(room(''), null);
  assert.doesNotMatch(game, /innerHTML\s*\+?=[^\n]*(_coopRoom|coop\.room)/);
});
