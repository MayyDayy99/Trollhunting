// =============================================================================
//  net-client.js — the co-op connection of the browser game (no dependencies)
// =============================================================================
//
//  The server serves this file next to the game page, and src/coop-loader.js imports it when the page is
//  opened with ?room=CODE. It connects to /ws, joins the room, keeps the connection alive and hands every
//  message to the hooks the game gave it. It never touches the page or the game itself.
//
//    const net = connectCoop({
//      room: 'ABCD',                 // leave it out: the server opens a new room
//      name: 'Archer', touch: false, // touch: the trolls dodge a little less when you aim by thumb
//      pet: () => ({ on: true, coat: 'moss', name: 'Moss', lv: 3 }),   // asked again at every (re)join
//      onWelcome, onState, onPeerJoined, onPeerLeft, onRoomState, onRoomStart, onSpawnWave, onPlan,
//      onArrow, onHit, onMonsterFx, onPlayerDown, onChat, onError, onOpen, onClose,
//    });
//    net.sendInput({ pos, yaw, pitch, k, el });            // every frame; goes out 20 times a second
//    net.sendShot({ s, from, dir, charge, power, perfect, el });   // s: the serial number of the arrow
//    net.sendHit({ s, monsterId, zone });                  // that arrow reached a troll: 'h' head, 'b' body, 'l' limb
//    net.sendTrap({ s, k: 'pod' | 'log', i });             // ... a trap
//    net.sendLand({ s, x, y, z, g });                      // ... the ground (g: 1) or something solid
//    net.sendMelee({ monsterId, head, el });
//    net.sendPet({ do: 'send', id });                      // see mp-server/pets.js
//
//  The server decides what a hit is worth: the game only tells it what it saw. The protocol is described at the
//  top of mp-server/server.js. PROTO has to match SHARED.PROTO (src/shared/config.js; tests/coop-sim.test.mjs
//  checks it). A server that is still running the version before that answers without a `proto`; the send*
//  functions then speak its language, so an updated page still works with a server that has not been restarted.
// =============================================================================

export const PROTO = 2;

const INPUT_MS = 50;        // the server ticks 20 times a second: sending more often is a waste
const RECONNECT_MS = 1500;
const SILENCE_S = 4;        // the server speaks 20 times a second: if nothing comes for this long, the connection is dead, even if nobody has said goodbye
const OPEN_S = 10;          // a new connection has this long to get to the welcome
const GIVEN_UP = 4000;      // the close code of a connection that was given up like this: not a goodbye, the server keeps the place (server.js)

/** http(s)://host[:port]/... -> ws(s)://host[:port]/ws */
function defaultWsUrl() {
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;
}

// server message -> hook, and what the hook gets
const ROUTES = {
  state: ['onState'], room_state: ['onRoomState'], room_start: ['onRoomStart'], spawn_wave: ['onSpawnWave'], plan: ['onPlan'],
  arrow_fired: ['onArrow'], hit: ['onHit'], chat: ['onChat'], error: ['onError'],
  monster_fx: ['onMonsterFx', m => m.fx], player_down: ['onPlayerDown', m => m.id],
  peer_joined: ['onPeerJoined', m => m.player], peer_left: ['onPeerLeft', m => m.id],
};

