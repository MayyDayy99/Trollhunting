// =============================================================================
//  Troll Hunting — CO-OP MULTIPLAYER SERVER
// =============================================================================
//
//  WHAT THIS IS
//  ------------
//  Turns the single-file archery game "Troll Hunting" (first-person bow vs.
//  waves of mossy trolls) into a 2–4 player CO-OP wave-survival experience:
//  several archers share ONE arena and fight the SAME wave together.
//
//  This file boots, serves the game's static files over HTTP, accepts WebSocket
//  connections, runs a room/lobby manager (create/join/leave by room code),
//  and on a fixed tick (~20 Hz) simulates the waves, the trolls and their
//  attacks (nav.js: how they get around the map) and broadcasts the result.
//
//  Single-player is untouched: the original mohas-roham.html still runs 100%
//  offline. Multiplayer is strictly OPT-IN (see net-client.js / INTEGRATION.md).
//
//
//  AUTHORITY MODEL  (read this before extending)
//  ---------------------------------------------
//  Hybrid, leaning server-authoritative for the *shared* world, client-owned
//  for *local feel*:
//
//    SERVER AUTHORITATIVE (the single source of truth, anti-cheat surface):
//      - Wave lifecycle: which wave, when it starts, how many monsters.
//      - Monster spawns: ids, spawn positions, hp, speed (server rolls them).
//      - Scoring: kills are confirmed and scored by the server.
//      - Player liveness within a room (down/revive/room game-over).
//
//    CLIENT OWNED (sent up, lightly validated, relayed to peers):
//      - Each player's own transform (pos / yaw / pitch) and hp readout.
//      - Each player's shots (arrow_fired) — fired locally for 0-latency feel.
//
//    HIT RESOLUTION (start client-told, harden later):
//      - Clients report `hit` (which monster, headshot?, claimed damage).
//      - Server validates *lightly* now (monster exists, damage within sane
//        bounds) and applies damage / awards score. TODO: re-simulate the ray
//        server-side for real anti-cheat.
//
//  Rationale: a co-op PvE game has low cheating incentive, so we optimise for
//  responsiveness (clients own their transform + shots) while keeping the parts
//  that MUST agree — waves, spawns, score — on the server so every archer sees
//  the same battle.
//
//
//  MESSAGE PROTOCOL  (JSON over WebSocket; every frame = { "t": <type>, ... })
//  --------------------------------------------------------------------------
//  Direction key:  C->S = client to server,  S->C = server to client.
//
//   C->S  join          { t:"join", room?:"ABCD", name?:"...", max?:4 }
//                         - room omitted  => server creates a fresh room.
//                         - room given    => join it (created if absent).
//   S->C  welcome        { t:"welcome", id, room, you:{...}, players:[...],
//                          wave, max, authority:"server-coop" }
//   S->C  peer_joined    { t:"peer_joined", player:{ id, name } }
//   S->C  peer_left      { t:"peer_left", id }
//
//   C->S  player_state   { t:"player_state", pos:{x,y,z}, yaw, pitch, hp, alive }
//   S->C  player_state   (relayed, server stamps `id`) — peer transforms.
//
//   C->S  start          { t:"start", map?:[...] }  — anyone in the waiting room.
//                          - map: the shapes that are solid for trolls (nav.js);
//                            left out by old clients => trolls ignore obstacles.
//   C->S  guard          { t:"guard", id } — this troll throws no rocks (its hands
//                          are full); every client says the same.
//   S->C  spawn_wave     { t:"spawn_wave", wave, toSpawn }      (server-auth)
//   S->C  monster_fx     { t:"monster_fx", fx:[ {k,...} ] } — what the trolls do;
//                          the damage is the server's, the client only plays it.
//                          swing {id,dur} strike lands in dur s · warn {id,x,y,z,dur}
//                          a shot is aimed there · cast/wbolt/sbomb/beam it fires ·
//                          rock {id,to,dur} thrown at a player on a deck ·
//                          hurt {p,x,z,kb?} player p was hit from there · elements:
//                          reaction, chain, zone, kill, split.
//
//   C->S  arrow_fired    { t:"arrow_fired", from:{x,y,z}, dir:{x,y,z}, power }
//   S->C  arrow_fired    (relayed, server stamps `id`) — render peer arrows.
//
//   C->S  hit            { t:"hit", monsterId, headshot:bool, dmg }
//   S->C  hit            { t:"hit", id(shooter), monsterId, headshot, dmg,
//                          killed:bool, score } — server-confirmed.
//
//   S->C  player_down    { t:"player_down", id }                (server-auth)
//   C->S  / S->C  chat   { t:"chat", id?, name?, text }
//
//   S->C  state          { t:"state", tick, wave, score, players:[...],
//                          monsters:[...] } — the ~20 Hz heartbeat/state frame.
//   S->C  error          { t:"error", code, message }
//
//
//  TRANSPORT / SECURITY NOTE
//  -------------------------
//  This game uses NO camera, so the getUserMedia secure-context requirement
//  (which forced HTTPS in the sibling "sword-duel" project) does NOT apply.
//    - ws:// works fine on http://localhost for development.
//    - For cross-origin / LAN / production use wss:// behind a TLS terminator
//      (nginx / Caddy / a cloud LB). Browsers also block ws:// from an https://
//      page (mixed content), so match schemes.
// =============================================================================

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { WebSocketServer } from 'ws';
// Gameplay numbers shared with the browser game (one source of truth, no hand-mirroring).
import { R_CAVE, CAVE_ANGS, EL_NULL_CHANCE, STATUS, TROLL_BASE } from '../src/shared/config.js';
import { readMap, walk, settle, sees } from './nav.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ---- Config (env-overridable) ----------------------------------------------
const PORT       = Number(process.env.PORT || 8080);
const HOST       = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = resolve(__dirname, 'public');
const TICK_HZ    = Number(process.env.TICK_HZ || 20);   // server tick rate
const INVITE_HOST = (process.env.HOST_IP || '').trim(); // LAN IP a megosztható meghívó-linkekhez (a localhost más gépről nem elérhető)
const MAX_PLAYERS_DEFAULT = 4;
const MAX_PLAYERS_CAP     = 4;                            // co-op hard cap
const MIN_PLAYERS         = 2;                            // co-op design minimum

// ---- Flood guard -----------------------------------------------------------
// Everything a client sends is relayed to its room or touches the simulation, so one runaway (or hostile) socket could
// slow the server down for everybody. An honest client sends ~20 player_state frames plus its shots and hits per second,
// well under 50. Each socket therefore gets a token bucket: MSG_RATE messages per second on average, MSG_BURST at once
// (a short network stall delivers its backlog in one go). What does not fit is dropped; a socket that keeps flooding is closed.
const MSG_RATE        = Number(process.env.MSG_RATE || 80);
const MSG_BURST       = Number(process.env.MSG_BURST || 400);
const MSG_DROP_LIMIT  = 1000;                             // dropped messages, without a calm period in between
const MAX_CLIENTS     = Number(process.env.MAX_CLIENTS || 400);   // open sockets on this server
const JOIN_TIMEOUT_MS = 15000;                            // a socket that never joins a room is closed

// ---- Gameplay tuning (server-authoritative monster sim) --------------------
// Mirrors the single-player pacing in mohas-roham.html so co-op feels the same.
const SPAWN_R       = 26;     // (legacy ring radius — radar/scale reference; spawns now come from caves)
const GROUND_Y      = 0;      // monsters live on the ground plane (player y=1.7)
// FÁZIS 5: barlang-spawnpontok — UGYANAZOK a pozíciók mint a kliens CAVES (R_CAVE + CAVE_ANGS: src/shared/config.js)
const SERVER_CAVES  = CAVE_ANGS.map(a => ({ x: Math.cos(a) * R_CAVE, z: Math.sin(a) * R_CAVE }));
const MELEE_RANGE   = 2.2;    // horizontal (x,z) distance at which a troll bites
// A bite is announced (`swing`) `wind` seconds before it lands: the client plays the troll's own strike so that the weapon
// arrives exactly then, and whoever steps out of reach in time is not hit. During the follow-through (`rest`) the troll
// stands still. dmg / cd is the damage per second the instant bites used to do (8 hp/s, scouts 13).
const SWING_S       = { grunt: { wind: 0.45, rest: 0.40, cd: 1.5, dmg: 12 }, brute: { wind: 0.50, rest: 0.60, cd: 2.0, dmg: 16, kb: 3.2 },
                        scout: { wind: 0.30, rest: 0.20, cd: 0.6, dmg: 8 }, shard: { wind: 0.30, rest: 0.15, cd: 1.0, dmg: 8 }, wisp: { wind: 0.40, rest: 0.20, cd: 1.0, dmg: 8 } };
const EYE           = 1.7;    // the player's pos.y is the eye height above the feet
const HIGH          = 2.4;    // feet above this are out of reach from the ground (decks, bridges)
// Players who camp on a deck get rocks thrown at them, like in single-player (src/game/17-level-tactics.js: siege).
// `pose` is the whole throwing move on the client, the rock leaves the hand after `wind` seconds.
const ROCK_S        = { after: 3.5, near: 6.5, far: 13, pose: 1.5, wind: 1.02, speed: 12.5, hitR: 1.3, dmg0: 6, dmgWave: 0.35, who: { grunt: 1, brute: 1.35, scout: 0.7 } };
const INTERMISSION  = 3.0;    // seconds of calm between cleared wave and next
// 6 troll types must match the client's TROLL_TYPES keys (mohas-roham.html).
const TROLL_TYPES   = ['grunt', 'scout', 'brute', 'shaman', 'spitter', 'wisp', 'shard'];   // 'shard' csak osztódásból (nem a rollTrollType táblából)
// Per-type stat multipliers: scaleMul / hpMul / speedMul come from the shared table (src/shared/config.js),
// so a brute is tanky and a scout/wisp is fast in co-op too.
// speedCap is still server-local: the client's caps are ~25% higher (retuned later) — see the PR notes.
const SERVER_SPEED_CAP = { grunt:4.5, scout:9.0, brute:2.2, shaman:3.6, spitter:2.8, wisp:4.5, shard:3.6 };
const TYPE_STATS = Object.fromEntries(Object.entries(TROLL_BASE).map(([type, b]) =>
  [type, { scaleMul: b.scaleMul, hpMul: b.hpMul, speedMul: b.speedMul, speedCap: SERVER_SPEED_CAP[type] }]));
