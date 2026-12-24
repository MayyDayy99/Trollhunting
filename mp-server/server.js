// =============================================================================
//  Troll Hunting (Mohás Roham) — co-op server: transport, rooms and static files
// =============================================================================
//  One process serves the built game (public/) and a WebSocket on /ws. Up to four archers share a room. What happens in a room is
//  decided in sim.js (and the modules named there); this file connects sockets to rooms and runs the clock.
//
//  WHO DECIDES WHAT
//    client  where its archer stands and looks, when it shoots, what it sees its arrow hit
//    server  everything that counts: waves, trolls, damage, health, healing, elements, traps, runestones, the STORM meter, wolves.
//            It checks every claim of a client against the bow, the flight of the arrow and where the troll has been (combat.js).
//    Not checked: walls between archer and troll, hovering, the map of whoever presses START, and which troll has its hands full.
//
//  MESSAGES (JSON, one object per frame; `s` numbers the shots of a player)
//    client -> server
//      join          { room?, quick?, name, max?, pid?, token?, proto, touch?, pet? }   first message; pid + token reclaim the place of a lost connection
//      player_state  { pos, yaw, pitch, k (how far the bow is drawn, 0-1), el }         about 20 per second
//      arrow_fired   { s, from, dir, charge, perfect, el }
//      hit           { s, monsterId, zone: 'h' | 'b' | 'l' }        the arrow has struck a troll in the head, the body, the legs
//      trap          { s, k: 'pod' | 'log', i }                     ... a spore pod or the knot of a log trap
//      land          { s, x, y, z, g }                              ... the ground (g: 1) or something else; elemental arrows only
//      melee         { monsterId, head, el }
//      ult           { el }                                         the STORM; needs a full meter
//      pet           { do: 'send' (id) | 'call' | 'love' | 'help' } or { do: 'set', on, coat, name, lv }
//      start { map } · respawn · guard { id } · chat { text }
//    server -> client
//      hello · error { code, message } · peer_joined { player } · peer_left { id } · chat { id, name, text }
//      welcome       everything a new player needs: { proto, build, id, token, room, you, players, monsters, traps, plan, next, phase, ... }
//                    build: the label of the game page served here; a page with another one asks to be reloaded
//      room_state    who is in the room, and their wolves { phase, wave, players: [{ id, name, playing, pet }] }
//      room_start    everybody begins now (with `traps`, `plan`)
//      spawn_wave    { wave, toSpawn, main, lanes }                 plan { n, main, lanes }: where the next wave will come from
//      state         every tick: { wave, score, left, players, monsters, pets }; the short fields are explained in sim.js
//      monster_fx    { fx: [{ k, ... }] }, before the state of the same tick: hurt, kill, swing, warn (a troll aims there), shot (it is in the air),
//                    cast, wbolt, sbomb (it has landed), beam, mend, rock,
//                    reaction, chain, zone, split, orb, cleared, wit (what a troll does with its head), pet, pod, log, tar, rune, water, trapn
//      hit           what came of a blow { id, monsterId, s, dmg, killed, headshot, absorbed, blocked, reaction, score }
//      arrow_fired   the shot of a partner · player_down { id }
//    A page from before protocol 2 can still play: its claims without `s` are matched to its shots, its damage numbers are ignored.
// =============================================================================
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { PROTO } from '../src/shared/config.js';
import { makeGame, addPlayer, removePlayer, playerLost, playerBack, present, onMessage, step, stateMsg, welcomeMsg, rosterMsg } from './sim.js';
import { say, lost } from './combat.js';

// ---- Config (env-overridable) ----------------------------------------------
const PORT       = Number(process.env.PORT || 8080);
const HOST       = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = resolve(process.env.PUBLIC_DIR || join(dirname(fileURLToPath(import.meta.url)), 'public'));
const TICK_HZ    = Number(process.env.TICK_HZ || 20);
const INVITE_HOST = (process.env.HOST_IP || '').trim();   // LAN address for the invite links (nobody else can reach "localhost")
const MAX_PLAYERS = 4, MIN_PLAYERS = 2;

// ---- Flood guard -----------------------------------------------------------
// One runaway (or hostile) socket must not slow the server down for everybody. An honest client sends ~20 player_state frames plus
// its shots and hits per second, well under 50. Each socket therefore gets a token bucket: MSG_RATE messages per second on average,
// MSG_BURST at once (a short network stall delivers its backlog in one go). What does not fit is dropped; a socket that keeps
// flooding is closed.
const MSG_RATE        = Number(process.env.MSG_RATE || 80);
const MSG_BURST       = Number(process.env.MSG_BURST || 400);
const MSG_DROP_LIMIT  = 1000;                             // dropped messages, without a calm period in between
const MAX_CLIENTS     = Number(process.env.MAX_CLIENTS || 400);   // open sockets on this server
const DEBUG           = process.env.DEBUG === '1';         // logs why a claim of a client came to nothing
const JOIN_TIMEOUT_MS = 15000;                            // a socket that never joins a room is closed

