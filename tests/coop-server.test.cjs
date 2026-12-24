// The real co-op server (mp-server/server.js) in a child process, with real WebSocket clients: rooms, synchronised start, relayed
// shots, confirmed hits, lost connections, files, and the limits that protect it from a flooding client.
// The rules of the fight are in coop-sim.test.mjs, without sockets.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');

const { game, between } = require('./source.cjs');
const { WebSocket: RawSocket } = require('node:module').createRequire(path.join(__dirname, '..', 'mp-server', 'server.js'))('ws');   // unlike the one of the browser it can break off without a goodbye
const { BOW, PROTO } = require('../src/shared/config.js');

const SERVER = path.join(__dirname, '..', 'mp-server', 'server.js'), PUBLIC = path.join(path.dirname(SERVER), 'public');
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
function connect(port, join, Socket = WebSocket) {
  const ws = new Socket(`ws://127.0.0.1:${port}/ws`), got = [], waiting = [];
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

  a.send({ t: 'player_state', pos: { x: 1, y: 1.7, z: 2 }, yaw: 0.5, pitch: 0.3, k: 0.4, el: 'fire', hp: 9999 });
  const seen = (await b.wait('the new place of A', m => m.t === 'state' && m.players.some(p => p.id === wa.id && p.pos.x === 1))).players.find(p => p.id === wa.id);
  assert.deepEqual([seen.pos.x, seen.pos.z, seen.pitch, seen.k, seen.el, seen.hp], [1, 2, 0.3, 0.4, 'fire', 100], 'position, aim and element are relayed, health stays the server\'s');

  a.send({ t: 'arrow_fired', from: { x: 'oops', y: 1, z: 1 }, dir: { x: 0, y: 0, z: -1 }, charge: 1 });
  a.send({ t: 'arrow_fired', from: { x: 1, y: 1.6, z: 2 }, dir: { x: 0, y: 0, z: -1 }, charge: 7, el: 'fire' });
  const shot = await b.wait('arrow_fired', m => m.t === 'arrow_fired');
  assert.deepEqual([shot.id, shot.from.x, shot.charge, shot.el], [wa.id, 1, 1, 'fire'], 'a malformed shot is dropped, the charge is clamped');

  // an honest shot: the flight path is the one of the game (config.js BOW), and it passes where the troll stands
  const seen1 = await a.wait('a troll', m => m.t === 'state' && m.monsters.length > 0), troll = seen1.monsters[0];
  await b.wait('the same troll', m => m.t === 'state' && m.monsters.some(x => x.id === troll.id && x.seed === troll.seed));
  const now = a.of('state').at(-1).monsters.find(m => m.id === troll.id).pos, from = { x: 1, y: 1.65, z: 2 }, v = BOW.v0 + BOW.v1, dx = now.x - from.x, dz = now.z - from.z, h = Math.hypot(dx, dz);
  let T = h / v; for (let i = 0; i < 6; i++) T = Math.hypot(h, 1.3 - from.y + 0.5 * BOW.gravity * T * T) / v;
  await sleep(1700);   // the bow has to be drawn again
  a.send({ t: 'arrow_fired', s: 7, from, dir: { x: dx / T / v, y: (1.3 - from.y + 0.5 * BOW.gravity * T * T) / T / v, z: dz / T / v }, charge: 1, el: 'base' });
  a.send({ t: 'hit', s: 7, monsterId: troll.id, zone: 'b', dmg: 1e9 }); a.send({ t: 'hit', s: 7, monsterId: troll.id, zone: 'b', dmg: 1e9 });
  for (const c of [a, b]) {
    const hit = await c.wait('hit', m => m.t === 'hit' && m.monsterId === troll.id);
    assert.deepEqual([hit.id, hit.s, hit.dmg, hit.killed, hit.score], [wa.id, 7, BOW.dmg0 + BOW.dmg1, true, 100]);
    assert.ok((await c.wait('the end of the troll', m => m.t === 'monster_fx' && m.fx.some(e => e.k === 'kill'))).fx.some(e => e.k === 'kill' && e.id === troll.id && e.by === wa.id));
  }
  assert.equal(a.of('arrow_fired').length, 0, 'nobody gets their own shot back');

  // the connection of A breaks: with id and token A gets the place back, without the token nobody does
  const thief = connect(port, { room: 'BK7', name: 'Thief', pid: wa.id, token: 'guess' }), wt = await thief.wait('welcome', m => m.t === 'welcome'); assert.notEqual(wt.id, wa.id); thief.ws.close();
  const again = connect(port, { room: 'BK7', name: 'Hawk', pid: wa.id, token: wa.token }), back = await again.wait('welcome', m => m.t === 'welcome');
  assert.deepEqual([back.id, back.phase, back.score, back.proto], [wa.id, 'playing', 100, PROTO]); await until('closing the old socket', () => a.closed);

  again.ws.close();
  assert.equal((await b.wait('peer_left', m => m.t === 'peer_left' && m.id === wa.id)).id, wa.id);
  b.ws.close();
});