let   monsterSeq    = 0;      // process-wide monotonic monster id source

// ELEM (co-op, server-authoritative): STATUS + resist + innate element are the client's own numbers (src/shared/config.js)
const EL_STATUS = { fire:'fire', ice:'ice', poison:'poison', lightning:'lightning' };   // base -> no status
const STATUS_CFG_S = STATUS;
const RESIST_S = Object.fromEntries(Object.entries(TROLL_BASE).map(([type, b]) => [type, b.resist]));
// INNATE elem típusonként (különben a co-op trollok rossz elemre reagálnának)
const INNATE_EL = Object.fromEntries(Object.entries(TROLL_BASE).map(([type, b]) => [type, b.el]));
// RANDOM ELEM: spawnonként sorsolt innate elem a TÍPUSTÓL FÜGGETLENÜL (kliens-tükör). Lidérc=jég identitás; sámán/szilánk semleges.
// EL_NULL_CHANCE: src/shared/config.js
function rollMonsterElS(type){ return Math.random()<EL_NULL_CHANCE ? null : ['fire','ice','poison','lightning'][(Math.random()*4)|0]; }   // MIRROR: teljesen random elem minden típusra
// SÁMÁN képesség-konfig (a kliens TROLL_TYPES.shaman számaival EGYEZŐ): távoli arkán lövedék + közeli gyengítő-nyaláb
// FIX (co-op „valami távolról sebez" ellen): a ranged támadások KÖZELEBBRŐL jönnek + TELEGRÁF + windup alatt BEFAGYASZTOTT célpont -> el lehet lépni (mint SP-ben a repülő lövedék).
const SHAMAN_S = { castRange:12.0, castMax:15.0, castWind:1.1, castBlast:2.6, castCd:3.2, castDmg0:8, beamNear:5.0, beamDrop:5.5, beamDps:6.0, beamTickHz:4, witherDur:1.2, healCd:4.0, healRadius:7.0, healAmt:18 };   // castMax 22->15 (ne "negyed pályáról" lőjön); castBlast=dodge-sugár
// FEJLESZTÉS (co-op mirror): a kliens TROLL_TYPES.wisp / .spitter számaival KELL egyezniük
const WISP_S    = { bandMin:6.0, bandMax:13.0, castWind:0.8, castBlast:2.4, castCd:2.4, castDmg0:8, auraR:3.0, auraSpd:1.25, auraDmg:1.35 };   // bandMax 18->13; castWind 0.6->0.8 (kerülhető)
const SPITTER_S = { bandMin:8.0, bandMax:13.0, castWind:0.7, landR:1.4, rangedCd:2.6, dmg0:10 };   // bandMax 17->13; ÚJ castWind windup + landR landolás-dodge-sugár

// =============================================================================
//  STATIC FILE HANDLER  (hand-rolled — keeps deps to just `ws`)
// =============================================================================
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.mjs':  'text/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.map':  'application/json; charset=utf-8',
};

async function serveStatic(req, res) {
  try {
    // Map URL -> path under PUBLIC_DIR, default to index.html.
    let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/' || urlPath === '') urlPath = '/index.html';

    // Path-traversal guard: resolved path must stay inside PUBLIC_DIR.
    const filePath = normalize(join(PUBLIC_DIR, urlPath));
    if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    const info = await stat(filePath);
    if (info.isDirectory()) { res.writeHead(403).end('Forbidden'); return; }

    const body = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
  }
}

// =============================================================================
//  ROOM / LOBBY MANAGER
// =============================================================================
/**
 * @typedef {Object} Player
 * @property {string}  id
 * @property {string}  name
 * @property {import('ws').WebSocket} ws
 * @property {{x:number,y:number,z:number}} pos
 * @property {number}  yaw
 * @property {number}  pitch
 * @property {number}  hp
 * @property {boolean} alive
 * @property {number}  lastSeen   epoch ms of last message (for timeout sweeps)
 */

/**
 * @typedef {Object} Room
 * @property {string} code
 * @property {number} max
 * @property {Map<string, Player>} players
 * @property {number} tick
 * @property {number} wave
 * @property {number} score        shared co-op score
 * @property {Array}  monsters      server-auth monster list
 * @property {number} waveToSpawn   monsters left to spawn this wave
 * @property {Object|null} map      what is solid for trolls (nav.js readMap); null: an older client started, they walk straight
 * @property {Array}  rocks         thrown rocks on their way to a player on a deck
 */

/** @type {Map<string, Room>} code -> Room */
const rooms = new Map();

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no ambiguous chars
function makeRoomCode() {
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_ALPHABET[(Math.random() * ROOM_ALPHABET.length) | 0];
    }
  } while (rooms.has(code));
  return code;
}

// Pick a room for QUICK-MATCH: the "most-full but still joinable" open room
// (has at least one player AND a free slot), so quick-matchers pile into the
// same arena instead of each spawning a lonely room. If none qualifies, mint a
// fresh room and return it. `max` only influences the freshly-created room.
function pickQuickRoom(max) {
  let best = null;
  for (const room of rooms.values()) {
    const n = room.players.size;
    if (n <= 0 || n >= room.max) continue;        // empty or full -> skip
    if (!best || n > best.players.size) best = room; // prefer the fullest joinable
  }
  if (best) return best;
  const code = makeRoomCode();
  return createRoom(code, max);
}

// Transport-free, client-safe view of a monster for the `state` frame. Drops
// server-internal sim fields (meleeCd) the client never needs.
function monsterView(m) {
  return { id: m.id, type: m.type, seed: m.seed, pos: m.pos, hp: m.hp, maxHp: m.maxHp, speed: m.speed, scale: m.scale, el: m.el||null,
    st: m.statusEl ? { e:m.statusEl, s:m.statusStacks, f:(m.frozenSolid>0?1:0), w:(m.wet>0?1:0) } : null };  // ELEM: kliens-vizuál (aura/szem-tint/jégburok)
}

let idCounterFallback = 0;
function makeId() {
  // crypto.randomUUID is available in Node 22; fall back just in case.
  try { return crypto.randomUUID(); }
  catch { return 'p' + (Date.now().toString(36)) + (idCounterFallback++); }
}

function createRoom(code, max) {
  /** @type {Room} */
  const room = {
    code,
    max: Math.min(Math.max(max | 0 || MAX_PLAYERS_DEFAULT, MIN_PLAYERS), MAX_PLAYERS_CAP),
    players: new Map(),
    tick: 0,
    wave: 0,
    score: 0,
    monsters: [],
    zones: [],        // ELEM: szerver-oldali talaj-zónák (gáz/tűz DoT) — szerver-belső, NEM megy a wire-re (a kliens az elFx {k:'zone'} eseményből rajzol)
    waveToSpawn: 0,   // monsters still queued to trickle in this wave
    spawnTimer: 0,    // seconds until the next queued monster appears
    waveTimer: 0,     // intermission countdown between cleared waves
    intermission: false,
    phase: 'lobby',   // FEJLESZTÉS: 'lobby' (pre-game várószoba) | 'playing' (szinkron futam él)
    map: null,        // what trolls cannot walk or see through (nav.js), sent by the client that pressed START
    rocks: [],        // rocks on their way to a player on a deck
    rockCd: 0,        // seconds until the next rock may be thrown in this room
  };
  rooms.set(code, room);
  log(`room created: ${code} (max ${room.max})`);
  return room;
}

function destroyRoom(room) {
  rooms.delete(room.code);
  log(`room destroyed: ${room.code}`);
}

/** Public, transport-free view of a player (safe to JSON.stringify). */
function playerView(p) {
  return { id: p.id, name: p.name, pos: p.pos, yaw: p.yaw, pitch: p.pitch, hp: p.hp, alive: p.alive, witherT: p.witherT||0 };
}
// FEJLESZTÉS: várószoba-roster + fázis (a kliens overlay rajzolja); broadcast join/leave/start/idle-kor
function roomStateMsg(room){ return { t:'room_state', room:room.code, phase:room.phase, max:room.max, wave:room.wave,
  players:[...room.players.values()].map(p=>({ id:p.id, name:p.name, playing:!!p.playing })) }; }
function broadcastRoomState(room){ broadcast(room, roomStateMsg(room)); }

/** Send a JSON message to one socket (guarded against dead sockets). */
function send(ws, obj) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

/** Broadcast to everyone in a room, optionally excluding one player id. */
function broadcast(room, obj, exceptId = null) {
  const data = JSON.stringify(obj);
  for (const p of room.players.values()) {
    if (p.id === exceptId) continue;
    if (p.ws.readyState === p.ws.OPEN) p.ws.send(data);
  }
}

// =============================================================================
//  CONNECTION + MESSAGE HANDLING
// =============================================================================
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 }); // cap inbound frame size (basic DoS guard)

