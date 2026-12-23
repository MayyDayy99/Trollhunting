# How the game opts into co-op

**Single-player stays the default and keeps working offline.** Co-op is something the game *opts into* at runtime when
a room is present in the URL. The game's co-op code lives in `src/game/29-coop.js` (and `src/coop-loader.js`);
the server hosts the built single-file game in `public/` (`npm run build:mp` or
the Docker build). Rules and numbers both sides must agree on are in `src/shared/`,
which the server imports, too.

## The opt-in switch: `?room=CODE`

The game decides co-op vs. single-player from the URL query string:

```
mohas-roham.html              -> single-player (offline)
mohas-roham.html?room=ABCD    -> co-op: connect, join room "ABCD"
mohas-roham.html?room=NEW     -> co-op: connect, let the server assign a code
```

`net-client.js` never touches the DOM or the game's globals; it only calls hooks
you pass in. So when there's no `?room`, you never even import/initialise it, and
the game runs exactly as before.

## The network client (`public/net-client.js`)

`src/coop-loader.js` imports it only when `?room` exists, and only finds it when the page comes from the co-op server.

```js
const coop = connectCoop({
  room: 'ABCD', name: 'Archer', touch: false,
  pet: () => ({ on: true, coat: 'moss', name: 'Moha', lv: 3 }),   // asked at every (re)connection
  onWelcome: (info) => {},    // everything about the room: players, trolls, traps, wave, phase
  onState:   (s)    => {},    // 20 times a second
  onHit:     (h)    => {},    // confirmed hit: h.dmg, h.killed, h.score, h.id (who)
  onMonsterFx: (list) => {},  // what is to be seen and heard since the last state
});

coop.sendInput({ pos, yaw, pitch, k: drawn, el });                      // every frame; sends at most 20 a second
coop.sendShot({ s: 7, from, dir, charge, power: charge, perfect, el }); // arrow no. 7
coop.sendHit({ s: 7, monsterId, zone: 'h' });                           // ...hit a troll in the head ('b' body, 'l' leg)
coop.sendTrap({ s: 7, k: 'pod', i: 2 });                                // ...or a trap
```

More hooks: `onRoomState`, `onRoomStart`, `onSpawnWave`, `onPlan`, `onArrow`, `onPeerJoined`, `onPeerLeft`, `onPlayerDown`,
`onChat`, `onError`, `onOpen`, `onClose`. Damage, health and score are never sent: the server works them out (`README.md`).
In the game every call is behind `coop &&`, so without a room there is no networking at all.

## How the game uses it (`src/game/29-coop.js`, `29-coop-fx.js`, `29-coop-avatar.js`)

- **The map** is built from fixed random seeds when `?room=` is present
  (`worldSeed` in `00-core.js`), so every player of a room sees the same trees and
  rocks. Whoever presses START sends the obstacles to the server (`coopMap`).
- **Trolls** live in the same `monsters[]` array as in single-player, marked with
  `coopRemote` and a `netId`; the local AI, spawner and death logic skip them.
  `coopInterp` moves them, `coopAct` plays their turning, strikes and spells, and `COOP_FX` turns the events of the
  server into pictures and sounds, one entry for each kind.
- **Peers** are full archer figures (`AVATAR`) that aim, walk and fall like the
  player does; their wolves are drawn by `26-wolf.js` like the own one.
- Wave, score, the own health, the STORM meter and the traps come from the server.

None of this affects single-player, which keeps using the local arrays.
