// The browser side of the co-op against the server side: both speak the same protocol, and nothing the server sends is left without a picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PROTO as SHARED_PROTO, TRAPS } from '../src/shared/config.js';
import { connectCoop, PROTO } from '../mp-server/public/net-client.js';

const root = new URL('..', import.meta.url), read = p => readFileSync(new URL(p, root), 'utf8');
const server = readdirSync(new URL('mp-server/', root)).filter(f => f.endsWith('.js')).map(f => read(`mp-server/${f}`)).join('\n');

/** A client on a socket that only writes down what goes out. `welcome` is what the server answers to the join. */
function client(welcome, opts = {}) {
  const sent = [], on = {}; let sockets = 0;
  globalThis.WebSocket = class { static OPEN = 1; constructor() { this.readyState = 1; sockets++; } addEventListener(k, f) { on[k] = f; } send(s) { sent.push(JSON.parse(s)); } close() {} };
  const net = connectCoop({ url: 'ws://test', room: 'ABCD', name: 'Hiúz', ...opts });
  on.open(); on.message({ data: JSON.stringify({ t: 'welcome', id: 'me', room: 'ABCD', token: 'secret', ...welcome }) });
  return { net, sent, last: () => sent[sent.length - 1], say: m => on.message({ data: JSON.stringify(m) }), drop: () => on.close(), get sockets() { return sockets; } };
}

test('client, server and shared rules name the same protocol', () => {
  assert.equal(PROTO, SHARED_PROTO); assert.match(server, /code === 4000/, 'the server knows the close code of a connection that was given up');
  assert.match(read('mp-server/sim.js'), /t: 'welcome', proto: PROTO/);
});

test('the join says who comes: protocol, thumb or mouse, and the wolf as it is at that moment', () => {
  let lv = 3; const c = client({ proto: PROTO }, { touch: true, pet: () => ({ on: true, coat: 'moss', name: 'Moha', lv }) });
  assert.deepEqual(c.sent[0], { t: 'join', room: 'ABCD', name: 'Hiúz', proto: PROTO, touch: true, pet: { on: true, coat: 'moss', name: 'Moha', lv: 3 } });
  c.net.close(); lv = 4;
});

test('a hit names the arrow and the place, not the damage', () => {
  const c = client({ proto: PROTO });
  c.net.sendShot({ s: 7, from: { x: 0, y: 1.6, z: 0 }, dir: { x: 0, y: 0, z: -1 }, charge: 0.8, power: 0.8, perfect: true, el: 'fire' }); assert.equal(c.last().s, 7); assert.equal(c.last().perfect, 1);
  c.net.sendHit({ s: 7, monsterId: 'm1', zone: 'h', dmg: 9999, el: 'fire', charge: 1 }); assert.deepEqual(c.last(), { t: 'hit', s: 7, monsterId: 'm1', zone: 'h' });
  c.net.sendMelee({ monsterId: 'm1', head: false, el: 'ice', dmg: 9999 }); assert.deepEqual(c.last(), { t: 'melee', monsterId: 'm1', el: 'ice' });
  c.net.sendTrap({ s: 8, k: 'pod', i: 2 }); assert.deepEqual(c.last(), { t: 'trap', s: 8, k: 'pod', i: 2 });
  const n = c.sent.length; c.net.sendHeal(30); assert.equal(c.sent.length, n, 'the server finds the orbs by itself');
});

test('a server from before protocol 2 is still understood', () => {
  const c = client({}); assert.equal(c.net.proto, 0);
  c.net.sendHit({ s: 1, monsterId: 'm1', zone: 'h', dmg: 40, el: 'ice', charge: 0.5 }); assert.deepEqual(c.last(), { t: 'hit', monsterId: 'm1', headshot: true, dmg: 40, el: 'ice', charge: 0.5 });
  c.net.sendHeal(30); assert.deepEqual(c.last(), { t: 'heal', amt: 30 });
  const n = c.sent.length; c.net.sendTrap({ s: 1, k: 'log', i: 0 }); c.net.sendPet({ do: 'call' }); assert.equal(c.sent.length, n, 'it does not know these');
});