wss.on('connection', (ws) => {
  // A socket has no player/room until it sends a valid `join`.
  ws._player = null;
  ws._room = null;
  ws.isAlive = true;
  ws._bucket = { tokens: MSG_BURST, at: performance.now(), dropped: 0 };
  ws.on('pong', () => { ws.isAlive = true; });
  const joinTimer = setTimeout(() => { if (!ws._player) ws.terminate(); }, JOIN_TIMEOUT_MS);

  send(ws, { t: 'hello', message: 'Troll Hunting co-op server. Send {t:"join"} to start.' });

  ws.on('message', (raw) => {
    if (!allowMessage(ws)) return;
    let msg;
    try { msg = JSON.parse(raw.toString()); }
    catch { return send(ws, { t: 'error', code: 'bad_json', message: 'Message must be JSON.' }); }
    if (!msg || typeof msg.t !== 'string') {
      return send(ws, { t: 'error', code: 'bad_msg', message: 'Missing message type "t".' });
    }
    handleMessage(ws, msg);
  });

  ws.on('close', () => { clearTimeout(joinTimer); handleLeave(ws); });
  ws.on('error', () => handleLeave(ws));
});

/** Flood guard: is there room for one more message from this socket? (checked before the message is even parsed) */
function allowMessage(ws) {
  const b = ws._bucket, now = performance.now();
  b.tokens = Math.min(MSG_BURST, b.tokens + (now - b.at) * MSG_RATE / 1000);
  b.at = now;
  if (b.tokens >= MSG_BURST - 1) b.dropped = 0;   // it has calmed down
  if (b.tokens >= 1) { b.tokens -= 1; return true; }
  b.dropped += 1;
  if (b.dropped === MSG_DROP_LIMIT) {
    log(`flood: closing ${ws._player ? `${ws._player.name} (${ws._player.id})` : 'a socket without a player'}`);
    ws.terminate();   // not close(): that would keep reading until the other side agrees
  }
  return false;
}

function handleMessage(ws, msg) {
  // `join` is the only message allowed before a player exists.
  if (msg.t === 'join') return handleJoin(ws, msg);

  const player = ws._player;
  const room = ws._room;
  if (!player || !room) {
    return send(ws, { t: 'error', code: 'not_joined', message: 'Send {t:"join"} first.' });
  }
  player.lastSeen = Date.now();

  switch (msg.t) {
    // ---- CLIENT-OWNED: own transform, relayed to peers --------------------
    case 'player_state': {
      if (msg.pos && Number.isFinite(+msg.pos.x) && Number.isFinite(+msg.pos.y) && Number.isFinite(+msg.pos.z)) {
        player.pos = { x: +msg.pos.x, y: +msg.pos.y, z: +msg.pos.z };
      }
      if (Number.isFinite(+msg.yaw))   player.yaw = +msg.yaw;
      if (Number.isFinite(+msg.pitch)) player.pitch = +msg.pitch;
      // HP is FULLY server-authoritative (monster melee/ranged dmg + the orb 'heal' message). The client never reports hp,
      // and we must NOT let a stale client hp here undo a server-side heal (that was the "potion subtracts HP" bug). Ignore msg.hp.
      // alive is SERVER-authoritative (melee death + rejoin/respawn revive); ignore client msg.alive.
      // Relay immediately for snappy peer movement (also folded into `state`).
      broadcast(room, { t: 'player_state', id: player.id, pos: player.pos,
                        yaw: player.yaw, pitch: player.pitch, hp: player.hp,
                        alive: player.alive }, player.id);
      break;
    }

    // ---- CLIENT-OWNED: shots, relayed so peers can render arrows ----------
    case 'arrow_fired': {
      const vec = (o) => (o && Number.isFinite(+o.x) && Number.isFinite(+o.y) && Number.isFinite(+o.z)) ? { x: +o.x, y: +o.y, z: +o.z } : null;
      const from = vec(msg.from), dir = vec(msg.dir);
      if (!from || !dir) break; // drop malformed/NaN shots instead of amplifying them to peers
      broadcast(room, {
        t: 'arrow_fired', id: player.id,
        from, dir, power: clamp(+msg.power || 0, 0, 1),
        el: (typeof msg.el === 'string' && (EL_STATUS[msg.el] || msg.el === 'base')) ? msg.el : 'base',
        charge: clamp(+msg.charge || 0, 0, 1),
      }, player.id);
      break;
    }

    // ---- HIT: client-reported, server lightly validates + scores ---------
    case 'hit': {
      if (!player.alive || player.hp <= 0) break; // a downed player can't deal damage or farm score
      // TODO(netcode): re-simulate the ray server-side for real anti-cheat.
      // For now: confirm the monster exists, clamp damage, apply, award score.
      const mid = msg.monsterId;
      const m = room.monsters.find((x) => x.id === mid);
      if (!m) {
        // Already dead (or never existed): relay the visual so peers see the impact spark.
        broadcast(room, { t: 'hit', id: player.id, monsterId: mid,
                          headshot: !!msg.headshot, dmg: 0, killed: false,
                          score: room.score }, null);
        break;
      }
      const dmgBase = clamp(+msg.dmg || 0, 0, 999);
      const headshot = !!msg.headshot;
      const el = (typeof msg.el === 'string' && EL_STATUS[msg.el]) ? msg.el : 'base';
      const charge = clamp(+msg.charge || 0, 0, 1);
      const elMul = clamp(+msg.mul || 1, 0, 1);   // elemi-hatás szorzó (nyíl=1, közelharc=0.25): a FIZIKAI sebzés teljes, az ELEMI negyed
      const elDmg = dmgBase * elMul;
      const rz = (m.resist && m.resist[el]) ? m.resist[el] : 1;
      let reaction = null, absorbed = false;
      if (el !== 'base' && m.el && m.el === el) {   // ROSSZ-ELEM BÜNTETÉS (server-authoritative): a troll SAJÁT (innate) elemével lőve ELNYELI -> heal, nincs sebzés/reakció/státusz
        absorbed = true;
        const wouldBe = dmgBase * (m.frozenSolid > 0 ? 1.5 : 1) * rz;
        const heal = Math.min(wouldBe * 0.20, (m.maxHp || m.hp) - m.hp);   // HEAL_FRAC=0.20 (== kliens)
        if (heal > 0) m.hp = Math.min(m.maxHp || m.hp, m.hp + heal);
        elFx(room, { k:'reaction', kind:'absorb', el, x:m.pos.x, z:m.pos.z });
      } else {
        m.hp -= dmgBase * (m.frozenSolid > 0 ? 1.5 : 1) * rz;   // ELEM: brittle (fagyott +50%) + per-troll resist — FIZIKAI: teljes dmgBase
        if (el !== 'base') {
          const now = Date.now() / 1000, onCd = (now - (m.lastReactT || -999)) < 0.45;
          let rid = onCd ? null : resolveReactionS(el, m);
          if (rid) { const innateOnly = reactionFromInnateOnlyS(el, m); if (innateOnly && (now - (m.lastInnateReactT || -999)) < 2.5) rid = null; else if (innateOnly) m.lastInnateReactT = now; }   // PARITY-KRITIKUS: innate-only reakció 2.5s hűtésen -> elnyomva, esik az alap-mechanikára (kliens-tükör)
          if (rid) { m.lastReactT = now; reaction = rid; const skip = applyReactionS(rid, room, m, elDmg, charge); if (!skip) applyServerStatus(m, el, charge); }
          else {   // base per-element mechanic + becsapódási splash (CSAK reakció nélkül)
            elementalSplashS(room, m, el, elDmg, charge, headshot);   // EGYETLEN splash-hívás (a régi bespoke tűz-ág megszűnt -> nincs dupla)
            if (el === 'lightning') chainLightningS(room, m, elDmg);
            else if (el === 'poison') { elFx(room, { k: 'zone', kind: 'gas', x: m.pos.x, z: m.pos.z }); room.zones.push({ kind:'gas', x:m.pos.x, z:m.pos.z, life:4.5, tick:0.5 }); }   // a splash MELLETT talaj-gáz DoT
            applyServerStatus(m, el, charge);
          }
        }
      }
      let killed = false;
      if (!absorbed && m.hp <= 0) { killed = true; room.monsters = room.monsters.filter((x) => x.id !== mid); room.score += headshot ? 150 : 100; elFx(room, { k:'kill', id:mid, el:(m.statusEl||el), x:m.pos.x, z:m.pos.z }); splitBruteS(room, m); }   // arrow-halál: a brute itt esik szét (a 150/el pontozás+FX megmarad, nincs regresszió)
      reapDead(room);   // reaction/chain neighbours that dropped to 0
      broadcast(room, { t: 'hit', id: player.id, monsterId: mid, headshot,
                        dmg: absorbed ? 0 : dmgBase, killed, score: room.score, el, reaction, reactPos: { x: m.pos.x, z: m.pos.z }, absorbed }, null);
      break;
    }

    // ---- RESPAWN: client clicked Start/Restart -> become an ACTIVE player (server owns liveness) ----
    case 'start': {
      // SZINKRON START: a várószobában BÁRKI elindíthatja -> mindenki egyszerre élesedik. Guard ELŐL = idempotens (két START egy tick-ben / mid-run nyomás = no-op, nem törli a hullámot).
      if (room.phase === 'playing') break;
      room.phase = 'playing';
      room.map = readMap(msg.map) || room.map;
      for (const p of room.players.values()) { p.playing = true; p.hp = 100; p.alive = true; p.witherT = 0; }
      room.wave = 0; room.monsters = []; room.waveToSpawn = 0; room.spawnTimer = 0; room.intermission = false; room.waveTimer = 0; room.zones = []; room.rocks = []; room.score = 0;
      startWave(room, 1);                                            // wave=1 + spawn_wave broadcast
      broadcast(room, { t: 'room_start', room: room.code, wave: 1 });   // a szinkron 'go' -> minden kliens beginPlay()
      broadcastRoomState(room);
      log(`room ${room.code}: SYNC START by ${player.name} -> ${room.players.size} players`);
      break;
    }

    case 'guard': {   // the looks of a troll are made by the clients (from its seed): they tell which one has no free hand for a rock
      const m = room.monsters.find(x => x.id === msg.id);
      if (m) m.guard = true;
      break;
    }

    case 'respawn': {
      const othersActive = [...room.players.values()].some(p => p !== player && p.playing && p.alive && p.hp > 0);
      player.playing = true; player.hp = 100; player.alive = true; player.witherT = 0;
      // Starting/restarting while nobody else is mid-game => fresh session from wave 1. (NEM wipe, ha a szoba 'playing' -> nem törli a friss START hullámát)
      if (!othersActive && room.phase !== 'playing') { room.wave = 0; room.monsters = []; room.waveToSpawn = 0; room.spawnTimer = 0; room.intermission = false; room.waveTimer = 0; }
      break;
    }

    case 'chat': {
      const text = String(msg.text || '').slice(0, 280);
      if (text) broadcast(room, { t: 'chat', id: player.id, name: player.name, text }, null);
      break;
    }

    case 'heal': {   // HP-gömb: szerver-hiteles gyógyulás (a kliens lokálisan elnyeli a gömböt; a HP-t a szerver adja, különben a state visszaállítaná + hamis hurt-flasht villantana)
      if (!player.alive || player.hp <= 0 || !player.playing) break;
      const amt = Math.max(0, Math.min(40, +msg.amt || 0));   // anti-cheat: max 40 / kérés
      if (amt > 0) player.hp = clamp(player.hp + amt, 0, 100);
      break;
    }

    // ---- ELEM: server-authoritative VIHAR ultimate (client fills the meter, server applies) ----
    case 'ult': {
      if (!player.alive || player.hp <= 0 || !player.playing) break;
      const el = (typeof msg.el === 'string' && EL_STATUS[msg.el]) ? msg.el : null;
      const now = Date.now() / 1000;
      if (now - (player._ultAt || -999) < 15) break;   // anti-spam gate (PvE: low cheat incentive — no full meter sim)
      player._ultAt = now;
      for (const m of room.monsters) { if (m.hp <= 0) continue; m.hp -= 8; if (el) applyServerStatus(m, el, null, 3); }   // nova: equipped element @3 stacks on the whole field
      reapDead(room);
      elFx(room, { k: 'reaction', kind: 'nova', x: player.pos.x, z: player.pos.z, el: (el || 'base') });
      break;
    }

    case 'splash_at': {   // földbe állt ELEMI nyíl: FÉL sugarú területi sebzés a becsapódás pontján (co-op)
      if (!player.alive || !player.playing) break;
      const el = (typeof msg.el === 'string' && EL_STATUS[msg.el]) ? msg.el : null;
      if (!el) break;
      const px = clamp(+msg.x || 0, -80, 80), pz = clamp(+msg.z || 0, -80, 80);
      const dmg = clamp(+msg.dmg || 0, 0, 999), charge = clamp(+msg.charge || 0, 0, 1);
      elementalSplashSAt(room, px, pz, el, dmg, charge, false, null, 0.5);   // exclude=null (nincs elsődleges cél), fél sugár
      reapDead(room);
      break;
    }

    default:
      send(ws, { t: 'error', code: 'unknown_type', message: `Unknown message type: ${msg.t}` });
  }
}