const log = (...a) => console.log(`[${new Date().toISOString()}]`, ...a);
const now = () => performance.now() / 1000;               // the clock of the simulation, in seconds

// =============================================================================
//  STATIC FILES
// =============================================================================
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2',
};
const PACK = /^(text|application\/json|image\/svg|model\/)/;   // worth compressing
const files = new Map();                                  // path -> { tag, body, zip }: every file is read and compressed once
const ASSETS = join(PUBLIC_DIR, 'assets') + sep;          // code, models, pictures, sounds of the game: the name has a hash of the content in it, a browser may keep them for good

async function load(path, info) {
  const tag = `"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`, old = files.get(path);
  if (old && old.tag === tag) return old;
  const body = await readFile(path), type = MIME[extname(path).toLowerCase()] || 'application/octet-stream';
  const f = { tag, type, body, zip: PACK.test(type) && body.length > 1400 ? await promisify(gzip)(body, { level: 6 }) : null };
  files.set(path, f); if (path === GAME) build = labelOf(body); return f;
}
// "BUILD 2026-12-23.1": which build of the game is served. A page that was left open over an update finds out by this (welcome.build).
const GAME = join(PUBLIC_DIR, 'mohas-roham.html');
let build = '';
function labelOf(page) { const i = page.indexOf('BUILD 20'); return i < 0 ? '' : (/^BUILD [\d.-]+/.exec(page.toString('latin1', i, i + 24)) || [''])[0]; }
async function serveStatic(req, res) {
  try {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]), path = normalize(join(PUBLIC_DIR, urlPath === '/' || urlPath === '' ? '/index.html' : urlPath));
    if (!path.startsWith(PUBLIC_DIR + sep)) { res.writeHead(403).end('Forbidden'); return; }   // no way out of public/
    const info = await stat(path); if (info.isDirectory()) { res.writeHead(403).end('Forbidden'); return; }
    const f = await load(path, info), zip = f.zip && /\bgzip\b/.test(req.headers['accept-encoding'] || '') ? f.zip : null;
    const head = { ETag: f.tag, 'Cache-Control': path.startsWith(ASSETS) ? 'public, max-age=31536000, immutable' : 'no-cache', Vary: 'Accept-Encoding' };   // no-cache: ask every time, download only what has changed
    if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, head).end(); return; }
    const body = zip || f.body;
    res.writeHead(200, { ...head, 'Content-Type': f.type, 'Content-Length': body.length, ...(zip && { 'Content-Encoding': 'gzip' }) });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404 Not Found');
  }
}

// =============================================================================
//  ROOMS
// =============================================================================
const rooms = new Map();                                  // code -> room (makeGame in sim.js, plus `code` and `max`)
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no ambiguous characters
function makeRoomCode() {
  let code;
  do { code = ''; for (let i = 0; i < 4; i++) code += ROOM_ALPHABET[(Math.random() * ROOM_ALPHABET.length) | 0]; } while (rooms.has(code));
  return code;
}
function createRoom(code, max) {
  const room = Object.assign(makeGame(), { code, max: Math.min(Math.max(max | 0 || MAX_PLAYERS, MIN_PLAYERS), MAX_PLAYERS) });
  rooms.set(code, room); log(`room created: ${code} (max ${room.max})`); return room;
}
/** For the quick match: the fullest room that still has a place, so that people meet instead of everybody waiting alone. */
function openRoom() {
  let best = null, most = 0; for (const r of rooms.values()) { const n = present(r).length; if (n > most && n < r.max) { best = r; most = n; } }
  return best;
}

function send(ws, obj) { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj)); }
function broadcast(room, obj, except = null) {
  const data = JSON.stringify(obj);
  for (const p of room.players.values()) if (p.id !== except && p.ws.readyState === p.ws.OPEN) p.ws.send(data);
}
/** Delivers what the simulation has to say. */
function flush(room) {
  if (!room.out.length) return;
  for (const { msg, except } of room.out.splice(0)) { broadcast(room, msg, except); if (msg.t === 'spawn_wave' || msg.t === 'player_down') log(`room ${room.code}: ${msg.t} ${msg.wave ?? msg.id}`); }
}

// =============================================================================
//  CONNECTIONS
// =============================================================================
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