test('a connection that dies without a word is given up and opened again, and its late goodbye does no harm', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] }); const S = [], did = [];
  globalThis.WebSocket = class { static OPEN = 1; constructor() { this.on = {}; this.sent = []; this.readyState = 1; S.push(this); } addEventListener(k, f) { this.on[k] = f; } send(s) { this.sent.push(JSON.parse(s)); } close(code) { this.asked = code; } get(m) { this.on.message({ data: JSON.stringify(m) }); } };
  const net = connectCoop({ url: 'ws://test', room: 'ABCD', onWelcome: w => did.push('in ' + w.id), onClose: () => did.push('out') }), sec = (n, each) => { for (let i = 0; i < n; i++) { if (each) each(); t.mock.timers.tick(1000); } };
  S[0].on.open(); S[0].get({ t: 'welcome', id: 'me', token: 'secret', room: 'ABCD', proto: PROTO }); sec(20); assert.equal(S.length, 1, 'a server that says nothing in the lobby is not dead');
  sec(20, () => S[0].get({ t: 'state' })); assert.deepEqual([S.length, did.length], [1, 1]);
  sec(2); S[0].get({ t: 'state' }); sec(3); assert.equal(S.length, 1, 'a hiccup is no reason'); sec(1); assert.deepEqual([did.at(-1), net.isOpen(), S[0].asked], ['out', false, 4000]); sec(2); assert.equal(S.length, 2);
  S[1].on.open(); assert.deepEqual([S[1].sent[0].pid, S[1].sent[0].token], ['me', 'secret'], 'it asks for the same place'); S[1].get({ t: 'welcome', id: 'me', room: 'ABCD', proto: PROTO }); assert.equal(net.isOpen(), true);
  S[0].on.close(); S[0].get({ t: 'welcome', id: 'ghost' }); sec(3); assert.deepEqual([S.length, net.isOpen(), net.id, did], [2, true, 'me', ['in me', 'out', 'in me']]);
  // one that does not even open is not waited for until the end of time
  S[1].on.close(); sec(2); assert.equal(S.length, 3); sec(9); assert.equal(S.length, 3); sec(3); assert.equal(S.length, 4); net.close(); sec(60); assert.equal(S.length, 4);
});

test('messages reach their hooks; an unknown one of a newer server does no harm', () => {
  const got = [], c = client({ proto: PROTO + 1 }, { onPlan: m => got.push(['plan', m.main]), onMonsterFx: L => got.push(['fx', L.length]), onPeerLeft: id => got.push(['left', id]) });
  c.say({ t: 'plan', n: 2, main: 4, lanes: [4] }); c.say({ t: 'monster_fx', fx: [{ k: 'x' }, { k: 'y' }] }); c.say({ t: 'peer_left', id: 'b' }); c.say({ t: 'something_new' });
  assert.deepEqual(got, [['plan', 4], ['fx', 2], ['left', 'b']]);
});