export function connectCoop(opts = {}) {
  const url = opts.url || defaultWsUrl();
  let ws = null, selfId = null, token = null, room = opts.room || null, proto = 0, joined = false, closed = false, timer = null, lastInput = 0, quiet = 0, heard = false;

  const hook = (name, arg) => { if (opts[name]) opts[name](arg); else if (name === 'onError') console.warn('[coop] error', arg); };
  const send = obj => { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); };
  const modern = () => proto >= PROTO;

  function open() {
    if (closed) return;
    const sock = ws = new WebSocket(url); quiet = 0;
    sock.addEventListener('open', () => {
      // pid + token: the same player comes back after a dropped connection, not a second one
      send({ t: 'join', room: room || undefined, name: opts.name || 'Archer', max: opts.max, pid: selfId || undefined, token: token || undefined,
        proto: PROTO, touch: !!opts.touch, pet: typeof opts.pet === 'function' ? opts.pet() : opts.pet });
      hook('onOpen');
    });
    sock.addEventListener('message', ev => { if (sock !== ws) return; quiet = 0; let msg; try { msg = JSON.parse(ev.data); } catch { return; } route(msg); });
    sock.addEventListener('close', () => { if (sock === ws) lost(); });   // the goodbye of a socket that was given up already changes nothing
    sock.addEventListener('error', e => hook('onError', { code: 'socket', message: String((e && e.message) || 'ws error') }));
  }

  function lost() {
    ws = null; joined = heard = false; hook('onClose');
    if (!closed && timer === null) timer = setTimeout(() => { timer = null; open(); }, RECONNECT_MS);
  }
  // Counts its own ticks, not the time: while a slow computer compiles something nothing is read, but nothing is lost either.
  const watch = setInterval(() => {
    if (!ws || ++quiet < (heard ? SILENCE_S : joined ? Infinity : OPEN_S)) return;
    const old = ws; lost(); try { old.close(GIVEN_UP); } catch { /* already gone */ }
  }, 1000);
  if (watch.unref) watch.unref();   // in Node (tests) it must not keep the process alive

  function route(msg) {
    if (msg.t === 'state') heard = true;
    if (msg.t === 'welcome') {
      selfId = msg.id; if (msg.token) token = msg.token; room = msg.room; proto = msg.proto | 0; joined = true;
      hook('onWelcome', msg); return;
    }
    const r = ROUTES[msg.t];                       // unknown messages of a newer server are ignored
    if (r) hook(r[0], r[1] ? r[1](msg) : msg);
  }

  open();

  return {
    send,
    sendInput(p) {
      const now = performance.now(); if (now - lastInput < INPUT_MS) return; lastInput = now;
      send({ t: 'player_state', pos: p.pos, yaw: p.yaw, pitch: p.pitch, k: p.k || undefined, el: p.el });
    },
    sendShot(a) { send({ t: 'arrow_fired', s: a.s, from: a.from, dir: a.dir, charge: a.charge, power: a.power, perfect: a.perfect ? 1 : undefined, el: a.el }); },
    sendHit(h) {
      if (modern()) send({ t: 'hit', s: h.s, monsterId: h.monsterId, zone: h.zone });
      else send({ t: 'hit', monsterId: h.monsterId, headshot: h.zone === 'h', dmg: h.dmg, el: h.el, charge: h.charge });
    },
    sendMelee(h) {
      if (modern()) send({ t: 'melee', monsterId: h.monsterId, head: h.head ? 1 : undefined, el: h.el });
      else send({ t: 'hit', monsterId: h.monsterId, headshot: !!h.head, dmg: h.dmg, el: h.el, charge: 0.25, mul: 0.25 });
    },
    sendTrap(q) { if (modern()) send({ t: 'trap', s: q.s, k: q.k, i: q.i }); },
    sendLand(q) {
      if (modern()) send({ t: 'land', s: q.s, x: q.x, y: q.y, z: q.z, g: q.g ? 1 : undefined });
      else send({ t: 'splash_at', x: q.x, z: q.z, el: q.el, dmg: q.dmg, charge: q.charge });
    },
    sendPet(o) { if (modern()) send({ t: 'pet', ...o }); },
    sendHeal(amt) { if (!modern()) send({ t: 'heal', amt: +amt || 0 }); },   // the present server finds the healing orbs by itself
    sendChat(text) { send({ t: 'chat', text: String(text || '') }); },
    close() { closed = true; clearInterval(watch); if (timer !== null) { clearTimeout(timer); timer = null; } if (ws) try { ws.close(); } catch { /* already gone */ } },
    isOpen: () => !!ws && ws.readyState === WebSocket.OPEN && joined,
    get id() { return selfId; },
    get room() { return room; },
    get proto() { return proto; },
  };
}

export default { connectCoop, PROTO };
