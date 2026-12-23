// The replaced lighting pieces of three.js (src/game/03-light-shader.js) must give the same numbers as the originals:
// the GLSL text is turned into JavaScript, run, and compared with the textbook formulas.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const THREE = require('three');
const { between } = require('./source.cjs');

const patched = isWebGL2 => {
  const C = { ...THREE.ShaderChunk };
  vm.runInNewContext(between('const HW_SHADOW=', '/* r128 bump:'), { THREE: { ShaderChunk: C }, renderer: { capabilities: { isWebGL2 } }, logErr: (where, e) => { throw e; }, Error });
  return C;
};
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };
// scalar GLSL -> JavaScript: declarations lose their type, `s = expr, t = expr` lists stay as they are
const js = s => s.replace(/\b(float|vec3|vec4)\s+(?=\w+\s*=)/g, 'let ').replace(/shadowCoord\.xyz \/ shadowCoord\.w/, 'over(shadowCoord)');
const lib = { abs: Math.abs, sqrt: Math.sqrt, max: Math.max, exp2: x => 2 ** x, fract: x => x - Math.floor(x), saturate: x => Math.min(1, Math.max(0, x)), dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], vec3: (...a) => a, EPSILON: 1e-6, RECIPROCAL_PI: 1 / Math.PI };
const run = (args, body) => new Function(...Object.keys(lib), ...args, body).bind(null, ...Object.values(lib));

test('four filtered shadow reads give exactly the soft 4x4 filter', () => {
  const src = patched(true).shadowmap_pars_fragment;
  assert.match(src, /uniform highp sampler2DShadow directionalShadowMap\[/);
  const head = 'float getShadow( highp sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {', body = js(cut(src, head, 'float getShadow( sampler2D').slice(head.length).replace(/\}\s*$/, ''));
  const W = 32, r = rng(9), depth = Array.from({ length: W * W }, () => r()), at = (i, j) => depth[Math.min(W - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
  let reads = 0; const over = q => ({ x: q.x / q.w, y: q.y / q.w, z: q.z / q.w });
  const textureLod = (_, [u, v, z]) => { reads++; const x = u * W - 0.5, y = v * W - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, c = (a, b) => (z <= at(a, b) ? 1 : 0); return (c(i, j) * (1 - f) + c(i + 1, j) * f) * (1 - g) + (c(i, j + 1) * (1 - f) + c(i + 1, j + 1) * f) * g; };
  const get = run(['over', 'textureLod', 'shadowMap', 'shadowMapSize', 'shadowBias', 'shadowRadius', 'shadowCoord'], body).bind(null, over, textureLod);
  // three.js PCFSoftShadowMap: a box three texels wide, slid over the map without steps
  const soft = (u, v, z) => { const x = u * W + 0.5, y = v * W + 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j; let s = 0; for (let b = -2; b < 2; b++) for (let a = -2; a < 2; a++) s += (z <= at(i + a, j + b) ? 1 : 0) * (a === -2 ? 1 - f : a === 1 ? f : 1) * (b === -2 ? 1 - g : b === 1 ? g : 1); return s / 9; };
  let mid = 0; for (let k = 0; k < 20000; k++) { const u = r(), v = r(), z = r(), w = 0.5 + r(), got = get(null, { x: W, y: W }, 0.002, 1, { x: u * w, y: v * w, z: z * w, w }), want = soft(u, v, z + 0.002); if (z + 0.002 > 1) { assert.equal(got, 1); continue; } if (want > 0.05 && want < 0.95) mid++; assert.ok(Math.abs(got - want) < 1e-9, `(${u.toFixed(3)},${v.toFixed(3)},${z.toFixed(3)}): ${got} instead of ${want}`); }
  assert.ok(mid > 5000, 'the comparison covers real half-shadows'); reads = 0; get(null, { x: W, y: W }, 0, 1, { x: 0.4, y: 0.6, z: 0.5, w: 1 }); assert.equal(reads, 4);
  for (const [x, y, z] of [[-0.01, 0.5, 0.5], [1.01, 0.5, 0.5], [0.5, -0.01, 0.5], [0.5, 1.01, 0.5], [0.5, 0.5, 1.01]]) assert.equal(get(null, { x: W, y: W }, 0, 1, { x, y, z, w: 1 }), 1, 'outside the map everything is lit');
});

test('the shorter highlight formula equals GGX with the half vector', () => {
  const C = patched(true), head = 'float nl = dot(', body = js(cut(C.lights_physical_pars_fragment, head, '#endif')).replace('reflectedLight.directSpecular +=', 'return');
  const get = run(['geometry', 'directLight', 'material', 'dotNL', 'irradiance', 'clearcoatDHR'], body), r = rng(4), sat = lib.saturate, dot = lib.dot;
  const unit = () => { for (;;) { const v = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1], l = Math.hypot(...v); if (l > 0.1 && l < 1) return v.map(x => x / l); } };
  let bright = 0; for (let k = 0; k < 40000; k++) {
    const n = unit(), l = unit(), v = unit(), rough = 0.0525 + 0.9475 * r(), f0 = r(), nl = sat(dot(n, l)), nv = sat(dot(n, v)); if (dot(l, v) < -0.995) continue;   // looking straight into the light: the half vector itself is undefined
    const len = Math.hypot(l[0] + v[0], l[1] + v[1], l[2] + v[2]), h = l.map((x, i) => (x + v[i]) / len), nh = sat(dot(n, h)), lh = sat(dot(l, h)), a = rough * rough, a2 = a * a;
    const F = f0 + (1 - f0) * 2 ** ((-5.55473 * lh - 6.98316) * lh), G = 0.5 / Math.max(nl * Math.sqrt(a2 + (1 - a2) * nv * nv) + nv * Math.sqrt(a2 + (1 - a2) * nl * nl), 1e-6), D = a2 / Math.PI / (nh * nh * (a2 - 1) + 1) ** 2;
    const want = nl * F * G * D, got = get({ normal: n, viewDir: v }, { direction: l }, { specularRoughness: rough, specularColor: f0 }, nl, nl, 0); if (want > 0.01) bright++;
    assert.ok(Math.abs(got - want) <= 1e-6 + want * 1e-5, `roughness ${rough.toFixed(3)}, n.l ${nl.toFixed(3)}, n.v ${nv.toFixed(3)}: ${got} instead of ${want}`);
  }
  assert.ok(bright > 5000);
});

test('light fades with the square of the distance ratio, like the power function did with exponent 2', () => {
  const s = patched(true).bsdfs, body = js(cut(s, 'float k = saturate(', '}')), get = run(['lightDistance', 'cutoffDistance'], body);
  for (let d = 0; d < 40; d += 0.37) assert.ok(Math.abs(get(d, 36) - Math.min(1, Math.max(0, 1 - d / 36)) ** 2) < 1e-12);
  assert.match(s, /cutoffDistance > 0\.0 && decayExponent > 0\.0/, 'a light without a range still does not fade');
});

test('what is always zero in this game is gone, and WebGL1 keeps the old shadow lookup', () => {
  const C = patched(true), old = patched(false);
  assert.doesNotMatch(C.lights_fragment_begin, /getLightProbeIrradiance/);
  assert.match(C.lights_physical_pars_fragment, /#ifdef USE_ENVMAP\n#define RE_IndirectSpecular RE_IndirectSpecular_Physical\n#endif/);
  assert.equal(old.shadowmap_pars_fragment, THREE.ShaderChunk.shadowmap_pars_fragment); assert.equal(old.bsdfs, C.bsdfs);
});
