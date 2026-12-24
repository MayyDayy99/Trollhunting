// Browser playthrough of the BUILT game (run `npm run build` first; E2E_DIR overrides the folder).
// Needs an installed Edge (Windows) or Chrome; set E2E_CHANNEL to pick another Playwright channel.
// Software WebGL is used by default so the result does not depend on the GPU (E2E_ANGLE=vulkan: a faster one, see run-scenario.mjs);
// E2E_GPU=1 uses the real GPU for performance numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runScenario } from './run-scenario.mjs';

const dir = process.env.E2E_DIR || 'dist';

test('scripted playthrough: no errors, no shader compiles after warm-up, no runaway allocations', { timeout: 40 * 60 * 1000 }, async () => {
  assert.ok(fs.existsSync(path.join(dir, 'mohas-roham.html')), `${dir}/mohas-roham.html missing (npm run build)`);
  const res = await runScenario({ dir, gpu: process.env.E2E_GPU === '1', log: s => process.stdout.write(`# ${s}\n`) });
  if (process.env.E2E_JSON) fs.writeFileSync(process.env.E2E_JSON, JSON.stringify(res, null, 2));

  assert.deepEqual(res.errors, [], 'page errors / console errors / failed requests');
  for (const p of res.phases) assert.equal(p.loopErr, null, `game loop error in ${p.phase}`);
  // a phase of a paused game tests nothing: only the Forge may stop it (open, or opened by the end of a wave)
  assert.deepEqual(res.phases.filter(p => !p.running && !/^(shop-open|wave-clear|cleanup-kill-all)$/.test(p.phase)).map(p => p.phase), [], 'the game stood still in these phases');
  assert.deepEqual(res.phases.filter(p => /\((not-ready|no-boss)\)/.test(p.phase)).map(p => p.phase), [], 'spells or boss attacks that never happened');
  assert.equal(res.runtimePrograms, 0,
    'shaders compiled after the warm-up (each is a visible hitch): ' + JSON.stringify(res.phases.flatMap(p => p.compiles.map(c => ({ phase: p.phase, ...c })))));
  const boss = res.phases.find(p => p.phase.startsWith('boss-spawn'));
  assert.ok(boss && boss.monsters > 0, 'the boss wave spawned trolls');
  assert.ok(res.looks.views > 40); assert.deepEqual(res.looks.failed, [], 'pictures that could not be drawn');
  assert.ok(res.looks.materials > 5); assert.equal(res.looks.mixed, 0, 'materials shared by instanced meshes with and without instance colours');
  assert.equal(res.ranged.length, 5, 'every ranged attack was tried');
  for (const a of res.ranged) {
    assert.ok(a.gap != null, `${a.attack}: never happened`);
    assert.ok(a.gap <= a.limit, `${a.attack}: starts ${a.gap} m away from the ${a.from}`);
    assert.ok(a.windup >= 0.4, `${a.attack}: only ${a.windup} s of visible wind-up`);
  }
  const last = res.phases[res.phases.length - 1];
  assert.ok(last.geometries - res.afterWarmup.geometries < 400, `geometry count keeps growing (${res.afterWarmup.geometries} -> ${last.geometries})`);
});
