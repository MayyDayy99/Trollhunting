// How the trolls of a co-op room get around the map on the server (mp-server/nav.js): they reach the player, never walk
// through what is solid, and neither bite nor shoot through it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readMap, walk, settle, sees } from '../mp-server/nav.js';

const { between } = createRequire(import.meta.url)('./source.cjs');

const DT = 0.05;
const troll = (x, z, scale = 1) => ({ scale, pos: { x, y: 0, z } });
const eye = (x, z, feet = 0) => ({ x, y: feet + 1.7, z });
// How deep a troll of this size stands in the walls of the map (m).
const depth = (map, m) => Math.max(0, ...map.walls.map(s => { const r = 0.55 * m.scale, { x, z } = m.pos;
  return s.r ? s.r + r - Math.hypot(x - s.x, z - s.z) : Math.min(x - s.minX, s.maxX - x, z - s.minZ, s.maxZ - z) + r; }));
// Walks until the troll stands in front of the player. Returns the seconds it took (Infinity: never arrived).
function chase(map, m, player, speed, limit, check) {
  for (let t = 0; t < limit; t += DT) {
    const dx = player.x - m.pos.x, dz = player.z - m.pos.z, d = Math.hypot(dx, dz), seen = sees(map, m, player, DT);
    if (d <= 2.2 && seen) return t;
    walk(map, m, dx / d, dz / d, Math.min(speed * DT, d), d, DT);
    if (check) check(m, t);
  }
  return Infinity;
}

test('the map of the client is read defensively', () => {
  const map = readMap([[1, 2, 0.5, 3], [0, 4, 0, 1, 99], [0, 4, 0, 4, 4.1, 3.6], 'x', null, [1, 2, -1, 3], [1, 2, NaN, 3], [1, 2, 1e9, 3], [4, 0, 0, 1, 2], [1, 2, 3], [1, 2, '3', 4], { length: 4 }]);
  assert.deepEqual([map.walls.length, map.decks.length], [2, 1], 'cylinders and boxes are walls, a box with a bottom is a deck');
  for (const nothing of [undefined, null, {}, 'map', [], [[1, 2]], [[0, 4, 0, 4, 4.1, 3.6]]]) assert.equal(readMap(nothing), null);
  assert.ok(readMap(Array.from({ length: 5000 }, () => [1, 2, 0.5, 3])).walls.length <= 800, 'the number of shapes is limited');
});

test('without a map (an older client) the trolls walk straight, as before', () => {
  const m = troll(10, 0); walk(null, m, -1, 0, 0.1, 10, DT); settle(null, m);
  assert.deepEqual([m.pos.x, m.pos.z], [9.9, 0]); assert.equal(sees(null, m, eye(0, 0), DT), true);
});

test('a long wall is walked around, on the short way and without cutting its corners', () => {
  const map = readMap([[-6, 6, -0.5, 0.5, 99]]), m = troll(2, 12), player = eye(0, -8); let worst = 0;
  const t = chase(map, m, player, 2, 60, x => { worst = Math.max(worst, depth(map, x)); });
  assert.ok(t < 20, `arrived after ${t} s (the shortest way takes about 11 s)`); assert.ok(worst < 0.01, `stood ${worst} m deep in the wall`);
});

test('a forest: everybody arrives, nobody walks through a trunk', () => {
  let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, trees = [];
  while (trees.length < 160) { const a = rnd() * 6.283, r = 8 + rnd() * 38; trees.push([Math.cos(a) * r, Math.sin(a) * r, 0.4 + rnd() * 0.8, 9]); }
  const map = readMap(trees); let worst = 0, longest = 0;
  for (let k = 0; k < 40; k++) {
    const a = k / 40 * 6.283, m = troll(Math.cos(a) * 50, Math.sin(a) * 50, 0.8 + (k % 4) * 0.3);
    const t = chase(map, m, eye(0, 0), 2.5, 90, (x, now) => { if (now > 0.5 && !(x.nav.pass > 0)) worst = Math.max(worst, depth(map, x)); });
    longest = Math.max(longest, t);
  }
  assert.ok(longest < 45, `the last one arrived after ${longest} s (straight: 19 s)`); assert.ok(worst < 0.05, `stood ${worst} m deep in a tree`);
});

test('a troll that is too wide for the gaps still gets out of a ring of columns (otherwise the wave never ends)', () => {
  const ring = Array.from({ length: 9 }, (_, i) => { const a = -0.2 - i / 8 * 2.75; return [Math.cos(a) * 3.4, Math.sin(a) * 3.4, 0.5, 4.4]; });
  const map = readMap(ring), t = chase(map, troll(0, 0, 1.7), eye(0, -14), 1.2, 60);
  assert.ok(t < 45, `out and arrived after ${t} s`);
});

