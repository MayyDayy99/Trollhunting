// Dynamic resolution: the controller must settle at the display rate, leave CPU-bound frames alone and not oscillate.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { between, game } = require('./source.cjs');

const code = between("const DYN_KEY='mr_dynres'", '// a HDR-láncban az effekt-fényeket', 'dynamic resolution');

// A machine: GPU time = fixed + fill * scale^2 (ms at full resolution), main-thread time, display rate.
function machine({ fixed, fill, cpu = 4, hz = 60, hdr = true, dpr = 1, hitch = 0, stored = null }) {   // hitch: share of frames delayed by something else
  const store = stored == null ? {} : { mr_dynres: String(stored) };
  const canvas = { width: 0, height: 0, style: { width: '' } };
  let pr = 1;
  const sizes = [];
  const c = vm.createContext({
    Math, parseFloat, MOBILE_INPUT: false, running: true, document: { hidden: false }, devicePixelRatio: dpr, innerWidth: 2560, innerHeight: 1440, bloomOn: hdr,
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    clamp: (x, a, b) => Math.max(a, Math.min(b, x)), toast() {}, tr: s => s, scene: { traverse() {} },
    HDR: { setSize: (w, h) => sizes.push([Math.floor(w), Math.floor(h)]) },
    renderer: {
      domElement: canvas, getContext: () => ({ getParameter: () => 'Test GPU', RENDERER: 1 }), getPixelRatio: () => pr, setPixelRatio: v => { pr = v; },
      setSize: (w, h) => { canvas.width = Math.floor(w * pr); canvas.height = Math.floor(h * pr); canvas.style.width = `${w}px`; canvas.resizes = (canvas.resizes || 0) + 1; },
    },
  });
  vm.runInContext(`${code};globalThis.api={tick:dynResTick,sync:syncRenderSize,scale:()=>dynScale,base:v=>{gfxBasePr=v},points:()=>PT_U.value};`, c);
  c.api.base(Math.min(dpr, 1.5));
  c.api.sync();
  const vs = 1000 / hz;
  let now = 0, done = 0, seed = 5, late = 0;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const history = [];
  function run(seconds) {   // frames are shown at the first refresh after both the GPU and the main thread are ready
    const end = now + seconds * 1000;
    let frames = 0;
    const t0 = now;
    while (now < end) {
      const s = c.api.scale(), work = Math.max(fixed + fill * s * s, cpu) + (rnd() < hitch ? 40 : 0);
      done = Math.max(done, now) + work;
      const next = Math.max(now + vs, Math.ceil(done / vs - 1e-6) * vs), raw = next - now;
      now = next; done = Math.min(done, now); frames++; if (raw > 24) late++;
      c.api.tick(raw / 1000, cpu / 1000);
      if (c.api.scale() !== s) history.push([now / 1000, c.api.scale()]);
    }
    return frames * 1000 / (now - t0);
  }
  return { run, late: () => late, api: c.api, canvas, sizes, store, history };
}

test('a fast GPU keeps the native resolution', () => {
  const m = machine({ fixed: 2, fill: 10 });
  assert.ok(m.run(60) > 59.5);
  assert.equal(m.api.scale(), 1);
  assert.equal(m.history.length, 0);
});

test('a 1440p frame slightly over budget settles near 60 FPS at a high scale', () => {
  const m = machine({ fixed: 3, fill: 18 });   // 21 ms natively
  m.run(60);
  const fps = m.run(60);
  assert.ok(fps > 58, `${fps.toFixed(1)} FPS`);
  assert.ok(m.api.scale() > 0.72 && m.api.scale() < 0.93, `scale ${m.api.scale()}`);
  const before = m.history.length;
  m.run(300);
  assert.ok(m.history.length - before <= 14, `${m.history.length - before} changes in 5 minutes`);
  const l = m.late();
  m.run(120);
  assert.ok(m.late() - l <= 30, `${m.late() - l} missed frames in 2 minutes`);
});

