# Mohás Roham 🏹

A first-person **archery wave-survival** game: you're the last archer in a
forest-night glade, holding off hordes of mossy trolls with a charged longbow
and a deep **elemental arrow system**. It builds into one self-contained HTML
file (Three.js r128, bundled by Vite), with an optional **2–4 player co-op**
server.

**▶ Play single-player: https://trollhunting.maydayprod.app/**

---

## Controls

| Input | Action |
|---|---|
| **Mouse** | Aim |
| **Hold Left Mouse** | Draw the bow · **release** to fire |
| **WASD** / arrows | Move · **Space** jump · **Shift** run · **Esc** pause (**Enter** resumes). Keys are read by position, so QWERTZ and AZERTY keyboards work the same way |
| **Q** | Dash in your movement direction (backwards when standing still) with a brief moment of invulnerability |
| **Right Mouse / F** | Melee swing · **Mouse wheel** cycles the arrow element (one notch or one touchpad swipe = one step) · **Tab** toggles the radar legend |
| **1–5** | Arrow element: `1` ALAP · `2` TŰZ 🔥 · `3` JÉG 🧊 · `4` MÉREG ☠️ · `5` VILLÁM ⚡ |
| **R** | VIHAR ultimate (when the meter is full) |
| **E** | Your wolf: send it at the troll you aim at · help it up · pet it when no troll is near |
| **Phone / touch** | Touch anywhere on the left side for a floating joystick (push it to the edge to run) · drag the right side **or the LŐ/FIRE button itself** to aim · hold **LŐ** to draw, release to fire · **UGR / KITÉR / ÜT** jump, dash, melee · **VIHAR** fills its ring and pulses when ready · element chips at the bottom · **FULL** fullscreen. Aiming slows slightly over a troll, Android phones vibrate on hits and kills, and the HUD scales to the screen. Landscape is the comfortable way to play; portrait works too. |
| **Gamepad** | Left stick move · right stick aim · **RT** draw/release · **RB / X** melee · **A** jump · **B** dash · **Y** VIHAR · **LB / D-pad** element · **L3** sprint · **Start** pause. Menus and the shop: **D-pad / left stick** moves the highlight, **A** presses it, **LB / RB** turns the help pages, **Start** continues. The HUD shows controller buttons while you play with one, and the pad rumbles (off with *Camera shake*) |
| **EN / HU** | Toggle the game language between English and Hungarian (`?lang=en` / `?lang=hu` also works) |

Above 1080p the HUD and the menus grow with the window, so they stay readable at 1440p and 4K.
The game aims for a steady 60 FPS: when the graphics card cannot keep up it lowers the internal
render resolution in small steps. On Medium and High a sharp filter scales the finished picture
back up; the HUD always stays at full resolution. **Settings → FPS counter** shows what your own
machine does: frame rate, internal resolution and the slowest frame of the last half second.
**Settings → Performance test · 20 s** plays the same fight on every machine, says in plain words how
smoothly the game runs there and which graphics setting suits it, and gives the numbers to copy.

Longer draw = stronger, faster arrow **and** stronger elemental effect.
Headshots deal double damage. Release the instant the crosshair ring turns
**gold** for a **perfect shot** (+30% damage), and chain quick kills to build a
**streak** score multiplier (up to ×2).

Mouse sensitivity, field of view, volume, invert-Y, damage numbers and screen
shake are adjustable in the **Settings** tab of the menu (and on the pause
screen); they are saved in the browser together with your best score.

Every **10th wave** is led by the **Troll King** — a giant with its own health
bar and a telegraphed ground slam (jump, dash, or back off to avoid it).
**VIHAR** now scales with the wave, triggers an element-specific field event
(full freeze, fire fields, gas clouds, a stunning lightning strike, or a
knock-back shockwave) and leaves you **overcharged** for a few seconds: faster
draw and reload, ×1.5 elemental power, and a short invulnerability window.

---

## The elemental system

**One element is a status; two elements together is a spell.** Read what a troll
already carries (aura / eye colour), swap element, and detonate it:

- 🔥 **TŰZ (fire)** — stacking burn-over-time that spreads to neighbours and sets trees alight
- 🧊 **JÉG (ice)** — slows, stacks to a full freeze, melts into wet/conductive ground
- ☠️ **MÉREG (poison)** — stacking damage-over-time + a lingering gas cloud; silences shaman heals
- ⚡ **VILLÁM (lightning)** — a hard stun that chains, much further through wet / clustered trolls

**Reactions:** 🧊+⚡ Fagytúltöltés · 🔥+🧊 Gőzrobbanás · 🔥+☠️ Mérges gyújtás ·
☠️+⚡ Galván permet · 🧊×3 Teljes fagy. Every troll type is weak or resistant to
different elements, the bow's charge scales potency, fast element-swaps grant a
**Resonance** bonus, and the **VIHAR** ultimate floods the whole field with your
equipped element. Full design + implementation notes: **[ELEMENTAL-SPEC.md](ELEMENTAL-SPEC.md)**.

---

## Run it locally

Troll locomotion uses articulated hips, knees, ankles, elbows and wrists, with
distance-driven strides and blended idle poses in both single-player and co-op.
Single-player melee clips follow the existing damage timing; casting, hit recoil
and death joint relaxation add follow-through without changing combat rules.
Elemental trails and status/zone particles use timed emission budgets, with
eased shockwaves, flickering lightning and growing ice shells.

Tests (after `npm install`):

- `npm test` — animation, combat, physics, level-plan, troll brain, wolf, static-world batching, view-culling, input, dynamic-resolution, co-op navigation, co-op simulation, client and server regressions, checks on the source itself (no silently swallowed errors, no file using the private names of another one) plus the check of both builds.
- `npm run build && npm run build:web && npm run test:e2e` — in headless Edge/Chrome: how the web
  version loads (also with broken downloads), then a scripted playthrough of the built game (waves, every element, the Forge, spells, freezes, the
  Troll King, VIHAR, dash, melee). It fails on page errors, on shaders compiled
  after the loading-screen warm-up (each is a visible hitch) and on runaway
  geometry growth. `node tests/e2e/run-scenario.mjs --gpu --profile spell,boss`
  prints per-phase frame times and CPU profiles. Without a graphics card every frame is still played, but only those
  with something new in view and every 4th in between are drawn (`--draw-every 1` draws them all); on Linux,
  `E2E_ANGLE=vulkan` halves the time once more if Mesa's software driver is installed (`apt install mesa-vulkan-drivers`).

### Single-player combat progression

The Forge now sells three bow variants alongside the starting Hunting Bow.
Ownership lasts for the current run; switching between owned bows is free, but
only possible in the Forge. Bow bonuses replace one another rather than stacking.

| Bow | Unlock / price | Identity |
| --- | --- | --- |
| Bone Recurve | Wave 5 / 1,000 points | Heavy hits, faster draw/reload, one extra base-arrow pierce |
| Living Bough | Wave 10 / 2,600 points | Fast draw/reload, an extra spread arrow, shorter spell cooldown |
| Runebow | Wave 15 / 4,200 points | Highest damage and stronger/faster-recharging spells; slower reload |

**Elemental Awakening** has three ranks, available at waves 5/10/15 for
800/1,600/2,800 points. With a rank purchased, fully drawing an elemental bow
automatically casts its signature spell when ready: advancing flame eruptions,
a frost-spire fan, a pulling poison vortex, or a lightning strike with chained
arcs. Higher ranks expand the actual patterns, coverage and pulse/chain counts.
Base shots, partial draws and releases during cooldown still fire arrows.
The same hold/release controls work on mouse, touch and gamepad; the HUD shows
the equipped bow and spell readiness. Spells retain absorption, resistances,
freeze vulnerability and elemental reactions, and their primary areas respect
solid cover. Visuals and delayed attacks use bounded pools/queues.

**The trolls think as a pack.** They spread out around you and take turns to
strike, hide behind the big ones and behind cover, jump aside when you aim at
them for too long, throw rocks at anybody camping on a deck, and after a few
victims they walk around a trap for the rest of the wave. Their element decides
how they fight: fire trolls charge and go berserk when half dead, ice trolls
raise a shield that arrows bounce off, poison trolls sneak behind your back and
leave a cloud, lightning trolls blink closer, shamans keep their distance and
heal. The tricks arrive gradually from wave to wave, and some trolls stay dumb
on purpose.