test('a connection that breaks off in the middle of a run keeps its place, a page that is closed does not', async t => {
  const { port, log } = await startServer(t), join = (name, more, Socket) => { const c = connect(port, { room: 'LOST', name, max: 2, ...more }, Socket); return c.wait('welcome of ' + name, m => m.t === 'welcome').then(w => Object.assign(c, { w })); };
  const roster = id => b.of('room_state').at(-1).players.find(p => p.id === id), rooms = async () => JSON.parse(await (await fetch(`http://127.0.0.1:${port}/api/rooms`)).text()).rooms;
  const a = await join('Hawk', {}, RawSocket), b = await join('Lynx'); b.send({ t: 'start' }); await a.wait('room_start', m => m.t === 'room_start');
  const left = (id, n = 1) => b.wait('peer_left', () => b.of('peer_left').filter(m => m.id === id).length === n);
  a.ws.terminate(); await left(a.w.id); assert.equal((await rooms())[0].players, 1); assert.match(log(), /lost: Hawk/);
  const back = await join('Hawk', { pid: a.w.id, token: a.w.token }, RawSocket);
  assert.deepEqual([back.w.id, back.w.you.name, back.w.phase], [a.w.id, 'Hawk', 'playing']); await b.wait('peer_joined again', () => b.of('peer_joined').filter(m => m.player.id === a.w.id).length === 1);
  await until('the roster with both of them', () => roster(a.w.id)); assert.equal(roster(a.w.id).playing, true, 'still in the run, not a spectator');
  // the same if it is the client who gives a silent connection up
  back.ws.close(4000); await left(a.w.id, 2); const again = await join('Hawk', { pid: a.w.id, token: a.w.token }, RawSocket); assert.equal(again.w.id, a.w.id);
  // it breaks again, and a third archer comes into the full room: whoever is here goes before somebody who may come back
  again.ws.terminate(); await left(a.w.id, 3); const c = await join('Wolf'); assert.notEqual(c.w.id, a.w.id);
  const late = connect(port, { room: 'LOST', name: 'Hawk', pid: a.w.id, token: a.w.token }); assert.equal((await late.wait('error', m => m.t === 'error')).code, 'room_full'); late.ws.close();
  // a goodbye frees the place at once
  c.ws.close(); await left(c.w.id); const d = await join('Wolf', { pid: c.w.id, token: c.w.token }); assert.notEqual(d.w.id, c.w.id); await until('the roster with the new one', () => roster(d.w.id)); assert.equal(roster(d.w.id).playing, false);
  b.ws.close(); d.ws.close(); await until('closing the room', () => /room destroyed: LOST/.test(log())); assert.deepEqual(await rooms(), []);
});

test('the files of the game: compressed, asked for only once, and nothing from outside of public/', async t => {
  const { port } = await startServer(t), get = (path, headers = {}) => new Promise((resolve, reject) => http.get({ port, host: '127.0.0.1', path, headers }, res => { const L = []; res.on('data', d => L.push(d)); res.on('end', () => resolve({ status: res.statusCode, head: res.headers, body: Buffer.concat(L) })); }).on('error', reject));
  const plain = await get('/'), file = fs.readFileSync(path.join(PUBLIC, 'index.html')); assert.equal(plain.status, 200); assert.ok(plain.body.equals(file)); assert.equal(plain.head['content-encoding'], undefined);
  const zip = await get('/index.html', { 'accept-encoding': 'br, gzip' }); assert.equal(zip.head['content-encoding'], 'gzip'); assert.ok(zip.body.length < file.length / 2 && zlib.gunzipSync(zip.body).equals(file)); assert.equal(Number(zip.head['content-length']), zip.body.length);
  const same = await get('/', { 'if-none-match': zip.head.etag }); assert.deepEqual([same.status, same.body.length], [304, 0]);
  for (const p of ['/../server.js', '/..%2fserver.js', '/%2e%2e/server.js', '/net-client.js/../../server.js', '/nothing.js', '/%']) { const r = await get(p); assert.ok(r.status === 403 || r.status === 404, p + ': ' + r.status); assert.ok(!r.body.includes('WebSocketServer')); }
  assert.deepEqual(JSON.parse((await get('/healthz')).body).proto, PROTO); assert.match(JSON.parse((await get('/api/quickroom')).body).room, /^[A-Z2-9]{4}$/); assert.deepEqual(JSON.parse((await get('/api/rooms')).body), { rooms: [] });
});

test('the files with a hash in their name are kept by the browser, the page is asked for every time', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coop-public-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'mohas-roham.html'), '<span>BUILD 2026-01-02.3</span>'); fs.writeFileSync(path.join(dir, 'assets', 'well-abc.glb'), Buffer.alloc(3000, 7)); fs.writeFileSync(path.join(dir, 'assets', 'hit-abc.mp3'), 'x');
  const { port } = await startServer(t, { PUBLIC_DIR: dir }), head = async p => { const r = await fetch(`http://127.0.0.1:${port}${p}`); await r.arrayBuffer(); return [r.status, r.headers.get('content-type'), r.headers.get('cache-control')]; };
  assert.deepEqual(await head('/mohas-roham.html'), [200, 'text/html; charset=utf-8', 'no-cache']);
  assert.deepEqual(await head('/assets/well-abc.glb'), [200, 'model/gltf-binary', 'public, max-age=31536000, immutable']);
  assert.deepEqual(await head('/assets/hit-abc.mp3'), [200, 'audio/mpeg', 'public, max-age=31536000, immutable']);
  assert.deepEqual((await head('/assets/gone.mp3')).slice(0, 1), [404]);
  const a = connect(port, { name: 'Hawk' }); assert.equal((await a.wait('welcome', m => m.t === 'welcome')).build, 'BUILD 2026-01-02.3', 'a page left open over an update finds out by the label of the page that is served'); a.ws.close();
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
