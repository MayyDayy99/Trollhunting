// The one-click performance test (Settings): the numbers, the verdict and the texts behind them. The run itself is covered by the browser test.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { between } = require('./source.cjs');

const ctx = vm.createContext({ I18N: { hu: {}, en: {} }, Math });
vm.runInContext(between('I18N.hu.bench={', '/* ---- kiértékelés vége ---- */') + '\nthis.out={benchStats,benchHz,benchVerdict,gpuShort};', ctx);
const { benchStats, benchHz, benchVerdict } = ctx.out;
const frames = (n, ms) => Array(n).fill(ms / 1000);
const base = { tier: 'high', fps: 60, low: 56, worst: 19, cpu: 5, gpu: 11, res: 1, goal: 60 };
const verdict = (o) => { const v = benchVerdict({ ...base, ...o }); return [v.k, v.to]; };

test('frame times become an average, the slowest 1% and the longest frame', () => {
  const s = benchStats([...frames(297, 1000 / 60), ...frames(3, 100)]);
  assert.ok(Math.abs(s.fps - 300 / (297 / 60 + 0.3)) < 1e-6); assert.ok(Math.abs(s.low - 10) < 1e-6); assert.ok(Math.abs(s.worst - 100) < 1e-6);
  assert.equal(benchStats([]).fps, 0);
  const one = benchStats([0.5]); assert.deepEqual([one.fps, one.low, one.worst], [2, 2, 500]);
});

test('the refresh rate comes from the quickest frames, or stays unknown', () => {
  assert.equal(benchHz([...frames(60, 16.67), ...frames(20, 33.3)]), 60);
  assert.equal(benchHz([...frames(20, 6.95), ...frames(80, 13.9)]), 144);
  assert.equal(benchHz(frames(40, 20)), 50);
  assert.equal(benchHz(frames(40, 26)), null, 'the machine never reached the rate of the display');
  assert.equal(benchHz(frames(5, 16.67)), null, 'too few frames');
});

test('the verdict names the bottleneck and only suggests a setting that helps', () => {
  assert.deepEqual(verdict({}), ['good', null]);
  assert.deepEqual(verdict({ res: 0.85 }), ['soft', null]);
  assert.deepEqual(verdict({ res: 0.6 }), ['soft', 'medium']);
  assert.deepEqual(verdict({ tier: 'medium', res: 0.6 }), ['soft', null], 'the lowest setting loses the lights: not worth it for sharpness');
  assert.deepEqual(verdict({ fps: 41, low: 30, res: 0.5 }), ['gpu', 'medium']);
  assert.deepEqual(verdict({ tier: 'low', fps: 41, low: 30, res: 0.5 }), ['gpuMin', null]);
  assert.deepEqual(verdict({ fps: 41, low: 30, cpu: 21 }), ['cpu', null]);
  assert.deepEqual(verdict({ low: 20 }), ['jerk', null]);
  assert.deepEqual(verdict({ worst: 300 }), ['jerk', null]);
  assert.deepEqual(verdict({ fps: 49, low: 45, goal: 50 }), ['good', null], 'a 50 Hz display is not a slow machine');
  // a higher setting is offered only with a measured graphics card that has room for it
  assert.deepEqual(verdict({ tier: 'medium', gpu: 4 }), ['good', 'high']);
  assert.deepEqual(verdict({ tier: 'low', gpu: 3 }), ['good', 'medium']);
  assert.deepEqual(verdict({ tier: 'medium', gpu: 9 }), ['good', null]);
  assert.deepEqual(verdict({ tier: 'medium', gpu: null }), ['good', null]);
  assert.deepEqual(verdict({ tier: 'medium', gpu: 4, cpu: 13 }), ['good', null]);
});

test('the graphics card is shown by its name', () => {
  const name = ctx.out.gpuShort;
  assert.equal(name('ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x000028A1) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'NVIDIA GeForce RTX 4050 Laptop GPU');
  assert.equal(name('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'), 'Apple M2');
  assert.equal(name('ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)'), 'Mesa Intel(R) UHD Graphics 620 (KBL GT2)');
  assert.equal(name('Adreno (TM) 740'), 'Adreno (TM) 740');
  assert.equal(name(''), '');
});

test('every verdict has a headline and a sentence in both languages', () => {
  const { hu, en } = ctx.I18N, shape = (v) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape(v[k])])) : [...v.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join());
  assert.deepEqual(shape(hu.bench), shape(en.bench), 'same keys, same placeholders');
  for (const k of ['good', 'soft', 'jerk', 'gpu', 'gpuMin', 'cpu']) { assert.ok(hu.bench.head[k], k); assert.ok(hu.bench.say[k], k); }
});