function handleJoin(ws, msg) {
  if (ws._player) {
    return send(ws, { t: 'error', code: 'already_joined', message: 'You already joined a room.' });
  }

  const name = String(msg.name || 'Archer').slice(0, 24);
  // Optional stable client id so a dropped client can RECLAIM its slot on
  // reconnect (no duplicate player, no peer_left/peer_joined flicker).
  const pid = (typeof msg.pid === 'string' ? msg.pid : '').slice(0, 64) || null;

  // Resolve / create the room. Three paths:
  //   quick:true            -> matchmake into an open room (or a fresh one)
  //   room given            -> join it (created if absent)
  //   nothing               -> server creates a fresh room
  let room, code;
  const wantQuick = msg.quick === true || msg.quick === 1 || msg.quick === 'true';
  let reqCode = (typeof msg.room === 'string' ? msg.room : '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (reqCode) {
    code = reqCode;
    room = rooms.get(code) || createRoom(code, msg.max);
  } else if (wantQuick) {
    room = pickQuickRoom(msg.max);
    code = room.code;
  } else {
    code = makeRoomCode();
    room = createRoom(code, msg.max);
  }

  // ---- Reconnect reclaim: same room, same pid + matching server-issued token.
  let player = pid ? room.players.get(pid) : null;
  if (player && player.token && msg.token !== player.token) player = null; // pid is only a hint; the secret token is required to reclaim (no hijack)
  if (player) {
    // Tear down the stale socket (if any) WITHOUT firing handleLeave's
    // peer_left/destroyRoom, then bind this fresh socket to the same player.
    const old = player.ws;
    if (old && old !== ws) {
      old._player = null; old._room = null;
      try { old.terminate(); } catch { /* ignore */ }
    }
    player.ws = ws;
    player.name = name;
    player.lastSeen = Date.now();
    if (player.hp <= 0) { player.hp = 100; player.alive = true; } // revive on rejoin
    ws._player = player;
    ws._room = room;
    log(`rejoin: ${player.name} (${player.id}) -> room ${code} [${room.players.size}/${room.max}]`);
  } else {
    // Fresh player. Enforce capacity only for genuinely new joins.
    if (room.players.size >= room.max) {
      return send(ws, { t: 'error', code: 'room_full', message: `Room ${code} is full (${room.max}).` });
    }
    /** @type {Player} */
    player = {
      id: makeId(),          // always server-minted; pid is only a reclaim lookup hint (authed by token)
      name,
      ws,
      pos: { x: 0, y: 1.7, z: 0 },
      yaw: 0, pitch: 0,
      hp: 100, alive: true, witherT: 0,   // SÁMÁN-HEX gyengítés (a kliens innen olvassa a sebzés/újratöltés-szorzóhoz)
      playing: false,          // false until the client clicks Start/Restart (sends 'respawn'); pre-start/dead players draw no aggro & don't run the wave sim
      token: makeId(),         // private reclaim secret (sent only in this player's welcome)
      lastSeen: Date.now(),
    };
    room.players.set(player.id, player);
    ws._player = player;
    ws._room = room;
    log(`join: ${player.name} (${player.id}) -> room ${code} [${room.players.size}/${room.max}]`);
    // Tell everyone else (only for brand-new players, not reclaims).
    broadcast(room, { t: 'peer_joined', player: { id: player.id, name: player.name } }, player.id);
  }

  // Welcome (or re-welcome) this socket with the full current snapshot so a
  // reconnecting client fully resyncs room/wave/score/peers in one frame.
  send(ws, {
    t: 'welcome',
    id: player.id,
    token: player.token,   // private: lets THIS client reclaim its slot on reconnect
    room: code,
    you: playerView(player),
    players: [...room.players.values()].map(playerView),
    monsters: room.monsters.map(monsterView),
    host: INVITE_HOST,
    wave: room.wave,
    score: room.score,
    max: room.max,
    phase: room.phase,     // FEJLESZTÉS: 'lobby' -> a kliens várószobát mutat; 'playing' -> late-join egyből a futó hullámba
    tickHz: TICK_HZ,
    authority: 'server-coop',
  });
  broadcastRoomState(room);   // FEJLESZTÉS: friss roster mindenkinek (új join ÉS reclaim után — a rebind itt már megtörtént)
}

function handleLeave(ws) {
  const player = ws._player;
  const room = ws._room;
  ws._player = null;
  ws._room = null;
  if (!player || !room) return;

  room.players.delete(player.id);
  log(`leave: ${player.name} (${player.id}) <- room ${room.code} [${room.players.size}/${room.max}]`);
  broadcast(room, { t: 'peer_left', id: player.id }, null);

  if (room.players.size === 0) destroyRoom(room);
  else broadcastRoomState(room);   // FEJLESZTÉS: várószoba-roster frissítése a kilépő után
}

// =============================================================================
//  SERVER TICK  (~20 Hz)  — heartbeat + state broadcast
// =============================================================================
//  This is the authoritative drumbeat. Today it:
//    - advances each room's tick counter,
//    - drives a PLACEHOLDER wave/monster simulation (see stepWaves),
//    - broadcasts a consolidated `state` frame to every player.
//  Wire the real monster AI / collision / wave pacing where marked TODO.
const TICK_MS = Math.round(1000 / TICK_HZ);

// Roll a troll type: mostly 'grunt', sprinkle the other four for variety,
// gated by wave so harder types appear later (mirrors the client's intent).
function rollTrollType(wave) {
  const table = [
    ['grunt',   Math.max(2.0, 6 - wave * 0.25)],
    ['scout',   wave >= 1 ? clamp(1.5 + wave * 0.35, 0, 6) : 0],
    ['brute',   wave >= 2 ? clamp((wave - 1) * 0.5, 0, 4) : 0],   // villám-elemi előrehozva w>=2-re (kliens-tükör)
    ['shaman',  wave >= 4 ? clamp((wave - 3) * 0.3, 0, 1.6) : 0],
    ['spitter', wave >= 2 ? clamp((wave - 1) * 0.45, 0, 4) : 0],
    ['wisp',    wave >= 2 ? clamp(1.0 + (wave - 1) * 0.55, 0, 5) : 0],   // Lidérc gyakoribb (kliens-tükör)
  ];
  let total = 0;
  for (const e of table) total += e[1];
  if (total <= 0) return 'grunt';
  let r = Math.random() * total;
  for (const e of table) { r -= e[1]; if (r <= 0) return e[0]; }
  return 'grunt';
}