test('trees, walls and deck floors hide the player, low crates and the rock under the player do not', () => {
  const at = (shapes, m, player) => sees(readMap([[90, 90, 0.5, 3], ...shapes]), m, player, DT);
  assert.equal(at([], troll(0, 10), eye(0, 0)), true);
  assert.equal(at([[0, 5, 0.6, 8]], troll(0, 10), eye(0, 0)), false, 'behind a tree');
  assert.equal(at([[-3, 3, 4.5, 5, 0.9]], troll(0, 10), eye(0, 0)), true, 'over a parapet');
  assert.equal(at([[0, 0, 1.2, 1.5]], troll(0, 1.8), eye(0, 0, 1.5)), true, 'on top of a rock');
  const deck = [-2.5, 2.5, -2.5, 2.5, 4.1, 3.6];
  assert.equal(at([deck], troll(0.5, 0.5), eye(0, 0, 4.1)), false, 'through the floor');
  assert.equal(at([deck], troll(0, 11), eye(0, 1.5, 4.1)), true, 'from a distance, over the edge of the deck');
  assert.equal(at([deck], troll(0, 8), eye(0, 0)), true, 'under the deck, both on the ground');
});

test('trolls pushed by each other do not end up in a wall, and nobody backs out of the arena', () => {
  const map = readMap([[-6, 6, -0.5, 0.5, 99]]), m = troll(0, 1.05); walk(map, m, 1, 0, 0.05, 5, DT);
  m.pos.z = 0.7; settle(map, m); assert.ok(depth(map, m) < 0.001);
  const far = troll(50, 0); for (let i = 0; i < 400; i++) walk(map, far, 1, 0, 0.1, 5, DT);
  assert.ok(Math.hypot(far.pos.x, far.pos.z) <= 55.001, `went out to ${far.pos.x} m`);
});

test('every player of a room builds the world from the same random numbers; single-player and the time after loading stay random', () => {
  const real = Math.random, code = between('const COOP_MAP=', 'const remap =', 'world seed'), load = search => new Function('location', 'Math', code + '\nreturn worldSeed;')({ search }, M);
  const M = Object.assign(Object.create(Math), { random: real }), row = () => Array.from({ length: 50 }, () => M.random());
  const seed = load('?room=AB12'); seed(1); const a = row(); seed(2); const b = row(); seed(1); assert.deepEqual(row(), a); assert.notDeepEqual(a, b);
  assert.ok(a.every(v => v >= 0 && v < 1) && Math.abs(a.reduce((x, y) => x + y) / 50 - 0.5) < 0.15); seed(0); assert.equal(M.random, real);
  for (const search of ['', '?room=', '?x=room']) { load(search)(1); assert.equal(M.random, real, `"${search}" is not a co-op link`); }
});

test('the server understands the map the client sends: what trolls bump into, and the decks over their heads', () => {
  const SOLIDS = [
    { kind: 'cyl', x: 3, z: 4, r: 0.5, top: 6, bottom: 0, mob: true }, { kind: 'cyl', x: 9, z: 9, r: 1, top: 0, atop: 1.4, bottom: 0, mob: true },   // tree, rock
    { kind: 'box', minX: -1, maxX: 1, minZ: -2, maxZ: 2, top: 0, bottom: 0, mob: true },                                                          // wall without a top: as high as it gets
    { kind: 'box', minX: 5, maxX: 8, minZ: 5, maxZ: 8, top: 4.1, bottom: 3.8, abot: 3.6, climb: true },                                             // deck
    { kind: 'box', minX: 5, maxX: 8, minZ: 8, maxZ: 8.1, top: 5.1, bottom: 4.1 }, { kind: 'cyl', x: 1, z: 1, r: 1, top: 0.3, bottom: 0 },           // railing, step: no business of the trolls
    { kind: 'cyl', x: 70, z: 0, r: 1, top: 6, bottom: 0, mob: true },                                                                               // outside the arena
  ];
  const sent = new Function('SOLIDS', 'OVERHEAD', between('function coopMap(){', '\n\n', 'co-op map') + '\nreturn coopMap();')(SOLIDS, 2.2), map = readMap(JSON.parse(JSON.stringify(sent)));
  assert.deepEqual(map.walls.map(s => [s.r || 0, s.top]), [[0.5, 6], [1, 1.4], [0, 99]]);
  assert.deepEqual(map.decks.map(s => [s.minX, s.maxZ, s.top, s.bot]), [[5, 8, 4.1, 3.6]]);
});
