// The browser playthrough (tests/e2e/run-scenario.mjs) does not draw every frame when there is no graphics card. It still has to draw the
// ones that matter: something new in view shows a late shader or a broken object, even if it is there for a single frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pageStep } from './e2e/run-scenario.mjs';

const THREE = createRequire(import.meta.url)('three');

// plays `n` frames; `script(frame, stage)` changes the scene before a frame. Returns the numbers of the frames that were drawn.
function drawnFrames({ n = 16, renderEvery = 4, script = () => {} }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 100), drawn = []; let frame = -1;
  const box = z => { const o = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); o.position.z = z; scene.add(o); return o; };
  const stage = { scene, camera, box, floor: box(-5) };
  scene.add(camera);
  globalThis.window = { __E2E: { t: 0 }, __MR: { THREE, scene, camera, player: { hp: 1, maxHp: 1 }, monsters: [], update() { script(++frame, stage); }, renderFrame() { drawn.push(frame); },
    renderer: { info: { programs: [], memory: { geometries: 0, textures: 0 } } } } };
  try { assert.equal(pageStep({ n, phase: 'test', renderEvery }).frames, n); } finally { delete globalThis.window; }
  return drawn;
}
const EVERY_4TH = [0, 4, 8, 12];
const with6 = [0, 4, 6, 8, 12];

test('with nothing new in view, every 4th frame is drawn; --draw-every 1 draws them all', () => {
  assert.deepEqual(drawnFrames({}), EVERY_4TH);
  assert.equal(drawnFrames({ renderEvery: 1 }).length, 16);
});

test('an object that exists for a single frame is drawn', () => {
  let o; assert.deepEqual(drawnFrames({ script(i, s) { if (i === 6) o = s.box(-3); if (i === 7) s.scene.remove(o); } }), with6);
});

test('an object behind the camera counts when it comes into view', () => {
  let o; assert.deepEqual(drawnFrames({ script(i, s) { if (i === 0) o = s.box(3); o.position.z = i === 6 ? -3 : 3; } }), with6);
  assert.deepEqual(drawnFrames({ script(i, s) { if (i === 0) s.box(3); s.camera.rotation.y = i === 6 ? Math.PI : 0; } }), with6, 'the camera turns towards it');
});

test('hidden objects and materials count when they are shown', () => {
  let o; assert.deepEqual(drawnFrames({ script(i, s) { if (i === 0) o = s.box(-3); o.visible = i === 6; } }), with6);
  assert.deepEqual(drawnFrames({ script(i, s) { if (i === 0) o = s.box(-3); o.material.visible = i === 6; } }), with6);
});

test('a changed material, another shape, instances and lights are new, too', () => {
  assert.deepEqual(drawnFrames({ script(i, s) { if (i === 6) s.floor.material.needsUpdate = true; } }), with6);
  assert.deepEqual(drawnFrames({ script(i, s) { if (i === 6) s.floor.geometry = new THREE.SphereGeometry(); } }), with6);
  assert.deepEqual(drawnFrames({ script(i, s) { if (i === 6) s.scene.add(new THREE.PointLight()); } }), with6);
  assert.deepEqual(drawnFrames({ script(i, s) { if (i === 6) { const m = new THREE.InstancedMesh(s.floor.geometry, s.floor.material, 1); m.frustumCulled = false; s.scene.add(m); } } }), with6);
});

test('in the frames that are not drawn the game still finds everything where it is', () => {
  let o; const stale = [];
  drawnFrames({ script(i, s) {
    if (i === 0) o = s.box(-3); else if (o.matrixWorld.elements[12] !== i - 1 || s.camera.matrixWorldInverse.elements[12] !== 1 - i) stale.push(i);
    o.position.x = s.camera.position.x = i;
  } });
  assert.deepEqual(stale, [], 'frames that saw older places of the box or the camera');
});