// Spawn ONE monster for the room's current wave at a random point on the ring.
// Returns a PLAIN object (no ws / no circular refs) safe to JSON.stringify in
// the `state` frame. Server owns id/pos/hp/type/speed.
function spawnMonster(room) {
  const N = room.wave;
  const cave = SERVER_CAVES[(Math.random() * SERVER_CAVES.length) | 0];   // FÁZIS 5: barlangból bújik elő
  const inx = -cave.x / R_CAVE, inz = -cave.z / R_CAVE;                     // befelé (központ felé) egységvektor
  const type = rollTrollType(N);
  const st = TYPE_STATS[type] || TYPE_STATS.grunt;
  // gentle wave QUALITY scaling (matches client spawnMonster): per-type muls applied
  const baseHp = 24 + N * 8 + Math.max(0, N - 5) * 3;   // MEGJEGYZÉS: az SP-kliens görbéje ennél meredekebb w20+ után (mohas-roham.html spawnMonster) — co-op tükrözés follow-up
  const baseSp = 1.5 + N * 0.10;
  const hp = Math.max(1, Math.round(baseHp * st.hpMul));
  const speed = Math.min(baseSp * st.speedMul, st.speedCap);
  const scale = (1 + N * 0.012) * st.scaleMul;
  const m = {
    id: 'm' + (monsterSeq++).toString(36),
    seed: (Math.random() * 0x100000000) >>> 0,   // TROLLGEN: szerver-hiteles vizuál-seed -> minden kliens UGYANAZT a trollt építi
    type,
    pos: { x: cave.x + inx * 2.4 + (Math.random() * 1.8 - 0.9), y: GROUND_Y, z: cave.z + inz * 2.4 + (Math.random() * 1.8 - 0.9) },
    hp,
    maxHp: hp,
    speed,
    scale,
    meleeCd: 0, // per-monster melee cooldown (seconds remaining)
    // ELEM: server-authoritative status spine (mirrors the client monster fields)
    statusEl:null, statusT:0, statusStacks:1, slowMul:1, burnAcc:0, rooted:0, wet:0, charged:0, frozenSolid:0, chill:0, lastReactT:-999, lastInnateReactT:-999,
    casting:0, beaming:false, beamAcc:0, castTimer:1.5+Math.random()*1.1, healTimer:1.5+Math.random()*1.5, noSplit:false,   // SÁMÁN-AI + split állapot (ártalmatlan a többi típuson)
  };
  m.resist = RESIST_S[m.type] || null;
  m.el = rollMonsterElS(m.type);   // RANDOM elem spawnonként (a típustól független; monsterView.el-ben megy a kliensnek)
  room.monsters.push(m);
  return m;
}

// Begin a wave: queue (4 + N*2) monsters to trickle in, announce it to peers.
function startWave(room, n) {
  room.wave = n;
  room.waveToSpawn = 4 + n * 2;
  room.spawnTimer = 0;       // first monster appears on the next tick
  room.intermission = false;
  room.waveTimer = 0;
  broadcast(room, { t: 'spawn_wave', wave: room.wave, toSpawn: room.waveToSpawn });
  log(`room ${room.code}: spawn_wave ${room.wave} (toSpawn ${room.waveToSpawn})`);
}

