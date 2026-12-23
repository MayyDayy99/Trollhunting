# Mohás Roham: co-op server

2–4 archers in one arena, against the same waves of trolls. This server

- serves the game and its lobby over HTTP,
- keeps the rooms (4-character code, invite link, quick play) and talks to the players over a WebSocket at `/ws`,
- **runs the whole fight** 20 times a second: waves, trolls and their tactics, hits and damage, health, the STORM
  meter, the traps of the map and everybody's wolf. The browsers send what their player does and draw what comes back.

**Single-player does not need it.** Without `?room=CODE` in the address the game never connects anywhere and runs offline.

---

## Run it

### With Docker

```bash
cd mp-server
docker compose up -d --build
```

- **Lobby:** http://localhost:8090
- **Game (co-op):** http://localhost:8090/mohas-roham.html?room=ABCD
- **Health:** http://localhost:8090/healthz

The image builds the game itself, so the page and the server always belong together. `docker compose down` stops it.
For friends outside your network there is an opt-in Cloudflare tunnel, see the end of `docker-compose.yml`.

### Update it

```bash
cd mp-server
npm run update      # git pull --ff-only && docker compose up -d --build
```

The restart ends the running games; the players keep their results on the screen and are back in the waiting room with one
click. A page that was open during the update says that it has to be reloaded, and if the server is the older one, the
waiting room says so and names the command above.

### Without Docker (Node 22)

```bash
npm install && npm run build:mp   # in the repository root: builds the game into mp-server/public/
cd mp-server && npm install
npm start                         # http://localhost:8080
```

`npm run dev` restarts it after every change of the source. After `npm run build:mp` a running server serves the new game
at once, but new rules in `src/shared/` need a restart.

### Settings (environment variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT`, `HOST` | `8080`, `0.0.0.0` | Where it listens. |
| `HOST_IP` | – | LAN address for the invite links, if players open the lobby as `localhost`. |
| `TICK_HZ` | `20` | Steps and state frames per second. |
| `MSG_RATE` | `80` | Messages per second one socket may send on average (an honest client needs well under 50). |
| `MSG_BURST` | `400` | Messages it may send at once, e.g. the backlog after a short network stall. |
| `MAX_CLIENTS` | `400` | Open sockets on this server; more are refused with `503`. |
| `DEBUG` | – | `1`: logs every claim of a client that was refused, and why. |

Messages above the limit are dropped, and a socket that keeps flooding is closed. A socket that does not join a room within
15 seconds is closed too.

---

## Who decides what

| What | Who | How |
|---|---|---|
| Waves: when, how many, from which caves | server | announced ahead (`plan`), so that lanterns and radar show the way |
| Trolls: kind, element, path, tactics, attacks | server | `trolls.js`, `nav.js` and the shared brain (`src/shared/brain.js`); every blow is announced before it lands |
| Hits, damage, elements, reactions, score | server | see below |
| Health, healing orbs, the STORM meter, bloodlust | server | sent back in `state` |
| Spore pods, log traps, tar, stream, runestones | server | the client only says "my arrow hit this trap" |
| Wolves: where they are, what they bite | server | the same rules as alone (`src/shared/pet.js`); fetch, call and stroke are requests |
| The map | client | every client of a room builds the same one; START sends its obstacles to the server |
| Own movement and aim, moment of the shot | client | without delay; the server checks what is possible |

**A hit** is a claim: "my arrow no. 7 hit troll m12 in the head". The server knows when, from where, in which direction and
how strongly arrow 7 was shot, and where every troll stood in the last three seconds. It accepts the claim if the arrow can
have been there, works out the damage itself and uses each arrow only as often as an arrow can hit. Shots faster than the bow
allows, invented hits, damage or healing come to nothing. An honest hit is not refused even with a delay of 0.3 s and stalls
in the connection (`tests/coop-sim.test.mjs`).

## Coming late, and lost connections

- A page joins the room when its loading screen is over. Until then nobody sees that player, and no troll attacks them. If a run
  is already going on, they are in it at once.
- When a connection breaks during a run, the server keeps the place, the health, the STORM meter and the wolf for 20 seconds.
  Meanwhile the archer is out of the picture and nobody can hurt them. If they were the last one standing, the world waits.
- The page reconnects by itself every 1.5 seconds, also when the connection dies without a word (nothing heard for 4 seconds).
  Whoever is back within the 20 seconds goes on as if nothing had happened, later as a new archer with full health and an empty meter.
- Closing the page frees the place at once. In a full room a newcomer gets the place of somebody whose connection was lost.

---

## Messages

JSON over WebSocket, `{ "t": <type>, ... }`. All fields are described at the top of `server.js`; both sides name their version
in `proto` (`src/shared/config.js`).

| Client → server | |
|---|---|
| `join` | room code (or `quick`), name, a secret token to get the place back after a lost connection, the wolf |
| `player_state` | where I am, where I look, how far the bow is drawn, which element |
| `arrow_fired`, `hit`, `trap`, `land` | arrow no. `s` was shot; it hit a troll, a trap, or landed there |
| `melee`, `ult`, `pet` | a blow with the bow, the STORM, an order to the wolf |
| `start`, `respawn`, `chat`, `guard` | START for everybody (with the obstacles of the map), back into the running game, text, "this troll has no free hand for a rock" |

| Server → client | |
|---|---|
| `hello`, `welcome` | greeting; everything a new player needs, with the `build` label of the game served here |
| `room_state`, `room_start` | who is in the room; the game starts |
| `spawn_wave`, `plan` | a wave starts; where the next one will come from |
| `state` | 20 times a second: players, trolls, wolves, score, how many are still to come |
| `monster_fx` | what is to be seen and heard: blows, spells, deaths, traps, tricks of the trolls, wolves. Display only |
| `hit`, `arrow_fired`, `player_down`, `peer_joined`, `peer_left`, `chat`, `error` | |

A client from before protocol 2 is still let in, but it cannot use the traps and does not draw the wolves.

---

## Files

| Path | What |
|---|---|
| `server.js` | HTTP, WebSocket, rooms, limits, the tick. The protocol is documented at its top. |
| `sim.js` | One game: messages, waves, steps, what goes into `state`. No sockets and no clock in it, so tests can run whole waves in a moment. |
| `trolls.js`, `nav.js` | The trolls: kinds, spawning; how they get around the obstacles and what they see. |
| `combat.js` | Arrows, hits, elements, reactions, zones, the STORM. |
| `traps.js`, `pets.js` | Traps and runestones of the map; the wolves. |
| `public/index.html` | Lobby: create or join a room. |
| `public/net-client.js` | The browser's end of the connection: `connectCoop()` with hooks, reconnects by itself, also when the server falls silent. |
| `public/mohas-roham.html`, `public/assets/` | The built game: the page, and its code, models, pictures and sounds (made by `npm run build:mp` or the Docker build, not in git). The names in `assets/` contain a hash, so browsers keep those files and download only what an update has changed. |
| `../src/shared/` | Rules and numbers the game and the server have in common. |

Tests (`npm test` in the repository root): `coop-sim` (the rules), `coop-server` (sockets, rooms, limits), `coop-nav` (paths),
`coop-client` (both ends speak the same protocol, every effect has its picture).

---

## Behind a domain

`ws://` is fine on `http://localhost`. On the internet put the server behind a TLS terminator (nginx, Caddy, a tunnel):
browsers block `ws://` from an `https://` page, and `net-client.js` switches to `wss://` by itself on one.
