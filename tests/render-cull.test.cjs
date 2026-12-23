// Kevesebb rajzolás, ugyanaz a kép (src/game/12-render-cull.js): a valódi forrás, valódi three.js r128 geometriákon.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const THREE = require('three');
const { between, game } = require('./source.cjs');
const SHARED = require('../src/shared/config.js');

const ctx = () => {
  const c = vm.createContext({ THREE, Math, console, Float32Array, Int32Array, Uint16Array, Uint32Array });
  vm.runInContext(between('function weldGeo(', 'RCULL=(function(){') + '\nObject.assign(globalThis,{weldGeo,evenInstanceColors,lodIndexInto,trollLodBuild,trollLodAdd,trollLodDrop,trollLodRange,TROLL_LODS,LOD_CELL,LOD_ROOM});', c);
  return c;
};
const paint = g => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c[i * 3] = Math.round(p.getX(i) * 4) / 8 + 0.5; g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
const corners = g => { const o = [], n = g.index ? g.index.count : g.attributes.position.count; for (let i = 0; i < n; i++) { const v = g.index ? g.index.getX(i) : i; o.push(Object.values(g.attributes).map(a => Array.from({ length: a.itemSize }, (_, k) => a.array[v * a.itemSize + k]))); } return o; };

test('welding keeps every triangle corner exactly where it was and only drops repeated vertices', () => {
  const c = ctx(), g = paint(new THREE.SphereGeometry(1, 16, 12).toNonIndexed()); g.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.25), 3));
  const before = corners(g), n = g.attributes.position.count, saved = c.weldGeo(g);
  assert.ok(saved > n * 0.7, `saved ${saved} of ${n}`); assert.equal(g.attributes.position.count, n - saved);
  const after = corners(g); assert.equal(after.length, before.length);
  before.forEach((q, i) => q.forEach((a, k) => a.forEach((v, j) => assert.ok(Math.abs(v - after[i][k][j]) < 6e-4, `corner ${i}`))));
});

test('hard edges stay hard, and geometry that cannot win or is not plain is left alone', () => {
  const c = ctx(), box = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4).toNonIndexed(), n = box.attributes.position.count;
  c.weldGeo(box); assert.equal(box.attributes.position.count, 6 * 25, 'faces do not share vertices across an edge'); assert.ok(n > 150);
  const ready = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4), p = ready.attributes.position; assert.equal(c.weldGeo(ready), 0); assert.equal(ready.attributes.position, p);
  const small = new THREE.PlaneGeometry(1, 1).toNonIndexed(); assert.equal(c.weldGeo(small), 0); assert.equal(small.index, null);
  const packed = new THREE.SphereGeometry(1, 16, 12).toNonIndexed(); packed.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(packed.attributes.position.count * 2), 2)); assert.equal(c.weldGeo(packed), 0);
});

test('instanced meshes that share a material either all have instance colours or none (three r128 throws otherwise)', () => {
  const c = ctx(), scene = new THREE.Scene(), rock = new THREE.MeshStandardMaterial(), leaf = new THREE.MeshStandardMaterial(), water = new THREE.MeshStandardMaterial(), geo = new THREE.BoxGeometry(1, 1, 1);
  const add = (mat, n, tint) => { const m = new THREE.InstancedMesh(geo, mat, n); if (tint) for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(0.5, 0.6, 0.7)); m.count = Math.min(n, 2); scene.add(m); return m; };
  const ripple = add(water, 2, false), pebbles = add(rock, 5, true), stones = add(rock, 7, false), wall = add([rock, water], 3, false), fern = add(leaf, 4, true), v = rock.version, w = leaf.version;
  assert.equal(c.evenInstanceColors(scene), 3, 'stones, wall, and the ripple that shares the second material of the wall');
  for (const m of [stones, wall, ripple]) assert.ok(m.instanceColor.count === m.instanceMatrix.count && m.instanceColor.array.every(q => q === 1), 'white, one per instance');
  assert.ok(Math.abs(pebbles.instanceColor.array[0] - 0.5) < 1e-6 && fern.instanceColor.count === 4, 'existing colours are kept');
  assert.ok(rock.version > v && leaf.version === w, 'only the mixed material is rebuilt');
  assert.equal(c.evenInstanceColors(scene), 0);
});

// egy troll-háló két csonttal: gömb (test) + vékony, kétoldalas lap (ruha)
function troll(c) {
  const body = new THREE.SphereGeometry(0.6, 48, 36), front = new THREE.PlaneGeometry(0.8, 0.8, 16, 16), back = front.clone().rotateY(Math.PI).translate(0, 0, -0.01), P = [], N = [], S = [], I = [];
  [[body, 0], [front, 1], [back, 1]].forEach(([g, b]) => { const o = P.length / 3; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) S.push(b, 0, 0, 0); for (const i of g.index.array) I.push(i + o); });
  const g = new THREE.BufferGeometry(), n = I.length, ix = new Uint16Array(Math.ceil(n * (1 + c.LOD_ROOM))); ix.set(I);
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(S, 4));
  g.setIndex(new THREE.BufferAttribute(ix, 1)); g.userData.lodN = n; g.setDrawRange(0, n); return { sm: { geometry: g }, n, I };
}