test('only a loaded game joins the room, and after a longer absence it steps back into the fight by itself', () => {
  const src = read('src/game/29-coop.js'), at = src.indexOf('function coopConnect(){'), part = src.slice(at, src.indexOf("window.addEventListener('coop-net-ready'", at));
  const run = init => {
    const sent = [], did = [], timers = [], hooks = {}, el = { classList: { add: c => did.push('start:' + c) } }, log = name => () => { did.push(name); };
    const S = { window: { __coopConnect: o => { did.push('connect'); Object.assign(hooks, o); return { send: m => sent.push(m), room: 'ABCD' }; } }, console: { warn: log('warn') }, _coopRoom: 'ABCD', coop: null, booted: true, startScreen: el, coopMyId: null, coopHost: null, coopWelcomed: false, coopStarted: false, coopDowned: false, coopFull: false, coopReviveAt: 0,
      coopWaveNum: 0, coopWaitRoster: [], toSpawn: 0, spawnAngles: [], running: false, MOBILE_INPUT: false, WOLF: { card: () => null }, setTimeout: f => { timers.push(f); }, ...init };
    for (const f of ['coopWiped', 'coopResync', 'coopSetStatus', 'coopNote', 'coopHideWait', 'coopShowWait', 'coopField', 'coopBuildHud', 'coopUpdateHudPlayers', 'coopHandleFx']) S[f] = log(f);
    Object.assign(S, { tr: k => k, toast() {}, coopMyName: () => 'Hiúz', coopNow: () => 777, beginPlay: () => { did.push('beginPlay'); S.coopStarted = S.running = true; S.coop.send({ t: 'respawn' }); }, S });
    const connect = new Function('S', `with(S){ ${part}\nreturn coopConnect; }`)(new Proxy(S, { has: (o, k) => k in o }));
    return { S, sent, did, timers, hooks, connect };
  };
  const slow = run({ booted: false }); slow.connect(); assert.deepEqual(slow.did, [], 'the loading screen is up: nobody may see us in the room yet'); slow.S.booted = true; slow.connect(); slow.connect(); assert.equal(slow.did.filter(k => k === 'connect').length, 1);
  const early = run({ window: {} }); early.connect(); assert.deepEqual(early.did, [], 'the network module is still on its way'); const alone = run({ window: { __coopConnect: null } }); alone.connect(); assert.deepEqual([alone.did, alone.S.coop], [['warn'], null], 'served without the co-op server: the ordinary start screen stays');
  // into a running game at once; the lobby waits for START
  const g = run(); g.connect(); g.hooks.onWelcome({ id: 'me', room: 'ABCD', phase: 'playing', wave: 3 }); assert.ok(g.did.includes('beginPlay')); assert.deepEqual(g.sent, [{ t: 'respawn' }]);
  const l = run(); l.connect(); l.timers[0](); assert.equal(l.did.at(-1), 'coopShowWait', 'no answer yet: the lobby says that it is connecting'); l.hooks.onWelcome({ id: 'me', room: 'ABCD', phase: 'lobby' }); assert.ok(!l.did.includes('beginPlay')); assert.equal(l.did.filter(k => k === 'coopShowWait').length, 2);
  // the connection was gone. Same id: the place was kept. Another id: we are new here, and nobody would count us as an archer
  g.sent.length = 0; g.hooks.onWelcome({ id: 'me', room: 'ABCD', phase: 'playing', wave: 3 }); assert.deepEqual(g.sent, []); g.hooks.onWelcome({ id: 'new', room: 'ABCD', phase: 'playing', wave: 4 }); assert.deepEqual([g.sent, g.S.coopReviveAt], [[{ t: 'respawn' }], 777]);
  g.sent.length = 0; g.S.coopDowned = true; g.hooks.onWelcome({ id: 'newer', room: 'ABCD', phase: 'playing', wave: 4 }); assert.deepEqual(g.sent, [], 'on the result page the button does it');
  // no place in the room
  l.hooks.onError({ code: 'room_full' }); assert.deepEqual([l.S.coopFull, l.did.at(-1)], [true, 'coopShowWait']); g.hooks.onError({ code: 'room_full' }); assert.equal(g.did.at(-1), 'coopWiped');
});