// Nearest LIVING player to a point (x,z), or null if none are alive.
function nearestLivingPlayer(room, x, z) {
  let best = null, bestD = Infinity;
  for (const p of room.players.values()) {
    if (!p.playing || !p.alive || p.hp <= 0) continue;
    const dx = p.pos.x - x, dz = p.pos.z - z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

// ---- ELEM (co-op): server-authoritative status / reactions / chains ---------
function elFx(room, ev){ (room._fx || (room._fx = [])).push(ev); }   // batched render-only FX events (broadcast each tick)
function elNearest(room, x, z, exclude, radius, max){
  const out=[]; for(const o of room.monsters){ if(o===exclude || o.hp<=0) continue; const d=Math.hypot(o.pos.x-x,o.pos.z-z); if(d-0.7<radius) out.push([d,o]); }   // él-tudatos: a ~0.7 testsugár széle számít (a kliens nearestTrolls tükre)
  out.sort((a,b)=>a[0]-b[0]); return out.slice(0,max).map(e=>e[1]);
}
function applyServerStatus(m, el, charge, stacksToAdd){
  const st=EL_STATUS[el]; if(!st) return; const s=STATUS_CFG_S[st];
  const add=(stacksToAdd!=null?stacksToAdd:((charge!=null&&charge>=0.66)?2:1));
  const dur=s.dur*Math.min((m.resist&&m.resist[st])?m.resist[st]:1, 1.6);
  if(m.statusEl===st){ m.statusStacks=Math.min(s.maxStacks||1,(m.statusStacks||1)+add); m.statusT=Math.max(m.statusT,dur); }
  else { m.statusEl=st; m.statusT=dur; m.burnAcc=0; m.statusStacks=Math.min(s.maxStacks||1,add); }
  if(st==='ice'){ m.slowMul=Math.max(0.25, s.slow+(s.slowRamp||0)*((m.statusStacks||1)-1)); if((m.statusStacks||1)>=3||(charge!=null&&charge>=0.85)) m.frozenSolid=Math.max(m.frozenSolid||0,2.0); }
  else if(s.slow<1) m.slowMul=Math.min(m.slowMul||1, s.slow);
  if(s.stun>0) m.rooted=Math.max(m.rooted||0, s.stun);
  if(st==='lightning') m.charged=Math.max(m.charged||0,2.0);
}
// "AHOL IZZIK, OTT SEBEZ": kis becsapódási AoE a NEM-reakciós elemi találatra (a kliens elementalSplash tükre).
function elementalSplashSAt(room, px, pz, el, dmg, charge, head, exclude, radMul){
  const R = (el==='fire'?3.6 : el==='ice'?3.0 : el==='poison'?2.6 : 0) * (radMul||1);   // a villám láncol, nem splashel
  if(R<=0) return;
  const frac = (el==='fire'?0.30 : el==='ice'?0.22 : 0.20) * (head?1.5:1);
  for(const tg of elNearest(room, px, pz, exclude, R, 4)){ tg.hp -= dmg*frac; applyServerStatus(tg, el, null, 1); }
  elFx(room,{k:'reaction',kind:'splash',el,x:px,z:pz,r:R});
}
function elementalSplashS(room, hit, el, dmg, charge, head){ elementalSplashSAt(room, hit.pos.x, hit.pos.z, el, dmg, charge, head, hit, 1); }   // teljes sugarú, a találat-célt kihagyva
function reactionFromInnateOnlyS(el, m){ const sv=m.el; m.el=null; const r=resolveReactionS(el, m); m.el=sv; return r===null; }   // igaz, ha CSAK az innate elem váltotta ki
function resolveReactionS(el, m){
  const innate=m.el||null;   // INNATE: kliens-tükör — a troll saját eleme állandó státusz-forrás
  const iced=(m.statusEl==='ice'||m.frozenSolid>0||innate==='ice'), burning=(m.statusEl==='fire'||innate==='fire'), poisoned=(m.statusEl==='poison'||innate==='poison'), wet=(m.wet>0), charged=(m.charged>0||innate==='lightning');
  if(el==='lightning'){ if(iced) return 'overload'; if(poisoned||charged) return 'galvanic'; }
  else if(el==='ice'){ if(burning) return 'steam'; if(charged) return 'overload'; if(poisoned) return 'frostrot'; }
  else if(el==='fire'){ if(iced) return 'steam'; if(poisoned) return 'ignite'; }
  else if(el==='poison'){ if(burning) return 'ignite'; if(charged) return 'galvanic'; }
  return null;
}
function chainLightningS(room, hit, dmg){
  const hx=hit.pos.x, hz=hit.pos.z;
  const anyWet=room.monsters.some(o=>o.hp>0 && o.wet>0 && Math.hypot(o.pos.x-hx,o.pos.z-hz)<10);
  const radius=anyWet?10:7, maxNodes=anyWet?5:3;
  const cand=elNearest(room,hx,hz,hit,radius,5); cand.sort((a,b)=>((b.wet>0)-(a.wet>0)));
  let prev=hit, nodes=1;
  for(const tg of cand){ if(nodes>=maxNodes) break; tg.hp-=dmg*(tg.wet>0?0.9:0.5); applyServerStatus(tg,'lightning'); elFx(room,{k:'chain',from:{x:prev.pos.x,z:prev.pos.z},to:{x:tg.pos.x,z:tg.pos.z},el:'lightning'}); prev=tg; nodes++; }
}
// returns true if the caller should SKIP applying the base status (reaction handled it)
function applyReactionS(id, room, m, dmg, charge){
  const x=m.pos.x, z=m.pos.z;
  if(id==='overload'){ m.hp-=dmg*1.2; m.frozenSolid=0; m.rooted=Math.max(m.rooted||0,1.6);
    for(const tg of elNearest(room,x,z,m,9,4)){ tg.hp-=dmg*0.6; tg.rooted=Math.max(tg.rooted||0,1.6); tg.frozenSolid=0; elFx(room,{k:'chain',from:{x,z},to:{x:tg.pos.x,z:tg.pos.z},el:'lightning'}); }
    elFx(room,{k:'reaction',kind:'overload',x,z}); }
  else if(id==='steam'){ m.hp-=dmg*0.9; m.statusEl=null; m.statusStacks=1; m.frozenSolid=0; m.wet=Math.max(m.wet||0,2.5);
    for(const tg of elNearest(room,x,z,m,3.5,3)) tg.rooted=Math.max(tg.rooted||0,0.3);
    elFx(room,{k:'reaction',kind:'steam',x,z}); elFx(room,{k:'zone',kind:'steam',x,z}); elFx(room,{k:'zone',kind:'puddle',x,z}); return true; }
  else if(id==='ignite'){ const stacks=m.statusStacks||1; m.hp-=dmg*1.0+(12+3*stacks); const R=4.5*1.3*(0.75+0.5*(charge==null?0.5:charge));   // R a kliens zöld gyűrűjéig ér (egyetlen ×1.3 szorzó)
    for(const tg of elNearest(room,x,z,m,R,6)){ tg.hp-=dmg*0.5; applyServerStatus(tg,'fire',null,1); }
    elFx(room,{k:'reaction',kind:'ignite',x,z}); elFx(room,{k:'zone',kind:'fire',x,z}); room.zones.push({kind:'fire',x,z,life:5.0,tick:0.5}); }
  else if(id==='galvanic'){ m.hp-=dmg*0.5; let prev=m; for(const tg of elNearest(room,x,z,m,8,3)){ tg.hp-=dmg*0.4; tg.rooted=Math.max(tg.rooted||0,0.6); applyServerStatus(tg,'poison',null,1); elFx(room,{k:'chain',from:{x:prev.pos.x,z:prev.pos.z},to:{x:tg.pos.x,z:tg.pos.z},el:'poison'}); prev=tg; }
    elFx(room,{k:'reaction',kind:'galvanic',x,z}); }
  else if(id==='frostrot'){ m.frozenSolid=Math.max(m.frozenSolid||0,1.2); m.slowMul=Math.min(m.slowMul||1,0.35); elFx(room,{k:'reaction',kind:'frostrot',x,z}); return true; }
  return false;
}
// Remove dead monsters (hp<=0), score them, emit element-keyed kill FX for the client.
// NAGY TROLL OSZTÓDÁS (szerver-hiteles): egy Kőszilánk troll a Kőbunkó pozíciójánál
function spawnShardAt(room, parent, ang){
  const st=TYPE_STATS.shard, scale=parent.scale*0.6, hp=Math.max(8,Math.round(parent.maxHp*0.22));
  const speed=Math.min((parent.speed/(TYPE_STATS.brute.speedMul||0.55))*st.speedMul, st.speedCap);
  const m={ id:'m'+(monsterSeq++).toString(36), seed:(Math.random()*0x100000000)>>>0, type:'shard', pos:{x:parent.pos.x+Math.cos(ang)*0.9, y:GROUND_Y, z:parent.pos.z+Math.sin(ang)*0.9}, hp, maxHp:hp, speed, scale, meleeCd:0, noSplit:true,
    statusEl:null, statusT:0, statusStacks:1, slowMul:1, burnAcc:0, rooted:0, wet:0, charged:0, frozenSolid:0, chill:0, lastReactT:-999, lastInnateReactT:-999 };
  m.resist=RESIST_S[m.type]||null; m.el=INNATE_EL[m.type]||null; room.monsters.push(m); return m;
}
function splitBruteS(room, m){ if(m.type!=='brute' || m.noSplit) return;   // FEJLESZTÉS: 10. hullám után 4 szilánk (egyébként 2), CAP=20
  let count=(room.wave>10)?4:2;
  const CAP=20, live=room.monsters.filter(x=>x.hp>0).length; if(CAP-live < count) count=Math.max(0, Math.min(count, CAP-live));
  for(let i=0;i<count;i++){ const ang=(i/Math.max(1,count))*Math.PI*2 + (Math.random()*0.5-0.25); spawnShardAt(room, m, ang); }
  elFx(room,{k:'split',x:m.pos.x,z:m.pos.z}); }   // a szilánkok a monsterView-n át renderelődnek
function reapDead(room){
  if(!room.monsters.some(m=>m.hp<=0)) return;
  const dead=room.monsters.filter(m=>m.hp<=0); room.monsters=room.monsters.filter(m=>m.hp>0);
  for(const m of dead){ room.score += 100; elFx(room,{k:'kill', id:m.id, el:(m.statusEl||null), x:m.pos.x, z:m.pos.z}); splitBruteS(room,m); }   // DoT/reakció-halál: a brute itt esik szét (az arrow-halál az inline úton)
}
// ELEM (co-op): talaj-zóna DoT léptetése — gáz (3 dps / rMax 2.2 / méreg) + tűz (5 dps / rMax 2.5 / tűz), 0.5s tick.
// A KILL->FX a záró reapDead-en megy (sosem splice-olunk iteráció közben). Csak DoT-os zónát tartunk (steam/puddle kimarad).
function stepZones(room, dt){
  if(!room.zones || !room.zones.length) return;
  for(const z of room.zones){
    z.life -= dt; z.tick = (z.tick==null?0.5:z.tick) - dt;
    if(z.tick<=0){ z.tick = 0.5;
      const dps = z.kind==='fire'?5 : 3, rMax = z.kind==='fire'?2.5 : 2.2, stat = z.kind==='fire'?'fire':'poison';
      for(const m of room.monsters){ if(m.hp<=0) continue; if(Math.hypot(m.pos.x-z.x,m.pos.z-z.z)-0.7 < rMax){ m.hp -= dps*0.5; applyServerStatus(m, stat, null, 1); } }   // 0.5s tick -> dps*0.5
    }
  }
  room.zones = room.zones.filter(z=>z.life>0);
  reapDead(room);   // a zóna-DoT által megöltek leszedése + element-keyed kill FX (különben némán eltűnnének)
}

// Real server-authoritative wave + monster simulation (co-op).
function stepWaves(room, dt) {
  // Nothing to simulate until someone is in the room.
  if (room.players.size === 0) return;

  // Idle the arena unless >=1 player is actually PLAYING (Started & alive):
  // stops monsters gathering on the pre-Start screen and clears the field after a wipe,
  // so the next Start begins fresh at wave 1.
  const activeCount = [...room.players.values()].filter(p => p.playing && p.alive && p.hp > 0).length;
  if (activeCount === 0) {
    if (room.wave !== 0 || room.monsters.length) { room.wave = 0; room.monsters = []; room.waveToSpawn = 0; room.spawnTimer = 0; room.intermission = false; room.waveTimer = 0; }
    if (room.phase !== 'lobby') { room.phase = 'lobby'; broadcastRoomState(room); }   // FEJLESZTÉS: futam vége (mind meghalt/kilépett) -> vissza várószobába, a köv. START újraindít
    return;
  }

  // ---- Wave lifecycle (CSAK 'playing' fázisban — 'lobby'-ban nincs auto-wave a szinkron START előtt) ----
  if (room.phase === 'playing') {
    if (room.wave === 0) {
      startWave(room, 1);   // safety net: START flippelt, de a wave még nem indult
    } else if (room.waveToSpawn === 0 && room.monsters.length === 0) {
      if (!room.intermission) { room.intermission = true; room.waveTimer = INTERMISSION; }
      else { room.waveTimer -= dt; if (room.waveTimer <= 0) startWave(room, room.wave + 1); }
    }
  }

  // ---- Trickle spawns over time (don't dump the whole wave at once) -------
  if (room.waveToSpawn > 0 && room.monsters.length < 14) {
    room.spawnTimer -= dt;
    if (room.spawnTimer <= 0) {
      spawnMonster(room);
      room.waveToSpawn--;
      room.spawnTimer = Math.max(0.25, 1.0 - room.wave * 0.03);
    }
  }

  // Who stands out of reach from the ground, and for how long (rocks start after a few seconds)?
  for (const p of room.players.values()) p.upT = room.map && p.pos.y - EYE > HIGH ? (p.upT || 0) + dt : 0;
  stepRocks(room, dt);

  // LIDÉRC erősítő-aura KIVÉVE (túl OP volt) — már nem osztunk buffot; wispBuff mindig 0 marad (a sebesség/sebzés szorzók ×1)
  for (const m of room.monsters) m.wispBuff = 0;
  // ---- Status tick (DoT/slow/freeze) + movement + melee (co-op aggro) -----
  for (const m of room.monsters) {
    if (m.meleeCd > 0) m.meleeCd -= dt;
    // ELEM: flag-timers + DoT + slow (server-authoritative)
    if (m.wet>0) m.wet-=dt; if (m.charged>0) m.charged-=dt; if (m.frozenSolid>0) m.frozenSolid-=dt; if (m.chill>0) m.chill-=dt; if (m.rooted>0) m.rooted-=dt;
    if (m.statusEl) { const s=STATUS_CFG_S[m.statusEl]; m.statusT-=dt;
      let dps=s.dps + (s.dpsRamp||0)*((m.statusStacks||1)-1); if(m.resist&&m.resist[m.statusEl]) dps*=m.resist[m.statusEl]; if(m.statusEl==='poison'&&m.frozenSolid>0) dps*=1.3;
      if(dps>0){ m.burnAcc=(m.burnAcc||0)+dps*dt; if(m.burnAcc>=1){ const d=Math.floor(m.burnAcc); m.burnAcc-=d; m.hp-=d; } }
      if(m.statusEl==='ice') m.slowMul=Math.max(0.25, s.slow+(s.slowRamp||0)*((m.statusStacks||1)-1)); else if(s.slow<1) m.slowMul=s.slow;
      if(m.statusT<=0){ if(m.statusEl==='ice') m.wet=Math.max(m.wet||0,2.5); m.statusEl=null; m.statusStacks=1; m.frozenSolid=0; m.slowMul=(m.chill>0?0.55:1); }
    } else { m.slowMul=(m.chill>0?0.55:1); }
    if (m.hp <= 0) continue; // died from DoT -> reaped after the loop
    const target = nearestLivingPlayer(room, m.pos.x, m.pos.z);
    if (!target) continue; // everyone is down; trolls idle
    const dx = target.pos.x - m.pos.x;
    const dz = target.pos.z - m.pos.z;
    const dist = Math.hypot(dx, dz);
    if (!Number.isFinite(dist) || dist <= 0) continue; // skip NaN/degenerate distance (defends against bad client pos)
    if (m.frozenSolid > 0 || m.rooted > 0) { m.swingT = m.throwT = m.casting = 0; continue; }   // ELEM: teljes fagy / bénítás = se mozgás, se harapás (a megkezdett ütés is elmarad)
    if (m.swingT > 0) {   // ütés közben áll; a csapás a kilengés végén ér célba
      const w = SWING_S[m.type] || SWING_S.grunt, before = m.swingT; m.swingT -= dt;
      if (before > w.rest && m.swingT <= w.rest && dist <= MELEE_RANGE + 0.5 && !(target.upT > 0)) hurt(room, target, w.dmg*(m.wispBuff?WISP_S.auraDmg:1), m.pos, w.kb);
      continue;
    }
    const S = room.map, ux = dx / dist, uz = dz / dist, high = target.upT > 0;   // high: a célpont fedélzeten / hídon áll, a földről nem érhető el
    const seen = sees(S, m, target.pos, dt), go = seek(m, high, dist, seen);     // seen: nincs köztük fal, fa, szikla
    if (m.type === 'shaman') {   // SÁMÁN: távoli arkán lövedék + közeli gyengítő-nyaláb + ally-gyógyítás (szerver-hiteles; a kliens csak rajzol)
      const sp = m.speed*(m.slowMul||1)*dt;
      if (dist < 5.0) walk(S, m, -ux, -uz, sp, dist, dt);                              // közel: hátrál
      else if (dist > SHAMAN_S.castRange+2 || !seen) walk(S, m, ux*go, uz*go, sp, dist, dt);   // távol, vagy nem lát rá: közelít
      // MÓD A: arkán lövedék (telegrafált)
      if (seen && dist > SHAMAN_S.castRange && dist < SHAMAN_S.castMax) {
        if (m.casting<=0){ m.castTimer-=dt; if(m.castTimer<=0){ m.casting=SHAMAN_S.castWind; m.aim=feetOf(target);   // BEFAGYASZTOTT célpont (ahol a játékos MOST áll)
          elFx(room,{k:'warn', id:m.id, ...m.aim, dur:SHAMAN_S.castWind, col:0x6fe0ff}); } }   // TELEGRÁF: becsapódás-jelző -> el lehet lépni
        if (m.casting>0){ m.casting-=dt; if(m.casting<=0){ const dmg=SHAMAN_S.castDmg0+room.wave*0.4;
          const hit=strike(room, m.aim, SHAMAN_S.castBlast, dmg, m.pos); if(hit) hit.witherT=Math.max(hit.witherT||0,SHAMAN_S.witherDur);   // DODGE: csak az kapja, aki a befagyasztott pont blast-körén belül maradt
          elFx(room,{k:'cast', id:m.id, from:{x:m.pos.x,y:GROUND_Y+2.0,z:m.pos.z}, to:{x:m.aim.x,y:m.aim.y+0.3,z:m.aim.z}});   // a strike a BEFAGYASZTOTT pontra megy (vizuál = sebzés helye)
          m.castTimer=SHAMAN_S.castCd*(0.9+Math.random()*0.3); } }
      } else m.casting=0;
      // MÓD B: gyengítő-nyaláb (4Hz akkumulátor -> tick-független drain; az FX is csak a 4Hz tick-en megy ki)
      if (seen && dist < (m.beaming?SHAMAN_S.beamDrop:SHAMAN_S.beamNear)) { m.beaming=true; m.beamAcc=(m.beamAcc||0)+dt; const period=1/SHAMAN_S.beamTickHz; let fired=false;
        while(m.beamAcc>=period){ m.beamAcc-=period; target.hp=clamp(target.hp-SHAMAN_S.beamDps*period,0,999); target.witherT=Math.max(target.witherT||0,SHAMAN_S.witherDur); fired=true; }
        if(fired){ elFx(room,{k:'beam', id:m.id, target:target.id, from:{x:m.pos.x,z:m.pos.z}, to:{x:target.pos.x,y:target.pos.y-0.3,z:target.pos.z}});
          if(target.hp<=0&&target.alive){ target.alive=false; broadcast(room,{t:'player_down',id:target.id}); } }
      } else m.beaming=false;
      // ally-gyógyítás (méreg némítja)
      m.healTimer=(m.healTimer||0)-dt;
      if(m.healTimer<=0 && m.statusEl!=='poison'){ m.healTimer=SHAMAN_S.healCd;
        for(const o of room.monsters){ if(o===m||o.hp<=0) continue; if(Math.hypot(o.pos.x-m.pos.x,o.pos.z-m.pos.z)<SHAMAN_S.healRadius && o.hp<o.maxHp) o.hp=Math.min(o.maxHp,o.hp+SHAMAN_S.healAmt); } }
      continue;   // a sámán NEM megy a generikus walk/melee ágra
    }
    if (m.type === 'wisp') {   // FEJLESZTÉS: távolsági jég-lövedék (az erősítő-aura KIVÉVE — túl OP volt)
      const sp = m.speed*(m.slowMul||1)*dt;
      const close = dist <= MELEE_RANGE && seen && !high;
      if (dist > WISP_S.bandMax || !seen) walk(S, m, ux*go, uz*go, Math.min(sp, dist), dist, dt);
      else if (!close && dist < WISP_S.bandMin) walk(S, m, -ux, -uz, sp*0.7, dist, dt);
      if (!close) {
        m.castTimer = (m.castTimer||0) - dt;
        if (m.casting>0) { m.casting-=dt; if(m.casting<=0){ const dmg=WISP_S.castDmg0+room.wave*0.4;
          strike(room, m.aim, WISP_S.castBlast, dmg, m.pos);   // DODGE: befagyasztott pont blast-köre
          elFx(room,{k:'wbolt', id:m.id, from:{x:m.pos.x,y:GROUND_Y+1.2,z:m.pos.z}, to:{x:m.aim.x,y:m.aim.y+0.4,z:m.aim.z}});
          m.castTimer=WISP_S.castCd*(0.85+Math.random()*0.3); } }
        else if (m.castTimer<=0 && dist<=WISP_S.bandMax && seen){ m.casting=WISP_S.castWind; m.aim=feetOf(target); elFx(room,{k:'warn', id:m.id, ...m.aim, dur:WISP_S.castWind, col:0x9becff}); }   // BEFAGYASZTOTT célpont + TELEGRÁF
        continue;
      }
      // close -> beleesik a generikus melee-be (nincs continue)
    }
    if (m.type === 'spitter') {   // FEJLESZTÉS: 2 lövedék/cadencia, landolás-közelség alapú sebzés (co-op authority)
      const sp = m.speed*(m.slowMul||1)*dt;
      if (!seen || dist > SPITTER_S.bandMax) walk(S, m, ux*go, uz*go, Math.min(sp*0.8, dist), dist, dt);
      else if (dist < SPITTER_S.bandMin) walk(S, m, -ux, -uz, sp*0.9, dist, dt);
      m.castTimer = (m.castTimer||0) - dt;
      if (m.casting>0){ m.casting-=dt; if(m.casting<=0){ const dmg=SPITTER_S.dmg0+room.wave*0.5;
        for(const a of m.aims){   // BEFAGYASZTOTT landolás-pontok (1 vagy 2 — wave>10 fölött 2)
          strike(room, a, SPITTER_S.landR, dmg, m.pos);
          elFx(room,{k:'sbomb', id:m.id, from:{x:m.pos.x,y:GROUND_Y+1.5,z:m.pos.z}, to:{x:a.x,y:a.y+0.2,z:a.z}}); }
        m.castTimer=SPITTER_S.rangedCd*(0.85+Math.random()*0.3); } }
      else if (m.castTimer<=0 && seen && dist>=SPITTER_S.bandMin-1 && dist<=SPITTER_S.bandMax+3) {
        m.casting=SPITTER_S.castWind; m.aims=[]; const NB=(room.wave>10)?2:1;   // START windup: a 2. golyó CSAK wave 10 felett (mint a brute-osztódás)
        for(let k=0;k<NB;k++){ const spread=(k===0?0:(Math.random()<0.5?1:-1)*(0.10+Math.random()*0.12));
          const a=Math.atan2(target.pos.z-m.pos.z, target.pos.x-m.pos.x)+spread, dd=Math.hypot(target.pos.x-m.pos.x, target.pos.z-m.pos.z);
          const at={x:m.pos.x+Math.cos(a)*dd, y:target.pos.y-EYE, z:m.pos.z+Math.sin(a)*dd}; m.aims.push(at);
          elFx(room,{k:'warn', id:m.id, ...at, dur:SPITTER_S.castWind, col:0x9acb3a}); }
      }
      continue;
    }
    const rushMul = (m.type==='scout') ? (1.0 + Math.min(0.8, room.wave*0.04)) : 1;   // FEJLESZTÉS: scout hullámmal gyorsuló roham (cap +80%)
    const buffSpd = m.wispBuff ? WISP_S.auraSpd : 1;                                   // FEJLESZTÉS: LIDÉRC-aura sebesség
    const pace = m.speed * (m.slowMul||1) * buffSpd * rushMul * dt;
    if (siege(room, m, target, ux, uz, dist, pace, seen, dt)) continue;
    if (dist > MELEE_RANGE || (!seen && !high)) {
      // Walk toward the target on the ground plane (lassítás + roham + aura-szorzóval), around whatever is in the way.
      walk(S, m, ux, uz, Math.min(pace, dist), dist, dt);
    } else if (m.meleeCd <= 0 && !high) {
      const w = SWING_S[m.type] || SWING_S.grunt;
      m.meleeCd = w.cd; m.swingT = w.wind + w.rest;
      elFx(room, { k: 'swing', id: m.id, dur: w.wind });
    }
  }
  separateMonstersS(room);   // MOZGÁS: troll-vs-troll szétválás (egymásba-torlódás ellen — co-op beszorulás)
  for (const m of room.monsters) if (!(m.frozenSolid > 0)) settle(room.map, m);   // a szétválás se tolhasson senkit falba
  reapDead(room);   // ELEM: DoT/reakció-halálok (pontozás + elem-igazított halál-FX a kliensnek)
  for(const p of room.players.values()){ if(p.witherT>0) p.witherT=Math.max(0, p.witherT-dt); }   // SÁMÁN-HEX gyengítés csillapodása
}
const feetOf = p => ({ x: p.pos.x, y: p.pos.y - EYE, z: p.pos.z });
// The server owns the players' hp. `from`: where it came from (the client points there), `kb`: metres of knock-back.
function hurt(room, p, dmg, from, kb) {
  p.hp = clamp(p.hp - dmg, 0, 999);
  elFx(room, { k: 'hurt', p: p.id, x: from.x, z: from.z, ...(kb && { kb }) });
  if (p.hp <= 0 && p.alive) {
    p.alive = false;
    broadcast(room, { t: 'player_down', id: p.id });
    log(`room ${room.code}: player_down ${p.name} (${p.id})`);
  }
}
// A shot lands where it was aimed at the start of the wind-up: only a player who is still there (same spot, same height) is hit.
function strike(room, at, r, dmg, from) {
  const p = nearestLivingPlayer(room, at.x, at.z);
  if (!p || Math.hypot(p.pos.x - at.x, p.pos.z - at.z) >= r || Math.abs(p.pos.y - EYE - at.y) > 2.2) return null;
  hurt(room, p, dmg, from);
  return p;
}
// Which way a troll without a clear shot walks: towards the player (1), or back (-1) when it is under the player's deck.
function seek(m, high, dist, seen) {
  if (seen || !high || dist > 15) m.back = false; else if (dist < 9) m.back = true;
  return m.back ? -1 : 1;
}
// The target camps on a deck or bridge: a melee troll keeps 6.5-13 m away and throws rocks. True while it is busy with this.
function siege(room, m, target, ux, uz, dist, pace, seen, dt) {
  const k = ROCK_S.who[m.type];
  if (m.throwT > 0) { m.throwT -= dt; return true; }
  if (!k || !(target.upT > ROCK_S.after) || dist > ROCK_S.far) return false;
  if (m.guard) return false;                                // about every third one waits at the foot of the deck instead (message `guard`)
  m.rockCd = (m.rockCd ?? Math.random() * 1.8) - dt;
  if (dist < ROCK_S.near) { walk(room.map, m, -ux, -uz, pace, 6, dt); return true; }
  if (!seen) {   // steps sideways around the player, drifting to 12 m, until there is a clear line
    const r = dist > 12 ? 0.4 : -0.25, l = Math.hypot(1, r);
    walk(room.map, m, (ux * r - uz) / l, (uz * r + ux) / l, pace * 0.8, 6, dt);
  } else if (m.rockCd <= 0 && room.rockCd <= 0) {
    const fly = clamp(dist / ROCK_S.speed, 0.5, 1.35), at = feetOf(target);
    room.rocks.push({ by: m, at, t: ROCK_S.wind + fly, fly, dmg: (ROCK_S.dmg0 + room.wave * ROCK_S.dmgWave) * k });
    m.throwT = ROCK_S.pose; m.rockCd = 3.2 + Math.random() * 1.8; room.rockCd = Math.max(0.8, 1.6 - room.wave * 0.04);
    elFx(room, { k: 'rock', id: m.id, to: at, dur: ROCK_S.wind + fly });
  }
  return true;
}
function stepRocks(room, dt) {
  room.rockCd -= dt;
  room.rocks = room.rocks.filter(r => {
    r.t -= dt;
    if (r.t > r.fly) return r.by.hp > 0 && !(r.by.frozenSolid > 0);   // still in the hand: it falls down with its thrower
    if (r.t <= 0) strike(room, r.at, ROCK_S.hitR, r.dmg, r.by.pos);
    return r.t > 0;
  });
}
// troll-vs-troll szétválás a szerveren (a kliens separateMonsters tükre; a scale-ből számolt footprint)
function separateMonstersS(room){
  const ms=room.monsters;
  for(let i=0;i<ms.length;i++){ const a=ms[i]; if(a.hp<=0) continue; const ar=0.6*(a.scale||1);
    for(let j=i+1;j<ms.length;j++){ const b=ms[j]; if(b.hp<=0) continue; const br=0.6*(b.scale||1);
      const dx=b.pos.x-a.pos.x, dz=b.pos.z-a.pos.z, minD=ar+br, d2=dx*dx+dz*dz;
      if(d2<minD*minD && d2>1e-6){ const d=Math.sqrt(d2), push=(minD-d), nx=dx/d, nz=dz/d;
        const aFix=(a.frozenSolid>0), bFix=(b.frozenSolid>0); if(aFix&&bFix) continue;
        if(aFix){ b.pos.x+=nx*push; b.pos.z+=nz*push; }
        else if(bFix){ a.pos.x-=nx*push; a.pos.z-=nz*push; }
        else { const h=push*0.5; a.pos.x-=nx*h; a.pos.z-=nz*h; b.pos.x+=nx*h; b.pos.z+=nz*h; } }
    }
  }
}

function tickAll() {
  const dt = TICK_MS / 1000;
  for (const room of rooms.values()) {
    room.tick++;
    stepWaves(room, dt);
    stepZones(room, dt);   // ELEM: talaj-zóna DoT (gáz/tűz) — "ahol izzik, ott sebez" co-opban is

    // ELEM: render-only FX events accumulated this tick (reactions, chains, zones, element-keyed kills).
    // Sent BEFORE the state frame so an element-keyed kill animates (coopKillRemote sets m.dying)
    // before the state reconcile would otherwise silently splice the now-absent monster (no death anim).
    if (room._fx && room._fx.length) { broadcast(room, { t: 'monster_fx', fx: room._fx }); room._fx = []; }
    // Consolidated heartbeat/state frame — always sent so clients can detect
    // liveness and reconcile peer transforms even between event messages.
    broadcast(room, {
      t: 'state',
      tick: room.tick,
      wave: room.wave,
      score: room.score,
      players: [...room.players.values()].map(playerView),
      monsters: room.monsters.map(monsterView), // client-safe view (+ compact status `st`)
    });
  }
}

const tickTimer = setInterval(tickAll, TICK_MS);

// ---- Heartbeat / dead-socket sweep (WebSocket ping every 30s) --------------
const heartbeatTimer = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 30000);

// =============================================================================
//  HTTP SERVER + WS UPGRADE + HEALTHCHECK
// =============================================================================
const server = http.createServer((req, res) => {
  // QUICK-MATCH: lobby fetches this, reads {room}, then launches ?room=CODE so the
  // player SEES and can share the code. Returns an OPEN room's code, or a fresh
  // (uncreated) code — the room is created lazily on the WS join, so an HTTP probe
  // that never connects leaves no empty-room litter.
  const reqPath = (req.url || '').split('?')[0];
  if (reqPath === '/api/host') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ host: INVITE_HOST }));
    return;
  }
  if (reqPath === '/api/quickroom') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    let best = null;
    for (const room of rooms.values()) { const n = room.players.size; if (n > 0 && n < room.max && (!best || n > best.players.size)) best = room; }
    const code = best ? best.code : makeRoomCode();
    res.end(JSON.stringify({ room: code, host: INVITE_HOST, players: best ? best.players.size : 0, max: best ? best.max : MAX_PLAYERS_DEFAULT }));
    return;
  }
  if (reqPath === '/api/rooms') {   // FEJLESZTÉS: party-böngésző — ÖSSZES aktív szoba (üres husk kihagyva); a phase-t közvetlenül jelentjük
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    const list = [...rooms.values()].filter(r => r.players.size > 0)
      .map(r => ({ code: r.code, players: r.players.size, max: r.max, phase: r.phase, wave: r.wave }))
      .sort((a, b) => b.players - a.players);
    res.end(JSON.stringify({ rooms: list }));
    return;
  }

  // Lightweight health endpoint for Docker / load balancers.
  if (req.url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size,
      players: [...rooms.values()].reduce((n, r) => n + r.players.size, 0),
      uptime: process.uptime() }));
    return;
  }
  serveStatic(req, res);
});

// Upgrade HTTP -> WebSocket on the /ws path.
server.on('upgrade', (req, socket, head) => {
  const { url } = req;
  if (url && url.split('?')[0] === '/ws') {
    if (wss.clients.size >= MAX_CLIENTS) { socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n'); return; }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  } else {
    socket.destroy();
  }
});

server.listen(PORT, HOST, () => {
  log(`HTTP + WS listening on http://${HOST}:${PORT}  (ws path: /ws, tick ${TICK_HZ}Hz)`);
  log(`Static root: ${PUBLIC_DIR}`);
  log(`Health: http://localhost:${PORT}/healthz`);
});

// ---- tiny helpers ----------------------------------------------------------
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function log(...a) { console.log(`[${new Date().toISOString()}]`, ...a); }

// Graceful shutdown so `docker compose down` is clean.
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    log(`${sig} received, shutting down.`);
    clearInterval(tickTimer); clearInterval(heartbeatTimer);
    for (const ws of wss.clients) { try { ws.close(1001); } catch { /* ignore */ } }
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
