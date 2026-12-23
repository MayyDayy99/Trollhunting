// Input decoding: physical keys, mouse wheel / touchpad steps, the touch joystick.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { between } = require('./source.cjs');

const keyCode = between("const KEY_ALIAS={", "addEventListener('keydown'", 'keyboard');
const wheelCode = between('let wheelT=-1e9', "addEventListener('wheel'", 'wheel');
const stickCode = between('function stickVec(', 'function initMobileControls(', 'joystick');
const run = (code, tail) => vm.runInNewContext(`${code};${tail}`, { Math });

test('keys are read by position, so Shift and other layouts do not change them', () => {
  const name = run(keyCode, 'keyName');
  assert.equal(name({ code: 'Digit2', key: '"', shiftKey: true }), '2');   // sprinting + element key
  assert.equal(name({ code: 'Numpad4', key: 'ArrowLeft' }), '4');
  assert.equal(name({ code: 'KeyW', key: 'z' }), 'w');                     // AZERTY
  assert.equal(name({ code: 'KeyD', key: 'D' }), 'd');
  assert.equal(name({ code: 'ArrowUp', key: 'ArrowUp' }), 'w');
  assert.equal(name({ code: 'ShiftRight', key: 'Shift' }), 'shift');
  assert.equal(name({ code: 'Space', key: ' ' }), ' ');
  assert.equal(name({ code: 'Escape', key: 'Escape' }), 'escape');
  assert.equal(name({ code: '', key: 'q' }), 'q');                         // no code: fall back to the character
  assert.equal(name({}), '');
});

function spin(events, gap = 12) {
  const step = run(wheelCode, 'wheelStep');
  let t = 1000;
  return events.map(([deltaY, wheelDeltaY, wait = gap, deltaMode = 0]) => step({ deltaY, wheelDeltaY, deltaMode, timeStamp: t += wait }));
}
const count = steps => steps.filter(Boolean).length;
const sum = steps => steps.reduce((a, b) => a + b, 0);
// a macOS-like two-finger flick: short push, long momentum tail
const flick = Array.from({ length: 50 }, (_, i) => Math.max(1, Math.round(i < 6 ? 4 + i * 9 : 50 * Math.exp(-(i - 6) / 9)))).map(v => [v, -3 * v]);

test('one mouse wheel notch is one element step on every platform', () => {
  assert.equal(sum(spin([[100, -120], [100, -120], [100, -120]], 40)), 3);                       // Windows, Chrome
  assert.equal(sum(spin([[4.000244140625, -120], [4.000244140625, -120]], 60)), 2);              // macOS mouse
  assert.equal(sum(spin([[3, undefined, 40, 1], [3, undefined, 40, 1]])), 2);                    // Firefox, lines
  assert.equal(sum(spin(Array.from({ length: 24 }, () => [12.5, -15]), 10)), 3);                 // high-resolution wheel: 8 events per notch
  assert.deepEqual(spin([[100, -120], [-100, 120]], 40), [1, -1]);
});

test('one touchpad swipe is one element step, momentum included', () => {
  assert.equal(count(spin(flick)), 1);
  assert.equal(count(spin([...flick.slice(0, 32), ...flick])), 2);                               // second swipe during the tail
  assert.equal(count(spin([1, 3, 8, 15, 24, ...Array.from({ length: 40 }, (_, i) => 26 + (i * 7) % 9)].map(v => [v, -3 * v]))), 1);   // long even drag
  assert.deepEqual(spin(flick.map(([d, w]) => [-d, -w])).filter(Boolean), [-1]);
});

test('touch joystick: dead zone, proportional speed, sprint only at the rim', () => {
  const vec = run(stickCode, 'stickVec'), o = {};
  assert.equal(vec(3, -4, 52, o), false);
  assert.deepEqual([o.x, o.y], [0, 0]);
  vec(0, -26, 52, o);
  const half = o.y;
  assert.ok(half > 0.3 && half < 0.5, `half push ${half}`);
  assert.equal(vec(0, -44, 52, o), false);
  assert.ok(o.y > half && o.y < 1);
  assert.equal(vec(0, -90, 52, o), true);
  assert.ok(Math.abs(o.y - 1) < 1e-9);
  vec(90, 90, 52, o);
  assert.ok(Math.abs(Math.hypot(o.x, o.y) - 1) < 1e-9 && o.x > 0 && o.y < 0);
  vec(0, 0, 52, o);
  assert.deepEqual([o.x, o.y], [0, 0]);
});