test('the two short troll lists get shorter, never join two bones or the two sides of thin cloth, and leave the full list intact', () => {
  const c = ctx(), { sm, n, I } = troll(c), m = {}; c.trollLodAdd(sm, m); const e = c.TROLL_LODS[0]; c.trollLodBuild(e);
  const ix = sm.geometry.index.array, P = sm.geometry.attributes.position.array, N = sm.geometry.attributes.normal.array, S = sm.geometry.attributes.skinIndex.array;
  assert.deepEqual(Array.from(ix.subarray(0, n)), I);
  assert.ok(e.r[1][1] < n * 0.75 && e.r[2][1] < e.r[1][1] * 0.75, `${n} > ${e.r[1][1]} > ${e.r[2][1]}`);
  for (const [at, cnt] of [e.r[1], e.r[2]]) { assert.equal(cnt % 3, 0); assert.ok(at + cnt <= ix.length);
    for (let i = at; i < at + cnt; i += 3) { const [a, b, d] = [ix[i], ix[i + 1], ix[i + 2]]; assert.ok(a !== b && b !== d && a !== d); assert.ok(S[a * 4] === S[b * 4] && S[b * 4] === S[d * 4], 'one bone');
      if (S[a * 4]) assert.ok(N[a * 3 + 2] === N[b * 3 + 2] && N[b * 3 + 2] === N[d * 3 + 2], 'cloth front and back stay apart');
      else { const v = [a, b, d].map(k => new THREE.Vector3(P[k * 3], P[k * 3 + 1], P[k * 3 + 2])), f = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])); assert.ok(f.normalize().dot(v[0].normalize()) > -0.2, 'faces outward'); } } }
  c.trollLodRange(e, 2); assert.deepEqual([sm.geometry.drawRange.start, sm.geometry.drawRange.count], Array.from(e.r[2])); c.trollLodRange(e, 0); assert.equal(sm.geometry.drawRange.count, n);
  c.trollLodDrop(m); assert.equal(c.TROLL_LODS.length, 0);
});

test('without room for a shorter list the troll simply keeps its full one', () => {
  const c = ctx(), { sm, n } = troll(c); sm.geometry.setIndex(new THREE.BufferAttribute(sm.geometry.index.array.slice(0, n + 30), 1)); c.trollLodAdd(sm, {}); const e = c.TROLL_LODS[0]; c.trollLodBuild(e);
  assert.equal(e.r[1], null); c.trollLodRange(e, 2); assert.deepEqual([sm.geometry.drawRange.start, sm.geometry.drawRange.count], [0, n]);
});

test('the CPU never drops a grass tuft that the grass shader would draw', () => {
  const L = vm.createContext({ SHARED, Math, Uint8Array, Float32Array, SPLAT_U: { uSplat: {} }, CAVE_FOOT: [0.5, 1.4, 2.3, 3.2, 4.1, 5.0, 5.9].map(ang => ({ ang })), CAVE_FRONT_R: 49.5, GROUND_Y: 0, performance: { now: () => 0 },
    THREE: { DataTexture: class { constructor(d) { this.data = d; } }, RGBAFormat: 0, LinearFilter: 0, ClampToEdgeWrapping: 0 }, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), lerp: (a, b, t) => a + (b - a) * t });
  vm.runInContext(between('const LEVEL=(function(){', '\n})();\n') + '\n})();\n' + between('function densMap(', 'function addGrass(') + '\nglobalThis.LEVEL=LEVEL; globalThis.dens=densMap();', L);
  assert.match(game, /gS=step\(h1,sm\.b\*\(0\.42\+0\.95\*cl\)\)/, 'the shader formula this test mirrors');
  const D = L.LEVEL.data, M = L.LEVEL.N, tex = (u, v) => { const x = u * M - 0.5, y = v * M - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, q = (a, b) => D[(Math.max(0, Math.min(M - 1, b)) * M + Math.max(0, Math.min(M - 1, a))) * 4 + 2] / 255; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g; };
  let seen = 0; for (let k = 0; k < 60000; k++) { const x = Math.random() * 110 - 55, z = Math.random() * 110 - 55, cl = 0.5 + 0.30 * Math.sin(x * 0.31 + 1.3) * Math.sin(z * 0.27 - 0.7) + 0.22 * Math.sin(x * 0.83 - z * 0.71), want = tex(x / 128 + 0.5, z / 128 + 0.5) * (0.42 + 0.95 * cl);
    const have = L.dens[(((z + 64) * 2) | 0) * 256 + (((x + 64) * 2) | 0)]; if (want > 0) seen++; assert.ok(have >= Math.min(1, want) - 1e-6, `(${x.toFixed(2)},${z.toFixed(2)}): ${have} < ${want}`); }
  assert.ok(seen > 10000);
});