wss.on('connection', (ws) => {
  ws._player = null; ws._room = null; ws.isAlive = true;  // no player before a valid `join`
  ws._bucket = { tokens: MSG_BURST, at: performance.now(), dropped: 0 };
  ws.on('pong', () => { ws.isAlive = true; });
  const joinTimer = setTimeout(() => { if (!ws._player) ws.terminate(); }, JOIN_TIMEOUT_MS);
  send(ws, { t: 'hello', proto: PROTO, message: 'Troll Hunting co-op server. Send {t:"join"} to start.' });

  ws.on('message', (raw) => {
    if (!allowMessage(ws)) return;
    let msg; try { msg = JSON.parse(raw.toString()); } catch { return send(ws, { t: 'error', code: 'bad_json', message: 'Message must be JSON.' }); }
    if (!msg || typeof msg.t !== 'string') return send(ws, { t: 'error', code: 'bad_msg', message: 'Missing message type "t".' });
    handleMessage(ws, msg);
  });
  // 1006: it broke, 4000: the client heard nothing any more and tries again (net-client.js). A browser that leaves the page says goodbye (1001).
  ws.on('close', code => { clearTimeout(joinTimer); handleLeave(ws, code === 1006 || code === 4000); });
  ws.on('error', () => handleLeave(ws, true));
});

/** Flood guard: is there room for one more message from this socket? (checked before the message is even parsed) */
function allowMessage(ws) {
  const b = ws._bucket, t = performance.now();
  b.tokens = Math.min(MSG_BURST, b.tokens + (t - b.at) * MSG_RATE / 1000); b.at = t;
  if (b.tokens >= MSG_BURST - 1) b.dropped = 0;           // it has calmed down
  if (b.tokens >= 1) { b.tokens -= 1; return true; }
  if (++b.dropped === MSG_DROP_LIMIT) {
    log(`flood: closing ${ws._player ? `${ws._player.name} (${ws._player.id})` : 'a socket without a player'}`);
    handleLeave(ws);                                      // no place is kept for this one
    ws.terminate();                                       // not close(): that would keep reading until the other side agrees
  }
  return false;
}

function handleMessage(ws, msg) {
  if (msg.t === 'join') return handleJoin(ws, msg);
  const p = ws._player, room = ws._room;
  if (!p || !room) return send(ws, { t: 'error', code: 'not_joined', message: 'Send {t:"join"} first.' });
  if (msg.t === 'chat') { const text = String(msg.text || '').slice(0, 280); if (text) broadcast(room, { t: 'chat', id: p.id, name: p.name, text }); return; }
  const why = onMessage(room, p, msg, now());             // null, or why nothing came of it: a late claim, a cheat, or a stale page
  if (DEBUG && why) log(`room ${room.code}: ${p.name}: ${msg.t} refused: ${why}`);
  if (why === 'unknown') send(ws, { t: 'error', code: 'unknown_type', message: `Unknown message type: ${msg.t}` });
  else if (!why && msg.t === 'start') log(`room ${room.code}: started by ${p.name}, ${room.players.size} players`);
  flush(room);
}