test('a slow GPU goes down quickly, but never below half resolution', () => {
  const m = machine({ fixed: 6, fill: 90 });
  m.run(15);
  assert.ok(m.api.scale() <= 0.52, `scale ${m.api.scale()}`);
  m.run(60);
  assert.ok(m.api.scale() >= 0.5);
});

test('a CPU-bound game does not lose resolution', () => {
  const m = machine({ fixed: 2, fill: 6, cpu: 24 });
  m.run(60);
  assert.equal(m.api.scale(), 1);
});

test('hitches that have nothing to do with the resolution do not blur the picture', () => {
  const m = machine({ fixed: 3, fill: 8, hitch: 0.025 });
  m.run(240);
  assert.ok(m.api.scale() > 0.9, `scale ${m.api.scale()}`);
});

test('a 144 Hz display is not mistaken for a 50 Hz one', () => {
  const m = machine({ fixed: 3, fill: 15, hz: 144 });   // 18 ms natively: every frame waits for the third refresh = 48 FPS
  m.run(30);
  const fps = m.run(120);
  assert.ok(fps > 58, `${fps.toFixed(1)} FPS`);
  assert.ok(m.api.scale() > 0.7, `scale ${m.api.scale()}`);
});

test('a real 50 Hz display keeps the native resolution', () => {
  const m = machine({ fixed: 3, fill: 8, hz: 50 });
  m.run(30);
  const changes = m.history.length;
  assert.ok(changes <= 2);   // one short probe
  m.run(300);
  assert.equal(m.history.length, changes);
  assert.equal(m.api.scale(), 1);
});

test('the canvas stays at full resolution, only the internal targets shrink', () => {
  const m = machine({ fixed: 3, fill: 40 });
  const full = [m.canvas.width, m.canvas.height], resizes = m.canvas.resizes, points = m.api.points();
  m.run(30);
  const s = m.api.scale(), last = m.sizes[m.sizes.length - 1];
  assert.ok(s < 0.8);
  assert.deepEqual([m.canvas.width, m.canvas.height], full);
  assert.equal(m.canvas.resizes, resizes, 'no canvas reallocation (it would flash)');
  assert.deepEqual(last, [Math.floor(2560 * s), Math.floor(1440 * s)]);
  assert.ok(Math.abs(m.api.points() / points - s) < 1e-9, 'particles keep their size relative to the picture');
  assert.equal(m.store.mr_dynres, s.toFixed(2));
  const direct = machine({ fixed: 3, fill: 40, hdr: false });   // without the HDR chain the canvas itself is the render target
  direct.run(30);
  assert.equal(direct.canvas.width, Math.floor(2560 * direct.api.scale()));
});

test('particle shaders use the render height, not fixed pixels', () => {
  assert.equal((game.match(/uPS\*projectionMatrix\[1\]\[1\]/g) || []).length, 2);
  assert.doesNotMatch(game, /gl_PointSize=clamp\([^;]*300\.0/);
});

test('the FPS counter tells the frame rate, the internal picture and the slowest frame', () => {
  const text = new Function(between('function fpsText(', 'function fpsTick(', 'FPS counter') + '\nreturn fpsText;')();
  assert.deepEqual(text(30, 0.5, 0.0171, 2560, 1440, 0.85, 1, false), { q: '', s: '60 FPS\n2176×1224 · 85% · max 17 ms' });
  assert.deepEqual(text(25, 0.5, 0.034, 1280, 720, 1.5, 2, false), { q: 'mid', s: '50 FPS\n1920×1080 · 75% · max 34 ms' }, 'per cent of the physical pixels of the display');
  assert.deepEqual(text(15, 0.5, 0.05, 844, 390, 1.25, 3, true), { q: 'low', s: '30 FPS\n42%' }, 'on a phone only what fits beside the health bar');
});