**A wolf fights at your side.** It walks with you, bites with the element in
your hand, pins the small trolls down, scares the pack with its howl and is
hard to kill: when it is knocked down it gets up again, sooner if you help.
Aim at a troll and press **E** to send it there; when no troll is near, the same
key pets it. It gains experience and keeps its level for the next game. Trolls
and wolf work the same way in co-op, where every player has a wolf of their own.

The Troll King has three health-based
phases, locked-direction charges, marked rockfalls, jumpable slams and later-phase
area denial. Warnings precede damage; attacks leave recovery windows granting
50% more direct arrow, spell and melee damage. Boss health is lower than the
former slam-only version. No new wave limit or ending is introduced.

The bow shop, Elemental Awakening and the Troll King are **single-player only**:
in co-op the server decides about weapons and damage, and those cards are hidden.

### Single-player
Play it at **[trollhunting.maydayprod.app](https://trollhunting.maydayprod.app)**, or build it yourself
(Node.js ≥ 22):

```bash
npm install
npm run dev        # → http://localhost:5175/mohas-roham.html (live reload, source maps)
npm run build      # → dist/mohas-roham.html — ONE self-contained file, opens from disk too
npm run build:web  # → dist-web/ — for a web server: small page, everything else in files of their own
```

The two builds are the same game. On the web the loading screen shows at once, the menu
needs 2.8 MB, the sounds (1 MB) come while the menu is open, and after an update the browser
downloads only what has changed (about 0.4 MB when only the game code did).

`dist/` and `dist-web/` are generated (not in git); the root `mohas-roham.html` is
only the source entry page and does not run on its own.

### Co-op (2–4 players, same network)
The co-op server lives in **[`mp-server/`](mp-server/)**. Start it one of two
ways, then open the printed URL and hit **QUICK PLAY** (or **CREATE** and share
the invite link).

**With Docker** (recommended — one command, isolated; the image builds the game itself):
```bash
cd mp-server
docker compose up -d --build
#  →  http://localhost:8090
```

**Without Docker** (Node.js ≥ 22):
```bash
npm install && npm run build:mp   # builds the game into mp-server/public/
cd mp-server
npm install
npm start
#  →  http://localhost:8080      (change it with  PORT=8090 npm start)
```

**Playing with friends on your LAN.** Invite links default to `localhost`, which
other devices can't reach. Copy **[`mp-server/.env.example`](mp-server/.env.example)**
to `mp-server/.env` and put your machine's LAN IPv4 in it:
```
HOST_IP=192.168.x.x
```
then (re)start the server — the lobby and in-game HUD will hand out
`http://192.168.x.x:PORT/...` links that work from any device on the network.
(`mp-server/.env` is git-ignored since it's machine-specific.)

The server limits how much one client may send and how many can connect; the
limits and their settings are in **[`mp-server/README.md`](mp-server/README.md)**.

> Co-op is **server-authoritative** (waves, monster sim, elemental status,
> reactions, chains, scoring) and strictly **opt-in** via `?room=CODE`.
> Every player of a room gets the same forest, and the server's trolls walk
> around its trees, rocks and walls. Hits, damage, traps, tar, wolves and the
> tactics of the trolls are all decided there. **Redeploy the server together
> with the game** (`npm run update` in `mp-server/`): an older one still works,
> but without those, and the waiting room says that it is out of date.
> Single-player behaves identically whether the server is running or not.

---

## GitHub Pages (single-player hosting)

The single-player game auto-publishes to GitHub Pages via
**[`.github/workflows/pages.yml`](.github/workflows/pages.yml)** on every push
to `main` that touches the game (`mohas-roham.html`, `src/`, the build config):
it runs the tests, builds `dist-web/`, publishes it with the page as `index.html`
— co-op is **not** hosted here, since it needs the WebSocket server.
Pull requests run the tests and the browser playthrough
([`.github/workflows/test.yml`](.github/workflows/test.yml)), on GitHub's machines
or on [one of your own](tools/ci-runner/README.md).
The build tag shown on the loading screen matches the deployed commit, so you
can always confirm you're playing the latest version.

---

## Project layout

| Path | What |
|---|---|
| `mohas-roham.html` | Source entry page: markup + one module script (`src/main.js`). |
| `src/game/` | The game, split by area; the files share one scope and run in file-name order ([`src/game/README.md`](src/game/README.md)). |
| `src/trollgen/` | Procedural troll generator (same one-scope scheme). |
| `src/styles/` | Stylesheets (HUD, Forge, menus, mobile). |
| `src/shared/` | Rules used by both the game and the co-op server: `config.js` (troll, bow, status and trap numbers), `level.js` (map plan, wave plans), `brain.js` (how trolls think), `pet.js` (the wolf), `push.js` (getting out of walls). |
| `src/three-setup.js` | three.js r128 + post-processing add-ons (+ `GLTFLoader` with the decoder of the packed models) as `window.THREE`. |
| `src/assets/props/` | AI-generated, game-optimized 3D props (`.glb`) and how they were made ([README](src/assets/props/README.md)). |
| `tools/props/` | Offline prop pipeline: `optimize.mjs` (simplify, WebP textures, rune glow map), `pack.mjs` (packed geometry, the last step of every model), `render.mjs` (preview), `to-webp.mjs`. Own `package.json`, not part of the game build. |
| `tools/ci-runner/` | The tests of GitHub Actions on your own machine, in a Docker box ([README](tools/ci-runner/README.md)). |
| `src/assets/vfx/`, `tools/vfx/` | Blender-made effects (fire burst, smoke puff, poison pool, dust poof, lightning impact): flipbook atlases plus their `.blend` files and headless build/render scripts ([README](tools/vfx/README.md)). |
| `build/concat-modules.js`, `module-map.js` | Vite plugin that joins a folder into one module (with source maps); the check that a file only uses what the others give. |
| `build/page-layout.js` | The two layouts of the built page (one file / page plus files) and the download half of the loading bar. |
| `tests/` | Unit tests (game rules, physics, rendering, co-op server), build test, `e2e/` browser playthrough + performance probe. |
| `ELEMENTAL-SPEC.md` | The elemental deepening design + implementation spec. |
| `elemental-ingame.js` | Canonical elemental cinematic-FX reference (`makeRichPool`/`EFX`). |
| `mp-server/*.js` | Node `ws` co-op server, everything decided on the server: `server.js` (connections, rooms, files), `sim.js` (the game loop), `combat.js`, `trolls.js`, `traps.js`, `pets.js`, `nav.js` (how trolls get around the map). |
| `mp-server/public/` | `net-client.js` (co-op glue), `index.html` lobby; the built game is copied in by `npm run build:mp` / the Docker build. |
| `mp-server/.env.example` | Template for `mp-server/.env` (`HOST_IP` for LAN invite links; the real `.env` is git-ignored). |

---

## Tech

Three.js r128 (bundled by Vite), procedural low-poly models & textures,
additive particle / shader-point FX pools. The look is built from a procedural
shader sky (stars, aurora, clouds, cratered moon), a custom filmic tone curve,
selective bloom plus a single final grade pass (4× MSAA on the high tier),
wind-animated instanced grass and canopies, drifting ground mist, moon shafts,
warm braziers against the cool moonlight, and rim-lit trolls.

The models are built procedurally at load time with a stylized, hand-made
look instead of raw primitives: smooth shading with crease-preserving normals,
chiselled boulders and tapered menhirs, sculpted trunks with roots and
branches under soft leaf-card canopies, conifers, bevelled planks and
braced crates, fluted pillars, layered mountain ridges, contact shadows under
props, and world-space painted materials (mossy rock, grooved bark, wood
grain, worn dirt paths in the ground). Trolls are generated with higher
tessellation (rounded limbs, bevelled brow plates) and a painted, mottled skin
shader; grass blades are curved, mushrooms spotted, litter leaf-shaped. Co-op: a dependency-light Node
(`ws`) server at ~20 Hz, buffered entity interpolation, and the place in the
fight is kept for 20 s when a connection breaks.