function handleJoin(ws, msg) {
  if (ws._player) return send(ws, { t: 'error', code: 'already_joined', message: 'You already joined a room.' });
  const given = String(msg.name || 'Archer').slice(0, 24), pid = typeof msg.pid === 'string' ? msg.pid.slice(0, 64) : null;
  // a code: that room (created if there is none) · quick: one with a free place · neither: a new one
  let code = (typeof msg.room === 'string' ? msg.room : '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const room = code ? rooms.get(code) || createRoom(code, msg.max) : ((msg.quick === true || msg.quick === 1 || msg.quick === 'true') && openRoom()) || createRoom(makeRoomCode(), msg.max);
  code = room.code;

  // Somebody whose connection was lost gets their place back: the id is only a hint, the secret token proves it.
  let p = pid ? room.players.get(pid) : null; if (p && msg.token !== p.token) p = null;
  // two hunters with the same (random) name: the second one gets a number
  let name = given; for (let n = 2; present(room).some(q => q !== p && q.name === name); n++) name = `${given.slice(0, 21)} ${n}`;
  if (p) {
    const old = p.ws, was = lost(p);
    if (old && old !== ws) { old._player = null; old._room = null; old.terminate(); }   // without handleLeave: the player stays
    p.ws = ws; p.name = name; playerBack(room, p);
    log(`rejoin: ${name} (${p.id}) -> room ${code} [${room.players.size}/${room.max}]`);
    if (was) say(room, { t: 'peer_joined', player: { id: p.id, name } }, p.id);
  } else {
    if (room.players.size >= room.max) {   // somebody who is here goes before somebody who may come back
      const free = [...room.players.values()].find(lost); if (!free) return send(ws, { t: 'error', code: 'room_full', message: `Room ${code} is full (${room.max}).` });
      removePlayer(room, free);
    }
    room.now = Math.max(room.now, now());
    p = addPlayer(room, { id: crypto.randomUUID(), token: crypto.randomUUID(), name, ws, pet: msg.pet, touch: msg.touch === true });
    log(`join: ${name} (${p.id}) -> room ${code} [${room.players.size}/${room.max}]`);
    say(room, { t: 'peer_joined', player: { id: p.id, name } }, p.id);
  }
  ws._player = p; ws._room = room;
  send(ws, { ...welcomeMsg(room, p), build, token: p.token, room: code, host: INVITE_HOST, max: room.max, tickHz: TICK_HZ });
  say(room, rosterMsg(room)); flush(room);
}

/** `broke`: the connection did. In the middle of a run the place is kept for a while then, whoever closes the page is gone at once. */
function handleLeave(ws, broke = false) {
  const p = ws._player, room = ws._room; ws._player = null; ws._room = null;
  if (!p || !room) return;
  const kept = broke && playerLost(room, p); if (!kept) removePlayer(room, p);
  log(`${kept ? 'lost' : 'leave'}: ${p.name} (${p.id}) <- room ${room.code} [${room.players.size}/${room.max}]`);
  if (!room.players.size) { rooms.delete(room.code); log(`room destroyed: ${room.code}`); return; }
  say(room, { t: 'peer_left', id: p.id }); say(room, rosterMsg(room)); flush(room);
}

// =============================================================================
//  THE CLOCK
// =============================================================================
let last = now();
const tickTimer = setInterval(() => {
  const t = now(), dt = Math.min(0.15, t - last); last = t;
  for (const room of rooms.values()) {
    const n = room.players.size;
    try { step(room, dt, t); } catch (e) { log(`room ${room.code}: error in the simulation`, e); }   // one broken room must not stop the others
    if (room.players.size < n) log(`room ${room.code}: ${n - room.players.size} lost player(s) did not come back [${room.players.size}/${room.max}]`);
    if (!room.players.size) { rooms.delete(room.code); log(`room destroyed: ${room.code}`); continue; }
    // effects first: a dying troll is shown dying before the state without it arrives
    if (room.fx.length) broadcast(room, { t: 'monster_fx', fx: room.fx.splice(0) });
    flush(room); broadcast(room, stateMsg(room));
  }
}, Math.round(1000 / TICK_HZ));

// Sockets that no longer answer are closed.
const heartbeatTimer = setInterval(() => {
  for (const ws of wss.clients) { if (ws.isAlive === false) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); }
}, 30000);

// =============================================================================
//  HTTP
// =============================================================================
const server = http.createServer((req, res) => {
  const path = (req.url || '').split('?')[0];
  const json = obj => res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }).end(JSON.stringify(obj));
  if (path === '/api/host') return json({ host: INVITE_HOST });
  // The lobby asks for a room before it opens the game, so that the player sees the code and can share it. A room without players is
  // not created for this, `join` does that.
  if (path === '/api/quickroom') { const r = openRoom(); return json({ room: r ? r.code : makeRoomCode(), host: INVITE_HOST, players: r ? present(r).length : 0, max: r ? r.max : MAX_PLAYERS }); }
  if (path === '/api/rooms') return json({ rooms: [...rooms.values()].map(r => ({ code: r.code, players: present(r).length, max: r.max, phase: r.phase, wave: r.wave })).filter(r => r.players > 0).sort((a, b) => b.players - a.players) });
  if (path === '/healthz') return json({ ok: true, proto: PROTO, rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + present(r).length, 0), uptime: process.uptime() });
  serveStatic(req, res);
});

server.on('upgrade', (req, socket, head) => {
  if ((req.url || '').split('?')[0] !== '/ws') { socket.destroy(); return; }
  if (wss.clients.size >= MAX_CLIENTS) { socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n'); return; }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

stat(GAME).then(info => load(GAME, info)).catch(() => log('mohas-roham.html is missing from public/: run `npm run build:mp` in the root of the repository'));   // ready before the first player comes

server.listen(PORT, HOST, () => {
  log(`HTTP + WS listening on http://${HOST}:${PORT}  (ws path: /ws, tick ${TICK_HZ}Hz, protocol ${PROTO})`);
  log(`Static root: ${PUBLIC_DIR}`);
});

// So that `docker compose down` does not have to wait.
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => {
  log(`${sig} received, shutting down.`); clearInterval(tickTimer); clearInterval(heartbeatTimer);
  for (const ws of wss.clients) ws.close(1001);
  wss.close(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref();
});
