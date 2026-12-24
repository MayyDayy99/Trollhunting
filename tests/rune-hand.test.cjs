// The element switch gesture (src/game/18-rune-hand.js) and its sound: the tables that drive them.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { between } = require('./source.cjs');

const plain = v => JSON.parse(JSON.stringify(v));
const run = (code, scope = {}) => vm.runInContext(code, vm.createContext(scope));

const ELEMENTS = plain(run(`${between('const EL_ORDER=', ';', 'element order')}; EL_ORDER`));
const { POSES, G, DOWN } = plain(run(`${between('const ELBOW=[', 'const B={}, P={}', 'gesture')}; ({POSES,G,DOWN})`));
const KIND = plain(run(`${between('const RUNE_KIND=', ';', 'rune figure')}; RUNE_KIND`));

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a); return a.map(v => v / l); };

test('every element has its own gesture and its own figure in the rune circle', () => {
  assert.deepEqual(Object.keys(G).sort(), [...ELEMENTS].sort());
  assert.deepEqual(Object.keys(KIND).sort(), [...ELEMENTS].sort());
  assert.equal(new Set(Object.values(KIND)).size, ELEMENTS.length, 'two elements share a figure');
  assert.equal(new Set(ELEMENTS.map(id => G[id].keys.map(k => k[1]).join())).size, ELEMENTS.length, 'two elements share a gesture');
});

test('gestures run forward, reach the bow while the hand is still up, and stay short', () => {
  for (const id of ELEMENTS) {
    const { keys, send } = G[id], times = keys.map(k => k[0]);
    assert.ok(times[0] >= 0.1, `${id}: the hand would jump in`);
    times.slice(1).forEach((t, i) => assert.ok(t > times[i], `${id}: key ${i + 1} is not later than the one before`));
    keys.forEach(k => assert.ok(POSES[k[1]], `${id}: unknown pose ${k[1]}`));
    assert.ok(send > times[0] && send <= times.at(-1), `${id}: the energy leaves at ${send}, outside the held pose`);
    assert.ok(times.at(-1) + DOWN <= 1, `${id}: the gesture lasts too long`);
  }
});

test('the hand stays on the free side of the picture, with a clear crosshair', () => {
  for (const [name, p] of Object.entries(POSES)) {
    assert.ok(p.at[0] < -0.2, `${name}: too close to the middle`);   // the bow group is mirrored: -x is the right side of the picture
    assert.ok(p.at[1] < -0.05, `${name}: too high`);
    assert.ok(p.at[2] < -0.3, `${name}: too close to the eye`);
    assert.ok(Math.abs(dot(unit(p.f), unit(p.n))) < 0.5, `${name}: palm and fingers point the same way`);
    p.c.forEach(a => assert.ok(a >= 0 && a <= 100, `${name}: a finger joint bends ${a} degrees`));
    assert.equal(p.th.length, 3);
  }
});

test('every element switch has a sound of its own, and fast cycling does not pile them up', () => {
  const body = between('    rune(el){', '    heal(){', 'rune sound');
  const scope = { log: [], ctx: { currentTime: 0 }, lastT: {}, ok: () => true };
  scope.tone = (...a) => scope.log.push(['tone', ...a]);
  scope.nz = (...a) => scope.log.push(['nz', ...a]);
  const A = run(`({${body}})`, scope), heard = new Set();
  ELEMENTS.forEach((id, i) => {
    scope.ctx.currentTime = i; scope.log.length = 0;
    A.rune(id);
    assert.ok(scope.log.length > 0, `${id} is silent`);
    for (const [kind, ...a] of scope.log) {
      const [start, length, gain] = kind === 'tone' ? [a[1], a[2], a[4]] : [a[0], a[1], a[2]];
      assert.ok(start >= i && start + length < i + 0.6, `${id}: sound outside its window`);
      assert.ok(gain > 0 && gain <= 0.2, `${id}: gain ${gain}`);
    }
    heard.add(scope.log.map(l => l[0] + Math.round(l[1])).join());
    const n = scope.log.length;
    scope.ctx.currentTime = i + 0.05; A.rune(id);
    assert.equal(scope.log.length, n, `${id}: a second switch within 0.09 s should not sound`);
  });
  assert.equal(heard.size, ELEMENTS.length, 'two elements sound the same');
});

test('only a real switch starts the gesture, and it knows the element before it', () => {
  const calls = [], none = () => {};
  const scope = {
    calls, RUNEHAND: { cast: (...a) => calls.push(a) }, performance: { now: () => 0 },
    updateElementHUD: none, updateNockElement: none, updateMobileElementButtons: none,
  };
  run(`const EL={base:{},fire:{},ice:{}}; let currentElement='base', lastSwapT=0; ${between('function setElement(', '\n', 'setElement')}
    setElement('fire'); setElement('fire'); setElement('mud'); setElement('ice');`, scope);
  assert.deepEqual(plain(calls), [['fire', 'base'], ['ice', 'fire']]);
});