test('every effect of the server has its picture in the game', () => {
  const src = read('src/game/29-coop-fx.js'), at = src.indexOf('const COOP_FX={'), table = src.slice(at, src.indexOf('\n};', at));
  const kinds = new Set([...server.matchAll(/(?:fx\([\w.]+, |ev = )\{ k: '(\w+)'/g)].map(m => m[1])); for (const k of ['cast', 'wbolt', 'sbomb']) kinds.add(k);   // these three come from a table (CAST in trolls.js)
  assert.ok(kinds.size > 20, 'the list was found');
  for (const k of kinds) assert.match(table, new RegExp(`(^|[ ,{])${k}\\(e`, 'm'), `'${k}' has no handler in COOP_FX`);
  // traps: the four that lie on the map, and what the level module does with them
  const lv = read('src/game/17-level-tactics.js'); for (const k of ['pod', 'log', 'tar', 'rune', 'water', 'trapn']) assert.match(lv, new RegExp(`case '${k}':`), `LTAC.fx knows '${k}'`);
  assert.ok(TRAPS.pod && TRAPS.log && TRAPS.tar && TRAPS.rune);
});

test('the shot of a troll flies from its hand to the place the server named, and disappears where it lands', () => {
  const src = read('src/game/29-coop-fx.js'), part = src.slice(src.indexOf('const COOP_SHOT={'), src.indexOf('/* e: az esemény')), at = src.indexOf('  warn(e,m){'), on = src.slice(at, src.indexOf('  beam(e,m){', at));
  class V { constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } copy(o) { return this.set(o.x, o.y, o.z); } }
  const pool = () => Array.from({ length: 4 }, () => ({ g: { position: new V(), rotation: { x: 0, y: 0 }, visible: false }, vel: new V(), active: false })), log = [], any = new Proxy({}, { get: (_, k) => (...a) => { log.push([k, ...a]); } });
  const clock = { t: 1000 }, hand = new V(1, 1.6, 9);
  const env = { THREE: { Vector3: V }, GRAV: 20, GROUND_Y: 0, SHOT_OUT: 0.8, abolts: pool(), wbolts: pool(), ebombs: pool(), EFX: any, VFX: any, sparks: any, gore: any, AUD: {}, coopNow: () => clock.t, shotFrom: (m, o) => o.copy(hand), fxSteps: () => 0, rand: a => a, _coopHand: new V(),
    holdShot(L, m, o, k) { log.push(['held', k]); }, takeShot: L => L.find(b => !b.active && !b.hold) };
  const { FX, coopFly, flying } = new Function(...Object.keys(env), `${part}\nconst FX={\n${on}\n}; return { FX, coopFly, flying: _coopShots };`)(...Object.values(env));
  for (const [f, typeId, L] of [['cast', 'shaman', env.abolts], ['wbolt', 'wisp', env.wbolts], ['sbomb', 'spitter', env.ebombs]]) {
    const m = { typeId, type: { castWind: 1.1 }, alive: true, gen: {}, casting: 0, rangedTimer: 0 }, to = { x: 3, y: 0.3, z: -4 }, seen = () => L.filter(b => b.g.visible), step = ms => { clock.t += ms; coopFly(ms / 1000); };
    FX.warn({ x: 3, y: 0, z: -4, dur: 0.95, fly: 0.5, col: 1 }, m); const left = typeId === 'shaman' ? m.casting / m._castV : m.rangedTimer; assert.ok(Math.abs(left - 0.45) < 1e-9, typeId + ' winds up until the shot leaves, not until it lands');
    FX.shot({ f, to, dur: 0.5 }, m); assert.equal(m._castRecoil, 1); step(16); assert.equal(seen().length, 0, 'the arm is still swinging'); m._castRecoil = 0.7; step(34); assert.equal(seen().length, 1);
    const p = seen()[0].g.position; assert.ok(Math.hypot(p.x - hand.x, p.y - hand.y, p.z - hand.z) < 0.6, typeId + ' starts in the hand'); step(225); const mid = { ...p }; assert.ok(mid.z < 4 && mid.z > 1, 'half-way');
    step(224); assert.ok(Math.hypot(p.x - to.x, p.y - to.y, p.z - to.z) < 0.1, typeId + ' arrives on time'); FX[f]({ from: hand, to, r: 2 }, m); assert.equal(seen().length + flying.length, 0, 'it has landed');
    log.length = 0; FX[f]({ from: hand, to, r: 2 }, m); assert.ok(log.some(l => l[0] === 'bolt'), 'one nobody saw leaving still shows where it came from');
    FX.shot({ f, to, dur: 0.3 }, m); m._castRecoil = 0; step(16); assert.equal(seen().length, 1); step(520); assert.equal(seen().length + flying.length, 0, 'and none stays in the air when the news is lost');
  }
});

test('what a troll or a wolf does is shown in co-op, too', () => {
  const wits = read('src/game/26-troll-wits.js'), brain = read('src/shared/brain.js'), wolf = read('src/game/26-wolf.js'), pet = read('src/shared/pet.js');
  const shown = (src, k) => new RegExp(`case '${k}'|k==='${k}'`).test(src);
  for (const [, k] of brain.matchAll(/\bemit\('(\w+)'/g)) assert.ok(shown(wits, k), `troll: ${k}`);
  for (const [, k] of pet.matchAll(/\bemit\('(\w+)'/g)) assert.ok(shown(wolf, k), `wolf: ${k}`);
});
