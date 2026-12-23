# Mohás Roham — Co-op Multiplayer Server (skeleton)

A **prep/scaffolding** server that turns the single-file archery game
*Mohás Roham* (first-person bow vs. waves of mossy trolls, Three.js r128) into a
**2–4 player co-op wave-survival** game: several archers share one arena and
fight the same wave together.

It:

- serves the game's static files over HTTP,
- runs a WebSocket endpoint at `/ws` with a **room/lobby manager**
  (create/join/leave by 4-char room code, max 4 players),
- runs a **~20 Hz server tick** that broadcasts a consolidated `state` frame,
- implements a documented **message protocol** and a clear **authority model**,
- **simulates** the waves, the trolls, their attacks and the elemental reactions; every client draws the same ones.

**Single-player is 100% intact and offline.** Co-op is strictly opt-in via
`?room=CODE` (see `INTEGRATION.md`). The server hosts the **built** single-file
game (`dist/mohas-roham.html`): the Docker image builds it, or run
`npm run build:mp` in the repository root before `npm start`.

---

## Run locally (Node 22)

```bash
npm install && npm run build:mp   # in the repository root: builds the game into public/
cd mp-server
npm install
npm start
```

Then open:

- **Lobby:** http://localhost:8080
- **Game (single-player):** http://localhost:8080/mohas-roham.html
- **Game (co-op):** http://localhost:8080/mohas-roham.html?room=ABCD
- **Health:** http://localhost:8080/healthz
- **WebSocket:** `ws://localhost:8080/ws`

`npm run dev` runs it with `node --watch` for auto-restart.

### Quick WS smoke test (no browser)

```bash
node --input-type=module -e "import('ws').then(({WebSocket:W})=>{const s=new W('ws://localhost:8080/ws');s.on('open',()=>s.send(JSON.stringify({t:'join',name:'tester'})));s.on('message',m=>console.log(m.toString()));});"
```

You should see `hello`, then `welcome`, then periodic `state` frames.

### Limits (environment variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `MSG_RATE` | `80` | Messages per second one socket may send on average (an honest client needs well under 50). |
| `MSG_BURST` | `400` | Messages it may send at once, e.g. the backlog after a short network stall. |
| `MAX_CLIENTS` | `400` | Open sockets on this server; more are refused with `503`. |

Messages above the limit are dropped, and a socket that keeps flooding is closed. A socket that does not join a
room within 15 seconds is closed too. `tests/coop-server.test.cjs` checks this against the running server.

---

## Run via Docker

```bash
cd mp-server
docker compose up --build
```

Same URLs as above (host port `8080`). The compose file sets `restart:
unless-stopped` and a `/healthz` healthcheck (visible in `docker ps`).
Stop with `docker compose down`.

---

## Authority model

**Hybrid**, server-authoritative for the *shared* world, client-owned for
*local feel*:

| Concern | Owner | Notes |
|---|---|---|
| Wave lifecycle (which wave, when, how many) | **Server** | single source of truth |
| Monster spawns (id, pos, hp, speed) | **Server** | server rolls them |
| Monster movement and attacks | **Server** | walks around the obstacles of the map (`nav.js`); announces every attack before it lands, the clients play the animation |
| The map | **Client** | every client of a room builds the same one; START sends its obstacles to the server |
| Scoring (kills confirmed/awarded) | **Server** | 100 / 150 (headshot), matches SP |
| Player liveness (down/revive/room over) | **Server** | emits `player_down` |
| Own transform (pos/yaw/pitch/hp) | **Client** | sent up, relayed to peers |
| Own shots (`arrow_fired`) | **Client** | fired locally for 0-latency feel |
| Hit resolution | **Client-told → server-validated** | server lightly validates + scores; TODO: server-side ray re-sim for real anti-cheat |

**Why:** co-op PvE has low cheating incentive, so we optimise for
responsiveness (clients own transform + shots) while keeping the parts that
*must* agree — waves, spawns, score — on the server so every archer sees the
same battle.

---

## Message protocol

JSON over WebSocket. Every frame is `{ "t": <type>, ... }`.
`C->S` = client→server, `S->C` = server→client.

| Type | Dir | Payload | Purpose |
|---|---|---|---|
| `join` | C→S | `{ room?, name?, max? }` | join (or create) a room; omit `room` to auto-create |
| `hello` | S→C | `{ message }` | greeting on connect |
| `welcome` | S→C | `{ id, room, you, players[], wave, score, max, tickHz, authority }` | join accepted + snapshot |
| `peer_joined` | S→C | `{ player:{id,name} }` | another archer joined |
| `peer_left` | S→C | `{ id }` | an archer left |
| `player_state` | C→S | `{ pos, yaw, pitch, hp, alive }` | your transform |
| `player_state` | S→C | `{ id, pos, yaw, pitch, hp, alive }` | a peer's relayed transform |
| `start` | C→S | `{ map? }` | start for everybody in the waiting room; `map`: what is solid for trolls (shapes: `readMap` in `nav.js`). Without it (older client) they walk straight through everything |
| `guard` | C→S | `{ id }` | this troll has no free hand to throw rocks (only the clients know its looks) |
| `room_state` / `room_start` | S→C | `{ players[], phase }` / `{ room, wave }` | waiting room / synchronised start |
| `spawn_wave` | S→C | `{ wave, toSpawn }` | server starts a wave (authoritative) |
| `monster_fx` | S→C | `{ fx:[{k,...}] }` | what the trolls do, e.g. `swing` (a strike lands in `dur` seconds), `warn` (a shot is aimed there), `rock`, `hurt` (who was hit, from where), elemental reactions. Display only: the damage is the server's |
| `arrow_fired` | C→S | `{ from, dir, power }` | you fired |
| `arrow_fired` | S→C | `{ id, from, dir, power }` | a peer fired (render it) |
| `hit` | C→S | `{ monsterId, headshot, dmg }` | your arrow hit a monster |
| `hit` | S→C | `{ id, monsterId, headshot, dmg, killed, score }` | server-confirmed hit |
| `player_down` | S→C | `{ id }` | a player went down (authoritative) |
| `chat` | C↔S | `{ text }` / `{ id, name, text }` | text chat |
| `state` | S→C | `{ tick, wave, score, players[], monsters[] }` | ~20 Hz heartbeat/state |
| `error` | S→C | `{ code, message }` | protocol/validation errors |

Full inline docs live at the top of `server.js`.

---

## Transport / security note

This game uses **no camera**, so the `getUserMedia` secure-context requirement
(which forced HTTPS in the sibling *sword-duel* project) **does not apply here**.

- `ws://` works fine on `http://localhost` for development.
- For **LAN / cross-origin / production**, put the server behind a TLS
  terminator (nginx / Caddy / cloud LB) and use **`wss://`**. Also serve the
  page over `https://` — browsers block `ws://` from an `https://` page as mixed
  content. `net-client.js` auto-picks `wss://` when the page is `https://`.

---

## Files

| Path | What |
|---|---|
| `server.js` | HTTP static server + WS room manager + 20 Hz tick with the wave and troll simulation. Protocol & authority docs inline. |
| `nav.js` | How the trolls get around the obstacles of the map and what they can see (pure functions, `tests/coop-nav.test.mjs`). |
| `package.json` | Node 22, single dep `ws`, `npm start`. |
| `Dockerfile` | `node:22-alpine`, non-root, `EXPOSE 8080`, `/healthz` healthcheck. |
| `docker-compose.yml` | Port map, `restart: unless-stopped`, healthcheck. |
| `public/index.html` | Lobby page (create/join room → launches game with `?room=`). |
| `public/mohas-roham.html` | The built game (generated by `npm run build:mp` / the Docker build; not in git). |
| `public/net-client.js` | Browser networking: `connectCoop()` + hooks. |
| `INTEGRATION.md` | How the game opts into co-op via `?room=` without touching single-player. |

---

## Done / TODO for full netcode

### Done
- [x] HTTP static serving (lobby + game + client stub) with path-traversal guard.
- [x] WebSocket endpoint at `/ws` with JSON line protocol.
- [x] Room/lobby manager: create/join/leave by code, max-players cap (2–4).
- [x] ~20 Hz server tick broadcasting a consolidated `state` frame (heartbeat).
- [x] Server-authoritative waves, trolls, melee, spells and `player_down`; the
      trolls walk around obstacles, do not bite or shoot through them, and throw
      rocks at players who camp on a deck.
- [x] Clients draw the peers and the server's trolls, interpolated, with their
      attack animations.
- [x] Relay of client-owned `player_state` and `arrow_fired` to peers.
- [x] Light server-side `hit` validation + co-op scoring (100/150) when a
      monster exists.
- [x] WS ping/pong dead-socket sweep; graceful shutdown; `/healthz`.
- [x] Documented authority model + message protocol.
- [x] Dockerfile + docker-compose with healthcheck and restart policy.
- [x] Client stub (`connectCoop`) with `onWelcome/onState/sendInput/sendShot`
      and friends; auto-reconnect; input throttling.

### TODO
- [ ] **Server-authoritative hit detection** (re-simulate the arrow ray
      server-side) to replace the client-told `hit` for anti-cheat.
- [ ] Lobby niceties: ready-up, room list, host migration.
- [ ] Persistence/metrics if desired (none today — fully in-memory).
- [ ] `wss://` reverse-proxy config sample for LAN/production.
